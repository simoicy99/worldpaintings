"""Place the original painting and a front render side by side, both uncropped.

    python3 tools/side_by_side.py RENDER.jpg OUT.jpg \
        [--original public/art/paris/original.jpg] [--render-label TEXT]

Both images are shown whole and scaled to the same height. Nothing is cropped
or stretched: if the two aspect ratios differ by more than --tolerance
(default 1%), the tool refuses, because a side-by-side of different crops
would mislead the composition review. The output is a review aid only.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from imaging import INK, MUTED, PAPER, ROOT, fit_text, font, open_rgb  # noqa: E402

DEFAULT_ORIGINAL = ROOT / 'public' / 'art' / 'paris' / 'original.jpg'
DEFAULT_ORIGINAL_LABEL = ('Gustave Caillebotte, Paris Street; Rainy Day, 1877. '
                          'Art Institute of Chicago 1964.336, public domain')


def side_by_side(original: Path, render: Path, out: Path, *, height: int | None = None,
                 original_label: str = DEFAULT_ORIGINAL_LABEL, render_label: str = 'World render',
                 tolerance: float = 0.01, quality: int = 88) -> dict:
    left, right = open_rgb(original), open_rgb(render)
    a_left, a_right = left.width / left.height, right.width / right.height
    if abs(a_left / a_right - 1) > tolerance:
        raise ValueError('aspect ratios differ (original %.4f, render %.4f); capture the render at the '
                         'painting aspect instead of cropping' % (a_left, a_right))
    h = height or min(left.height, right.height, 1000)
    tiles = [image.resize((round(h * image.width / image.height), h), Image.LANCZOS) for image in (left, right)]
    gap, margin, caption = 16, 20, 46
    width = margin * 2 + tiles[0].width + gap + tiles[1].width
    sheet = Image.new('RGB', (width, margin + h + caption), PAPER)
    draw = ImageDraw.Draw(sheet)
    face, small = font(17), font(14)
    x = margin
    for tile, label, tag in ((tiles[0], original_label, 'ORIGINAL'), (tiles[1], render_label, 'RENDER')):
        sheet.paste(tile, (x, margin))
        draw.text((x, margin + h + 8), tag, font=small, fill=MUTED)
        tag_w = draw.textbbox((0, 0), tag + '  ', font=small)[2]
        draw.text((x + tag_w, margin + h + 6), fit_text(draw, label, face, tile.width - tag_w), font=face, fill=INK)
        x += tile.width + gap
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, 'JPEG', quality=quality, optimize=True, progressive=True)
    return {'file': str(out), 'size': list(sheet.size), 'original_aspect': round(a_left, 5),
            'render_aspect': round(a_right, 5)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('render', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--original', type=Path, default=DEFAULT_ORIGINAL)
    parser.add_argument('--original-label', default=DEFAULT_ORIGINAL_LABEL)
    parser.add_argument('--render-label', default='World render, front at reset')
    parser.add_argument('--height', type=int)
    parser.add_argument('--tolerance', type=float, default=0.01)
    args = parser.parse_args(argv)
    try:
        info = side_by_side(args.original, args.render, args.out, height=args.height,
                            original_label=args.original_label, render_label=args.render_label,
                            tolerance=args.tolerance)
    except (OSError, ValueError) as exc:
        print('side_by_side: ' + str(exc), file=sys.stderr)
        return 1
    print(info)
    return 0


if __name__ == '__main__':
    sys.exit(main())
