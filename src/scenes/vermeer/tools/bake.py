"""Bakes the Vermeer room textures and calibration. Run from the repo root:
    python3 src/scenes/vermeer/tools/bake.py
Everything is derived from public/art/vermeer/original.jpg plus procedural paint."""
import json, math, os
import numpy as np, cv2
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
OUT = os.path.join(ROOT, 'src/scenes/vermeer/assets')
src = cv2.imread(os.path.join(ROOT, 'public/art/vermeer/original.jpg')).astype(np.float32)  # BGR
H, W = src.shape[:2]
rng = np.random.default_rng(7)

# ---- painter's camera (symmetric pinhole, gently pitched) -----------------------
F = 2310.0
EYE = 1.20
YH = 753.0  # horizon row
PITCH = math.atan((YH - H / 2) / F)
cp, sp = math.cos(PITCH), math.sin(PITCH)

def ray(px, py, d):
    x, y, z = (px - W / 2) / F, -(py - H / 2) / F, -1.0
    y2, z2 = y * cp - z * sp, y * sp + z * cp
    s = d / -z2
    return np.array([x * s, EYE + y2 * s, z2 * s])

def project(X, Y, Z):
    y, z = Y - EYE, Z
    yc, zc = y * cp + z * sp, -y * sp + z * cp
    return W / 2 + F * X / -zc, H / 2 - F * yc / -zc

# ---- room ------------------------------------------------------------------------
X0, X1, Z0, Z1, CEIL = -0.80, 3.40, -2.90, 3.30, 2.85
LEDGE_X, LEDGE_Y = -0.66, 0.80
HINGE = (-0.84, -2.114)
free_top = ray(191, 152, 2.55)
free_bot = ray(197, 1090, 2.55)
BAYS = [(-2.60 + 0.56 * i, -2.12 + 0.56 * i) for i in range(6)]
LOW = (0.84, 1.87); UPP = (1.95, 2.50)
SUN = np.array([0.45, -0.70, 0.55])

def save(name, bgr, q=88):
    cv2.imwrite(os.path.join(OUT, name), np.clip(bgr, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, q])

def tnoise(h, w, sx, sy):
    """Seamless-ish blurred noise in -1..1."""
    n = rng.standard_normal((h, w)).astype(np.float32)
    n = np.tile(n, (3, 3))
    n = cv2.GaussianBlur(n, (0, 0), sigmaX=sx, sigmaY=sy)[h:2 * h, w:2 * w]
    return n / (np.abs(n).max() + 1e-6)

def brush(h, w, amp=1.0):
    n = 0.5 * tnoise(h, w, 22, 14) + 0.3 * tnoise(h, w, 7, 2.5) + 0.25 * tnoise(h, w, 1.6, 4) + 0.12 * tnoise(h, w, 0.7, 0.7)
    return n * amp

def pushpull(img, m):
    prem = [img * m[..., None]]; ms = [m]
    while max(ms[-1].shape) > 1:
        h, w = ms[-1].shape
        size = (max(1, w // 2), max(1, h // 2))
        prem.append(cv2.resize(prem[-1], size, interpolation=cv2.INTER_AREA))
        ms.append(cv2.resize(ms[-1], size, interpolation=cv2.INTER_AREA))
    cur = prem[-1] / np.maximum(ms[-1][..., None], 1e-4)
    for i in range(len(ms) - 2, -1, -1):
        h, w = ms[i].shape
        up = cv2.resize(cur, (w, h), interpolation=cv2.INTER_LINEAR)
        up = cv2.GaussianBlur(up, (0, 0), 1.5)
        mm = np.clip(ms[i], 0, 1)[..., None]
        cur = prem[i] + (1 - mm) * up
    return cur

def med(x0, y0, x1, y1):
    return np.median(src[y0:y1, x0:x1].reshape(-1, 3), axis=0)

WALL_LIGHT = med(560, 200, 660, 300)
WALL_SHADE = med(215, 200, 260, 290)
FRAME_WOOD = med(60, 115, 150, 150)

# ---- paint.jpg: the canvas itself, used as projection source and swatch atlas -----
save('paint.jpg', src, 90)

# ---- back wall ------------------------------------------------------------------------
PPM = 320
bw, bh = int((X1 - X0) * PPM), int(CEIL * PPM)
xs = X0 + (np.arange(bw) + 0.5) / PPM
ys = CEIL - (np.arange(bh) + 0.5) / PPM
XX, YY = np.meshgrid(xs, ys)
PX, PY = project(XX, YY, np.full_like(XX, Z0))
warp = cv2.remap(src, PX.astype(np.float32), PY.astype(np.float32), cv2.INTER_AREA if False else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
obj = np.zeros((H, W), np.uint8)
polys = [
    [(0, 0), (212, 0), (212, H), (0, H)],
    [(255, 700), (130, 615), (185, 595), (330, 745), (440, 690), (555, 560), (560, 400), (640, 335), (800, 332), (872, 420), (885, 600),
     (1003, 650), (1015, 880), (1090, 950), (1090, 1300), (700, 1300), (700, H), (375, H), (395, 1300), (500, 1000), (515, 930), (300, 930), (250, 880)],
    [(860, 0), (W, 0), (W, 612), (860, 612)],
    [(0, 1040), (420, 1040), (420, H), (0, H)],
    [(1060, 925), (W, 925), (W, H), (1060, H)],
    [(685, 1150), (W, 1150), (W, H), (685, H)],
]
for p in polys:
    cv2.fillPoly(obj, [np.array(p, np.int32)], 255)
obj = cv2.dilate(obj, np.ones((25, 25), np.uint8))
obj[:38] = 255; obj[1600:] = 255; obj[:, 1422:] = 255
known_src = (obj == 0).astype(np.float32)
known = cv2.remap(known_src, PX.astype(np.float32), PY.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
known = (known > 0.99).astype(np.float32)
hard = cv2.erode(known, np.ones((5, 5), np.uint8))
known = np.clip(cv2.GaussianBlur(cv2.erode(hard, np.ones((31, 31), np.uint8)), (0, 0), 9) * 1.15, 0, 1) * hard
filled = pushpull(warp, hard)
soft = cv2.GaussianBlur(filled, (0, 0), 9)
k3 = known[..., None]
wall = k3 * warp + (1 - k3) * soft
grain = brush(bh, bw)[..., None]
wall *= 1 + (1 - k3) * 0.06 * grain
ramp = np.clip((XX - 0.9) / (X1 - 0.9), 0, 1)
shade = 1 - 0.24 * ramp ** 0.8
shade *= 1 - 0.10 * np.clip((YY - 2.15) / 0.7, 0, 1)
# quiet contact shade behind the table and chair, and at the skirting
blob = np.exp(-(((XX - 0.6) / 0.75) ** 2 + ((YY - 0.25) / 0.6) ** 2))
shade *= 1 - 0.16 * blob
wall *= shade[..., None]
save('wall_back.jpg', wall)

# ---- procedural plaster walls -----------------------------------------------------------
def plaster(wm, hm, ppm, lum):
    w, h = int(wm * ppm), int(hm * ppm)
    base = (0.55 * WALL_LIGHT + 0.45 * WALL_SHADE)
    img = np.ones((h, w, 3), np.float32) * base
    img *= (lum * (1 + 0.05 * brush(h, w)))[..., None]
    # warm/cool drift
    d = tnoise(h, w, 60, 40)[..., None]
    img *= 1 + d * np.array([-0.02, 0.0, 0.025], np.float32)
    return img

def window_patch(yw, zw):
    """Light arriving through the window plane at height yw, depth zw (0..1)."""
    inten = np.zeros_like(yw)
    for bi, (a, b) in enumerate(BAYS):
        for ti, (lo, hi) in enumerate((LOW, UPP)):
            m = (zw > a) & (zw < b) & (yw > lo) & (yw < hi)
            lead = np.minimum(np.abs(((zw - a) / 0.12) % 1 - 0.5), np.abs(((yw - lo) / 0.17) % 1 - 0.5)) < 0.06
            v = 1.0 if (bi == 0 and ti == 0) else 0.72
            inten = np.where(m, v * np.where(lead & (v < 1), 0.78, 1.0), inten)
    return inten

PW = 240
# right wall: u -> z, v -> y
rw_w, rw_h = int((Z1 - Z0) * PW), int(CEIL * PW)
zz, yy = np.meshgrid(Z0 + (np.arange(rw_w) + 0.5) / PW, CEIL - (np.arange(rw_h) + 0.5) / PW)
lum = 0.74 + 0.10 * np.exp(-((zz + 1.6) / 2.2) ** 2) - 0.07 * np.clip((yy - 2.0) / 0.85, 0, 1) - 0.05 * np.clip((0.5 - yy) / 0.5, 0, 1)
# faint reflected window glow (concept right-90), deliberately quiet
glow = cv2.GaussianBlur(window_patch(yy + 0.15, zz * 0.9 - 0.3).astype(np.float32), (0, 0), 9)
lum = lum * (1 + 0.13 * glow)
# second chair's soft shadow
lum *= 1 - 0.18 * np.exp(-(((zz - 0.6) / 0.32) ** 2 + ((yy - 0.45) / 0.5) ** 2))
img = plaster(Z1 - Z0, CEIL, PW, lum)
img *= (1 + glow * 0.05)[..., None] * np.array([0.93, 1.0, 1.04], np.float32) ** glow[..., None]
save('wall_right.jpg', img)

# entry wall: u -> x, v -> y
ew_w = int((X1 - X0) * PW)
xx, yy = np.meshgrid(X0 + (np.arange(ew_w) + 0.5) / PW, CEIL - (np.arange(rw_h) + 0.5) / PW)
lum = 0.80 - 0.10 * np.clip((xx - 0.5) / 2.9, 0, 1) - 0.06 * np.clip((yy - 2.0) / 0.85, 0, 1)
gl = np.exp(-(((xx + 0.42) / 0.3) ** 2 + ((yy - 1.35) / 0.75) ** 2))
lum *= 1 - 0.16 * np.exp(-(((xx - 1.07) / 0.55) ** 2 + ((yy - 0.2) / 0.35) ** 2))  # bench
lum *= 1 - 0.10 * np.exp(-(((xx - 0.52) / 0.10) ** 2)) * (yy < 2.1)  # door frame edge
save('wall_entry.jpg', plaster(X1 - X0, CEIL, PW, lum))

# tiling plaster and wood for kit geometry
p = np.ones((256, 256, 3), np.float32) * (0.55 * WALL_LIGHT + 0.45 * WALL_SHADE) * (1 + 0.06 * brush(256, 256))[..., None]
save('plaster.jpg', p, 90)
g = 0.55 * tnoise(256, 256, 1.0, 46) + 0.3 * tnoise(256, 256, 0.8, 12) + 0.2 * tnoise(256, 256, 3, 3)
wood = np.ones((256, 256, 3), np.float32) * np.array([128, 176, 214], np.float32) * (1 + 0.20 * g)[..., None]
seam = (np.abs(((np.arange(256) + 0.5) / 256 * 2) % 1 - 0.5) > 0.485).astype(np.float32)[None, :, None]
wood *= 1 - 0.35 * seam
save('wood.jpg', wood, 90)

# ---- floor -------------------------------------------------------------------------------
FP = 300
fw, fh = int((X1 - X0) * FP), int((Z1 - Z0) * FP)
fx, fz = np.meshgrid(X0 + (np.arange(fw) + 0.5) / FP, Z0 + (np.arange(fh) + 0.5) / FP)
T = 0.30
ux, uz = (fx - X0 + 0.07) / T, (fz - Z0 + 0.02) / T
ix, iz = np.floor(ux).astype(int), np.floor(uz).astype(int)
tr = rng.random((40, 40)).astype(np.float32)[ix % 40, iz % 40]
light_t = ((ix + iz) % 2 == 0)
dark = np.array([52, 44, 42], np.float32); pale = np.array([138, 162, 172], np.float32)
col = np.where(light_t[..., None], pale * (0.9 + 0.16 * tr[..., None]), dark * (0.85 + 0.4 * tr[..., None]))
vein = tnoise(fh, fw, 9, 3) * tnoise(fh, fw, 30, 30)
col *= (1 + np.where(light_t, 0.10, 0.25) * vein + 0.05 * brush(fh, fw))[..., None]
edge = np.minimum(np.minimum(ux % 1, 1 - ux % 1), np.minimum(uz % 1, 1 - uz % 1)) * T
col *= (1 - 0.35 * np.clip(1 - edge / 0.007, 0, 1))[..., None]
L = 0.74 + 0.20 * np.exp(-(((fx + 0.6) / 1.6) ** 2 + ((fz + 1.6) / 2.2) ** 2)) - 0.08 * np.clip((fx - 1.0) / 2.4, 0, 1)
t = (fx - X0) / SUN[0]
patch = window_patch(-SUN[1] * t, fz - SUN[2] * t).astype(np.float32)
patch = cv2.GaussianBlur(patch, (0, 0), 7)
L *= 1 + 0.38 * patch
def blob_rect(x0, x1, z0, z1, s, k):
    m = ((fx > x0) & (fx < x1) & (fz > z0) & (fz < z1)).astype(np.float32)
    return 1 - k * cv2.GaussianBlur(m, (0, 0), s * FP)
L *= blob_rect(-0.10, 1.22, -2.9, -1.82, 0.10, 0.55)        # table and cloth
L *= blob_rect(-0.38, 0.22, -2.74, -2.18, 0.09, 0.45)       # woman
L *= blob_rect(2.86, 3.4, 0.36, 0.84, 0.07, 0.40)           # second chair
L *= blob_rect(0.6, 1.54, 2.9, 3.3, 0.07, 0.42)            # bench
wallao = np.minimum(np.minimum(fx - LEDGE_X, X1 - fx), np.minimum(fz - Z0, Z1 - fz))
L *= 1 - 0.20 * np.clip(1 - wallao / 0.22, 0, 1) ** 2
col *= L[..., None]
col *= np.array([0.90, 0.98, 1.03], np.float32) ** patch[..., None]
save('floor.jpg', col, 86)

# ---- leaded glass leaf, rectified from the canvas -----------------------------------------
hx, hz = HINGE
fxw, fzw = free_top[0], free_top[2]
leaf_w = math.hypot(fxw - hx, fzw - hz)
yt, yb = free_top[1], free_bot[1]
gw, gh = 256, int(256 * (yt - yb) / leaf_w)
s, tt = np.meshgrid((np.arange(gw) + 0.5) / gw, (np.arange(gh) + 0.5) / gh)
def leaf_px(s):
    return project(hx + s * (fxw - hx), yt + tt * (yb - yt), hz + s * (fzw - hz))
px, py = leaf_px(s)
s_edge = float(s[0][np.argmax(px[gh // 2] > 46)])
s2 = np.where(s < s_edge, 2 * s_edge - s, s)
px, py = leaf_px(np.clip(s2, 0, 1))
glass = cv2.remap(src, px.astype(np.float32), py.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
save('glass.jpg', glass, 90)

# ---- Delft skirting tiles ------------------------------------------------------------------
im = Image.new('RGB', (512, 128), (214, 212, 198))
d = ImageDraw.Draw(im)
blue = (58, 84, 150)
for i in range(4):
    ox = i * 128
    r = np.random.default_rng(i + 3)
    d.rectangle([ox, 0, ox + 127, 127], fill=tuple(int(c + r.integers(-9, 9)) for c in (214, 212, 198)))
    cx, cy = ox + 64 + r.integers(-4, 4), 70
    d.line([(cx, cy + 34), (cx + r.integers(-5, 5), cy - 12)], fill=blue, width=4)
    for a in (-1, 1):
        d.line([(cx, cy + 14), (cx + a * 26, cy - 4 + r.integers(-6, 6))], fill=blue, width=4)
        d.ellipse([cx + a * 22 - 9, cy - 16, cx + a * 22 + 9, cy + 2], fill=blue)
    d.ellipse([cx - 13, cy - 38, cx + 13, cy - 12], fill=blue)
    d.ellipse([cx - 5, cy - 30, cx + 5, cy - 20], fill=(190, 196, 205))
    for qx, qy in ((ox + 6, 6), (ox + 121, 6), (ox + 6, 121), (ox + 121, 121)):
        d.ellipse([qx - 7, qy - 7, qx + 7, qy + 7], fill=blue)
    d.rectangle([ox, 0, ox + 127, 127], outline=(120, 116, 104), width=2)
tl = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR).astype(np.float32)
tl = cv2.GaussianBlur(tl, (0, 0), 1.1) * (1 + 0.07 * brush(128, 512))[..., None]
save('tiles.jpg', tl, 90)

# ---- view outside the open light ------------------------------------------------------------
o = np.zeros((512, 512, 3), np.float32)
vy = np.linspace(0, 1, 512)[:, None, None]
o[:] = (1 - vy) * np.array([236, 222, 200], np.float32) + vy * np.array([200, 222, 236], np.float32)
om = Image.new('RGB', (512, 512), (0, 0, 0)); mk = Image.new('L', (512, 512), 0)
do, dm = ImageDraw.Draw(om), ImageDraw.Draw(mk)
for (pts, c) in [([(0, 512), (0, 300), (90, 215), (180, 300), (180, 512)], (150, 96, 78)),
                 ([(150, 512), (150, 330), (250, 250), (330, 330), (330, 512)], (172, 128, 120)),
                 ([(300, 512), (300, 350), (512, 350), (512, 512)], (165, 140, 110))]:
    do.polygon(pts, fill=c); dm.polygon(pts, fill=255)
do.ellipse([350, 230, 520, 400], fill=(112, 128, 88)); dm.ellipse([350, 230, 520, 400], fill=255)
ob = cv2.cvtColor(np.array(om), cv2.COLOR_RGB2BGR).astype(np.float32); m = (np.array(mk).astype(np.float32) / 255)[..., None]
o = o * (1 - m) + ob * m
o = cv2.GaussianBlur(o, (0, 0), 5) * (1 + 0.05 * brush(512, 512))[..., None] * 1.06
save('outside.jpg', o, 85)

# ---- overhead-facing sample colours and calibration -------------------------------------------
def rgb(bgr):
    return [round(float(c), 1) for c in bgr[::-1]]
baked = {
    'camera': {'W': W, 'H': H, 'f': F, 'eye': EYE, 'yh': YH, 'pitch': math.degrees(PITCH), 'fov': math.degrees(2 * math.atan(H / 2 / F))},
    'room': {'x0': X0, 'x1': X1, 'z0': Z0, 'z1': Z1, 'ceil': CEIL, 'ledgeX': LEDGE_X, 'ledgeY': LEDGE_Y,
             'hinge': list(HINGE), 'bays': BAYS, 'low': LOW, 'upp': UPP, 'leafBottom': float(yb)},
    'palette': {'wallLight': rgb(WALL_LIGHT), 'wallShade': rgb(WALL_SHADE), 'frameWood': rgb(FRAME_WOOD)},
}
json.dump(baked, open(os.path.join(OUT, 'baked.json'), 'w'), indent=1)
print(baked, 'leaf', leaf_w, yt, yb, 's_edge', s_edge)
