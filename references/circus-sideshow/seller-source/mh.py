"""MakeHuman base mesh + skeleton loader and linear-blend poser (scene-private bake helper).

The CC0 MakeHuman base mesh is read from references/figure-reconstruction/makehuman, found relative
to this file. Set MAKEHUMAN_DIR to point elsewhere.
"""
import json, os, numpy as np
SRC = os.environ.get('MAKEHUMAN_DIR') or os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'figure-reconstruction', 'makehuman'))
SRC = SRC.rstrip(os.sep) + os.sep

def load_obj():
    V = []; VT = []; faces = []; group = None
    for line in open(SRC + 'base.obj'):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '):
            VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '):
            group = line.split()[1].strip()
        elif line.startswith('f '):
            idx = [p.split('/') for p in line.split()[1:]]
            faces.append((group, [int(p[0]) - 1 for p in idx], [int(p[1]) - 1 if len(p) > 1 and p[1] else -1 for p in idx]))
    return np.array(V), np.array(VT), faces

def load_skel(V):
    s = json.load(open(SRC + 'default.mhskel'))
    J = {k: V[v].mean(0) for k, v in s['joints'].items()}
    bones = {}
    for name, b in s['bones'].items():
        bones[name] = dict(head=J[b['head']], tail=J[b['tail']], parent=b['parent'])
    w = json.load(open(SRC + 'default_weights.mhw'))['weights']
    return bones, w

def rot(axis, ang):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a)
    c, s = np.cos(ang), np.sin(ang); x, y, z = a
    return np.array([[c + x*x*(1-c), x*y*(1-c) - z*s, x*z*(1-c) + y*s],
                     [y*x*(1-c) + z*s, c + y*y*(1-c), y*z*(1-c) - x*s],
                     [z*x*(1-c) - y*s, z*y*(1-c) + x*s, c + z*z*(1-c)]])

def pose(V, bones, weights, R):
    """R: bone -> 3x3 rotation in rest world axes about the bone head. Returns posed V and bone transforms."""
    T = {}
    def tf(name):
        if name in T: return T[name]
        b = bones[name]
        M = np.eye(4)
        r = R.get(name)
        if r is not None:
            h = b['head']
            M[:3, :3] = r
            M[:3, 3] = h - r @ h
        P = tf(b['parent']) if b['parent'] else np.eye(4)
        T[name] = P @ M
        return T[name]
    for n in bones: tf(n)
    out = np.zeros_like(V); wsum = np.zeros(len(V))
    Vh = np.c_[V, np.ones(len(V))]
    for n, lst in weights.items():
        if n not in T: continue
        idx = np.array([i for i, _ in lst]); ww = np.array([x for _, x in lst])
        out[idx] += ww[:, None] * (Vh[idx] @ T[n].T)[:, :3]
        wsum[idx] += ww
    miss = wsum < 1e-6
    out[~miss] /= wsum[~miss, None]
    out[miss] = V[miss]
    return out, T
