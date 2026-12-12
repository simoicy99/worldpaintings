#!/usr/bin/env python3
"""
Bake the ticket seller's head pigment from the existing study sheet onto the neutral CC0 MakeHuman head.

    python3 references/circus-sideshow/seller-pigment/bake.py [--preview /tmp/seller-pigment-preview]

numpy + Pillow only. Deterministic. Output: public/art/circus-sideshow/seller-pigment.webp
Coordinates and the sampling contract are in README.md (sample_uv / eye_uv below are the reference code).
"""
import argparse, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(ROOT, 'tools', 'portrait_bake'))
from core import load_obj, raster, vertex_normals          # noqa: E402
from camera import fit, project                            # noqa: E402

np.seterr(all='ignore')  # Accelerate raises spurious matmul warnings on macOS

# ---------------------------------------------------------------- the contract
W, H, HEAD_H = 768, 832, 704       # atlas; the bottom 704 rows are the head, the top 128 the eyes
ZC = 0.45                          # dm: vertical axis of the cylindrical unwrap (x=0, z=ZC)
Y0, Y1 = 5.6, 8.6                  # dm: rest height range of the head region
EYE_PX = {'L': (64, 64), 'R': (192, 64)}  # eye patch centres (px from top-left)
EYE_R = 60                         # px for a unit direction component

def sample_uv(xyz):
    """rest MakeHuman xyz (dm, unsculpted base.obj) -> (u, v), v up.
    u may sit on either side of the seam at the back of the head; see README."""
    x, y, z = xyz[..., 0], xyz[..., 1], xyz[..., 2]
    t = np.arctan2(x, z - ZC) / np.pi
    u = 0.5 + 0.5 * (1.6 * t - 0.6 * t * np.abs(t))       # more texels for the face than the back
    v = np.clip((y - Y0) / (Y1 - Y0), 0, 1) * (HEAD_H / H)
    return np.stack([u, v], -1)

def eye_uv(side, d_right, d_up):
    """side 'L'|'R' (hers); d_right/d_up: unit surface direction dotted with the eyeball's gaze-frame
    right (viewer's right = her left) and up."""
    cx, cy = EYE_PX[side]
    return np.stack([(cx + EYE_R * d_right) / W, 1 - (cy - EYE_R * d_up) / H], -1)

# ---------------------------------------------------------------- source
# source-heads.png = two lossless crops of concepts/ticket-seller-study.png:
#   sheet x 230..510  -> columns 0..280   (front view)
#   sheet x 1740..2150 -> columns 280..690 (her left profile)
CROP = {'front': (230, 0), 'side': (1740 - 280, 0)}   # sheet px - this = crop px

# landmarks: name -> (mesh pick, sheet px). The pick is (px, py) on an orthographic render of the
# neutral head at 360 px/dm: front x = px/360-1.3, y = 8.6-py/360; left side z = 2.0-px/360.
FRONT = {
    'R eye outer': ((313, 473), (319, 169)), 'R eye inner': ((405, 481), (353, 167)),
    'R upper lid': ((353, 456), (335.5, 158.5)), 'R lower lid': ((355, 490), (336, 173.5)),
    'L eye inner': ((531, 481), (398, 161)), 'L eye outer': ((623, 473), (435, 153.5)),
    'L upper lid': ((583, 456), (414.5, 148.5)), 'L lower lid': ((581, 490), (415.5, 163)),
    'R brow inner': ((420, 432), (355, 141)), 'R brow peak': ((337, 420), (332, 136)), 'R brow outer': ((280, 446), (309, 146)),
    'L brow inner': ((516, 432), (392, 133)), 'L brow peak': ((599, 420), (410, 127)), 'L brow outer': ((656, 446), (434, 133)),
    'nose tip': ((468, 594), (379, 203)), 'R ala': ((412, 600), (360, 209)), 'L ala': ((524, 600), (401, 206)),
    'R nostril': ((436, 628), (369, 213)), 'L nostril': ((500, 628), (393, 209)), 'subnasale': ((468, 643), (382, 217)),
    'R mouth corner': ((376, 715), (354, 247)), 'L mouth corner': ((560, 715), (413, 239.5)),
    'upper lip top': ((468, 689), (385, 237)), 'lip line': ((468, 715), (385.5, 244)), 'lower lip bottom': ((468, 757), (386.5, 254)),
    'chin bottom': ((468, 866), (389, 291)),
    'R cheek edge': ((267, 690), (307, 238)), 'L cheek edge': ((669, 690), (449, 232)),
    'R temple': ((248, 470), (300, 170)), 'L temple': ((688, 470), (452, 156)),
    'hairline centre': ((468, 205), (368, 72)),
}
SIDE = {
    'forehead': ((177, 300), (1807, 93)), 'brow': ((172, 430), (1799, 131)), 'nasion': ((180, 464), (1800, 148)),
    'upper lid': ((216, 457), (1807, 153.5)), 'eye outer': ((234, 473), (1829, 160)),
    'nose tip': ((119, 601), (1769.5, 204)), 'subnasale': ((157, 647), (1792, 218)),
    'upper lip': ((148, 690), (1793, 239)), 'mouth corner': ((209, 716), (1812, 244)), 'lower lip': ((159, 737), (1794.5, 251)),
    'chin front': ((182, 805), (1798.5, 281)), 'chin bottom': ((232, 862), (1812, 295)),
    'ear top': ((540, 455), (1941, 158)), 'tragus': ((507, 540), (1916, 189)), 'ear lobe': ((513, 632), (1916, 221)),
    'ear back': ((590, 520), (1949, 176)), 'jaw angle': ((455, 735), (1890, 262)),
}
# head outlines on the sheet (hair + skin, no collar, no background)
MASK = {
    'front': [(264, 140), (270, 92), (288, 56), (322, 32), (370, 22), (420, 28), (452, 57), (475, 102), (484, 150), (476, 178),
              (453, 195), (450, 232), (440, 262), (428, 284), (416, 297), (396, 306), (368, 302), (344, 285), (322, 266), (305, 240),
              (299, 215), (284, 200), (274, 172)],
    'side': [(1808, 92), (1832, 58), (1882, 28), (1960, 22), (2028, 38), (2056, 76), (2066, 130), (2056, 188), (2028, 232),
             (2000, 250), (2003, 275), (1945, 295), (1905, 312), (1885, 317), (1866, 303), (1822, 295), (1801, 283), (1796, 250),
             (1793, 235), (1797, 221), (1773, 207), (1774, 199), (1803, 165), (1800, 131), (1805, 95)],
}
PUPIL = {'R': (336, 165.5), 'L': (415.5, 155)}

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def blur(a, r):
    """separable box blur ×3 of (h,w[,c]) float arrays"""
    for _ in range(3):
        for ax in (0, 1):
            pad = [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)]
            c = np.cumsum(np.pad(a, pad, mode='edge'), axis=ax, dtype=np.float64)
            n = a.shape[ax]
            a = (np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis=ax) - np.take(c, range(n), axis=ax)) / (2 * r + 1)
    return a

def bilinear(img, xy):
    h, w = img.shape[:2]
    x = np.clip(xy[..., 0], 0, w - 1.001); y = np.clip(xy[..., 1], 0, h - 1.001)
    x0 = x.astype(int); y0 = y.astype(int); fx = (x - x0)[..., None]; fy = (y - y0)[..., None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy)
            + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)

def outline_fill(img, poly):
    """Replace everything outside the outline (and a 3 px rim) by paint reflected from inside it,
    so samples near the silhouette never pick up background and keep their dabs."""
    h, w = img.shape[:2]
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=255)
    m = np.array(m.filter(ImageFilter.MinFilter(7))) > 0
    ed = m & ~(np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1))
    ey, ex = np.nonzero(ed)
    oy, ox = np.nonzero(~m)
    out = img.copy()
    E = np.stack([ex, ey], -1).astype(float)
    for s in range(0, len(ox), 4000):
        O = np.stack([ox[s:s + 4000], oy[s:s + 4000]], -1).astype(float)
        near = E[np.argmin(((O[:, None, :] - E[None]) ** 2).sum(-1), axis=1)]
        d = near - O
        back = near + d * np.minimum(1, 26 / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-9))
        bx = np.clip(np.round(back[:, 0]).astype(int), 0, w - 1); by = np.clip(np.round(back[:, 1]).astype(int), 0, h - 1)
        ok = m[by, bx]
        nx = np.where(ok, bx, near[:, 0].astype(int)); ny = np.where(ok, by, near[:, 1].astype(int))
        out[oy[s:s + 4000], ox[s:s + 4000]] = img[ny, nx]
    return out

# ---------------------------------------------------------------- mesh
def load_head():
    V, VT, F = load_obj(os.path.join(ROOT, 'references', 'figure-reconstruction', 'makehuman', 'base.obj'))
    T = []
    for g, c in F:
        v = [i for i, _ in c]
        if g == 'body' and V[v, 1].max() > Y0 and np.abs(V[v, 0]).max() < 1.3:
            T.append(v[:3])
            if len(v) == 4: T.append([v[0], v[2], v[3]])
    return V, np.array(T)

def picks(V, T, marks, view):
    """unproject the landmark picks onto the neutral surface"""
    S = 360
    hx = V[:, 0] if view == 'front' else -V[:, 2]
    x0 = -1.3 if view == 'front' else -2.0
    dep = V[:, 2] if view == 'front' else V[:, 0]
    xy = np.stack([(hx - x0) * S, (8.6 - V[:, 1]) * S], -1)
    _, tid, bary = raster(xy, dep, T, 940, 1010)
    hy, hxp = np.nonzero(tid >= 0)
    P = []
    for name, ((px, py), _) in marks.items():
        k = np.argmin((hxp + 0.5 - px) ** 2 + (hy + 0.5 - py) ** 2)
        i, j = hy[k], hxp[k]
        P.append((V[T[tid[i, j]]] * bary[i, j][:, None]).sum(0))
    return np.array(P)

class View:
    """orthographic camera fitted to the landmarks, then a smooth 2D warp that pins them"""
    CENTER = np.array([0.0, 7.2, 0.6])

    def __init__(self, V, T, marks, view):
        self.view = view
        P = picks(V, T, marks, view)
        uv = np.array([s for _, s in marks.values()], float)
        k = 118.0
        r = P[:, 0] - 0 if view == 'front' else -(P[:, 2] - self.CENTER[2])
        init = [0, 0, 0, k, (uv[:, 0] - k * r).mean(), (uv[:, 1] + k * (P[:, 1] - self.CENTER[1])).mean()]
        prior = (np.array(init, float), np.array([8, 8, 10, 12, np.inf, np.inf], float) / np.r_[[0.25] * 4, 1, 1])
        self.cam = fit(P, uv, np.ones(len(P)) * 0.2, view, self.CENTER, init, prior)
        q, _ = project(P, self.cam, view, self.CENTER)
        self.q, self.res = q, uv - q
        d = np.linalg.norm(q[:, None] - q[None], axis=-1)
        self.coef = np.linalg.solve(self._phi(d) + 0.02 * np.eye(len(q)), self.res)
        self.fit_err = np.sqrt((self.res ** 2).sum(1)).mean()
        self.pin_err = np.linalg.norm(q + self._phi(d) @ self.coef - uv, axis=1).max()
        self.names = list(marks)

    @staticmethod
    def _phi(d):
        return np.exp(-(d / 17.0) ** 2) + 0.35 * np.exp(-(d / 60.0) ** 2)

    def __call__(self, p3):
        """surface points (n,3) -> sheet px"""
        q, _ = project(p3, self.cam, self.view, self.CENTER)
        out = q.copy()
        for s in range(0, len(q), 20000):
            d = np.linalg.norm(q[s:s + 20000, None] - self.q[None], axis=-1)
            out[s:s + 20000] += self._phi(d) @ self.coef
        return out

# ---------------------------------------------------------------- bake
def surface_map(V, T):
    """rasterise the head into the atlas: per texel the rest point and normal (outermost surface wins)"""
    N = vertex_normals(V, T)
    C = sample_uv(V)[T]                                    # (m,3,2)
    wrap = np.ptp(C[..., 0], axis=1) > 0.5
    C[..., 0] = np.where(wrap[:, None] & (C[..., 0] < 0.5), C[..., 0] + 1, C[..., 0])
    idx = np.r_[np.arange(len(T)), np.nonzero(wrap)[0]]
    C = np.concatenate([C, C[wrap] - [1, 0]])
    xy = np.stack([C[..., 0] * W, (1 - C[..., 1]) * H], -1).reshape(-1, 2)
    flat = V[T[idx]].reshape(-1, 3)
    radius = np.hypot(flat[:, 0], flat[:, 2] - ZC)
    _, tid, bary = raster(xy, radius, np.arange(len(flat)).reshape(-1, 3), W, H)
    m = tid >= 0
    Tm = T[idx[tid[m]]]; B = bary[m]
    P = (V[Tm] * B[..., None]).sum(1)
    n = (N[Tm] * B[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    return m, P, n

def inpaint(tex, m):
    """pull-push fill of uncovered texels"""
    out = tex.copy(); have = m.astype(float)
    for r in (2, 4, 8, 16, 32, 64):
        a = blur(out * have[..., None], r); b = blur(have, r)
        new = (have < 0.5) & (b > 0.02)
        out[new] = a[new] / b[new][:, None]; have[new] = 1
    return out

def dab_noise(seed, shape, r=2):
    n = blur(np.random.default_rng(seed).random(shape), r)
    order = np.argsort(n, axis=None)
    u = np.empty(n.size); u[order] = np.linspace(0, 1, n.size)      # uniform ranks
    return u.reshape(shape)

def choose(weight, noise, hard):
    """per-dab 0/1 choice that is exactly 0 where weight is 0 and 1 where it is 1"""
    edge = 0.5 / hard + 0.01
    return np.clip((weight * (1 + 2 * edge) - edge - noise) * hard + 0.5, 0, 1)[..., None]

def mirrored_tile(patch, width):
    """seamless tile whose period divides the atlas width, so the back seam closes"""
    t = np.concatenate([patch, patch[:, ::-1]], 1); t = np.concatenate([t, t[::-1]], 0)
    size = (width, round(t.shape[0] * width / t.shape[1]))
    return np.array(Image.fromarray(np.round(t).astype(np.uint8)).resize(size, Image.BICUBIC), float)

def bake():
    V, T = load_head()
    src = np.array(Image.open(os.path.join(HERE, 'source-heads.png')).convert('RGB'), float)
    crops = {'front': src[:, :280], 'side': src[:, 280:]}
    views = {'front': View(V, T, FRONT, 'front'), 'side': View(V, T, SIDE, 'side')}
    painted = {}
    for k, im in crops.items():
        off = np.array(CROP[k]) if k == 'front' else np.array((1740, 0))
        painted[k] = (outline_fill(im, np.array(MASK[k]) - off), off)

    m, P, n = surface_map(V, T)
    def take(k, pts):
        im, off = painted[k]
        return bilinear(im, views[k](pts) - off - 0.5)

    F = np.zeros((H, W, 3)); S = np.zeros((H, W, 3))
    F[m] = take('front', P)
    mirrored = P.copy(); mirrored[:, 0] = np.abs(mirrored[:, 0])   # her right side borrows the left profile
    S[m] = take('side', mirrored)
    F = inpaint(F, m); S = inpaint(S, m)

    xx, yy = np.meshgrid((np.arange(W) + 0.5) / W, np.arange(H) + 0.5)
    w_ = 2 * xx - 1                                                 # invert the u warp
    theta = np.degrees(np.sign(w_) * np.pi * (1.6 - np.sqrt(np.maximum(2.56 - 2.4 * np.abs(w_), 0))) / 1.2)
    ath = np.abs(theta)
    y = Y0 + (Y1 - Y0) * np.clip((H - yy) / HEAD_H, 0, 1)

    # bring the profile's broad tone to the front view's, row by row, on each side of the face
    lf, ls = blur(F, 9), blur(S, 9)
    for side in (-1, 1):
        band = (np.sign(theta) == side) & (ath > 30) & (ath < 52)
        cnt = band.sum(1); cols = np.nonzero(band.any(0))[0]
        delta = np.where(cnt[:, None] > 0, ((lf - ls) * band[..., None]).sum(1) / np.maximum(cnt, 1)[:, None], 0)
        delta = blur(delta[:, None, :], 24)[:, 0]
        half = np.sign(theta) == side
        fall = (1 - smooth(55, 120, ath)) * 0.85
        S = np.where(half[..., None], S + delta[:, None, :] * fall[..., None], S)

    # dab by dab (never a soft double exposure) from front view to profile
    a = smooth(29, 55, ath)
    # under the chin and jaw the front view sees the collar; let the profile take over sooner
    a = np.maximum(a, smooth(6.32, 6.08, y) * smooth(8, 30, ath))
    pick = choose(a, dab_noise(11, (H, W)), 5)
    tex = F * (1 - pick) + S * pick

    # the unseen back of the head: hair dabs lifted from the profile's own hair
    im, off = painted['side']
    hx0, hy0, hw, hh = 1915 - off[0], 55, 85, 80
    tile = mirrored_tile(im[hy0:hy0 + hh, hx0:hx0 + hw], W // 4)
    gy, gx = np.mgrid[0:H, 0:W]
    back = tile[(gy + 37) % tile.shape[0], (gx + 40) % tile.shape[1]]
    back2 = tile[(gy + 101) % tile.shape[0], (gx + 61) % tile.shape[1]]
    back = np.where(dab_noise(5, (H, W), 4)[..., None] > 0.5, back, back2)
    # skin below the nape stays skin; hair from the nape hairline up, coming forward above the ears
    start = np.interp(y, [5.6, 6.7, 7.0, 7.4, 8.0, 8.6], [181, 181, 128, 114, 112, 112])
    b = smooth(start - 8, start + 36, ath)
    top = smooth(8.22, 8.42, y) * smooth(20, 60, ath) + smooth(8.34, 8.52, y)
    b = np.clip(b + top, 0, 1)
    bp = choose(b, dab_noise(23, (H, W)), 2)
    tex = tex * (1 - bp) + back * bp
    # nape: below the hairline at the back use neck skin from the profile
    skin = im[215:285, 1900 - off[0]:1960 - off[0]]
    st = mirrored_tile(skin, W // 6)
    # two offsets mixed dab by dab, so the tile's mirror symmetry never reads as a motif
    nape = np.where(dab_noise(41, (H, W), 3)[..., None] > 0.5, st[(gy + 13) % st.shape[0], gx % st.shape[1]],
                    st[(gy + 71) % st.shape[0], (gx + 47) % st.shape[1]])
    c = smooth(118, 150, ath) * smooth(6.95, 6.7, y)
    # below the collar line the study shows linen: plain dabbed skin all round instead of a smear
    c = np.maximum(c, smooth(6.14, 5.95, y))
    # the backs of the ears, which neither view sees
    nz = np.zeros((H, W)); nz[m] = n[:, 2]
    ax = np.zeros((H, W)); ax[m] = np.abs(P[:, 0])
    c = np.maximum(c, smooth(0.76, 0.86, ax) * smooth(0.15, -0.3, nz) * smooth(6.85, 7.0, y) * smooth(7.75, 7.6, y))
    cp = choose(c, dab_noise(31, (H, W)), 4)
    tex = tex * (1 - cp) + nape * cp
    # no coverage seam in the wrap column
    tex = np.clip(tex, 0, 255)


    eyes(tex, painted['front'])
    return tex, views, (V, T)

def eyes(tex, front):
    """two eyeball patches, orthographic along the gaze: the study's iris and pupil on a muted sclera"""
    im, off = front
    rng = np.random.default_rng(3)
    for side, (px, py) in PUPIL.items():
        cx, cy = EYE_PX[side]
        g = np.arange(-64, 64) + 0.5
        dx, dy = np.meshgrid(g, g)
        r = np.hypot(dx, dy)
        noise = blur(rng.random((128, 128)), 1); noise = (noise - noise.mean()) / noise.std()
        sclera = np.array([133, 108, 112.0]) + noise[..., None] * np.array([11, 8, 9])
        sclera *= (1 - 0.3 * smooth(30, 62, r))[..., None]
        ri = 0.50 * EYE_R                                        # iris: 9 sheet px of radius
        ix = dx / ri * 9.0; iy = dy / ri * 9.0
        iy_s = np.where(iy < -3.5, -iy * 0.8, iy)               # the upper lid hides the top: borrow the bottom
        catch = (np.hypot(ix - 2, iy + 3.5) < 2.6)
        iy_s = np.where(catch, iy, iy_s)
        col = bilinear(im, np.stack([px + ix, py + iy_s], -1) - off - 0.5)
        k = smooth(ri * 1.08, ri * 0.9, r)[..., None]
        patch = sclera * (1 - k) + col * k
        patch *= (1 - 0.18 * smooth(ri * 0.82, ri, r) * smooth(ri * 1.15, ri, r))[..., None]
        tex[cy - 64:cy + 64, cx - 64:cx + 64] = np.clip(patch, 0, 255)

# ---------------------------------------------------------------- preview
def preview(tex, V, T, out):
    """unlit render of the textured neutral head, sampled exactly as README describes"""
    os.makedirs(out, exist_ok=True)
    eyesT, eyesUV, verts = [], [], [V]
    n0 = len(V)
    for side, s in (('L', 1), ('R', -1)):
        c = np.array([s * 0.3078, 7.2841, 1.2454]); R = 0.146
        th = np.linspace(0, np.pi, 24); ph = np.linspace(0, 2 * np.pi, 33)
        TH, PH = np.meshgrid(th, ph, indexing='ij')
        d = np.stack([np.sin(TH) * np.cos(PH), np.sin(TH) * np.sin(PH), np.cos(TH)], -1).reshape(-1, 3)
        verts.append(c + R * d)
        uv = eye_uv(side, d[:, 0], d[:, 1])
        q = []
        for i in range(23):
            for j in range(32):
                a = i * 33 + j
                q += [[a, a + 33, a + 1], [a + 1, a + 33, a + 34]]
        q = np.array(q)
        eyesT.append(q + n0); eyesUV.append(uv[q]); n0 += len(d)
    VA = np.vstack(verts)
    TA = np.vstack([T] + eyesT)
    C = sample_uv(V)[T]
    wrap = np.ptp(C[..., 0], axis=1) > 0.5
    C[..., 0] = np.where(wrap[:, None] & (C[..., 0] < 0.5), C[..., 0] + 1, C[..., 0])
    CA = np.concatenate([C] + eyesUV)
    S = 240
    cells = []
    for yaw in (0, 35, 65, 90, -45, -90, 135, 180):
        a = np.radians(yaw)
        right = np.array([np.cos(a), 0, -np.sin(a)]); f = np.array([np.sin(a), 0, np.cos(a)])
        Q = VA - np.array([0, 7.2, 0.5])
        xy = np.stack([(Q @ right + 1.45) * S, (1.45 - Q[:, 1]) * S], -1)
        w, h = int(2.9 * S), int(2.7 * S)
        _, tid, bary = raster(xy, Q @ f, TA, w, h)
        m = tid >= 0
        uv = (CA[tid[m]] * bary[m][..., None]).sum(1)
        img = np.full((h, w, 3), (40, 38, 58), float)
        img[m] = bilinear(np.concatenate([tex, tex[:, :2]], 1),
                          np.stack([(uv[:, 0] % 1) * W - 0.5, (1 - uv[:, 1]) * H - 0.5], -1))
        im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
        ImageDraw.Draw(im).text((10, 10), f'viewer yaw {yaw:+d} (+ = toward her left)', fill=(240, 230, 200))
        cells.append(im)
    w, h = cells[0].size
    sheet = Image.new('RGB', (w * 4, h * 2), (20, 20, 30))
    for i, c in enumerate(cells):
        sheet.paste(c, ((i % 4) * w, (i // 4) * h))
    sheet.save(os.path.join(out, 'sheet.png'))

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', default='')
    ap.add_argument('--out', default=os.path.join(ROOT, 'public', 'art', 'circus-sideshow', 'seller-pigment.webp'))
    a = ap.parse_args()
    tex, views, (V, T) = bake()
    for k, v in views.items():
        print(f'{k}: {len(v.names)} landmarks, camera fit mean {v.fit_err:.2f} px, after warp max {v.pin_err:.2f} px; '
              f'yaw/pitch/roll {np.round(v.cam[:3], 1).tolist()} px/dm {v.cam[3]:.1f}')
    Image.fromarray(np.round(tex).astype(np.uint8)).save(a.out, 'WEBP', quality=92, method=6)
    print(a.out, f'{W}x{H}', os.path.getsize(a.out), 'bytes')
    if a.preview:
        dec = np.array(Image.open(a.out).convert('RGB'), float)
        preview(dec, V, T, a.preview)
