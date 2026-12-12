#!/usr/bin/env python3
"""Bake the survivor of Winslow Homer's The Gulf Stream as one posed, continuous body.

Inputs (all CC0, tracked in the repository):
  references/figure-reconstruction/makehuman/{base.obj, default.mhskel, default_weights.mhw}
      MakeHuman 1.x base mesh, skeleton and weights (body group and its tights helper)
  public/art/portrait/heads.{bin,json}
      the shared CC0 MakeHuman-derived head topology; only the `youth` variant's POSITIONS and the
      shared index are used (never its paint or vertex colour); the face is re-shaped here

Output (public/art/gulf-stream/):
  survivor.bin   int16 positions (quantised, see json), uint16 triangle indices,
                 uint8 RGB pigment per vertex, uint8 kind per vertex (0 skin, 1 trousers, 2 hair,
                 3 eye, 4 lip/inner, 5 palm/sole, 6 rag)
  survivor.json  layout, counts, joints reached, provenance

The body is shaped male from the neutral base (breasts taken back, shoulders and arms broadened,
hips narrowed, neck thickened), then posed in world metres by frame-aligned bones and two-bone IK
onto the scene's painted joints (src/scenes/gulf-stream/man.ts J table): reclining on his right arm,
left hand on his belly, right leg out toward the hold, left knee drawn up, head turned to the stern.

    python3 references/gulf-stream/survivor/bake_survivor.py [OUT_DIR]
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

np.seterr(all='ignore')

ROOT = Path(__file__).resolve().parents[3] if len(sys.argv) < 3 else Path(sys.argv[2])
MH = ROOT / 'references' / 'figure-reconstruction' / 'makehuman'
PORTRAIT = ROOT / 'public' / 'art' / 'portrait'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'public' / 'art' / 'gulf-stream'

# painted joints (world metres), the same table man.ts used for the sculpted figure
J = {
    'head': [0.998, 1.837, -8.134],
    'neck': [1.018, 1.665, -8.301],
    'shR': [0.756, 1.619, -8.319],
    'shL': [1.248, 1.606, -8.253],
    'elR': [0.518, 1.461, -8.272],
    'haR': [0.383, 1.27, -8.477],
    'elL': [1.207, 1.297, -8.292],
    'haL': [0.964, 1.271, -8.16],
    'pel': [0.788, 1.138, -8.278],
    'hipR': [0.612, 1.11, -8.25],
    'hipL': [0.932, 1.099, -8.169],
    'knR': [0.091, 1.01, -8.17],
    'anR': [-0.076, 0.794, -8.506],
    'ftR': [-0.246, 0.828, -8.508],
    'knL': [0.703, 0.938, -7.696],
    'anL': [0.543, 0.764, -7.972],
    'ftL': [0.416, 0.737, -7.907],
}
J = {k: np.array(v, float) for k, v in J.items()}

SCALE = 1.15
# the sloop's deck normal (15 deg heel toward the painter, bow away-left): soles and the propping palm
YAW = 0.96401
FWD = np.array([-np.cos(YAW), 0, -np.sin(YAW)])
PORT = np.array([FWD[2], 0, -FWD[0]])
DECK_N = np.cos(np.radians(15)) * np.array([0, 1.0, 0]) + np.sin(np.radians(15)) * PORT
DECK_N /= np.linalg.norm(DECK_N)


def nrm(v):
    return v / (np.linalg.norm(v) + 1e-12)


def frame(a, b):
    a = nrm(a)
    b = nrm(b - a * (a @ b))
    return np.stack([a, b, np.cross(a, b)], 1)


def align(a0, b0, a1, b1):
    """rotation taking the frame (a0, b0) onto (a1, b1)"""
    return frame(a1, b1) @ frame(a0, b0).T


def axis_angle(ax, ang):
    ax = nrm(ax)
    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


def min_arc(a, b):
    a, b = nrm(a), nrm(b)
    c = np.cross(a, b)
    s = np.linalg.norm(c)
    if s < 1e-9:
        return np.eye(3)
    return axis_angle(c, np.arctan2(s, a @ b))


def slerp_rot(R0, R1, t):
    """rotation t of the way from R0 to R1"""
    D = R1 @ R0.T
    ang = np.arccos(np.clip((np.trace(D) - 1) / 2, -1, 1))
    if ang < 1e-8:
        return R0.copy()
    ax = np.array([D[2, 1] - D[1, 2], D[0, 2] - D[2, 0], D[1, 0] - D[0, 1]]) / (2 * np.sin(ang))
    return axis_angle(ax, ang * t) @ R0


# ------------------------------------------------------------------ load MakeHuman

def load_mh():
    V, groups, g = [], {}, None
    for line in open(MH / 'base.obj'):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '):
            g = line.split()[1]
            groups.setdefault(g, [])
        elif line.startswith('f '):
            groups[g].append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    V = np.array(V) * 0.1
    skel = json.load(open(MH / 'default.mhskel'))
    JM = {k: V[idx].mean(0) for k, idx in skel['joints'].items()}
    W = json.load(open(MH / 'default_weights.mhw'))['weights']
    return V, groups, skel, JM, W


V, GROUPS, SKEL, JM, WRAW = load_mh()
BONES = SKEL['bones']
KEEP_SIDED = ['clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist',
              'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4',
              'finger1-1', 'finger1-2', 'finger1-3', 'finger2-1', 'finger2-2', 'finger2-3', 'finger3-1', 'finger3-2',
              'finger3-3', 'finger4-1', 'finger4-2', 'finger4-3', 'finger5-1', 'finger5-2', 'finger5-3',
              'pelvis', 'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot']
AXIAL = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head']
KEEP = AXIAL + [f'{b}.{s}' for s in 'LR' for b in KEEP_SIDED]


def merged(name):
    if name in KEEP:
        return name
    if name.startswith('breast'):
        return 'spine02'
    if name.startswith('toe'):
        return 'foot.' + name[-1]
    return 'head'


NV = len(V)
BI = {b: i for i, b in enumerate(KEEP)}
WM = np.zeros((NV, len(KEEP)))
BREAST = np.zeros(NV)
for b, lst in WRAW.items():
    k = BI[merged(b)]
    for i, w in lst:
        WM[i, k] += w
        if b.startswith('breast'):
            BREAST[i] += w
WM /= np.maximum(WM.sum(1, keepdims=True), 1e-9)
H0 = {b: JM[b + '____head'].copy() for b in KEEP}
T0 = {b: JM[b + '____tail'].copy() for b in KEEP}


def parent(b):
    p = BONES[b]['parent']
    while p is not None and p not in KEEP:
        p = BONES[p]['parent']
    return p


def wsum(names):
    return WM[:, [BI[n] for n in names]].sum(1)


# ------------------------------------------------------------------ rest-pose shaping: a strong working man

def shape_male(V):
    V = V.copy()
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    sx = np.sign(x)
    # breasts taken back into a flat, broad pectoral plane
    V[:, 2] -= BREAST * 0.05
    V[:, 1] += BREAST * 0.008
    # pectoral mass across the upper chest, square at the sternum
    pec = np.exp(-(((y - 0.45) / 0.05) ** 2)) * np.exp(-(((np.abs(x) - 0.07) / 0.07) ** 2)) * (z > 0.02)
    V[:, 2] += 0.012 * pec
    # broad shoulders: the arm chain and the outer clavicle carried outward and a little up
    arm = sum(wsum([f'{b}.{s}' for b in KEEP_SIDED[1:26]]) * (sx == (1 if s == 'L' else -1)) for s in 'LR')
    clav = wsum(['clavicle.L']) * (sx > 0) + wsum(['clavicle.R']) * (sx < 0)
    V[:, 0] += sx * (0.032 * arm + 0.018 * clav)
    V[:, 1] += 0.006 * arm
    # thicker deltoids, arms and forearms, a thicker neck; slimmer hips and waist
    def thicken(names, k, axis_from, axis_to):
        w = wsum(names)
        a = axis_from
        d = nrm(axis_to - axis_from)
        p = V - a
        along = p @ d
        foot = a + along[:, None] * d
        V[:] = V + (V - foot) * (k * w)[:, None]
    for s in 'LR':
        thicken([f'upperarm01.{s}', f'upperarm02.{s}', f'shoulder01.{s}'], 0.2,
                H0[f'upperarm01.{s}'] + np.array([0.032 * (1 if s == 'L' else -1), 0.006, 0]),
                H0[f'lowerarm01.{s}'] + np.array([0.032 * (1 if s == 'L' else -1), 0.006, 0]))
        thicken([f'lowerarm01.{s}'], 0.14,
                H0[f'lowerarm01.{s}'] + np.array([0.032 * (1 if s == 'L' else -1), 0.006, 0]),
                H0[f'wrist.{s}'] + np.array([0.032 * (1 if s == 'L' else -1), 0.006, 0]))
        thicken([f'upperleg02.{s}'], 0.06, H0[f'upperleg02.{s}'], H0[f'lowerleg01.{s}'])
        thicken([f'lowerleg01.{s}'], 0.06, H0[f'lowerleg01.{s}'], H0[f'foot.{s}'])
    thicken(['neck01', 'neck02', 'neck03'], 0.16, H0['neck01'], H0['head'])
    # trapezius: the slope from the neck to the shoulder filled and raised
    trap = np.exp(-(((y - 0.56) / 0.04) ** 2)) * np.exp(-(((np.abs(x) - 0.09) / 0.06) ** 2))
    V[:, 1] += 0.012 * trap
    V[:, 0] += sx * 0.01 * trap
    # lats: a wider back under the arms tapering to the waist
    lat = np.exp(-(((y - 0.38) / 0.08) ** 2)) * (np.abs(x) > 0.06) * (np.abs(x) < 0.2)
    V[:, 0] += sx * 0.014 * lat
    # narrow hips and waist, smaller seat
    hip = np.exp(-(((y - 0.07) / 0.12) ** 2))
    V[:, 0] -= sx * np.clip(np.abs(x) - 0.04, 0, None) * 0.16 * hip
    seat = np.exp(-(((y - 0.02) / 0.09) ** 2)) * (z < -0.05)
    V[:, 2] += 0.02 * seat
    return V


VS = shape_male(V)
# a longer, columnar neck (the painted head is carried high above the shoulders)
NECK_LIFT = 0.028
lift = WM[:, BI['neck02']] * 0.33 + WM[:, BI['neck03']] * 0.66 + WM[:, BI['head']]
VS[:, 1] += NECK_LIFT * lift
for b, k in (('neck02', 0.33), ('neck03', 0.66), ('head', 1.0)):
    H0[b] = H0[b] + np.array([0, NECK_LIFT * k, 0])
    T0[b] = T0[b] + np.array([0, NECK_LIFT * k, 0])
T0['neck01'] = H0['neck02'].copy()
T0['neck02'] = H0['neck03'].copy()
T0['neck03'] = H0['head'].copy()
# the joints move with the arms' outward shift and the shoulders' rise
for s, sg in (('L', 1), ('R', -1)):
    for b in KEEP_SIDED[1:26]:
        n = f'{b}.{s}'
        H0[n] = H0[n] + np.array([0.032 * sg, 0.006, 0])
        T0[n] = T0[n] + np.array([0.032 * sg, 0.006, 0])
    H0[f'clavicle.{s}'] = H0[f'clavicle.{s}'] + np.array([0.004 * sg, 0, 0])
    T0[f'clavicle.{s}'] = H0[f'shoulder01.{s}'].copy()
VS *= SCALE
for b in KEEP:
    H0[b] = H0[b] * SCALE
    T0[b] = T0[b] * SCALE

# ------------------------------------------------------------------ the pose

G = {}  # global rotation per bone
P = {}  # posed head per bone


def fk(b):
    if b in P:
        return P[b]
    p = parent(b)
    if p is None:
        raise RuntimeError('root must be placed')
    P[b] = fk(p) + G[p] @ (H0[b] - H0[p])
    return P[b]


def rot(b):
    if b not in G:
        G[b] = rot(parent(b))
    return G[b]


mid_hip0 = (H0['upperleg01.L'] + H0['upperleg01.R']) / 2
neck0 = H0['neck01']
sh0 = {s: H0[f'upperarm01.{s}'] for s in 'LR'}
up0 = neck0 - mid_hip0
mid_hipT = (J['hipL'] + J['hipR']) / 2
# the seat sits a little lower and further back than the thigh tubes' centres
mid_hipT = mid_hipT + np.array([0.0, -0.035, -0.02])
upT = J['neck'] - mid_hipT
R_chest = align(up0, sh0['L'] - sh0['R'], upT, J['shL'] - J['shR'])
R_pel = align(up0, H0['upperleg01.L'] - H0['upperleg01.R'], upT, J['hipL'] - J['hipR'])
for b, t in [('root', 0), ('spine05', 0), ('pelvis.L', 0), ('pelvis.R', 0), ('spine04', 0.3), ('spine03', 0.55),
             ('spine02', 0.8), ('spine01', 1.0)]:
    G[b] = slerp_rot(R_pel, R_chest, t)
P['root'] = mid_hipT - G['root'] @ (mid_hip0 - H0['root'])

# neck toward the head, the head turned to the stern (toward the waterspout), chin a little down
face = nrm(np.array([0.78, -0.08, 0.62]))
headUp = nrm(np.array([0, 1.0, 0]) - face * face[1])
headUp = nrm(headUp + 0.12 * nrm(upT))
neckDir = nrm(J['head'] - fk('neck01'))
chest_front = G['spine01'] @ np.array([0, 0, 1.0])
Rn = align(H0['head'] - H0['neck01'], np.array([0, 0, 1.0]), neckDir, nrm(chest_front + face))
G['neck01'] = slerp_rot(G['spine01'], Rn, 0.7)
G['neck02'] = slerp_rot(G['spine01'], Rn, 1.0)
G['neck03'] = Rn
G['head'] = align(np.array([0, 1.0, 0]), np.array([0, 0, 1.0]), headUp, face)

# clavicles: the propping right shoulder shrugged up and forward, the left one relaxed
for s in 'LR':
    G[f'clavicle.{s}'] = G['spine01']
    S = fk(f'clavicle.{s}') + G['spine01'] @ (H0[f'upperarm01.{s}'] - H0[f'clavicle.{s}'])
    C = fk(f'clavicle.{s}')
    want = J['shR' if s == 'R' else 'shL']
    R = min_arc(S - C, want - C)
    # limit the clavicle's swing
    ang = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    lim = np.radians(22)
    if ang > lim:
        R = slerp_rot(np.eye(3), R, lim / ang)
    G[f'clavicle.{s}'] = R @ G['spine01']
    G[f'shoulder01.{s}'] = G[f'clavicle.{s}']


def two_bone(S, L1, L2, Wt, pole):
    d = Wt - S
    dist = np.linalg.norm(d)
    dn = d / dist
    dist = np.clip(dist, abs(L1 - L2) + 1e-3, (L1 + L2) * 0.999)
    Wt = S + dn * dist
    a = (L1 ** 2 - L2 ** 2 + dist ** 2) / (2 * dist)
    h = np.sqrt(max(0.0, L1 ** 2 - a ** 2))
    pd = pole - S
    pd = nrm(pd - dn * (pd @ dn))
    return S + dn * a + pd * h, Wt


reach = {}


def limb(s, up01, up02, lo01, lo02, end, tgt_end, pole, n0, end_back=0.0):
    S = fk(up01)
    L1 = np.linalg.norm(H0[lo01] - H0[up01])
    L2 = np.linalg.norm(H0[end] - H0[lo01])
    E, Wt = two_bone(S, L1, L2, tgt_end, pole)
    n1 = nrm(np.cross(E - S, Wt - E))
    Ru = align(H0[lo01] - H0[up01], n0, E - S, n1)
    Rl = align(H0[end] - H0[lo01], n0, Wt - E, n1)
    G[up01] = Ru
    G[up02] = Ru
    G[lo01] = Rl
    G[lo02] = Rl
    reach[s] = (Wt, tgt_end)
    return Rl


def hand(s, Rl, hand_dir, palm_out):
    """the hand (wrist and every finger bone) aimed along hand_dir with the palm facing palm_out;
    the forearm's lower half takes half the twist so the wrist does not wring"""
    hd0 = H0[f'metacarpal3.{s}'] - H0[f'wrist.{s}']
    hd0 = T0[f'metacarpal3.{s}'] - H0[f'wrist.{s}']
    across0 = H0[f'metacarpal1.{s}'] - H0[f'metacarpal4.{s}']  # thumb side minus little-finger side
    # palm normal at rest: across x along (left hand) points to the palm side; mirrored on the right
    pn0 = nrm(np.cross(hd0, across0)) * (1 if s == 'L' else -1)
    Rh = align(hd0, pn0, hand_dir, palm_out)
    # twist of the hand about the forearm relative to the forearm's own carried frame
    fa = nrm(Rl @ (H0[f'wrist.{s}'] - H0[f'lowerarm01.{s}']))
    carried = Rl @ pn0
    want = Rh @ pn0
    c1 = nrm(carried - fa * (carried @ fa))
    w1 = nrm(want - fa * (want @ fa))
    tw = np.arctan2(np.cross(c1, w1) @ fa, c1 @ w1)
    G[f'lowerarm02.{s}'] = axis_angle(fa, tw * 0.55) @ Rl
    G[f'lowerarm01.{s}'] = axis_angle(fa, tw * 0.2) @ Rl
    for b in KEEP_SIDED[6:26]:
        G[f'{b}.{s}'] = Rh


def bend_fingers(s, amount):
    """relaxed curl: each finger joint flexed about the hand's knuckle axis"""
    Rh = G[f'wrist.{s}']
    across = nrm(Rh @ (H0[f'metacarpal1.{s}'] - H0[f'metacarpal4.{s}']))
    sg = 1 if s == 'L' else -1
    for f in range(2, 6):
        R = Rh
        for k, a in zip((1, 2, 3), amount):
            R = axis_angle(across * sg, np.radians(a)) @ R
            G[f'finger{f}-{k}.{s}'] = R
    # thumb a little toward the palm
    G[f'finger1-2.{s}'] = axis_angle(across * sg, np.radians(amount[1] * 0.4)) @ Rh
    G[f'finger1-3.{s}'] = axis_angle(across * sg, np.radians(amount[2] * 0.4)) @ Rh


def n_rest_arm(s):
    return nrm(np.cross(H0[f'lowerarm01.{s}'] - H0[f'upperarm01.{s}'], H0[f'wrist.{s}'] - H0[f'lowerarm01.{s}']))


# arms: wrist targets a little short of the painted hand centres
for s in 'LR':
    ha, el = J[f'ha{s}'], J[f'el{s}']
    wrist_t = ha - nrm(ha - el) * 0.05 * SCALE
    Rl = limb(s + 'arm', f'upperarm01.{s}', f'upperarm02.{s}', f'lowerarm01.{s}', f'lowerarm02.{s}', f'wrist.{s}',
              wrist_t, el, n_rest_arm(s))
    if s == 'R':
        # propping: the palm flat on the deck, fingers spread back and out along it
        d = nrm(ha - el)
        d = nrm(d - DECK_N * (d @ DECK_N))
        hand(s, Rl, d, -DECK_N)
        bend_fingers(s, (8, 10, 6))
    else:
        # resting on the belly: palm toward the body, fingers loosely curled over the waistband
        d = nrm(ha - el + np.array([0, -0.05, 0]))
        palm = nrm(J['pel'] + np.array([0, 0.12, 0]) - ha)
        hand(s, Rl, d, palm)
        bend_fingers(s, (22, 30, 18))

# legs: knees bend forward (the rest knee axis is the body's +x for both legs)
for s in 'LR':
    sg = 1.0
    n0 = G['root'] @ np.array([1.0, 0, 0])
    n0 = np.array([1.0, 0, 0])
    limb(s + 'leg', f'upperleg01.{s}', f'upperleg02.{s}', f'lowerleg01.{s}', f'lowerleg02.{s}', f'foot.{s}',
         J[f'an{s}'], J[f'kn{s}'], n0)
    an, ft = J[f'an{s}'], J[f'ft{s}']
    fd0 = (H0[f'foot.{s}'] + T0[f'foot.{s}']) / 2
    fd0 = np.array([0, -0.32, 1.0])  # rest foot: toes forward and a little down
    sole0 = np.array([0, -1.0, 0.3])
    if s == 'R':
        # the extended right foot stands on its heel, toes up, sole half to the painter
        d = nrm(ft - an + np.array([0, 0.11, 0.02]))
        sole = nrm(np.array([-0.2, -0.25, 1.0]) * -1)
        sole = nrm(np.array([0.1, 0.25, -1.0]))
    else:
        d = nrm(ft - an)
        d = nrm(d - DECK_N * (d @ DECK_N))
        sole = -DECK_N
    G[f'foot.{s}'] = align(fd0, sole0, d, sole)

for b in KEEP:
    rot(b)
for b in KEEP:
    fk(b)

# ------------------------------------------------------------------ skinning


def skin(Vr, Wv):
    out = np.zeros_like(Vr)
    for b in KEEP:
        k = BI[b]
        w = Wv[:, k]
        m = w > 0
        if not m.any():
            continue
        out[m] += w[m, None] * ((Vr[m] - H0[b]) @ G[b].T + P[b])
    return out


def tris(faces):
    out = []
    for f in faces:
        for i in range(1, len(f) - 1):
            out.append([f[0], f[i], f[i + 1]])
    return np.array(out, dtype=np.int64)


body_f = GROUPS['body']
headk = BI['head']
head_dom = WM.argmax(1) == headk
body_keep = [f for f in body_f if not all(head_dom[i] for i in f)]
body_head = [f for f in body_f if all(head_dom[i] for i in f)]
# rest head extent (as the portrait module expects): crown = top, chin = lowest head face vertex in front
hv = sorted({i for f in body_head for i in f})
crown = VS[hv, 1].max()
front = [i for i in hv if VS[i, 2] > 0.05 * SCALE]
chin = VS[front, 1].min()
head_h = crown - chin
head_c = np.array([0, (crown + chin) / 2, H0['head'][2] + 0.012 * SCALE])

# trousers from the tights helper: loosened off the body, torn off below the knee
tights_f = GROUPS['helper-tights']
tv = sorted({i for f in tights_f for i in f})
VT = VS.copy()
# rest normals of the tights
tri_t = tris(tights_f)
Nt = np.zeros_like(VS)
fn = np.cross(VS[tri_t[:, 1]] - VS[tri_t[:, 0]], VS[tri_t[:, 2]] - VS[tri_t[:, 0]])
for k in range(3):
    np.add.at(Nt, tri_t[:, k], fn)
Nt = Nt / (np.linalg.norm(Nt, axis=1, keepdims=True) + 1e-12)
rng = np.random.default_rng(1899)
yr = VS[:, 1] / SCALE
# loose: more on the thighs and seat, folds along the legs
loose = 0.016 + 0.012 * np.clip((0.05 - yr) / 0.3, 0, 1) * np.clip((yr + 0.5) / 0.3, 0, 1)
fold = 0.007 * np.sin(yr * 70 + VS[:, 0] * 40) * np.sin(yr * 23 - VS[:, 2] * 31)
VT = VS + Nt * (loose + fold)[:, None]
# ragged hem at mid-shin (each leg differently), clipping the tights faces below it
knee_y = H0['lowerleg01.L'][1] / SCALE
ank_y = H0['foot.L'][1] / SCALE


def hem_y(xr, zr, side):
    base = knee_y + (ank_y - knee_y) * (0.42 if side > 0 else 0.5)
    ang = np.arctan2(zr, xr - 0.12 * side)
    return base + 0.03 * np.sin(ang * 3 + side) + 0.018 * np.sin(ang * 7 + 2 * side)


WAIST_Y = 0.115
keep_t = []
for f in tights_f:
    c = VS[f].mean(0) / SCALE
    side = 1 if c[0] > 0 else -1
    # trousers: from the waistband (a little lower in front) down to the hem, never the arms
    waist = WAIST_Y - 0.025 * np.clip(c[2] / 0.1, 0, 1)
    if hem_y(c[0], c[2], side) < c[1] < waist and abs(c[0]) < 0.24:
        keep_t.append(f)
tights_keep = keep_t
# body faces fully hidden inside the trousers are dropped (no skin poking through the cloth)
tv_keep = {i for f in tights_keep for i in f}
waist_y = WAIST_Y


def covered(i):
    xr, yr_, zr = VS[i] / SCALE
    side = 1 if xr > 0 else -1
    return yr_ < waist_y - 0.03 and yr_ > hem_y(xr, zr, side) + 0.04 and not (WM[i, BI['wrist.L']] + WM[i, BI['wrist.R']] > 0)


cov = np.array([covered(i) if i < len(VS) else False for i in range(len(VS))])
# hands resting on the belly or thigh are never hidden
arms = sum(wsum([f'{b}.{s}' for b in KEEP_SIDED[0:26]]) for s in 'LR')
cov &= arms < 0.05
body_keep = [f for f in body_keep if not all(cov[i] for i in f)]

PB = skin(VS, WM)
PT = skin(VT, WM)

# ------------------------------------------------------------------ the head from heads.bin (youth positions)

hj = json.load(open(PORTRAIT / 'heads.json'))
hbin = (PORTRAIT / 'heads.bin').read_bytes()


def sec(name, dt):
    s = hj['sections'][name]
    return np.frombuffer(hbin, dtype=dt, count=s['length'] // np.dtype(dt).itemsize, offset=s['offset'])


VAR = 'youth'
h_idx = sec('index', np.uint16).reshape(-1, 3)
h_weld = sec('weld', np.uint16)
h_tri = h_weld[h_idx].astype(np.int64)
HP = sec(f'{VAR}.position', np.int16).astype(np.float64).reshape(-1, 3) * hj['variants'][VAR]['positionScale'] / 32767
nh = len(HP)
# connected components: the skin/hair surface and the two eyeballs
par = np.arange(nh)


def find(a):
    while par[a] != a:
        par[a] = par[par[a]]
        a = par[a]
    return a


for t in h_tri:
    ra, rb, rc = find(t[0]), find(t[1]), find(t[2])
    par[rb] = ra
    par[find(rc)] = ra
roots = np.array([find(i) for i in range(nh)])
labels, counts = np.unique(roots, return_counts=True)
main_root = labels[counts.argmax()]
is_eye = roots != main_root


def g1(x, mu, s):
    return np.exp(-(((x - mu) / s) ** 2))


def reshape_head(Q):
    """a Bahamian sailor's face on the shared topology: broader nose and alae, fuller everted lips,
    stronger zygomatic arch and square jaw, a lower forehead hairline; units are head heights"""
    Q = Q.copy()
    x, y, z = Q[:, 0].copy(), Q[:, 1].copy(), Q[:, 2].copy()
    fr = np.clip((z - 0.1) / 0.2, 0, 1) * ~is_eye
    # nose: wider alae and tip, a lower, broader bridge
    nose = g1(y, -0.13, 0.055) * g1(x, 0, 0.09) * fr
    Q[:, 0] += x * 0.55 * nose
    Q[:, 2] -= 0.008 * g1(y, -0.03, 0.04) * g1(x, 0, 0.04) * fr
    Q[:, 2] += 0.006 * g1(y, -0.15, 0.03) * g1(x, 0, 0.05) * fr
    # lips: fuller and everted
    lips = g1(y, -0.255, 0.04) * g1(x, 0, 0.075) * fr
    Q[:, 2] += 0.02 * lips
    Q[:, 0] += x * 0.12 * lips
    # cheekbones and a square jaw
    Q[:, 0] += np.sign(x) * 0.012 * g1(y, -0.06, 0.06) * g1(np.abs(x), 0.2, 0.08) * (z > 0)
    jaw = np.clip((-0.2 - y) / 0.2, 0, 1) * (y > -0.55)
    Q[:, 0] += x * 0.07 * jaw * ~is_eye
    # chin a touch forward
    Q[:, 2] += 0.01 * g1(y, -0.42, 0.06) * g1(x, 0, 0.08) * fr
    return Q


HQ = reshape_head(HP)


def hair_mask(Q):
    """close-cropped hair over the skull with a natural hairline: low and square at the brow,
    temples cut in, short sideburns before the ear, the nape line low behind"""
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    phi = np.abs(np.arctan2(x, z))  # 0 at the face, pi at the nape
    line = np.interp(phi, [0, 0.45, 0.8, 1.05, 1.25, 1.45, 1.75, 2.1, 2.5, np.pi],
                     [0.3, 0.3, 0.26, 0.2, 0.02, -0.02, 0.1, -0.02, -0.22, -0.3])
    return y - line


hm = hair_mask(HQ)
# tight coils: a fine irregular relief over the scalp
rngh = np.random.default_rng(7)
hair_w = np.clip(hm / 0.03 + 0.5, 0, 1) * ~is_eye
# normals of the head surface
Nh = np.zeros_like(HQ)
fnh = np.cross(HQ[h_tri[:, 1]] - HQ[h_tri[:, 0]], HQ[h_tri[:, 2]] - HQ[h_tri[:, 0]])
for k in range(3):
    np.add.at(Nh, h_tri[:, k], fnh)
Nh = Nh / (np.linalg.norm(Nh, axis=1, keepdims=True) + 1e-12)
HQ = HQ + Nh * (hair_w * (0.004 + 0.004 * rngh.random(nh)))[:, None]

# place on the posed head bone
hs = head_h  # metres per head unit
Rh = G['head']
HW = (HQ * hs - (H0['head'] - head_c) * 0) @ Rh.T + (P['head'] + Rh @ (head_c - H0['head']))

# ------------------------------------------------------------------ pigment


def srgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


SKIN = srgb('#4f2b1c')  # deep warm umber, the painted body's local colour
SKIN_RED = srgb('#653020')  # burnt-sienna warmth where blood runs near (lips, ears, knuckles)
SKIN_DK = srgb('#3a2017')
PALM = srgb('#8a5a40')
HAIR = srgb('#151010')
CLOTH = srgb('#a99b7d')
CLOTH_DK = srgb('#5a5245')
SCLERA = srgb('#a08f7c')
IRIS = srgb('#24160f')
RAG = srgb('#ddd6c3')


def noise3(p, f, seed):
    r = np.random.default_rng(seed)
    out = np.zeros(len(p))
    for _ in range(5):
        k = r.normal(size=3) * f
        out += np.sin(p @ k + r.random() * 6.28)
    return out / 5 ** 0.5


nb = len(VS)
col_b = np.tile(SKIN, (nb, 1))
kind_b = np.zeros(nb, np.uint8)
v = noise3(VS, 18, 1)
col_b += (v[:, None] * 6)
# warmer extremities: knuckles, elbows, knees, ears
ext = wsum([f'{b}.{s}' for s in 'LR' for b in KEEP_SIDED[7:26]]) + wsum([f'foot.{s}' for s in 'LR'])
col_b = col_b * (1 - 0.35 * ext[:, None]) + SKIN_RED * 0.35 * ext[:, None]
# palms and soles paler
for s, sg in (('L', 1), ('R', -1)):
    hw = wsum([f'{b}.{s}' for b in KEEP_SIDED[6:26]])
    # palm side: the rest palm faces down/back in the A-pose
    hd = T0[f'metacarpal3.{s}'] - H0[f'wrist.{s}']
    across = H0[f'metacarpal1.{s}'] - H0[f'metacarpal4.{s}']
    pn = nrm(np.cross(hd, across)) * (1 if s == 'L' else -1)
    cen = H0[f'metacarpal3.{s}']
    palmside = np.clip(((VS - cen) @ pn) / 0.012, 0, 1) * hw
    col_b = col_b * (1 - 0.6 * palmside[:, None]) + PALM * 0.6 * palmside[:, None]
    kind_b[palmside > 0.5] = 5
    fw = wsum([f'foot.{s}'])
    sole = np.clip((H0[f'foot.{s}'][1] - 0.035 * SCALE - VS[:, 1]) / (0.02 * SCALE), 0, 1) * fw
    col_b = col_b * (1 - 0.55 * sole[:, None]) + PALM * 0.55 * sole[:, None]
    kind_b[sole > 0.5] = 5
nt = len(VS)
col_t = np.tile(CLOTH, (nt, 1))
streak = noise3(VS * np.array([1, 0.25, 1]), 30, 3)
stk = np.clip(streak * 1.4, 0, 1)[:, None]
col_t = col_t * (1 - 0.6 * stk) + CLOTH_DK * 0.6 * stk
kind_t = np.ones(nt, np.uint8)

col_h = np.tile(SKIN, (nh, 1)) + noise3(HQ, 25, 5)[:, None] * 5
kind_h = np.zeros(nh, np.uint8)
xq, yq, zq = HQ[:, 0], HQ[:, 1], HQ[:, 2]
lipw = g1(yq, -0.255, 0.03) * g1(xq, 0, 0.065) * (zq > 0.25)
col_h = col_h * (1 - 0.5 * lipw[:, None]) + srgb('#4a2219') * 0.5 * lipw[:, None]
kind_h[lipw > 0.5] = 4
# ears and nose warmer
earw = g1(np.abs(xq), 0.42, 0.06) * g1(yq, -0.05, 0.12)
col_h = col_h * (1 - 0.3 * earw[:, None]) + SKIN_RED * 0.3 * earw[:, None]
# the hairline: a soft, stippled edge
stip = rngh.random(nh)
hair = np.clip(hm / 0.025 + 0.5 + (stip - 0.5) * 0.8, 0, 1) * ~is_eye
col_h = col_h * (1 - hair[:, None]) + (HAIR + (stip[:, None] - 0.5) * 18) * hair[:, None]
kind_h[hair > 0.5] = 2
# eyes: dull warm whites, dark irises toward the front of each ball
for r in labels[labels != main_root]:
    m = roots == r
    c = HQ[m].mean(0)
    fwd = np.clip((HQ[m, 2] - c[2]) / (HQ[m, 2].max() - c[2] + 1e-9), 0, 1)
    ccol = np.where((fwd > 0.72)[:, None], IRIS, SCLERA)
    col_h[m] = ccol
    kind_h[m] = 3

# ------------------------------------------------------------------ the pale rag at his throat
# Homer's single white stroke from the throat down the sternum: a narrow torn strip lying on the skin
tri_all = tris(body_keep)
Nb = np.zeros_like(PB)
fnb = np.cross(PB[tri_all[:, 1]] - PB[tri_all[:, 0]], PB[tri_all[:, 2]] - PB[tri_all[:, 0]])
for k in range(3):
    np.add.at(Nb, tri_all[:, k], fnb)
Nb = Nb / (np.linalg.norm(Nb, axis=1, keepdims=True) + 1e-12)
bv = np.unique(tri_all)
front_v = bv[(VS[bv, 2] > 0.02 * SCALE) & (np.abs(VS[bv, 0]) < 0.04 * SCALE)]
rag_p, rag_c, rag_k, rag_t = [], [], [], []
steps = 9
prev = None
for i in range(steps):
    f = i / (steps - 1)
    yr_ = (0.585 - 0.17 * f) * SCALE
    xr_ = (0.012 + 0.018 * np.sin(f * 2.4)) * SCALE
    d2 = (VS[front_v, 0] - xr_) ** 2 + (VS[front_v, 1] - yr_) ** 2
    vi = front_v[np.argsort(d2)[:3]]
    c = PB[vi].mean(0)
    n = nrm(Nb[vi].mean(0))
    tan = nrm(G['spine01'] @ np.array([1.0, 0, 0]))
    tan = nrm(tan - n * (tan @ n))
    w = (0.011 - 0.006 * f) * (1 + 0.25 * np.sin(i * 2.1))
    base = len(rag_p)
    rag_p += [c + n * 0.006 - tan * w, c + n * 0.006 + tan * w]
    if i:
        rag_t += [[base - 2, base, base - 1], [base - 1, base, base + 1]]
rag_p = np.array(rag_p)
rag_t = np.array(rag_t)
rag_t = np.vstack([rag_t, rag_t[:, ::-1]])  # both faces of the strip
col_r = np.tile(RAG, (len(rag_p), 1))
kind_r = np.full(len(rag_p), 6, np.uint8)

# ------------------------------------------------------------------ assemble & write

tri_b = tris(body_keep)
tri_tk = tris(tights_keep)
# compact each part's vertices
parts = []
for name, Pp, tri, col, kind in (('body', PB, tri_b, col_b, kind_b), ('trousers', PT, tri_tk, col_t, kind_t),
                                 ('head', HW, h_tri, col_h, kind_h), ('rag', rag_p, rag_t, col_r, kind_r)):
    used = np.unique(tri)
    remap = -np.ones(len(Pp), np.int64)
    remap[used] = np.arange(len(used))
    parts.append((name, Pp[used], remap[tri], np.clip(col[used], 0, 255), kind[used]))

pos = np.concatenate([p[1] for p in parts])
off = np.cumsum([0] + [len(p[1]) for p in parts])
idx = np.concatenate([p[2] + off[i] for i, p in enumerate(parts)])
col = np.concatenate([p[3] for p in parts]).astype(np.uint8)
kind = np.concatenate([p[4] for p in parts]).astype(np.uint8)
assert len(pos) < 65536

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    lo = pos.min(0)
    hi = pos.max(0)
    step = (hi - lo) / 65534
    q = np.round((pos - lo) / step - 32767).astype(np.int16)
    blobs = [('position', q.tobytes()), ('index', idx.astype(np.uint16).tobytes()), ('color', col.tobytes()),
             ('kind', kind.tobytes())]
    sections = {}
    data = b''
    for name, b in blobs:
        while len(data) % 4:
            data += b'\0'
        sections[name] = {'offset': len(data), 'length': len(b)}
        data += b
    groups = {p[0]: {'triangles': int(len(p[2])), 'firstTriangle': 0} for p in parts}
    acc = 0
    for p in parts:
        groups[p[0]]['firstTriangle'] = acc
        acc += len(p[2])
    meta = {
        'format': 1,
        'units': 'world metres of the gulf-stream scene (+X right, -Z ahead of the painter), already posed',
        'vertexCount': int(len(pos)),
        'triangleCount': int(len(idx)),
        'position': {'min': lo.round(6).tolist(), 'step': step.tolist(), 'decode': 'min + (q + 32767) * step'},
        'sections': sections,
        'groups': groups,
        'kinds': ['skin', 'trousers', 'hair', 'eye', 'lip', 'palm-sole', 'rag'],
        'reached': {k: {'got': np.round(a, 3).tolist(), 'painted': np.round(b, 3).tolist()} for k, (a, b) in reach.items()},
        'head': {'centre': np.round(P['head'] + G['head'] @ (head_c - H0['head']), 4).tolist(), 'height': round(float(head_h), 4)},
        'provenance': {
            'body': 'MakeHuman 1.x base mesh body group + tights helper, default skeleton and weights (CC0), '
                    'references/figure-reconstruction/makehuman; shaped male and posed by this script',
            'head': 'public/art/portrait/heads.bin shared CC0 MakeHuman-derived topology, youth variant positions only, '
                    'reshaped here; no portrait paint or vertex colour is used',
            'pigment': 'original per-vertex pigment chosen for this world (umber skin, close-cropped hair, '
                       'pale torn duck trousers), sampled against the Homer original',
            'tool': 'references/gulf-stream/survivor/bake_survivor.py',
        },
    }
    (OUT / 'survivor.bin').write_bytes(data)
    (OUT / 'survivor.json').write_text(json.dumps(meta, indent=1))
    print('verts', len(pos), 'tris', len(idx), 'bytes', len(data))
    for k, (a, b) in reach.items():
        print(k, 'reach error', round(float(np.linalg.norm(a - b)), 3))
    print('head centre', meta['head'], 'painted', J['head'])
