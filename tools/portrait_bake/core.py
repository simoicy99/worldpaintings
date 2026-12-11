"""Shared core of the portrait bake: OBJ reading, a z-buffer rasteriser, vertex normals."""
import json, numpy as np
from PIL import Image, ImageDraw

import os
# MakeHuman inputs: the tracked CC0 copy in the repo unless tools/bake_portrait_assets.py --src (PORTRAIT_SRC) says otherwise
SRC = os.environ.get('PORTRAIT_SRC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'references', 'figure-reconstruction', 'makehuman')
SRC = os.path.abspath(SRC).rstrip('/') + '/'
NECK_Y = 5.80  # dm, MakeHuman base mesh units

def load_obj(path):
    V = []; VT = []; F = []; grp = None
    for line in open(path):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '): VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '): grp = line.split()[1]
        elif line.startswith('f '):
            F.append((grp, [tuple(int(t) - 1 for t in p.split('/')[:2]) for p in line.split()[1:]]))
    return np.array(V), np.array(VT), F

def raster(xy, z, tris, W, H):
    """z-buffer: xy pixel coords (n,2), z bigger = nearer. Returns depth, tri id, barycentrics."""
    depth = np.full((H, W), -np.inf, np.float32); tid = np.full((H, W), -1, np.int32)
    bary = np.zeros((H, W, 3), np.float32)
    P = xy[tris]; Z = z[tris]
    for t in range(len(tris)):
        a, b, c = P[t]
        x0 = max(int(np.floor(min(a[0], b[0], c[0]))), 0); x1 = min(int(np.ceil(max(a[0], b[0], c[0]))), W - 1)
        y0 = max(int(np.floor(min(a[1], b[1], c[1]))), 0); y1 = min(int(np.ceil(max(a[1], b[1], c[1]))), H - 1)
        if x1 < x0 or y1 < y0: continue
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l0 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / den
        l1 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / den
        l2 = 1 - l0 - l1
        ins = (l0 >= -1e-6) & (l1 >= -1e-6) & (l2 >= -1e-6)
        if not ins.any(): continue
        zz = l0 * Z[t, 0] + l1 * Z[t, 1] + l2 * Z[t, 2]
        sub = depth[y0:y1 + 1, x0:x1 + 1]
        upd = ins & (zz > sub)
        if not upd.any(): continue
        sub[upd] = zz[upd]
        tid[y0:y1 + 1, x0:x1 + 1][upd] = t
        bb = bary[y0:y1 + 1, x0:x1 + 1]
        bb[upd] = np.stack([l0[upd], l1[upd], l2[upd]], -1)
    return depth, tid, bary

def vertex_normals(P, tris, nv=None):
    n = np.zeros_like(P)
    fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]])
    for k in range(3): np.add.at(n, tris[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
