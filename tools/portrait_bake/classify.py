import numpy as np
from PIL import Image, ImageFilter
import os
from marks import *
from collections_cfg import ACTIVE, REFS
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
def _source():
    """the collection's sheet, plus (Madame X) the museum profile pasted beside it as an extra cell"""
    im = Image.open(os.path.join(REFS, ACTIVE['sheet'])).convert('RGB')
    ex = ACTIVE.get('extra')
    if not ex: return np.asarray(im).astype(np.float32)
    o = Image.open(os.path.join(REPO, ex['file'])).convert('RGB').crop(ex['box'])
    o = o.resize((round(o.width * ex['scale']), round(o.height * ex['scale'])), Image.LANCZOS)
    ax, ay = ex['at']
    W = max(im.width, ax + o.width); H = max(im.height, ay + o.height)
    c = Image.new('RGB', (W, H), tuple(int(v) for v in np.median(np.asarray(im)[:8].reshape(-1, 3), 0)))
    c.paste(im, (0, 0)); c.paste(o, (ax, ay))
    return np.asarray(c).astype(np.float32)
IM = _source()
def _cells():
    for v, (y0, y1) in CELLS['rows'].items():
        for vw, (x0, x1) in CELLS['cols'].items():
            yield v, vw, x0, y0, x1, y1
def _bgmap():
    """each cell's ground colour: the median of a ring just inside the cell"""
    out = np.zeros_like(IM); out[:] = np.median(IM[:6].reshape(-1, 3), 0)
    for v, vw, x0, y0, x1, y1 in _cells():
        c = IM[y0:y1, x0:x1]
        ring = np.concatenate([c[2:8].reshape(-1, 3), c[-8:-2].reshape(-1, 3), c[:, 2:8].reshape(-1, 3), c[:, -8:-2].reshape(-1, 3)])
        out[y0:y1, x0:x1] = np.median(ring, 0)
    return out
BGMAP = _bgmap() if 'ground' not in ACTIVE else np.broadcast_to(np.array(ACTIVE['ground'], np.float32), IM.shape)
BG = np.median(BGMAP.reshape(-1, 3), 0)
def dilate(m, r):
    o = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy > r * r: continue
            o |= np.roll(np.roll(m, dy, 0), dx, 1)
    return o
def erode(m, r): return ~dilate(~m, r)
def blur(a, r):
    """separable gaussian (sigma r), edge-clamped"""
    a = np.asarray(a, np.float32)
    k = int(np.ceil(3 * r)); x = np.arange(-k, k + 1); g = np.exp(-x * x / (2 * r * r)); g /= g.sum()
    for ax in (0, 1):
        pad = [(0, 0)] * a.ndim; pad[ax] = (k, k)
        p = np.pad(a, pad, mode='edge'); out = np.zeros_like(a)
        for i, w in enumerate(g):
            sl = [slice(None)] * a.ndim; sl[ax] = slice(i, i + a.shape[ax]); out += w * p[tuple(sl)]
        a = out
    return a
def srgb2lab(rgb):
    c = rgb / 255.0; c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ M.T / np.array([0.9505, 1.0, 1.089])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
def lab2srgb(lab):
    fy = (lab[..., 0] + 16) / 116; fx = fy + lab[..., 1] / 500; fz = fy - lab[..., 2] / 200
    f = np.stack([fx, fy, fz], -1); xyz = np.where(f > 0.2069, f ** 3, (f - 16 / 116) / 7.787) * np.array([0.9505, 1.0, 1.089])
    M = np.linalg.inv(np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]))
    c = np.clip(xyz @ M.T, 0, 1); c = np.where(c > 0.0031308, 1.055 * c ** (1 / 2.4) - 0.055, 12.92 * c)
    return c * 255
def masks():
    """foreground (flood from every cell's inner ring over ground-like pixels) and alpha"""
    d = np.sqrt(((IM - BGMAP) ** 2).sum(-1))
    bgl = blur(d, 1.0) < 14
    H, W = bgl.shape; seed = np.zeros_like(bgl); incell = np.zeros_like(bgl)
    seed[0] = seed[-1] = True; seed[:, 0] = seed[:, -1] = True
    for v, vw, x0, y0, x1, y1 in _cells():
        incell[y0:y1, x0:x1] = True
        if ACTIVE.get('flood') == 'border': continue
        seed[y0:y0 + 4, x0:x1] = True; seed[y1 - 4:y1, x0:x1] = True; seed[y0:y1, x0:x0 + 4] = True; seed[y0:y1, x1 - 4:x1] = True
    out = seed & bgl
    for it in range(4000):
        g = out.copy()
        g[1:] |= out[:-1]; g[:-1] |= out[1:]; g[:, 1:] |= out[:, :-1]; g[:, :-1] |= out[:, 1:]
        g &= bgl
        if (g == out).all(): break
        out = g
    fg = ~out & (incell if ACTIVE.get('flood') != 'border' else True)
    lab = srgb2lab(IM)
    if 'rside' in CELLS['cols']:
        # the museum profile: its dark hair melts into the brown ground, so only the pale face, ear and
        # neck (features enclosed) are taken from it
        x0, x1 = CELLS['cols']['rside']
        sub = lab[:, x0:x1]
        skin = (sub[..., 0] > 58) & (sub[..., 1] < 22)
        skin = erode(dilate(skin, 7), 7)
        skin = erode(skin, 4)
        # only the skin joined to the face and neck: the pale jewel on the hair (and any lit ground) is not skin
        g = skin.copy(); g[:H // 2] = False
        while True:
            n = dilate(g, 3) & skin
            if (n == g).all(): break
            g = n
        fg[:, x0:x1] = g
    cres = np.zeros_like(fg)
    for vw, (cx, cy, rx, ry) in (ACTIVE.get('crescent') or {}).items():
        yy, xx = np.mgrid[0:H, 0:W]
        ell = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1
        cres |= ell & ((lab[..., 0] > 50) | ((lab[..., 1] < 12) & (lab[..., 0] > 38)))
    if cres.any():
        cres = dilate(cres, 2)
        fg &= ~cres
        near = dilate(cres, 6)
        fg |= near & erode(dilate(fg, 5), 5)  # close the gaps the pin left in the hair, not its protrusion
    np.save('crescent.npy', cres)
    alpha = np.clip((blur(d, 0.7) - 8) / 18, 0, 1) * fg
    return fg, alpha
LAB = srgb2lab(IM)
L = LAB[..., 0]
TEX = np.sqrt(blur((L - blur(L, 1.5)) ** 2, 2.5))
FEAT = np.concatenate([LAB, TEX[..., None] * 2.0, (np.sqrt(LAB[..., 1] ** 2 + LAB[..., 2] ** 2))[..., None]], -1)
def seeds(v):
    S = SHEET[v]; f = S['front']; ex = (f['eyeL'][0] - f['eyeR'][0])
    (fx0, fx1), (bx0, bx1) = CELLS['cols']['front'], CELLS['cols']['back']; y0, y1 = CELLS['rows'][v]
    ey = (f['eyeL'][1] + f['eyeR'][1]) / 2; mx = (f['eyeL'][0] + f['eyeR'][0]) / 2
    skin = [(mx, (ey + f['nose'][1]) / 2), (mx, ey - 0.45 * ex), (mx - 0.25 * ex, ey - 0.4 * ex), (mx + 0.25 * ex, ey - 0.4 * ex)]
    if ACTIVE.get('cheek_seed'): skin += [(mx - 0.45 * ex, (ey + f['nose'][1]) / 2), (mx + 0.45 * ex, (ey + f['nose'][1]) / 2)]
    if ACTIVE.get('neck_seed'): skin += [(mx, y1 - 18), (mx - 0.5 * ex, y1 - 20), (mx + 0.5 * ex, y1 - 20)]
    bcx = (bx0 + bx1) / 2
    hy = y0 + ACTIVE.get('hair_seed_frac', 0.5) * (y1 - y0)
    hair = [(bcx + dx, hy + dy) for dx in (-40, 0, 40) for dy in (-15, 15)]
    beard = [(mx + dx, f['stomion'][1] + 0.45 * ex + dy) for dx in (-15, 0, 15) for dy in (0, 10)] if v in ACTIVE['beard_seed'] else []
    return skin, hair, beard
def classify(v, fg):
    skin, hair, beard = seeds(v)
    def samp(pts, r=4):
        return np.concatenate([FEAT[int(y) - r:int(y) + r, int(x) - r:int(x) + r].reshape(-1, FEAT.shape[-1]) for x, y in pts])
    cls = [samp(skin), samp(hair + beard)]
    mus = [c.mean(0) for c in cls]; covs = [np.cov(c.T) + np.eye(c.shape[1]) * 4 for c in cls]
    y0, y1 = CELLS['rows'][v]
    F = FEAT[y0:y1]
    ll = []
    for mu, cv in zip(mus, covs):
        ic = np.linalg.inv(cv); dd = F - mu
        ll.append(-0.5 * np.einsum('...i,ij,...j->...', dd, ic, dd) - 0.5 * np.log(np.linalg.det(cv)))
    p = 1 / (1 + np.exp(np.clip(ll[0] - ll[1], -30, 30)))  # hair probability
    p = blur(p, 2.5)
    if 'rside' in CELLS['cols']: p[:, CELLS['cols']['rside'][0]:] = 0  # the museum cell is used for skin only
    out = np.zeros(IM.shape[:2], np.float32); out[y0:y1] = p
    return out * fg
def guide(path, scale=0.5):
    """the normalised source as baked (sheet + any museum cell) with every calibrated landmark, the cell grid,
    and the chignon / crescent outlines: what the cameras and the sculpt were fitted to"""
    from PIL import ImageDraw
    im = Image.fromarray(IM.astype(np.uint8)); im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    d = ImageDraw.Draw(im); k = scale
    for v, vw, x0, y0, x1, y1 in _cells(): d.rectangle([x0 * k, y0 * k, x1 * k, y1 * k], outline=(80, 160, 200))
    for v, views in SHEET.items():
        for vw, marks in views.items():
            for name, t in marks.items():
                x, y = t[0] * k, t[1] * k; r = 3
                d.line([x - r, y, x + r, y], fill=(255, 230, 0)); d.line([x, y - r, x, y + r], fill=(255, 230, 0))
                d.text((x + 3, y - 9), name, fill=(255, 230, 0))
    for key, col in (('bun', (0, 220, 120)), ('crescent', (255, 80, 80))):
        for vw, (cx, cy, rx, ry) in (ACTIVE.get(key) or {}).items():
            d.ellipse([(cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k], outline=col)
    im.save(path, quality=82, method=6)
def main():
    fg, alpha = masks()
    Image.fromarray(IM.astype(np.uint8)).save('source.png')
    guide('guide.webp')
    np.save('fg.npy', fg); np.save('alpha.npy', alpha)
    hp = np.zeros(fg.shape, np.float32)
    for v in SHEET: hp = np.maximum(hp, classify(v, fg))
    np.save('hairp.npy', hp)
