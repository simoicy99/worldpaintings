"""
Crowd figures for Seurat's Circus Sideshow, baked from the CC0 MakeHuman base mesh: a man in a frock
coat and a woman in a bodice and long skirt, standing with hands down (and the man with hands behind
his back), plus their two heads as separate pieces (so a scene can size a head inside a painted
silhouette). Units: figure heights (soles y = 0, crown y = 1); +z toward the face; +x his/her left.

Output: <out>/crowd.bin + crowd.json
Parts: 0 skin, 1 coat/bodice, 2 trousers/skirt, 3 hair, 4 eye, 6 linen, 8 boot, 12 moustache.
Colour attribute: skin, eye, linen and boot carry their paint; the tinted parts carry a grey shading
factor (cavities, fold stripes) that the scene multiplies by each person's colours.
"""
import json, os, sys, warnings
import numpy as np
warnings.filterwarnings('ignore')
from mh import load_obj, load_skel, pose, rot
from posing import Poser, unit
from pose_seller import set_hand, curl, D

if len(sys.argv) != 2:
    sys.exit('usage: python3 bake_crowd.py OUTDIR   (writes OUTDIR/crowd.bin and OUTDIR/crowd.json)')
OUT = sys.argv[1]
V0, VT, FACES = load_obj()
bones, weights = load_skel(V0)
NV = len(V0)
Y0, H = -8.45, 16.95

def wsum(names):
    out = np.zeros(NV)
    for n in names:
        for i, x in weights.get(n, []):
            out[i] += x
    return out
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def gauss(P, c, r):
    d = (P - np.asarray(c)) / np.asarray(r); return np.exp(-np.sum(d * d, axis=1))
def tri(qs):
    t = []
    for vi in qs:
        t.append([vi[0], vi[1], vi[2]])
        if len(vi) == 4: t.append([vi[0], vi[2], vi[3]])
    return np.array(t, dtype=np.int64)
def srgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t; return a * (1 - t) + b * t
def vnormals(Vx, T):
    n = np.zeros_like(Vx); a, b, c = Vx[T[:, 0]], Vx[T[:, 1]], Vx[T[:, 2]]
    fn = np.cross(b - a, c - a)
    for k in range(3): np.add.at(n, T[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
def face_mask(T, m): return m[T].all(axis=1)
def cavity(Vx, T, N):
    acc = np.zeros_like(Vx); cnt = np.zeros(len(Vx))
    for i, j in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
        np.add.at(acc, T[:, i], Vx[T[:, j]]); np.add.at(cnt, T[:, i], 1)
    return np.einsum('ij,ij->i', acc / np.maximum(cnt, 1)[:, None] - Vx, N)
def relax(Vx, T, base, N, it=8, keep=None, floor=0.04):
    nb = [[] for _ in range(len(Vx))]
    for a_, b_, c_ in T:
        nb[a_] += [b_, c_]; nb[b_] += [a_, c_]; nb[c_] += [a_, b_]
    nb = [np.unique(x) for x in nb]
    mov = np.array([len(x) > 0 for x in nb])
    if keep is not None: mov &= ~keep
    idx = np.where(mov)[0]
    for _ in range(it):
        avg = Vx.copy()
        for i in idx: avg[i] = Vx[nb[i]].mean(0)
        Vx = np.where(mov[:, None], Vx * 0.4 + avg * 0.6, Vx)
        d = ((Vx - base) * N).sum(1)
        Vx = Vx + N * np.maximum(0, floor - d)[:, None]
    return Vx
def boundary_verts(T):
    from collections import Counter
    c = Counter()
    for a, b, cc in T:
        for e in ((a, b), (b, cc), (cc, a)): c[(min(e), max(e))] += 1
    m = np.zeros(NV, bool)
    for (a, b), k in c.items():
        if k == 1: m[a] = m[b] = True
    return m

TB = tri([vi for g, vi, _ in FACES if g == 'body'])
EYES = {g: np.unique(tri([vi for gg, vi, _ in FACES if gg == g])) for g in ('helper-l-eye', 'helper-r-eye')}
headW = wsum(['head', 'jaw'] + [n for n in weights if n.startswith(('oris', 'levator', 'risorius', 'orbicularis', 'oculi', 'eye', 'special0', 'temporalis', 'tongue'))])
neckW = wsum(['neck01', 'neck02', 'neck03'])
handW = wsum([f'{p}.{s}' for s in 'LR' for p in ['wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4'] + [f'finger{f}-{k}' for f in range(1, 6) for k in range(1, 4)]])
footW = wsum([f'{p}.{s}' for s in 'LR' for p in ['foot', 'toe1-1', 'toe1-2', 'toe2-1', 'toe3-1', 'toe4-1', 'toe5-1']])
face = headW > 0.3

def sculpt(male):
    V = V0.copy()
    if male:
        for sx in (-1, 1):
            V[:, 2] += 0.03 * gauss(V, [sx * 0.3, 7.56, 1.45], [0.3, 0.1, 0.25]) * face
        low = smooth(6.95, 6.3, V[:, 1]) * face
        V[:, 0] *= 1 + 0.06 * low
        V[:, 2] += 0.03 * gauss(V, [0, 6.0, 0.85], [0.15, 0.15, 0.2])
        sh = smooth(0.9, 1.6, np.abs(V[:, 0])) * smooth(4.4, 5.0, V[:, 1])
        V[:, 0] += np.sign(V[:, 0]) * 0.1 * sh
        for sx in (-1, 1):
            V[:, 2] -= 0.22 * gauss(V, [sx * 0.55, 4.15, 1.3], [0.45, 0.4, 0.4]) * (V[:, 2] > 0.5)  # a man's flat chest
    else:
        for sx in (-1, 1):
            V[:, 2] -= 0.05 * gauss(V, [sx * 0.3, 7.56, 1.45], [0.32, 0.12, 0.25]) * face
        low = smooth(6.95, 6.3, V[:, 1]) * face
        V[:, 0] *= 1 - 0.06 * low
        torso = np.abs(V[:, 0]) < 1.45
        wa = gauss(V[:, [1]], [2.85], [0.75]) * torso * (V[:, 1] < 4.2)
        V[:, 0] *= 1 - 0.1 * wa
    return V

def stand_pose(back=False):
    P = Poser(bones); b = bones
    if back:
        P.aim('upperarm01.R', [-0.22, -0.88, -0.42], to=b['lowerarm01.R']['head'])
        P.aim('lowerarm01.R', [0.75, -0.25, -0.6], to=b['wrist.R']['head'])
        P.aim('upperarm01.L', [0.22, -0.88, -0.42], to=b['lowerarm01.L']['head'])
        P.aim('lowerarm01.L', [-0.75, -0.25, -0.6], to=b['wrist.L']['head'])
        set_hand(P, b, 'R', [0.9, -0.2, -0.2], [0, 0, -1.0])
        set_hand(P, b, 'L', [-0.9, -0.2, -0.2], [0, 0, -1.0])
    else:
        P.aim('upperarm01.R', [-0.16, -0.98, 0.04], to=b['lowerarm01.R']['head'])
        P.aim('lowerarm01.R', [-0.04, -0.96, 0.26], to=b['wrist.R']['head'])
        P.aim('upperarm01.L', [0.16, -0.98, 0.04], to=b['lowerarm01.L']['head'])
        P.aim('lowerarm01.L', [0.04, -0.96, 0.26], to=b['wrist.L']['head'])
        set_hand(P, b, 'R', [-0.02, -1, 0.12], [1.0, 0, 0.1])
        set_hand(P, b, 'L', [0.02, -1, 0.12], [-1.0, 0, 0.1])
    for s, sx in (('L', 1), ('R', -1)):
        kn = b[f'lowerleg01.{s}']['head']; hp = b[f'upperleg01.{s}']['head']
        P.aim(f'upperleg01.{s}', [sx * 0.035, -1.0, 0.01], to=kn)
        P.aim(f'lowerleg01.{s}', [sx * 0.01, -1.0, -0.03], to=b[f'foot.{s}']['head'])
        P.set(f'foot.{s}', P.R.get(f'foot.{s}', np.eye(3)))
    for s in 'LR':
        for f, a in [(2, [12, 18, 10]), (3, [16, 22, 12]), (4, [20, 26, 14]), (5, [24, 28, 16])]:
            curl(P, b, s, f, a)
        curl(P, b, s, 1, [0, 10, 8])
    return P

OUTV, OUTN, OUTC, OUTP, OUTT = [], [], [], [], []
def emit(Vx, T, C, part, N=None):
    used = np.unique(T); remap = -np.ones(len(Vx), np.int64); remap[used] = np.arange(len(used))
    base = sum(len(v) for v in OUTV)
    if N is None: N = vnormals(Vx, T)
    C = np.asarray(C) if np.ndim(C) == 2 else np.tile(C, (len(Vx), 1))
    OUTV.append(Vx[used]); OUTN.append(N[used]); OUTC.append(C[used]); OUTP.append(np.full(len(used), part, np.uint8))
    OUTT.append(remap[T] + base)

def tube_mesh(path, radii, radial=8):
    path = np.asarray(path, float); n = len(path); radii = np.broadcast_to(np.asarray(radii, float), (n,))
    Vt = []; Tt = []; prevN = None
    for i in range(n):
        t = unit(path[min(i + 1, n - 1)] - path[max(i - 1, 0)])
        nrm = unit(np.cross(t, [0, 1, 0] if abs(t[1]) < 0.9 else [1, 0, 0])) if prevN is None else unit(prevN - np.dot(prevN, t) * t)
        prevN = nrm; bn = np.cross(t, nrm)
        for j in range(radial):
            a = 2 * np.pi * j / radial; Vt.append(path[i] + radii[i] * (np.cos(a) * nrm + np.sin(a) * bn))
    for i in range(n - 1):
        for j in range(radial):
            a = i * radial + j; b = i * radial + (j + 1) % radial
            Tt += [[a, b, a + radial], [b, b + radial, a + radial]]
    return np.array(Vt), np.array(Tt)

def lathe(profile, cz=0.0, sz=1.0, seg=28, cx=0.0):
    """rings (y, rx, rz) -> open tube"""
    Vt = []; Tt = []
    for y, rx, rz in profile:
        for j in range(seg):
            a = 2 * np.pi * j / seg; Vt.append([cx + rx * np.sin(a), y, cz + rz * np.cos(a) * sz])
    for i in range(len(profile) - 1):
        for j in range(seg):
            a = i * seg + j; b = i * seg + (j + 1) % seg
            Tt += [[a, a + seg, b], [b, a + seg, b + seg]]
    return np.array(Vt, float), np.array(Tt)

SKIN = srgb('#c08a6e'); LIP_M = srgb('#a8645a'); LIP_W = srgb('#a24a4a'); BROW = srgb('#3a2620'); SHADOW = srgb('#6e4a5e')

def figure(male, back, with_head):
    V = sculpt(male)
    P = stand_pose(back)
    VP, TF = pose(V, bones, weights, P.R)
    NP = vnormals(VP, TB)
    cav = cavity(VP, TB, NP)
    R0 = V
    # coverage
    collar_y = 6.2 + 0.15 * smooth(0.4, -0.4, V0[:, 2]) if not male else 6.05 + 0.15 * smooth(0.4, -0.4, V0[:, 2])
    sleeve_end = np.zeros(NV, bool)
    for s in 'LR':
        e = bones[f'lowerarm01.{s}']['head']; w = bones[f'wrist.{s}']['head']; d = w - e
        t = ((V0 - e) @ d) / (d @ d)
        side = (V0[:, 0] > 0.9) if s == 'L' else (V0[:, 0] < -0.9)
        sleeve_end |= side & (t > 0.88)
    above = V0[:, 1] > collar_y
    upper = (V0[:, 1] > 0.3) & ~above & ~sleeve_end & (handW < 0.35) & ~(headW > 0.4)
    legs = (V0[:, 1] <= 0.3) & (footW < 0.3)
    feet = footW >= 0.3
    skinV = above | sleeve_end | (handW >= 0.35) | (headW > 0.4)
    headpiece = (V0[:, 1] > 5.85) & ((headW + neckW) > 0.2) & (np.abs(V0[:, 0]) < 1.0)

    def ser(Vx):  # to figure units
        out = Vx.copy(); out[:, 1] = (out[:, 1] - Y0) / H; out[:, 0] /= H; out[:, 2] /= H; return out

    # ---- skin (paint)
    C = np.tile(SKIN, (NV, 1))
    for sx in (-1, 1):
        C = mix(C, srgb('#c27060'), (0.2 if male else 0.38) * gauss(R0, [sx * 0.48, 6.92, 1.3], [0.22, 0.17, 0.3]) * face)
        bx = R0[:, 0] * sx
        bw = smooth(0.06, 0.1, bx) * smooth(0.62, 0.52, bx) * np.exp(-((R0[:, 1] - 7.56) / (0.04 if male else 0.03)) ** 2) * (R0[:, 2] > 1.2) * face
        C = mix(C, BROW, np.clip((1.0 if male else 0.75) * bw, 0, 0.85))
        C = mix(C, srgb('#2e1e22'), 0.55 * gauss(R0, [sx * 0.31, 7.335, 1.58], [0.14, 0.02, 0.12]) * face)
        C = mix(C, SHADOW, 0.3 * gauss(R0, [sx * 0.33, 7.38, 1.5], [0.17, 0.05, 0.2]) * face)
    lips = (wsum(['oris01', 'oris05', 'oris03.L', 'oris03.R', 'oris07.L', 'oris07.R']) > 0.35) & (R0[:, 2] > 1.38)
    C = mix(C, LIP_M if male else LIP_W, np.clip(1.2 * lips * gauss(R0, [0, 6.62, 1.55], [0.24, 0.13, 0.3]), 0, 0.8))
    C = mix(C, SHADOW, np.clip(cav * 3.5, 0, 0.55))
    if male:
        C = mix(C, srgb('#8a6458'), 0.25 * smooth(6.9, 6.3, R0[:, 1]) * face * (R0[:, 2] > 0.6))  # shaved jaw
    # helper eyes, simple painted spheres (iris forward)
    headR = TF['head'][:3, :3]; headT = TF['head']
    def headM(p): return (headT @ np.c_[p, np.ones(len(p))].T).T[:, :3]

    pieces = []  # (Vx, T, C, part, isHead)
    clothF = face_mask(TB, ~skinV)
    near = np.zeros(NV, bool); near[TB[~clothF].ravel()] = True
    skinF = ~face_mask(TB, ~skinV & ~near) | ~clothF
    hide_legs = not male
    keepF = np.ones(len(TB), bool)
    if hide_legs:
        keepF &= ~face_mask(TB, V0[:, 1] < 1.2) | face_mask(TB, handW > 0.3)
    sk = TB[skinF & keepF]
    hsk = face_mask(sk, headpiece)
    pieces.append((VP, sk[~hsk], C, 0, False, NP))
    pieces.append((VP, sk[hsk], C, 0, True, NP))
    # eyes
    for g in EYES:
        ev = V0[EYES[g]]; c0 = ev.mean(0); r0 = np.linalg.norm(ev - c0, axis=1).mean()
        c = headM(c0[None])[0]; gaze = unit(headR @ np.array([0, 0, 1.0]))
        tu = unit(np.cross(gaze, [0, 1, 0])); tv = np.cross(tu, gaze)
        pts = []; cols = []
        for t in np.linspace(0, np.pi, 9):
            for p_ in np.linspace(0, 2 * np.pi, 12, endpoint=False):
                d = np.cos(t) * gaze + np.sin(t) * (np.cos(p_) * tu + np.sin(p_) * tv)
                pts.append(c + d * r0 * 0.97)
                cols.append(srgb('#1a1214') if t < 0.25 else srgb('#4a3424') if t < 0.55 else srgb('#a89c90'))
        Te = []
        for i in range(8):
            for j in range(12):
                p0 = i * 12 + j; p1 = i * 12 + (j + 1) % 12
                Te += [[p0, p0 + 12, p1], [p1, p0 + 12, p1 + 12]]
        pieces.append((np.array(pts), np.array(Te), np.array(cols), 4, True, None))

    # ---- coat / bodice on the upper body (relaxed so wool hides the anatomy)
    thick = 0.12 + (0.06 if male else 0.0) + 0.12 * gauss(V0, [1.55, 5.0, 0.2], [0.4, 0.35, 0.5]) * (0 if male else 1) + 0.12 * gauss(V0, [-1.55, 5.0, 0.2], [0.4, 0.35, 0.5]) * (0 if male else 1)
    up = TB[face_mask(TB, upper)]
    BV = relax(VP + NP * thick[:, None], up, VP, NP, it=10, keep=boundary_verts(up), floor=0.06)
    shade = np.clip(1.0 - np.clip(cavity(BV, up, vnormals(BV, up)) * 2.5, 0, 0.5) + 0.08 * np.sin(V0[:, 0] * 9 + V0[:, 1]), 0.4, 1.1)
    pieces.append((BV, up, np.c_[shade, shade, shade], 1, False, None))
    # buttons / shirt front and collar
    if male:
        # waistcoat V and shirt front in linen, a dark cravat
        sf = face_mask(TB, upper & (V0[:, 2] > 0.6) & (np.abs(V0[:, 0]) < 0.42 - 0.26 * smooth(5.8, 4.3, V0[:, 1])) & (V0[:, 1] > 4.3))
        SVv = BV + NP * 0.02
        ct = TB[sf]
        cc = np.tile(srgb('#d8ccb0'), (NV, 1)); cc = mix(cc, srgb('#24202c'), (np.abs(V0[:, 0]) < 0.09) * (V0[:, 1] > 5.4))
        pieces.append((SVv, ct, cc, 6, False, None))
    # standing collar: lathe ring at the neck
    nk = bones['neck01']['head']; cy0 = (6.0 if male else 6.15)
    ring_pts = VP[(np.abs(V0[:, 1] - cy0) < 0.12) & (neckW > 0.3)]
    if len(ring_pts):
        cxz = ring_pts.mean(0)
        rx = np.abs(ring_pts[:, 0] - cxz[0]).max() + 0.06; rz = np.abs(ring_pts[:, 2] - cxz[2]).max() + 0.06
        hgt = 0.32 if male else 0.42
        cv, ct = lathe([(cy0 - 0.15, rx * 1.02, rz * 1.02), (cy0 + hgt, rx * 0.96, rz * 0.96)], cz=cxz[2], cx=cxz[0], seg=20)
        pieces.append((cv, ct, np.tile(srgb('#e0d4b8'), (len(cv), 1)), 6, False, None))
    # cuffs
    for s in 'LR':
        wr = (TF[f'wrist.{s}'] @ np.r_[bones[f'wrist.{s}']['head'], 1])[:3]
        el = (TF[f'lowerarm02.{s}'] @ np.r_[bones[f'lowerarm02.{s}']['head'], 1])[:3]
        ax = unit(wr - el)
        path = [wr - ax * 0.42, wr - ax * 0.12]
        cv, ct = tube_mesh(path, [0.3, 0.3], radial=12)
        pieces.append((cv, ct, np.tile(srgb('#ddd0b4'), (len(cv), 1)), 6, False, None))
    # ---- legs
    if male:
        lg = TB[face_mask(TB, legs | (V0[:, 1] < 0.6) & ~upper & (footW < 0.3) & (handW < 0.3))]
        LV = VP + NP * 0.07
        sh2 = np.clip(1.0 - np.clip(cavity(LV, lg, vnormals(LV, lg)) * 2.5, 0, 0.5), 0.45, 1.05)
        pieces.append((LV, lg, np.c_[sh2, sh2, sh2], 2, False, None))
        ft = TB[face_mask(TB, feet | (footW > 0.15))]
        FV = VP + NP * 0.09
        pieces.append((FV, ft, np.tile(srgb('#2a2026'), (NV, 1)), 8, False, None))
        # frock coat skirts round the hips to the knee
        prof = []
        for y in np.linspace(1.6, -3.4, 9):
            sl = (np.abs(VP[:, 1] - y) < 0.3) & (V0[:, 1] < 2.0) & (handW < 0.2) & (np.abs(V0[:, 0]) < 1.6)
            pts = VP[sl]
            rx = (np.abs(pts[:, 0]).max() if len(pts) else 1.0) + 0.18 + 0.12 * smooth(0.5, -3.4, y)
            zc = pts[:, 2].mean() if len(pts) else 0.1
            rz = (np.abs(pts[:, 2] - zc).max() if len(pts) else 0.8) + 0.16 + 0.1 * smooth(0.5, -3.4, y)
            prof.append((y, rx, rz, zc))
        Vt = []; Tt = []; seg = 28
        for i, (y, rx, rz, zc) in enumerate(prof):
            for j in range(seg):
                a = 2 * np.pi * j / seg
                Vt.append([rx * np.sin(a), y, zc + rz * np.cos(a)])
        for i in range(len(prof) - 1):
            for j in range(seg):
                a = i * seg + j; b = i * seg + (j + 1) % seg
                # the coat is open at the front below the waist
                ang = 2 * np.pi * (j + 0.5) / seg
                if np.cos(ang) > 0.93 and i >= 2: continue
                Tt += [[a, a + seg, b], [b, a + seg, b + seg]]
        Vt = np.array(Vt); shv = 0.85 + 0.15 * np.sin(np.arctan2(Vt[:, 0], Vt[:, 2]) * 7)
        pieces.append((Vt, np.array(Tt), np.c_[shv, shv, shv], 1, False, None))
    else:
        # long bell skirt from the waist to the ground
        prof = []
        for y, k in [(2.4, 0.0), (1.6, 0.12), (0.4, 0.35), (-2.0, 0.65), (-5.0, 0.9), (-8.3, 1.0)]:
            rx = 1.05 + 1.1 * k; rz = 0.82 + 1.25 * k
            prof.append((y, rx, rz))
        cv, ct = lathe([(y, rx, rz) for y, rx, rz in prof], cz=0.05 - 0.0, seg=36)
        shv = 0.85 + 0.15 * np.sin(np.arctan2(cv[:, 0], cv[:, 2]) * 9) * smooth(1.6, -2.0, cv[:, 1])
        pieces.append((cv, ct, np.c_[shv, shv, shv], 2, False, None))
        # hem closed
        n = 36; base_i = len(cv) - n
        cap = np.vstack([cv, [[0, -8.3, 0.05]]]); capT = np.array([[len(cv), base_i + j, base_i + (j + 1) % n] for j in range(n)])
        pieces.append((cap, capT, np.tile([0.5, 0.5, 0.5], (len(cap), 1)), 2, False, None))
    # ---- hair
    HC = np.array([0.0, 7.55, 0.3]); d = V - HC
    az = np.abs(np.arctan2(d[:, 0], V[:, 2] - 0.3))
    if male:
        hl = np.interp(az, [0, 0.45, 0.95, 1.25, 1.4, 1.85, 2.15, np.pi], [8.05, 7.9, 7.6, 7.15, 7.5, 7.5, 6.95, 6.85])
    else:
        hl = np.interp(az, [0, 0.45, 0.95, 1.25, 1.4, 1.85, 2.15, np.pi], [8.05, 7.8, 7.48, 7.28, 7.55, 7.55, 6.95, 6.88])
    ear = np.zeros(NV, bool)
    for sx in (-1, 1): ear |= gauss(V, [sx * 0.98, 7.2, 0.3], [0.25, 0.4, 0.4]) > 0.35
    scalp = (headW > 0.55) & (V[:, 1] > hl) & ~(ear & (V[:, 1] < 7.6))
    TH = TB[face_mask(TB, scalp)]
    NR = vnormals(VP, TB)
    th = (0.05 + 0.05 * smooth(7.7, 8.5, V[:, 1])) if male else (0.07 + 0.1 * smooth(7.7, 8.5, V[:, 1]) + 0.14 * smooth(0.45, 0.85, np.abs(d[:, 0])) * smooth(7.3, 7.9, V[:, 1]))
    HV = VP + NR * th[:, None]
    stri = 0.78 + 0.22 * np.sin(np.arctan2(np.abs(d[:, 0]) + 0.05, d[:, 1] + 0.3) * 40)
    pieces.append((HV, TH, np.c_[stri, stri, stri], 3, True, None))
    if not male:
        knot = []
        for t in np.linspace(0, 2.4 * 2 * np.pi, 80):
            rr = 0.48 - 0.12 * t / (2 * np.pi); knot.append([rr * np.cos(t), 0.08 * t / (2 * np.pi), rr * np.sin(t)])
        knot = np.array(knot) @ rot([1, 0, 0], np.radians(-100)).T + np.array([0.0, 7.72, -0.78])
        kv, kt = tube_mesh(knot, np.linspace(0.2, 0.12, len(knot)), radial=8)
        shv = 0.8 + 0.2 * np.sin(np.arange(len(kv)) * 1.3)
        pieces.append((headM(kv), kt, np.c_[shv, shv, shv], 3, True, None))
    else:
        # a full moustache (shown or hidden per person)
        mp = []
        for x in np.linspace(-0.36, 0.36, 15):
            mp.append([x, 6.79 - 0.09 * (abs(x) / 0.36) ** 1.5, 1.62 - 0.32 * (abs(x) / 0.36) ** 2])
        mv, mt = tube_mesh(np.array(mp), 0.055 + 0.04 * np.cos(np.linspace(-1.4, 1.4, 15)), radial=8)
        pieces.append((headM(mv), mt, np.tile([0.85, 0.85, 0.85], (len(mv), 1)), 12, True, None))
    out = []
    for Vx, T, Cx, part, isHead, N in pieces:
        out.append((ser(Vx), T, Cx, part, isHead, N))
    neck_y = (5.85 - Y0) / H
    return out, neck_y

variants = {'man': (True, False), 'man-back': (True, True), 'woman': (False, False)}
ranges = {}
for name, (male, back) in variants.items():
    pieces, neck_y = figure(male, back, True)
    for which in ('body', 'head'):
        if which == 'head' and name == 'man-back':
            continue
        s0 = sum(len(t) for t in OUTT)
        for Vx, T, Cx, part, isHead, N in pieces:
            if isHead != (which == 'head') or len(T) == 0: continue
            emit(Vx, T, Cx, part, N)
        s1 = sum(len(t) for t in OUTT)
        key = f'{name}:{which}' if not (which == 'head' and name == 'man') else 'man:head'
        ranges[key] = [int(s0) * 3, int(s1 - s0) * 3]
ranges['man-back:head'] = ranges['man:head']
Vall = np.vstack(OUTV); Nall = np.vstack(OUTN); Call = np.vstack(OUTC); Pall = np.concatenate(OUTP); Tall = np.vstack(OUTT)
print('verts', len(Vall), 'tris', len(Tall), ranges)
lo = Vall.min(0); hi = Vall.max(0)
q = np.round((Vall - lo) / (hi - lo) * 65535 - 32768).astype(np.int16)
nq = np.round(np.clip(Nall, -1, 1) * 127).astype(np.int8)
cq = np.round(np.clip(Call, 0, 1) * 255).astype(np.uint8)
iq = Tall.astype(np.uint32)
blobs = [('position', q, 'int16'), ('normal', nq, 'int8'), ('color', cq, 'uint8'), ('part', Pall.astype(np.uint8), 'uint8'), ('index', iq, 'uint32')]
off = 0; sec = {}; data = b''
for nm, arr, ty in blobs:
    b_ = arr.tobytes(); pad = (-off) % 4; data += b'\0' * pad; off += pad
    sec[nm] = {'offset': off, 'length': len(b_), 'type': ty}; data += b_; off += len(b_)
info = {'format': 1, 'units': 'figure heights: soles y=0, crown y=1; +z toward the face',
        'parts': {'skin': 0, 'coat': 1, 'legs': 2, 'hair': 3, 'eye': 4, 'linen': 6, 'boot': 8, 'moustache': 12},
        'neck': round(float(neck_y_glob), 4) if (neck_y_glob := (5.85 - Y0) / H) else 0.86,
        'pieces': ranges, 'sections': sec, 'positionRange': [lo.round(6).tolist(), hi.round(6).tolist()],
        'skinBase': '#c08a6e', 'source': 'CC0 MakeHuman base mesh, see references/circus-sideshow/seller-source.md'}
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'crowd.bin'), 'wb').write(data)
json.dump(info, open(os.path.join(OUT, 'crowd.json'), 'w'), indent=1, allow_nan=False)
print(len(data))
