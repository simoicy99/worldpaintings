"""Bake the shared Atelier sky of each outdoor world from its own painted sky.

Reads tools/sky/profiles.json (hand-chosen crops of genuine open sky in the museum original and in
the world's directional studies and registered surround) and writes, per world:

  public/art/<id>/sky.webp      a 1024 x 1024 seamless (toroidal) tile quilted from those crops, at the
                                canvas's own mark scale (native, at most 1150 tile px per canvas width), each crop
                                flattened (its own gradient divided out) so only cloud and stroke
                                structure remains; the shader lays it on a cloud deck
  public/art/<id>/sky-key.png   where each view is open sky (1) or land/objects (0), 128 x 128 per view:
                                row 0 [canvas, left], row 1 [right, back], row 2 [surround, -]

and public/art/<id>/sky.json: the authored runtime parameters with the measured colours (horizon,
upper sky, zenith, tile mean), the canvas's own sky colour along its top and side edges (where the
continuous sky is calibrated to meet it), and the pigment palette and mark size of the sky (the
divisionist dots are drawn from it).

usage: python3 tools/sky/bake_skies.py [ids...] [--debug DIR]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'public' / 'art'
PROFILES = json.loads((ROOT / 'tools' / 'sky' / 'profiles.json').read_text())
SURROUNDS = json.loads((ROOT / 'src' / 'atelier' / 'surrounds.json').read_text())
INDEX = ROOT / 'src' / 'atelier' / 'sky-index.json'

TILE = 1024
STEP = 128
OV = 32
PS = STEP + OV
KEY_W = 192
CELL = 128
CANVAS_TILE_PX = 1150  # the canvas spans at most this many tile pixels (native resolution below it)
RNG = np.random.default_rng(1729)


def lin(c):
    c = np.asarray(c, np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(np.asarray(c, np.float64), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hexs(c):
    c = np.clip(np.round(np.asarray(c) * 255), 0, 255).astype(int)
    return '#%02x%02x%02x' % tuple(c)


def unhex(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def load(id_, name):
    f = {'original': 'original.jpg'}.get(name, name + '.webp')
    p = ART / id_ / f
    return Image.open(p).convert('RGB') if p.exists() else None


def arr(im):
    return np.asarray(im, np.float32) / 255.0


def blur(a, r):
    """Gaussian blur of a float HxWxC (or HxW) array via PIL per channel (F mode keeps precision)."""
    r = float(r)
    k = int(np.ceil(3 * r))
    g = np.exp(-0.5 * (np.arange(-k, k + 1) / max(r, 1e-3)) ** 2)
    g /= g.sum()
    a = np.asarray(a, np.float32)
    for ax in (0, 1):
        pad = [(0, 0)] * a.ndim
        pad[ax] = (k, k)
        p = np.pad(a, pad, mode='reflect' if a.shape[ax] > k else 'edge')
        out = np.zeros_like(a)
        for i, w in enumerate(g):
            sl = [slice(None)] * a.ndim
            sl[ax] = slice(i, i + a.shape[ax])
            out += w * p[tuple(sl)]
        a = out
    return a


def nblur(a, w, r):
    """normalised convolution: blur of a weighted by w, divided by blurred w"""
    num = blur(a * w[..., None], r)
    den = blur(w, r)[..., None]
    return num / np.maximum(den, 1e-4), den[..., 0]


# --------------------------------------------------------------------------- sky key

def stats(px):
    m = px.mean(0)
    cov = np.cov(px.T) + np.eye(3) * 4e-4
    for _ in range(2):
        d2 = maha(px, m, cov)
        keep = px[d2 < 9.0]
        if len(keep) < 30:
            break
        m = keep.mean(0)
        cov = np.cov(keep.T) + np.eye(3) * 4e-4
    return m, cov


def maha(px, m, cov):
    inv = np.linalg.inv(cov)
    d = px - m
    return np.einsum('...i,ij,...j->...', d, inv, d)


def sky_key(img, rects, m, cov, max_v):
    """open sky of one view: sky-coloured pixels connected to the top or to a chosen crop"""
    h = max(8, round(KEY_W * img.height / img.width))
    a = arr(img.resize((KEY_W, h), Image.LANCZOS))
    a = blur(a, 0.8)
    d2 = maha(a, m, cov)
    like = d2 < 11.0
    yy = np.arange(h)[:, None] / h
    like &= np.broadcast_to(yy < max_v, like.shape)
    seed = np.zeros_like(like)
    seed[:2] = True
    for u0, v0, u1, v1 in rects:
        seed[int(v0 * h):max(int(v0 * h) + 1, int(v1 * h)), int(u0 * KEY_W):max(int(u0 * KEY_W) + 1, int(u1 * KEY_W))] = True
    m_ = seed & like
    for _ in range(4 * (KEY_W + h)):
        g = m_.copy()
        g[1:] |= m_[:-1]
        g[:-1] |= m_[1:]
        g[:, 1:] |= m_[:, :-1]
        g[:, :-1] |= m_[:, 1:]
        g &= like
        if (g == m_).all():
            break
        m_ = g
    soft = np.clip((16.0 - d2) / 8.0, 0, 1) * m_
    soft = blur(soft.astype(np.float32), 1.0)
    soft = np.clip((soft - 0.15) / 0.7, 0, 1)
    return soft


# --------------------------------------------------------------------------- quilting

def mincut_v(e):
    """vertical min-error path through e (h x w); returns per-row cut column"""
    h, w = e.shape
    c = e.copy()
    for y in range(1, h):
        p = c[y - 1]
        l = np.r_[np.inf, p[:-1]]
        r = np.r_[p[1:], np.inf]
        c[y] += np.minimum(np.minimum(l, p), r)
    path = np.zeros(h, int)
    path[-1] = int(np.argmin(c[-1]))
    for y in range(h - 2, -1, -1):
        x = path[y + 1]
        lo, hi = max(0, x - 1), min(w, x + 2)
        path[y] = lo + int(np.argmin(c[y, lo:hi]))
    return path


def quilt(sources, weights):
    """toroidal image quilting from the given (h, w, 3) sources (all >= PS in both dims); no flipped
    patches (a mirrored neighbour reads as a chevron), errors measured on the overlap strips only"""
    n_c = 1000
    area = np.array([s.shape[0] * s.shape[1] for s in sources], float) * np.asarray(weights)
    pick = RNG.choice(len(sources), size=n_c, p=area / area.sum())
    cands = []
    for i in pick:
        s = sources[i]
        y = RNG.integers(0, s.shape[0] - PS + 1)
        x = RNG.integers(0, s.shape[1] - PS + 1)
        cands.append(np.clip(s[y:y + PS, x:x + PS] * 255 + 0.5, 0, 255).astype(np.uint8))
    C = np.stack(cands)
    strips = {
        'l': (slice(None), slice(0, OV)), 'r': (slice(None), slice(PS - OV, PS)),
        't': (slice(0, OV), slice(None)), 'b': (slice(PS - OV, PS), slice(None)),
    }
    CS = {k: C[(slice(None),) + v].astype(np.int16) for k, v in strips.items()}
    n = TILE // STEP
    out = np.zeros((TILE, TILE, 3), np.float32)
    filled = np.zeros((TILE, TILE), bool)
    for gy in range(n):
        for gx in range(n):
            ys = (np.arange(PS) + gy * STEP) % TILE
            xs = (np.arange(PS) + gx * STEP) % TILE
            cur = out[np.ix_(ys, xs)]
            fm = filled[np.ix_(ys, xs)]
            have = {k: fm[v].all() for k, v in strips.items()}
            if any(have.values()):
                err = np.zeros(len(C), np.float64)
                for k, v in strips.items():
                    if have[k]:
                        cv = np.clip(cur[v] * 255 + 0.5, 0, 255).astype(np.int16)
                        err += ((CS[k] - cv[None]).astype(np.int32) ** 2).sum((1, 2, 3))
                best = err.min()
                ok = np.flatnonzero(err <= best * 1.08 + 1e-6)
                k = int(RNG.choice(ok))
            else:
                k = int(RNG.integers(len(C)))
            p = C[k].astype(np.float32) / 255
            take = np.ones((PS, PS), bool)
            e = ((p - cur) ** 2).sum(-1)
            if have['l']:
                path = mincut_v(e[:, :OV])
                for y in range(PS):
                    take[y, :path[y]] = False
            if have['r']:
                path = mincut_v(e[:, -OV:])
                for y in range(PS):
                    take[y, PS - OV + path[y] + 1:] = False
            if have['t']:
                path = mincut_v(e[:OV, :].T)
                for x in range(PS):
                    take[:path[x], x] = False
            if have['b']:
                path = mincut_v(e[-OV:, :].T)
                for x in range(PS):
                    take[PS - OV + path[x] + 1:, x] = False
            t = take | ~fm
            tf = blur(t.astype(np.float32), 0.8)
            tf = np.where(fm, tf, 1.0)[..., None]
            out[np.ix_(ys, xs)] = cur * (1 - tf) + p * tf
            filled[np.ix_(ys, xs)] = True
    return out


# --------------------------------------------------------------------------- palette and mark size

def kmeans(x, k, it=25):
    c = x[RNG.choice(len(x), k, replace=False)]
    for _ in range(it):
        d = ((x[:, None] - c[None]) ** 2).sum(-1)
        a = d.argmin(1)
        for j in range(k):
            if (a == j).any():
                c[j] = x[a == j].mean(0)
    w = np.bincount(a, minlength=k) / len(x)
    return c, w


def mark_radius(lum):
    """radius (px) where the autocorrelation of the high-passed luminance falls to 0.3"""
    l = lum - lum.mean()
    f = np.fft.fft2(l)
    ac = np.real(np.fft.ifft2(f * np.conj(f)))
    ac = np.fft.fftshift(ac) / max(ac.max(), 1e-9)
    h, w = ac.shape
    yy, xx = np.indices(ac.shape)
    r = np.hypot(yy - h // 2, xx - w // 2).astype(int)
    prof = np.bincount(r.ravel(), ac.ravel()) / np.maximum(np.bincount(r.ravel()), 1)
    below = np.flatnonzero(prof < 0.3)
    return float(below[0]) if len(below) else 3.0


# --------------------------------------------------------------------------- per world

def bake(id_, prof, debug):
    imgs = {n: load(id_, n) for n in ['original', 'left', 'right', 'back', 'surround']}
    orig = imgs['original']
    W = orig.width
    D = max(1.0, W / CANVAS_TILE_PX)
    sur_rect = SURROUNDS.get(id_)

    def canvas_px(name, im):
        """canvas pixels per pixel of this image"""
        if name == 'original':
            return 1.0
        if name == 'surround':
            rw = (sur_rect[2] - sur_rect[0]) if sur_rect else 0.64
            return W / (rw * im.width)
        return 1.1 * W / im.width

    crops = [(c[0], c[1:]) for c in prof['crops'] if imgs.get(c[0]) is not None]
    by_img = {}
    for n, r in crops:
        by_img.setdefault(n, []).append(r)

    # sky colour statistics per view (pooled for views without a chosen crop)
    def crop_px(name, rect, w=KEY_W):
        im = imgs[name]
        h = max(8, round(w * im.height / im.width))
        a = arr(im.resize((w, h), Image.LANCZOS))
        u0, v0, u1, v1 = rect
        return a[int(v0 * h):max(int(v0 * h) + 1, int(v1 * h)), int(u0 * w):max(int(u0 * w) + 1, int(u1 * w))].reshape(-1, 3)

    pooled = np.concatenate([crop_px(n, r) for n, r in crops])
    pm, pc = stats(pooled)
    view_stats = {}
    for n in imgs:
        if imgs[n] is None:
            continue
        if n in by_img:
            view_stats[n] = stats(np.concatenate([crop_px(n, r) for r in by_img[n]]))
        else:
            view_stats[n] = (pm, pc)

    key_views = prof.get('keyViews', True)
    keys = {}
    for n, im in imgs.items():
        if im is None:
            continue
        rects = by_img.get(n, [])
        max_v = max([r[3] for r in rects], default=0.35) + 0.12
        m, cov = view_stats[n]
        k = sky_key(im, rects, m, cov, max_v)
        clip = prof.get('keyClip', {}).get(n)
        if clip is not None:
            # the view's open sky only inside these rects (a facade the colour of the dusk is not sky)
            cm = np.zeros_like(k)
            kh_, kw_ = k.shape
            for u0, v0, u1, v1 in clip:
                cm[int(v0 * kh_):int(v1 * kh_), int(u0 * kw_):int(u1 * kw_)] = 1
            k = k * blur(cm, 1.5)
        if not key_views and n != 'original':
            k = k * 0.0
        keys[n] = k

    # key atlas
    atlas = np.zeros((CELL * 3, CELL * 2), np.float32)
    slots = {'original': (0, 0), 'left': (0, 1), 'right': (1, 0), 'back': (1, 1), 'surround': (2, 0)}
    for n, (r, c) in slots.items():
        if n in keys:
            k = np.asarray(Image.fromarray(keys[n].astype(np.float32), 'F').resize((CELL, CELL), Image.BILINEAR))
            atlas[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = k
    Image.fromarray(np.clip(atlas * 255 + 0.5, 0, 255).astype(np.uint8), 'L').save(ART / id_ / 'sky-key.png', optimize=True)

    # tile sources: each crop at tile scale, non-sky filled, its own gradient divided out
    sources, weights, bands_lo, bands_hi, hp_lum, hp_rgb = [], [], [], [], [], []
    pooled_lin = []
    for n, rect in crops:
        im = imgs[n]
        u0, v0, u1, v1 = rect
        box = (int(u0 * im.width), int(v0 * im.height), int(u1 * im.width), int(v1 * im.height))
        native = im.crop(box)
        a_nat = arr(native)
        # key at native resolution
        kk = keys.get(n)
        if kk is None or not key_views:
            m, cov = view_stats[n]
            knat = (maha(blur(a_nat, 1.0), m, cov) < 11.0).astype(np.float32)
        else:
            kim = Image.fromarray(kk.astype(np.float32), 'F').resize((im.width, im.height), Image.BILINEAR)
            knat = np.asarray(kim.crop(box))
            if not knat.any():
                m, cov = view_stats[n]
                knat = (maha(blur(a_nat, 1.0), m, cov) < 11.0).astype(np.float32)
        valid = knat > 0.5
        if valid.mean() < 0.15:
            continue
        # palette and mark size at native resolution (canvas-scale converted)
        lo = blur(a_nat, 5.0)
        hp = a_nat - lo
        vv = valid & (blur(valid.astype(np.float32), 3.0) > 0.95)
        if vv.sum() > 400:
            hp_rgb.append((hp[vv], 2.0 if n == 'original' else 1.0))
            l = hp.mean(-1) * vv
            hp_lum.append((mark_radius(l[: min(256, l.shape[0]), : min(256, l.shape[1])]) * canvas_px(n, im), 2.0 if n == 'original' else 1.0))
        rows = np.flatnonzero(valid.mean(1) > 0.3)
        if len(rows) > 4:
            q = max(1, len(rows) // 4)
            bands_lo.append(lin(a_nat[rows[-q:]][valid[rows[-q:]]]).mean(0))
            bands_hi.append(lin(a_nat[rows[:q]][valid[rows[:q]]]).mean(0))
        pooled_lin.append((lin(a_nat[valid]).mean(0), valid.sum() * (3.0 if n == 'original' else 1.0)))
        s = canvas_px(n, im) / D
        tw, th = max(8, round(native.width * s)), max(8, round(native.height * s))
        a = arr(native.resize((tw, th), Image.LANCZOS))
        vk = np.asarray(Image.fromarray(valid.astype(np.float32), 'F').resize((tw, th), Image.BILINEAR)) > 0.6
        if min(tw, th) < PS:
            # small crops: mirror-pad to patch size (genuine pixels only)
            reps = (int(np.ceil(PS / th)) + 1, int(np.ceil(PS / tw)) + 1)
            a = np.concatenate([a, a[::-1]] * reps[0], 0)[:max(th, PS)]
            vk = np.concatenate([vk, vk[::-1]] * reps[0], 0)[:max(th, PS)]
            a = np.concatenate([a, a[:, ::-1]] * reps[1], 1)[:, :max(tw, PS)]
            vk = np.concatenate([vk, vk[:, ::-1]] * reps[1], 1)[:, :max(tw, PS)]
        fill, _ = nblur(a, vk.astype(np.float32), 4.0)
        a = np.where(vk[..., None], a, fill)
        r = max(8.0, 0.6 * min(a.shape[0], a.shape[1]))
        low, _ = nblur(a, np.ones(a.shape[:2], np.float32), r)
        sources.append(a / np.maximum(low, 1e-3))
        weights.append(3.0 if n == 'original' else 1.0)
    if not sources:
        raise SystemExit(f'{id_}: no usable sky crops')
    w_tot = sum(w for _, w in pooled_lin)
    mean_lin = sum(c * w for c, w in pooled_lin) / w_tot
    mean_s = srgb(mean_lin)
    # one contrast for all sources (the canvas's own, where it has open sky), so no patch of a study
    # stands out lighter or flatter than its neighbours from the canvas
    stds = [s_.reshape(-1, 3).std(0) for s_ in sources]
    wsum = np.array(weights)[:, None]
    target = (np.array(stds) * wsum).sum(0) / wsum.sum()
    sources = [1 + (s_ - 1) * np.clip(target / np.maximum(sd, 1e-3), 0.5, 2.0) for s_, sd in zip(sources, stds)]
    tile = quilt([s * mean_s for s in sources], weights)
    res = prof.get('tileRes', 1.0)
    if res < 1.0:
        # weather only (the marks are drawn in the shader): a smaller, softer tile
        n_ = int(TILE * res)
        tile = np.asarray(Image.fromarray((np.clip(tile, 0, 1) * 255).astype(np.uint8)).resize((n_, n_), Image.LANCZOS), np.float32) / 255
        tile = blur(tile, 1.0)
        D = D / res
    tile = np.clip(tile, 0, 1)
    Image.fromarray((tile * 255 + 0.5).astype(np.uint8)).save(ART / id_ / 'sky.webp', quality=86, method=6)
    tile_mean = lin(tile).reshape(-1, 3).mean(0)

    # colours: horizon (lowest sky rows), upper (highest rows), zenith extrapolated a little
    hz = np.mean(bands_lo, 0) if bands_lo else mean_lin
    up = np.mean(bands_hi, 0) if bands_hi else mean_lin
    zen = np.clip(up + 0.35 * (up - hz), 0.002, 1)
    for k_, v_ in (('horizon', 'hz'), ('upper', 'up'), ('zenith', 'zen')):
        if k_ in prof:
            if v_ == 'hz':
                hz = lin(unhex(prof[k_]))
            elif v_ == 'up':
                up = lin(unhex(prof[k_]))
            else:
                zen = lin(unhex(prof[k_]))

    # palette of the sky's pigment (offsets about the local mean, sRGB) and mark size (canvas px)
    xs = np.concatenate([x[RNG.choice(len(x), min(len(x), int(6000 * w)), replace=False)] for x, w in hp_rgb]) if hp_rgb else np.zeros((10, 3))
    cen, wts = kmeans(xs.astype(np.float64), 6)
    order = np.argsort(-wts)
    cen, wts = cen[order], wts[order]
    radius = (sum(r * w for r, w in hp_lum) / sum(w for _, w in hp_lum)) if hp_lum else 3.0

    # the canvas's own sky along its top and side edges (linear, with confidence)
    ko = keys['original']
    kh, kw = ko.shape
    a = lin(arr(orig.resize((kw, kh), Image.LANCZOS)))
    N = 32
    strips = []
    for side in ('top', 'left', 'right'):
        row = []
        for i in range(N):
            t = (i + 0.5) / N
            if side == 'top':
                y0, y1 = int(0.03 * kh), int(0.15 * kh)
                x0, x1 = int((t - 0.06) * kw), int((t + 0.06) * kw)
            else:
                y0, y1 = int((t - 0.05) * kh), int((t + 0.05) * kh)
                x0, x1 = (int(0.03 * kw), int(0.14 * kw)) if side == 'left' else (int(0.86 * kw), int(0.97 * kw))
            y0, y1 = max(0, y0), min(kh, max(y0 + 1, y1))
            x0, x1 = max(0, x0), min(kw, max(x0 + 1, x1))
            kk = ko[y0:y1, x0:x1]
            s = kk.sum()
            if s < 1e-3:
                row.append([0, 0, 0, 0])
                continue
            c = (a[y0:y1, x0:x1] * kk[..., None]).sum((0, 1)) / s
            row.append([*c.tolist(), float(min(1.0, kk.mean() * 2.5))])
        row = np.array(row)
        # smooth along the edge (confidence-weighted)
        sm = row.copy()
        for i in range(N):
            j = np.arange(max(0, i - 2), min(N, i + 3))
            ww = row[j, 3] * np.exp(-0.5 * ((j - i) / 1.3) ** 2)
            if ww.sum() > 1e-4:
                sm[i, :3] = (row[j, :3] * ww[:, None]).sum(0) / ww.sum()
            sm[i, 3] = (row[j, 3] * np.exp(-0.5 * ((j - i) / 1.3) ** 2)).sum() / np.exp(-0.5 * ((j - i) / 1.3) ** 2).sum()
        strips.append(np.round(sm, 5).tolist())

    out = {
        'cloud': prof.get('cloud', 0.8), 'deck': prof.get('deck', 0.6), 'scale': prof.get('scale', 1.0),
        'marks': prof.get('marks', 'tile'), 'dotAmount': prof.get('dotAmount', 1.0), 'haze': prof.get('haze', 0.3),
        'keyViews': key_views, 'glows': prof.get('glows', []),
        'tilePx': D,
        'horizon': np.round(hz, 5).tolist(), 'upper': np.round(up, 5).tolist(), 'zenith': np.round(zen, 5).tolist(),
        'tileMean': np.round(tile_mean, 5).tolist(),
        'palette': [[*np.round(c, 4).tolist(), round(float(w), 4)] for c, w in zip(cen, wts)],
        'markPx': round(float(radius * 2), 2),
        'edges': strips,
        'views': sorted(keys),
    }
    if debug:
        dd = Path(debug)
        dd.mkdir(parents=True, exist_ok=True)
        tiles = np.concatenate([np.concatenate([tile, tile], 1)] * 2, 0)
        Image.fromarray((tiles * 255).astype(np.uint8)).resize((1024, 1024)).save(dd / f'{id_}-tile.jpg', quality=85)
        panels = []
        for n, k in keys.items():
            im = imgs[n].resize((k.shape[1], k.shape[0]))
            a_ = arr(im)
            ov = a_ * (1 - 0.6 * k[..., None]) + np.array([1.0, 0.0, 1.0]) * 0.6 * k[..., None]
            p = Image.fromarray((np.clip(ov, 0, 1) * 255).astype(np.uint8)).resize((256, round(256 * k.shape[0] / k.shape[1])))
            panels.append(p)
        Hh = max(p.height for p in panels)
        sheet = Image.new('RGB', (sum(p.width + 4 for p in panels), Hh), 'white')
        x = 0
        for p in panels:
            sheet.paste(p, (x, 0))
            x += p.width + 4
        sheet.save(dd / f'{id_}-keys.jpg', quality=85)
        sw = Image.new('RGB', (64 * 3 + 6 * 64, 64), 'white')
        for i, c in enumerate([hz, up, zen]):
            sw.paste(tuple((srgb(c) * 255).astype(int)), (i * 64, 0, i * 64 + 64, 64))
        for i, (c, w) in enumerate(zip(cen, wts)):
            sw.paste(tuple((np.clip(mean_s + c * 3, 0, 1) * 255).astype(int)), (192 + i * 64, 0, 192 + i * 64 + 64, 64))
        sw.save(dd / f'{id_}-colours.png')
    return out


def main():
    args = sys.argv[1:]
    debug = None
    if '--debug' in args:
        i = args.index('--debug')
        debug = args[i + 1]
        del args[i:i + 2]
    ids = args or [k for k in PROFILES if not k.startswith('_')]
    index = set(json.loads(INDEX.read_text())) if INDEX.exists() else set()
    for id_ in ids:
        d = bake(id_, PROFILES[id_], debug)
        (ART / id_ / 'sky.json').write_text(json.dumps(d, separators=(',', ':')) + '\n')
        index.add(id_)
        t = ART / id_ / 'sky.webp'
        k = ART / id_ / 'sky-key.png'
        print(f'{id_}: tile {t.stat().st_size // 1024} KB, key {k.stat().st_size // 1024} KB, marks {d["markPx"]} px', flush=True)
    INDEX.write_text(json.dumps(sorted(index)) + '\n')


if __name__ == '__main__':
    main()
