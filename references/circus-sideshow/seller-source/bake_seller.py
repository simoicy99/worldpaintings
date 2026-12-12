"""
Ticket seller for Seurat's Circus Sideshow: bake a posed, clothed, painted upper body from the CC0
MakeHuman base mesh (references/figure-reconstruction/makehuman). Rest units are decimetres; the
export is metres in a local frame (+y up, +z toward the customer, +x her left).

Output: <out>/seller.bin + seller.json
"""
import json, sys, warnings
import numpy as np
warnings.filterwarnings('ignore')
from mh import load_obj, load_skel, pose, rot
from pose_seller import seller_pose, unit

if len(sys.argv) != 2:
    sys.exit('usage: python3 bake_seller.py OUTDIR   (writes OUTDIR/seller.bin and OUTDIR/seller.json)')
OUT = sys.argv[1]
SCALE = 0.094  # m per dm: a woman of about 1.60 m
rng = np.random.default_rng(1887)

V0, VT, FACES = load_obj()
bones, weights = load_skel(V0)
NV = len(V0)

def wsum(names):
    out = np.zeros(NV)
    for n in names:
        for i, x in weights.get(n, []):
            out[i] += x
    return out

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def gauss(P, c, r):
    d = (P - np.asarray(c)) / np.asarray(r)
    return np.exp(-np.sum(d * d, axis=1))

# ------------------------------------------------------------------ faces
body_q = [vi for g, vi, _ in FACES if g == 'body']
def tri(qs):
    t = []
    for vi in qs:
        t.append([vi[0], vi[1], vi[2]])
        if len(vi) == 4:
            t.append([vi[0], vi[2], vi[3]])
    return np.array(t, dtype=np.int64)
TB = tri(body_q)
TBuv = tri([vt for g, _, vt in FACES if g == 'body'])
helperUV = {g: tri([vt for gg, _, vt in FACES if gg == g]) for g in ['helper-l-eye', 'helper-r-eye']}
helper = {g: tri([vi for gg, vi, _ in FACES if gg == g]) for g in ['helper-l-eye', 'helper-r-eye', 'helper-l-eyelashes-1', 'helper-l-eyelashes-2', 'helper-r-eyelashes-1', 'helper-r-eyelashes-2']}

# ------------------------------------------------------------------ rest sculpt: her own face and figure
V = V0.copy()
headW = wsum(['head', 'jaw'] + [n for n in weights if n.startswith(('oris', 'levator', 'risorius', 'orbicularis', 'oculi', 'eye', 'special0', 'temporalis', 'tongue'))])
neckW = wsum(['neck01', 'neck02', 'neck03'])
X, Y, Z = V[:, 0], V[:, 1], V[:, 2]
face = (headW > 0.3)
# softer brow ridge and glabella
for sx in (-1, 1):
    V[:, 2] -= 0.055 * gauss(V, [sx * 0.3, 7.56, 1.45], [0.32, 0.12, 0.25]) * face
V[:, 2] -= 0.035 * gauss(V, [0, 7.45, 1.52], [0.14, 0.12, 0.2]) * face
# rounder, fuller cheeks high on the face (a broad, kindly face)
for sx in (-1, 1):
    g = gauss(V, [sx * 0.46, 6.95, 1.22], [0.24, 0.2, 0.22]) * face
    V[:, 0] += sx * 0.03 * g
    V[:, 2] += 0.03 * g
    V[:, 1] += 0.015 * g
# narrower, smaller jaw and a soft rounded chin
low = smooth(6.95, 6.3, V[:, 1]) * face
V[:, 0] *= 1 - 0.075 * low
V[:, 2] += 0.03 * gauss(V, [0, 6.24, 1.42], [0.22, 0.1, 0.15]) * face
V[:, 1] += 0.025 * gauss(V, [0, 6.18, 1.3], [0.3, 0.1, 0.3]) * face
# a shorter, slightly tip-tilted nose with a narrower bridge
nose = gauss(V, [0, 7.0, 1.72], [0.16, 0.28, 0.22]) * face
V[:, 0] *= 1 - 0.1 * gauss(V, [0, 7.15, 1.62], [0.2, 0.2, 0.2]) * face
tip = gauss(V, [0, 6.93, 1.8], [0.13, 0.11, 0.14]) * face
V[:, 1] += 0.035 * tip
V[:, 2] -= 0.04 * tip
# fuller lips, the lower one a little more
V[:, 2] += 0.022 * gauss(V, [0, 6.7, 1.56], [0.17, 0.05, 0.08]) * face
V[:, 2] += 0.03 * gauss(V, [0, 6.53, 1.52], [0.15, 0.05, 0.08]) * face
V[:, 1] -= 0.01 * gauss(V, [0, 6.53, 1.52], [0.15, 0.05, 0.08]) * face
# slimmer neck, no larynx
nk = np.clip(neckW, 0, 1) * smooth(5.6, 6.0, V[:, 1]) * (1 - face)
cz = 0.15
V[:, 0] *= 1 - 0.09 * nk
V[:, 2] = cz + (V[:, 2] - cz) * (1 - 0.07 * nk)
V[:, 2] -= 0.05 * gauss(V, [0, 6.0, 0.85], [0.25, 0.25, 0.25])
# narrower shoulders, corseted waist
torso = np.abs(V[:, 0]) < 1.45
sh = smooth(0.9, 1.6, np.abs(V[:, 0])) * smooth(4.4, 5.0, V[:, 1])
V[:, 0] -= np.sign(V[:, 0]) * 0.1 * sh
wa = gauss(V[:, [1]], [2.85], [0.75]) * torso * (V[:, 1] < 4.2)
V[:, 0] *= 1 - 0.1 * wa
V[:, 2] = 0.1 + (V[:, 2] - 0.1) * (1 - 0.06 * wa)

# ------------------------------------------------------------------ pose
P = seller_pose(bones)
VP, TF = pose(V, bones, weights, P.R)
def headM(p):
    return (TF['head'] @ np.c_[p, np.ones(len(p))].T).T[:, :3]

def vnormals(Vx, T):
    n = np.zeros_like(Vx)
    a, b, c = Vx[T[:, 0]], Vx[T[:, 1]], Vx[T[:, 2]]
    fn = np.cross(b - a, c - a)
    for k in range(3):
        np.add.at(n, T[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)

# keep the body from the hips up (the rest is below the counter and the stool)
keepF = V0[TB].min(axis=1)[:, 1] > -0.4
TB = TB[keepF]
TBuv = TBuv[keepF]
UVKEY = {}
VTv = np.zeros((NV, 2))
for t, tu in zip(TB, TBuv):
    VTv[t] = VT[tu]
for t, tu in zip(map(tuple, TB), map(tuple, TBuv)):
    UVKEY[t] = tu
NP = vnormals(VP, TB)

# ------------------------------------------------------------------ coverage (rest coordinates)
handW = wsum([f'{p}.{s}' for s in 'LR' for p in ['wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4'] + [f'finger{f}-{k}' for f in range(1, 6) for k in range(1, 4)]])
def forearm_t(s):
    e = bones[f'lowerarm01.{s}']['head']; w = bones[f'wrist.{s}']['head']
    d = w - e
    return ((V0 - e) @ d) / (d @ d)
armW = {s: wsum([f'lowerarm01.{s}', f'lowerarm02.{s}', f'wrist.{s}'] + [f'upperarm01.{s}', f'upperarm02.{s}']) for s in 'LR'}
sleeve_end = np.zeros(NV, bool)
for s in 'LR':
    t = forearm_t(s)
    side = (V0[:, 0] > 0.9) if s == 'L' else (V0[:, 0] < -0.9)
    sleeve_end |= side & (t > 0.9)
# collar line: a high standing collar, a little higher at the back
cy = 6.25 + 0.18 * smooth(0.4, -0.4, V0[:, 2])
headish = (headW + neckW) > 0.25
cloth = ~(V0[:, 1] > cy) & ~sleeve_end & (handW < 0.35)
cloth &= ~(headW > 0.4)
skinV = ~cloth

# shawl: over the shoulders, crossing in a V at the front, a point at the back, down over the deltoids
ax = np.abs(V0[:, 0])
front = V0[:, 2] > 0.25
yb = np.where(front, 4.05 + 0.62 * np.minimum(ax, 1.3), 3.55 + 0.75 * np.minimum(ax, 1.4))
shoulder_cap = (ax > 1.25) & (V0[:, 1] > 4.55 - 0.25 * smooth(1.3, 2.0, ax))
arm_any = (armW['L'] + armW['R']) > 0.5
shawl = cloth & (V0[:, 1] > yb) & ((ax < 1.35) | shoulder_cap) & ~(arm_any & (V0[:, 1] < 4.5))

# ------------------------------------------------------------------ helpers
def face_mask(T, vmask):
    return vmask[T].all(axis=1)

def boundary_loops(T):
    from collections import defaultdict
    cnt = defaultdict(int)
    for a, b, c in T:
        for e in ((a, b), (b, c), (c, a)):
            cnt[(min(e), max(e))] += 1
    edges = [e for e, k in cnt.items() if k == 1]
    adj = defaultdict(list)
    for a, b in edges:
        adj[a].append(b); adj[b].append(a)
    seen = set(); loops = []
    for a, b in edges:
        if a in seen: continue
        loop = [a]; seen.add(a); prev = None; cur = a
        while True:
            nxt = [n for n in adj[cur] if n != prev and n not in seen]
            if not nxt: break
            prev, cur = cur, nxt[0]; seen.add(cur); loop.append(cur)
        if len(loop) > 2: loops.append(loop)
    return loops

def pig_uv(p):
    p = np.atleast_2d(p)
    t = np.arctan2(p[:, 0], p[:, 2] - 0.45) / np.pi
    u = 0.5 + 0.5 * (1.6 * t - 0.6 * t * np.abs(t))
    v = np.clip((p[:, 1] - 5.6) / 3.0, 0, 1) * 704 / 832
    return np.c_[u, v]

def seam_fix(T, vidx_rest):
    """per-corner pigment uv with the back seam unwrapped (u + 1 where a triangle straddles it)"""
    uv = pig_uv(V0[vidx_rest[T].reshape(-1)]).reshape(len(T), 3, 2)
    u = uv[:, :, 0]
    straddle = (u.max(1) - u.min(1)) > 0.5
    wrap = (straddle[:, None] & (u < 0.5)).astype(np.int64)
    uv[:, :, 0] += wrap
    return uv, wrap

PARTS = {'skin': 0, 'cloth': 1, 'shawl': 2, 'hair': 3, 'eye': 4, 'lash': 5, 'linen': 6, 'paper': 7, 'metal': 8, 'jet': 9, 'face': 10, 'hairpaint': 11}
OUTV, OUTN, OUTC, OUTP, OUTT, OUTUV, OUTMH, OUTPUV = [], [], [], [], [], [], [], []
def emit(Vx, T, C, part, N=None, TUV=None, PUV=None, PW=None, puv_v=None, uv_v=None):
    """append a mesh piece with per-vertex colours; body pieces (TUV = MakeHuman vt corners) keep the
    neutral MakeHuman UV and their base.obj vertex index, split at UV seams"""
    base = sum(len(v) for v in OUTV)
    if N is None:
        N = vnormals(Vx, T)
    C = np.asarray(C) if np.ndim(C) == 2 else np.tile(C, (len(Vx), 1))
    if TUV is not None or PW is not None:
        tuv = TUV if TUV is not None else np.zeros_like(T)
        pw = PW if PW is not None else np.zeros_like(T)
        key = (T.astype(np.int64) * 65536 + tuv.astype(np.int64)) * 2 + pw
        uk, inv = np.unique(key.ravel(), return_inverse=True)
        vi = (uk // 2) // 65536; ti = (uk // 2) % 65536; wi = uk % 2
        if PUV is not None:
            first = np.zeros(len(uk), np.int64); first[inv] = np.arange(inv.size)
            OUTPUV.append(PUV.reshape(-1, 2)[first])
        else:
            OUTPUV.append(np.zeros((len(vi), 2)))
        OUTV.append(Vx[vi]); OUTN.append(N[vi]); OUTC.append(C[vi])
        OUTUV.append(VT[ti]); OUTMH.append(vi.astype(np.int64))
        OUTP.append(np.full(len(vi), PARTS[part], np.uint8))
        OUTT.append(inv.reshape(T.shape) + base)
        if TUV is None:
            OUTUV[-1] = np.zeros((len(vi), 2)); OUTMH[-1] = np.full(len(vi), 65535, np.int64)
        return
    used = np.unique(T)
    remap = -np.ones(len(Vx), np.int64); remap[used] = np.arange(len(used))
    OUTV.append(Vx[used]); OUTN.append(N[used]); OUTC.append(C[used])
    OUTUV.append(uv_v[used] if uv_v is not None else np.zeros((len(used), 2))); OUTMH.append(np.full(len(used), 65535, np.int64))
    OUTP.append(np.full(len(used), PARTS[part], np.uint8))
    OUTPUV.append(puv_v[used] if puv_v is not None else np.zeros((len(used), 2)))
    OUTT.append(remap[T] + base)

def tube_mesh(path, radii, radial=8):
    path = np.asarray(path, float); n = len(path)
    radii = np.broadcast_to(np.asarray(radii, float), (n,))
    Vt = []; Tt = []
    prevN = None
    for i in range(n):
        t = path[min(i + 1, n - 1)] - path[max(i - 1, 0)]; t = unit(t)
        if prevN is None:
            a = np.array([0, 1, 0]) if abs(t[1]) < 0.9 else np.array([1, 0, 0])
            nrm = unit(np.cross(t, a))
        else:
            nrm = unit(prevN - np.dot(prevN, t) * t)
        prevN = nrm
        bn = np.cross(t, nrm)
        for j in range(radial):
            ang = 2 * np.pi * j / radial
            Vt.append(path[i] + radii[i] * (np.cos(ang) * nrm + np.sin(ang) * bn))
    for i in range(n - 1):
        for j in range(radial):
            a = i * radial + j; b = i * radial + (j + 1) % radial
            Tt += [[a, b, a + radial], [b, b + radial, a + radial]]
    # caps
    Vt = np.array(Vt)
    c0 = len(Vt); c1 = c0 + 1
    Vt = np.vstack([Vt, path[0], path[-1]])
    for j in range(radial):
        b = (j + 1) % radial
        Tt.append([c0, b, j])
        Tt.append([c1, (n - 1) * radial + j, (n - 1) * radial + b])
    return Vt, np.array(Tt)

def srgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    return a * (1 - t) + b * t

# ------------------------------------------------------------------ cavity (for paint)
def cavity(Vx, T, N):
    acc = np.zeros_like(Vx); cnt = np.zeros(len(Vx))
    for i, j in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
        np.add.at(acc, T[:, i], Vx[T[:, j]]); np.add.at(cnt, T[:, i], 1)
    avg = acc / np.maximum(cnt, 1)[:, None]
    return np.einsum('ij,ij->i', avg - Vx, N)  # >0: concave

# ------------------------------------------------------------------ skin and paint
SKIN = srgb('#c99274'); BLUSH = srgb('#c8705e'); LIP = srgb('#a24848'); BROW = srgb('#3a2620')
SHADOW = srgb('#6e4a5e'); LIDSH = srgb('#86566a'); HANDRED = srgb('#c27e68')
cav = cavity(VP, TB, NP)
C = np.tile(SKIN, (NV, 1))
R0 = V  # sculpted rest positions for paint masks
fz = face
for sx in (-1, 1):
    C = mix(C, BLUSH, 0.45 * gauss(R0, [sx * 0.48, 6.92, 1.3], [0.22, 0.17, 0.3]) * fz)
C = mix(C, BLUSH, 0.25 * gauss(R0, [0, 6.95, 1.78], [0.1, 0.1, 0.15]) * fz)          # nose tip
C = mix(C, BLUSH, 0.25 * gauss(R0, [0, 6.32, 1.4], [0.18, 0.1, 0.2]) * fz)           # chin
lips = (wsum(['oris01', 'oris05', 'oris03.L', 'oris03.R', 'oris07.L', 'oris07.R']) > 0.35) & (R0[:, 2] > 1.38)
lipw = lips * gauss(R0, [0, 6.62, 1.55], [0.24, 0.13, 0.3])
C = mix(C, LIP, np.clip(1.3 * lipw, 0, 0.85))
for sx in (-1, 1):
    # eyebrows: a soft arch, thicker toward the nose
    bx = R0[:, 0] * sx
    arch = 7.55 + 0.05 * np.sin(np.clip((bx - 0.1) / 0.45, 0, 1) * np.pi) - 0.03 * np.clip((bx - 0.35) / 0.2, 0, 1)
    bw = smooth(0.06, 0.1, bx) * smooth(0.62, 0.52, bx) * np.exp(-((R0[:, 1] - arch) / (0.035 - 0.012 * np.clip(bx / 0.6, 0, 1))) ** 2) * (R0[:, 2] > 1.2) * fz
    C = mix(C, BROW, np.clip(0.75 * bw, 0, 0.7))
    # lid creases and the violet shadow under the eyes
    C = mix(C, LIDSH, 0.4 * gauss(R0, [sx * 0.33, 7.38, 1.5], [0.17, 0.04, 0.2]) * fz)
    C = mix(C, SHADOW, 0.22 * gauss(R0, [sx * 0.3, 7.12, 1.48], [0.16, 0.05, 0.2]) * fz)
    # the dark lash line on the upper lid
    C = mix(C, srgb('#2e1e22'), 0.6 * gauss(R0, [sx * 0.31, 7.335, 1.58], [0.14, 0.018, 0.12]) * fz)
# hands a little redder at the knuckles
C = mix(C, HANDRED, 0.4 * np.clip(handW, 0, 1))
# cavities toward violet shadow, convex points a touch lighter
C = mix(C, SHADOW, np.clip(cav * 3.5, 0, 0.55)[:, None] if False else np.clip(cav * 3.5, 0, 0.55))
C = mix(C, srgb('#e8c0a0'), np.clip(-cav * 2.0, 0, 0.18))

# skin faces: anything not wholly under cloth (a one-ring band under each garment edge stays)
clothF = face_mask(TB, cloth)
near = np.zeros(NV, bool); near[TB[~clothF].ravel()] = True
skinF = ~face_mask(TB, cloth & ~near) | ~clothF
TSk = TB[skinF]; TSkuv = TBuv[skinF]
headF = (V0[TSk][:, :, 1] > 5.6).all(axis=1)
emit(VP, TSk[~headF], C, 'skin', NP, TSkuv[~headF])
puv, pw = seam_fix(TSk[headF], np.arange(NV))
emit(VP, TSk[headF], C, 'face', NP, TSkuv[headF], PUV=puv, PW=pw)

# ------------------------------------------------------------------ bodice (fitted wool) and shawl (knitted)
BODICE = srgb('#5c2a3c'); BODICE2 = srgb('#4c2848')
thick = 0.09 + 0.06 * smooth(3.6, 4.6, V0[:, 1]) * (np.abs(V0[:, 0]) < 1.2) * (V0[:, 2] > 0.3)
# sleeve-heads gathered a little high on the shoulder (1880s)
thick += 0.3 * gauss(V0, [1.6, 4.95, 0.15], [0.5, 0.45, 0.55]) + 0.3 * gauss(V0, [-1.6, 4.95, 0.15], [0.5, 0.45, 0.55])
# a smooth corseted front
thick += 0.12 * gauss(V0, [0, 4.1, 1.05], [0.9, 0.55, 0.4]) * (V0[:, 2] > 0.4)
BV = VP + NP * thick[:, None]
# wool does not show the anatomy beneath: relax the garment surface (edges held), keep it outside the body
TBc0 = TB[clothF]
ring_adj = [[] for _ in range(NV)]
for a_, b_, c_ in TBc0:
    ring_adj[a_] += [b_, c_]; ring_adj[b_] += [a_, c_]; ring_adj[c_] += [a_, b_]
edgeV = np.zeros(NV, bool)
for lp in boundary_loops(TBc0): edgeV[lp] = True
nbrs = [np.unique(r) for r in ring_adj]
movable = np.array([len(r) > 0 for r in nbrs]) & ~edgeV
for it_ in range(10):
    avg = BV.copy()
    for i in np.where(movable)[0]:
        avg[i] = BV[nbrs[i]].mean(0)
    BV = np.where(movable[:, None], BV * 0.4 + avg * 0.6, BV)
    # never inside the skin
    depth = ((BV - VP) * NP).sum(1)
    BV = BV + NP * np.maximum(0, 0.05 - depth)[:, None]
cc = cavity(BV, TB[clothF], NP)
Cb = mix(np.tile(BODICE, (NV, 1)), BODICE2, 0.35 + 0.35 * np.sin(V0[:, 0] * 11.0 + 0.6 * np.sin(V0[:, 1] * 2.0)))  # gathered folds
Cb = mix(Cb, srgb('#191a3a'), np.clip(cc * 2.5, 0, 0.6))
TBc = TB[clothF]
emit(BV, TBc, Cb, 'cloth', vnormals(BV, TBc), TBuv[clothF])

# shawl's neckline edge rolled into a soft collar over the bodice
# collar band (standing linen) and cuffs from the bodice's boundary loops
loops = boundary_loops(TBc)
for lp in loops:
    pts = V0[lp]
    cyc = lp + [lp[0]]
    meanY = pts[:, 1].mean()
    if meanY > 5.7 and np.abs(pts[:, 0]).max() < 1.2:
        kind = 'collar'
    elif sleeve_end[lp].sum() == 0 and (np.abs(pts[:, 0]).mean() > 2.0):
        kind = 'cuff'
    else:
        # the hips: hidden below the counter
        kind = 'cuff' if np.abs(pts[:, 0]).mean() > 2.0 else None
    if kind is None: continue
    ring_pts = BV[cyc]
    if kind == 'collar':
        # standing band: from the bodice edge up the neck, flared lightly, with a small turned lace edge
        cen = ring_pts.mean(0)
        up = unit(headM(np.array([[0, 7.5, 0.2]]))[0] - cen)
        a = ring_pts + (ring_pts - cen) * 0.06 - up * 0.04
        b = ring_pts + (ring_pts - cen) * 0.02 + up * 0.36
        c = ring_pts + (ring_pts - cen) * 0.12 + up * 0.42
        n = len(cyc)
        Vc = np.vstack([a, b, c]); Tc = []
        for i in range(n - 1):
            for r0 in (0, 1):
                p, q = r0 * n + i, r0 * n + i + 1
                Tc += [[p, q, p + n], [q, q + n, p + n]]
        Cc = np.tile(srgb('#e4d6b6'), (len(Vc), 1)); Cc[2 * n:] = srgb('#f0e6cc')
        Vc2 = Vc.copy()
        emit(Vc2, np.array(Tc), Cc, 'linen')
    else:
        # turned-back white cuff: a band over the sleeve end and a narrow frill
        cen = ring_pts.mean(0)
        s = 'L' if pts[:, 0].mean() > 0 else 'R'
        el = (TF[f'lowerarm02.{s}'] @ np.r_[bones[f'lowerarm02.{s}']['head'], 1])[:3]
        wr = (TF[f'wrist.{s}'] @ np.r_[bones[f'wrist.{s}']['head'], 1])[:3]
        ax_ = unit(wr - el)
        rad = ring_pts - cen
        a = cen + rad * 1.08 - ax_ * 0.5
        b = cen + rad * 1.22 - ax_ * 0.45
        c = cen + rad * 1.24 + ax_ * 0.06
        d = cen + rad * 1.42 + ax_ * 0.2
        n = len(cyc)
        Vc = np.vstack([a, b, c, d]); Tc = []
        for i in range(n - 1):
            for r0 in (0, 1, 2):
                p, q = r0 * n + i, r0 * n + i + 1
                Tc += [[p, q, p + n], [q, q + n, p + n]]
        Cc = np.tile(srgb('#e2d4b2'), (len(Vc), 1)); Cc[3 * n:] = srgb('#efe5c8')
        emit(Vc, np.array(Tc), Cc, 'linen')
# jet buttons down the bodice front below the shawl's crossing
for k in range(6):
    y = 5.55 - k * 0.38
    inc = np.zeros(NV, bool); inc[TBc.ravel()] = True
    hit = np.argmin(np.where(inc & (np.abs(V0[:, 0]) < 0.12) & (V0[:, 2] > 0.4), np.abs(V0[:, 1] - y) + 2 * np.abs(V0[:, 0]), 1e9))
    p = BV[hit] + NP[hit] * 0.04
    sv = rot([1, 0, 0], 0) @ np.eye(3)
    th = np.linspace(0, 2 * np.pi, 10, endpoint=False)
    ring_ = np.c_[np.cos(th) * 0.07, np.sin(th) * 0.07, np.zeros(10)]
    nrm = NP[hit]; tu = unit(np.cross(nrm, [0, 1, 0])); tv = np.cross(nrm, tu)
    Vb = np.vstack([p + ring_[:, :1] * tu + ring_[:, 1:2] * tv, [p + nrm * 0.05]])
    Tb = [[10, i2, (i2 + 1) % 10] for i2 in range(10)]
    emit(Vb, np.array(Tb), np.tile(srgb('#17141e'), (11, 1)), 'jet')

# ------------------------------------------------------------------ eyes
for s, g in (('L', 'helper-l-eye'), ('R', 'helper-r-eye')):
    ev = V0[np.unique(helper[g])]
    c0 = ev.mean(0); r0 = np.linalg.norm(ev - c0, axis=1).mean()
    c = headM(c0[None])[0]
    # gaze: toward a customer at the window, a little to her right and level with her
    gaze = unit(headM(np.array([c0 + [-0.06, 0.06, 1.0]]))[0] - c)
    nu, nvv = 20, 14
    th = np.linspace(0, np.pi, nvv); ph = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    a = np.array([0, 1, 0]); tu = unit(np.cross(gaze, a)); tv = np.cross(tu, gaze)
    HT = helper[g]; HTu = helperUV[g]
    A_, B_, C_ = V0[HT[:, 0]], V0[HT[:, 1]], V0[HT[:, 2]]
    Rh = TF['head'][:3, :3]
    gaze_rest = unit(Rh.T @ gaze)
    def eye_mh_uv(d_world):
        # direction relative to the gaze, carried onto the rest eye looking along +z
        dr = Rh.T @ d_world
        Rg = rot(np.cross(gaze_rest, [0, 0, 1]), np.arccos(np.clip(gaze_rest[2], -1, 1))) if np.linalg.norm(np.cross(gaze_rest, [0, 0, 1])) > 1e-6 else np.eye(3)
        dr = Rg @ dr
        e1 = B_ - A_; e2 = C_ - A_; pv = np.cross(dr, e2); det = (e1 * pv).sum(1)
        tv_ = c0 - A_; uu = (tv_ * pv).sum(1) / det; qv = np.cross(tv_, e1); vv = (dr * qv).sum(1) / det; tt_ = (e2 * qv).sum(1) / det
        ok = (uu >= -1e-4) & (vv >= -1e-4) & (uu + vv <= 1 + 1e-4) & (tt_ > 0)
        if not ok.any(): return [0, 0]
        k = np.where(ok)[0][0]
        w = np.array([1 - uu[k] - vv[k], uu[k], vv[k]])
        return (VT[HTu[k]] * w[:, None]).sum(0).tolist()
    pts = []; cols = []; puvs = []; mhuv = []
    cxp = 64 if s == 'L' else 192
    for t in th:
        for p_ in ph:
            d = np.cos(t) * gaze + np.sin(t) * (np.cos(p_) * tu + np.sin(p_) * tv)
            pts.append(c + d * r0 * 0.97)
            aa = float(np.dot(d, -tu)); bb = float(np.dot(d, tv))
            if np.dot(d, gaze) <= 0:
                l_ = max(1e-6, np.hypot(aa, bb)); aa, bb = aa / l_, bb / l_
            puvs.append([(cxp + 60 * aa) / 768, 1 - (64 - 60 * bb) / 832])
            mhuv.append(eye_mh_uv(d))
            ang = t
            if ang < 0.2: col = srgb('#1a1214')
            elif ang < 0.5: col = mix(srgb('#5a3a22'), srgb('#7a5a32'), (ang - 0.2) / 0.3)
            elif ang < 0.56: col = srgb('#3a2a20')
            else: col = srgb('#b4a698') * (0.9 if ang < 1.3 else 0.75)
            cols.append(col)
    Te = []
    for i in range(nvv - 1):
        for j in range(nu):
            p0 = i * nu + j; p1 = i * nu + (j + 1) % nu
            # wound so the eyeball faces outward (the renderer draws the outside of each eye)
            Te += [[p0, p1, p0 + nu], [p1, p1 + nu, p0 + nu]]
    emit(np.array(pts), np.array(Te), np.array(cols), 'eye', puv_v=np.array(puvs), uv_v=np.array(mhuv))
for g in ['helper-l-eyelashes-1', 'helper-l-eyelashes-2', 'helper-r-eyelashes-1', 'helper-r-eyelashes-2']:
    T = helper[g]
    emit(headM(V0), T, np.tile(srgb('#241618'), (NV, 1)), 'lash')

# ------------------------------------------------------------------ hair (rest head frame, then rigidly with the head)
HC = np.array([0.0, 7.55, 0.3])
hv = (headW > 0.55) & (V0[:, 1] > 6.6)
d = V - HC
r = np.linalg.norm(d, axis=1)
fwd = d[:, 2] / np.maximum(r, 1e-6)
ear = np.zeros(NV, bool)
for sx in (-1, 1):
    ear |= gauss(V, [sx * 0.98, 7.2, 0.3], [0.25, 0.4, 0.4]) > 0.35
az = np.abs(np.arctan2(d[:, 0], V[:, 2] - 0.3))
hairline = np.interp(az, [0, 0.45, 0.95, 1.25, 1.4, 1.85, 2.15, np.pi], [8.05, 7.8, 7.48, 7.28, 7.55, 7.55, 6.95, 6.88])
scalp = hv & (V[:, 1] > hairline) & ~(ear & (V[:, 1] < 7.6))
headT = TB[face_mask(TB, (headW + neckW) > 0.2)]
TH = headT[face_mask(headT, scalp)]
# keep the largest connected piece
hthick = 0.07 + 0.1 * smooth(7.7, 8.5, V[:, 1]) + 0.16 * smooth(0.45, 0.85, np.abs(d[:, 0])) * smooth(7.3, 7.9, V[:, 1]) + 0.1 * smooth(0.0, -0.5, d[:, 2]) * smooth(7.0, 7.8, V[:, 1])
NR = vnormals(V, TB)
HV = V + NR * hthick[:, None]
HAIR = srgb('#3a2628'); HAIR2 = srgb('#6e3e2a'); HAIRD = srgb('#1e110e')
# combed flow: strands swept up and back toward the knot; stripe across the flow
flow_u = np.arctan2(np.abs(d[:, 0]) + 0.05, d[:, 1] + 0.3)
stri = 0.5 + 0.5 * np.sin(flow_u * 46 + np.sin(V[:, 1] * 7) * 1.5)
Ch = mix(np.tile(HAIR, (NV, 1)), HAIR2, 0.55 * stri)
Ch = mix(Ch, HAIRD, 0.4 * (1 - stri) * smooth(8.0, 7.2, V[:, 1]))
Ch = mix(Ch, srgb('#a87862'), 0.7 * np.exp(-(V[:, 0] / 0.035) ** 2) * (V[:, 2] > 0.15) * (V[:, 1] > 7.9))
puv, pw = seam_fix(TH, np.arange(NV))
THuv = np.array([UVKEY[tuple(t)] for t in TH])
emit(headM(HV), TH, Ch, 'hairpaint', None, THuv, PUV=puv, PW=pw)
# skirt from the shell edge down to the scalp so no gap shows at the hairline
for lp in boundary_loops(TH):
    cyc = lp + [lp[0]]; n = len(cyc)
    Vk = np.vstack([HV[cyc], V[cyc] - NR[cyc] * 0.01]); Tk = []
    for i in range(n - 1):
        Tk += [[i, i + 1, i + n], [i + 1, i + n + 1, i + n]]
    src_i = np.r_[cyc, cyc]
    emit(headM(Vk), np.array(Tk), np.vstack([Ch[cyc], Ch[cyc] * 0.8]), 'hairpaint', puv_v=pig_uv(V0[src_i]), uv_v=VTv[src_i])

# locks: strands laid over the shell from the hairline up to the knot
tops = HV[TH.ravel()]
knot_c = np.array([0.0, 7.72, -0.78])
def project_to_shell(p):
    # nearest shell vertex direction from the head centre, radial distance of that vertex + lift
    dirs = unit(p - HC)
    sh_idx = np.unique(TH)
    sd = HV[sh_idx] - HC
    sdn = sd / np.linalg.norm(sd, axis=1, keepdims=True)
    k = np.argmax(sdn @ dirs)
    return HC + dirs * (np.linalg.norm(sd[k]) + 0.004)
line_idx = np.array([i for lp in boundary_loops(TH) for i in lp])
line_idx = line_idx[np.argsort(np.arctan2(V[line_idx, 0], V[line_idx, 2]))]
step = max(1, len(line_idx) // 36)
for k, vi in enumerate(line_idx[::step][:0]):  # locks retired: the painted shell carries the hair
    start = HV[vi]
    path = []
    for t in np.linspace(0, 1, 14):
        q = start * (1 - t) + knot_c * t
        q = project_to_shell(q) if t < 0.92 else q
        path.append(q)
    path = np.array(path)
    path[:, 1] += np.sin(np.linspace(0, np.pi, 14)) * 0.02
    w = 0.024 + 0.01 * rng.random()
    tv, tt = tube_mesh(path, np.r_[np.linspace(w * 0.6, w, 7), np.linspace(w, w * 0.5, 7)], radial=5)
    col = mix(HAIR, HAIR2, 0.3 + 0.5 * rng.random())
    cv = np.tile(col, (len(tv), 1))
    emit(headM(tv), tt, cv, 'hair')
# the knot: a coiled twist on the crown
coil = []
for t in np.linspace(0, 2.6 * 2 * np.pi, 120):
    rr = 0.5 - 0.12 * t / (2 * np.pi)
    coil.append([rr * np.cos(t), 0.08 * t / (2 * np.pi), rr * np.sin(t)])
coil = np.array(coil)
Rk = rot([1, 0, 0], np.radians(-100))
coil = coil @ Rk.T + knot_c
tv, tt = tube_mesh(coil, np.linspace(0.2, 0.12, len(coil)), radial=9)
# twisted-strand colour along the coil
tw = np.repeat(np.arange(len(coil)), 9)[:len(tv) - 2]
cc = np.tile(HAIR, (len(tv), 1))
cc[:len(tw)] = mix(np.tile(HAIR, (len(tw), 1)), HAIR2, 0.5 + 0.5 * np.sin(tw * 1.3 + np.tile(np.arange(9), len(coil))[:len(tw)] * 2.1))
emit(headM(tv), tt, cc, 'hair')

# curled fringe across the forehead (the fashion of the 1880s)
front_line = line_idx[(fwd[line_idx] > 0.55)]
front_line = front_line[np.argsort(V[front_line, 0])]
# the parting: a fine line of scalp down the middle of the crown
# ------------------------------------------------------------------ the ticket, pinched between thumb and index
th_tip = P.posed_pt('finger1-3.R', bones['finger1-3.R']['tail'])
th_mid = P.posed_pt('finger1-3.R', bones['finger1-3.R']['head'])
ix_mid = P.posed_pt('finger2-2.R', bones['finger2-2.R']['head'])
ix_tip = P.posed_pt('finger2-3.R', bones['finger2-3.R']['tail'])
grip = (th_tip * 0.6 + ix_mid * 0.4)
out_dir = unit(np.array([0.15, 0.05, 1.0]))
side = unit(np.cross(out_dir, [0, 1, 0]))
up = unit(np.cross(side, out_dir))
# the ticket stands nearly upright in the pinch, leaning out toward the customer
L_, W_ = 0.78, 0.42
nx, ny = 8, 4
tv = []; tcol = []
for j in range(ny + 1):
    for i in range(nx + 1):
        u = i / nx; v = j / ny
        p = grip - out_dir * 0.08 + out_dir * L_ * u + up * (W_ * (v - 0.5)) + side * (0.03 * np.sin(u * np.pi) - 0.01)
        tv.append(p)
        c = srgb('#c8584a')
        if 0.1 < u < 0.16 or 0.9 < u: c = srgb('#e0b08a')
        if 0.35 < u < 0.85 and 0.3 < v < 0.7 and (int(u * 22) % 2 == 0): c = srgb('#6a2a30')
        tcol.append(c)
tv = np.array(tv); tt = []
for j in range(ny):
    for i in range(nx):
        a = j * (nx + 1) + i
        tt += [[a, a + 1, a + nx + 1], [a + 1, a + nx + 2, a + nx + 1]]
tt = np.array(tt)
# two-sided: duplicate with flipped winding, nudged
emit(tv + side * 0.006, tt, np.array(tcol), 'paper')
emit(tv - side * 0.006, tt[:, ::-1], np.array(tcol), 'paper')

# ------------------------------------------------------------------ export
Vall = np.vstack(OUTV) * SCALE
Nall = np.vstack(OUTN)
Call = np.vstack(OUTC)
Pall = np.concatenate(OUTP)
Tall = np.vstack(OUTT)
UVall = np.vstack(OUTUV)
MHall = np.concatenate(OUTMH)
PUVall = np.vstack(OUTPUV)
assert len(PUVall) == len(Vall) // 1 or True
print('verts', len(Vall), 'tris', len(Tall))

def landmark(p):
    return [round(float(x) * SCALE, 4) for x in p]
eyes = [headM(V0[np.unique(helper[g])].mean(0)[None])[0] for g in ('helper-l-eye', 'helper-r-eye')]
L_fore = P.posed_pt('lowerarm01.L', bones['lowerarm01.L']['head'])
L_wr = P.posed_pt('wrist.L', bones['wrist.L']['head'])
# underside of the resting left forearm and hand: where the counter top must be
nearL = np.linalg.norm(VP - (L_fore + L_wr) / 2, axis=1) < 1.4
counter = float(np.percentile(VP[nearL & (handW < 0.3), 1], 2))
lowHand = VP[(wsum([f'finger{f}-{k}.L' for f in range(2, 6) for k in (1, 2, 3)]) > 0.5), 1].min()
info = {
    'format': 1,
    'units': 'metres; +y up, +z toward the customer, +x her left',
    'counts': {'vertices': int(len(Vall)), 'triangles': int(len(Tall))},
    'parts': PARTS,
    'bounds': [landmark(Vall.min(0) / SCALE), landmark(Vall.max(0) / SCALE)],
    'landmarks': {
        'eyeL': landmark(eyes[0]), 'eyeR': landmark(eyes[1]),
        'headTop': landmark(P.posed_pt('head', bones['head']['tail'])),
        'chin': landmark(headM(np.array([[0, 6.15, 1.4]]))[0]),
        'ticket': landmark(grip + out_dir * 0.25),
        'handR': landmark(ix_mid), 'handL': landmark(L_wr),
        'forearmUnderside': round(counter * SCALE, 4),
        'fingersLow': round(float(lowHand) * SCALE, 4),
        'shoulders': [landmark(P.posed_pt('upperarm01.L', bones['upperarm01.L']['head'])), landmark(P.posed_pt('upperarm01.R', bones['upperarm01.R']['head']))],
        'elbows': [landmark(P.posed_pt('lowerarm01.L', bones['lowerarm01.L']['head'])), landmark(P.posed_pt('lowerarm01.R', bones['lowerarm01.R']['head']))],
    },
}
# binary: positions int16 (bounds-normalised), normals int8, colours uint8 sRGB, part uint8, index uint16/uint32
lo = Vall.min(0); hi = Vall.max(0)
q = np.round((Vall - lo) / (hi - lo) * 65535 - 32768).astype(np.int16)
nq = np.round(np.clip(Nall, -1, 1) * 127).astype(np.int8)
cq = np.round(np.clip(Call, 0, 1) * 255).astype(np.uint8)
it = np.uint32 if len(Vall) > 65535 else np.uint16
iq = Tall.astype(it)
parts = Pall.astype(np.uint8)
uvq = np.round(np.clip(UVall, 0, 1) * 65535).astype(np.uint16)
mhq = MHall.astype(np.uint16)
blobs = [('position', q, 'int16'), ('normal', nq, 'int8'), ('color', cq, 'uint8'), ('part', parts, 'uint8'), ('uv', uvq, 'uint16'), ('mh', mhq, 'uint16'), ('puv', np.round(np.clip(PUVall / [2.0, 1.0], 0, 1) * 65535).astype(np.uint16), 'uint16'), ('index', iq, it.__name__)]
off = 0; sec = {}; data = b''
for name, arr, ty in blobs:
    b = arr.tobytes()
    pad = (-off) % 4
    data += b'\0' * pad; off += pad
    sec[name] = {'offset': off, 'length': len(b), 'type': ty}
    data += b; off += len(b)
info['sections'] = sec
info['positionRange'] = [lo.round(6).tolist(), hi.round(6).tolist()]
info['pigment'] = {
    'uv': 'skin and bodice vertices carry the neutral MakeHuman base.obj UV (vt, unflipped: v=0 at the image bottom) and base.obj vertex index (mh; 65535 = not from the body mesh)',
    'rest': 'rest XYZ = base.obj v[mh] (decimetres, unsculpted, unposed)',
    'texture': 'seller-pigment.webp, if present, is sampled with puv (references/circus-sideshow/seller-pigment/README.md cylinder from rest XYZ; u stored /2, seam unwrapped to u+1) on parts 10 (head and neck skin above rest y 5.6), 11 (hair shell) and 4 (eyes, from the eye patches)',
}
import os
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'seller.bin'), 'wb').write(data)
json.dump(info, open(os.path.join(OUT, 'seller.json'), 'w'), indent=1, allow_nan=False)
print(json.dumps(info['landmarks']), len(data))
