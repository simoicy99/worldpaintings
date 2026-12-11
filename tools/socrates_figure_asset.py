#!/usr/bin/env python3
"""Bake the posable body asset for The Death of Socrates (src/scenes/socrates/skeleton.ts).

Input: the CC0 MakeHuman 1.x base mesh (hm08) with its default skeleton and weights
(upstream https://github.com/makehumancommunity/makehuman, commit a8bc2d54ff0ac92e78ff71431b1023eda42bf482),
tracked byte for byte in references/figure-reconstruction/makehuman/ (the default source):

    base.obj  default.mhskel  default_weights.mhw

Output (public/art/socrates/):

    figure-body.json  skeleton (rest joints in metres, feet on y = 0, +Z front, +X the body's left),
                      buffer layout and provenance
    figure-body.bin   int16 positions, uint16 triangle indices (body faces, then the head's),
                      4 x uint8 bone indices and 4 x uint8 weights per vertex

Only the `body` group is kept (no helper geometry). Face, jaw, eye and tongue bones are merged
into `head`, breast into `spine02`, toes into `foot`: the scene poses bodies, not expressions.
Faces whose every vertex is head-dominated are listed last so the scene can leave the head to
the portrait module and keep the neck.

    python3 tools/socrates_figure_asset.py [SRC_DIR [OUT_DIR]]

SRC_DIR defaults to references/figure-reconstruction/makehuman, OUT_DIR to public/art/socrates.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'references' / 'figure-reconstruction' / 'makehuman'
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'public' / 'art' / 'socrates'

AXIAL = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head']
SIDED = ['clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist',
         'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4',
         'finger1-1', 'finger1-2', 'finger1-3', 'finger2-1', 'finger2-2', 'finger2-3', 'finger3-1', 'finger3-2', 'finger3-3',
         'finger4-1', 'finger4-2', 'finger4-3', 'finger5-1', 'finger5-2', 'finger5-3',
         'pelvis', 'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot']
KEEP = AXIAL + [f'{b}.{s}' for s in 'LR' for b in SIDED]


def merged(name: str) -> str:
    if name in KEEP:
        return name
    if name.startswith('breast'):
        return 'spine02'
    if name.startswith('toe'):
        return 'foot.' + name[-1]
    return 'head'  # eyes, jaw, tongue, facial muscles


def main() -> None:
    verts, faces, group = [], [], None
    for line in open(SRC / 'base.obj'):
        if line.startswith('v '):
            verts.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f ') and group == 'body':
            faces.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    V = np.array(verts) * 0.1  # decimetres -> metres
    used = sorted({i for f in faces for i in f})
    assert used == list(range(len(used))), 'body vertices are expected first and contiguous'
    n = len(used)
    floor = V[:n, 1].min()
    V[:, 1] -= floor

    skel = json.load(open(SRC / 'default.mhskel'))
    J = {k: V[idx].mean(0) for k, idx in skel['joints'].items()}
    bones = []
    index = {}
    for name in KEEP:
        b = skel['bones'][name]
        p = b['parent']
        while p is not None and p not in KEEP:
            p = skel['bones'][p]['parent']
        index[name] = len(bones)
        bones.append({'name': name, 'parent': p, 'head': np.round(J[b['head']], 5).tolist(), 'tail': np.round(J[b['tail']], 5).tolist()})

    W = np.zeros((n, len(KEEP)))
    for bname, lst in json.load(open(SRC / 'default_weights.mhw'))['weights'].items():
        k = index[merged(bname)]
        for vi, w in lst:
            if vi < n:
                W[vi, k] += w
    top = np.argsort(-W, axis=1)[:, :4]
    tw = np.take_along_axis(W, top, axis=1)
    tw /= np.maximum(1e-9, tw.sum(1, keepdims=True))
    q = np.round(tw * 255).astype(np.int32)
    q[:, 0] += 255 - q.sum(1)  # exact sum

    head = W[:, index['head']] / np.maximum(1e-9, W.sum(1))
    tris_body, tris_head = [], []
    for f in faces:
        tris = [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]
        (tris_head if all(head[i] > 0.5 for i in f) else tris_body).extend(tris)

    P = V[:n]
    lo, hi = P.min(0), P.max(0)
    scale = (hi - lo) / 65534.0
    qp = np.round((P - lo) / scale - 32767).astype(np.int16)

    OUT.mkdir(parents=True, exist_ok=True)
    blob = bytearray()
    blob += qp.tobytes()
    while len(blob) % 4:
        blob += b'\0'
    off_idx = len(blob)
    blob += np.array(tris_body + tris_head, dtype=np.uint16).tobytes()
    while len(blob) % 4:
        blob += b'\0'
    off_bi = len(blob)
    blob += top.astype(np.uint8).tobytes()
    off_bw = len(blob)
    blob += q.astype(np.uint8).tobytes()
    (OUT / 'figure-body.bin').write_bytes(bytes(blob))
    meta = {
        'about': 'Posable CC0 MakeHuman hm08 body for the Socrates figures; baked by tools/socrates_figure_asset.py.',
        'provenance': {
            'source': 'MakeHuman 1.x base mesh hm08, default skeleton and default weights',
            'upstream': 'https://github.com/makehumancommunity/makehuman',
            'commit': 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482',
            'license': 'CC0 1.0 (assets released to the public domain by Data Collection AB, Joel Palmius, Jonas Hauquier, 2020)',
        },
        'units': 'metres, feet on y = 0, +Z front, +X the body\'s own left',
        'vertexCount': n,
        'triangleCount': len(tris_body) + len(tris_head),
        'headTriangleStart': len(tris_body),
        'position': {'offset': 0, 'min': lo.tolist(), 'step': scale.tolist()},
        'index': {'offset': off_idx},
        'boneIndex': {'offset': off_bi},
        'boneWeight': {'offset': off_bw},
        'bones': bones,
    }
    (OUT / 'figure-body.json').write_text(json.dumps(meta, separators=(',', ':')) + '\n')
    print('verts', n, 'tris', meta['triangleCount'], 'head tris', len(tris_head), 'bytes', len(blob), 'height', hi[1] - lo[1])


if __name__ == '__main__':
    main()
