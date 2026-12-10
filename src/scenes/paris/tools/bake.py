#!/usr/bin/env python3
"""Bake the Paris scene's source-derived assets.

    python3 src/scenes/paris/tools/bake.py

Inputs (never modified):
    public/art/paris/original.jpg                       the canvas (AIC 20684)
    references/paris/concepts/right-90.png              shop elevation study
Outputs: src/scenes/paris/assets/*  (textures + baked.json)

What it does
  1. masks.py turns the hand-digitised silhouettes in shapes.py into masks.
  2. Every movable thing (people, umbrellas, lamp, carriage) is removed from the
     canvas and the hole filled, giving clean plates for sky, buildings and
     ground.  Big holes are flagged in the alpha channel so the scene can fall
     back to authored materials instead of showing a smear.
  3. Each figure gets its own colour-padded front plate and an authored plate for
     the side the painter never saw, plus scanline profiles from which the scene
     lofts closed volumes that register with the canvas.
  4. Tileable setts / flagstone / brush / window / railing textures are built
     from colours measured on the canvas.
Deterministic: fixed seeds, no network, no model calls.
"""
import json
import math
from pathlib import Path

import cv2
import numpy as np

import masks as MK
import shapes as S

HERE = Path(__file__).resolve().parent
SCENE = HERE.parent
ROOT = SCENE.parents[2]
OUT = SCENE / 'assets'
OUT.mkdir(exist_ok=True)
SRC = ROOT / 'public/art/paris/original.jpg'
RIGHT = ROOT / 'references/paris/concepts/right-90.png'
rng = np.random.default_rng(1877)
import os
DEBUG_DIR = os.environ.get('PARIS_BAKE_DEBUG', '')   # optional folder for fit overlays

img = cv2.imread(str(SRC))  # BGR
assert img.shape[:2] == (S.H, S.W), img.shape
M = MK.build(img)
K = MK.kernel


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def pushpull(rgb, mask, k=9, max_iter=600):
    """Grow colours outward from mask until the whole image is filled."""
    acc = rgb.astype(np.float32) * (mask[..., None] > 0)
    w = (mask > 0).astype(np.float32)
    for _ in range(max_iter):
        if w.min() > 0:
            break
        bi = cv2.blur(acc, (k, k))
        bw = cv2.blur(w, (k, k))
        new = (w == 0) & (bw > 1e-3)
        if not new.any():
            break
        acc[new] = bi[new] / bw[new][:, None]
        w[new] = 1
    return np.clip(acc, 0, 255).astype(np.uint8)


def smooth_fill(rgb, mask, sigmas=(6, 14, 32, 70, 160, 400)):
    """Fill everything outside mask with a normalised blur of the colours inside it
    (finest scale that has support), so holes inherit only broad colour."""
    w0 = (mask > 0).astype(np.float32)
    src = rgb.astype(np.float32) * w0[..., None]
    acc = np.zeros_like(src)
    done = np.zeros_like(w0)
    for s_ in sigmas:
        bw = cv2.GaussianBlur(w0, (0, 0), s_)
        bc = cv2.GaussianBlur(src, (0, 0), s_) / np.maximum(bw, 1e-4)[..., None]
        t_ = np.clip((bw - 0.04) / 0.2, 0, 1) * (1 - done)
        acc += bc * t_[..., None]
        done += t_
    mean = src.reshape(-1, 3).sum(axis=0) / max(w0.sum(), 1)
    acc += mean * (1 - done)[..., None]
    out = src + acc * (1 - w0)[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)


def feather(mask, r):
    return cv2.GaussianBlur(mask.astype(np.float32) / 255.0, (0, 0), r)


def save_jpg(name, bgr, q=88):
    cv2.imwrite(str(OUT / name), bgr, [cv2.IMWRITE_JPEG_QUALITY, q])


def save_webp_rgba(name, bgr, alpha, q=86):
    from PIL import Image
    rgba = np.dstack([bgr[..., ::-1], np.clip(alpha * 255, 0, 255).astype(np.uint8)])
    Image.fromarray(rgba).save(str(OUT / name), 'WEBP', quality=q, method=6, exact=True)


def crop_ext(a, box, border=cv2.BORDER_REPLICATE):
    """Crop that may run outside the canvas (replicated or zero filled)."""
    x0, y0, x1, y1 = box
    l, t = max(0, -x0), max(0, -y0)
    r, b = max(0, x1 - S.W), max(0, y1 - S.H)
    sub = a[max(y0, 0):min(y1, S.H), max(x0, 0):min(x1, S.W)]
    if l or t or r or b:
        sub = cv2.copyMakeBorder(sub, t, b, l, r, border, value=0)
    return sub


def tileable(a):
    """Cross-fade an image with its half-shifted self so it wraps."""
    h, w = a.shape[:2]
    b = np.roll(a, (h // 2, w // 2), (0, 1))
    y = np.abs(np.linspace(-1, 1, h))[:, None]
    x = np.abs(np.linspace(-1, 1, w))[None, :]
    m = np.clip((np.maximum(x, y) - 0.6) / 0.35, 0, 1)
    m = m * m * (3 - 2 * m)
    if a.ndim == 3:
        m = m[..., None]
    return a * (1 - m) + b * m


def fbm(h, w, octaves=5, base=4, periodic_x=False, seed=0):
    r = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        n = base * 2 ** o
        g = r.random((max(2, n * h // max(h, w) + 2), n + 2)).astype(np.float32)
        if periodic_x:
            g[:, -2:] = g[:, :2]
        up = cv2.resize(g, (w + 2 * w // n + 1, h + 2 * h // n + 1), interpolation=cv2.INTER_CUBIC)
        out += amp * up[:h, :w]
        tot += amp
        amp *= 0.5
    return out / tot


baked = {
    'camera': {'W': S.W, 'H': S.H, 'cx': S.CX, 'yh': S.YH, 'f': S.F, 'eye': S.EYE, 'curbDrop': S.CURB_DROP},
    'tiles': {}, 'parts': [], 'palette': {}, 'lamp': {}, 'far': {},
}


def bgr_mean(mask):
    return [int(round(v)) for v in cv2.mean(img, mask=mask)[:3][::-1]]


# --------------------------------------------------------------------------
# 1. viewer start pose: symmetric pitched camera that best matches the canvas
# --------------------------------------------------------------------------
anchors = json.loads((ROOT / 'references/paris/anchors.json').read_text())['anchors']


def reproject(px, py, pitch, fov):
    v = np.array([px - S.CX, -(py - S.YH), -S.F])
    t = math.radians(pitch)
    fw = np.array([0, math.sin(t), -math.cos(t)])
    up = np.array([0, math.cos(t), math.sin(t)])
    f2 = (S.H / 2) / math.tan(math.radians(fov) / 2)
    d = v @ fw
    return S.W / 2 + f2 * v[0] / d, S.H / 2 - f2 * (v @ up) / d


best = None
for pitch in np.arange(-6.0, -2.0, 0.01):
    for fov in np.arange(52.0, 57.01, 0.02):
        e = 0.0
        for a in anchors:
            x, y = reproject(a['pixel'][0], a['pixel'][1], pitch, fov)
            e = max(e, math.hypot((x - a['pixel'][0]) / S.W, (y - a['pixel'][1]) / S.H))
        if best is None or e < best[0]:
            best = (e, float(pitch), float(fov))
baked['camera'].update({'pitch': round(best[1], 3), 'fov': round(best[2], 3), 'anchorMaxErr': round(best[0], 5)})
print('viewer pose: pitch %.2f fov %.2f  worst anchor error %.4f' % (best[1], best[2], best[0]))

# --------------------------------------------------------------------------
# 2. clean background plates
# --------------------------------------------------------------------------
occ = np.zeros((S.H, S.W), np.uint8)
for k in MK.MOVABLE:
    occ |= M[k]
occ = cv2.dilate(occ, K(5))
bg = cv2.inpaint(img, occ, 6, cv2.INPAINT_TELEA)
# big holes: keep only the low frequencies and flag them
n, lab, stats, _ = cv2.connectedComponentsWithStats(occ)
big = np.zeros_like(occ)
for i in range(1, n):
    if stats[i, cv2.CC_STAT_AREA] > 2600:
        big[lab == i] = 255
# slivers of ground left between figures hold only remnants of far walkers: treat as holes too
gfree = MK.poly(S.GROUND) & cv2.bitwise_not(cv2.dilate(occ, K(3)))
n2, lab2, stats2, _ = cv2.connectedComponentsWithStats(gfree)
for i in range(1, n2):
    if stats2[i, cv2.CC_STAT_AREA] < 9000:
        big[cv2.dilate((lab2 == i).astype(np.uint8) * 255, K(6)) > 0] = 255
dist = cv2.distanceTransform(big, cv2.DIST_L2, 5)
soft = cv2.GaussianBlur(bg, (0, 0), 9)
t = np.clip(dist / 14.0, 0, 1)[..., None]
bg = (bg * (1 - t) + soft * t).astype(np.uint8)
# validity: 0 inside a big hole, rising to 1 a little way outside it, so the scene
# cross-fades from the painter's marks to authored material instead of cutting
outside = np.maximum(cv2.distanceTransform(cv2.bitwise_not(big), cv2.DIST_L2, 5) - 4.0, 0)   # masks miss rib tips and soft rims


def validity(fade):
    v = np.clip(outside / fade, 0, 1)
    return v * v * (3 - 2 * v)


valid = validity(9.0)

# masonry comes from digitised silhouettes; sky is whatever is left above the ground
ground = M['ground']
build = np.zeros((S.H, S.W), np.uint8)
for pts in S.BUILDINGS.values():
    build |= MK.poly(pts)
build &= cv2.bitwise_not(ground)
sky = cv2.bitwise_not(build) & cv2.bitwise_not(ground)
sky[int(S.YH) + 60:, :] = 0

# buildings plate (full frame, alpha = painted building, not hidden by a mover)
build_src = build & (big == 0).astype(np.uint8) * 255
build_src = cv2.erode(build_src & cv2.bitwise_not(occ), K(3))
build_rgb = smooth_fill(bg, build_src, (4, 9, 20, 45, 100))
build_a = np.clip(feather(cv2.dilate(build, K(4)), 2.0) * 1.2, 0, 1) * validity(22.0)
save_webp_rgba('plate_build.webp', build_rgb, build_a)
baked['tiles']['build'] = {'file': 'plate_build.webp', 'box': [0, 0, S.W, S.H]}

# ground plate (alpha = detail is trustworthy; colour is always usable)
GY0 = 556
lum_bg = cv2.cvtColor(cv2.GaussianBlur(bg, (0, 0), 2), cv2.COLOR_BGR2GRAY)
ground_src = cv2.erode(ground & cv2.bitwise_not(cv2.dilate(occ, K(4))) & cv2.bitwise_not(big), K(3))
ground_src &= (lum_bg > 112).astype(np.uint8) * 255      # dark remnants and reflections must not seed the fills
g_rgb = smooth_fill(bg, ground_src | (ground & (outside > 3).astype(np.uint8) * 255))[GY0:]
g_a = (feather(ground, 1.5) * validity(26.0))[GY0:]
save_webp_rgba('plate_ground.webp', g_rgb, g_a, q=88)
baked['tiles']['ground'] = {'file': 'plate_ground.webp', 'box': [0, GY0, S.W, S.H]}
# low-frequency colour of the ground everywhere in frame (holes included)
g_low = smooth_fill(bg, cv2.erode(ground_src, K(5)), (14, 32, 70, 160, 400))
g_low = cv2.GaussianBlur(g_low, (0, 0), 14)[GY0:]
save_jpg('plate_ground_low.jpg', cv2.resize(g_low, (S.W // 4, (S.H - GY0) // 4), interpolation=cv2.INTER_AREA), 85)
baked['tiles']['groundLow'] = {'file': 'plate_ground_low.jpg', 'box': [0, GY0, S.W, S.H]}

# sky-only plate for the dome: real paint where the sky shows, the canvas's own
# row-by-row gradient everywhere a building or mover hid it
sky_src = cv2.erode(sky, K(12)) & cv2.bitwise_not(cv2.dilate(big, K(8))) & cv2.bitwise_not(cv2.dilate(occ, K(8)))
row_col = np.zeros((S.H, 3), np.float32)
row_ok = np.zeros(S.H, bool)
for y in range(40, int(S.YH)):
    mrow = sky_src[y] > 0
    if mrow.sum() > 150:
        row_col[y] = np.median(bg[y][mrow].astype(np.float32), axis=0)
        row_ok[y] = True
ys_ok = np.where(row_ok)[0]
for c in range(3):
    row_col[:, c] = np.interp(np.arange(S.H), ys_ok, row_col[ys_ok, c])
    row_col[:, c] = cv2.GaussianBlur(row_col[:, c].reshape(-1, 1), (0, 0), 14).ravel()
sky_fill = np.repeat(row_col[:, None, :], S.W, axis=1)
sky_keep = feather(sky_src, 5)[..., None]
sky_keep[:96] *= np.linspace(0, 1, 96)[:, None, None] ** 2    # the top rows sit in the frame's shadow
sky_plate = np.clip(bg * sky_keep + sky_fill * (1 - sky_keep), 0, 255).astype(np.uint8)


# --------------------------------------------------------------------------
# 3. palette measured on the canvas
# --------------------------------------------------------------------------
def region(x0, y0, x1, y1, exclude=occ):
    m = np.zeros((S.H, S.W), np.uint8)
    m[y0:y1, x0:x1] = 255
    return m & cv2.bitwise_not(exclude)


P = baked['palette']
P['skyLow'] = bgr_mean(region(180, 380, 420, 470) & sky)
P['skyMid'] = bgr_mean(region(200, 150, 430, 260) & sky)
P['skyTop'] = bgr_mean(region(300, 10, 760, 60) & sky)
P['stone'] = bgr_mean(region(460, 170, 560, 400))
P['stoneLeft'] = bgr_mean(region(10, 130, 120, 370))
P['stoneShade'] = bgr_mean(region(590, 330, 700, 430))
P['slate'] = bgr_mean(region(360, 262, 430, 300))
P['chimney'] = bgr_mean(region(470, 92, 550, 112))
P['shopDark'] = bgr_mean(region(470, 520, 560, 590))
P['red'] = bgr_mean(region(1410, 520, 1480, 760))
P['green'] = bgr_mean(region(1420, 850, 1540, 1000))
P['sidewalk'] = bgr_mean(region(740, 1020, 800, 1290))
P['sidewalkFar'] = bgr_mean(region(1130, 890, 1170, 990))
P['curbStone'] = bgr_mean(region(700, 1120, 760, 1300))
P['roadNear'] = bgr_mean(region(100, 1000, 600, 1280))
P['roadMid'] = bgr_mean(region(250, 720, 540, 860))
P['roadFar'] = bgr_mean(region(300, 630, 420, 680))
P['lampGreen'] = bgr_mean(cv2.erode(M['lamp'], K(3)) & region(790, 600, 860, 960, np.zeros_like(occ)))
P['umbTop'] = bgr_mean(cv2.erode(M['umb1_top'], K(6)))
P['umbUnder'] = bgr_mean(cv2.erode(M['umb2_under'], K(6)))
P['coat'] = bgr_mean(region(1040, 900, 1110, 1150, np.zeros_like(occ)) & M['man'])
P['coatLit'] = bgr_mean(region(860, 720, 930, 900, np.zeros_like(occ)) & M['man'])
P['trouser'] = bgr_mean(region(940, 1100, 990, 1290, np.zeros_like(occ)) & M['man'])
P['dress'] = bgr_mean(region(1240, 720, 1340, 950, np.zeros_like(occ)) & M['woman'])
P['dressDark'] = bgr_mean(region(1250, 1100, 1400, 1290, np.zeros_like(occ)) & M['woman'])
P['passerCoat'] = bgr_mean(region(1580, 700, 1680, 1250, np.zeros_like(occ)) & M['passerby'])
P['hat'] = bgr_mean(region(975, 455, 1040, 515, np.zeros_like(occ)))
P['shaft'] = bgr_mean(M['shaft1'] & region(1100, 480, 1120, 700, np.zeros_like(occ)))
P['haze'] = bgr_mean(region(170, 470, 300, 540))

# --------------------------------------------------------------------------
# 4. figure plates + loft profiles
# --------------------------------------------------------------------------
def fig_tile(name, mask, box, mirror_x=None, inset=3, rim=0, fill_gaps=None):
    """Front plate: figure colours padded outward so loft edges never show background."""
    x0, y0, x1, y1 = box
    sub = crop_ext(img, box)
    m = crop_ext(mask, box, cv2.BORDER_CONSTANT)
    if mirror_x is not None:  # the cropped passerby: complete him about his own axis
        ax = int(round(mirror_x - x0))
        for x in range(ax, sub.shape[1]):
            sx = 2 * ax - x
            if 0 <= sx < sub.shape[1] and x + x0 >= S.W - 2:
                sub[:, x] = sub[:, sx]
                m[:, x] = m[:, sx]
    # stay a few pixels inside the silhouette (its rim is mixed with background) and pad
    # outward with the local interior colour, so the lofted sides never show a streak
    core = cv2.erode(m, K(inset))
    if rim:
        # a segmentation rim that is much lighter than the cloth just inside it is wet
        # pavement, not the figure: leave it to the fill
        deep = cv2.erode(m, K(rim))
        expect = smooth_fill(sub, deep, (4, 9, 20, 45, 100, 300)).astype(np.float32).sum(axis=2)
        lum = sub.astype(np.float32).sum(axis=2)
        stray = ((lum - expect > 54) & (deep == 0)).astype(np.uint8) * 255
        core &= cv2.bitwise_not(cv2.dilate(stray, K(2)))
    if fill_gaps is not None:
        # pavement seen between the legs would wrap onto the single lofted volume:
        # the gap takes the shadowed cloth of the legs beside it
        gy0, col = fill_gaps
        gm = np.zeros(m.shape[:2], np.uint8)
        lum3 = sub.astype(np.int32).sum(axis=2)
        for r_ in range(max(gy0 - y0, 0), m.shape[0]):
            xs = np.where(m[r_] > 0)[0]
            if len(xs) > 8:
                seg = slice(xs[0], xs[-1] + 1)
                gm[r_, seg] = ((m[r_, seg] == 0) | (lum3[r_, seg] > 590)) * 255
        gm = cv2.dilate(gm, K(2))
        core &= cv2.bitwise_not(gm)
    out = smooth_fill(sub, core, (2.5, 5, 10, 22, 50, 120, 300))
    if fill_gaps is not None:
        gw = cv2.GaussianBlur(gm.astype(np.float32) / 255, (0, 0), 1.5)[..., None]
        out = np.clip(out * (1 - gw) + np.array(col, np.float32) * gw, 0, 255).astype(np.uint8)
    baked['tiles'][name] = {'file': name + '.jpg', 'box': list(box)}
    return out, m


def rows_profile(mask, y0, y1, step=3, mirror_x=None, extend_to=None):
    rows = []
    for y in range(y0, min(y1, S.H - 1) + 1, step):
        xs = np.where(mask[y] > 0)[0]
        if len(xs) == 0:
            continue
        # largest contiguous run
        cuts = np.where(np.diff(xs) > 2)[0]
        segs = np.split(xs, cuts + 1)
        seg = max(segs, key=len)
        xl, xr = float(seg[0]), float(seg[-1] + 1)
        if mirror_x is not None:
            xr = 2 * mirror_x - xl
        rows.append([float(y), xl, xr])
    if len(rows) < 2:
        return rows
    a = np.array(rows)
    # light smoothing of the widths
    k = np.array([1, 2, 3, 2, 1], np.float32)
    k /= k.sum()
    for c in (1, 2):
        pad = np.pad(a[:, c], 2, mode='edge')
        a[:, c] = np.convolve(pad, k, mode='valid')
    rows = a.tolist()
    if extend_to is not None:
        last = rows[-1]
        y = last[0]
        while y + step < extend_to:
            y += step
            rows.append([y, last[1], last[2]])
        rows.append([float(extend_to), last[1], last[2]])
    return [[round(v, 1) for v in r] for r in rows]


def part(fig, name, mask, poly, d, tile, ratio=0.7, zoff=0.0, min_half=0.02, max_half=0.2,
         mirror_x=None, extend_to=None, step=3, back=None, rows=None):
    pm = MK.poly(poly) & mask
    ys = np.where(pm.any(axis=1))[0]
    if len(ys) == 0:
        print('  ! empty part', fig, name)
        return
    y0, y1 = (int(ys.min()), int(ys.max())) if rows is None else rows
    prof = rows_profile(pm, y0, y1, step, mirror_x, extend_to)
    baked['parts'].append({'fig': fig, 'name': name, 'd': d, 'zoff': zoff, 'ratio': ratio,
                           'minHalf': min_half, 'maxHalf': max_half, 'tile': tile, 'rows': prof,
                           'back': back})


def brush_noise(h, w, seed, amp=10.0):
    r = np.random.default_rng(seed)
    n = r.normal(0, 1, (h, w)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), 1.2) * 2.2 + cv2.GaussianBlur(n, (0, 0), 5) * 5
    return n * amp / 4.0


def authored(tile, seed, blur=6.0):
    """Start of an 'other side' plate: front colours without the front's drawing."""
    out = cv2.GaussianBlur(tile, (0, 0), blur).astype(np.float32)
    out += brush_noise(tile.shape[0], tile.shape[1], seed)[..., None]
    return out


def cloth_from(strip_box, out_h, out_w, seed, gain=1.0):
    """Brushwork for a surface the painter never saw: the high-pass of one of his own
    clean strips of that cloth, laid down several times at random offsets and flips so
    it neither repeats nor carries the strip's drawing.  Zero-mean; add it to a colour."""
    x0, y0, x1, y1 = strip_box
    strip = img[y0:y1, x0:x1].astype(np.float32)
    hp = np.clip(strip - cv2.GaussianBlur(strip, (0, 0), 9), -16, 16)   # strokes, never a drawn edge
    h, w = hp.shape[:2]
    r = np.random.default_rng(seed)
    out = np.zeros((out_h, out_w, 3), np.float32)
    for k in range(4):
        t = hp[::(-1 if k & 1 else 1), ::(-1 if k & 2 else 1)]
        t = np.concatenate([t, t[::-1]], axis=0)
        t = np.concatenate([t, t[:, ::-1]], axis=1)
        t = np.tile(t, (out_h // (2 * h) + 2, out_w // (2 * w) + 2, 1))
        oy, ox = int(r.integers(0, 2 * h)), int(r.integers(0, 2 * w))
        out += t[oy:oy + out_h, ox:ox + out_w]
    return out * (gain / 2.0)


def fill_poly(a, pts, box, col_bgr, soft=3.0, alpha=1.0):
    x0, y0 = box[0], box[1]
    m = np.zeros(a.shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array([(x - x0, y - y0) for x, y in pts], np.int32)], 255)
    w = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), soft)[..., None] * alpha
    a[:] = a * (1 - w) + np.array(col_bgr, np.float32) * w


def stroke(a, pts, box, col_bgr, width=2, soft=1.0, alpha=1.0):
    x0, y0 = box[0], box[1]
    m = np.zeros(a.shape[:2], np.uint8)
    cv2.polylines(m, [np.array([(x - x0, y - y0) for x, y in pts], np.int32)], False, 255, width, cv2.LINE_AA)
    w = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), soft)[..., None] * alpha
    a[:] = a * (1 - w) + np.array(col_bgr, np.float32) * w


def rgb(c):
    return (c[2], c[1], c[0])


# ---- the man ---------------------------------------------------------------
MAN_D, WOMAN_D, PASS_D = 2.75, 2.85, 2.15
man_box = (800, 420, 1250, 1350)
hand_poly = [(1080, 736), (1110, 733), (1116, 760), (1113, 802), (1100, 817), (1084, 806), (1079, 770)]
no_hand = M['man'] & ~cv2.dilate(MK.poly(hand_poly) | M['shaft1'] | MK.poly([(1076, 770), (1102, 770), (1102, 808), (1076, 808)]), K(3))
man_front, _ = fig_tile('fig_man', no_hand, man_box, rim=9, fill_gaps=(1000, (40, 42, 44)))
save_jpg('fig_man.jpg', man_front, 90)
hand_box = (1060, 715, 1135, 835)
hand_t, _ = fig_tile('fig_hand', MK.poly(hand_poly) & M['man'], hand_box, inset=2)
save_jpg('fig_hand.jpg', hand_t, 90)

mb = authored(man_front, 11, 5.0)
coat, lit, trou = np.array(rgb(P['coat']), np.float32), np.array(rgb(P['coatLit']), np.float32), np.array(rgb(P['trouser']), np.float32)
x0, y0 = man_box[0], man_box[1]
hh, ww = mb.shape[:2]
# coat back: one continuous length from collar to hem, in his coat's colours with the
# brushwork of its cleanest dark passage (canvas x 1048-1092, y 800-1000)
coat_poly = [(820, 648), (960, 640), (1045, 640), (1240, 700), (1240, 870), (1140, 880), (1140, 1222), (820, 1222)]
gx = np.clip((np.arange(ww)[None, :] + x0 - 842) / 150.0, 0, 1)[..., None]
gx = gx * gx * (3 - 2 * gx)
gy = np.clip((np.arange(hh)[:, None] + y0 - 660) / 560.0, 0, 1)[..., None]
cloth = (lit * 0.92) * (1 - gx) + (coat * 1.12) * gx        # lit from the painter's left, as the front is
cloth = cloth * (1.08 - 0.16 * gy) + cloth_from((1048, 800, 1092, 1000), hh, ww, 12, 1.3)
cm = np.zeros((hh, ww), np.uint8)
cv2.fillPoly(cm, [np.array([(x - x0, y - y0) for x, y in coat_poly], np.int32)], 255)
cw = cv2.GaussianBlur(cm.astype(np.float32) / 255, (0, 0), 3)[..., None]
mb = mb * (1 - cw) + cloth * cw
dk = coat * 0.5
# tailoring: yoke, shaped side-back seams, centre seam, waist seam with two buttons, vent, skirt folds
stroke(mb, [(905, 700), (960, 688), (1010, 686), (1060, 690), (1105, 704)], man_box, dk, 3, 2.0, 0.45)
stroke(mb, [(985, 660), (983, 900), (981, 1000)], man_box, dk, 3, 1.5, 0.8)
stroke(mb, [(912, 716), (930, 800), (948, 905)], man_box, dk, 3, 1.8, 0.6)
stroke(mb, [(1070, 716), (1048, 800), (1020, 905)], man_box, dk, 3, 1.8, 0.6)
stroke(mb, [(900, 905), (1062, 905)], man_box, dk, 3, 1.5, 0.6)
for bx in (950, 1014):
    cv2.circle(mb, (bx - x0, 905 - y0), 5, (coat * 0.35).tolist(), -1, cv2.LINE_AA)
    cv2.circle(mb, (bx - 1 - x0, 904 - y0), 2, (lit * 1.5).tolist(), -1, cv2.LINE_AA)
stroke(mb, [(981, 1000), (980, 1218)], man_box, coat * 0.35, 5, 2.0, 0.75)
for fx, top, a_ in ((905, 930, 0.4), (940, 960, 0.3), (1030, 950, 0.35), (1075, 925, 0.45), (1105, 980, 0.3)):
    stroke(mb, [(fx, top), (fx - 6 if fx < 985 else fx + 6, 1090), (fx - 10 if fx < 985 else fx + 10, 1216)], man_box, dk, 5, 3.5, a_)
    stroke(mb, [(fx + 9, top + 20), (fx + 4 if fx < 985 else fx + 15, 1210)], man_box, lit * 1.15, 4, 3.5, a_ * 0.5)
# sleeves hang beside the body: a shadow where each meets it, and the cuff
stroke(mb, [(872, 720), (862, 900), (866, 1010)], man_box, dk, 5, 3.0, 0.6)
stroke(mb, [(1104, 716), (1118, 800), (1128, 860)], man_box, dk, 5, 3.0, 0.6)
stroke(mb, [(826, 1214), (1136, 1214)], man_box, coat * 0.4, 5, 2.5, 0.7)           # hem shadow
# trousers and shoes below the hem are his own paint
mb[1222 - y0:, :] = man_front[1222 - y0:, :]
# back of the head: hair with the painter's dark strokes, ears, neck, a line of linen, coat collar
hair = np.array((30, 38, 52), np.float32) + cv2.GaussianBlur(cloth_from((968, 462, 1040, 514), 90, 124, 14, 1.0), (0, 0), 0.8)
hm_ = np.zeros((hh, ww), np.uint8)
cv2.fillPoly(hm_, [np.array([(x - x0, y - y0) for x, y in [(950, 553), (1058, 553), (1060, 606), (1046, 630), (962, 630), (948, 606)]], np.int32)], 255)
hw_ = cv2.GaussianBlur(hm_.astype(np.float32) / 255, (0, 0), 2.5)[..., None]
patch = np.zeros_like(mb)
patch[548 - y0:548 - y0 + 90, 942 - x0:942 - x0 + 124] = hair
mb = mb * (1 - hw_) + patch * hw_
for ex in (951, 1056):
    fill_poly(mb, [(ex - 5, 578), (ex + 5, 578), (ex + 5, 604), (ex - 5, 604)], man_box, (126, 148, 186), 2.0, 0.85)   # ears
fill_poly(mb, [(968, 620), (1040, 620), (1038, 634), (970, 634)], man_box, (120, 142, 178), 2.0)                    # neck
fill_poly(mb, [(964, 632), (1044, 632), (1045, 640), (963, 640)], man_box, (214, 218, 220), 1.2, 0.9)               # linen
fill_poly(mb, [(940, 640), (1066, 640), (1090, 676), (920, 676)], man_box, (coat * 0.78).tolist(), 2.5)             # coat collar
stroke(mb, [(922, 676), (1005, 668), (1088, 676)], man_box, dk, 3, 1.5, 0.6)
mb += brush_noise(hh, ww, 13, 4)[..., None]
save_jpg('fig_man_back.jpg', np.clip(mb, 0, 255).astype(np.uint8), 88)
baked['tiles']['fig_man_back'] = {'file': 'fig_man_back.jpg', 'box': list(man_box)}

mm = M['man']
part('man', 'hat', mm, [(955, 440), (1060, 440), (1060, 524), (955, 524)], MAN_D, 'fig_man', 1.0, 0, 0.05, 0.12, back=P['hat'])
part('man', 'brim', mm, [(925, 519), (1085, 519), (1085, 557), (925, 557)], MAN_D, 'fig_man', 1.05, 0, 0.05, 0.17, back=P['hat'])
part('man', 'head', mm, [(948, 552), (1058, 552), (1058, 625), (1048, 654), (960, 654), (948, 610)], MAN_D, 'fig_man', 0.98, 0.0, 0.05, 0.115)
part('man', 'torso', mm, [(815, 640), (1085, 640), (1128, 690), (1131, 860), (1136, 940), (1126, 1222), (815, 1222)],
     MAN_D, 'fig_man', 0.6, 0, 0.1, 0.2)
part('man', 'legL', mm, [(890, 1196), (1009, 1196), (1011, 1309), (890, 1309)], MAN_D, 'fig_man', 0.95, 0.02, 0.04, 0.1, extend_to=1338)
part('man', 'legR', mm, [(1011, 1196), (1115, 1196), (1115, 1309), (1011, 1309)], MAN_D, 'fig_man', 0.95, -0.03, 0.04, 0.1, extend_to=1338)
part('man', 'arm', mm, [(1120, 690), (1165, 722), (1205, 758), (1226, 800), (1220, 846), (1196, 864), (1150, 866),
                        (1112, 850), (1104, 836), (1112, 800), (1118, 760), (1124, 720)], MAN_D, 'fig_man', 0.9, 0.1, 0.035, 0.075)
part('man', 'hand', mm, hand_poly, MAN_D, 'fig_hand', 0.8, 0.2, 0.02, 0.04)

# ---- the woman -------------------------------------------------------------
wom_box = (1140, 470, 1560, 1330)
wom_front, _ = fig_tile('fig_woman', M['woman'], wom_box, rim=9)
save_jpg('fig_woman.jpg', wom_front, 90)
wb = authored(wom_front, 21, 7.0)
dress, ddark = np.array(rgb(P['dress']), np.float32), np.array(rgb(P['dressDark']), np.float32)
wx0, wy0 = wom_box[0], wom_box[1]
wh, ww2 = wb.shape[:2]
# the skirt's own painted folds serve the back, each row turned about the middle of her
# silhouette on that row; the bodice is her dress colour with its brushwork
wm = M['woman'][wy0:min(wy0 + wh, img.shape[0]), wx0:wx0 + ww2] > 0
flipped = wb.copy()
for r_ in range(1000 - wy0, wm.shape[0]):
    xs = np.where(wm[r_])[0]
    if len(xs) < 40:
        continue
    l_, r2 = xs[0] + 3, xs[-1] - 3
    flipped[r_, l_:r2 + 1] = wom_front[r_, l_:r2 + 1][::-1]
ramp = np.clip((np.arange(wh)[:, None] + wy0 - 1000) / 40.0, 0, 1)[..., None]
wb = wb * (1 - ramp) + flipped * ramp
bod = dress * (1.05 - 0.12 * np.clip((np.arange(wh)[:, None] + wy0 - 680) / 320.0, 0, 1)[..., None]) \
    + cloth_from((1236, 790, 1278, 900), wh, ww2, 23, 1.2)
bm = np.zeros((wh, ww2), np.uint8)
cv2.fillPoly(bm, [np.array([(x - wx0, y - wy0) for x, y in [(1150, 668), (1440, 668), (1470, 1000), (1150, 1000)]], np.int32)], 255)
bw_ = cv2.GaussianBlur(bm.astype(np.float32) / 255, (0, 0), 10)[..., None]
wb = wb * (1 - bw_) + bod * bw_
dkw = dress * 0.55
stroke(wb, [(1296, 676), (1297, 860), (1300, 1010)], wom_box, dkw, 3, 1.5, 0.75)                     # centre-back closing
for i_ in range(14):
    cv2.circle(wb, (1297 - wx0, 690 + i_ * 23 - wy0), 3, (dress * 0.35).tolist(), -1, cv2.LINE_AA)   # its buttons
stroke(wb, [(1248, 690), (1262, 800), (1282, 930)], wom_box, dkw, 3, 2.0, 0.55)                      # princess seams
stroke(wb, [(1346, 690), (1332, 800), (1314, 930)], wom_box, dkw, 3, 2.0, 0.55)
stroke(wb, [(1215, 700), (1206, 820), (1196, 940)], wom_box, dkw, 5, 3.0, 0.5)                       # sleeves against the body
stroke(wb, [(1378, 700), (1390, 820), (1402, 940)], wom_box, dkw, 5, 3.0, 0.5)
fill_poly(wb, [(1190, 950), (1410, 950), (1440, 1040), (1168, 1040)], wom_box, (ddark * 0.8).tolist(), 9.0, 0.55)   # gathered overskirt
for i in range(6):   # bustle folds over the painted skirt
    xx = 1222 + i * 34
    stroke(wb, [(xx + 14, 1010), (xx + 4, 1120), (xx, 1250)], wom_box, ddark * 0.5, 5, 3.5, 0.4)
fill_poly(wb, [(1226, 548), (1352, 548), (1354, 600), (1344, 646), (1250, 650), (1228, 612)], wom_box, (26, 29, 38), 3.0)   # hair
fill_poly(wb, [(1222, 486), (1356, 486), (1360, 572), (1220, 572)], wom_box, (30, 28, 27), 4.0)                              # fur toque
hmw = np.zeros((wh, ww2), np.uint8)
cv2.fillPoly(hmw, [np.array([(x - wx0, y - wy0) for x, y in [(1232, 500), (1350, 500), (1354, 600), (1340, 640), (1250, 642), (1228, 606)]], np.int32)], 255)
hww = cv2.GaussianBlur(hmw.astype(np.float32) / 255, (0, 0), 3)[..., None]
wb = wb + cloth_from((1236, 790, 1278, 900), wh, ww2, 24, 0.9) * hww
fill_poly(wb, [(1262, 566), (1336, 562), (1340, 606), (1300, 626), (1262, 610)], wom_box, (38, 43, 56), 5.0, 0.6)          # chignon catching light
fill_poly(wb, [(1232, 640), (1342, 638), (1356, 672), (1222, 676)], wom_box, (30, 34, 46), 3.0)                            # fur collar
wb += brush_noise(wh, ww2, 22, 4)[..., None]
save_jpg('fig_woman_back.jpg', np.clip(wb, 0, 255).astype(np.uint8), 88)
baked['tiles']['fig_woman_back'] = {'file': 'fig_woman_back.jpg', 'box': list(wom_box)}

wm = M['woman']
part('woman', 'hat', wm, [(1222, 484), (1362, 484), (1362, 560), (1222, 560)], WOMAN_D, 'fig_woman', 0.92, -0.02, 0.05, 0.13)
part('woman', 'head', wm, [(1222, 556), (1362, 556), (1358, 612), (1346, 652), (1240, 657), (1226, 622)], WOMAN_D, 'fig_woman', 0.92, 0, 0.05, 0.11)
part('woman', 'torso', wm, [(1160, 645), (1350, 645), (1372, 690), (1384, 760), (1392, 850), (1402, 950), (1416, 1048), (1160, 1048)],
     WOMAN_D, 'fig_woman', 0.66, 0, 0.07, 0.17)
part('woman', 'skirt', wm, [(1160, 1036), (1545, 1036), (1545, 1309), (1160, 1309)], WOMAN_D, 'fig_woman', 0.95, -0.12, 0.15, 0.4, extend_to=1316)
part('woman', 'armR', wm, [(1350, 660), (1392, 700), (1402, 745), (1411, 800), (1424, 850), (1438, 900), (1446, 935),
                           (1432, 960), (1412, 966), (1400, 950), (1392, 850), (1384, 760), (1372, 690)], WOMAN_D, 'fig_woman', 0.9, 0.02, 0.03, 0.06)
part('woman', 'armL', wm, [(1165, 690), (1222, 690), (1222, 812), (1150, 812), (1150, 735)], WOMAN_D, 'fig_woman', 0.8, 0.07, 0.03, 0.06)

# ---- the cropped passerby (seen from behind; his front is authored) ---------
pas_box = (1420, 410, 1960, 1380)
pas_front, _ = fig_tile('fig_passerby', M['passerby'], pas_box, mirror_x=1690, rim=9)
save_jpg('fig_passerby.jpg', pas_front, 90)
pb = authored(pas_front, 31, 6.0)
pc = np.array(rgb(P['passerCoat']), np.float32)
HX = 1672   # head axis
skin, skin_d = (150, 172, 208), (112, 132, 172)
fill_poly(pb, [(HX - 44, 540), (HX + 44, 540), (HX + 46, 575), (HX + 34, 606), (HX, 618), (HX - 34, 606), (HX - 46, 575)], pas_box, skin, 3.0)
fill_poly(pb, [(HX - 46, 548), (HX - 34, 548), (HX - 36, 590), (HX - 48, 580)], pas_box, skin_d, 3.0, 0.7)       # cheek shade
fill_poly(pb, [(HX - 40, 578), (HX + 40, 578), (HX + 36, 608), (HX, 624), (HX - 36, 608)], pas_box, (70, 76, 86), 3.0, 0.92)   # beard
stroke(pb, [(HX - 24, 579), (HX - 6, 584), (HX, 582), (HX + 6, 584), (HX + 24, 579)], pas_box, (52, 56, 66), 5, 1.5)          # moustache
stroke(pb, [(HX - 3, 552), (HX - 5, 572), (HX + 3, 575)], pas_box, skin_d, 3, 1.5, 0.9)                                     # nose
for sx in (-1, 1):
    stroke(pb, [(HX + sx * 26, 549), (HX + sx * 10, 547)], pas_box, (40, 44, 58), 3, 1.0)                                    # brows
    stroke(pb, [(HX + sx * 24, 556), (HX + sx * 13, 556)], pas_box, (34, 34, 40), 3, 0.8)                                    # eyes
fill_poly(pb, [(HX - 46, 538), (HX + 46, 538), (HX + 46, 546), (HX - 46, 546)], pas_box, (30, 32, 36), 2.0, 0.6)            # brim shadow
# shirt front, tie, lapels, buttons
BX = 1690
fill_poly(pb, [(BX - 38, 606), (BX + 38, 606), (BX + 6, 716), (BX - 6, 716)], pas_box, (226, 228, 230), 2.0)
fill_poly(pb, [(BX - 14, 612), (BX + 14, 612), (BX + 6, 640), (BX + 10, 700), (BX, 714), (BX - 10, 700), (BX - 6, 640)], pas_box, (38, 34, 34), 1.5)
stroke(pb, [(BX - 44, 606), (BX - 8, 720), (BX - 6, 1300)], pas_box, pc * 0.5, 4, 1.5, 0.8)
stroke(pb, [(BX + 44, 606), (BX + 8, 720)], pas_box, pc * 0.5, 4, 1.5, 0.8)
fill_poly(pb, [(BX - 70, 600), (BX - 38, 606), (BX - 6, 720), (BX - 60, 690)], pas_box, (pc * 1.25).tolist(), 3.0, 0.6)
fill_poly(pb, [(BX + 70, 600), (BX + 38, 606), (BX + 6, 720), (BX + 60, 690)], pas_box, (pc * 1.15).tolist(), 3.0, 0.6)
for by in (780, 870, 960):
    cv2.circle(pb, (BX - 22 - pas_box[0], by - pas_box[1]), 6, (pc * 0.45).tolist(), -1, cv2.LINE_AA)
pb += brush_noise(pb.shape[0], pb.shape[1], 32, 5)[..., None]
save_jpg('fig_passerby_back.jpg', np.clip(pb, 0, 255).astype(np.uint8), 88)
baked['tiles']['fig_passerby_back'] = {'file': 'fig_passerby_back.jpg', 'box': list(pas_box)}

pm_ = M['passerby']
arm_poly = [(1562, 640), (1530, 665), (1500, 700), (1478, 740), (1458, 775), (1445, 810), (1447, 850), (1462, 880),
            (1490, 895), (1520, 890), (1550, 872), (1555, 800), (1558, 720), (1565, 660)]
part('passerby', 'hat', pm_, [(1600, 428), (1686, 428), (1686, 521), (1600, 521)], PASS_D, 'fig_passerby', 1.0, 0, 0.05, 0.12, mirror_x=HX)
part('passerby', 'brim', pm_, [(1588, 517), (1686, 517), (1686, 539), (1588, 539)], PASS_D, 'fig_passerby', 1.05, 0, 0.05, 0.16, mirror_x=HX)
part('passerby', 'head', pm_, [(1604, 536), (1686, 536), (1686, 604), (1610, 604)], PASS_D, 'fig_passerby', 1.0, 0, 0.05, 0.11, mirror_x=HX)
part('passerby', 'torso', pm_ & ~MK.poly(arm_poly), [(1540, 598), (1686, 598), (1686, 1309), (1540, 1309)], PASS_D, 'fig_passerby',
     0.62, 0, 0.09, 0.19, mirror_x=BX, extend_to=1352)
part('passerby', 'arm', pm_, arm_poly, PASS_D, 'fig_passerby', 0.8, -0.1, 0.03, 0.075)

# ---- mid-distance walkers share one strip plate -----------------------------
strip_box = (0, 480, S.W, 960)
people = M['walker'] | M['pair'] | M['cwoman'] | M['driver']
for k_ in S.FAR:
    people |= M[k_]
ppl, _ = fig_tile('fig_mid', people, strip_box, inset=1)
save_jpg('fig_mid.jpg', ppl, 88)
umbs_mid = M['walker_umb'] | M['pair_umb'] | M['cwoman_umb'] | M['carriage']
um, _ = fig_tile('fig_midumb', umbs_mid, strip_box, inset=2)
save_jpg('fig_midumb.jpg', um, 88)


def road_depth(feet_row):
    return round((S.EYE + S.CURB_DROP) * S.F / (feet_row - S.YH), 2)


WD = road_depth(939)
wk = M['walker']
part('walker', 'head', wk, [(625, 552), (700, 552), (700, 606), (625, 606)], WD, 'fig_mid', 0.95, 0, 0.04, 0.11, step=2)
part('walker', 'torso', wk, [(560, 600), (720, 600), (720, 856), (560, 856)], WD, 'fig_mid', 0.6, 0, 0.07, 0.19, step=2)
part('walker', 'legA', wk, [(550, 850), (642, 850), (642, 945), (550, 945)], WD, 'fig_mid', 0.9, 0.0, 0.035, 0.1, step=2)
part('walker', 'legB', wk, [(642, 850), (720, 850), (720, 945), (642, 945)], WD, 'fig_mid', 0.9, 0.0, 0.035, 0.1, step=2)
PD1, PD2 = road_depth(941), road_depth(906)
pr = M['pair']
p1 = [(8, 588), (106, 588), (112, 640), (100, 700), (97, 880), (112, 945), (8, 945)]
part('pair', 'm1head', pr, [(50, 588), (106, 588), (110, 642), (50, 642)], PD1, 'fig_mid', 0.95, 0, 0.04, 0.11, step=2)
part('pair', 'm1torso', pr & MK.poly(p1), [(8, 636), (125, 636), (125, 822), (8, 822)], PD1, 'fig_mid', 0.6, 0, 0.07, 0.19, step=2)
part('pair', 'm1legA', pr & MK.poly(p1), [(8, 816), (62, 816), (62, 945), (8, 945)], PD1, 'fig_mid', 0.9, 0, 0.035, 0.1, step=2)
part('pair', 'm1legB', pr & MK.poly(p1), [(62, 816), (115, 816), (115, 945), (62, 945)], PD1, 'fig_mid', 0.9, 0, 0.035, 0.1, step=2)
p2 = [(100, 612), (142, 612), (142, 910), (97, 910), (98, 700), (111, 640)]
part('pair', 'm2', pr & MK.poly(p2), p2, PD2, 'fig_mid', 0.7, 0, 0.05, 0.16, step=2)
CD = road_depth(703)
part('cwoman', 'body', M['cwoman'], [(410, 540), (505, 540), (505, 710), (410, 710)], CD, 'fig_mid', 0.75, 0, 0.06, 0.26, step=2)
for k_, (pts, feet) in S.FAR.items():
    d = road_depth(feet)
    # a box may hold two walkers: one lofted body per separated column run
    cols_ = np.where((M[k_] & MK.poly(pts)).any(axis=0))[0]
    runs = np.split(cols_, np.where(np.diff(cols_) > 3)[0] + 1) if len(cols_) else []
    runs = [r_ for r_ in runs if len(r_) >= 5]
    for i_, r_ in enumerate(runs):
        ys_ = [p_[1] for p_ in pts]
        sub_poly = [(int(r_[0]) - 1, min(ys_)), (int(r_[-1]) + 2, min(ys_)), (int(r_[-1]) + 2, max(ys_)), (int(r_[0]) - 1, max(ys_))]
        part(k_, 'body%d' % i_, M[k_], sub_poly, d, 'fig_mid', 0.7, 0, 0.05, 0.5, step=2)
    baked['far'][k_] = {'d': d}
part('driver', 'body', M['driver'], S.DRIVER, road_depth(712), 'fig_mid', 0.7, 0, 0.05, 0.2, step=2)

# ---- hero umbrellas ----------------------------------------------------------
u1_box = (750, 250, 1460, 560)
u1, _ = fig_tile('umb1', M['umb1_top'] & ~M['shaft1'], u1_box)
save_jpg('umb1.jpg', u1, 90)
u2_box = (1200, 215, 1960, 520)
u2t, _ = fig_tile('umb2_top', M['umb2_top'], u2_box)
save_jpg('umb2_top.jpg', u2t, 90)
u2u, _ = fig_tile('umb2_under', M['umb2_under'], u2_box)
save_jpg('umb2_under.jpg', u2u, 90)

# ---- umbrella domes: fit hub / axis / radius / sag so the dome's outline is the painted one
UMB_N, UMB_ALPHA, UMB_SCALLOP = 8, 1.15, 0.06


def umb_frame(hub, hand, roll=0.0, pitch=0.0):
    """Canopy axis: the shaft direction, leaned by roll (about the view axis) and pitch (toward the painter).
    The painter drew both canopies noticeably off their sticks."""
    A = hub - hand
    A = A / np.linalg.norm(A)
    cr, sr, cp, sp = math.cos(roll), math.sin(roll), math.cos(pitch), math.sin(pitch)
    A = np.array([A[0] * cr + A[1] * sr, -A[0] * sr + A[1] * cr, A[2]])
    A = np.array([A[0], A[1] * cp - A[2] * sp, A[1] * sp + A[2] * cp])
    e1 = np.array([1.0, 0, 0]) - A * A[0]
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(A, e1)
    return A, e1, e2


def umb_point(hub, A, e1, e2, R, sag, phase, ang, t):
    """Same surface as umbrella.ts: ribs are arcs, cloth is flat between ribs and scalloped at the rim."""
    step = 2 * math.pi / UMB_N
    k = math.floor((ang - phase) / step)
    u = (ang - phase) / step - k
    flat = math.cos(math.pi / UMB_N) / math.cos((u - 0.5) * step)
    q = (1 - t * t + t * t * flat) * (1 - UMB_SCALLOP * t * t * 4 * u * (1 - u))
    r = R * math.sin(t * UMB_ALPHA) / math.sin(UMB_ALPHA) * q
    h = sag * (1 - math.cos(t * UMB_ALPHA)) / (1 - math.cos(UMB_ALPHA))
    return hub - A * h + (e1 * math.cos(ang) + e2 * math.sin(ang)) * r


def cam_ray(px, py, d):
    return np.array([(px - S.CX) / S.F * d, S.EYE - (py - S.YH) / S.F * d, -d])


def to_px(p):
    d = -p[2]
    return S.CX + S.F * p[0] / d, S.YH - S.F * (p[1] - S.EYE) / d


def fit_umbrella(name, target, hub_px, hand_px, x0, lo, hi, box, iters=420, top=None, under=None):
    # v = hub depth, hand depth, R, sag, phase, hub dx, hub dy (px), canopy roll, canopy pitch
    bx0, by0, bx1, by1 = box
    sc = 0.5
    tm = crop_ext(target, box, cv2.BORDER_CONSTANT)
    tm = cv2.resize(tm, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA) > 127
    clip = np.zeros((by1 - by0, bx1 - bx0), np.uint8)
    clip[:, :max(0, min(bx1, S.W) - bx0)] = 255
    clip = cv2.resize(clip, None, fx=sc, fy=sc, interpolation=cv2.INTER_NEAREST) > 0
    top_m = und_m = None
    if top is not None:
        top_m = cv2.resize(crop_ext(top, box, cv2.BORDER_CONSTANT), None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA) > 127
        und_m = cv2.resize(crop_ext(under, box, cv2.BORDER_CONSTANT), None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA) > 127

    def unpack(v):
        hub = cam_ray(hub_px[0] + v[5], hub_px[1] + v[6], v[0])
        hand = cam_ray(hand_px[0], hand_px[1], v[1])
        return hub, hand

    def score(v):
        hub, hand = unpack(v)
        A, e1, e2 = umb_frame(hub, hand, v[7], v[8])
        lab = np.zeros(tm.shape, np.uint8)
        pts, pts3 = [], []
        for i in range(UMB_N * 6):
            ang = v[4] + i * 2 * math.pi / (UMB_N * 6)
            row, row3 = [], []
            for t in (0.0, 0.35, 0.7, 1.0):
                p3 = umb_point(hub, A, e1, e2, v[2], v[3], v[4], ang + 1e-6, t)
                x, y = to_px(p3)
                row.append(((x - bx0) * sc, (y - by0) * sc))
                row3.append(p3)
            pts.append(row)
            pts3.append(row3)
        eye = np.array([0.0, S.EYE, 0.0])
        quads = []
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]
            a3, b3 = pts3[i], pts3[(i + 1) % len(pts)]
            for j in range(3):
                c3 = (a3[j] + b3[j] + b3[j + 1] + a3[j + 1]) / 4
                nrm = np.cross(b3[j + 1] - a3[j], a3[j + 1] - b3[j])      # points out of the dome
                if nrm @ (c3 - (hub - A * v[3])) < 0:
                    nrm = -nrm
                quads.append((nrm @ (eye - c3) > 0, np.array([a[j], b[j], b[j + 1], a[j + 1]], np.int32)))
        for outer, q in quads:           # undersides first, the cloth's top over them
            if not outer:
                cv2.fillConvexPoly(lab, q, 2)
        for outer, q in quads:
            if outer:
                cv2.fillConvexPoly(lab, q, 1)
        m = (lab > 0) & clip
        iou = (m & tm).sum() / max((m | tm).sum(), 1)
        if top_m is None:
            return iou
        agree = (((lab == 1) & top_m) | ((lab == 2) & und_m)).sum() / max((top_m | und_m).sum(), 1)
        return 0.6 * iou + 0.4 * agree

    r = np.random.default_rng(77)
    best_v, best_s = np.array(x0, float), -1
    best_s = score(best_v)
    span = (np.array(hi) - np.array(lo))
    for it in range(iters):
        scale = 0.25 * (1 - it / iters) + 0.02
        v = np.clip(best_v + r.normal(0, 1, len(x0)) * span * scale * (r.random(len(x0)) < 0.5), lo, hi)
        sc_ = score(v)
        if sc_ > best_s:
            best_v, best_s = v, sc_
    hub, hand = unpack(best_v)
    dbg = img.copy()
    A, e1, e2 = umb_frame(hub, hand, best_v[7], best_v[8])
    for t in (0.5, 1.0):
        ring = [to_px(umb_point(hub, A, e1, e2, best_v[2], best_v[3], best_v[4], best_v[4] + i * 2 * math.pi / 96 + 1e-6, t)) for i in range(97)]
        cv2.polylines(dbg, [np.array(ring, np.int32)], False, (0, 255, 255) if t == 1.0 else (0, 160, 255), 2, cv2.LINE_AA)
    for k in range(UMB_N):
        rib = [to_px(umb_point(hub, A, e1, e2, best_v[2], best_v[3], best_v[4], best_v[4] + k * 2 * math.pi / UMB_N + 1e-6, t)) for t in np.linspace(0, 1, 9)]
        cv2.polylines(dbg, [np.array(rib, np.int32)], False, (0, 0, 255), 1, cv2.LINE_AA)
    cv2.line(dbg, tuple(int(v) for v in to_px(hub)), tuple(int(v) for v in to_px(hand)), (255, 0, 255), 2)
    if DEBUG_DIR:
        cv2.imwrite(DEBUG_DIR + '/umb_%s.png' % name, dbg[max(by0, 0):min(by1 + 300, S.H), max(bx0, 0):min(bx1, S.W)])
    print('  umbrella %s: score %.3f  hubD %.2f handD %.2f R %.3f sag %.3f' % (name, best_s, best_v[0], best_v[1], best_v[2], best_v[3]))
    return {'axis': [round(float(c), 5) for c in A], 'hub': [round(float(c), 4) for c in hub], 'hand': [round(float(c), 4) for c in hand], 'R': round(float(best_v[2]), 4),
            'sag': round(float(best_v[3]), 4), 'phase': round(float(best_v[4]), 4), 'n': UMB_N, 'alpha': UMB_ALPHA,
            'scallop': UMB_SCALLOP, 'iou': round(float(best_s), 3)}


step_ = 2 * math.pi / UMB_N
baked['umbrellas'] = {
    #                 target mask                hub px       hand px        hubD handD  R     sag  phase dx dy
    'man': fit_umbrella('man', MK.poly(S.UMB1), (1127, 300), (1097, 770), [2.45, 2.55, 0.64, 0.40, 0.2, 0, 0, 0.15, 0.1],
                        [2.3, 2.5, 0.5, 0.2, 0, -10, -6, -0.1, -0.5], [2.6, 2.6, 0.9, 0.6, step_, 10, 14, 0.5, 0.5], (700, 220, 1500, 600), 900,
                        top=MK.poly(S.UMB1) & ~M['umb1_under'], under=M['umb1_under']),
    'passerby': fit_umbrella('passerby', M['umb2'], (1722, 225), (1520, 700), [2.1, 2.35, 0.6, 0.35, 0.2, 0, 0, 0, 0],
                             [1.85, 2.25, 0.48, 0.22, 0, -40, -25, -0.5, -0.9], [2.35, 2.5, 0.78, 0.55, step_, 40, 25, 0.5, 0.9], (1180, 150, 2100, 560), 900,
                             top=MK.poly(S.UMB2_TOP), under=MK.poly(S.UMB2_UNDER)),
}
# mid-distance umbrellas use the same model
for nm, msk, hub_px, hand_px, dep in (('walker', M['walker_umb'], (726, 512), (690, 655), WD - 0.12),
                                      ('pair', M['pair_umb'], (104, 538), (118, 690), PD1 - 0.1),
                                      ('cwoman', M['cwoman_umb'], (428, 518), (468, 606), CD)):
    xs_ = np.where(msk.any(axis=0))[0]
    ys_ = np.where(msk.any(axis=1))[0]
    r0 = (xs_.max() - xs_.min()) / 2 / S.F * dep
    bx = (int(xs_.min()) - 40, int(ys_.min()) - 40, int(xs_.max()) + 40, int(ys_.max()) + 40)
    baked['umbrellas'][nm] = fit_umbrella(nm, msk, hub_px, hand_px, [dep, dep, r0, 0.3, 0.2, 0, 0, 0, 0],
                                          [dep - 0.2, dep - 0.15, r0 * 0.8, 0.18, 0, -8, -8, -0.5, -0.5],
                                          [dep + 0.2, dep + 0.15, r0 * 1.25, 0.5, step_, 8, 8, 0.5, 0.5], bx, 260,
                                          top=msk, under=np.zeros_like(msk))   # the painter looks down on all three

# ---- lamp: plate + lathe profile ---------------------------------------------
lamp_box = (760, 0, 940, 990)
lamp_m = M['lamp'].copy()
b_, g_, r_ = [img[..., i].astype(np.int32) for i in range(3)]
iron = ((g_ - r_ > 3) & (g_ - b_ > -9) & (g_ + r_ + b_ < 440)).astype(np.uint8) * 255
lamp_m[160:] &= cv2.dilate(iron, K(1))[160:]          # below the lantern only cast iron counts (umbrellas cross the post)
lamp_t, _ = fig_tile('lamp', lamp_m, lamp_box, inset=2, rim=4)
save_jpg('lamp.jpg', lamp_t, 90)
b_, g_, r_ = [img[..., i].astype(np.int32) for i in range(3)]
greenish = ((g_ - r_ > 4) & (g_ + r_ + b_ < 430)).astype(np.uint8) * 255
prof = []
for y in range(150, 976, 3):
    xs = np.where((greenish[y, 790:int(S.LAMP_AXIS) + 1] > 0) & (M['lamp'][y, 790:int(S.LAMP_AXIS) + 1] > 0))[0]
    if len(xs) == 0:
        continue
    # contiguous run that touches the axis
    run = xs[-1]
    for v in xs[::-1]:
        if run - v > 2:
            break
        run = v
    prof.append([y, float(S.LAMP_AXIS - (790 + run))])
a = np.array(prof, np.float32)
a[:, 1] = cv2.medianBlur(a[:, 1].reshape(-1, 1), 5).ravel()
shaft_ = (a[:, 0] > 165) & (a[:, 0] < 545)
a[shaft_, 1] = 8.6                                   # the thin shaft: umbrellas crossing it must not read as rings
a[:, 1] = np.where(shaft_, a[:, 1], cv2.GaussianBlur(a[:, 1].reshape(-1, 1), (0, 0), 1.2).ravel())
baked['lamp'] = {'axis': S.LAMP_AXIS, 'foot': list(S.LAMP_FOOT), 'profile': [[int(y), round(float(r), 1)] for y, r in a]}

# --------------------------------------------------------------------------
# 5. sky dome (equirect: u = azimuth -180..180, v = elevation -8..90)
# --------------------------------------------------------------------------
SW_, SH_ = 2048, 560
EL0, EL1 = -8.0, 90.0
az = (np.arange(SW_) + 0.5) / SW_ * 360.0 - 180.0
el = EL1 - (np.arange(SH_) + 0.5) / SH_ * (EL1 - EL0)
AZ, EL = np.meshgrid(np.radians(az), np.radians(el))
# colour of the painted sky by elevation, extended smoothly to the zenith
rows_y = np.arange(int(S.YH) - 1, 95, -4)
rows_el = np.degrees(np.arctan((S.YH - rows_y) / S.F))
rows_col = row_col[rows_y]
el_deg = np.degrees(EL)
base = np.zeros((SH_, SW_, 3), np.float32)
top = rows_col[-1]
zen = top * np.array([0.925, 0.93, 0.94])         # heavier, slightly cooler overhead
for c in range(3):
    lo = np.interp(el_deg, rows_el, rows_col[:, c])
    tt = np.clip((el_deg - rows_el[-1]) / (90 - rows_el[-1]), 0, 1)
    tt = tt * tt * (3 - 2 * tt)
    base[..., c] = np.where(el_deg > rows_el[-1], top[c] * (1 - tt) + zen[c] * tt, lo)
# low-frequency cloud ceiling, laid out on the stereographic plane of the upper hemisphere so it
# is continuous through the zenith and has no seam behind the painter
dxs, dys, dzs = np.sin(AZ) * np.cos(EL), np.sin(EL), np.cos(AZ) * np.cos(EL)
den = 1.0 + np.maximum(dys, -0.2)
sx_ = (dxs / den * 0.5 + 0.5) * 1023
sz_ = (dzs / den * 0.5 + 0.5) * 1023


def stereo(field):
    return cv2.remap(field.astype(np.float32), sx_.astype(np.float32), sz_.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


base_plain = base.copy()
cloud = stereo((fbm(1024, 1024, 4, 3, False, 7) - 0.5) * 1.5 + (fbm(1024, 1024, 3, 2, False, 8) - 0.5) * 1.3)
base += cloud[..., None] * np.array([66.0, 60.0, 53.0])     # grey-lavender dips, warm ivory lifts
base += stereo(fbm(1024, 1024, 3, 20, False, 9) - 0.5)[..., None] * 8.0
# haze band at the horizon
hz = np.clip(1 - el_deg / 7.0, 0, 1)[..., None] ** 2
haze_col = np.array(rgb(P['haze']), np.float32) * 0.4 + np.array(rgb(P['skyLow']), np.float32) * 0.6
P['fog'] = [int(round(v)) for v in haze_col[::-1]]
base = base * (1 - hz * 0.8) + haze_col * hz * 0.8
# composite the canvas's own sky where the painter looked
dz = np.cos(AZ) * np.cos(EL)
px = S.CX + S.F * (np.sin(AZ) * np.cos(EL)) / np.maximum(dz, 1e-3)
py = S.YH - S.F * np.sin(EL) / np.maximum(dz, 1e-3)
samp = cv2.remap(sky_plate.astype(np.float32), px.astype(np.float32), py.astype(np.float32), cv2.INTER_LINEAR,
                 borderMode=cv2.BORDER_REPLICATE)
edge = np.minimum(np.minimum(px, S.W - px), py + 0.0)
wgt = np.clip(edge / 420.0, 0, 1) * (dz > 0.2) * np.clip((S.YH + 30 - py) / 60.0, 0, 1)
wgt = wgt * wgt * (3 - 2 * wgt)
samp = samp + (base - base_plain) * 0.45          # the ceiling's modulation carries on across the painted patch
skyimg = base * (1 - wgt[..., None]) + samp * wgt[..., None]
skyimg += stereo(brush_noise(1024, 1024, 41, 3.0))[..., None]
save_jpg('sky.jpg', np.clip(skyimg, 0, 255).astype(np.uint8), 90)
baked['sky'] = {'file': 'sky.jpg', 'el0': EL0, 'el1': EL1}

# --------------------------------------------------------------------------
# 6. tileable material textures
# --------------------------------------------------------------------------
# brush / canvas detail lifted from the painter's own wall and sky passages
def highpass(a, s):
    g = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY).astype(np.float32)
    return g - cv2.GaussianBlur(g, (0, 0), s)


b1 = cv2.resize(highpass(img[40:232, 180:372], 8), (256, 256), interpolation=cv2.INTER_CUBIC)
b2 = highpass(img[530:786, 1404:1484], 8)
b2 = cv2.resize(np.tile(b2, (1, 4))[:, :256], (256, 256))
br = tileable(b1 * 1.3) + tileable(np.roll(b2, 70, 1)) * 0.9
br = 128 + br * (26.0 / max(br.std(), 1e-3))
br = cv2.resize(br, (512, 512), interpolation=cv2.INTER_CUBIC)
cv2.imwrite(str(OUT / 'brush.jpg'), np.clip(br, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])

# setts: colours clustered from the painted stones, laid in offset courses
samp = bg[990:1290, 60:640].reshape(-1, 3).astype(np.float32)
lum = samp[:, 0] * 0.11 + samp[:, 1] * 0.59 + samp[:, 2] * 0.3
joint_col = samp[lum < np.percentile(lum, 7)].mean(axis=0)
hi_col = samp[lum > np.percentile(lum, 96)].mean(axis=0)
mid = samp[(lum > np.percentile(lum, 25)) & (lum < np.percentile(lum, 90))]
_, _, centers = cv2.kmeans(mid[::7], 7, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
TS, SS = 1024, 2
N = TS * SS
mean_c = centers.mean(axis=0)
centers = centers * 0.5 + mean_c * 0.5            # the painter's stones differ in value more than hue
smask = np.zeros((N, N), np.float32)
scol = np.zeros((N, N, 3), np.float32)
r2 = np.random.default_rng(5)
ROWS = 17
rh = N / ROWS
for j in range(ROWS):
    x = r2.uniform(-90, 0) * SS
    while x < N:
        ln = r2.uniform(64, 112) * SS
        if x + ln > N - 34 * SS:
            ln = N - x
        col = centers[r2.integers(0, len(centers))] * r2.uniform(0.9, 1.08) + r2.normal(0, 2.5, 3)
        gap = r2.uniform(5.0, 9.0) * SS
        jit = lambda: r2.uniform(-4, 4) * SS
        x0_, x1_, y0_, y1_ = x + gap / 2, x + ln - gap / 2, j * rh + gap / 2, (j + 1) * rh - gap / 2
        quad = np.array([(x0_ + jit(), y0_ + jit()), (x1_ + jit(), y0_ + jit()), (x1_ + jit(), y1_ + jit()), (x0_ + jit(), y1_ + jit())])
        for ox in (0, -N, N):
            for oy in (0, -N, N):
                q = (quad + (ox, oy)).astype(np.int32)
                cv2.fillPoly(smask, [q], 1.0)
                cv2.fillPoly(scol, [q], col.tolist())
        x += ln
mb_ = cv2.GaussianBlur(smask, (0, 0), 4.2 * SS)
mstone = np.clip((mb_ - 0.38) / 0.24, 0, 1)
mstone = mstone * mstone * (3 - 2 * mstone)                       # rounded, worn corners
cb_ = cv2.GaussianBlur(scol, (0, 0), 2.0 * SS) / np.maximum(cv2.GaussianBlur(smask, (0, 0), 2.0 * SS), 1e-3)[..., None]
dome = cv2.GaussianBlur(smask, (0, 0), 6.0 * SS)
gx_ = cv2.Sobel(dome, cv2.CV_32F, 1, 0, ksize=5)
gy_ = cv2.Sobel(dome, cv2.CV_32F, 0, 1, ksize=5)
slope = (gx_ + gy_)
slope /= max(np.abs(slope).max(), 1e-6)
shade = 1.0 + 0.3 * slope                                          # lit shoulder upper-left, shaded lower-right
canvas = joint_col[None, None, :] * (1 - mstone[..., None]) + cb_ * shade[..., None] * mstone[..., None]
glint = np.clip(slope - 0.25, 0, 1) * np.clip(1.2 - np.abs(mb_ - 0.5) * 6, 0, 1)
canvas += (hi_col - canvas) * np.clip(glint * 1.1, 0, 0.5)[..., None]   # pale wet glint the painter drew on each stone
wet = 1.0 - mstone * r2.uniform(0.72, 0.9)
setts = cv2.resize(canvas, (TS, TS), interpolation=cv2.INTER_AREA)
setts += (tileable(fbm(TS, TS, 4, 6, True, 19)) - 0.5)[..., None] * 22
setts += (cv2.resize(br, (TS, TS)) - 128)[..., None] * 0.45
pools = fbm(TS, TS, 4, 3, True, 17)
pools = tileable(pools)
pools = np.clip((pools - np.percentile(pools, 55)) / 0.07, 0, 1)
wet = cv2.resize(wet, (TS, TS), interpolation=cv2.INTER_AREA)
wet = np.clip(np.maximum(wet, pools * 0.9), 0, 1)
setts = setts * (1 - 0.1 * pools[..., None])          # standing water is a little darker
save_jpg('setts.jpg', np.clip(setts, 0, 255).astype(np.uint8), 88)
cv2.imwrite(str(OUT / 'setts_wet.jpg'), np.clip(cv2.resize(wet, (512, 512), interpolation=cv2.INTER_AREA) * 255, 0, 255).astype(np.uint8),
            [cv2.IMWRITE_JPEG_QUALITY, 85])
P['settMean'] = [int(round(v)) for v in setts.reshape(-1, 3).mean(axis=0)[::-1]]

# pale flagstones for the sidewalks
side = np.array(rgb(P['sidewalk']), np.float32)
fl = np.empty((TS, TS, 3), np.float32)
fl[:] = side * 0.8
r3 = np.random.default_rng(9)
FR = 4
for j in range(FR):
    x = r3.uniform(-200, 0)
    while x < TS:
        ln = r3.uniform(190, 330)
        if x + ln > TS - 120:
            ln = TS - x
        col = side * r3.uniform(0.95, 1.05) + r3.normal(0, 2.0, 3)
        for ox in (0, -TS, TS):
            cv2.rectangle(fl, (int(x + 2 + ox), int(j * TS / FR + 2)), (int(x + ln - 2 + ox), int((j + 1) * TS / FR - 2)), col.tolist(), -1, cv2.LINE_AA)
        x += ln
fl = cv2.GaussianBlur(fl, (0, 0), 1.6)
fl += (tileable(fbm(TS, TS, 4, 4, True, 23)) - 0.5)[..., None] * 15
fl += (cv2.resize(br, (TS, TS)) - 128)[..., None] * 0.22
save_jpg('flags.jpg', np.clip(fl, 0, 255).astype(np.uint8), 88)
P['flagMean'] = [int(round(v)) for v in fl.reshape(-1, 3).mean(axis=0)[::-1]]

# window sheet: 4 variants, each 128 x 256 (frame handled by geometry)
ws = np.zeros((256, 512, 3), np.float32)
r4 = np.random.default_rng(3)
glass_cols = [(98, 108, 122), (120, 134, 150), (84, 92, 104), (132, 142, 150)]
for i in range(4):
    x0_ = i * 128
    g = np.array(glass_cols[i][::-1], np.float32)
    ws[:, x0_:x0_ + 128] = g
    grad = np.linspace(1.12, 0.86, 256)[:, None, None]
    ws[:, x0_:x0_ + 128] *= grad
    cur = np.array((178, 180, 176)[::-1], np.float32) * (0.82 if i == 2 else 1.0)
    if i in (0, 1, 3):   # parted muslin curtains
        for sgn in (-1, 1):
            pts = np.array([(x0_ + 64 + sgn * 58, 8), (x0_ + 64 + sgn * (10 + 10 * i), 8),
                            (x0_ + 64 + sgn * (26 + 6 * i), 150), (x0_ + 64 + sgn * 50, 200), (x0_ + 64 + sgn * 58, 250)], np.int32)
            lay = ws.copy()
            cv2.fillPoly(lay, [pts], cur.tolist(), cv2.LINE_AA)
            ws[:] = ws * 0.3 + lay * 0.7
    if i == 2:           # closed louvred shutters
        ws[:, x0_:x0_ + 128] = np.array((150, 160, 166)[::-1], np.float32)
        for yy in range(10, 250, 9):
            cv2.line(ws, (x0_ + 8, yy), (x0_ + 60, yy), (120, 110, 100), 2, cv2.LINE_AA)
            cv2.line(ws, (x0_ + 68, yy), (x0_ + 120, yy), (120, 110, 100), 2, cv2.LINE_AA)
    frame_col = (186, 190, 190)
    cv2.rectangle(ws, (x0_ + 2, 2), (x0_ + 125, 253), frame_col, 5, cv2.LINE_AA)
    cv2.line(ws, (x0_ + 64, 4), (x0_ + 64, 252), frame_col, 4, cv2.LINE_AA)
    for yy in (70, 160):
        cv2.line(ws, (x0_ + 4, yy), (x0_ + 124, yy), frame_col, 3, cv2.LINE_AA)
ws = cv2.GaussianBlur(ws, (0, 0), 2.2) + brush_noise(256, 512, 51, 7)[..., None]
save_jpg('windows.jpg', np.clip(ws, 0, 255).astype(np.uint8), 88)

# wrought-iron balcony rail (alpha map), tiles horizontally
rail = np.zeros((128, 256), np.uint8)
cv2.rectangle(rail, (0, 4), (255, 12), 255, -1)
cv2.rectangle(rail, (0, 112), (255, 122), 255, -1)
for x in range(0, 256, 32):
    cv2.line(rail, (x + 4, 8), (x + 4, 118), 255, 5, cv2.LINE_AA)
    cv2.ellipse(rail, (x + 20, 44), (9, 22), 0, 0, 360, 255, 4, cv2.LINE_AA)
    cv2.ellipse(rail, (x + 20, 88), (9, 16), 0, 0, 360, 255, 4, cv2.LINE_AA)
    cv2.line(rail, (x + 8, 66), (x + 32, 66), 255, 3, cv2.LINE_AA)
cv2.imwrite(str(OUT / 'rail.png'), cv2.GaussianBlur(rail, (0, 0), 0.7))

# shop glass + door from the frontal study of the same shop (references/paris/concepts/right-90.png)
rt = cv2.imread(str(RIGHT))
glass = rt[303:697, 722:1168]
save_jpg('shop_glass.jpg', cv2.resize(glass, (512, 448), interpolation=cv2.INTER_AREA), 88)
door = rt[292:872, 482:690]
save_jpg('shop_door.jpg', cv2.resize(door, (224, 608), interpolation=cv2.INTER_AREA), 88)
P['conceptRed'] = [int(v) for v in rt[330:680, 310:430].reshape(-1, 3).mean(axis=0)[::-1]]
P['conceptGreen'] = [int(v) for v in rt[750:860, 300:440].reshape(-1, 3).mean(axis=0)[::-1]]
P['conceptStone'] = [int(v) for v in rt[60:150, 760:960].reshape(-1, 3).mean(axis=0)[::-1]]

(OUT / 'baked.json').write_text(json.dumps(baked, separators=(',', ':')))
print('parts', len(baked['parts']), 'tiles', len(baked['tiles']))
print(json.dumps(P))
