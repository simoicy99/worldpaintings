"""Bakes assets/deck.webp + deck.json: short lengths of the bridge's own paint, lifted from the
canvas between the posts and rectified along the arc, for the boards and for the rail faces the
painter could not see. Leaves every other baked asset alone. Run from the repo root:
python3 src/scenes/giverny/tools/deck.py   (needs Pillow, numpy, opencv)"""
import json, math, os
import numpy as np, cv2
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
OUT = os.path.join(ROOT, 'src/scenes/giverny/assets')
src = cv2.cvtColor(cv2.imread(os.path.join(ROOT, 'public/art/giverny/original.jpg')), cv2.COLOR_BGR2RGB)

# calibration and arc (mirror calib.ts / layout.ts / prep.py)
F, CX, CY, YH = 2090.0, 800.0, 645.0, 250.0
PITCH = -math.atan((CY - YH) / F); EYE = 1.5
cp, sp = math.cos(PITCH), math.sin(PITCH)
R_ARC, Y0, RAIL_H, MID_H, ZF = 12.95, 1.277, 1.095, 0.49, -10.0
POSTS = [-3.104, -1.36, 0.62, 2.428, 3.8]
def deck(x): return Y0 - x * x / (2 * R_ARC)
def project(x, y, z):
    yy = y - EYE
    yc = yy * cp + z * sp
    zc = -yy * sp + z * cp
    d = np.maximum(-zc, 1e-3)
    return CX + F * x / d, CY - F * yc / d

LW, LH, PAD = 512, 36, 3          # one swatch: 512 x 36 px of paint, 3 px of bleed above and below
BAND = 0.105                      # metres of timber a swatch is tall
COLS, ROWS_N = 2, 12
def swatch(x0, x1, tc):
    u = x0 + (np.arange(LW) + 0.5) / LW * (x1 - x0)
    t = tc + BAND / 2 - (np.arange(LH) + 0.5) / LH * BAND
    uu, tt = np.meshgrid(u, t)
    px, py = project(uu, deck(uu) + tt, np.full_like(uu, ZF))
    return cv2.remap(src, px.astype(np.float32), py.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)
def aqua(img):
    r, g, b = [img[..., i].astype(np.float32) for i in range(3)]
    return float((((b > r + 8) & (g > r + 4)) | (b > r + 22)).mean())

# the members, each searched a few centimetres either way for the band that is most the bridge's own paint
MEMBERS = {'top': RAIL_H - 0.045, 'mid': MID_H - 0.005, 'beam': -0.075, 'beamLow': -0.15}
cands = []
for name, tc in MEMBERS.items():
    for i in range(len(POSTS) - 1):
        x0, x1 = POSTS[i] + 0.12, POSTS[i + 1] - 0.12
        scored = sorted(((aqua(swatch(x0, x1, tc + dt)), dt) for dt in np.linspace(-0.035, 0.035, 15)), reverse=True)
        best = scored[0]
        cands.append((best[0], name, x0, x1, tc + best[1]))
        # a second cut of the same stretch, a little off the first, where it is still mostly bridge paint
        alt = next((s for s in scored if abs(s[1] - best[1]) > 0.018 and s[0] > 0.72), None)
        if alt: cands.append((alt[0] - 0.05, name, x0, x1, tc + alt[1]))
cands = [c for c in cands if c[0] > 0.6]
cands.sort(reverse=True)
cands = cands[:COLS * ROWS_N]
cands.sort(key=lambda c: (list(MEMBERS).index(c[1]), c[2], c[4]))

cell = LH + 2 * PAD
sheet = np.zeros((512, COLS * LW, 3), np.uint8)
lanes = []
imgs = [swatch(c[2], c[3], c[4]).astype(np.float32) for c in cands]
mean_l = np.mean([im.mean() for im in imgs])
for k, (c, im) in enumerate(zip(cands, imgs)):
    # even out the swatches half way, so one board is not a different day's light from the next
    im = np.clip(im * (0.5 + 0.5 * mean_l / im.mean()), 0, 255).astype(np.uint8)
    col, row = k // ROWS_N, k % ROWS_N
    y = row * cell + PAD
    x = col * LW
    sheet[y:y + LH, x:x + LW] = im
    sheet[y - PAD:y, x:x + LW] = im[0]
    sheet[y + LH:y + LH + PAD, x:x + LW] = im[-1]
    lanes.append({'member': c[1], 'u0': round(x / sheet.shape[1], 5), 'u1': round((x + LW) / sheet.shape[1], 5),
                  'v0': round(1 - (y + LH) / 512, 5), 'v1': round(1 - y / 512, 5), 'metres': round(c[3] - c[2], 3), 'aqua': round(c[0], 2)})
Image.fromarray(sheet).save(os.path.join(OUT, 'deck.webp'), quality=88, method=6)
json.dump({'band': BAND, 'lanes': lanes}, open(os.path.join(OUT, 'deck.json'), 'w'), indent=1)
os.makedirs('/tmp/gv', exist_ok=True)
Image.fromarray(sheet).save('/tmp/gv/deck.png')
print(len(lanes), [(l['member'], l['aqua']) for l in lanes])
