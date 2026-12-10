"""As-built overhead plan: python3 src/scenes/bedroom/tools/overhead.py layout.json built.json paths.json capture.json out.png
Inputs come from dump-layout.mjs, check.mjs and walk-sim.mjs, so every line is measured from the scene code."""
import json, sys, math
from PIL import Image, ImageDraw, ImageFont
lay, built, paths, cap = [json.load(open(p)) for p in sys.argv[1:5]]
S = 150; X0, Z0, X1, Z1 = -3.3, -5.4, 2.9, 2.5
W, H = int((X1 - X0) * S), int((Z1 - Z0) * S) + 150
im = Image.new('RGB', (W, H), (250, 247, 240)); d = ImageDraw.Draw(im)
def font(n):
    for f in ('/System/Library/Fonts/Supplemental/Arial.ttf', '/System/Library/Fonts/Helvetica.ttc'):
        try: return ImageFont.truetype(f, n)
        except OSError: pass
    return ImageFont.load_default()
F, FS, FB = font(15), font(12), font(19)
P = lambda x, z: ((x - X0) * S, (z - Z0) * S)
for x in range(-3, 3):
    d.line([P(x, Z0), P(x, Z1)], fill=(226, 222, 212)); d.text((P(x, Z0)[0] + 3, 3), 'x %d' % x, fill=(140, 135, 125), font=FS)
for z in range(-5, 3):
    d.line([P(X0, z), P(X1, z)], fill=(226, 222, 212)); d.text((4, P(X0, z)[1] + 2), 'z %d' % z, fill=(140, 135, 125), font=FS)
# standable area from the walk mask
rows = lay['walk']
for j, row in enumerate(rows):
    for i, c in enumerate(row):
        if c == '.':
            x, z = -2.9 + i * 0.1, -5 + j * 0.1
            a, b = P(x - 0.05, z - 0.05), P(x + 0.05, z + 0.05)
            d.rectangle([a, b], fill=(236, 240, 226))
room = [P(*p) for p in lay['room']]
d.polygon(room, outline=(40, 60, 110)); d.line(room + [room[0]], fill=(40, 60, 110), width=5)
for w in lay['walls']:
    mx, mz = (w['a'][0] + w['b'][0]) / 2, (w['a'][2] + w['b'][2]) / 2
    t = [P(w['top'][0][0], w['top'][0][2]), P(w['top'][1][0], w['top'][1][2])]
    d.line(t, fill=(150, 165, 200), width=1)
    off = {'back': (150, -46), 'right': (10, 60), 'rear': (-60, 8), 'leftNear': (-128, 0), 'left': (-150, -40)}[w['name']]
    d.text((P(mx, mz)[0] + off[0], P(mx, mz)[1] + off[1]), '%s wall %.2f m, lean %g°' % (w['name'], w['length'], w['lean']), fill=(40, 60, 110), font=FS)
cols = {'bed': (214, 150, 40), 'near chair': (222, 190, 60), 'far chair': (222, 190, 60), 'washstand': (190, 120, 60), 'stool': (222, 190, 60)}
for c in lay['colliders']:
    pts = [P(*p) for p in c['poly']]
    d.polygon(pts, fill=cols[c['name']], outline=(90, 60, 20))
    cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
    d.text((cx - 26, cy - 8), c['name'], fill=(40, 25, 5), font=FS)
pl = built['plan']
a, b, j = pl['window']
d.line([P(a[0], a[2]), P(b[0], b[2])], fill=(40, 140, 60), width=9)
d.line([P(a[0], a[2]), P(j[0], j[2]), P(b[0], b[2])], fill=(40, 140, 60), width=3)
d.text((P(a[0], a[2])[0] - 6, P(a[0], a[2])[1] - 40), 'window, leaves open inward', fill=(30, 110, 45), font=FS)
for k, seg in pl.items():
    if k.startswith('door:'):
        d.line([P(seg[0][0], seg[0][2]), P(seg[1][0], seg[1][2])], fill=(60, 110, 200), width=9)
        mx, mz = (seg[0][0] + seg[1][0]) / 2, (seg[0][2] + seg[1][2]) / 2
        off = {'door:left': (-112, -8), 'door:right': (14, -8), 'door:rear': (-40, 12)}[k]
        d.text((P(mx, mz)[0] + off[0], P(mx, mz)[1] + off[1]), {'door:left': 'left door', 'door:right': 'right door', 'door:rear': 'entrance door'}[k], fill=(40, 80, 170), font=FS)
for name, p in built['landmarks'].items():
    q = P(p[0], p[2]); d.ellipse([q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6], fill=(200, 30, 30), outline=(255, 255, 255))
    off = {'window': (10, 2), 'chair': (10, -4), 'bedpost': (10, -18), 'landscape': (12, -26), 'washstand': (-150, 12)}[name]
    d.text((q[0] + off[0], q[1] + off[1]), '%s (%.2f, %.2f)' % (name, p[0], p[2]), fill=(170, 20, 20), font=FS)
rc = {0: (20, 120, 200), 1: (200, 60, 160)}
for i, r in enumerate(cap['routes']):
    path = paths[r['id']]
    d.line([P(*p) for p in path], fill=rc[i], width=5, joint='curve')
    e = path[-1]; c = r['end_region']
    q = P(*c['centre']); rad = c['radius'] * S
    d.ellipse([q[0] - rad, q[1] - rad, q[0] + rad, q[1] + rad], outline=rc[i], width=2)
    q = P(*e); d.ellipse([q[0] - 7, q[1] - 7, q[0] + 7, q[1] + 7], fill=rc[i])
    d.text((30, H - 140 + i * 44), 'Route %d  %s  ends (%.2f, %.2f), region centre (%g, %g) r %g m' % (i + 1, r['id'], e[0], e[1], c['centre'][0], c['centre'][1], c['radius']), fill=rc[i], font=F)
    d.text((30, H - 121 + i * 44), '   keys: ' + '  '.join('%s %d ms' % ('+'.join(k[3:] for k in s['hold']), s['ms']) for s in r['steps'] if 'hold' in s), fill=rc[i], font=FS)
s = P(0, 0); d.ellipse([s[0] - 9, s[1] - 9, s[0] + 9, s[1] + 9], fill=(20, 20, 20))
d.line([s, P(0, -0.75)], fill=(20, 20, 20), width=4); d.polygon([P(0, -0.9), P(-0.09, -0.7), P(0.09, -0.7)], fill=(20, 20, 20))
d.text((s[0] + 14, s[1] - 4), 'start (0, 0), eye %.2f m, yaw 0 = -Z' % lay['cal']['EYE'], fill=(20, 20, 20), font=FS)
half = math.atan(math.tan(math.radians(lay['fov'] / 2)) * lay['cal']['W'] / lay['cal']['H'])
for sgn in (-1, 1):
    d.line([s, P(sgn * math.tan(half) * 4.6, -4.6)], fill=(170, 170, 170), width=1)
nx, nz = P(2.45, -4.6); d.line([(nx, nz + 60), (nx, nz)], fill=(20, 20, 20), width=3); d.polygon([(nx, nz - 14), (nx - 8, nz + 6), (nx + 8, nz + 6)], fill=(20, 20, 20))
d.text((nx - 30, nz + 64), 'N on plan\n= -Z front', fill=(20, 20, 20), font=FS)
d.text((30, H - 44), 'THE BEDROOM, as built. 1 grid square = 1 m. Pale green = standable (walk mask). Thin blue lines = wall tops (walls lean in). Red dots = landmark nodes.', fill=(60, 60, 60), font=FS)
d.text((30, H - 26), 'Grey rays = horizontal edges of the painter\'s frame. +X right (east), +Z back toward the entrance (south).', fill=(60, 60, 60), font=FS)
im.save(sys.argv[5]); print(im.size)
