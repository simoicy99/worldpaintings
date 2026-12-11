#!/usr/bin/env python3
"""Bake public/art/madame-x/figure-head.webp: the sculpted head's front and back paint.

Used only when the shared portrait renderer (src/atelier/portrait) is absent; see head.ts.

Input: the Sargent study sheet generated for the figure repairs (2172 x 724, three 724 px columns:
front, exact profile facing left, back), tracked as references/figure-reconstruction/madame-x-head.webp
(pixel-identical to the PNG it was first baked from). Its profile
column is not used: the museum canvas supplies her profile.

Output: one RGBA atlas, the front column's head on the left half and the back column's on the
right, each the 500 x 724 window x 120..620 at half size. The flat grey ground is keyed to alpha
and the crescent pin painted into both columns is cut out (the scene models its own pin).

Calibration (sheet column pixels, shared by both columns): the facial midline at x 368; a canvas
row y_c of the 861 x 1650 crop maps to y_s = 3.1 * y_c - 590 (fitted on brow 285, eye 302, nose
base 333, lips 347, chin 387), i.e. 1.3 mm per canvas pixel at the sitter = 0.419 mm per sheet pixel.

    python3 src/scenes/madame-x/bake_figure_head.py [sheet.webp|png [out.webp]]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
SHEET = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'references' / 'figure-reconstruction' / 'madame-x-head.webp'
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'public' / 'art' / 'madame-x' / 'figure-head.webp'

COL = 724
X0, X1 = 120, 620
# crescent pins drawn into each column (column pixels): x0, y0, x1, y1
PINS = {0: (390, 0, 500, 105), 2: (230, 0, 345, 112)}


def diffuse(img: np.ndarray, known: np.ndarray, iters: int = 3000) -> np.ndarray:
    """fills unknown pixels from their known neighbours (a plain harmonic inpaint)"""
    out = img.copy()
    ring = known & ~np.asarray(Image.fromarray((known * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(9))).astype(bool)
    out[~known] = img[ring].mean(axis=0)
    for _ in range(iters):
        p = np.pad(out, ((1, 1), (1, 1), (0, 0)), mode='edge')
        avg = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4
        out[~known] = avg[~known]
    return out


def ground(c: np.ndarray, bg: np.ndarray, tol: float) -> np.ndarray:
    """the grey ground: pixels near its colour that are connected to the column's border"""
    near = np.sqrt(((c - bg) ** 2).sum(axis=2)) < tol
    seen = np.zeros_like(near)
    h, w = near.shape
    stack = [(y, x) for y in range(h) for x in (0, w - 1) if near[y, x]] + [(0, x) for x in range(w) if near[0, x]]
    while stack:
        y, x = stack.pop()
        if seen[y, x] or not near[y, x]:
            continue
        seen[y, x] = True
        if y > 0:
            stack.append((y - 1, x))
        if y < h - 1:
            stack.append((y + 1, x))
        if x > 0:
            stack.append((y, x - 1))
        if x < w - 1:
            stack.append((y, x + 1))
    return seen


def column(sheet: Image.Image, k: int) -> Image.Image:
    c = np.asarray(sheet.crop((k * COL, 0, (k + 1) * COL, COL)).convert('RGB')).astype(np.float32)
    # the ground: a soft grey, estimated from the column's outer border
    border = np.concatenate([c[:, :40].reshape(-1, 3), c[:, -40:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    x0, y0, x1, y1 = PINS[k]
    pin = np.zeros(c.shape[:2], bool)
    pin[y0:y1, x0:x1] = True
    g = ground(c, bg, 22).astype(np.float32)
    # the pin's box: hair and ground continued in from round it (in a window about the box)
    wy0, wy1, wx0, wx1 = max(0, y0 - 24), y1 + 24, x0 - 24, x1 + 24
    win = np.dstack([c, g * 255])[wy0:wy1, wx0:wx1]
    filled = diffuse(win, ~pin[wy0:wy1, wx0:wx1])
    c[wy0:wy1, wx0:wx1] = np.where(pin[wy0:wy1, wx0:wx1, None], filled[..., :3], c[wy0:wy1, wx0:wx1])
    g[wy0:wy1, wx0:wx1] = np.where(pin[wy0:wy1, wx0:wx1], (filled[..., 3] > 127).astype(np.float32), g[wy0:wy1, wx0:wx1])
    m = Image.fromarray(((1 - g) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.5))
    alpha = np.asarray(m).astype(np.float32)
    rgba = np.dstack([c, alpha]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA').crop((X0, 0, X1, COL)).resize(((X1 - X0) // 2, COL // 2), Image.LANCZOS)


def main() -> None:
    sheet = Image.open(SHEET)
    assert sheet.size == (3 * COL, COL), sheet.size
    front = column(sheet, 0)
    back = column(sheet, 2)
    atlas = Image.new('RGBA', (front.width * 2, front.height))
    atlas.paste(front, (0, 0))
    atlas.paste(back, (front.width, 0))
    atlas.save(OUT, 'WEBP', quality=86, method=6)
    print(OUT, atlas.size, OUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
