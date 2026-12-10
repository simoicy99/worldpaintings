"""Draws references/giverny/overhead.png from the as-built plan that sim.mjs dumps out of layout.ts.
node src/scenes/giverny/tools/sim.mjs > /tmp/gv/plan.json && python3 src/scenes/giverny/tools/overhead.py /tmp/gv/plan.json"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont
d = json.load(open(sys.argv[1]))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
S = 34; X0, X1, Z0, Z1 = -13.5, 13.5, -21.5, 12.0; PAD = 60; LEG = 420
W = int((X1 - X0) * S) + 2 * PAD + LEG; H = int((Z1 - Z0) * S) + 2 * PAD
im = Image.new('RGB', (W, H), (247, 244, 236)); dr = ImageDraw.Draw(im, 'RGBA')
def font(n):
    for f in ('/System/Library/Fonts/Supplemental/Arial.ttf', '/System/Library/Fonts/Helvetica.ttc'):
        try: return ImageFont.truetype(f, n)
        except Exception: pass
    return ImageFont.load_default()
F, FB, FS = font(15), font(20), font(12)
P = lambda x, z: (PAD + (x - X0) * S, PAD + (z - Z0) * S)
# walkable cells measured from canStand on a 0.2 m grid
for j, row in enumerate(d['grid']):
    for i, c in enumerate(row):
        x, z = -12 + i * 0.2, -20 + j * 0.2
        if c == '1':
            a, b = P(x - 0.1, z - 0.1), P(x + 0.1, z + 0.1); dr.rectangle([a, b], fill=(226, 196, 160))
dr.polygon([P(x, z) for x, z in d['pond']], fill=(150, 196, 190), outline=(70, 120, 120))
b = d['bounds']; dr.rectangle([P(b['x0'], b['z0']), P(b['x1'], b['z1'])], outline=(120, 120, 120, 160))
hx, hz0, hz1 = b['x1'] + 1.0, -18.7, b['z1'] + 1.9
for seg in ([(-hx, hz0), (hx, hz0)], [(hx, hz0), (hx, hz1)], [(-hx, hz1), (-hx, hz0)], [(-2.3, hz1), (-hx, hz1)], [(hx, hz1), (3.3, hz1)]):
    dr.line([P(*seg[0]), P(*seg[1])], fill=(40, 100, 50), width=7)
br = d['bridge']
dr.rectangle([P(-br['half'], br['zBack']), P(br['half'], br['zFront'])], fill=(86, 160, 150), outline=(30, 90, 90), width=2)
for xp in br['posts']:
    for z in (br['zFront'], br['zBack']): x, y = P(xp, z); dr.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(20, 70, 80))
for t in d['trees']:
    x, y = P(t['x'], t['z']); R = (5.2 if t['kind'] == 'willow' else 4.6) * S
    dr.ellipse([x - R, y - R, x + R, y + R], outline=(60, 130, 60, 150), fill=(90, 160, 80, 26))
    r = max(5, t['r'] * S); dr.ellipse([x - r, y - r, x + r, y + r], fill=(110, 80, 70))
    dr.text((x + 8, y - 8), t['id'], fill=(60, 50, 40), font=FS)
for sx, sz, sr in d['shrubs']:
    x, y = P(sx, sz); dr.ellipse([x - sr * S, y - sr * S, x + sr * S, y + sr * S], fill=(200, 130, 150, 150), outline=(150, 80, 100))
bn = d['bench']; dr.rectangle([P(bn['x'] - bn['hx'], bn['z'] - bn['hz']), P(bn['x'] + bn['hx'], bn['z'] + bn['hz'])], fill=(40, 110, 80)); dr.text(P(bn['x'] - 0.7, bn['z'] + 0.5), 'bench', fill=(20, 60, 40), font=FS)
bo = d['boat']; c, s = math.cos(bo['yaw']), math.sin(bo['yaw'])
dr.polygon([P(bo['x'] + lx * c + lz * s, bo['z'] - lx * s + lz * c) for lx, lz in ((0, -1.55), (0.5, -0.6), (0.5, 0.7), (0, 1.55), (-0.5, 0.7), (-0.5, -0.6))], fill=(50, 120, 90), outline=(20, 60, 40)); dr.text(P(bo['x'] - 1.9, bo['z'] - 0.2), 'boat', fill=(20, 60, 40), font=FS)
for a in d['arches']:
    dr.line([P(a['x'] - 1.05, a['z']), P(a['x'] + 1.05, a['z'])], fill=(200, 80, 120), width=6); dr.text(P(a['x'] + 1.2, a['z'] - 0.25), a['id'], fill=(150, 50, 90), font=FS)
for g in d['gaps']:
    x, y = P(g['x'], g['z']); R = g['r'] * S; dr.ellipse([x - R, y - R, x + R, y + R], outline=(90, 140, 220), width=2); dr.text((x - 28, y - 7), 'sky gap', fill=(60, 100, 190), font=FS)
# painted frustum from the start pose
for sgn in (-1, 1): dr.line([P(0, 0), P(sgn * 0.3828 * 18.7, -18.7)], fill=(0, 0, 0, 110), width=1)
COL = [(214, 60, 40), (40, 70, 200)]
for r, col in zip(d['routes'], COL):
    dr.line([P(x, z) for x, z in r['trail']] + [P(r['ends'][0]['x'], r['ends'][0]['z'])], fill=col, width=4)
    c = r['end_region']['centre']; x, y = P(*c); R = r['end_region']['radius'] * S
    dr.ellipse([x - R, y - R, x + R, y + R], outline=col, width=2)
x, y = P(0, 0); dr.ellipse([x - 7, y - 7, x + 7, y + 7], fill=(0, 0, 0)); dr.line([(x, y), (x, y - 46)], fill=(0, 0, 0), width=3); dr.polygon([(x, y - 58), (x - 7, y - 44), (x + 7, y - 44)], fill=(0, 0, 0))
dr.text((x + 10, y + 4), 'start (0, 0), yaw 0', fill=(0, 0, 0), font=F)
for name, (lx, lz) in {'rail-crown': (0.065, -10), 'left-post': (-3.104, -10), 'right-post': (2.428, -10), 'near-pad': (0.27, -3.63), 'iris': (3.47, -13.3)}.items():
    x, y = P(lx, lz); dr.line([(x - 6, y), (x + 6, y)], fill=(180, 0, 160), width=2); dr.line([(x, y - 6), (x, y + 6)], fill=(180, 0, 160), width=2); dr.text((x + 7, y - 16), name, fill=(150, 0, 130), font=FS)
for gx in range(-12, 13, 2):
    x, y = P(gx, Z1); dr.line([(x, PAD), (x, y)], fill=(0, 0, 0, 18)); dr.text((x - 8, y + 6), str(gx), fill=(90, 90, 90), font=FS)
for gz in range(-20, 12, 2):
    x, y = P(X0, gz); dr.line([(x, y), P(X1, gz)], fill=(0, 0, 0, 18)); dr.text((x - 30, y - 7), str(gz), fill=(90, 90, 90), font=FS)
dr.text(P(-3.2, -19.9), 'hedge carrying the canvas (z = -18.7)', fill=(30, 80, 40), font=FS)
dr.text(P(-1.6, 11.0), 'sunlit lawn beyond the gate', fill=(90, 120, 40), font=FS)
dr.text(P(-1.3, -11.1), 'bridge deck  crown y = %.2f' % d['deckCrown'], fill=(255, 255, 255), font=FS)
lx = PAD + (X1 - X0) * S + 30; ly = PAD
dr.text((lx, ly), 'Giverny  as-built plan', fill=(0, 0, 0), font=FB); ly += 34
lines = ['Metres. +X right (east), -Z forward (north on this sheet).', 'Start (0,0), eye 1.5 m, yaw 0 looks up the sheet.', 'Bank y = 0, water y = -0.30, deck crown y = 1.28.', 'Ring of far trees: radius 27 m (off sheet).', '',
         'tan  walkable cells, measured from canStand (0.2 m)', 'teal  pond outline / bridge deck with posts', 'green line  hedges 3.9-4.7 m', 'brown dot + ring  trunk and crown', 'pink  flowering shrubs and rose arches', 'blue ring  canopy openings to the sky', 'magenta +  the five landmark nodes', 'thin black  edges of the painted view', '']
for t in lines: dr.text((lx, ly), t, fill=(40, 40, 40), font=FS); ly += 19
for r, col in zip(d['routes'], COL):
    e = r['ends'][0]
    dr.line([(lx, ly + 9), (lx + 40, ly + 9)], fill=col, width=4); dr.text((lx + 48, ly), r['id'], fill=col, font=F); ly += 22
    dr.text((lx, ly), 'ends (%.2f, %.2f) yaw %.0f, ground y %.2f' % (e['x'], e['z'], e['yaw'], e['y']), fill=(40, 40, 40), font=FS); ly += 18
    dr.text((lx, ly), 'target (%g, %g) radius %g m' % (*r['end_region']['centre'], r['end_region']['radius']), fill=(40, 40, 40), font=FS); ly += 26
im.save(os.path.join(ROOT, 'references/giverny/overhead.png'))
print(im.size)
