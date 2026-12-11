#!/usr/bin/env python3
"""Bake the cloth-detail atlas for The Death of Socrates (src/scenes/socrates/figpaint.ts).

Input: the painting-based cloth study references/figure-reconstruction/socrates-cloth.webp,
four swatches in a 2x2 grid: ivory linen, warm red wool / teal mantle, terracotta cloth.

From each swatch a flat interior patch is taken (no cut-out flap edges, hem lines or the teal
mantle's gold border). The study's broad fold shading is divided out (a Gaussian low pass), so
what is left is the fixed local brush work and weave with its small changes of pigment and
value, centred on 1. The patch is made seamless by cross-fading its overlap band and its
spread is normalised, so no one photographed fold is stamped across a garment.

Output: public/art/socrates/figure-cloth.webp (lossy, ~100 kB), a 2x2 atlas of 256 px tiles, each in a 288 px cell
padded with its own wrapped pixels (so filtering and mip levels at a tile's edge stay inside
it). Per channel: value = 128 + (ratio - 1) * GAIN, ratio = local colour / smoothed colour.

    python3 tools/socrates_cloth_asset.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'references/figure-reconstruction/socrates-cloth.webp'
OUT = ROOT / 'public/art/socrates/figure-cloth.webp'

TILE = 256
PAD = 16
CELL = TILE + 2 * PAD
GAIN = 400.0  # code units per unit of ratio (decoded in figpaint.ts)
SIGMA = 6.0  # px at source scale: brush marks and threads stay, folds and creases go
SPREAD = 0.075  # target std of the luminance ratio
CHROMA = 0.6  # share of the swatch's own pigment variation kept beside its value variation
BAND = 40  # cross-fade band, px at tile scale

# (name, quadrant col, quadrant row, interior box x0, y0, size in quadrant px)
SWATCHES = [
    ('ivory-linen', 0, 0, 24, 300, 300),
    ('red-wool', 1, 0, 24, 24, 300),
    ('teal-mantle', 0, 1, 24, 210, 330),
    ('terracotta', 1, 1, 24, 240, 330),
]


def blur(ch: np.ndarray, sigma: float) -> np.ndarray:
    """separable Gaussian, edges reflected"""
    r = int(3 * sigma)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    a = np.pad(ch, r, mode='reflect')
    a = np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 1, a)
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 0, a)


def highpass(rgb: np.ndarray) -> np.ndarray:
    """per-channel ratio of the patch to its smoothed self"""
    out = np.empty_like(rgb)
    for k in range(3):
        out[..., k] = rgb[..., k] / np.maximum(blur(rgb[..., k], SIGMA), 1.0)
    return out


def seamless(a: np.ndarray, n: int, b: int) -> np.ndarray:
    """an (n+b)^2 patch cross-faded into a wrapping n^2 tile"""
    w = np.linspace(0.0, 1.0, b, dtype=np.float32)
    # horizontal: the first b columns blend toward the columns past n
    t = a[:, :n].copy()
    t[:, :b] = a[:, n:n + b] * (1 - w)[None, :, None] + a[:, :b] * w[None, :, None]
    # vertical
    u = t[:n].copy()
    u[:b] = t[n:n + b] * (1 - w)[:, None, None] + t[:b] * w[:, None, None]
    return u


def main() -> None:
    im = np.asarray(Image.open(SRC).convert('RGB'), dtype=np.float32)
    q = im.shape[0] // 2
    atlas = np.full((2 * CELL, 2 * CELL, 3), 128, dtype=np.uint8)
    info = []
    for i, (name, qc, qr, x0, y0, size) in enumerate(SWATCHES):
        quad = im[qr * q:(qr + 1) * q, qc * q:(qc + 1) * q]
        # the low pass needs margin round the patch: take it from the swatch itself
        m = int(SIGMA * 2)
        xa, ya = max(0, x0 - m), max(0, y0 - m)
        xb, yb = min(q, x0 + size + m), min(q, y0 + size + m)
        hp = highpass(quad[ya:yb, xa:xb])[y0 - ya:y0 - ya + size, x0 - xa:x0 - xa + size]
        mean = quad[y0:y0 + size, x0:x0 + size].reshape(-1, 3).mean(0)
        # to tile scale, with the overlap band on top
        big = TILE + BAND
        hp = np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(hp[..., k], dtype=np.float32)).resize((big, big), Image.LANCZOS)) for k in range(3)], -1)
        lum = hp @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        chroma = hp / np.maximum(lum[..., None], 1e-3)
        lum = 1 + (lum - lum.mean())
        lum = 1 + (lum - 1) * (SPREAD / max(1e-6, lum.std()))
        lum = 1 + np.tanh((lum - 1) / 0.25) * 0.25  # creases kept from punching through
        ratio = lum[..., None] * (1 + (chroma - 1) * CHROMA)
        tile = seamless(ratio, TILE, BAND)
        padded = np.pad(tile, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='wrap')
        code = np.clip(np.round(128 + (padded - 1) * GAIN), 0, 255).astype(np.uint8)
        cx, cy = (i % 2) * CELL, (i // 2) * CELL
        atlas[cy:cy + CELL, cx:cx + CELL] = code
        info.append({'name': name, 'tile': i, 'mean_srgb': [round(float(v) / 255, 4) for v in mean],
                     'lum_std': round(float((tile @ np.array([0.2126, 0.7152, 0.0722])).std()), 4)})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(atlas).save(OUT, quality=90, method=6)
    json.dump({'atlas': OUT.name, 'tile': TILE, 'pad': PAD, 'cell': CELL, 'gain': GAIN, 'swatches': info}, sys.stdout, indent=1)
    print()


if __name__ == '__main__':
    main()
