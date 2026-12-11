"""Sculpt, bake, grade and export one collection's heads (heads.bin, heads.json, <variant>.webp)."""
import json, os, sys, numpy as np
from PIL import Image
from bake import prep_sheet, uv_raster, bake, pushpull
from atlas import build_atlas
from sculpt import sculpt, VIEWS
import sculpt as _sc
from roles import role_shape
from core import vertex_normals
from finish import curl_relief, grade, cap, vertex_uv
from marks import SHEET, MH, CENTER
from camera import project
from collections_cfg import ACTIVE, NAME
import neck as _neck
from classify import srgb2lab, lab2srgb, blur
def crescent_point(cams):
    """the pin's centre (MakeHuman dm) triangulated from its painted centre in each sheet view (least squares)"""
    A = []; b = []
    for vw, (cx, cy, rx, ry) in ACTIVE['crescent'].items():
        o, _ = project(np.zeros((1, 3)) + CENTER, cams[vw], vw, CENTER)
        J = np.stack([project(CENTER[None] + e[None], cams[vw], vw, CENTER)[0][0] - o[0] for e in np.eye(3)], -1)
        A.append(J); b.append(np.array([cx, cy]) - o[0])
    p, *_ = np.linalg.lstsq(np.concatenate(A), np.concatenate(b), rcond=None)
    return CENTER + p, ACTIVE['crescent']['front'][2] / cams['front'][3]
def main(OUT, provenance):
  OUT = os.path.join(OUT, ACTIVE['out']) if ACTIVE['out'] else OUT
  os.makedirs(OUT, exist_ok=True)
  d = np.load('head.npz'); P0 = d['P']; tris0 = d['tris']; tg = d['tg']
  fg = np.load('fg.npy'); alpha = np.load('alpha.npy'); hairp = np.load('hairp.npy')
  cuv0, lab, sc = build_atlas(P0, tris0, d['tuv'], tg, d['VT'])
  mir = np.array([np.argmin(((P0 - q) ** 2).sum(1)) for q in P0 * np.array([-1, 1, 1.0])])
  # only vertices with a true mirror twin are symmetrised (locally refined hair need not mirror exactly)
  twin = (np.linalg.norm(P0[mir] * np.array([-1, 1, 1.0]) - P0, axis=1) < 1e-3)[:, None]
  x_, y_, z_ = P0.T
  ear = (np.abs(x_) > 0.73) & (y_ > 6.85) & (y_ < 7.46) & (z_ > 0.22) & (z_ < 0.78); ear[np.unique(tris0[tg > 0])] = False
  _sc.EAR = ear
  rim = np.load('rimloop.npy')  # the underlap's bottom ring (capped at export)
  nk = np.load('neck.npz'); rings = nk['rings']; cut = rings[0]; tube_v = rings[1:].ravel()
  head_v = np.setdiff1d(np.unique(tris0[tg == 0]), tube_v)
  def with_tube(P):
      P = P.copy(); P[rings[1:]] = _neck.tube(P, cut, nk['up']); return P
  # per-vertex position down the underlap (0 at the cut, 1 at its bottom) and which texels it covers
  tpar = np.zeros(len(P0)); tpar[rings[1:]] = (np.arange(1, len(rings))[:, None] / (len(rings) - 1))
  sheet, core = prep_sheet(fg, alpha)
  W, H = 1024, 768
  texr = uv_raster(cuv0, W, H)
  menton = int(np.argmin(((P0 - np.array(MH['menton'])) ** 2).sum(1)))
  glabella = int(np.argmin(((P0 - np.array(MH['glabella'])) ** 2).sum(1)))
  tid, bary = texr
  in_tube = tid >= int(nk['first_skirt_tri'])
  t_tex = np.zeros(tid.shape); t_tex[in_tube] = (tpar[tris0[tid[in_tube]]] * bary[in_tube]).sum(1)
  def neck_paint(img, hair, pos, m, Ps):
      """the underlap carries the head's own neck skin: its colour is the median of the bare neck just above the
      cut (hair and beard excluded); the projected paint fades into it down the tube, keeping its brushwork"""
      y0 = Ps[cut, 1].mean()
      band = m & ~in_tube & (pos[..., 1] > y0 + 0.03) & (pos[..., 1] < y0 + 0.45) & (hair < 0.3)
      if band.sum() < 200: band = m & ~in_tube & (pos[..., 1] < y0 + 0.6) & (hair < 0.5)
      lab = srgb2lab(np.clip(img, 0, 255).astype(np.float32))
      ref = np.median(lab[band], 0)
      skin = lab2srgb(ref[None])[0]
      detail = img - blur(img, 3.0)
      w = (np.clip((t_tex - 0.15) / 0.55, 0, 1) ** 2 * (3 - 2 * np.clip((t_tex - 0.15) / 0.55, 0, 1)))[..., None] * in_tube[..., None]
      out = img * (1 - w) + (skin + 0.5 * detail) * w
      return out, skin
  results = {}
  for v in SHEET:
      P = np.load(f'P_{v}.npy'); cams = dict(np.load(f'cams_{v}.npz'))
      P = np.where(twin, 0.5 * (P + P[mir] * np.array([-1, 1, 1.0])), P)
      P = role_shape(P0, P, vertex_normals(P, tris0), v)
      Ps, h, Z = sculpt(v, P0, P, tris0, cams, fg.astype(np.float32), hairp, v in ACTIVE['bearded'])
      Ps = with_tube(_neck.slim(Ps, cut, head_v, np.clip((h - 0.3) / 0.3, 0, 1), base=P))  # no trapezius flare at the cut
      img, wimg, hair, pos, m = bake(Ps, tris0, cuv0, cams, sheet, core, hairp, tex=texr)
      cr = ACTIVE.get('coil_relief')  # dm: the chignon's rolls and the nape locks, from their own brushwork
      boost = cr * np.maximum(Z.get('knot', 0), Z.get('locks', 0)) if cr else None
      Ps = with_tube(curl_relief(Ps, tris0, cuv0, pushpull(img, wimg), h, boost=boost))
      img, wimg, hair, pos, m = bake(Ps, tris0, cuv0, cams, sheet, core, hairp, tex=texr)
      img = pushpull(img, wimg)
      hair = pushpull(hair[..., None], wimg)[..., 0]; pos = pushpull(pos, wimg)
      img = grade(img, hair, pos, m, v)
      img, skin = neck_paint(img, hair, pos, m, Ps)
      img = np.clip(img, 0, 255).astype(np.uint8)
      np.save(f'final_tex_{v}.npy', img); np.save(f'final_P_{v}.npy', Ps)
      results[v] = (Ps, img, cams, skin, h)
  # ---- export ----
  def export():
      Pany = next(iter(results.values()))[0]
      P2, tris, cuv = cap(Pany, tris0, cuv0, rim)
      n = len(P2)
      keys = {}; split_canon = []; split_uv = []; idx = np.zeros(tris.shape, np.int64)
      q = np.round(np.clip(cuv, 0, 1) * 65535).astype(np.int64)
      for t in range(len(tris)):
          for k in range(3):
              key = (int(tris[t, k]), int(q[t, k, 0]), int(q[t, k, 1]))
              j = keys.get(key)
              if j is None: j = keys[key] = len(split_canon); split_canon.append(tris[t, k]); split_uv.append(q[t, k])
              idx[t, k] = j
      ns = len(split_canon); assert ns < 65536
      blobs = []; off = 0; man = {'format': 1, 'units': 'head heights (crown to chin = 1); +y up, +z toward the nose, +x the sitter\'s left; '
             'origin at the head centre (mid crown-chin, mid front-back there). Multiply by the head height in metres for '
             'metres in the head group\'s own frame (the group returned by add() is scaled by that height).',
             'counts': {'triangles': len(tris), 'vertices': ns, 'positions': n}, 'sections': {}, 'variants': {}}
      def add(name, arr):
          nonlocal off
          b = arr.tobytes(); pad = (-len(b)) % 4
          man['sections'][name] = {'offset': off, 'length': len(b), 'type': str(arr.dtype)}
          blobs.append(b + b'\0' * pad); off += len(b) + pad
      add('index', idx.astype(np.uint16).ravel()); add('uv', np.array(split_uv, np.uint16).ravel()); add('weld', np.array(split_canon, np.uint16))
      front_half = np.concatenate([P0[:, 2] > 0.75, [False]])  # cranium ahead of the ear: excludes a chignon
      bearded_front = np.concatenate([(P0[:, 2] > 0.5) & (tpar == 0), [False]])
      for v, (Ps, img, cams, skin, hv) in results.items():
          Pc = np.vstack([Ps, Ps[rim].mean(0)])
          chin = Pc[menton, 1]
          crown = Pc[front_half, 1].max() if ACTIVE.get('crown') == 'front' else Pc[:, 1].max()
          hgt = crown - chin
          yc = 0.5 * (crown + chin)
          band = np.abs(Pc[:, 1] - yc) < 0.08 * hgt
          zc = 0.5 * (Pc[band, 2].max() + Pc[band, 2].min())
          Q = (Pc - np.array([0, yc, zc])) / hgt
          s = float(np.abs(Q).max()) * 1.0001
          add(v + '.position', np.round(Q / s * 32767).astype(np.int16).ravel())
          uvv = vertex_uv(tris, cuv, n)
          col = img[np.clip(((1 - uvv[:, 1]) * H).astype(int), 0, H - 1), np.clip((uvv[:, 0] * W).astype(int), 0, W - 1)]
          add(v + '.color', col.astype(np.uint8).ravel())
          Image.fromarray(img).save(f'{OUT}/{v}.webp', quality=93, method=6)
          neck = Q[cut].mean(0)
          r4 = lambda a: [[round(float(x), 4) for x in p] for p in a]
          man['variants'][v] = {'texture': f'{v}.webp', 'positionScale': s,
              'neck': [round(float(x), 4) for x in neck],
              # the even planar cut where the head's own neck ends, starting at the throat and running toward the
              # sitter's left (+x), round the nape and back; below it the underlap tube tapers to its bottom ring,
              # which sits inside a body's neck (same order)
              'neckRing': r4(Q[cut]), 'underlapRing': r4(Q[rim]),
              'skin': '#%02x%02x%02x' % tuple(int(round(float(c))) for c in np.clip(skin, 0, 255)),
              # the beard's lowest hair, or the chin (the bare throat above the cut does not count)
              'beardBottom': round(float(min(Q[menton, 1], Q[:-1][bearded_front[:-1] & (hv > 0.5)][:, 1].min(initial=np.inf))), 4),
              'sourceHeightDm': round(float(hgt), 4)}
          if ACTIVE.get('hatBand'):
              # the skull's girth where a hat's sweatband sits (head units): for hats built by the scene
              yb = ACTIVE['hatBand']; ring = np.abs(Q[:-1, 1] - yb) < 0.02
              man['variants'][v]['hatBand'] = {'up': yb, 'halfWidth': round(float(np.abs(Q[:-1][ring, 0]).max()), 4),
                  'front': round(float(Q[:-1][ring, 2].max()), 4), 'back': round(float(Q[:-1][ring, 2].min()), 4)}
          if ACTIVE.get('crescent'):
              c3, rad = crescent_point(cams)
              cq = (c3 - np.array([0, yc, zc])) / hgt; r = rad / hgt
              # seated in the hair: the painted place (triangulated), lowered until the lowest point of the band sinks
              # a little into the hair under it. The runtime turns the pin by Euler XYZ (-0.25, 0, -0.35), radius r
              ax_, az_ = -0.25, -0.35
              Rx = np.array([[1, 0, 0], [0, np.cos(ax_), -np.sin(ax_)], [0, np.sin(ax_), np.cos(ax_)]])
              Rz = np.array([[np.cos(az_), -np.sin(az_), 0], [np.sin(az_), np.cos(az_), 0], [0, 0, 1]])
              low = cq + (Rx @ Rz) @ np.array([0, -r, 0])
              under = np.linalg.norm((Q[:-1] - low)[:, [0, 2]], axis=1) < 0.25 * r
              if under.any():
                  cq = cq + np.array([0, Q[:-1][under, 1].max() - 0.15 * r - low[1], 0])
              d = np.linalg.norm(Q[:-1] - cq, axis=1); near = Q[:-1][np.argmin(d)]
              man['variants'][v]['crescent'] = {'center': [round(float(x), 4) for x in cq], 'seat': [round(float(x), 4) for x in near], 'gap': round(float(d.min()), 4),
                  'radius': round(float(rad / hgt), 4), 'note': 'jewelled crescent, horns up, facing forward'}
      open(f'{OUT}/heads.bin', 'wb').write(b''.join(blobs))
      man['provenance'] = man_extra
      json.dump(man, open(f'{OUT}/heads.json', 'w'), indent=1)
      print('bin', off, 'verts', ns, 'tris', len(tris))
  man_extra = provenance
  export()
