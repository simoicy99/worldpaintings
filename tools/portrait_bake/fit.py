"""Fit each sheet cell's camera and warp the head to the painted landmarks (P_<v>.npy, cams_<v>.npy)."""
import numpy as np
from marks import SHEET, CELLS, CENTER
from fitwarp import solve_variant, rbf_warp, SIGMA
def back_cam(v, cams, fg):
    """cells without usable back landmarks: the front camera, levelled, re-centred on the painted neck"""
    if cams.get('back') is not None: return cams['back']
    c = cams['front'].copy()
    (fx0, fx1), (bx0, bx1) = CELLS['cols']['front'], CELLS['cols']['back']
    y0, y1 = CELLS['rows'][v]
    topf = np.where(fg[y0:y1, fx0:fx1].any(1))[0][0]; topb = np.where(fg[y0:y1, bx0:bx1].any(1))[0][0]
    c[5] = c[5] + (topb - topf); c[1] = 0; c[0] = 0
    xs = np.where(fg[y1 - 25:y1 - 5, bx0:bx1].any(0))[0]
    c[4] = bx0 + (xs[0] + xs[-1]) / 2
    return c
def main():
    d = np.load('head.npz'); P0 = d['P']; fg = np.load('fg.npy')
    for v in SHEET:
        cams, warps, M = solve_variant(v)
        cams['back'] = back_cam(v, cams, fg)
        P = P0
        for src, dsp in warps: P = rbf_warp(src, dsp, SIGMA)(P)
        np.savez(f'cams_{v}.npz', **{k: np.asarray(c) for k, c in cams.items() if c is not None}); np.save(f'P_{v}.npy', P)
