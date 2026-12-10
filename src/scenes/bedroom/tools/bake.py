"""Bake the bedroom textures from the museum JPEG.

    node --import ./src/scenes/bedroom/tools/ts-resolve.mjs src/scenes/bedroom/tools/dump-layout.mjs > /tmp/bed/layout.json
    python3 src/scenes/bedroom/tools/bake.py /tmp/bed/layout.json

Outputs (src/scenes/bedroom/assets): painting.webp (source atlas sampled by the
individual surfaces), floor.webp (plan-rectified boards: visible floor kept,
furniture painted out, the rest continued from the open foreground boards with
the source colour masses), wall.webp (neutral plaster stroke tile, tinted per
wall), palette.json.
"""
import json, sys
from pathlib import Path
import numpy as np, cv2

HERE = Path(__file__).resolve().parent.parent
ROOT = HERE.parent.parent.parent
OUT = HERE / 'assets'
lay = json.load(open(sys.argv[1]))
cal = lay['cal']; W, H, F, EYE = cal['W'], cal['H'], cal['F'], cal['EYE']
pitch = np.radians(lay['pitch']); SP, CP = np.sin(pitch), np.cos(pitch)
img = cv2.imread(str(ROOT / 'public/art/bedroom/original.jpg'))
assert img.shape[:2] == (H, W)

def project(x, y, z):
    y = y - EYE
    yc = y * CP + z * SP; zc = -y * SP + z * CP
    return W / 2 + F * x / -zc, H / 2 - F * yc / -zc, -zc

# ---- painting atlas
cv2.imwrite(str(OUT / 'painting.webp'), img, [cv2.IMWRITE_WEBP_QUALITY, 88])

# ---- floor
hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
h, s, v = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
wood = ((h >= 9) & (h <= 36) & (s > 105) & (v > 80))
red = (((h <= 8) | (h >= 172)) & (s > 150))
blue = ((h >= 95) & (h <= 130) & (s > 50))
dark = (v < 70)
mask = (wood | red | blue | dark).astype(np.uint8)
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
mask = cv2.dilate(mask, np.ones((13, 13), np.uint8))
small = cv2.resize(img, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
msmall = cv2.resize(mask, (W // 2, H // 2), interpolation=cv2.INTER_NEAREST)
clean = cv2.resize(cv2.inpaint(small, msmall, 7, cv2.INPAINT_TELEA), (W, H), interpolation=cv2.INTER_CUBIC)
clean = np.where(mask[..., None] > 0, clean, img)

x0, z0, x1, z1 = lay['floorBounds']
PPM = 208
tw, th = int(round((x1 - x0) * PPM)), int(round((z1 - z0) * PPM))
xs = x0 + (np.arange(tw) + 0.5) / PPM
zs = z0 + (np.arange(th) + 0.5) / PPM
X, Z = np.meshgrid(xs, zs)
u, vv, depth = project(X, np.zeros_like(X), Z)
valid = (depth > 0.2) & (u > 6) & (u < W - 6) & (vv > 6) & (vv < H - 6)
room = np.zeros((th, tw), np.uint8)
poly = np.array([[(p[0] - x0) * PPM, (p[1] - z0) * PPM] for p in lay['room']], np.int32)
cv2.fillPoly(room, [poly], 1)
valid &= cv2.erode(room, np.ones((9, 9), np.uint8)) > 0
R = cv2.remap(clean, u.astype(np.float32), vv.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
masked = cv2.remap(mask, u.astype(np.float32), vv.astype(np.float32), cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE) > 0

# continuation boards: painted planks in the canvas's own floor colours, laid along the room
rng = np.random.default_rng(1889)
good = valid & ~masked
samples = R[good & (Z > -3.0)][::5].astype(np.float32)
_, labels, centres = cv2.kmeans(samples, 6, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
weights = np.bincount(labels.ravel(), minlength=6) / len(labels)
BW = int(round(0.155 * PPM))
base = np.zeros((th, tw, 3), np.float32); other = np.zeros_like(base); ends = np.zeros((th, tw), np.float32)
for bx in range(0, tw, BW):
    zpos = -int(rng.integers(0, 120))
    while zpos < th:
        seg = int(rng.uniform(0.25, 1.3) * PPM)
        c1, c2 = rng.choice(6, 2, p=weights)
        a0, a1 = max(zpos, 0), min(zpos + seg, th)
        if a1 > a0:
            base[a0:a1, bx:bx + BW] = centres[c1] + rng.normal(0, 5, 3)
            other[a0:a1, bx:bx + BW] = centres[c2] + rng.normal(0, 5, 3)
            if rng.random() < 0.55 and a1 < th: ends[max(a1 - 3, 0):a1 + 1, bx + 2:bx + BW - 2] = 1
        zpos += seg
def strokes(sx, sz, seed):
    n = np.random.default_rng(seed).normal(0, 1, (th, tw)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), sigmaX=sx, sigmaY=sz)
    return n / n.std()
m = np.clip(strokes(2.2, 26, 1) * 1.6 + 0.1, 0, 1)[..., None]
S = base * (1 - m * 0.75) + other * (m * 0.75)
S += (strokes(1.1, 9, 2) * 9 + strokes(0.7, 3, 3) * 5)[..., None]
gap = np.zeros((th, tw), np.float32); gap[:, ::BW] = 1; gap[:, 1::BW] = 0.6
gap *= np.clip(strokes(1, 40, 4) + 0.9, 0, 1)
line = cv2.GaussianBlur(np.maximum(gap, ends * 0.9), (0, 0), 0.8)[..., None]
S = S * (1 - 0.6 * line) + np.array([70, 62, 104], np.float32) * (0.6 * line)
# a gentle hand wobble so the joints are not ruled
wob = (cv2.GaussianBlur(np.random.default_rng(5).normal(0, 1, (th, tw)).astype(np.float32), (0, 0), sigmaX=40, sigmaY=90))
wob = wob / wob.std() * 5
gx, gz = np.meshgrid(np.arange(tw, dtype=np.float32), np.arange(th, dtype=np.float32))
S = cv2.remap(S, gx + wob, gz, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
# the painted boards themselves wherever the canvas shows them
keep = cv2.GaussianBlur(cv2.erode(good.astype(np.float32), np.ones((11, 11), np.uint8)), (0, 0), 9)
out = S * (1 - keep[..., None]) + R * keep[..., None]
out = np.clip(out, 0, 255).astype(np.uint8)
out = cv2.resize(out, (1024, 1536), interpolation=cv2.INTER_AREA)
cv2.imwrite(str(OUT / 'floor.webp'), out, [cv2.IMWRITE_WEBP_QUALITY, 84])
cv2.imwrite('/tmp/bed/floor_preview.jpg', cv2.resize(out, (512, 768)))
cv2.imwrite('/tmp/bed/clean_preview.jpg', cv2.resize(clean, (843, 660)))

# ---- wall stroke tile (neutral, tinted per wall and per door in the scene).  Short loaded-brush strokes laid
# along a slowly turning direction field (mostly upright, leaning either way in patches, as on the wall over the
# bed), cool blue and lilac passes side by side, a few pale thick touches.  Everything is computed with wrapped
# coordinates, so the tile repeats without a seam and without any mirrored knot.
TH, TW = 1024, 512
def wrap_noise(sx, sy, seed):
    n = np.random.default_rng(seed).normal(0, 1, (TH, TW)).astype(np.float32)
    n = cv2.GaussianBlur(np.tile(n, (3, 3)), (0, 0), sigmaX=sx, sigmaY=sy)[TH:2 * TH, TW:2 * TW]
    return n / n.std()
def brushed(src, ang, length):
    """Line integral of `src` along the stroke direction `ang` (radians from upright), periodic."""
    gy, gx = np.mgrid[0:TH, 0:TW].astype(np.float32)
    acc = src.copy(); wsum = 1.0
    for sign in (1.0, -1.0):
        x, y = gx.copy(), gy.copy()
        for i in range(length):
            a = ang[y.astype(np.int32) % TH, x.astype(np.int32) % TW]
            x += sign * np.sin(a); y += sign * np.cos(a)
            wgt = 1.0 - i / (length + 1.0)
            acc += wgt * src[y.astype(np.int32) % TH, x.astype(np.int32) % TW]; wsum += wgt
    acc /= wsum
    return acc / acc.std()
lean = np.radians(20) * np.tanh(wrap_noise(120, 150, 21) * 1.2) + np.radians(5) * wrap_noise(9, 9, 22)
stroke = brushed(wrap_noise(2.0, 2.0, 23), lean, 13)      # single dabs, about 6 mm wide and 6 cm long
loaded = brushed(wrap_noise(4.5, 4.5, 24), lean, 20)      # how much paint each pass carried
bristle = brushed(wrap_noise(0.7, 0.7, 25), lean, 9)
hue = brushed(wrap_noise(5.5, 5.5, 26), lean, 24) * 0.7 + wrap_noise(60, 70, 27) * 0.6   # lilac against blue
tile = np.full((TH, TW, 3), 200, np.float32)
tile += (stroke * 6.0 + loaded * 4.5 + bristle * 3.0)[..., None]
tile += np.clip(hue, -2, 2)[..., None] * np.array([3.0, -2.2, 5.0], np.float32)            # BGR: + lilac, - cool blue
tile += np.clip(loaded * 0.6 + stroke * 0.5 - 1.05, 0, 1.4)[..., None] * np.array([9, 15, 17], np.float32)   # pale touches
tile -= np.clip(-loaded * 0.6 - stroke * 0.5 - 1.1, 0, 1.4)[..., None] * np.array([3, 9, 13], np.float32)    # thin, darker drags
tile += 200 - tile.reshape(-1, 3).mean(0)
cv2.imwrite(str(OUT / 'wall.webp'), np.clip(tile, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])

def mean_rgb(x0_, y0_, x1_, y1_):
    b, g, r = img[y0_:y1_, x0_:x1_].reshape(-1, 3).mean(0)
    return [round(float(r)), round(float(g)), round(float(b))]
palette = {
    'wallBack': mean_rgb(660, 60, 712, 280), 'wallRight': mean_rgb(1010, 170, 1120, 330), 'wallLeft': mean_rgb(170, 20, 250, 100),
    'wallPatch': mean_rgb(925, 55, 1030, 255), 'door': mean_rgb(20, 40, 100, 280), 'doorRight': mean_rgb(1590, 60, 1680, 330),
    'ceiling': mean_rgb(905, 2, 975, 28), 'floor': [round(float(c)) for c in out.reshape(-1, 3).mean(0)[::-1]],
    'tileMean': 200,
}
json.dump(palette, open(OUT / 'palette.json', 'w'), indent=1)
print(palette, out.shape, [ (p.name, p.stat().st_size) for p in OUT.iterdir()])
dbg = R.copy(); dbg[~valid] = 0; dbg[masked & valid] = dbg[masked & valid] * 0.5
cv2.imwrite('/tmp/bed/R_preview.jpg', cv2.resize(dbg.astype(np.uint8), (tw * 3 // 4, th * 3 // 4)))
