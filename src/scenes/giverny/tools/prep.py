"""Bakes the Giverny scene textures from the museum image. Run from the repo root:
python3 src/scenes/giverny/tools/prep.py   (needs Pillow, numpy, opencv)"""
import json, math, os
import numpy as np, cv2
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
OUT = os.path.join(ROOT, 'src/scenes/giverny/assets')
DBG = '/tmp/gv'
src = cv2.cvtColor(cv2.imread(os.path.join(ROOT, 'public/art/giverny/original.jpg')), cv2.COLOR_BGR2RGB)
H, W = src.shape[:2]

# ---- calibration (mirrors calib.ts) ----
F, CX, CY, YH = 2090.0, 800.0, 645.0, 250.0
PITCH = -math.atan((CY - YH) / F); EYE = 1.5; WATER = -0.3
cp, sp = math.cos(PITCH), math.sin(PITCH)
def project(x, y, z):
    """world arrays -> pixel arrays"""
    yy = y - EYE
    yc = yy * cp + z * sp
    zc = -yy * sp + z * cp
    d = np.maximum(-zc, 1e-3)
    return CX + F * x / d, CY - F * yc / d
def sample(img, px, py):
    return cv2.remap(img, px.astype(np.float32), py.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
def save(name, arr, q=82):
    Image.fromarray(arr).save(os.path.join(OUT, name), quality=q, method=6)

# ---- bridge ----
R_ARC, Y0, RAIL_H, MID_H, ZF = 12.95, 1.277, 1.095, 0.49, -10.0
def deck(x): return Y0 - x * x / (2 * R_ARC)

# ---- plate: painting with the bridge painted out, for hedge projection and colour sampling ----
r, g, b = [src[..., i].astype(np.int32) for i in range(3)]
teal = ((b > r + 12) & (b * 100 > g * 74) & (g > r)) | ((b > r + 25) & (b > g - 10))
teal[560:] = False
teal = cv2.morphologyEx(teal.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
# analytic bands around rails, beam and posts so thin leftovers are covered too
ana = np.zeros((H, W), np.uint8)
xs = np.linspace(-4.2, 4.2, 400)
def band(t0, t1, z=ZF, wid=None):
    for t in np.linspace(t0, t1, 12):
        px, py = project(xs, deck(xs) + t, np.full_like(xs, z))
        pts = np.stack([px, py], 1).astype(np.int32)
        cv2.polylines(ana, [pts], False, 1, 9)
band(-0.3, 0.04); band(RAIL_H - 0.13, RAIL_H + 0.05); band(MID_H - 0.09, MID_H + 0.07)
band(-0.2, 0.0, -11.8); band(RAIL_H - 0.1, RAIL_H + 0.02, -11.8); band(MID_H - 0.07, MID_H + 0.05, -11.8)
mask = (cv2.dilate(teal, np.ones((11, 11), np.uint8)) > 0) | (ana > 0)
POSTS = [-5.1, -3.1, -1.36, 0.62, 2.43, 3.95, 5.1]
for xp in POSTS:
    for z in (ZF, -11.8):
        px, py = project(np.array([xp - 0.13, xp + 0.13]), np.array([deck(xp) - 0.1, deck(xp) + RAIL_H + 0.15]), np.array([z, z]))
        cv2.rectangle(mask.view(np.uint8), (int(px[0]), int(py[1])), (int(px[1]), int(py[0])), 1, -1)
mask = cv2.dilate(mask.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
mask[620:] = False
plate = src.copy()
rng = np.random.default_rng(7)
for x in range(W):  # fill masked runs by reflecting the strokes above/below the run
    col = mask[:, x]
    if not col.any(): continue
    ys = np.flatnonzero(col)
    runs = np.split(ys, np.flatnonzero(np.diff(ys) > 1) + 1)
    for run in runs:
        a, bq = run[0], run[-1]
        n = bq - a + 1
        for i, y in enumerate(run):
            up = a - 1 - i; dn = bq + 1 + (n - 1 - i)
            wt = (i + 0.5) / n
            xo = int(np.clip(x + rng.integers(-3, 4), 0, W - 1))
            cu = src[up, xo] if up >= 0 and not mask[up, xo] else None
            cd = src[dn, xo] if dn < H and not mask[dn, xo] else None
            if cu is None and cd is None: continue
            if cu is None: plate[y, x] = cd
            elif cd is None: plate[y, x] = cu
            else: plate[y, x] = cu if rng.random() > wt else cd
soft = cv2.medianBlur(plate, 5)
m3 = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 2)[..., None]
plate = (plate * (1 - m3) + soft * m3).astype(np.uint8)
save('plate.webp', cv2.resize(plate, (1024, 826), interpolation=cv2.INTER_AREA), 80)
Image.fromarray(plate).save(DBG + '/plate.jpg'); Image.fromarray((mask * 255).astype(np.uint8)).save(DBG + '/mask.png')

# ---- water: top-down pond texture, 64 px/m, x in [-8,8], z in [-16,0] ----
N = 1024; EXT = 16.0
gx, gz = np.meshgrid((np.arange(N) + 0.5) / N * EXT - 8.0, -(np.arange(N) + 0.5) / N * EXT)  # row 0 is z=0
ZN, ZFAR = -3.47, -12.5
def limits(d):
    s = np.clip((d - 5.7) / 1.2, 0, 1); s = s * s * (3 - 2 * s)
    return -(0.372 - (0.372 - 0.250) * s) * d, (0.372 - (0.372 - 0.236) * s) * d
def tri(v, a, b):
    L = b - a
    t = np.mod(v - a, 2 * L)
    return a + np.where(t > L, 2 * L - t, t)
d0 = -gz
l0, r0 = limits(np.clip(d0, -ZN, -ZFAR))
outside = np.maximum.reduce([l0 - gx, gx - r0, gz - ZN, ZFAR - gz, np.zeros_like(gx)])
# outside the painted wedge the canvas is repeated as a mirrored fan around the painter: an isometry, so pads keep their shape
rr = np.hypot(gx, gz); th = np.arctan2(gx, -gz)
ll, lr = limits(np.clip(rr, -ZN, -ZFAR))
tl, tr = np.arctan(ll / np.clip(rr, -ZN, -ZFAR)), np.arctan(lr / np.clip(rr, -ZN, -ZFAR))
th2 = tri(th - tl, 0, tr - tl) + tl
fx = rr * np.sin(th2); fz = tri(-rr * np.cos(th2), ZFAR, ZN)
px, py = project(fx, np.full_like(fx, WATER), fz)
water = sample(src, px, py)
# gentle desaturated darkening far outside the painted footprint keeps the copies quieter
k = (1 - 0.12 * np.clip(outside / 4, 0, 1))[..., None]
water = np.clip(water * k, 0, 255).astype(np.uint8)
save('water.webp', water, 84)
Image.fromarray(water).save(DBG + '/water.jpg')

# ---- bridge atlas: strips rectified along the arc (u along the span, mirrored outside the frame) ----
AW = 1024; XV = 3.8
rows = {}
atlas = np.zeros((256, AW, 3), np.uint8); cur = 2
def strip(name, t0, t1, hpx):
    global cur
    u = (np.arange(AW) + 0.5) / AW * 2 * XV - XV
    t = t1 - (np.arange(hpx) + 0.5) / hpx * (t1 - t0)
    uu, tt = np.meshgrid(u, t)
    px, py = project(uu, deck(uu) + tt, np.full_like(uu, ZF))
    atlas[cur:cur + hpx] = sample(src, px, py)
    atlas[cur - 2:cur] = atlas[cur]; atlas[cur + hpx:cur + hpx + 2] = atlas[cur + hpx - 1]
    rows[name] = {'v0': 1 - (cur + hpx) / 256, 'v1': 1 - cur / 256, 't0': t0, 't1': t1}
    cur += hpx + 4
def post(name, xp, hpx=32):
    global cur
    y = deck(xp) - 0.04 + (np.arange(AW) + 0.5) / AW * (RAIL_H + 0.16)
    xx = xp - 0.085 + (np.arange(hpx) + 0.5) / hpx * 0.17
    yy, xg = np.meshgrid(y, xx)
    px, py = project(xg, yy, np.full_like(xg, ZF))
    atlas[cur:cur + hpx] = sample(src, px, py)
    atlas[cur - 2:cur] = atlas[cur]; atlas[cur + hpx:cur + hpx + 2] = atlas[cur + hpx - 1]
    rows[name] = {'v0': 1 - (cur + hpx) / 256, 'v1': 1 - cur / 256}
    cur += hpx + 4
strip('beam', -0.25, 0.02, 56)
strip('top', RAIL_H - 0.105, RAIL_H + 0.025, 40)
strip('mid', MID_H - 0.06, MID_H + 0.05, 32)
post('postA', -1.36); post('postB', 2.43)
# planks: the beam paint, greyed and warmed like trodden boards
pl = atlas[4:36].astype(np.float32)
grey = pl.mean(2, keepdims=True)
pl = np.clip((pl * 0.45 + grey * 0.55) * np.array([1.02, 0.98, 0.93]) * 0.95, 0, 255)
atlas[cur:cur + 28] = pl[:28]; atlas[cur - 2:cur] = atlas[cur]; atlas[cur + 28:cur + 30] = atlas[cur + 27]
rows['plank'] = {'v0': 1 - (cur + 28) / 256, 'v1': 1 - cur / 256}
save('bridge.webp', atlas, 88); Image.fromarray(atlas).save(DBG + '/bridge.jpg')

# ---- brush tile: mirrored 2x2 tile of real strokes, normalised around 0.8 ----
patch = src[560:816, 250:506].astype(np.float32)
lum = patch.mean(2)
hp = lum - cv2.GaussianBlur(lum, (0, 0), 14)
tone = patch / np.maximum(cv2.GaussianBlur(patch, (0, 0), 14), 1)
tile = np.clip(0.8 * (0.2 * tone + 0.8) * (1 + hp[..., None] / 255 * 0.55), 0, 1)
tile = np.concatenate([np.concatenate([tile, tile[:, ::-1]], 1), np.concatenate([tile[::-1], tile[::-1, ::-1]], 1)], 0)
print('brush mean', tile.mean())
Image.fromarray((tile * 255).astype(np.uint8)).save(os.path.join(OUT, 'brush.jpg'), quality=85)

# ---- leaf cutouts: strokes in colours lifted from the canvas, on transparent ground ----
def palette(x0, y0, x1, y1, n=400):
    reg = plate[y0:y1, x0:x1].reshape(-1, 3).astype(np.int32)
    reg = reg[(reg[:, 1] > reg[:, 2] + 18) & (reg[:, 1] > reg[:, 0] - 4)]
    reg = np.clip(reg * np.array([1.06, 1.1, 0.9]), 0, 255)
    return reg[rng.integers(0, len(reg), n)]
pal_willow = np.concatenate([palette(0, 0, 1600, 55), palette(560, 80, 900, 180), palette(950, 110, 1280, 180)])
pal_bright = np.concatenate([palette(700, 400, 1150, 520), palette(1300, 0, 1600, 60)])
A = Image.new('RGBA', (1024, 512), (0, 0, 0, 0)); dr = ImageDraw.Draw(A)
def dab(cx, cy, ang, ln, wd, col):
    dx, dy = math.cos(ang) * ln / 2, math.sin(ang) * ln / 2
    dr.line([(cx - dx, cy - dy), (cx + dx, cy + dy)], fill=tuple(int(c) for c in col) + (255,), width=wd)
def strands(x0, pal, seed):
    r2 = np.random.default_rng(seed)
    for s in range(11):  # each card: several hanging strands of short diagonal dabs
        sx = x0 + 14 + s * 21 + r2.uniform(-6, 6); ln = r2.uniform(330, 500)
        dark = r2.uniform(0.62, 1.05)
        y = 0
        while y < ln:
            fade = 1 - 0.25 * y / 512
            for side in (-1, 1):
                col = pal[r2.integers(len(pal))] * dark * fade * r2.uniform(0.85, 1.2)
                dab(sx + side * 5 + r2.uniform(-2, 2) + 6 * math.sin(y / 70 + s), y + r2.uniform(0, 6), math.pi / 2 - side * 0.45, r2.uniform(13, 22), 5, np.clip(col, 0, 255))
            y += r2.uniform(7, 11)
strands(0, pal_willow, 1); strands(256, np.concatenate([pal_willow, pal_bright]), 2)
def cluster(x0, y0, pal, seed, n=1500):
    r2 = np.random.default_rng(seed)
    cs = [(r2.uniform(56, 200), r2.uniform(56, 200), r2.uniform(36, 62)) for _ in range(11)]
    tone = [r2.uniform(0.78, 1.12) for _ in cs]
    for i in range(n):
        ci = r2.integers(len(cs)); cx, cy, rad = cs[ci]
        a = r2.uniform(0, 2 * math.pi); rr = rad * math.sqrt(r2.uniform(0, 1))
        x, y = cx + rr * math.cos(a), cy + rr * math.sin(a)
        if not (8 < x < 248 and 8 < y < 248): continue
        col = pal[r2.integers(len(pal))] * tone[ci] * r2.uniform(0.88, 1.1)
        dab(x0 + x, y0 + y, r2.uniform(0, math.pi), r2.uniform(9, 16), int(r2.integers(5, 8)), np.clip(col, 0, 255))
cluster(512, 0, pal_willow, 3); cluster(768, 0, np.concatenate([pal_bright, pal_willow]), 4)
cluster(512, 256, np.concatenate([pal_willow, pal_willow, pal_bright]), 5); cluster(768, 256, pal_bright, 6)
arr = np.array(A)  # bleed colour under transparent pixels so mipmaps do not darken the edges
rgb = arr[..., :3].copy(); al = arr[..., 3]
fill = cv2.inpaint(rgb, (al == 0).astype(np.uint8), 3, cv2.INPAINT_NS) if False else cv2.blur(rgb, (25, 25))
wsum = cv2.blur((al > 0).astype(np.float32), (25, 25))[..., None]
fill = np.where(wsum > 0.01, fill / np.maximum(wsum, 0.01), np.array([70, 110, 50]))
arr[..., :3] = np.where(al[..., None] > 0, rgb, np.clip(fill, 0, 255))
Image.fromarray(arr).save(os.path.join(OUT, 'leaves.webp'), quality=86, method=6); Image.fromarray(arr).save(DBG + '/leaves.png')

json.dump({'rows': rows, 'xv': XV}, open(os.path.join(OUT, 'baked.json'), 'w'), indent=1)
print(rows); print({f: os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)})
