"""Draw the two Paris design documents from the frozen references.

    python3 tools/reference_graphics.py [--out-dir references/paris] [--world-json RUN/capture.json]

Inputs (read only, never modified):
  references/paris/overhead.txt   frozen schematic plan (ASCII)
  references/paris/anchors.json   five landmarks measured on the museum JPEG
  public/art/paris/original.jpg   AIC 20684, checked against anchors.json sha256

Outputs:
  overhead.png  readable plan drawing of overhead.txt (metres, camera-relative)
  anchors.jpg   full museum image with the five measured anchors marked

The three numeric positions stated in overhead.txt (spawn, wedge nose, hero
lamp) are parsed from the file; everything else is a schematic placement
read off the ASCII diagram and is labelled as such. With --world-json (the
capture.json a capture run writes) the actual landmark positions read from
the running world are overlaid for comparison.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from imaging import CLARET, INK, MUTED, PAPER, ROOT, font, open_rgb, sha256, text_size  # noqa: E402

REF = ROOT / 'references' / 'paris'
ORIGINAL = ROOT / 'public' / 'art' / 'paris' / 'original.jpg'

# ---------------------------------------------------------------- overhead plan

STONE = (226, 214, 190)
FACADE = (205, 190, 160)
SHOP = (168, 92, 70)
ROAD = (214, 214, 206)
SIDEWALK = (236, 229, 212)
GREEN = (56, 92, 62)
BLUE = (70, 92, 120)
ROUTE_A = (128, 36, 48)
ROUTE_B = (46, 84, 130)


def parse_overhead(text: str) -> dict:
    """Pull the explicitly stated positions out of overhead.txt."""
    def pair(pattern):
        match = re.search(pattern + r'\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)', text)
        if not match:
            raise ValueError('overhead.txt no longer states: ' + pattern)
        return float(match.group(1)), float(match.group(2))
    return {
        'spawn': pair(r'Spawn'),
        'wedge': pair(r'Wedge nose around'),
        'lamp': pair(r'Hero lamp around'),
    }


class Plan:
    """Maps plan metres (x right, z toward the viewer) onto the drawing."""

    def __init__(self, x_range, z_range, scale, origin):
        self.x0, self.x1 = x_range
        self.z0, self.z1 = z_range
        self.s = scale
        self.ox, self.oy = origin

    def __call__(self, x, z):
        return (self.ox + (x - self.x0) * self.s, self.oy + (z - self.z0) * self.s)

    def poly(self, points):
        return [self(x, z) for x, z in points]


def arrow(draw, start, end, fill, width=4, head=16):
    draw.line([start, end], fill=fill, width=width)
    angle = math.atan2(end[1] - start[1], end[0] - start[0])
    left = (end[0] - head * math.cos(angle - 0.45), end[1] - head * math.sin(angle - 0.45))
    right = (end[0] - head * math.cos(angle + 0.45), end[1] - head * math.sin(angle + 0.45))
    draw.polygon([end, left, right], fill=fill)


def dashed(draw, points, fill, width=5, dash=14, gap=9):
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        length = math.hypot(x1 - x0, y1 - y0)
        steps = max(1, int(length // (dash + gap)))
        for i in range(steps + 1):
            a = i * (dash + gap) / length
            b = min(1, (i * (dash + gap) + dash) / length)
            if a >= 1:
                break
            draw.line([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * b, y0 + (y1 - y0) * b)],
                      fill=fill, width=width)


def label(draw, xy, text, face, fill=INK, anchor='la', halo=PAPER):
    draw.text(xy, text, font=face, fill=fill, anchor=anchor, stroke_width=3, stroke_fill=halo)


def draw_overhead(out: Path, world_json: Path | None = None) -> dict:
    source = (REF / 'overhead.txt').read_text(encoding='utf-8')
    stated = parse_overhead(source)
    sx, sz = stated['spawn']
    wx, wz = stated['wedge']
    lx, lz = stated['lamp']

    plan = Plan((-32, 16), (-54, 18), 24, (90, 190))
    width = int(90 + 48 * 24 + 470)
    height = int(190 + 72 * 24 + 150)
    image = Image.new('RGB', (width, height), PAPER)
    draw = ImageDraw.Draw(image)
    title, h2, body, small, tiny = font(38, 'serif'), font(22, 'bold'), font(19), font(16), font(14)

    # Ground: whole area is wet road; sidewalks and blocks sit on it.
    draw.rectangle([plan(-32, -54), plan(16, 18)], fill=ROAD)
    for x in range(-30, 17, 5):
        draw.line([plan(x, -54), plan(x, 18)], fill=(200, 200, 192), width=1)
    for z in range(-50, 19, 5):
        draw.line([plan(-32, z), plan(16, z)], fill=(200, 200, 192), width=1)

    # Observer's sidewalk: bounded by the curb on the west and the near block on the east,
    # bending east behind the lamp into the cross street.
    curb = [(-6.5, 18), (-3.2, 8), (-1.4, 0), (-0.9, -3), (-0.8, -6), (0.2, -8.6), (3.0, -10.0), (16, -10.2)]
    draw.polygon(plan.poly(curb + [(16, 18)]), fill=SIDEWALK)
    draw.line(plan.poly(curb), fill=(120, 116, 104), width=5)
    # Far side of the cross street and the distant right block.
    draw.polygon(plan.poly([(5, -16), (16, -16), (16, -54), (10, -54)]), fill=SIDEWALK)
    draw.polygon(plan.poly([(7, -18), (16, -18), (16, -44), (12, -44)]), fill=FACADE, outline=INK)
    # West façades: the long row seen in the left study.
    draw.polygon(plan.poly([(-32, 18), (-26, 18), (-26, -24), (-32, -30)]), fill=SIDEWALK)
    draw.polygon(plan.poly([(-32, 18), (-28, 18), (-28, -24), (-32, -28)]), fill=FACADE, outline=INK)
    for z in range(16, -24, -8):
        draw.line([plan(-32, z), plan(-28, z)], fill=INK, width=1)
    # Wedge: nose faces the observer; two long faces recede to either side.
    wedge = [(wx, wz), (wx - 13, wz - 16), (wx + 11, wz - 16)]
    draw.polygon(plan.poly([(wx, wz + 1.5), (wx - 14.5, wz - 16), (wx + 12.5, wz - 16)]), fill=SIDEWALK)
    draw.polygon(plan.poly(wedge), fill=STONE, outline=INK)
    # Near block along +X: the russet/green corner shop, then the contiguous southern front.
    draw.polygon(plan.poly([(4.2, -8.2), (16, -8.2), (16, 18), (4.2, 18)]), fill=FACADE, outline=INK)
    draw.polygon(plan.poly([(4.2, -8.2), (9, -8.2), (9, -1), (4.2, -1)]), fill=SHOP, outline=INK)
    for z in (6, 12):
        draw.line([plan(4.2, z), plan(16, z)], fill=INK, width=1)

    # Camera, view cone (horizontal field for a ~55° vertical fov at 1686:1309).
    half = math.atan(math.tan(math.radians(27.5)) * 1686 / 1309)
    cone = [plan(sx, sz), plan(sx - 12 * math.tan(half), sz - 12), plan(sx + 12 * math.tan(half), sz - 12)]
    overlay = Image.new('RGBA', image.size, (0, 0, 0, 0))
    ImageDraw.Draw(overlay).polygon(cone, fill=(40, 40, 30, 34))
    image.paste(overlay, (0, 0), overlay)
    draw = ImageDraw.Draw(image)
    draw.line([cone[0], cone[1]], fill=MUTED, width=1)
    draw.line([cone[0], cone[2]], fill=MUTED, width=1)

    # Routes (schematic). A leaves the sidewalk westward, passes the lamp on its left and
    # approaches the wedge nose. B stays on the sidewalk, passes the pair, turns south.
    route_a = [(sx, sz), (-2.6, -1.5), (-3.6, -6), (-5.5, -18), (wx + 0.8, wz + 4)]
    route_b = [(sx, sz), (0.7, -1.3), (0.9, -4.0), (1.4, -7.4)]
    dashed(draw, plan.poly(route_a), ROUTE_A)
    dashed(draw, plan.poly(route_b), ROUTE_B)
    arrow(draw, plan(*route_a[-2]), plan(*route_a[-1]), ROUTE_A, width=5, head=20)
    bx, by = plan(*route_b[-1])
    draw.arc([bx - 30, by - 30, bx + 30, by + 30], start=200, end=520, fill=ROUTE_B, width=5)
    arrow(draw, (bx + 26, by + 10), (bx + 18, by + 26), ROUTE_B, width=5, head=16)
    label(draw, (plan(*route_a[2])[0] - 16, plan(*route_a[2])[1]), 'A', h2, ROUTE_A, 'ra')
    label(draw, (bx - 34, by - 34), 'B', h2, ROUTE_B, 'ra')

    # Objects.
    def dot(x, z, r, fill, outline=INK):
        px, py = plan(x, z)
        draw.ellipse([px - r, py - r, px + r, py + r], fill=fill, outline=outline, width=2)
        return px, py

    px, py = dot(lx, lz, 9, GREEN)
    label(draw, (px - 14, py), 'hero lamp', small, INK, 'rm')
    for x, z in ((1.6, -2.4), (2.2, -2.6)):
        dot(x, z, 7, (60, 60, 58))
    ux, uy = plan(1.9, -2.5)
    draw.ellipse([ux - 26, uy - 26, ux + 26, uy + 26], outline=BLUE, width=3)
    lx_, ly_ = plan(5.0, 1.9)
    draw.line([(ux + 18, uy + 18), (lx_ - 4, ly_)], fill=INK, width=1)
    label(draw, (lx_, ly_), 'pair + umbrella', small, INK, 'lm', FACADE)
    cx, cy = dot(3.2, -0.6, 6, (60, 60, 58))
    label(draw, (cx + 2, cy + 10), 'cropped passerby', tiny, MUTED, 'ma')
    gx, gy = dot(-4.2, 11, 6, GREEN)
    label(draw, (gx - 10, gy), 'secondary lamp', tiny, MUTED, 'rm')
    for x, z in ((-1.0, 13.5), (0.2, 14.6)):
        dot(x, z, 4, (90, 90, 86))
    label(draw, plan(1.0, 14.8), 'walkers', tiny, MUTED)
    kx, ky = plan(-20, -10)
    draw.rectangle([kx - 22, ky - 10, kx + 22, ky + 10], fill=(80, 70, 60), outline=INK)
    label(draw, (kx, ky + 16), 'carriage', small, INK, 'ma')
    sx_, sy_ = plan(sx, sz)
    draw.polygon([(sx_, sy_ - 16), (sx_ - 11, sy_ + 10), (sx_ + 11, sy_ + 10)], fill=INK)
    label(draw, (sx_ - 16, sy_ + 6), 'spawn (0, 0), eye 1.7 m', small, INK, 'ra')

    # Block names.
    label(draw, plan(wx, wz - 7), 'WEDGE', h2, INK, 'mm', STONE)
    label(draw, (plan(wx, wz)[0], plan(wx, wz)[1] + 14), 'near nose (%g, %g)' % (wx, wz), small, INK, 'ma')
    label(draw, plan(-30, -2), 'west façades', small, INK, 'mm', FACADE)
    label(draw, plan(6.6, -4.6), 'russet/green\ncorner shop', tiny, PAPER, 'mm', SHOP)
    label(draw, plan(10, 9), 'contiguous\nsouthern front', small, INK, 'mm', FACADE)
    label(draw, plan(12, -30), 'distant\nright block', small, INK, 'mm', FACADE)
    label(draw, plan(11, -13), 'cross street', small, MUTED, 'mm', ROAD)
    label(draw, plan(-17, -40), 'left receding road', small, MUTED, 'mm', ROAD)
    label(draw, plan(5, -48), 'right receding road', small, MUTED, 'mm', ROAD)
    label(draw, plan(-14, 6), 'wet street', body, MUTED, 'mm', ROAD)
    label(draw, plan(1.6, 9), 'sidewalk', small, MUTED, 'mm', SIDEWALK)
    label(draw, plan(-2.6, 15.5), 'curb', small, MUTED, 'mm', SIDEWALK)

    # Built-world overlay.
    overlay_note = None
    if world_json:
        data = json.loads(Path(world_json).read_text(encoding='utf-8'))
        reading = (data.get('directions') or {}).get('front', {}).get('reading') or data.get('start_reading') or {}
        marks = reading.get('landmarks') or []
        for mark in marks:
            x, _, z = mark['world']
            px, py = plan(x, z)
            draw.line([px - 10, py - 10, px + 10, py + 10], fill=CLARET, width=3)
            draw.line([px - 10, py + 10, px + 10, py - 10], fill=CLARET, width=3)
            label(draw, (px + 12, py - 12), 'built: ' + mark['name'], tiny, CLARET)
        overlay_note = 'Crosses: landmark positions read from the running world (%s).' % Path(world_json).name

    # Frame, axes and compass.
    draw.rectangle([plan(-32, -54), plan(16, 18)], outline=INK, width=2)
    for x in range(-30, 17, 10):
        label(draw, (plan(x, 18)[0], plan(x, 18)[1] + 8), '%+d' % x if x else '0', tiny, MUTED, 'ma')
    for z in range(-50, 19, 10):
        label(draw, (plan(-32, z)[0] - 8, plan(-32, z)[1]), '%+d' % z if z else '0', tiny, MUTED, 'rm')
    label(draw, (plan(-8, 18)[0], plan(-8, 18)[1] + 30), 'x metres (+X right / east)', tiny, MUTED, 'ma')
    fx, fy = plan(-8, -54)
    arrow(draw, (fx, fy + 2), (fx, fy - 46), INK, width=3, head=14)
    label(draw, (fx + 12, fy - 46), 'FRONT  −Z  (painting view, north on this drawing)', small, INK)

    # Title and legend.
    draw.text((90, 40), 'Paris Street; Rainy Day: overhead design plan', font=title, fill=INK)
    draw.text((90, 96), 'Drawn from the frozen references/paris/overhead.txt. Schematic, camera-relative metres '
              'before fitting.', font=body, fill=MUTED)
    draw.text((90, 124), 'Imagined extension of the painting; not a survey of the real Paris intersection.',
              font=body, fill=MUTED)
    lx0 = 90 + 48 * 24 + 40
    y = 200
    draw.text((lx0, y), 'Stated in overhead.txt', font=h2, fill=INK)
    y += 36
    for line in ('spawn (%g, %g)' % stated['spawn'], 'wedge nose (%g, %g)' % stated['wedge'],
                 'hero lamp (%g, %g)' % stated['lamp'], 'pair front-right at 2–3 m',
                 'near wall along +X', 'curb passes beside the lamp'):
        draw.text((lx0, y), '· ' + line, font=small, fill=INK)
        y += 26
    y += 18
    draw.text((lx0, y), 'Routes (schematic)', font=h2, fill=INK)
    y += 36
    for colour, lines in ((ROUTE_A, ('A  cross the curb westward,', '    pass the lamp on its left,',
                                     '    approach the wedge nose (≥20 m)')),
                          (ROUTE_B, ('B  stay on the sidewalk, pass', '    beside the pair, get behind',
                                     '    the umbrella, turn south'))):
        dashed(draw, [(lx0, y + 10), (lx0 + 4, y + 10)], colour)
        for line in lines:
            draw.text((lx0 + 12, y), line, font=small, fill=colour)
            y += 24
        y += 10
    y += 14
    draw.text((lx0, y), 'Everything else', font=h2, fill=INK)
    y += 36
    for line in ('Block outlines, the shop, the', 'carriage, walkers and secondary', 'lamp are placed by reading the',
                 'ASCII plan. Preserve adjacencies,', 'not these exact distances.'):
        draw.text((lx0, y), line, font=small, fill=INK)
        y += 24
    if overlay_note:
        y += 16
        for line in (overlay_note[i:i + 34] for i in range(0, len(overlay_note), 34)):
            draw.text((lx0, y), line, font=tiny, fill=CLARET)
            y += 20
    footer = 'overhead.txt sha256 %s   ·   grid 5 m   ·   generated by tools/reference_graphics.py' % \
        sha256(REF / 'overhead.txt')[:16]
    draw.text((90, height - 50), footer, font=tiny, fill=MUTED)

    out.parent.mkdir(parents=True, exist_ok=True)
    image = image.quantize(colors=128, method=Image.MEDIANCUT, dither=Image.Dither.NONE)
    image.save(out, 'PNG', optimize=True)
    return {'file': str(out), 'size': list(image.size), 'stated': stated}


# ---------------------------------------------------------------- annotated anchors

def draw_anchors(out: Path) -> dict:
    meta = json.loads((REF / 'anchors.json').read_text(encoding='utf-8'))
    crop = meta['crop']
    digest = sha256(ORIGINAL)
    if digest != crop['sha256']:
        raise ValueError('public/art/paris/original.jpg does not match anchors.json sha256; '
                         'anchors were measured on a different file')
    painting = open_rgb(ORIGINAL)
    if list(painting.size) != list(crop['size']):
        raise ValueError('original size %s differs from anchors.json %s' % (painting.size, crop['size']))
    w, h = painting.size
    band = 220
    sheet = Image.new('RGB', (w, h + band), (30, 31, 26))
    sheet.paste(painting, (0, 0))
    draw = ImageDraw.Draw(sheet)
    face, small = font(30, 'bold'), font(20)

    for anchor in meta['anchors']:
        x, y = anchor['pixel']
        u, v = anchor['uv']
        if abs(x / w - u) > 0.001 or abs(y / h - v) > 0.001:
            raise ValueError('anchor %s pixel and uv disagree' % anchor['id'])
        for colour, width_ in (((255, 255, 255), 7), (CLARET, 3)):
            draw.ellipse([x - 22, y - 22, x + 22, y + 22], outline=colour, width=width_)
            draw.line([x - 38, y, x - 8, y], fill=colour, width=width_ - 2)
            draw.line([x + 8, y, x + 38, y], fill=colour, width=width_ - 2)
            draw.line([x, y - 38, x, y - 8], fill=colour, width=width_ - 2)
            draw.line([x, y + 8, x, y + 38], fill=colour, width=width_ - 2)
        text = '%s  (%d, %d)' % (anchor['id'], x, y)
        tw, th = text_size(draw, text, face)
        tx = x + 34 if x + 34 + tw + 16 < w else x - 34 - tw - 16
        ty = min(max(y - 54, 8), h + band - th - 24)
        if anchor['pixel'][1] > h - 60:  # bottom-row anchor: label inside the band, beside the marker
            ty = h + 18
        draw.rectangle([tx, ty, tx + tw + 16, ty + th + 14], fill=(255, 255, 255))
        draw.text((tx + 8, ty + 4), text, font=face, fill=CLARET)

    lines = [
        'Gustave Caillebotte, Paris Street; Rainy Day, 1877. Oil on canvas. Art Institute of Chicago,',
        'Charles H. and Mary F. S. Worcester Collection, 1964.336 (object %s). Public domain (CC0).' % crop['object'],
        'Anchors: references/paris/anchors.json, measured on this exact %dx%d JPEG,' % (w, h),
        'sha256 %s.' % digest,
        'Markers are annotation only; the painting is unaltered beneath them. Made by tools/reference_graphics.py.',
    ]
    for i, line in enumerate(lines):
        draw.text((24, h + 74 + i * 27), line, font=small, fill=(235, 230, 218))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, 'JPEG', quality=88, optimize=True, progressive=True)
    return {'file': str(out), 'size': list(sheet.size), 'original_sha256': digest}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--out-dir', type=Path, default=REF)
    parser.add_argument('--world-json', type=Path, help='capture.json from tools/capture/capture.py')
    args = parser.parse_args(argv)
    frozen = [REF / name for name in ('overhead.txt', 'anchors.json')] + [ORIGINAL]
    before = {path: sha256(path) for path in frozen}
    try:
        results = [draw_overhead(args.out_dir / 'overhead.png', args.world_json),
                   draw_anchors(args.out_dir / 'anchors.jpg')]
    except (OSError, ValueError, KeyError) as exc:
        print('reference_graphics: ' + str(exc), file=sys.stderr)
        return 1
    assert all(sha256(path) == digest for path, digest in before.items()), 'frozen input changed'
    print(json.dumps(results, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
