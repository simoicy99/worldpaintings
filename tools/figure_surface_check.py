#!/usr/bin/env python3
"""Physical check that each figure landmark sits on the part of the scene it names.

    python3 tools/figure_surface_check.py --base http://127.0.0.1:5173/ [--json surface.json]

For Socrates, the Card Players and Madame X it builds the real world in Chromium through the running Vite dev
server (loadWorldFactory), puts a camera at the artist's start pose with the painting's aspect, and fires one ray
through every pixel listed in references/<id>/anchors.json. The first drawable mesh the ray reaches must

  1. be the intended subject part (EXPECT below, matched on the emitted mesh name),
  2. lie within HIT_TOL metres of the registered landmark in world.landmarks.

Drawable means every ancestor is visible, the mesh is on the camera layer, and the hit face's material is visible,
writes colour and is not fully transparent. Hidden outline placeholders therefore cannot pass, and an occluder in
front of the intended part is reported as the first hit. A landmark whose Object3D sits in the right place does
not count unless the surface under that pixel is right. Exit 0 all pass, 1 any landmark fails, 2 setup problem.

The page code takes three.js from the URL Vite rewrote in src/viewer.ts, so it works on any Vite dev server of this
repo layout, including an older tree, without adding files to that server.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

sys.dont_write_bytecode = True

ROOT = Path(__file__).resolve().parent.parent
# Skin, edge and sub-pixel slack between the ray hit and the registered marker. A marker further than this from
# the surface the pixel really sees is not "near" it, and the 1.62 m miss that prompted this check is far outside.
HIT_TOL = 0.05

# Narrow patterns on the emitted mesh name (the leaf, not the ancestors) of the intended physical part.
EXPECT = {
    'socrates': {
        'finger': r'^socrates:(body|skin|hand|arm|finger|limb|joint)',
        'cup': r'^(cup|goblet)\b',
        'plato': r'^plato:(head|skull|face|hair|beard)',
        'bed': r'^(socrates:(linen|robe|wrap|cloth)|bedding:linen)',
        'arch': r'^prison:(arch|archivolt|voussoir|passage-vault|rib-\d+:(face|soffit)|niche-reveal|recess-reveal|side-door-reveal)',
    },
    'card-players': {
        'pipe': r'^observer:pipe-stem$',
        'left-hat': r'^left-player:hat$',
        'center-hat': r'^center-player:hat$',
        'cards': r'^card-table:(cards|dealt)$',
        'drawer': r'^card-table:drawer',
    },
    'madame-x': {
        'profile': r'^madame-x:head:head$',  # the fitted painted portrait leaf, not the provisional sculpt leaf madame-x:head
        'strap': r'^madame-x:strap-front-left$',  # the installed jewelled strap, not the bodice under it
        'hand': r'^madame-x:left-hand-back$',  # the fitted left hand holding the fan, not a forearm
        # [145,1020] is the near gilded outer edge of the tabletop, which scenes/madame-x/table.ts builds as table-band.
        'table': r'^madame-x:(tabletop|drum-top|table-band)$',
        'hem': r'^madame-x:(train|skirt|body)$',
    },
}

# Every painted head each work places: placement group name -> role variant of its source-specific texture.
SUBJECTS = {
    'socrates': {'socrates': 'socrates', 'crito': 'crito', 'plato': 'plato', 'mourner-old': 'plato', 'boy': 'youth',
                 'door-man': 'youth', 'mourner-yellow': 'youth', 'mourner-fair': 'youth', 'mourner-dark': 'youth', 'mourner-red': 'youth'},
    'card-players': {'left-player:head': 'left-player', 'center-player:head': 'center-player',
                     'right-player:head': 'right-player', 'observer:head': 'observer'},
    'madame-x': {'madame-x:head': 'gautreau'},
}
# Head solidity is judged on the cranium only, in head units (crown to chin = 1, centre 0, +y up, +z to the nose,
# src/atelier/portrait/index.ts). The band from the centre up to 0.3 lies below Gautreau's high chignon and far above
# the concealed neck underlap, so neither a longer connector nor a chignon changes it. In the installed editions the
# band measures width 0.76 to 0.85, depth 0.86 to 1.02 and depth/width 1.09 to 1.26. A flat face or cutout has
# almost no depth there. Full box and height above the neck cut are recorded only, total height is not gated.
CRANIUM_BAND = (0.0, 0.3)
CRANIUM_WIDTH, CRANIUM_DEPTH, CRANIUM_DEPTH_PER_WIDTH = (0.65, 1.0), (0.75, 1.2), (1.0, 1.45)

PAGE_JS = r"""async ({ id, size, pixels }) => {
  const { loadWorldFactory } = await import('/src/world.ts');
  const viewer = await (await fetch('/src/viewer.ts')).text();
  const THREE = await import(viewer.match(/from\s+["']([^"']*\/three(?:\.[\w-]+)?\.js[^"']*)["']/)[1]);
  const scene = new THREE.Scene();
  const world = await (await loadWorldFactory(id))(scene);
  scene.updateMatrixWorld(true);
  const s = world.start;
  const camera = new THREE.PerspectiveCamera(s.fov, size[0] / size[1], 0.05, 4000);
  camera.position.set(...s.position);
  camera.rotation.set(s.pitch * Math.PI / 180, s.yaw * Math.PI / 180, 0, 'YXZ');
  camera.updateMatrixWorld(true);

  const shown = (o) => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };
  const names = (o) => { const p = []; for (let n = o; n; n = n.parent) if (n.name) p.unshift(n.name); return p; };
  const candidates = [];
  scene.traverse((o) => { if (o.isMesh && shown(o) && o.layers.test(camera.layers)) candidates.push(o); });
  const drawn = (hit) => {
    const m = Array.isArray(hit.object.material) ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
    return !!m && m.visible && m.colorWrite !== false && !(m.transparent && m.opacity <= 0.01);
  };

  const caster = new THREE.Raycaster();
  caster.near = camera.near;
  const out = pixels.map(({ id: key, x, y }) => {
    caster.setFromCamera(new THREE.Vector2(x / size[0] * 2 - 1, 1 - y / size[1] * 2), camera);
    const hits = caster.intersectObjects(candidates, false).filter(drawn).map((h) => ({
      name: h.object.name, path: names(h.object).join('/'), distance: h.distance, point: h.point.toArray(),
    }));
    const node = world.landmarks[key];
    const marker = node ? node.getWorldPosition(new THREE.Vector3()).toArray() : null;
    return { id: key, hits: hits.slice(0, 16), marker };
  });
  // Portrait heads: each group the portrait module tagged, with its visible head meshes and their painted texture.
  const subjects = [];
  scene.traverse((g) => {
    if (!g.userData.portrait) return;
    const heads = g.children.filter((c) => c.isMesh && c.name === `${g.name}:head` && shown(c) && c.material?.visible !== false);
    const row = { placement: g.name, variant: g.userData.portrait.variant, visible: shown(g), heads: heads.length,
                  position: g.getWorldPosition(new THREE.Vector3()).toArray() };
    if (heads[0]) {
      const m = heads[0].material, attr = heads[0].geometry.getAttribute('position'), v = new THREE.Vector3();
      row.mesh = heads[0].name;
      row.material = m.name;
      // the paint is the material's map, or a texture uniform when a scene shades the head itself (madame-x throat.ts)
      const tex = [m.map, ...Object.values(m.uniforms ?? {}).map((u) => u?.value)].find((t) => t?.isTexture) ?? null;
      row.texture = tex ? { name: tex.name, width: tex.image?.width ?? 0, height: tex.image?.height ?? 0 } : null;
      // the rendered geometry in the group's own head-unit frame, measured in Python
      row.positions = [];
      for (let i = 0; i < attr.count; i++) row.positions.push(v.fromBufferAttribute(attr, i).applyMatrix4(heads[0].matrix).toArray().map((x) => +x.toFixed(4)));
      row.neckRingY = g.userData.portrait.neckRing?.map((p) => p.y) ?? null;
    }
    subjects.push(row);
  });
  const result = { start: s, rays: out, subjects };
  world.dispose?.();
  return result;
}"""


def load_anchors(world):
    data = json.loads((ROOT / 'references' / world / 'anchors.json').read_text(encoding='utf-8'))
    return data['crop']['size'], data['anchors']


def judge(world, size, anchor, ray):
    """One landmark's row. Fails are plain strings so the report says exactly what was wrong."""
    x, y = anchor['pixel']
    row = dict(id=anchor['id'], pixel=[x, y], uv=[round(x / size[0], 6), round(y / size[1], 6)], fails=[])
    if not (0 <= x <= size[0] and 0 <= y <= size[1]):
        row['fails'].append('pixel is outside the %dx%d source' % tuple(size))
    if max(abs(row['uv'][0] - anchor['uv'][0]), abs(row['uv'][1] - anchor['uv'][1])) > 1e-4:
        row['fails'].append('anchors.json uv %s does not match pixel/size %s' % (anchor['uv'], row['uv']))
    hits, marker = ray['hits'], ray['marker']
    row['marker'] = marker
    if marker is None:
        row['fails'].append('world.landmarks has no "%s"' % anchor['id'])
    if not hits:
        row['fails'].append('the ray reaches no drawable mesh')
        return row
    first, wanted = hits[0], re.compile(EXPECT[world][anchor['id']])
    row.update(mesh=first['path'], hit=[round(v, 4) for v in first['point']], distance=round(first['distance'], 4))
    if not wanted.search(first['name']):
        row['fails'].append('first visible mesh is "%s", not the intended part /%s/' % (first['name'], wanted.pattern))
        behind = next((h for h in hits if wanted.search(h['name'])), None)
        if behind:
            row['fails'].append('the intended part is %.2f m behind it (%s)' % (behind['distance'] - first['distance'], behind['name']))
    if marker is not None:
        row['delta'] = round(sum((a - b) ** 2 for a, b in zip(first['point'], marker)) ** 0.5, 4)
        if row['delta'] > HIT_TOL:
            row['fails'].append('marker is %.3f m from the surface the pixel sees, over %.2f m' % (row['delta'], HIT_TOL))
    return row


def head_shape(positions, neck_ring_y=None):
    """Measures of one head mesh in head units: full box, cranial band spans and, when known, height above the neck cut."""
    def span(axis, pts):
        return round(max(p[axis] for p in pts) - min(p[axis] for p in pts), 3) if pts else 0.0
    band = [p for p in positions if CRANIUM_BAND[0] <= p[1] <= CRANIUM_BAND[1]]
    shape = dict(box=[span(i, positions) for i in range(3)], cranium_width=span(0, band), cranium_depth=span(2, band),
                 cranium_vertices=len(band))
    shape['cranium_depth_per_width'] = round(shape['cranium_depth'] / shape['cranium_width'], 3) if shape['cranium_width'] else 0.0
    if neck_ring_y:
        shape['above_neck_cut'] = round(max(p[1] for p in positions) - sum(neck_ring_y) / len(neck_ring_y), 3)
    return shape


def shape_problem(shape):
    """Why a measured head is not a solid fitted cranium, or None."""
    if shape['cranium_vertices'] < 50:
        return 'only %d vertices in the cranial band' % shape['cranium_vertices']
    for key, (lo, hi) in (('cranium_width', CRANIUM_WIDTH), ('cranium_depth', CRANIUM_DEPTH), ('cranium_depth_per_width', CRANIUM_DEPTH_PER_WIDTH)):
        if not lo <= shape[key] <= hi:
            return '%s %.3f outside %.2f..%.2f' % (key, shape[key], lo, hi)
    return None


def judge_subjects(world, found):
    """Failure strings for the painted heads: missing, duplicate, wrong role, fallback paint, or not a solid head."""
    fails, seen = [], {}
    for row in found:
        seen.setdefault(row['placement'], []).append(row)
    for extra in sorted(set(seen) - set(SUBJECTS[world])):
        fails.append('%s: unexpected portrait placement' % extra)
    for name, variant in SUBJECTS[world].items():
        rows = seen.get(name, [])
        if not rows:
            fails.append('%s: no portrait head placed (scene fallback or missing)' % name)
            continue
        if len(rows) > 1:
            fails.append('%s: placed %d times' % (name, len(rows)))
        r = rows[0]
        tex, shape = r.get('texture'), r.get('shape')
        if r['variant'] != variant:
            fails.append('%s: variant %r, expected %r' % (name, r['variant'], variant))
        if not r['visible'] or r['heads'] != 1:
            fails.append('%s: %d visible head meshes (group visible %s), expected exactly 1' % (name, r['heads'], r['visible']))
        if r['heads'] and not tex:
            fails.append('%s: head has no painted texture, the procedural fallback is showing' % name)
        elif tex and (tex['name'] != 'portrait:' + variant or not tex['width'] or not tex['height']):
            fails.append('%s: texture %r %sx%s is not the loaded portrait:%s paint' % (name, tex['name'], tex['width'], tex['height'], variant))
        problem = shape and shape_problem(shape)
        if problem:
            fails.append('%s: not a solid fitted cranium, %s' % (name, problem))
    placed = [r for rs in seen.values() for r in rs]
    for i, a in enumerate(placed):
        for b in placed[i + 1:]:
            if sum((x - y) ** 2 for x, y in zip(a['position'], b['position'])) ** 0.5 < 0.05:
                fails.append('%s and %s share one place' % (a['placement'], b['placement']))
    return fails


def check_world(page, world):
    size, anchors = load_anchors(world)
    missing = set(a['id'] for a in anchors) ^ set(EXPECT[world])
    if missing:
        return dict(world=world, fails=['anchors.json and EXPECT disagree on %s' % sorted(missing)], rows=[])
    got = page.evaluate(PAGE_JS, dict(id=world, size=size, pixels=[dict(id=a['id'], x=a['pixel'][0], y=a['pixel'][1]) for a in anchors]))
    fails = []
    if abs(got['start']['aspect'] / (size[0] / size[1]) - 1) > 0.002:
        fails.append('world.start.aspect %.4f is not the painting aspect %.4f' % (got['start']['aspect'], size[0] / size[1]))
    rows = [judge(world, size, a, r) for a, r in zip(anchors, got['rays'])]
    for row in got['subjects']:  # keep the measures, not the raw vertices, in the report
        positions = row.pop('positions', None)
        if positions:
            row['shape'] = head_shape(positions, row.pop('neckRingY', None))
    fails += judge_subjects(world, got['subjects'])
    return dict(world=world, start=got['start'], fails=fails, rows=rows, subjects=got['subjects'])


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--base', required=True, help='running Vite dev server, e.g. http://127.0.0.1:5173/')
    ap.add_argument('--browser', choices=('chrome', 'chromium'), default='chrome', help='chrome = installed Google Chrome, chromium = Playwright build (default %(default)s)')
    ap.add_argument('--json', metavar='FILE', help='also write the full report here')
    args = ap.parse_args(argv)
    if urlsplit(args.base).scheme not in ('http', 'https'):
        ap.error('--base must be an http(s) URL')
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        print('FAIL: playwright is not installed: %s' % exc, file=sys.stderr)
        return 2
    results = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, **({'channel': 'chrome'} if args.browser == 'chrome' else {}))
        try:
            for world in EXPECT:
                page = browser.new_page()
                try:
                    page.goto(args.base, wait_until='load')
                    results.append(check_world(page, world))
                except Exception as exc:
                    results.append(dict(world=world, fails=['could not build the world: %s' % str(exc).splitlines()[0]], rows=[]))
                finally:
                    page.close()
        finally:
            browser.close()
    red = 0
    for res in results:
        print('%s  (%d portrait heads found, %d expected)' % (res['world'], len(res.get('subjects', [])), len(SUBJECTS[res['world']])))
        for f in res['fails']:
            red += 1
            print('   ! %s' % f)
        for r in res['rows']:
            red += bool(r['fails'])
            print('   %s %-10s pixel %s uv %s -> %s' % ('FAIL' if r['fails'] else 'PASS', r['id'], r['pixel'], r['uv'], r.get('mesh', 'nothing')))
            if 'hit' in r:
                print('        hit %s m at %.3f m, marker %s, delta %s m' % (r['hit'], r['distance'], r['marker'], r.get('delta')))
            for f in r['fails']:
                print('        ! %s' % f)
    ok = red == 0
    if args.json:
        Path(args.json).write_text(json.dumps(dict(base=args.base, hit_tol=HIT_TOL, passed=ok, worlds=results), indent=1), encoding='utf-8')
    print('all 15 landmarks sit on their intended surface and all 15 painted heads are in place' if ok else '%d failing item(s)' % red)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
