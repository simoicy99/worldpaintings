#!/usr/bin/env python3
"""Turn an artist world's as-built layout into its capture plan and overhead map.

    python3 tools/atelier_plan.py WORLD_ID [WORLD_ID ...] [--root DIR] [--force] [--check]

Reads references/<id>/layout.json (contract: title, bounds, painter, key, features, routes, sky_mode, map_note),
references/<id>/source.json and references/<id>/anchors.json. Every value is validated first; a world with any
problem writes nothing. Writes, per world:

    tools/capture/<id>.json         declarative plan for tools/capture/capture.py (walk_to / face_toward steps)
    references/<id>/overhead.png    plan view drawn from the same layout (Pillow only)
    references/<id>/overhead.txt    the same plan as text

Nothing here marks evidence inspected or passed, and nothing is asserted about walls: with no obstacle polygons
the map shows only the points and paths the artist marked, and says so. The routes are only as walkable as the
artist's waypoints; the capture run measures that.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
MARK = 'tools/atelier_plan.py'
SKY_MODES = ('outdoor', 'interior', 'canopy')
ID_RE = re.compile(r'[a-z0-9]+(-[a-z0-9]+)*')
WALK_SPEED = 2.7
TOUCH_DEG_PER_PX = 180 / 500  # src/controls.ts TOUCH_LOOK_RADIANS_PER_PX
DRAG_PX = -140
END_RADIUS_M = 0.6  # walk_to tolerance is 0.2 m; the region also forgives one correction
ROUTE_WARN_M = 15.0  # composition guideline only; long authentic walks (a staircase to a parapet) are valid
PIN_THRESHOLD = 9  # more features than this are drawn as numbered pins with a key
PALETTE = [(213, 94, 0), (0, 114, 178), (0, 158, 115), (204, 121, 167), (230, 159, 0), (86, 120, 40)]
INK, MUTED, GRID, PAPER = (30, 30, 30), (110, 110, 110), (222, 222, 222), (252, 251, 248)


class PlanError(Exception):
    pass


# ---------------------------------------------------------------- reading and validation

def nums(value, n):
    return (isinstance(value, list) and len(value) == n and
            all(isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) for x in value))


def read_json(path, problems):
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError:
        problems.append('missing %s' % path)
    except ValueError as exc:
        problems.append('%s is not valid JSON: %s' % (path, exc))
    else:
        if isinstance(data, dict):
            return data
        problems.append('%s must hold a JSON object' % path)
    return None


POINT_EPS = 0.01  # metres: a leading waypoint this close to layout.painter is the redundant start point


def travel_points(painter, waypoints):
    """Waypoints to walk: drops one optional leading point equal to the painter (the polyline convention)."""
    if painter and waypoints and math.dist(waypoints[0], painter) <= POINT_EPS:
        return list(waypoints[1:])
    return list(waypoints)


def normalized(layout):
    """Copy of the layout whose routes hold only travelled points; the artist's data is never mutated."""
    out = json.loads(json.dumps(layout))
    for route in out['routes']:
        route['waypoints'] = travel_points(out['painter'], route['waypoints'])
    return out


def route_length(start, waypoints):
    pts = [start] + waypoints
    return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def check_layout(layout, problems, warnings):
    """Contract checks. Returns nothing; appends to problems/warnings."""
    if not isinstance(layout.get('title'), str) or not layout['title'].strip():
        problems.append('layout.title must be a non-empty string')
    for key in ('key', 'map_note'):
        if not isinstance(layout.get(key), str) or not layout[key].strip():
            problems.append('layout.%s must be a non-empty string' % key)
    if layout.get('sky_mode') not in SKY_MODES:
        problems.append('layout.sky_mode must be one of %s, got %r' % (', '.join(SKY_MODES), layout.get('sky_mode')))
    bounds = layout.get('bounds')
    inside = None
    if not nums(bounds, 4) or not (bounds[0] < bounds[2] and bounds[1] < bounds[3]):
        problems.append('layout.bounds must be [minX, minZ, maxX, maxZ] metres with min < max')
    else:
        inside = lambda p: bounds[0] <= p[0] <= bounds[2] and bounds[1] <= p[1] <= bounds[3]  # noqa: E731
        if max(bounds[2] - bounds[0], bounds[3] - bounds[1]) > 400:
            problems.append('layout.bounds are over 400 m wide; type the actual world dimensions in metres')
    painter = layout.get('painter')
    if not nums(painter, 2):
        problems.append('layout.painter must be [x, z]')
        painter = None
    elif inside and not inside(painter):
        problems.append('layout.painter %s lies outside bounds' % painter)
    features, fids = layout.get('features'), {}
    if not isinstance(features, list) or len(features) < 3:
        problems.append('layout.features needs at least 3 named physical features')
        features = []
    for f in features:
        fid = f.get('id') if isinstance(f, dict) else None
        if not isinstance(fid, str) or not ID_RE.fullmatch(fid) or fid in fids:
            problems.append('feature ids must be unique simple lowercase names: %r' % (fid,))
            continue
        fids[fid] = f
        if not isinstance(f.get('label'), str) or not f['label'].strip():
            problems.append('feature %s needs a label' % fid)
        if not nums(f.get('at'), 2):
            problems.append('feature %s needs at [x, z]' % fid)
        elif inside and not inside(f['at']):
            problems.append('feature %s at %s lies outside bounds' % (fid, f['at']))
        r = f.get('radius')
        if r is not None and not (isinstance(r, (int, float)) and not isinstance(r, bool) and 0 < r <= 200):
            problems.append('feature %s radius must be metres > 0' % fid)
    routes = layout.get('routes')
    if not isinstance(routes, list) or len(routes) < 2:
        problems.append('layout.routes needs at least two routes')
        routes = []
    seen, ends = set(), []
    for route in routes:
        rid = route.get('id') if isinstance(route, dict) else None
        if not isinstance(rid, str) or not ID_RE.fullmatch(rid) or rid in seen:
            problems.append('route ids must be unique simple lowercase names: %r' % (rid,))
            continue
        seen.add(rid)
        if not isinstance(route.get('purpose'), str) or not route['purpose'].strip():
            problems.append('route %s needs a purpose' % rid)
        raw = route.get('waypoints')
        if not isinstance(raw, list) or not all(nums(w, 2) for w in raw):
            problems.append('route %s waypoints must be [x, z] points' % rid)
            continue
        wps = travel_points(painter, raw)
        if not 1 <= len(wps) <= 6:
            problems.append('route %s needs 1 to 6 travelled points (fewer than seven), not counting an optional '
                            'leading point equal to the painter; it has %d' % (rid, len(wps)))
            continue
        for i in range(len(wps)):
            for j in range(i + 1, len(wps)):
                if math.dist(wps[i], wps[j]) <= POINT_EPS:
                    problems.append('route %s repeats the point %s' % (rid, wps[i]))
        if inside:
            for w in wps:
                if not inside(w):
                    problems.append('route %s waypoint %s lies outside bounds' % (rid, w))
        if not nums(route.get('lookAt'), 3):
            problems.append('route %s lookAt must be [x, y, z]' % rid)
        # lookAt only needs to be finite: at genuine distance scale the view may end on the map and face a
        # horizon target beyond it. Painter, waypoints and features stay bounds-checked.
        target = route.get('target')
        if not isinstance(target, str) or not target.strip():
            problems.append('route %s needs a target (the named subject or structure it finishes on)' % rid)
        elif target not in fids and target not in [f.get('label') for f in fids.values()]:
            problems.append('route %s target %r is not a feature id or label' % (rid, target))
        if painter:
            pts = [painter] + wps
            for a, b in zip(pts, pts[1:]):
                if math.dist(a, b) < 0.3:
                    problems.append('route %s has two points %s and %s under 0.3 m apart' % (rid, a, b))
            length = route_length(painter, wps)
            if not math.isfinite(length) or length <= 0:
                problems.append('route %s has no positive finite walking length' % rid)
            elif length > ROUTE_WARN_M:
                warnings.append('route %s is %.1f m long (composition guideline: under %g m; not an error)' % (
                    rid, length, ROUTE_WARN_M))
            if math.dist(wps[-1], painter) < 0.5:
                problems.append('route %s ends at the painter position; it must travel somewhere' % rid)
        ends.append((rid, wps[-1]))
    for i, (a, pa) in enumerate(ends):
        for b, pb in ends[i + 1:]:
            if math.dist(pa, pb) < 2 * END_RADIUS_M + 0.2:
                problems.append('routes %s and %s end %.2f m apart; their end regions (radius %g m) would overlap' % (
                    a, b, math.dist(pa, pb), END_RADIUS_M))
    uc = layout.get('upper_connection')
    if uc is not None:
        if layout.get('sky_mode') != 'canopy':
            warnings.append('upper_connection is only used by canopy worlds; ignored')
        elif not (isinstance(uc, dict) and nums([uc.get('yaw_offset'), uc.get('pitch')], 2)
                  and 10 <= uc['pitch'] <= 80):
            problems.append('upper_connection must be {"yaw_offset": degrees, "pitch": 10..80}')


def check_source(world, source, anchors, size_hint, problems):
    for key in ('title', 'museum', 'accession'):
        if not isinstance(source.get(key), str) or not source[key].strip():
            problems.append('source.json needs %s' % key)
    size = source.get('size')
    if not (nums(size, 2) and all(isinstance(v, int) and v > 0 for v in size)):
        problems.append('source.json size must be [width, height] integer pixels')
        return
    crop = (anchors.get('crop') or {}).get('size') if isinstance(anchors.get('crop'), dict) else None
    if crop != size:
        problems.append('anchors.json crop.size %r differs from source.json size %r' % (crop, size))
    items = anchors.get('anchors')
    if not isinstance(items, list) or not items:
        problems.append('anchors.json needs a non-empty anchors list')
        return
    ids = set()
    for a in items:
        aid = a.get('id') if isinstance(a, dict) else None
        if not isinstance(aid, str) or aid in ids:
            problems.append('anchor ids must be unique strings: %r' % (aid,))
            continue
        ids.add(aid)
        px, uv = a.get('pixel'), a.get('uv')
        if not (nums(px, 2) and 0 <= px[0] <= size[0] and 0 <= px[1] <= size[1]):
            problems.append('anchor %s pixel %r is outside the %dx%d painting' % (aid, px, size[0], size[1]))
        elif nums(uv, 2) and (abs(uv[0] - px[0] / size[0]) > 0.002 or abs(uv[1] - px[1] / size[1]) > 0.002):
            problems.append('anchor %s uv %r disagrees with its pixel %r' % (aid, uv, px))
        elif not nums(uv, 2):
            problems.append('anchor %s needs uv [u, v]' % aid)


# ---------------------------------------------------------------- the capture plan

def pad_vector(painter, target, speed=0.85):
    """Pad vector [x, y] (up is [0, -1]) that heads from painter toward target when the view faces -Z."""
    dx, dz = target[0] - painter[0], target[1] - painter[1]
    d = math.hypot(dx, dz)
    return [round(speed * dx / d, 3), round(speed * dz / d, 3)]  # forward is -Z, and pad up is -y: y = dz/d


def rotate_pad(vec, yaw_change_deg):
    """Pad vector for the same world direction after the view yawed by yaw_change_deg (positive = left)."""
    c, n = math.cos(math.radians(yaw_change_deg)), math.sin(math.radians(yaw_change_deg))
    x, y = vec
    return [round(x * c - y * n, 3), round(y * c + x * n, 3)]


def build_plan(world, layout, source):
    layout = normalized(layout)
    painter = layout['painter']
    mode = layout['sky_mode']
    directions = [
        {'view': 'front', 'yaw_offset': 0, 'pitch': 'start'},
        {'view': 'left', 'yaw_offset': 90, 'pitch': 'start'},
        {'view': 'right', 'yaw_offset': -90, 'pitch': 'start'},
        {'view': 'back', 'yaw_offset': 180, 'pitch': 'start'},
        {'view': 'up', 'yaw_offset': 0, 'pitch': 62},
    ]
    notes = []
    if mode in ('outdoor', 'canopy'):
        directions.append({'view': 'zenith', 'yaw_offset': 0, 'pitch': 84})
    if mode == 'canopy':
        uc = layout.get('upper_connection')
        if uc:
            directions.append({'view': 'upper-connection', 'yaw_offset': uc['yaw_offset'], 'pitch': uc['pitch']})
            notes.append('upper-connection angle declared by the artist in layout.upper_connection')
        else:
            directions.append({'view': 'upper-connection', 'yaw_offset': 60, 'pitch': 40})
            notes.append('upper-connection is the engineer default (side yaw 60, pitch 40), not an artist-declared '
                         'angle: look at the render and add layout.upper_connection if it misses the join')
    routes, est = [], []  # est: planned seconds per route (matches the runner's own estimate)
    for index, route in enumerate(layout['routes']):
        wps = route['waypoints']
        steps = [{'walk_to': [round(x, 3), round(z, 3)]} for x, z in wps]
        steps.append({'face_toward': list(route['lookAt'])})
        steps += [{'wait': 500}, {'snapshot': '%s-view' % route['id']}, {'wait': 300}]
        routes.append({
            'id': 'route-%d-%s' % (index + 1, route['id']) if not route['id'].startswith('route-') else route['id'],
            'purpose': route['purpose'],
            'target': route['target'],
            'start_xz': [round(painter[0], 3), round(painter[1], 3)],
            'end_region': {'centre': [round(wps[-1][0], 3), round(wps[-1][1], 3)], 'radius': END_RADIUS_M},
            'steps': steps,
        })
        est.append(route_length(painter, wps) / (WALK_SPEED * 0.9) + 1.5 * (len(wps) + 1) + 1.1)
    # Phone: the pad holds toward the first leg of route 1 for a genuine displacement, then a one-finger drag
    # turns the view, then pad and second finger together. Travel is kept to ~90% of that first leg.
    first = layout['routes'][0]['waypoints'][0]
    leg = math.dist(painter, first)
    vec = pad_vector(painter, first)
    speed = math.hypot(*vec) * WALK_SPEED
    budget = max(0.9, 0.9 * leg)  # metres of pad travel; a very short leg still moves about a metre
    joystick_ms = int(max(500, min(1800, 0.55 * budget / speed * 1000)))
    together_ms = int(max(500, min(1400, 0.45 * budget / speed * 1000)))
    # The drag turns the view by dx * 0.36 deg (about -50 deg, to the right) before the held pad starts again, and
    # the second finger then drags back the other way. Half the turn centres the heading on the first leg.
    together = rotate_pad(vec, DRAG_PX * TOUCH_DEG_PER_PX / 2)
    plan = {
        '_generated_by': MARK,
        '_about': 'Generated from references/%s/layout.json. Routes use walk_to and face_toward: closed-loop real '
                  'keyboard and pointer input, never a teleport. Run with --size native for the painting\'s own '
                  'pixel size. Mobile pad vectors are aimed at the artist-marked first waypoint and are unverified '
                  'until the capture run reads the camera. %s' % (world, ' '.join(notes)),
        'world': world,
        'original': 'public/art/%s/original.jpg' % world,
        'anchors': 'references/%s/anchors.json' % world,
        'sky_mode': mode,
        'comparison_title': source.get('comparison_title') or source.get('title'),
        'settle_ms': 700,
        'limits': {'max_route_seconds': 40, 'max_walk_video_seconds': 80, 'max_mobile_video_seconds': 40,
                   'obstruction_ratio': 0.35},
        'directions': directions,
        'routes': routes,
        'mobile': {'viewport': [390, 844], 'device_scale_factor': 3, 'screenshot_scale': 'device',
                   'joystick_vector': vec, 'joystick_ms': joystick_ms,
                   'drag_px': [DRAG_PX, 0], 'drag_ms': 700,
                   'together_vector': together, 'together_ms': together_ms},
    }
    # Time limits follow the real walk length (with 25% slack for corrections), never below the defaults.
    plan['limits']['max_route_seconds'] = int(max(40, math.ceil(max(est) * 1.25)))
    plan['limits']['max_walk_video_seconds'] = int(max(80, math.ceil(sum(e + 0.7 + 2 for e in est) * 1.25 + 5)))

    return plan


# ---------------------------------------------------------------- overhead drawing

def load_font(size, bold=False):
    from PIL import ImageFont
    names = ['/System/Library/Fonts/Helvetica.ttc', '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
             if bold else '/System/Library/Fonts/Supplemental/Arial.ttf',
             '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else
             '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVuSans.ttf']
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size)
    except TypeError:  # Pillow < 10.1
        return ImageFont.load_default()


def nice_step(span_m, plot_px, min_px=64):
    for step in (0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100):
        if step * plot_px / span_m >= min_px:
            return step
    return 200


def wrap(draw, text, font, width):
    lines, line = [], ''
    for word in text.split():
        trial = (line + ' ' + word).strip()
        if draw.textlength(trial, font=font) <= width or not line:
            line = trial
        else:
            lines.append(line)
            line = word
    return lines + ([line] if line else [])


class Placer:
    """Greedy label placement: first candidate position that overlaps nothing already placed."""

    def __init__(self, area):
        self.area, self.rects, self.misses = area, [], []

    def add(self, rect):
        self.rects.append(rect)

    def free(self, r):
        a = self.area
        if r[0] < a[0] or r[1] < a[1] or r[2] > a[2] or r[3] > a[3]:
            return False
        return all(r[2] <= q[0] or r[0] >= q[2] or r[3] <= q[1] or r[1] >= q[3] for q in self.rects)

    def place(self, draw, text, font, anchor, gap=10, name=None):
        w = draw.textlength(text, font=font)
        h = font.size + 4 if hasattr(font, 'size') else 16
        x, y = anchor
        cands = []
        for ring in (gap, gap + 18, gap + 38, gap + 64, gap + 96):
            cands += [(x + ring, y - h / 2), (x - ring - w, y - h / 2), (x - w / 2, y - ring - h),
                      (x - w / 2, y + ring), (x + ring, y - ring - h), (x - ring - w, y - ring - h),
                      (x + ring, y + ring), (x - ring - w, y + ring)]
        for cx, cy in cands:
            r = (cx - 2, cy - 1, cx + w + 2, cy + h + 1)
            if self.free(r):
                self.add(r)
                draw.text((cx, cy), text, font=font, fill=INK)
                return r
        self.misses.append(name or text)
        cx, cy = cands[0]
        draw.text((cx, cy), text, font=font, fill=INK)
        return None


def arrow(draw, a, b, color, width=4, head=14):
    draw.line([a, b], fill=color, width=width)
    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    p = [b, (b[0] - head * math.cos(ang - 0.45), b[1] - head * math.sin(ang - 0.45)),
         (b[0] - head * math.cos(ang + 0.45), b[1] - head * math.sin(ang + 0.45))]
    draw.polygon(p, fill=color)


def dashed(draw, a, b, color, width=2, dash=9, gap=7):
    d = math.dist(a, b)
    if d == 0:
        return
    ux, uy = (b[0] - a[0]) / d, (b[1] - a[1]) / d
    t = 0.0
    while t < d:
        e = min(d, t + dash)
        draw.line([(a[0] + ux * t, a[1] + uy * t), (a[0] + ux * e, a[1] + uy * e)], fill=color, width=width)
        t += dash + gap


def exact_g(v):
    """%g when it round-trips (so existing text is unchanged), otherwise the exact repr."""
    return '%g' % v if float('%g' % v) == v else repr(v)


def look_on_map(bounds, look):
    return bounds[0] <= look[0] <= bounds[2] and bounds[1] <= look[2] <= bounds[3]


def clip_to_rect(a, b, rect):
    """Shorten segment a->b so that b stays inside rect (a is inside)."""
    t = 1.0
    for axis, lo, hi in ((0, rect[0], rect[2]), (1, rect[1], rect[3])):
        d = b[axis] - a[axis]
        if d > 0 and b[axis] > hi:
            t = min(t, (hi - a[axis]) / d)
        elif d < 0 and b[axis] < lo:
            t = min(t, (lo - a[axis]) / d)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def chart_title(title):
    """Title for the sheet: no em or en dash, and no trailing 'as-built' (the sheet says it once itself)."""
    t = re.sub(r'\s*[—–]\s*', ': ' if ':' not in title else ', ', title, count=1)
    t = re.sub(r'\s*[—–]\s*', ', ', t)
    t = re.sub(r'[,:\s-]*as[- ]built( plan)?\s*$', '', t, flags=re.I).strip(' ,:-')
    return t or title


def feature_name(f):
    """Short visual name for a sparse map: the label when brief, else the id."""
    return f['label'] if len(f['label']) <= 22 else f['id']


def box_label(d, placer, text, font, anchor, border, name, rings=(14, 34, 60, 92, 130, 180)):
    """Boxed tag near anchor with a leader line when it had to move away; never overlaps what is placed."""
    w = d.textlength(text, font=font) + 12
    h = (font.size if hasattr(font, 'size') else 14) + 10
    x, y = anchor
    cands = []
    for ring in rings:
        cands += [(x + ring, y - h / 2), (x - ring - w, y - h / 2), (x - w / 2, y - ring - h), (x - w / 2, y + ring),
                  (x + ring, y - ring - h), (x - ring - w, y - ring - h), (x + ring, y + ring), (x - ring - w, y + ring)]
    pick = next(((cx, cy, ring) for (cx, cy), ring in zip(cands, [r for r in rings for _ in range(8)])
                 if placer.free((cx - 1, cy - 1, cx + w + 1, cy + h + 1))), None)
    if pick is None:
        placer.misses.append(name)
        pick = (*cands[0], rings[0])
    cx, cy, ring = pick
    if ring > rings[0] + 20:
        ex = min(max(x, cx), cx + w)
        ey = min(max(y, cy), cy + h)
        d.line([(ex, ey), (x, y)], fill=border, width=2)
    d.rectangle([cx, cy, cx + w, cy + h], fill=(255, 255, 255), outline=border, width=2)
    d.text((cx + 6, cy + 4), text, font=font, fill=INK)
    placer.add((cx - 1, cy - 1, cx + w + 1, cy + h + 1))


def pin(d, centre, number, font, fill=(60, 60, 60)):
    t = str(number)
    w = max(24, d.textlength(t, font=font) + 12)
    r = (centre[0] - w / 2, centre[1] - 11, centre[0] + w / 2, centre[1] + 11)
    d.rounded_rectangle(r, radius=6, fill=fill, outline=(255, 255, 255), width=2)
    d.text((centre[0] - d.textlength(t, font=font) / 2, centre[1] - (font.size if hasattr(font, 'size') else 14) / 2 - 1),
           t, font=font, fill=(255, 255, 255))
    return r


def draw_overhead(world, layout, out_png, pins=None):
    """Sparse layouts keep natural name labels. Dense ones (or any whose labels would not fit) switch to numbered
    pins with the key below the map. Returns {'size', 'mode', 'unplaced_labels'}."""
    layout = normalized(layout)
    if pins is None:
        pins = len(layout['features']) > PIN_THRESHOLD
    res = _render(world, layout, out_png, pins)
    if not pins and res['unplaced_labels']:
        res = _render(world, layout, out_png, True)
    return res


def _render(world, layout, out_png, pins):
    from PIL import Image, ImageDraw
    minx, minz, maxx, maxz = layout['bounds']
    w_m, h_m = maxx - minx, maxz - minz
    margin_l, margin_t, margin_b, plot_max_w, plot_max_h = 120, 130, 90, 1150, 1000
    scale = min(plot_max_w / w_m, plot_max_h / h_m)
    pw, ph = w_m * scale, h_m * scale
    legend_w = 560
    W = int(margin_l + pw + 50 + legend_w + 40)
    f_title, f_head, f_body, f_small = load_font(34, True), load_font(22, True), load_font(19), load_font(16)
    f_pin, f_tag = load_font(14, True), load_font(17, True)
    probe = ImageDraw.Draw(Image.new('RGB', (4, 4)))
    painter, routes, features = layout['painter'], layout['routes'], layout['features']
    lx = margin_l + pw + 50

    def px(p):
        return (margin_l + (p[0] - minx) * scale, margin_t + (p[1] - minz) * scale)

    # ---- text blocks measured first so the sheet is tall enough
    blocks = []
    for i, r in enumerate(routes):
        length = route_length(painter, r['waypoints'])
        blocks.append((PALETTE[i % len(PALETTE)], 'Route %d: %s  (%.1f m, %d waypoints)' % (i + 1, r['id'], length, len(r['waypoints'])),
                       wrap(probe, r['purpose'] + '  Ends facing: ' + r['target'], f_small, legend_w - 20)))
    notes = [('Key', layout['key']), ('Note', layout['map_note']),
             ('Obstacles', 'No obstacle polygons are drawn. This map shows only the points and paths the artist '
                           'marked; nothing here claims the floor between them is clear.')]
    names = {f['id']: i + 1 for i, f in enumerate(features)}
    if not pins:
        long_feats = [f for f in features if feature_name(f) != f['label']]
        if long_feats:
            notes.append(('Features (map shows the id)', '; '.join('%s = %s' % (f['id'], f['label']) for f in long_feats)))
    legend_h = 380 + sum(30 + 22 * len(b[2]) for b in blocks) + sum(
        34 + 21 * len(wrap(probe, t, f_small, legend_w)) for _, t in notes)
    key_top = margin_t + ph + margin_b
    key_cols, key_h, key_lines = 3, 0, []
    if pins:
        col_w = (W - margin_l - 40) / key_cols
        for i, f in enumerate(features, 1):
            key_lines.append((i, f, wrap(probe, '%s (%g, %g)' % (f['label'], f['at'][0], f['at'][1]), f_small, col_w - 62)))
        per_col = math.ceil(len(key_lines) / key_cols)
        col_heights = [sum(max(1, len(l[2])) * 20 + 10 for l in key_lines[c * per_col:(c + 1) * per_col])
                       for c in range(key_cols)]
        key_h = 50 + max(col_heights)
    H = int(max(key_top + key_h + 30, margin_t + legend_h + 40))
    img = Image.new('RGB', (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.text((margin_l, 28), chart_title(layout['title']), font=f_title, fill=INK)
    d.text((margin_l, 76), 'As-built overhead plan of world %s. Metres. +X right, -Z ahead (up). Bounds [%g, %g] to '
           '[%g, %g] = %.1f x %.1f m. Sky: %s.' % (world, minx, minz, maxx, maxz, w_m, h_m, layout['sky_mode']),
           font=f_body, fill=MUTED)
    plot = (margin_l, margin_t, margin_l + pw, margin_t + ph)
    d.rectangle(plot, fill=(255, 255, 255))
    ticks = []
    sx, sz = nice_step(w_m, pw), nice_step(h_m, ph, 48)
    x = math.ceil(minx / sx) * sx
    while x <= maxx + 1e-9:
        X = px((x, minz))[0]
        d.line([(X, plot[1]), (X, plot[3])], fill=GRID if abs(x) > 1e-9 else (170, 170, 170), width=1)
        t = '%g' % round(x, 3)
        ticks.append(((X - d.textlength(t, font=f_small) / 2, plot[3] + 8), t))
        x += sx
    z = math.ceil(minz / sz) * sz
    while z <= maxz + 1e-9:
        Y = px((minx, z))[1]
        d.line([(plot[0], Y), (plot[2], Y)], fill=GRID if abs(z) > 1e-9 else (170, 170, 170), width=1)
        t = '%g' % round(z, 3)
        ticks.append(((plot[0] - 10 - d.textlength(t, font=f_small), Y - 9), t))
        z += sz
    placer = Placer((plot[0] + 4, plot[1] + 4, plot[2] - 4, plot[3] - 4))

    # ---- footprints at true centre and radius
    feat_px = []
    for f in features:
        c = px(f['at'])
        rad = max(5, f.get('radius', 0) * scale)
        feat_px.append((f, c, rad))
        d.ellipse([c[0] - rad, c[1] - rad, c[0] + rad, c[1] + rad], fill=(228, 226, 218), outline=(120, 118, 108), width=2)
        d.ellipse([c[0] - 2.5, c[1] - 2.5, c[0] + 2.5, c[1] + 2.5], fill=(90, 88, 80))

    # ---- routes
    P = px(painter)
    off_tips = {}
    for i, r in enumerate(routes):
        col = PALETTE[i % len(PALETTE)]
        pts = [P] + [px(wp) for wp in r['waypoints']]
        for a, b in zip(pts, pts[1:]):
            d.line([a, b], fill=col, width=5)
        for a, b in zip(pts, pts[1:]):
            L = math.dist(a, b)
            if L > 60:
                m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
                arrow(d, (m[0] - u[0] * 12, m[1] - u[1] * 12), (m[0] + u[0] * 14, m[1] + u[1] * 14), col, 5, 17)
        end = pts[-1]
        look = px([r['lookAt'][0], r['lookAt'][2]])
        if look_on_map(layout['bounds'], r['lookAt']):
            if math.dist(end, look) > 24:
                dashed(d, end, look, col, 3)
                arrow(d, end, look, col, 3, 12)
                d.ellipse([look[0] - 5, look[1] - 5, look[0] + 5, look[1] + 5], outline=col, width=3)
        else:  # off-map: direction only. Dotted shaft, big filled head at the edge, no ring (no true point here)
            tip = clip_to_rect(end, look, (plot[0] + 8, plot[1] + 8, plot[2] - 8, plot[3] - 8))
            dashed(d, end, tip, col, 3, dash=3, gap=6)
            arrow(d, end, tip, col, 3, 22)
            off_tips[r['id']] = tip
    for i, r in enumerate(routes):
        col = PALETTE[i % len(PALETTE)]
        for n, wp in enumerate(r['waypoints'], 1):
            c = px(wp)
            d.ellipse([c[0] - 12, c[1] - 12, c[0] + 12, c[1] + 12], fill=col, outline=(255, 255, 255), width=2)
            t = '%d' % n
            d.text((c[0] - d.textlength(t, font=f_small) / 2, c[1] - 9), t, font=f_small, fill=(255, 255, 255))
            if n == len(r['waypoints']):
                d.rectangle([c[0] - 16, c[1] - 16, c[0] + 16, c[1] + 16], outline=col, width=3)
    d.polygon([(P[0], P[1] - 15), (P[0] - 13, P[1] + 11), (P[0] + 13, P[1] + 11)], fill=INK, outline=(255, 255, 255))
    arrow(d, (P[0], P[1] - 15), (P[0], P[1] - 62), INK, 5, 18)

    # ---- reserve space for what is already drawn
    placer.add((P[0] - 18, P[1] - 66, P[0] + 18, P[1] + 18))
    for r in routes:
        pts = [P] + [px(wp) for wp in r['waypoints']]
        for a, b in zip(pts, pts[1:]):
            n = max(1, int(math.dist(a, b) / 6))
            for k in range(n + 1):
                q = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
                placer.add((q[0] - 9, q[1] - 9, q[0] + 9, q[1] + 9))
        look, end = px([r['lookAt'][0], r['lookAt'][2]]), pts[-1]
        if r['id'] in off_tips:
            look = off_tips[r['id']]
        if math.dist(end, look) < 400:
            for k in range(1, 9):
                q = (end[0] + (look[0] - end[0]) * k / 8, end[1] + (look[1] - end[1]) * k / 8)
                placer.add((q[0] - 4, q[1] - 4, q[0] + 4, q[1] + 4))
    if not pins:
        for f, c, rad in feat_px:
            placer.add((c[0] - rad, c[1] - rad, c[0] + rad, c[1] + rad))

    # ---- features: pins (true centre, or displaced with a leader) or natural names
    if pins:
        spots = []
        for f, c, rad in feat_px:
            w = max(24, probe.textlength(str(names[f['id']]), font=f_pin) + 12)
            cands = [(c, 0)]
            for ring in (22, 34, 48, 64, 84, 110, 140):
                for k in range(16):
                    a = 2 * math.pi * k / 16 + ring * 0.07
                    cands.append(((c[0] + ring * math.cos(a), c[1] + ring * math.sin(a)), ring))
            chosen = None
            for (cx, cy), ring in cands:
                rect = (cx - w / 2 - 2, cy - 13, cx + w / 2 + 2, cy + 13)
                if placer.free(rect):
                    chosen = ((cx, cy), ring, rect)
                    break
            if chosen is None:
                placer.misses.append(f['id'])
                chosen = (c, 0, (c[0] - w / 2, c[1] - 13, c[0] + w / 2, c[1] + 13))
            spots.append(chosen)
            placer.add(chosen[2])
        for (f, c, rad), ((cx, cy), ring, rect) in zip(feat_px, spots):
            if ring:
                d.line([(cx, cy), c], fill=(60, 60, 60), width=2)
                d.ellipse([c[0] - 4, c[1] - 4, c[0] + 4, c[1] + 4], fill=(60, 60, 60), outline=(255, 255, 255))
            pin(d, (cx, cy), names[f['id']], f_pin)
    else:
        for f, c, rad in feat_px:
            placer.place(d, feature_name(f), f_small if len(feature_name(f)) > 14 else f_body, c, gap=int(rad) + 6, name=f['id'])

    # ---- painter and route tags
    box_label(d, placer, 'Painter (%g, %g) facing -Z' % tuple(painter), f_tag, (P[0], P[1] - 40), INK, 'painter')
    for i, r in enumerate(routes):
        col = PALETTE[i % len(PALETTE)]
        pts = [P] + [px(wp) for wp in r['waypoints']]
        a, b = pts[0], pts[1]
        box_label(d, placer, 'Route %d' % (i + 1), f_tag, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), col, 'route %s' % r['id'])
        tgt = names.get(r['target'])
        end_text = 'Route %d end%s' % (i + 1, (', facing #%d' % tgt) if (pins and tgt) else '')
        box_label(d, placer, end_text, f_tag, pts[-1], col, 'end %s' % r['id'])
        if r['id'] in off_tips:
            tx, ty = off_tips[r['id']]
            box_label(d, placer, 'R%d looks off map (%g, %g)' % (i + 1, r['lookAt'][0], r['lookAt'][2]), f_tag,
                      (min(max(tx, plot[0] + 110), plot[2] - 110), min(max(ty, plot[1] + 24), plot[3] - 24)),
                      col, 'offmap %s' % r['id'])

    # ---- trim anything that ran past the bounds, then axes
    for strip in ((0, 100, lx - 1, plot[1] - 2), (0, plot[1] - 2, plot[0] - 2, plot[3] + 2),
                  (plot[2] + 2, plot[1] - 2, lx - 1, plot[3] + 2), (0, plot[3] + 2, lx - 1, key_top - 4)):
        d.rectangle(strip, fill=PAPER)
    d.rectangle(plot, outline=INK, width=3)
    for pos, t in ticks:
        d.text(pos, t, font=f_small, fill=MUTED)
    d.text((plot[0] + pw / 2 - 150, plot[3] + 36), 'X (metres, +right)', font=f_body, fill=INK)
    d.text((14, plot[1] - 34), 'Z (metres, -Z is ahead, up)', font=f_body, fill=INK)

    # ---- numbered key below the map
    if pins:
        d.text((margin_l, key_top), 'Feature key (pin numbers on the map; a leader line runs to the true centre)',
               font=f_head, fill=INK)
        for c in range(key_cols):
            yy = key_top + 42
            for num, f, lines in key_lines[c * per_col:(c + 1) * per_col]:
                xx = margin_l + c * col_w
                pin(d, (xx + 16, yy + 10), num, f_pin)
                for line in lines:
                    d.text((xx + 40, yy), line, font=f_small, fill=INK)
                    yy += 20
                yy += 10

    # ---- legend
    y = margin_t
    d.text((lx, y), 'Legend', font=f_head, fill=INK)
    y += 38
    d.polygon([(lx + 12, y), (lx, y + 24), (lx + 24, y + 24)], fill=INK)
    d.text((lx + 40, y + 2), 'Painter position', font=f_body, fill=INK)
    y += 38
    arrow(d, (lx + 12, y + 26), (lx + 12, y), INK, 4, 14)
    d.text((lx + 40, y + 2), 'Opening heading: yaw 0, looks along -Z', font=f_body, fill=INK)
    y += 40
    d.ellipse([lx, y, lx + 24, y + 24], fill=(228, 226, 218), outline=(120, 118, 108), width=2)
    d.text((lx + 40, y + 2), 'Feature footprint: true centre and marked radius', font=f_body, fill=INK)
    y += 38
    if pins:
        pin(d, (lx + 14, y + 12), 7, f_pin)
        d.text((lx + 40, y + 2), 'Numbered feature pin (key below the map)', font=f_body, fill=INK)
        y += 38
    d.line([(lx, y + 12), (lx + 30, y + 12)], fill=PALETTE[0], width=5)
    d.ellipse([lx + 33, y, lx + 57, y + 24], fill=PALETTE[0])
    d.text((lx + 70, y + 2), 'Route, waypoints numbered in order', font=f_body, fill=INK)
    y += 38
    dashed(d, (lx, y + 12), (lx + 52, y + 12), PALETTE[0], 3)
    d.text((lx + 70, y + 2), 'Final view direction (ring = true lookAt on map)', font=f_body, fill=INK)
    y += 38
    if any(not look_on_map(layout['bounds'], r['lookAt']) for r in routes):
        dashed(d, (lx, y + 12), (lx + 40, y + 12), PALETTE[0], 3, dash=3, gap=6)
        arrow(d, (lx + 36, y + 12), (lx + 56, y + 12), PALETTE[0], 3, 18)
        d.text((lx + 70, y + 2), 'Dotted arrow at map edge: lookAt is off map (direction only)', font=f_body, fill=INK)
        y += 38
    d.rectangle([lx, y, lx + 26, y + 20], outline=INK, width=3)
    d.text((lx + 40, y), 'Plan bounds; boxed waypoint = route end', font=f_body, fill=INK)
    y += 50
    d.text((lx, y), 'Routes', font=f_head, fill=INK)
    y += 34
    for col, head, lines in blocks:
        d.rectangle([lx, y + 3, lx + 18, y + 21], fill=col)
        d.text((lx + 30, y), head, font=f_body, fill=INK)
        y += 28
        for line in lines:
            d.text((lx + 10, y), line, font=f_small, fill=MUTED)
            y += 21
        y += 10
    y += 6
    for name, text in notes:
        d.text((lx, y), name, font=f_head, fill=INK)
        y += 30
        for line in wrap(d, text, f_small, legend_w):
            d.text((lx, y), line, font=f_small, fill=MUTED)
            y += 21
        y += 8
    img.save(out_png, 'PNG')
    return {'size': [W, H], 'mode': 'pins' if pins else 'names', 'unplaced_labels': placer.misses}


def overhead_text(world, layout):
    layout = normalized(layout)
    painter = layout['painter']
    minx, minz, maxx, maxz = layout['bounds']
    out = ['%s  /  AS-BUILT OVERHEAD' % chart_title(layout['title']).upper(),
           'Generated by %s from references/%s/layout.json; overhead.png is drawn from the same numbers.' % (MARK, world),
           'Metres. +X right, -Z forward (up on the sheet). Bounds [%g, %g] to [%g, %g] (%.1f x %.1f m). Sky: %s.' % (
               minx, minz, maxx, maxz, maxx - minx, maxz - minz, layout['sky_mode']),
           'Painter (%g, %g), opening heading yaw 0 = along -Z.' % tuple(painter),
           'No obstacle polygons were supplied: only artist-marked points and paths are shown or asserted.',
           '', 'KEY: ' + layout['key'], 'NOTE: ' + layout['map_note'], '', 'FEATURES']
    out.append('  (numbers are the pins on overhead.png when it uses them)')
    for n, f in enumerate(layout['features'], 1):
        r = f.get('radius')
        out.append('  %2d. %-22s (%g, %g)%s  %s' % (n, f['id'], f['at'][0], f['at'][1],
                                                  ', radius %g m' % r if r else '', f['label']))
    out += ['', 'ROUTES (waypoints are walked in order; then the view turns to lookAt)']
    for i, r in enumerate(layout['routes'], 1):
        pts = [painter] + r['waypoints']
        out.append('  Route %d (%s): %.1f m, %d waypoints, ends facing %s' % (
            i, r['id'], route_length(painter, r['waypoints']), len(r['waypoints']), r['target']))
        out.append('     %s' % r['purpose'])
        out.append('     start (%g, %g)' % tuple(painter) + ''.join(
            '  ->  (%g, %g) [%.1f m]' % (b[0], b[1], math.dist(a, b)) for a, b in zip(pts, pts[1:])))
        out.append('     lookAt (%s)%s' % (', '.join(exact_g(v) for v in r['lookAt']),
                                          '' if look_on_map(layout['bounds'], r['lookAt']) else
                                          '  [off map: finite far target, direction only on overhead.png]'))
    # coarse character map from the same numbers
    cols, rows = 72, max(8, int(72 * (maxz - minz) / (maxx - minx) * 0.5))
    grid = [['.'] * cols for _ in range(rows)]

    def put(p, ch):
        c = int((p[0] - minx) / (maxx - minx) * (cols - 1) + 0.5)
        r = int((p[1] - minz) / (maxz - minz) * (rows - 1) + 0.5)
        if 0 <= c < cols and 0 <= r < rows:
            grid[r][c] = ch
    for i, r in enumerate(layout['routes']):
        pts = [painter] + r['waypoints']
        for a, b in zip(pts, pts[1:]):
            for k in range(1, 40):
                put([a[0] + (b[0] - a[0]) * k / 40, a[1] + (b[1] - a[1]) * k / 40], '-')
        for n, wp in enumerate(r['waypoints'], 1):
            put(wp, str(i + 1) if n == len(r['waypoints']) else '+')
    for n, f in enumerate(layout['features']):
        put(f['at'], chr(ord('A') + n % 26))
    put(painter, 'P')
    out += ['', 'COARSE MAP (top = -Z; digit = route end, + = waypoint, - = marked path, letters = features, P = painter)']
    out += ['  ' + ''.join(row) for row in grid]
    out += ['  letters: ' + ', '.join('%s=%s' % (chr(ord('A') + n % 26), f['id']) for n, f in enumerate(layout['features']))]
    return '\n'.join(out) + '\n'


# ---------------------------------------------------------------- driver

def generated(path):
    try:
        text = path.read_text(encoding='utf-8', errors='replace')[:400]
    except OSError:
        return False
    return MARK in text


def process(world, root, force, check):
    problems, warnings = [], []
    if not ID_RE.fullmatch(world):
        raise PlanError('%r is not a simple lowercase world id' % world)
    ref = root / 'references' / world
    layout = read_json(ref / 'layout.json', problems)
    source = read_json(ref / 'source.json', problems)
    anchors = read_json(ref / 'anchors.json', problems)
    if layout:
        check_layout(layout, problems, warnings)
    if source and anchors:
        check_source(world, source, anchors, None, problems)
    if problems:
        raise PlanError('\n  '.join(problems))
    plan_path = root / 'tools' / 'capture' / (world + '.json')
    png, txt = ref / 'overhead.png', ref / 'overhead.txt'
    if not force and not check:
        for p, ok in ((plan_path, generated(plan_path)), (txt, generated(txt))):
            if p.exists() and not ok:
                raise PlanError('%s exists and was not generated by %s; pass --force to replace it' % (p, MARK))
    result = {'world': world, 'warnings': warnings}
    if check:
        return result
    plan = build_plan(world, layout, source)
    plan_path.parent.mkdir(parents=True, exist_ok=True)
    plan_path.write_text(json.dumps(plan, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    txt.write_text(overhead_text(world, layout), encoding='utf-8')
    drawn = draw_overhead(world, layout, png)
    result.update(plan=str(plan_path), overhead=str(png), text=str(txt), **drawn)
    return result


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('worlds', nargs='+', metavar='WORLD_ID')
    ap.add_argument('--root', type=Path, default=ROOT, help='repository root (default: this repository)')
    ap.add_argument('--force', action='store_true', help='replace outputs not generated by this tool')
    ap.add_argument('--check', action='store_true', help='validate only; write nothing')
    args = ap.parse_args(argv)
    code = 0
    for world in args.worlds:
        try:
            res = process(world, args.root.resolve(), args.force, args.check)
        except PlanError as exc:
            print('%s: INVALID\n  %s' % (world, exc), file=sys.stderr)
            code = 1
            continue
        for w in res['warnings']:
            print('%s: warning: %s' % (world, w), file=sys.stderr)
        if args.check:
            print('%s: layout, source and anchors are valid' % world)
        else:
            print('%s: wrote %s, %s, %s (%s labels)' % (world, res['plan'], res['overhead'], res['text'], res['mode']))
            if res['unplaced_labels']:
                print('%s: warning: labels without a free spot: %s' % (world, ', '.join(res['unplaced_labels'])),
                      file=sys.stderr)
    return code


if __name__ == '__main__':
    sys.exit(main())
