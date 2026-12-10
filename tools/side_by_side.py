"""Place the original painting and a front render side by side, both uncropped.

    python3 tools/side_by_side.py RENDER.jpg OUT.jpg [--world ID] \
        [--original public/art/ID/original.jpg] [--render-label TEXT]

Both images are shown whole and scaled to the same height, landscape or
portrait. Nothing is cropped or stretched: if the two aspect ratios differ by
more than --tolerance (default 1%), the tool refuses, because a side-by-side
of different crops would mislead the composition review. The output is a
review aid only.

--world ID reads the original path and the museum credit for the left caption
from references/ID/source.json (see original_label). Without it, the Paris
original and credit are used, as before.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from imaging import INK, MUTED, PAPER, ROOT, fit_text, font, open_rgb  # noqa: E402

DEFAULT_ORIGINAL = ROOT / 'public' / 'art' / 'paris' / 'original.jpg'
DEFAULT_ORIGINAL_LABEL = ('Gustave Caillebotte, Paris Street; Rainy Day, 1877. '
                          'Art Institute of Chicago 1964.336, public domain')
# Keys of references/<world>/source.json that may carry the caption itself, best first.
LABEL_KEYS = ('comparison_label', 'credit_label')


def load_source(world: str, root: Path = ROOT) -> dict | None:
    """references/<world>/source.json, or None when the world has none (Paris predates the file)."""
    path = root / 'references' / world / 'source.json'
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def original_label(world: str, source: dict | None = None, *, title: str | None = None,
                   explicit: str | None = None) -> str:
    """Caption for the left (original) tile.

    Order: a written caption in source.json (comparison_label / credit_label);
    else the caller's explicit caption (the plan's original_label); else
    "title. museum accession, rights" built from source.json, where the title is
    source.json's comparison_title/title or the caller's (the plan's
    comparison_title); else the Paris text for Paris; else the world id. Absent
    fields are left out and nothing is invented.
    """
    source = source or {}
    for key in LABEL_KEYS:
        if isinstance(source.get(key), str) and source[key].strip():
            return source[key].strip()
    if explicit and explicit.strip():
        return explicit.strip()
    title = source.get('comparison_title') or source.get('title') or title
    credit = ' '.join(str(source[k]) for k in ('museum', 'accession') if source.get(k))
    rights = source.get('rights')
    rights = rights.split('.')[0].strip().lower() if isinstance(rights, str) else ''
    # "Title. Museum accession, public domain" keeps the Paris caption shape.
    label = '. '.join(str(x) for x in (title, credit) if x)
    if label:
        return label + (', ' + rights if rights and credit else '')
    return DEFAULT_ORIGINAL_LABEL if world == 'paris' else '%s, original' % world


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
    parser.add_argument('--world', help='world id: original and caption from references/ID/source.json')
    parser.add_argument('--original', type=Path, help='default: public/art/WORLD/original.jpg (Paris without --world)')
    parser.add_argument('--original-label', help='caption text; overrides source.json')
    parser.add_argument('--render-label', default='World render, front at reset')
    parser.add_argument('--height', type=int)
    parser.add_argument('--tolerance', type=float, default=0.01)
    args = parser.parse_args(argv)
    world = args.world or 'paris'
    original = args.original or ROOT / 'public' / 'art' / world / 'original.jpg'
    label = args.original_label or original_label(world, load_source(world) if args.world else None)
    try:
        info = side_by_side(original, args.render, args.out, height=args.height,
                            original_label=label, render_label=args.render_label,
                            tolerance=args.tolerance)
    except (OSError, ValueError) as exc:
        print('side_by_side: ' + str(exc), file=sys.stderr)
        return 1
    print(info)
    return 0


if __name__ == '__main__':
    sys.exit(main())
