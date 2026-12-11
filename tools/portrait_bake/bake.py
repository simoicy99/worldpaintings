import numpy as np
from PIL import Image
from core import raster, vertex_normals
from marks import *; from camera import *
from sculpt import sample, smoothstep, VIEWS
from classify import IM, BG, blur, srgb2lab, lab2srgb
from collections_cfg import ACTIVE
CROWN_FILL = ACTIVE.get('crown_fill', 0)  # weight below which the top of the head borrows hair brushwork
def pushpull(col, w, levels=9):
    """fill where w==0 from weighted neighbours (multi-scale)"""
    if levels == 0 or min(w.shape) < 2:
        s = w.sum(); c = (col * w[..., None]).sum((0, 1)) / max(s, 1e-9)
        return np.broadcast_to(c, col.shape).copy()
    H, W = w.shape; H2, W2 = (H + 1) // 2, (W + 1) // 2
    cp = np.zeros((H2 * 2, W2 * 2, col.shape[2])); wp = np.zeros((H2 * 2, W2 * 2))
    cp[:H, :W] = col * w[..., None]; wp[:H, :W] = w
    cs = cp.reshape(H2, 2, W2, 2, -1).sum((1, 3)); ws = wp.reshape(H2, 2, W2, 2).sum((1, 3))
    low = pushpull(cs / np.maximum(ws, 1e-9)[..., None], np.minimum(ws, 1), levels - 1)
    up = np.repeat(np.repeat(low, 2, 0), 2, 1)[:H, :W]
    up = blur(up, 0.8)
    wc = np.clip(w, 0, 1)[..., None]
    return col * wc + up * (1 - wc)
def prep_sheet(fg, alpha, delight=0.3):
    """sheet with its background replaced by bled paint and the directional light softened"""
    core = blur(fg.astype(np.float32), 0.8) > 0.97  # erode ~1px: drop the gray-blended rim
    try: cres = np.load('crescent.npy')  # the pin is its own mesh: never painted onto the hair
    except FileNotFoundError: cres = np.zeros_like(fg)
    core &= ~cres
    lab = srgb2lab(IM)
    if 'rside' in CELLS['cols']:
        # the museum profile's skin carried to the study sheet's skin (mean and spread in Lab), so both sides
        # of the face read as one sitter; its own drawing and modelling are kept
        x0, x1 = CELLS['cols']['rside']; fx0, fx1 = CELLS['cols']['side']
        rs = lab[:, x0:x1][core[:, x0:x1]]
        sk = lab[:, fx0:fx1][core[:, fx0:fx1] & (np.load('hairp.npy')[:, fx0:fx1] < 0.3)]
        k = np.clip(sk.std(0) / np.maximum(rs.std(0), 1e-3), 0.6, 1.4); k[0] = min(k[0], 1.0)
        sub = lab[:, x0:x1]
        lab[:, x0:x1] = (sub - rs.mean(0)) * k + sk.mean(0)
    w = core.astype(np.float32)
    Llow = blur(lab[..., 0] * w, 22) / np.maximum(blur(w, 22), 1e-3)
    out = lab.copy()
    for v, (y0, y1) in CELLS['rows'].items():
        for vw, (x0, x1) in CELLS['cols'].items():
            sl = (slice(y0, y1), slice(x0, x1)); m = core[sl]
            mean = lab[sl][..., 0][m].mean()
            out[sl][..., 0] = lab[sl][..., 0] - delight * (Llow[sl] - mean)
    rgb = lab2srgb(out)
    if cres.any():
        # where the pin lay over the hair, the hair just below it carries on (its own strokes, not a blur of the ground)
        hole = cres & fg; H = hole.shape[0]
        for dy in range(6, 160, 3):
            ys, xs = np.where(hole); src = np.minimum(ys + dy, H - 1)
            ok = core[src, xs]
            rgb[ys[ok], xs[ok]] = rgb[src[ok], xs[ok]]; hole[ys[ok], xs[ok]] = False
            if not hole.any(): break
        core = core | (cres & fg & ~hole); w = core.astype(np.float32)
    rgb = pushpull(rgb, w)
    return rgb.astype(np.float32), core
def uv_raster(cuv, W, H):
    pts = np.stack([cuv[..., 0] * W, (1 - cuv[..., 1]) * H], -1).reshape(-1, 2)
    tr = np.arange(len(pts)).reshape(-1, 3)
    dep, tid, bary = raster(pts, np.zeros(len(pts)), tr, W, H)
    return tid, bary
def view_depth(P, tris, cam, vw):
    xy, z = project(P, cam, vw, CENTER)
    x0 = int(xy[:, 0].min()) - 4; y0 = int(xy[:, 1].min()) - 4
    W = int(xy[:, 0].max()) - x0 + 8; H = int(xy[:, 1].max()) - y0 + 8
    dep, tid, bary = raster(xy - [x0, y0], z, tris, W, H)
    dep = np.where(np.isfinite(dep), dep, -1e9)
    return dep, (x0, y0)
def bake(P, tris, cuv, cams, sheet, core, hairp, W=1024, H=768, power=4.0, tex=None):
    N = vertex_normals(P, tris)
    tid, bary = tex if tex is not None else uv_raster(cuv, W, H)
    m = tid >= 0; T = tid[m]; B = bary[m]
    p = (P[tris[T]] * B[..., None]).sum(1); n = (N[tris[T]] * B[..., None]).sum(1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    acc = np.zeros((len(p), 3)); ws = np.zeros(len(p)); hacc = np.zeros(len(p))
    graze = np.zeros((len(p), 3)); gws = np.zeros(len(p))
    core_f = core.astype(np.float32)
    views = [('front', False), ('back', False), ('side', False), ('side', True)] + ([('rside', False)] if 'rside' in cams else [])
    for vw, mir in views:
        cam = cams[vw]; M = np.array([-1, 1, 1.0]) if mir else np.ones(3)
        Pv = P * M; tv = tris[:, ::-1] if mir else tris
        dep, off = view_depth(Pv, tv, cam, vw)
        xy, z = project(p * M, cam, vw, CENTER)
        d = sample(dep, xy - off - 0.5)
        vis = z >= d - 0.03
        R = rotmat(*cam[:3]); r, u, f = basis(vw)
        cos = ((n * M) @ R.T) @ f
        a = sample(core_f, xy)
        if vw == 'rside':  # the museum's own profile: the authority wherever its painted skin is seen
            w = 4.0 * vis * np.clip(cos, 0, 1) ** power * np.clip((a - 0.5) * 2, 0, 1)
        else:
            w = vis * np.clip(cos, 0, 1) ** power * (0.15 + 0.85 * a)
        c = sample(sheet, xy)
        acc += w[:, None] * c; ws += w; hacc += w * sample(hairp, xy)
        g = vis * np.clip(cos + 0.25, 0, 1) ** 2 * (a > 0.5 if vw == 'rside' else 1)
        graze += g[:, None] * c; gws += g
    col = acc / np.maximum(ws, 1e-9)[:, None]
    low = ws < 1e-3
    gcol = graze / np.maximum(gws, 1e-9)[:, None]
    k = np.clip(ws / 1e-3, 0, 1)[:, None]
    col = col * k + gcol * (1 - k)
    filled = (ws > 0) | (gws > 1e-4)
    if CROWN_FILL:
        # the top of the head is seen by no view: paint it with brushwork borrowed from the hair the back and
        # profile views do see, the point swung down about the skull's centre (never the face's colours)
        top = (ws < CROWN_FILL) & (n[:, 1] > 0.2)
        if top.any():
            ch = CENTER + np.array([0, 0.12, -0.05]); q = p[top] - ch
            dacc = np.zeros((top.sum(), 3)); dw = np.zeros(top.sum())
            for ang in (40, 60, 80):
                a = np.radians(ang)
                donors = [('back', q @ np.array([[1, 0, 0], [0, np.cos(a), np.sin(a)], [0, -np.sin(a), np.cos(a)]]).T),  # top -> back
                          ('side', q @ np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a), np.cos(a), 0], [0, 0, 1]]).T),  # top -> +x side
                          ('mside', (q * [-1, 1, 1]) @ np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a), np.cos(a), 0], [0, 0, 1]]).T)]
                for vw, qd in donors:
                    xy, _ = project(qd + ch, cams['side' if vw == 'mside' else vw], 'side' if vw == 'mside' else vw, CENTER)
                    w = sample(core_f, xy) * np.clip((sample(hairp, xy) - 0.4) * 3, 0, 1)
                    dacc += w[:, None] * sample(sheet, xy); dw += w
            kd = np.clip(1 - ws[top] / CROWN_FILL, 0, 1) * (dw > 0.05)
            dcol = dacc / np.maximum(dw, 1e-9)[:, None]
            col[top] = col[top] * (1 - kd[:, None]) + dcol * kd[:, None]
            filled[top] |= dw > 0.05
    img = np.zeros((H, W, 3)); wimg = np.zeros((H, W))
    img[m] = col; wimg[m] = filled
    hair = np.zeros((H, W)); hair[m] = hacc / np.maximum(ws, 1e-9)
    pos = np.zeros((H, W, 3)); pos[m] = p
    return img, wimg, hair, pos, m
