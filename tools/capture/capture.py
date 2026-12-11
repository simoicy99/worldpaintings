"""Reproducible browser capture for any walkable painting world.

    npm run build
    PY=/path/to/python-with-playwright-pillow-imageio_ffmpeg
    $PY tools/capture/capture.py paris                 # plan tools/capture/paris.json -> evidence/paris/capture
    $PY tools/capture/capture.py tools/capture/bedroom.json --out evidence/bedroom/capture
    $PY tools/capture/capture.py bedroom --url http://localhost:5173/    # any already running base URL
    $PY tools/capture/capture.py --commands            # the regeneration command of every world

One world per run, chosen by the plan's "world" id. Everything that differs
between paintings is read, not assumed:

  * the painting's own pixel size (public/art/<world>/original.jpg) sets the
    desktop viewport, so the render has the painting's exact aspect, landscape
    or portrait (--size native | 960 | width:N | height:N);
  * the museum credit for the comparison caption comes from
    references/<world>/source.json (Paris keeps its built-in caption);
  * sky_mode (outdoor | interior | canopy) decides the required directions: a
    zenith look for outdoor and canopy, and an upper-connection look for canopy;
  * pages are <base>?world=<id> (public) and <base>?world=<id>&review=1 (diagnostic).
    The base is the local dist/ server or any --url.

What it records (all raw, nothing is judged):
  * directions: front/left/right/back/up (+ zenith, + upper-connection) from the
    reset pose via the review-only setLook (rotation in place), with exact poses;
  * compare-front.jpg: the original and the front render side by side, whole;
  * walks.mp4: one clip of both routes, each starting with a real R reset and
    driven only by real keyboard holds, Q/E and mouse drags from the plan, a
    JPEG and pose at every route endpoint, a position after every step, and the
    check that the two routes really reached two distinct regions;
  * public-desktop-*.jpg: the real public page on a normal desktop viewport,
    using real keys and clicks, Compare and the original inspector included;
  * mobile (Chrome device emulation, labelled as such): the real public page
    controls at 390x844, touch on the pad, a touch drag, both at once with the
    two contacts proven by pointer logs, Compare, original, Reset, mobile.mp4,
    and a diagnostic pass that reads the camera before and after each gesture;
  * capture.json, manifest.skeleton.json (inspected/passed unset).

Evidence stills at the painting's aspect are always the clean scene: they are
taken from the WebGL canvas itself, so no page chrome, joystick or caption can
appear in them. The pages' own overlays are audited and written to capture.json.
Mobile and public-desktop images are the opposite on purpose: the real screen.

The camera is never moved between route endpoints by script: there is no
teleport API and none is used. Touch uses CDP Input.dispatchTouchEvent, which
feeds the browser's normal touch/pointer pipeline.
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import functools
import hashlib
import http.server
import importlib.util
import io
import json
import math
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

sys.dont_write_bytecode = True
TOOLS = Path(__file__).resolve().parent.parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))

from PIL import Image, ImageChops, ImageStat  # noqa: E402

from side_by_side import load_source, original_label, side_by_side  # noqa: E402

WORLDS = ('paris', 'vermeer', 'hiroshige', 'bedroom', 'giverny')
SKY_MODES = ('outdoor', 'interior', 'canopy')
MOVE_KEYS = {'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
             'KeyQ', 'KeyE', 'PageUp', 'PageDown'}
# (strafe, forward) per walking key; mirrors src/controls.ts. Turn and look keys do not translate.
WALK_VECTORS = {'KeyW': (0, 1), 'ArrowUp': (0, 1), 'KeyS': (0, -1), 'ArrowDown': (0, -1),
                'KeyA': (-1, 0), 'ArrowLeft': (-1, 0), 'KeyD': (1, 0), 'ArrowRight': (1, 0)}
WALK_SPEED = 2.7  # m/s, src/controls.ts
# The upstream validator's own floors (validate-world-evidence.py): the harness asks no more of a walk.
UPSTREAM_MIN_MOVE_M = 0.3
UPSTREAM_MIN_SEPARATION_M = 0.3
DESKTOP_VIEWPORT = (1440, 900)
TURN_RATE_DEG_S = 90.0  # Q/E, src/controls.ts KEY_TURN_RADIANS_PER_S
DRAG_DEG_PER_PX = 180 / 800  # src/controls.ts MOUSE_LOOK_RADIANS_PER_PX = pi/800; dx turns yaw +, dy pitches +
STEP_KINDS = ('hold', 'drag', 'wait', 'snapshot', 'walk_to', 'face_toward')
AIM_STEP_DEFAULTS = {'tol_m': 0.2, 'tol_deg': 1.5}
# walk_to: inside this distance only bounded W sub-holds (no polled hold that a late host could run long).
WALK_NEAR_M = 1.2
# Real time spent completing turns (drags are ~900 px/s plus frame waits, slower while several browsers record) is
# credited back to a walk's budget, so a late turn cannot eat the walking time; capped so a stuck turn still fails.
TURN_CREDIT_MAX_S = 20.0
WALK_SUBHOLD_MAX_MS = 200  # at most 0.54 m of W per sub-hold, before any host lag
# Markup contract with index.html. Visible-only matches because the page keeps some controls twice.
SEL = {
    'stage_ready': '#stage[data-status="ready"]',
    'stage_view': '#stage-view',
    'joystick': '#joystick',
    'compare_open': '#open-compare',
    'compare_dialog': 'dialog#compare[open]',
    'compare_close': 'dialog#compare [data-close]',
    'original_open': '[data-open-original]',
    'original_dialog': 'dialog#original[open]',
    'original_close': 'dialog#original [data-close]',
    'reset': '[data-reset]',
}
OVERLAY_SELECTORS = ['.hud', '#stage-status', '#stage-poster', '.stage-poster', '#source', '#joystick',
                     '#controls-help', '#open-compare', '[data-reset]', 'dialog[open]']
CHROME_FLAGS = [
    # Keep rAF running at full rate while windows overlap during a headed run.
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
]
FRAME_SAMPLER_START = """() => {
  const s = (window.__captureFrames = { t: [], on: true });
  const tick = (t) => { if (!s.on) return; s.t.push(t); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}"""
FRAME_SAMPLER_STOP = """() => { const s = window.__captureFrames; if (!s) return []; s.on = false; return s.t; }"""
# Passive, observe-only: live touch contacts per animation frame, every pointerdown with its pointer id and
# the control it landed on, and named marks so a gesture can be examined on its own.
TOUCH_SAMPLER_START = """() => {
  const s = (window.__captureTouch = { n: 0, frames: [], pointers: [], marks: [], on: true });
  const sync = (e) => { s.n = e.touches.length; };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    window.addEventListener(type, sync, { passive: true, capture: true });
  }
  window.addEventListener('pointerdown', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const on = !t ? 'unknown' : t.closest('#joystick') ? 'joystick' : t.closest('#stage-view') ? 'stage-view'
      : (t.id || t.tagName.toLowerCase());
    s.pointers.push({ t: e.timeStamp, id: e.pointerId, type: e.pointerType, on });
  }, { passive: true, capture: true });
  const tick = (t) => { if (!s.on) return; s.frames.push([t, s.n]); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}"""
TOUCH_MARK = """(name) => { const s = window.__captureTouch; s.marks.push({ name, t: performance.now(),
  frames: s.frames.length, pointers: s.pointers.length }); }"""
TOUCH_SAMPLER_STOP = """() => { const s = window.__captureTouch; if (!s) return null; s.on = false;
  return { frames: s.frames, pointers: s.pointers, marks: s.marks }; }"""
RESOURCES = """() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const rows = performance.getEntriesByType('resource').map((r) => ({
    name: r.name, type: r.initiatorType, transferSize: r.transferSize,
    encodedBodySize: r.encodedBodySize, decodedBodySize: r.decodedBodySize, durationMs: Math.round(r.duration),
  }));
  return {
    origin: location.origin,
    navigation: nav ? { transferSize: nav.transferSize, encodedBodySize: nav.encodedBodySize,
      domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), loadMs: Math.round(nav.loadEventEnd) } : null,
    resources: rows,
  };
}"""
GPU = """() => {
  const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return { vendor: info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
           renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
           version: gl.getParameter(gl.VERSION) };
}"""
# The clean scene: re-render in place (setLook with the pose just read; a synchronous render), then read the
# canvas in the same task, so the drawing buffer is valid without preserveDrawingBuffer. Nothing but the
# WebGL canvas can be in this image.
CLEAN_CANVAS = """() => {
  const api = window.__paintingReview;
  const canvas = document.querySelector('#stage-view canvas');
  if (!api) return { error: 'window.__paintingReview is missing (open the page with review=1)' };
  if (!canvas) return { error: 'no canvas inside #stage-view' };
  const before = api.read();
  const reading = api.setLook(before.yaw, before.pitch);
  const box = canvas.getBoundingClientRect();
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height,
           cssBox: [box.x, box.y, box.width, box.height], reading };
}"""
OVERLAY_AUDIT = """(sels) => sels.map((sel) => {
  const el = document.querySelector(sel);
  if (!el) return { selector: sel, present: false };
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const shown = !el.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0
    && r.width > 0 && r.height > 0;
  return { selector: sel, present: true, shown, opacity: cs.opacity, rect: [r.x, r.y, r.width, r.height].map(Math.round) };
})"""
POINT_HIT = """([x, y, sel]) => {
  const el = document.elementFromPoint(x, y);
  const name = !el ? null : el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')
    + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).join('.') : '');
  return { hit: !!(el && el.closest(sel)), element: name };
}"""
LAYOUT = """() => ({
  inner: [innerWidth, innerHeight],
  document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
  hasTouchClass: document.documentElement.classList.contains('has-touch'),
  pointerCoarse: matchMedia('(pointer: coarse)').matches,
  title: document.querySelector('#world-title') ? document.querySelector('#world-title').textContent : null,
})"""


class CaptureError(Exception):
    pass


class WorldLoadError(CaptureError):
    """The world did not open; later phases would only repeat the failure."""


class TimeLimit(CaptureError):
    pass


# ---------------------------------------------------------------- sizes and urls

def parse_size(text: str):
    """'native', '960' (long side), 'long:N', 'width:N' or 'height:N' -> (kind, N or None)."""
    value = str(text).strip().lower()
    if value == 'native':
        return ('native', None)
    match = re.fullmatch(r'(?:(long|width|height):)?(\d{2,5})', value)
    if not match:
        raise ValueError('size must be native, N (long side), long:N, width:N or height:N, got %r' % text)
    n = int(match.group(2))
    if not 200 <= n <= 6000:
        raise ValueError('size %d is outside 200..6000' % n)
    return (match.group(1) or 'long', n)


def compute_viewport(size, painting):
    """Exact-aspect desktop viewport (width, height) for a painting of (width, height) pixels.

    The other side is rounded to the nearest pixel, so the viewport aspect is within half a pixel of the
    painting's. Landscape and portrait alike: the same rules, no assumption about which side is longer.
    """
    kind, n = size
    w, h = painting
    if w <= 0 or h <= 0:
        raise ValueError('painting size must be positive')
    if kind == 'native':
        return (w, h)
    if kind == 'width':
        return (n, max(1, round(n * h / w)))
    if kind == 'height':
        return (max(1, round(n * w / h)), n)
    scale = n / max(w, h)  # long side
    return (max(1, round(w * scale)), max(1, round(h * scale)))


def normalise_base(base: str) -> str:
    """A base URL that relative asset paths resolve under: sub-path bases get a trailing slash."""
    parts = urlsplit(base)
    if parts.scheme not in ('http', 'https'):
        raise ValueError('--url must be http(s), got %r' % base)
    path = parts.path or '/'
    if not path.endswith('/') and '.' not in path.rsplit('/', 1)[-1]:
        path += '/'
    return urlunsplit((parts.scheme, parts.netloc, path, parts.query, ''))


def build_url(base: str, world: str, *, review: bool = False, extra: dict | None = None) -> str:
    """<base>?world=<id> (public) or <base>?world=<id>&review=1 (diagnostic); other query keys are kept."""
    parts = urlsplit(normalise_base(base))
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k not in ('world', 'review')]
    query.append(('world', world))
    if review:
        query.append(('review', '1'))
    for key, value in (extra or {}).items():
        query = [(k, v) for k, v in query if k != key] + [(key, str(value))]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), ''))


def resolve_plan(text: str) -> Path:
    """A plan path, or a bare world id meaning tools/capture/<id>.json."""
    path = Path(text)
    if path.suffix == '.json' or '/' in text or path.exists():
        return path.resolve()
    return (TOOLS / 'capture' / (text + '.json')).resolve()


# ---------------------------------------------------------------- plan

def expected_walk_m(keys, ms):
    """Metres a walking hold should cover if nothing obstructs it; None when it is not a pure walk."""
    if any(k not in WALK_VECTORS for k in keys):
        return None  # turn or look keys in the hold bend the path; no straight-line expectation
    strafe = sum(WALK_VECTORS[k][0] for k in set(keys))
    forward = sum(WALK_VECTORS[k][1] for k in set(keys))
    length = math.hypot(strafe, forward)
    return WALK_SPEED * ms / 1000 * min(1.0, length)


def wrap_deg(a):
    return (a + 180.0) % 360.0 - 180.0


def bearing_yaw(pos, x, z):
    """Yaw in degrees that looks from pos (x, y, z) toward world (x, z). Forward is (-sin yaw, -cos yaw)."""
    return math.degrees(math.atan2(-(x - pos[0]), -(z - pos[2])))


def aim_angles(pos, target):
    """(yaw, pitch) degrees from an eye position to a 3-D target; pitch is up-positive."""
    dx, dz = target[0] - pos[0], target[2] - pos[2]
    flat = math.hypot(dx, dz)
    if flat < 0.05:
        raise CaptureError('face_toward %s is directly above or below the eye at (%.2f, %.2f)' % (
            target, pos[0], pos[2]))
    return bearing_yaw(pos, target[0], target[2]), math.degrees(math.atan2(target[1] - pos[1], flat))


def expand_route(route):
    """Declarative sugar: route.waypoints [[x, z], ...] and route.look_at [x, y, z] become leading walk_to and
    face_toward steps (explicit steps follow). Idempotent."""
    extra = [{'walk_to': list(w)} for w in route.pop('waypoints', None) or []]
    if route.get('look_at') is not None:
        extra.append({'face_toward': list(route.pop('look_at'))})
    if extra:
        route['steps'] = extra + list(route.get('steps', []))
    return route


def _numbers(value, n):
    return isinstance(value, list) and len(value) == n and all(
        isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) for x in value)


def check_directions(plan, problems):
    views = {}
    for d in plan.get('directions', []):
        view = d.get('view') if isinstance(d, dict) else None
        if not isinstance(view, str) or not view.replace('-', '').isalnum():
            problems.append('direction needs a simple view name: %r' % (d,))
            continue
        if view in views:
            problems.append('duplicate direction ' + view)
        views[view] = d
        if not isinstance(d.get('yaw_offset', 0), (int, float)):
            problems.append('%s: yaw_offset must be degrees' % view)
        pitch = d.get('pitch', 'start')
        if pitch != 'start' and not (isinstance(pitch, (int, float)) and -89 <= pitch <= 89):
            problems.append('%s: pitch must be "start" or degrees within -89..89' % view)
    for needed in ('front', 'left', 'right', 'back', 'up'):
        if needed not in views:
            problems.append('directions must include ' + needed)
    for view, target in (('left', 90), ('right', -90), ('back', 180)):
        d = views.get(view)
        if d is not None:
            delta = (d.get('yaw_offset', 0) - target + 180) % 360 - 180
            if abs(delta) > 20:
                problems.append('%s: yaw_offset %s is not about %d degrees' % (view, d.get('yaw_offset'), target))
    up = views.get('up')
    if up is not None and not (isinstance(up.get('pitch'), (int, float)) and up['pitch'] >= 55):
        problems.append('up: pitch must be a number of at least 55 degrees (the validator requires it)')
    mode = plan['sky_mode']
    if mode in ('outdoor', 'canopy'):
        zenith = views.get('zenith')
        if zenith is None:
            plan['directions'].append({'view': 'zenith', 'yaw_offset': 0, 'pitch': 84, '_defaulted': True})
        elif not (isinstance(zenith.get('pitch'), (int, float)) and zenith['pitch'] >= 75):
            problems.append('zenith: %s worlds need pitch of at least 75 degrees' % mode)
    if mode == 'canopy' and 'upper-connection' not in views:
        # Where the canopy meets the trunks/pergola is the plan's call; this default is only a placeholder.
        plan['directions'].append({'view': 'upper-connection', 'yaw_offset': 0, 'pitch': 40, '_defaulted': True})


def check_routes(plan, problems):
    limits = plan['limits']
    routes = plan.get('routes')
    if not isinstance(routes, list) or len(routes) < 2:
        problems.append('at least two routes are required')
        routes = []
    ids, total, regions = set(), 0.0, []
    for route in routes:
        if isinstance(route, dict):
            expand_route(route)
        rid = route.get('id')
        if not isinstance(rid, str) or not rid or rid in ids or not rid.replace('-', '').isalnum():
            problems.append('route ids must be unique, simple names: %r' % rid)
        ids.add(rid)
        region = route.get('end_region')
        if region is None:
            if limits['require_end_regions']:
                problems.append('%s: end_region is required (limits.require_end_regions=false waives it) so that '
                                'each route proves it reached a place' % rid)
        else:
            c = region.get('centre') if isinstance(region, dict) else None
            r = region.get('radius') if isinstance(region, dict) else None
            if not (isinstance(c, list) and len(c) == 2 and all(isinstance(x, (int, float)) for x in c)
                    and isinstance(r, (int, float)) and r > 0):
                problems.append('%s: end_region needs centre [x, z] and radius > 0 (metres)' % rid)
            else:
                regions.append((rid, c, r))
        seconds = 0.0
        at = route.get('start_xz') if _numbers(route.get('start_xz'), 2) else None
        for index, step in enumerate(route.get('steps', [])):
            kinds = [k for k in STEP_KINDS if k in step]
            if len(kinds) != 1:
                problems.append('%s: each step needs exactly one of %s: %r' % (rid, '/'.join(STEP_KINDS), step))
                continue
            kind = kinds[0]
            if kind in ('walk_to', 'face_toward'):
                if not _numbers(step[kind], 2 if kind == 'walk_to' else 3):
                    problems.append('%s: %s needs %s numbers (metres)' % (
                        rid, kind, '[x, z]' if kind == 'walk_to' else '[x, y, z]'))
                    continue
                for key, floor in (('tol_m', 0.05), ('tol_deg', 0.5), ('timeout_ms', 500)):
                    if key in step and not (isinstance(step[key], (int, float)) and step[key] >= floor):
                        problems.append('%s: %s %s must be a number of at least %g' % (rid, kind, key, floor))
                if kind == 'walk_to':
                    leg = math.dist(at, step['walk_to']) if at else 4.0
                    seconds += leg / (WALK_SPEED * 0.9) + 1.5
                    at = step['walk_to']
                else:
                    seconds += 1.5
                continue
            if kind == 'hold':
                keys = step['hold']
                if not isinstance(keys, list) or not keys or not set(keys) <= MOVE_KEYS:
                    problems.append('%s: hold keys must be from %s (R is the route start only)' % (
                        rid, sorted(MOVE_KEYS)))
                if not isinstance(step.get('ms'), (int, float)):
                    problems.append('%s: hold step %d needs ms' % (rid, index))
                seconds += step.get('ms', 0) / 1000
            elif kind == 'drag':
                d = step['drag']
                if not (isinstance(d, list) and len(d) == 2 and all(isinstance(x, (int, float)) for x in d)):
                    problems.append('%s: drag must be [dx, dy] CSS pixels' % rid)
                seconds += step.get('ms', 400) / 1000
            elif kind == 'wait':
                if not isinstance(step['wait'], (int, float)) or step['wait'] < 0:
                    problems.append('%s: wait must be milliseconds' % rid)
                else:
                    seconds += step['wait'] / 1000
            elif kind == 'snapshot' and not str(step['snapshot']).replace('-', '').isalnum():
                problems.append('%s: snapshot names must be simple' % rid)
            if kind in ('hold', 'drag') and not (0 < step.get('ms', 400) <= 30000):
                problems.append('%s: step ms must be within 1..30000' % rid)
        if seconds > limits['max_route_seconds']:
            problems.append('%s lasts %.1fs, above limits.max_route_seconds' % (rid, seconds))
        route['_seconds'] = seconds
        total += seconds + plan['settle_ms'] / 1000 + 2
    for i, (a, ca, ra) in enumerate(regions):
        for b, cb, rb in regions[i + 1:]:
            if math.dist(ca, cb) <= max(ra, rb):
                problems.append('%s and %s: end regions overlap (centres %.2f m apart, radii %g and %g); the two '
                                'routes must reach distinct places' % (a, b, math.dist(ca, cb), ra, rb))
    if total > limits['max_walk_video_seconds']:
        problems.append('both walks need about %.0fs, above limits.max_walk_video_seconds' % total)


def load_plan(path: Path) -> dict:
    plan = json.loads(path.read_text(encoding='utf-8'))
    world = plan.get('world') or path.stem
    problems = []
    if not isinstance(world, str) or not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', world):
        problems.append('world must be a simple lowercase id, got %r' % (world,))
        world = 'world'
    plan['world'] = world
    plan.setdefault('original', 'public/art/%s/original.jpg' % world)
    plan.setdefault('anchors', 'references/%s/anchors.json' % world)
    plan.setdefault('settle_ms', 700)
    limits = plan.setdefault('limits', {})
    limits.setdefault('max_route_seconds', 40)
    limits.setdefault('max_walk_video_seconds', 80)
    limits.setdefault('max_mobile_video_seconds', 40)
    limits.setdefault('require_end_regions', True)
    # Floors are the upstream validator's. A plan may raise them, never rely on bigger worlds.
    limits.setdefault('min_travel_m', UPSTREAM_MIN_MOVE_M)
    limits.setdefault('min_endpoint_separation_m', UPSTREAM_MIN_SEPARATION_M)
    limits.setdefault('obstruction_ratio', 0.35)
    mode = plan.get('sky_mode')
    plan['_sky_mode_defaulted'] = False
    if mode is None and world == 'paris':
        plan['sky_mode'], plan['_sky_mode_defaulted'] = 'outdoor', True  # Paris predates the field
    elif mode not in SKY_MODES:
        problems.append('sky_mode must be one of %s (explicit, per world), got %r' % (', '.join(SKY_MODES), mode))
        plan['sky_mode'] = 'outdoor'
    for key, floor in (('min_travel_m', 0), ('min_endpoint_separation_m', 0), ('obstruction_ratio', 0)):
        if not isinstance(limits[key], (int, float)) or limits[key] < floor:
            problems.append('limits.%s must be a non-negative number' % key)
    plan.setdefault('directions', [])
    check_directions(plan, problems)
    check_routes(plan, problems)
    if problems:
        raise CaptureError('plan %s is invalid:\n  ' % path + '\n  '.join(problems))
    return plan


def painting_info(plan: dict, root: Path = ROOT) -> dict:
    """Pixel size and credit of the world's original, plus every disagreement between the files that record it."""
    original = root / plan['original']
    if not original.exists():
        raise CaptureError('original image not found: %s' % plan['original'])
    with Image.open(original) as image:
        size = list(image.size)
    source = load_source(plan['world'], root)
    mismatches = []
    if source:
        recorded = source.get('size')
        if isinstance(recorded, list) and recorded != size:
            mismatches.append('references/%s/source.json size %s differs from %s %s' % (
                plan['world'], recorded, plan['original'], size))
    anchors = root / plan['anchors']
    if anchors.exists():
        try:
            crop = json.loads(anchors.read_text(encoding='utf-8')).get('crop', {}).get('size')
        except ValueError:
            crop = None
        if isinstance(crop, list) and crop != size:
            mismatches.append('%s crop.size %s differs from %s %s' % (plan['anchors'], crop, plan['original'], size))
    return {'original': plan['original'], 'size': size, 'aspect': round(size[0] / size[1], 5),
            'orientation': 'portrait' if size[1] > size[0] else 'landscape' if size[0] > size[1] else 'square',
            'source_json': ('references/%s/source.json' % plan['world']) if source else None,
            'source': source, 'mismatches': mismatches,
            'caption': original_label(plan['world'], source, title=plan.get('comparison_title'),
                                      explicit=plan.get('original_label'))}


# ---------------------------------------------------------------- walk checks (pure)

def step_trace(before, after, keys, ms, ratio_floor):
    """Measured travel of one hold against what the keys should have covered."""
    moved = math.hypot(after[0] - before[0], after[2] - before[2])
    expected = expected_walk_m(keys, ms)
    row = {'moved_m': round(moved, 3), 'expected_m': None if expected is None else round(expected, 3),
           'ratio': None, 'obstructed': False}
    # Short holds are dominated by frame quantisation; only judge a hold long enough to matter.
    if expected is not None and expected >= 0.25:
        row['ratio'] = round(moved / expected, 3)
        row['obstructed'] = moved < expected * ratio_floor
    return row


def new_walk_progress():
    return {'path_m': 0.0, 'holds': 0, 'overshoots': 0, 'turn_drags': 0, 'drag_px': 0.0}


def walk_progress_fields(progress):
    """Trace fields of one walk_to: path_m is the sum of every measured hold displacement, so walking past a
    waypoint and back is counted as walked."""
    return {'path_m': round(progress['path_m'], 3), 'w_holds': progress['holds'],
            'overshoots': progress['overshoots'], 'turn_drags': progress['turn_drags'], 'drag_px': progress['drag_px']}


def path_length(start, trace, end):
    """Metres walked: each trace row's measured path_m where it has one, else the straight segment from the
    previous row; then whatever lies between the last row and the end pose (an aborted step)."""
    total, prev = 0.0, start
    for row in trace:
        p = row['position']
        total += row['path_m'] if row.get('path_m') is not None else math.hypot(p[0] - prev[0], p[2] - prev[2])
        prev = p
    total += math.hypot(end[0] - prev[0], end[2] - prev[2])
    return round(total, 3)


def endpoint_checks(routes, limits):
    """Each route moved, and the routes reached distinct places. Returns a list of problem strings."""
    problems = []
    min_move, min_sep = limits['min_travel_m'], limits['min_endpoint_separation_m']
    for r in routes:
        if r['straight_line_m'] < min_move:
            problems.append('%s moved only %.2f m from its start (< %.2f m): no meaningful movement' % (
                r['id'], r['straight_line_m'], min_move))
    for i, a in enumerate(routes):
        for b in routes[i + 1:]:
            gap = math.dist(a['end_pose']['position'], b['end_pose']['position'])
            if gap < min_sep:
                problems.append('%s and %s end %.2f m apart (< %.2f m): the endpoints are not distinct' % (
                    a['id'], b['id'], gap, min_sep))
    for a in routes:
        for b in routes:
            region = b.get('end_region')
            if a is not b and region:
                pos = a['end_pose']['position']
                if math.hypot(pos[0] - region['centre'][0], pos[2] - region['centre'][1]) <= region['radius']:
                    problems.append('%s ended inside the end_region of %s: the routes did not reach distinct '
                                    'regions' % (a['id'], b['id']))
    return problems


def touch_proof(sampler, window_name='together'):
    """Raw two-contact proof from the passive sampler: simultaneous contacts, distinct pointers, controls hit."""
    frames, pointers, marks = sampler['frames'], sampler['pointers'], sampler['marks']
    by_name = {}
    for m in marks:
        by_name.setdefault(m['name'], []).append(m)
    start, end = by_name.get(window_name + ':start'), by_name.get(window_name + ':end')
    out = {'method': 'passive touch + pointer listeners in the page; every animation frame stamped with the '
                     'number of live contacts', 'max_contacts_whole_run': max([n for _, n in frames] or [0]),
           'pointerdowns_whole_run': len(pointers)}
    if not start or not end:
        out.update(window=None, genuine_two_touch=False, reason='no %s window recorded' % window_name)
        return out
    f0, f1, p0, p1 = start[0]['frames'], end[0]['frames'], start[0]['pointers'], end[0]['pointers']
    two = sum(1 for _, n in frames[f0:f1] if n >= 2)
    window = pointers[p0:p1]
    ids = sorted({p['id'] for p in window})
    targets = sorted({p['on'] for p in window})
    out.update(window=window_name, frames_in_window=f1 - f0, frames_with_two_contacts=two,
               max_contacts_in_window=max([n for _, n in frames[f0:f1]] or [0]),
               distinct_pointer_ids=ids, pointer_types=sorted({p['type'] for p in window}), pointer_targets=targets)
    ok = two >= 3 and len(ids) >= 2 and 'joystick' in targets and 'stage-view' in targets
    out['genuine_two_touch'] = ok
    if not ok:
        out['reason'] = ('needs frames with two live contacts, two distinct pointer ids, one on #joystick and one '
                         'on #stage-view during the gesture')
    return out


# ---------------------------------------------------------------- static server

class CountingHandler(http.server.SimpleHTTPRequestHandler):
    """Serves dist/ and counts the bytes of every body it sends."""

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def send_response(self, code, message=None):
        self._status = code
        super().send_response(code, message)

    def copyfile(self, source, outputfile):
        while True:
            chunk = source.read(64 * 1024)
            if not chunk:
                break
            outputfile.write(chunk)
            self._sent = getattr(self, '_sent', 0) + len(chunk)

    def do_GET(self):
        self._sent, self._status = 0, None
        try:
            super().do_GET()
        finally:
            self.server.record(self.path, self._status, self._sent)


class StaticServer(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, directory: Path):
        handler = functools.partial(CountingHandler, directory=str(directory))
        super().__init__(('127.0.0.1', 0), handler)
        self.lock = threading.Lock()
        self.entries = []
        self.thread = threading.Thread(target=self.serve_forever, daemon=True)
        self.thread.start()

    @property
    def url(self):
        return 'http://127.0.0.1:%d/' % self.server_address[1]

    def record(self, path, status, sent):
        with self.lock:
            self.entries.append({'path': path, 'status': status, 'bytes': sent})

    def take(self):
        with self.lock:
            entries, self.entries = self.entries, []
        return entries


# ---------------------------------------------------------------- helpers

def git(*args):
    try:
        return subprocess.run(['git', *args], cwd=ROOT, capture_output=True, text=True, timeout=20).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def interval_stats(times):
    deltas = sorted(b - a for a, b in zip(times, times[1:]))
    if not deltas:
        return {'frames': len(times)}
    def q(p):
        return round(deltas[min(len(deltas) - 1, int(p * len(deltas)))], 2)
    mean = sum(deltas) / len(deltas)
    return {'frames': len(times), 'mean_ms': round(mean, 2), 'fps': round(1000 / mean, 1) if mean else None,
            'p50_ms': q(0.5), 'p95_ms': q(0.95), 'p99_ms': q(0.99), 'max_ms': round(deltas[-1], 2),
            'over_50ms': sum(d > 50 for d in deltas), 'over_100ms': sum(d > 100 for d in deltas)}


def touch_interval_stats(frames):
    """Frame intervals whose two bounding frames both had at least one contact DOWN."""
    deltas = sorted(b[0] - a[0] for a, b in zip(frames, frames[1:]) if a[1] > 0 and b[1] > 0)
    out = {'label': 'desktop Chrome touch emulation (CDP touch events), not a real device',
           'method': 'passive touch listeners + requestAnimationFrame; only intervals with a contact down at both ends',
           'frames_total': len(frames), 'sample_count': len(deltas)}
    if not deltas:
        return out
    active = sum(deltas)
    def q(p):
        return round(deltas[min(len(deltas) - 1, int(p * len(deltas)))], 2)
    out.update(active_seconds=round(active / 1000, 2),
               mean_fps=round(1000 * len(deltas) / active, 1) if active else None,
               mean_ms=round(active / len(deltas), 2), p50_ms=q(0.5), p95_ms=q(0.95))
    return out


def repo_relative(value):
    """Rewrite repo-root absolute paths inside strings to repo-relative; numbers and structure untouched."""
    if isinstance(value, str):
        root = str(ROOT)
        if value == root:
            return '.'
        return value.replace(root + '/', '')
    if isinstance(value, list):
        return [repo_relative(v) for v in value]
    if isinstance(value, dict):
        return {k: repo_relative(v) for k, v in value.items()}
    return value


def image_difference(a: Path, b: Path) -> float:
    """Mean absolute grey-level difference (0-255) on a reduced copy; a raw number, not a verdict."""
    with Image.open(a) as ia, Image.open(b) as ib:
        size = (min(ia.width, 480), round(min(ia.width, 480) * ia.height / ia.width))
        ga = ia.convert('L').resize(size, Image.BILINEAR)
        gb = ib.convert('L').resize(size, Image.BILINEAR)
    return round(ImageStat.Stat(ImageChops.difference(ga, gb)).mean[0], 2)


def ffmpeg_exe():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return shutil.which('ffmpeg')


def transcode(source: Path, out: Path, start: float, duration: float, cap: float):
    """Trim a Playwright WebM and encode compact H.264 MP4; returns notes for capture.json."""
    exe = ffmpeg_exe()
    duration = max(0.5, min(duration, cap))
    if not exe:
        fallback = out.with_suffix('.webm')
        shutil.copyfile(source, fallback)
        return {'file': fallback.name, 'note': 'ffmpeg not found; untrimmed Playwright WebM kept'}
    command = [exe, '-y', '-loglevel', 'error', '-ss', '%.2f' % max(0.0, start), '-i', str(source),
               '-t', '%.2f' % duration, '-an', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
               '-c:v', 'libx264', '-preset', 'medium', '-crf', '27', '-pix_fmt', 'yuv420p',
               '-movflags', '+faststart', str(out)]
    result = subprocess.run(command, capture_output=True, text=True, timeout=300)
    if result.returncode != 0:
        raise CaptureError('ffmpeg failed: ' + result.stderr[-800:])
    return {'file': out.name, 'start_s': round(start, 2), 'duration_s': round(duration, 2),
            'encoded_s': film_duration(out, exe),
            'bytes': out.stat().st_size, 'codec': 'h264 (libx264 crf 27), no audio',
            'source': 'Playwright screencast recording (about 25 fps); use capture.json for frame timings',
            'frame_check': check_film_padding(out)}


# --- post-encode film check: the Playwright screencast padding band ---------------------------------------
# Intermittently the headless Chrome screencast delivers frames shorter than the requested video size and
# Playwright pads the rest with flat neutral grey (about 126). The scene is fine and so are the stills; only
# the film shows a full-width grey rectangle at the bottom. The check below decodes a handful of frames with
# ffmpeg and rejects ONLY that signature; it never crops or alters the recording.
PAD_LEVEL = (120, 134)      # every channel of a padding row lies in this range
PAD_SPREAD = 4              # and its channels differ by no more than this, within a row and across the band
PAD_MIN_ROWS = 40           # substantial: at least this many rows ...
PAD_MIN_FRACTION = 0.06     # ... and at least this share of the frame height
PAD_STABLE_ROWS = 8         # the band height may wobble this much between samples (real films: 80-86, 250-252)
PAD_SAMPLES = 7
PAD_MIN_DECODED = 5
PAD_MOTION = 1.0            # mean grey change (0-255) between two sampled frames above the band
PAD_BOUNDARY = 12           # just above the band the picture must differ this much (mean) or be textured (spread)
PAD_EDGE = 8                # ... within this many rows (encoding blurs the edge a little)


def padding_band(image):
    """Rows of flat neutral padding at the bottom of a frame, or None when the signature is absent.

    Returns {'rows', 'height'}. Requires: full-width rows inside PAD_LEVEL, one stable colour through the whole
    band (a gradient or dark scene fails this), and a sharp boundary to different content above it.
    """
    image = image.convert('RGB')
    width, height = image.size
    low, high = PAD_LEVEL
    band_low, band_high, rows, means = 255, 0, 0, []
    for y in range(height - 1, -1, -1):
        row = image.crop((0, y, width, y + 1))
        ext = row.getextrema()
        lo, hi = min(e[0] for e in ext), max(e[1] for e in ext)
        if lo < low or hi > high or hi - lo > PAD_SPREAD:
            break
        band_low, band_high = min(band_low, lo), max(band_high, hi)
        if band_high - band_low > PAD_SPREAD:
            break
        rows += 1
        means.append(sum(ImageStat.Stat(row).mean) / 3)
    if rows < max(PAD_MIN_ROWS, PAD_MIN_FRACTION * height) or rows >= height:
        return None
    # Encoding blurs the edge by a few rows, so the sharp boundary is looked for within PAD_EDGE rows above it.
    band_mean = sum(means) / len(means)
    for k in range(1, PAD_EDGE + 1):
        y = height - rows - k
        if y < 0:
            break
        above = image.crop((0, y, width, y + 1))
        ext = above.getextrema()
        spread = max(e[1] for e in ext) - min(e[0] for e in ext)
        jump = abs(sum(ImageStat.Stat(above).mean) / 3 - band_mean)
        if spread >= PAD_BOUNDARY or jump >= PAD_BOUNDARY:
            break
    else:
        return None
    if y < 0:
        return None
    return {'rows': rows, 'height': height}


def film_padding_verdict(frames):
    """Decide from decoded sample frames (PIL images, in time order) whether the film has the padding band.

    Rejects only when every sample (at least PAD_MIN_DECODED) has the band at a stable height AND the picture
    above it really moves between samples. Returns a dict with 'rejected' and the raw numbers.
    """
    bands = [padding_band(f) for f in frames]
    verdict = {'samples': len(frames), 'band_rows': [b['rows'] if b else 0 for b in bands], 'rejected': False}
    if len(frames) < PAD_MIN_DECODED or not all(bands):
        return verdict
    rows = sorted(b['rows'] for b in bands)
    if rows[-1] - rows[0] > PAD_STABLE_ROWS:
        return verdict
    top = rows[0]
    small = []
    for f in frames:
        w, h = f.size
        small.append(f.convert('L').crop((0, 0, w, h - top)).resize((64, 64), Image.BILINEAR))
    motion = max(ImageStat.Stat(ImageChops.difference(a, b)).mean[0] for i, a in enumerate(small) for b in small[i + 1:])
    verdict['motion'] = round(motion, 2)
    verdict['rejected'] = motion >= PAD_MOTION
    return verdict


def film_duration(path: Path, exe):
    text = subprocess.run([exe, '-hide_banner', '-i', str(path)], capture_output=True, text=True, timeout=30).stderr
    m = re.search(r'Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)', text)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else None


def check_film_padding(path: Path):
    """Decode PAD_SAMPLES frames spread across a finished film with ffmpeg and look for the padding band.

    Bounded: at most PAD_SAMPLES+1 short ffmpeg runs. Returns notes for capture.json; 'rejected' carries the
    explanation. The film itself is never modified.
    """
    exe = ffmpeg_exe()
    if not exe:
        return {'status': 'skipped', 'note': 'ffmpeg not found'}
    try:
        duration = film_duration(path, exe)
        if not duration:
            return {'status': 'inconclusive', 'note': 'duration unreadable'}
        frames, times = [], []
        for i in range(PAD_SAMPLES):
            t = duration * (0.08 + 0.84 * i / (PAD_SAMPLES - 1))
            run = subprocess.run([exe, '-v', 'error', '-ss', '%.3f' % t, '-i', str(path), '-frames:v', '1',
                                  '-f', 'image2pipe', '-vcodec', 'png', '-'], capture_output=True, timeout=30)
            if run.returncode == 0 and run.stdout:
                frames.append(Image.open(io.BytesIO(run.stdout)).convert('RGB'))
                times.append(round(t, 2))
    except (subprocess.SubprocessError, OSError) as exc:
        return {'status': 'inconclusive', 'note': 'frame decode failed: %s' % exc}
    verdict = film_padding_verdict(frames)
    verdict['status'] = 'rejected' if verdict['rejected'] else (
        'ok' if len(frames) >= PAD_MIN_DECODED else 'inconclusive')
    verdict['times_s'] = times
    if verdict['rejected']:
        verdict['rejected'] = (
            '%s has the Playwright screencast padding defect: a full-width flat grey (about 126) band of %d-%d rows '
            'at the bottom of every one of %d frames sampled across the film, with moving picture above it. The '
            'scene and the stills are not affected; the browser recorder produced short frames. Do not crop or '
            'ship this film: delete it and run a fresh capture of this world (same command; the defect is '
            'intermittent and a new recording normally comes out clean).'
            % (path.name, min(verdict['band_rows']), max(verdict['band_rows']), len(frames)))
    return verdict


def load_upstream_projector():
    path = ROOT / 'vendor' / 'painting-3d-world' / 'scripts' / 'project-landmarks.py'
    spec = importlib.util.spec_from_file_location('upstream_project_landmarks', str(path))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def projections(reading: dict, anchors_path: Path) -> dict:
    """Compare landmark projections from the running world with the measured anchors."""
    meta = json.loads(anchors_path.read_text(encoding='utf-8'))
    width, height = meta['crop']['size']
    anchors = {a['id']: a for a in meta['anchors']}
    projector = load_upstream_projector()
    yaw, pitch = math.radians(reading['yaw']), math.radians(reading['pitch'])
    eye = reading['position']
    forward = [-math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch)]
    camera = {'position': eye, 'target': [e + f for e, f in zip(eye, forward)],
              'fov': reading['fov'], 'aspect': reading['canvas']['aspect']}
    rows = []
    for mark in reading.get('landmarks', []):
        anchor = anchors.get(mark['name'])
        row = {'id': mark['name'], 'world': mark['world'], 'viewer_uv': mark['uv'],
               'viewer_frame_uv': mark['frameUv'], 'in_front': mark['inFront'], 'on_canvas': mark['onCanvas']}
        if anchor:
            du = mark['frameUv'][0] - anchor['uv'][0]
            dv = mark['frameUv'][1] - anchor['uv'][1]
            row.update(source_uv=anchor['uv'], source_pixel=anchor['pixel'],
                       frame_error_uv=round(math.hypot(du, dv), 5),
                       frame_error_painting_px=round(math.hypot(du * width, dv * height), 1))
        try:
            upstream = projector.project({'camera': camera, 'landmarks': [
                {'name': mark['name'], 'position': mark['world'], 'source': anchor['uv'] if anchor else [0.5, 0.5]}]})[0]
            row['upstream_canvas_uv'] = [round(x, 5) for x in upstream['projected']]
            row['upstream_vs_viewer_uv'] = round(math.dist(upstream['projected'], mark['uv']), 5)
        except ValueError as exc:
            row['upstream_error'] = str(exc)
        rows.append(row)
    missing = sorted(set(anchors) - {r['id'] for r in rows})
    try:
        shown = str(anchors_path.relative_to(ROOT))
    except ValueError:
        shown = str(anchors_path)
    return {'anchors_file': shown, 'painting_size': [width, height],
            'camera': camera, 'landmarks': rows, 'anchors_without_world_landmark': missing,
            'note': 'frame_error compares frameUv (start.aspect frame) with the measured painting uv. '
                    'Numbers only; composition is judged by looking at compare-front.jpg.'}


DRAG_SAMPLE_MS = 25      # one mouse sample per this much wall time
DRAG_MIN_SAMPLES = 3     # planned samples of any drag, the exact end point being the last


def play_drag(move, wait_ms, clock, a, b, ms, step_ms=DRAG_SAMPLE_MS):
    """Play one eased mouse gesture from a to b against the monotonic wall clock (ms long, <= ~900 px/s).

    Each sample is placed by elapsed real time, not by a count of calls, so a slow protocol call or screenshot
    frame skips the samples it made obsolete instead of stretching the drag. Event count is bounded by
    max(DRAG_MIN_SAMPLES, ceil(ms / step_ms)); the last move is always exactly b. Returns the number of moves."""
    planned = max(DRAG_MIN_SAMPLES, math.ceil(ms / step_ms))
    t0 = clock()
    moves = 0
    for i in range(1, planned):
        due = ms * i / planned
        elapsed = (clock() - t0) * 1000
        if elapsed < due:
            wait_ms(due - elapsed)
            elapsed = (clock() - t0) * 1000
        if elapsed >= ms:
            break  # running late: the remaining intermediate samples are obsolete
        u = elapsed / ms
        u = u * u * (3 - 2 * u)  # ease in and out
        move(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)
        moves += 1
    move(b[0], b[1])
    return moves + 1


# The film must hold every route window. Encoded duration is read back from the file; this much shortfall is
# rounding (trim to 10 ms, container/frame granularity at ~25 fps), anything more is a missing segment.
FILM_ROUNDING_S = 0.25


def film_coverage_problems(marks, ids, start_s, encoded_s, tolerance=FILM_ROUNDING_S):
    """Route windows (video_window_s, seconds on the recording clock) that run past the encoded film."""
    problems = []
    for (w0, w1), name in zip(marks, ids):
        end = w1 - start_s
        if end > encoded_s + tolerance:
            kept = max(0.0, encoded_s - (w0 - start_s))
            problems.append('%s is %s in walks.mp4: its window ends %.2f s into the film but the film is %.2f s '
                            '(%.2f of its %.2f s kept)' % (
                                name, 'entirely missing' if kept <= tolerance else 'cut short', end, encoded_s,
                                min(kept, w1 - w0), w1 - w0))
    return problems


def lerp(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


class TouchRig:
    """Real touch through CDP Input.dispatchTouchEvent: the browser's normal touch and pointer pipeline."""

    def __init__(self, page, cdp):
        self.page, self.cdp = page, cdp

    def send(self, kind, points):
        self.cdp.send('Input.dispatchTouchEvent', {
            'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i, 'radiusX': 6, 'radiusY': 6, 'force': 1}
                                          for i, (x, y) in points]})

    def mark(self, name):
        self.page.evaluate(TOUCH_MARK, name)

    def tap(self, point, ms=80):
        self.send('touchStart', [(0, point)])
        self.page.wait_for_timeout(ms)
        self.send('touchEnd', [])

    def hold_pad(self, centre, target, hold_ms):
        self.send('touchStart', [(0, centre)])
        for k in range(1, 9):
            self.send('touchMove', [(0, lerp(centre, target, k / 8))])
            self.page.wait_for_timeout(20)
        self.page.wait_for_timeout(hold_ms)
        self.send('touchEnd', [])

    def drag(self, a, b, ms):
        self.send('touchStart', [(0, a)])
        n = max(4, int(ms / 16))
        for k in range(1, n + 1):
            self.send('touchMove', [(0, lerp(a, b, k / n))])
            self.page.wait_for_timeout(ms / n)
        self.send('touchEnd', [])

    def together(self, centre, target, a, b, ms):
        """Finger 0 holds the pad while finger 1 drags the stage, both down at the same time."""
        self.send('touchStart', [(0, centre)])
        self.send('touchStart', [(0, centre), (1, a)])
        n = max(4, int(ms / 16))
        for k in range(1, n + 1):
            self.send('touchMove', [(0, lerp(centre, target, min(1.0, k / 6))), (1, lerp(a, b, k / n))])
            self.page.wait_for_timeout(ms / n)
        self.send('touchEnd', [])


# ---------------------------------------------------------------- runner

class Runner:
    def __init__(self, args, plan):
        self.args, self.plan = args, plan
        self.world = plan['world']
        self.out: Path = args.out
        self.deadline = time.monotonic() + args.max_minutes * 60
        self.settle = plan['settle_ms']
        self.files = []
        self.errors = []
        self.failures = []
        self.painting = painting_info(plan)
        self.viewport = compute_viewport(args.size_spec, tuple(self.painting['size']))
        self.base = None
        self.urls = {}
        self.result = {
            'tool': 'tools/capture/capture.py',
            'warning': 'Raw capture record. Nothing here is a visual judgment; inspect every image and video.',
            'started': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
            'world': self.world, 'sky_mode': plan['sky_mode'],
            'plan_file': str(args.plan), 'plan_sha256': digest(args.plan),
            'painting': {k: v for k, v in self.painting.items() if k not in ('source',)},
            'viewport': {'size_spec': args.size, 'css': list(self.viewport),
                         'aspect': round(self.viewport[0] / self.viewport[1], 5),
                         'aspect_error_vs_painting': round(
                             (self.viewport[0] / self.viewport[1]) / (self.painting['size'][0] / self.painting['size'][1]) - 1, 5)},
        }
        if plan['_sky_mode_defaulted']:
            self.result['sky_mode_note'] = 'plan has no sky_mode; Paris defaults to outdoor'
        defaulted = [d['view'] for d in plan['directions'] if d.get('_defaulted')]
        if defaulted:
            self.result['defaulted_directions'] = defaulted
        for line in self.painting['mismatches']:
            self.fail('painting size: ' + line)

    # -- infrastructure

    def fail(self, text):
        self.failures.append(text)

    def film_gate(self, notes):
        """Fail the capture when the encoded film carries the Playwright padding band (see check_film_padding)."""
        message = (notes.get('frame_check') or {}).get('rejected')
        if message:
            self.fail(message)

    def phase(self, name, fn, *args):
        """Run one phase; its failure is recorded and the others still run (a lost world or the clock ends all)."""
        try:
            fn(*args)
        except (WorldLoadError, TimeLimit):
            raise
        except Exception as exc:
            self.fail('%s: %s: %s' % (name, exc.__class__.__name__, str(exc).splitlines()[0][:600] if str(exc) else ''))

    def check_time(self, phase):
        if time.monotonic() > self.deadline:
            raise TimeLimit('time limit (--max-minutes) reached before ' + phase)

    def jpeg(self, page, name, *, scale='css', quality=88):
        """The real screen as it is (page chrome included): mobile and public-page evidence."""
        path = self.out / name
        page.screenshot(path=str(path), type='jpeg', quality=quality, scale=scale, animations='disabled')
        self.files.append(name)
        with Image.open(path) as image:
            return {'file': name, 'pixels': list(image.size), 'bytes': path.stat().st_size, 'source': 'page screenshot'}

    def clean_shot(self, page, name, quality=90):
        """The clean scene at the painting's aspect, read from the canvas so no overlay can be in it."""
        got = page.evaluate(CLEAN_CANVAS)
        if got.get('error'):
            raise CaptureError('clean capture failed: ' + got['error'])
        image = Image.open(io.BytesIO(base64.b64decode(got['dataUrl'].split(',', 1)[1])))
        image.load()
        if list(image.size) != [got['width'], got['height']]:
            raise CaptureError('canvas capture is %s, canvas reports %sx%s' % (image.size, got['width'], got['height']))
        rgb = image.convert('RGB')
        if all(lo == hi for lo, hi in rgb.getextrema()):
            raise CaptureError('canvas capture is a single flat colour (blank drawing buffer)')
        aspect = rgb.width / rgb.height
        error = aspect / (self.painting['size'][0] / self.painting['size'][1]) - 1
        if abs(error) > 0.01:
            raise CaptureError('canvas is %dx%d (aspect %.4f) but the painting is %s (aspect %.4f): not native '
                               'aspect, so not evidence for compare' % (rgb.width, rgb.height, aspect,
                                                                         self.painting['size'], self.painting['aspect']))
        path = self.out / name
        rgb.save(path, 'JPEG', quality=quality, optimize=True)
        self.files.append(name)
        return ({'file': name, 'pixels': list(rgb.size), 'bytes': path.stat().st_size, 'source': 'webgl canvas',
                 'overlays_in_image': False, 'aspect_error_vs_painting': round(error, 5)}, got['reading'])

    def listen(self, page, phase):
        def add(kind, text, location=None):
            self.errors.append({'phase': phase, 'kind': kind, 'text': text[:2000], 'location': location})
        page.on('console', lambda m: add('console.' + m.type, m.text, m.location)
                if m.type in ('error', 'warning', 'assert') else None)
        page.on('pageerror', lambda e: add('pageerror', str(e)))
        page.on('requestfailed', lambda r: add('requestfailed', '%s %s' % (r.url, r.failure)))
        page.on('response', lambda r: add('http.%d' % r.status, r.url) if r.status >= 400 else None)

    def context(self, browser, *, viewport, dsf=1, video_dir=None, mobile=None):
        options = dict(viewport={'width': viewport[0], 'height': viewport[1]}, device_scale_factor=dsf,
                       reduced_motion='no-preference', color_scheme='light')
        if video_dir:
            options.update(record_video_dir=str(video_dir),
                           record_video_size={'width': viewport[0], 'height': viewport[1]})
        if mobile:
            options.update(mobile)
        ctx = browser.new_context(**options)
        ctx.set_default_timeout(60_000)
        return ctx

    def wait_stage_ready(self, page):
        """Public page: the stage reports ready (or error) through its own data-status."""
        page.wait_for_selector('#stage', state='attached', timeout=30_000)
        try:
            page.wait_for_function(
                '() => { const s = document.querySelector("#stage"); '
                'return !!s && (s.dataset.status === "ready" || s.dataset.status === "error"); }', timeout=90_000)
        except Exception as exc:
            raise WorldLoadError('stage never reported ready or error for %s: %s' % (page.url, exc)) from exc
        if page.locator(SEL['stage_ready']).count() == 0:
            raise WorldLoadError('stage reported an error opening %s' % page.url)

    def wait_ready(self, page):
        """Diagnostic page: stage ready and the review API answering."""
        page.wait_for_function('() => window.__paintingReview !== undefined', timeout=30_000)
        try:
            reading = page.evaluate('() => window.__paintingReview.ready()')
        except Exception as exc:
            raise WorldLoadError('world did not load: %s' % exc) from exc
        self.wait_stage_ready(page)
        return reading

    def identity(self, reading):
        """The page shows the requested world: the landmark names must meet the world's measured anchors."""
        anchors = ROOT / self.plan['anchors']
        if not anchors.exists():
            return {'checked': False, 'reason': '%s not found' % self.plan['anchors']}
        ids = {a['id'] for a in json.loads(anchors.read_text(encoding='utf-8')).get('anchors', [])}
        names = {m['name'] for m in reading.get('landmarks', [])}
        out = {'checked': True, 'anchor_ids': sorted(ids), 'landmark_names': sorted(names),
               'shared': sorted(ids & names)}
        start = reading.get('start') or {}
        if start.get('aspect'):
            out['start_aspect'] = start['aspect']
            out['start_aspect_vs_painting'] = round(start['aspect'] / self.painting['aspect'] - 1, 5)
            if abs(out['start_aspect_vs_painting']) > 0.01:
                self.fail('world.start.aspect %.4f differs from the painting aspect %.4f by more than 1%%: the '
                          'start frame and the original cannot be compared whole' % (start['aspect'], self.painting['aspect']))
        if ids and names and not (ids & names):
            raise WorldLoadError('no landmark of the loaded scene matches an anchor of %s: the page is not showing '
                                 'world %r (does the build route ?world=%s?)' % (self.plan['anchors'], self.world, self.world))
        if ids and not names:
            self.fail('the loaded world exposes no landmarks, so landmark projection could not be recorded')
        return out

    def frames(self, page, n=3):
        page.evaluate('(n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); '
                      'requestAnimationFrame(f); })', n)

    def read(self, page):
        return page.evaluate('() => window.__paintingReview.read()')

    def point_open(self, page, x, y, selector):
        return page.evaluate(POINT_HIT, [x, y, selector])

    def visible(self, page, selector, what):
        """First visible match of a control, or a failure that names it (a blocker is real, never forced)."""
        locator = page.locator(selector + ':visible')
        if locator.count() == 0:
            raise CaptureError('%s (%s) is not visible on this page at %dx%d' % (
                what, selector, page.viewport_size['width'], page.viewport_size['height']))
        return locator.first

    @staticmethod
    def pose(reading):
        return {k: reading.get(k) for k in ('position', 'yaw', 'pitch', 'fov', 'eyeHeight', 'ground')}

    # -- phases

    def run(self):
        from importlib.metadata import version
        from playwright.sync_api import sync_playwright

        server = None
        if self.args.url:
            self.base = normalise_base(self.args.url)
            self.result['served'] = {'url': self.base, 'mode': 'external',
                                     'note': 'Base URL given with --url; no local server. Cold-load numbers come '
                                             'from the browser Resource Timing only, and the server may compress.'}
        else:
            dist = self.args.dist
            if not (dist / 'index.html').exists():
                raise CaptureError('%s/index.html not found; run npm run build first (or pass --dist or --url)' % dist)
            server = StaticServer(dist)
            self.base = server.url
            self.result['served'] = {'dist': str(dist), 'url': self.base, 'mode': 'local-dist',
                                     'index_sha256': digest(dist / 'index.html'),
                                     'note': 'Local uncompressed static server (no gzip/brotli); GitHub Pages compresses text.'}
        self.urls = {'public': build_url(self.base, self.world),
                     'diagnostic': build_url(self.base, self.world, review=True)}
        self.result['urls'] = self.urls
        self.out.mkdir(parents=True, exist_ok=True)
        self.result['git'] = {'head': git('rev-parse', 'HEAD'),
                              'dirty_paths': len((git('status', '--porcelain') or '').splitlines()),
                              'describe': git('describe', '--always', '--dirty')}
        try:
            with sync_playwright() as p:
                launch = dict(headless=self.args.headless, args=CHROME_FLAGS)
                if self.args.browser == 'chrome':
                    launch['channel'] = 'chrome'
                browser = p.chromium.launch(**launch)
                self.result['environment'] = {
                    'browser': self.args.browser, 'browser_version': browser.version,
                    'headless': self.args.headless, 'playwright': version('playwright'),
                    'python': platform.python_version(), 'platform': platform.platform(),
                    'chrome_flags': CHROME_FLAGS,
                }
                try:
                    self.phase('directions', self.directions, browser, server)
                    self.phase('walks', self.walks, browser)
                    if not self.args.skip_public:
                        self.phase('public-desktop', self.public_desktop, browser)
                    if not self.args.skip_mobile:
                        self.phase('mobile', self.mobile, browser, p)
                        self.phase('mobile-readings', self.mobile_readings, browser, p)
                finally:
                    browser.close()
        finally:
            if server:
                server.shutdown()
                server.server_close()
            if 'directions' in self.result:
                self.skeleton()
        if self.failures:
            raise CaptureError(' | '.join(self.failures))

    def directions(self, browser, server):
        self.check_time('directions')
        viewport = self.viewport
        ctx = self.context(browser, viewport=viewport)
        page = ctx.new_page()
        self.listen(page, 'directions')
        if server:
            server.take()
        t0 = time.monotonic()
        page.goto(self.urls['diagnostic'], wait_until='load')
        start = self.wait_ready(page)
        ready_s = time.monotonic() - t0
        page.wait_for_load_state('networkidle')
        served = server.take() if server else None
        timing = page.evaluate(RESOURCES)
        origin = timing['origin']
        same = [r for r in timing['resources'] if r['name'].startswith(origin)]
        cold = {
            'context': 'fresh browser context (empty cache), desktop diagnostic page at the painting aspect',
            'ready_seconds_wall': round(ready_s, 2),
            'viewer_load_ms': start.get('loadMs'),
            'resource_timing_same_origin': {
                'count': len(same) + 1,
                'transfer_bytes': sum(r['transferSize'] for r in same) + (timing['navigation'] or {}).get('transferSize', 0),
                'navigation': timing['navigation'], 'resources': same},
            'cross_origin_requests': [r['name'] for r in timing['resources'] if not r['name'].startswith(origin)],
        }
        if served is not None:
            cold.update(server_bytes_total=sum(e['bytes'] for e in served), server_requests=served)
        self.result['cold_load'] = cold
        self.result['environment']['gpu'] = page.evaluate(GPU)
        self.result['environment']['user_agent'] = page.evaluate('() => navigator.userAgent')
        self.result['identity'] = self.identity(start)
        self.result['page_overlays_diagnostic'] = page.evaluate(OVERLAY_AUDIT, OVERLAY_SELECTORS)
        self.result['clean_capture'] = {
            'method': 'WebGL canvas read in the same task as an in-place re-render (setLook with the pose just '
                      'read, which rounds yaw/pitch to 0.001 degree); no screenshot of the page',
            'why': 'page overlays (HUD, pad, caption, original thumbnail) cannot appear in these images',
            'viewport_css': list(viewport), 'device_pixel_ratio': 1}
        page.wait_for_timeout(self.settle)
        page.keyboard.press('KeyR')
        self.frames(page)
        start = self.read(page)
        self.result['start_reading'] = start
        s = start['start']
        shots = {}
        for d in self.plan['directions']:
            pitch = s['pitch'] if d.get('pitch', 'start') == 'start' else d['pitch']
            page.evaluate('([y, p]) => window.__paintingReview.setLook(y, p)', [s['yaw'] + d['yaw_offset'], pitch])
            self.frames(page)
            page.wait_for_timeout(250)
            shot, reading = self.clean_shot(page, 'dir-%s.jpg' % d['view'])
            shots[d['view']] = {**shot, 'requested': {'yaw': s['yaw'] + d['yaw_offset'], 'pitch': pitch},
                                'defaulted': bool(d.get('_defaulted')),
                                'pose': self.pose(reading), 'viewport': list(viewport),
                                'renderer': reading.get('renderer'), 'reading': reading}
        page.keyboard.press('KeyR')
        self.frames(page)
        after = self.read(page)
        self.result['directions'] = shots
        self.result['reset_after_directions'] = {
            'pose': self.pose(after),
            'position_delta_m': round(math.dist(after['position'], start['position']), 4),
            'yaw_delta_deg': round(after['yaw'] - start['yaw'], 3),
            'pitch_delta_deg': round(after['pitch'] - start['pitch'], 3)}
        anchors = ROOT / self.plan['anchors']
        if anchors.exists():
            self.result['projection_front'] = projections(shots['front']['reading'], anchors)
        self.result['frames_directions_viewer'] = after.get('frames')
        compare = side_by_side(ROOT / self.plan['original'], self.out / 'dir-front.jpg', self.out / 'compare-front.jpg',
                               original_label=self.painting['caption'],
                               render_label='World render: front at reset, %dx%d, %s' % (
                                   viewport[0], viewport[1], self.result['git'].get('describe') or 'unknown'))
        self.files.append('compare-front.jpg')
        self.result['compare_front'] = {**compare, 'original_caption': self.painting['caption']}
        ctx.close()

    # -- aimed steps: closed loop on the real pose, driven only by real keys and a real mouse drag

    def stage_box(self, page):
        """(x, y, w, h) of the look surface clipped to the viewport, CSS px; every drag stays inside it."""
        box = page.locator(SEL['stage_view']).first.bounding_box()
        if not box:
            raise CaptureError('the look surface %s has no box to drag on' % SEL['stage_view'])
        vw, vh = page.viewport_size['width'], page.viewport_size['height']
        x0, y0 = max(0.0, box['x']), max(0.0, box['y'])
        x1, y1 = min(float(vw), box['x'] + box['width']), min(float(vh), box['y'] + box['height'])
        if x1 - x0 < 40 or y1 - y0 < 40:
            raise CaptureError('the look surface %s is too small on screen to drag: %s' % (SEL['stage_view'], box))
        return x0, y0, x1 - x0, y1 - y0

    def drag_look(self, page, dx, dy, where):
        """One real mouse drag on the stage, (dx, dy) clamped so both ends lie inside the look surface (and the
        line between them, the box being convex). Mouse look is positional, so the turn it makes does not depend
        on when the host gets to poll. Returns the (dx, dy) actually dragged."""
        x, y, w, h = self.stage_box(page)
        mx, my = max(8.0, w * 0.06), max(8.0, h * 0.06)
        dx = max(-(w - 2 * mx), min(w - 2 * mx, dx))
        dy = max(-(h - 2 * my), min(h - 2 * my, dy))
        cx, cy = x + w / 2, y + h / 2
        a, b = (cx - dx / 2, cy - dy / 2), (cx + dx / 2, cy + dy / 2)
        for px, py in (a, b):
            hit = self.point_open(page, px, py, SEL['stage_view'])
            if not hit['hit']:
                raise CaptureError('%s: the mouse drag point (%d, %d) is covered by %s, not the look surface' % (
                    where, px, py, hit.get('element')))
        ms = max(200, math.hypot(dx, dy) / 0.9)  # at most ~900 px/s, never a jerk
        page.mouse.move(*a)
        page.mouse.down()
        try:
            play_drag(lambda px, py: page.mouse.move(px, py), page.wait_for_timeout, time.monotonic, a, b, ms)
        finally:
            page.mouse.up()
        self.frames(page, 2)  # the viewer consumes accumulated look on its next frame
        return dx, dy

    def hold_polled(self, page, key, keep_going, max_ms, poll_ms=25):
        """Hold one key, polling the pose; keep_going(reading, elapsed_ms) False releases it. Always releases."""
        t0 = time.monotonic()
        reading, waited = None, 0
        page.keyboard.down(key)
        try:
            while True:
                page.wait_for_timeout(poll_ms)
                waited += poll_ms
                reading = self.read(page)
                elapsed = max(waited, (time.monotonic() - t0) * 1000)
                if elapsed >= max_ms or not keep_going(reading, elapsed):
                    break
        finally:
            page.keyboard.up(key)
        return reading, elapsed

    def turn_to(self, page, yaw_of, tol_deg, deadline, where='turn', progress=None):
        """Turn by real stage mouse drags until the yaw error (yaw_of(reading) - yaw, degrees) is inside tol_deg.
        Q/E holds are timed, so a late host poll overshoots them; a drag of dx px turns dx * DRAG_DEG_PER_PX
        (src/controls.ts MOUSE_LOOK_RADIANS_PER_PX) however late it is polled. Each drag's measured turn is
        checked against that sensitivity, so a drag that did not land as ordinary mouse look fails loudly."""
        for _ in range(8):
            reading = self.read(page)
            err = wrap_deg(yaw_of(reading) - reading['yaw'])
            if abs(err) <= tol_deg:
                return reading
            if time.monotonic() > deadline:
                raise CaptureError('%s timed out turning: still %.1f degrees off' % (where, err))
            dx, _ = self.drag_look(page, err / DRAG_DEG_PER_PX, 0, where)
            after = self.read(page)
            turned, wanted = wrap_deg(after['yaw'] - reading['yaw']), dx * DRAG_DEG_PER_PX
            if progress is not None:
                progress['turn_drags'] += 1
                progress['drag_px'] = round(progress['drag_px'] + abs(dx), 1)
            # yaw is wrapped, so a 180 degree drag may read back as -180: compare as circular angles
            if abs(wrap_deg(turned - wanted)) > max(1.0, 0.1 * abs(wanted)):
                raise CaptureError('%s: a %+.0f px stage drag turned %+.1f degrees, not the %+.1f of the ordinary '
                                   'mouse sensitivity (pi/800 rad per px)' % (where, dx, turned, wanted))
        reading = self.read(page)
        err = wrap_deg(yaw_of(reading) - reading['yaw'])
        if abs(err) > tol_deg:
            raise CaptureError('%s could not settle the turn within %.1f degrees: still %.1f off' % (
                where, tol_deg, err))
        return reading

    def walk_to(self, page, step, route, index, record, limits, progress=None):
        """Real W holds toward [x, z], re-aimed (by stage drag) from the measured position before every hold, so
        cross-track drift is corrected. Far out a polled hold stops short of the target; inside WALK_NEAR_M only
        bounded sub-holds are used, each sized from the remaining distance and the measured metres per requested
        sub-holds' measured lag (metres walked beyond the requested time), so a host that polls late cannot run
        one long hold past the waypoint. If a hold
        does pass it, the measured displacement shows it and the next hold walks back. progress (a dict) gets the
        measured path, hold, overshoot and turn counts."""
        tx, tz = step['walk_to']
        tol_m = step.get('tol_m', AIM_STEP_DEFAULTS['tol_m'])
        progress = progress if progress is not None else new_walk_progress()
        start = self.read(page)['position']
        budget_ms = step.get('timeout_ms') or max(4000, 2400 * math.hypot(tx - start[0], tz - start[2]) / WALK_SPEED + 3000)
        deadline = time.monotonic() + budget_ms / 1000
        where = '%s step %d (walk_to [%g, %g])' % (route['id'], index, tx, tz)
        turn_pool = TURN_CREDIT_MAX_S  # seconds of turning still creditable to the deadline
        stalls, lag_ms = 0, 0.0  # lag: how much longer W really stays down than a sub-hold requests (late host)
        window = [0.0, 0.0]  # moved, expected metres since the last obstruction judgement
        last, leg = start, None  # leg: (from, unit, metres) of the previous hold, to see it pass the waypoint
        for _ in range(48):
            reading = self.read(page)
            pos = reading['position']
            # Path from successive fresh reads (each after key-up), so frames walked after a poll still count.
            progress['path_m'] += math.hypot(pos[0] - last[0], pos[2] - last[2])
            last = pos
            if leg and (pos[0] - leg[0][0]) * leg[1][0] + (pos[2] - leg[0][2]) * leg[1][1] > leg[2] + tol_m:
                progress['overshoots'] += 1
            leg = None
            dist = math.hypot(tx - pos[0], tz - pos[2])
            if dist <= tol_m:
                return reading
            if time.monotonic() > deadline:
                raise CaptureError('%s timed out after %d ms, %.2f m short, at (%.2f, %.2f)' % (
                    where, budget_ms, dist, pos[0], pos[2]))
            err = abs(wrap_deg(bearing_yaw(pos, tx, tz) - reading['yaw']))
            if err > 6 or (err > 1 and dist * math.sin(math.radians(min(err, 90))) > tol_m * 0.5):
                turn_t0 = time.monotonic()
                try:
                    reading = self.turn_to(page, lambda r: bearing_yaw(r['position'], tx, tz), 1.0,
                                           deadline + turn_pool, where, progress)
                finally:
                    credit = min(turn_pool, time.monotonic() - turn_t0)
                    deadline += credit
                    turn_pool -= credit
                pos = reading['position']
                dist = math.hypot(tx - pos[0], tz - pos[2])
            before = pos
            ux, uz = (tx - pos[0]) / dist, (tz - pos[2]) / dist
            if dist > WALK_NEAR_M:
                stop_at = dist - WALK_NEAR_M * 0.6  # along-track metres; leaves the rest to sub-holds

                def keep_going(r, _elapsed):
                    p = r['position']
                    return (p[0] - before[0]) * ux + (p[2] - before[2]) * uz < stop_at

                after, held_ms = self.hold_polled(page, 'KeyW', keep_going, 1000 * stop_at / WALK_SPEED + 250)
                expected = WALK_SPEED * held_ms / 1000
            else:
                ms = min(WALK_SUBHOLD_MAX_MS, max(16.0, 1000 * dist * 0.8 / WALK_SPEED - lag_ms))
                page.keyboard.down('KeyW')
                try:
                    page.wait_for_timeout(ms)
                finally:
                    page.keyboard.up('KeyW')
                after = self.read(page)
                expected = WALK_SPEED * ms / 1000
            p = after['position']
            moved = math.hypot(p[0] - before[0], p[2] - before[2])
            progress['holds'] += 1
            leg = (before, (ux, uz), dist)
            if dist <= WALK_NEAR_M and moved > expected * 0.5:
                lag_ms = min(400.0, max(0.0, 1000 * moved / WALK_SPEED - ms))
            window[0] += moved
            window[1] += expected
            if window[1] < WALK_SPEED * 0.3:
                continue  # too little held yet to judge an obstruction (frame quantisation)
            w_moved, w_expected = window
            window[:] = [0.0, 0.0]
            if w_moved >= w_expected * limits['obstruction_ratio']:
                stalls = 0
                continue
            stalls += 1
            if stalls < 2:
                continue
            progress['path_m'] += math.hypot(p[0] - last[0], p[2] - last[2])
            row = {'step': index, 'what': self.describe(step), 'position': p, 'yaw': after['yaw'],
                   'pitch': after['pitch'], 'can_stand': (after.get('ground') or {}).get('canStand'),
                   'moved_m': round(w_moved, 3), 'expected_m': round(w_expected, 3),
                   'ratio': round(w_moved / w_expected, 3) if w_expected else None, 'obstructed': True,
                   **walk_progress_fields(progress)}
            record['trace'].append(row)
            if step.get('expect_obstruction'):
                return after
            record['obstructions'].append(row)
            raise CaptureError(
                '%s is blocked: stopped at (%.2f, %.2f) %.2f m short of the target after covering %.2f m of '
                'about %.2f m held, can_stand=%s. The harness does not route around walls or teleport: '
                'move the waypoint or fix the world (or mark the step "expect_obstruction": true)' % (
                    where, p[0], p[2], math.hypot(tx - p[0], tz - p[2]), w_moved, w_expected, row['can_stand']))
        raise CaptureError('%s did not converge within 48 corrections' % where)

    def face_toward(self, page, step, route, index):
        target = step['face_toward']
        tol = step.get('tol_deg', AIM_STEP_DEFAULTS['tol_deg'])
        where = '%s step %d' % (route['id'], index)
        deadline = time.monotonic() + step.get('timeout_ms', 8000) / 1000
        pool = TURN_CREDIT_MAX_S  # real drag time (a narrow stage needs several drags for a long turn) is not slot time
        for _ in range(8):
            reading = self.read(page)
            yaw, pitch = aim_angles(reading['position'], target)
            dyaw, dpitch = wrap_deg(yaw - reading['yaw']), pitch - reading['pitch']
            if abs(dyaw) <= tol and abs(dpitch) <= tol:
                return reading
            if time.monotonic() > deadline:
                break
            t0 = time.monotonic()
            try:
                self.drag_look(page, dyaw / DRAG_DEG_PER_PX, dpitch / DRAG_DEG_PER_PX, where)
            finally:
                credit = min(pool, time.monotonic() - t0)
                deadline += credit
                pool -= credit
        reading = self.read(page)
        yaw, pitch = aim_angles(reading['position'], target)
        if abs(wrap_deg(yaw - reading['yaw'])) > tol * 2 or abs(pitch - reading['pitch']) > tol * 2:
            raise CaptureError('%s step %d (face_toward %s) could not aim: yaw %.1f vs %.1f, pitch %.1f vs %.1f' % (
                route['id'], index, target, reading['yaw'], yaw, reading['pitch'], pitch))
        return reading

    def run_step(self, page, step, route, index, record, limits):
        if 'walk_to' in step or 'face_toward' in step:
            before = self.read(page)['position']
            progress = new_walk_progress() if 'walk_to' in step else None
            rows = len(record['trace'])

            def row(after, **extra):
                return {'step': index, 'what': self.describe(step), 'position': after['position'], 'yaw': after['yaw'],
                        'pitch': after['pitch'], 'can_stand': (after.get('ground') or {}).get('canStand'),
                        'moved_m': round(math.hypot(after['position'][0] - before[0],
                                                    after['position'][2] - before[2]), 3),
                        'expected_m': None, 'ratio': None, 'obstructed': False,
                        **(walk_progress_fields(progress) if progress else {}), **extra}
            try:
                if 'walk_to' in step:
                    self.walk_to(page, step, route, index, record, limits, progress)
                else:
                    self.face_toward(page, step, route, index)
            except CaptureError as exc:
                if progress is not None and len(record['trace']) == rows:
                    # Keep the travel of an unfinished walk, so the route's path length stays true.
                    record['trace'].append(row(self.read(page), error=str(exc)))
                raise
            after = self.read(page)
            if len(record['trace']) == rows:
                record['trace'].append(row(after))
            if 'walk_to' in step and not step.get('expect_obstruction'):
                # Independent of walk_to's own loop: the pose read afresh must be at the waypoint.
                tx, tz = step['walk_to']
                tol_m = step.get('tol_m', AIM_STEP_DEFAULTS['tol_m'])
                off = math.hypot(tx - after['position'][0], tz - after['position'][2])
                if off > tol_m + 0.005:
                    raise CaptureError('%s step %d (walk_to [%g, %g]): the final pose (%.2f, %.2f) is %.2f m from '
                                       'the waypoint, beyond tol_m %g' % (route['id'], index, tx, tz,
                                                                          after['position'][0], after['position'][2],
                                                                          off, tol_m))
            return
        before = self.read(page)['position'] if ('hold' in step or 'drag' in step) else None
        if 'hold' in step:
            for key in step['hold']:
                page.keyboard.down(key)
            page.wait_for_timeout(step['ms'])
            for key in reversed(step['hold']):
                page.keyboard.up(key)
        elif 'drag' in step:
            viewport = page.viewport_size
            cx, cy = viewport['width'] / 2, viewport['height'] / 2
            hit = self.point_open(page, cx, cy, SEL['stage_view'])
            if not hit['hit']:
                raise CaptureError('%s step %d: the mouse drag point (%d, %d) is covered by %s, not the look surface' % (
                    route['id'], index, cx, cy, hit['element']))
            dx, dy = step['drag']
            ms = step.get('ms', 400)
            n = max(4, int(ms / 16))
            page.mouse.move(cx, cy)
            page.mouse.down()
            for i in range(1, n + 1):
                page.mouse.move(cx + dx * i / n, cy + dy * i / n)
                page.wait_for_timeout(ms / n)
            page.mouse.up()
        elif 'wait' in step:
            page.wait_for_timeout(step['wait'])
        elif 'snapshot' in step:
            shot, reading = self.clean_shot(page, '%s.jpg' % step['snapshot'])
            record['snapshots'].append({**shot, 'pose': self.pose(reading), 'landmarks': reading.get('landmarks')})
        if before is not None:
            after = self.read(page)
            row = {'step': index, 'what': self.describe(step), 'position': after['position'],
                   'yaw': after['yaw'], 'pitch': after['pitch'],
                   'can_stand': (after.get('ground') or {}).get('canStand'), 'obstructed': False}
            if 'hold' in step:
                row.update(step_trace(before, after['position'], step['hold'], step['ms'], limits['obstruction_ratio']))
            else:
                row.update(moved_m=round(math.hypot(after['position'][0] - before[0], after['position'][2] - before[2]), 3),
                           expected_m=None, ratio=None, obstructed=False)
            record['trace'].append(row)
            if row['obstructed'] and not step.get('expect_obstruction'):
                record['obstructions'].append(row)

    def walks(self, browser):
        self.check_time('walks')
        viewport = self.viewport
        limits = self.plan['limits']
        with tempfile.TemporaryDirectory(prefix='painting-capture-video-') as video_dir:
            ctx = self.context(browser, viewport=viewport, video_dir=Path(video_dir))
            page = ctx.new_page()
            video_t0 = time.monotonic()
            self.listen(page, 'walks')
            page.goto(self.urls['diagnostic'], wait_until='load')
            self.wait_ready(page)
            page.bring_to_front()
            page.wait_for_timeout(self.settle)
            routes, marks, misses = [], [], []
            for route in self.plan['routes']:
                self.check_time(route['id'])
                t_start = time.monotonic() - video_t0
                page.keyboard.press('KeyR')
                page.wait_for_timeout(self.settle)
                start = self.read(page)
                page.evaluate(FRAME_SAMPLER_START)
                record = {'id': route['id'], 'purpose': route.get('purpose', ''), 'steps': route['steps'],
                          'input': 'Real input from %s: R reset, then %s' % (
                              self.args.plan.name, '; '.join(self.describe(s) for s in route['steps'])),
                          'start_pose': self.pose(start), 'snapshots': [], 'trace': [], 'obstructions': []}
                t_walk = time.monotonic()
                step_error = None
                for index, step in enumerate(route['steps']):
                    try:
                        self.run_step(page, step, route, index, record, limits)
                    except CaptureError as exc:
                        step_error = str(exc)
                        self.fail(step_error)
                        break
                record['walk_seconds_wall'] = round(time.monotonic() - t_walk, 2)
                times = page.evaluate(FRAME_SAMPLER_STOP)
                end = self.read(page)
                record['end_pose'] = self.pose(end)
                record['straight_line_m'] = round(math.hypot(end['position'][0] - start['position'][0],
                                                             end['position'][2] - start['position'][2]), 3)
                record['path_length_m'] = path_length(start['position'], record['trace'], end['position'])
                record['frames_raf'] = interval_stats(times)
                record['frames_viewer'] = end.get('frames')
                record['endpoint'], _ = self.clean_shot(page, '%s.jpg' % route['id'])
                record['endpoint_landmarks'] = end.get('landmarks')
                if step_error:
                    record['step_error'] = step_error
                for row in record['obstructions']:
                    self.fail('%s step %d (%s) was obstructed: moved %.2f m of the %.2f m the keys should cover '
                              '(%.0f%%), ended at (%.2f, %.2f), can_stand=%s. The walk is blocked, not tuned '
                              'around: change the plan route or the world (or mark the step '
                              '"expect_obstruction": true if a wall is the point)' % (
                                  route['id'], row['step'], row['what'], row['moved_m'], row['expected_m'],
                                  100 * row['ratio'], row['position'][0], row['position'][2], row['can_stand']))
                region = route.get('end_region')
                if region:
                    pos = end['position']
                    dist = math.hypot(pos[0] - region['centre'][0], pos[2] - region['centre'][1])
                    ok = dist <= region['radius']
                    record['end_region'] = {'centre': region['centre'], 'radius': region['radius'],
                                            'measured_xz': [pos[0], pos[2]], 'distance_m': round(dist, 3),
                                            'inside': ok}
                    if not ok:
                        misses.append('%s ended at (%.2f, %.2f), %.2f m from end_region centre (%g, %g), '
                                      'radius %g m; start (%.2f, %.2f), walked %.2f m straight line, %.2f m along '
                                      'the path; full pose and %s kept' % (
                                          route['id'], pos[0], pos[2], dist, region['centre'][0],
                                          region['centre'][1], region['radius'], start['position'][0],
                                          start['position'][2], record['straight_line_m'], record['path_length_m'],
                                          record['endpoint']['file']))
                record['video_window_s'] = [round(t_start, 2), round(time.monotonic() - video_t0, 2)]
                routes.append(record)
                marks.append(record['video_window_s'])
            page.wait_for_timeout(500)
            video = page.video
            ctx.close()
            raw = Path(video.path())
            start_s = marks[0][0] - 0.3
            duration = marks[-1][1] - start_s + 0.5
            self.result['walk_video'] = transcode(raw, self.out / 'walks.mp4', start_s, duration,
                                                  limits['max_walk_video_seconds'])
            self.files.append(self.result['walk_video']['file'])
            self.film_gate(self.result['walk_video'])
            encoded = self.result['walk_video'].get('encoded_s')
            if encoded:  # the usable film is kept either way; only the capture is marked failed
                for problem in film_coverage_problems(marks, [r['id'] for r in routes], start_s, encoded):
                    self.fail(problem)
        self.result['routes'] = routes
        self.result['reached'] = {
            'min_travel_m': limits['min_travel_m'], 'min_endpoint_separation_m': limits['min_endpoint_separation_m'],
            'floors_note': 'defaults are the upstream validator floors (0.3 m); small rooms are not asked for more',
            'endpoint_gap_m': {'%s/%s' % (a['id'], b['id']): round(math.dist(a['end_pose']['position'],
                                                                              b['end_pose']['position']), 3)
                               for i, a in enumerate(routes) for b in routes[i + 1:]}}
        for problem in endpoint_checks(routes, limits):
            self.fail(problem)
        if misses:
            self.fail('route end outside planned region: ' + ' | '.join(misses))

    @staticmethod
    def describe(step):
        if 'hold' in step:
            return 'hold %s %d ms' % ('+'.join(step['hold']), step['ms'])
        if 'drag' in step:
            return 'mouse drag (%+d, %+d) px over %d ms' % (step['drag'][0], step['drag'][1], step.get('ms', 400))
        if 'wait' in step:
            return 'stop %d ms' % step['wait']
        if 'walk_to' in step:
            return 'walk to (%g, %g) by W holds and stage-drag turns' % tuple(step['walk_to'])
        if 'face_toward' in step:
            return 'face (%g, %g, %g) by mouse drag' % tuple(step['face_toward'])
        return 'snapshot ' + step['snapshot']

    def public_desktop(self, browser):
        """The real public page on a normal desktop, driven by real keys and clicks. No review API exists here."""
        self.check_time('public-desktop')
        viewport = self.plan.get('desktop', {}).get('viewport', list(self.args.desktop_viewport))
        ctx = self.context(browser, viewport=viewport)
        page = ctx.new_page()
        self.listen(page, 'public-desktop')
        record = {'label': 'real public page, desktop Chrome, %dx%d CSS, mouse and keyboard' % tuple(viewport),
                  'url': self.urls['public'], 'viewport': list(viewport), 'shots': {}}
        self.result['public_desktop'] = record
        page.goto(self.urls['public'], wait_until='load')
        self.wait_stage_ready(page)
        page.wait_for_timeout(self.settle)
        record['review_api_absent_on_public_page'] = page.evaluate('() => window.__paintingReview === undefined')
        record['layout'] = page.evaluate(LAYOUT)
        shots = record['shots']

        def shot(name, note):
            self.frames(page)
            page.wait_for_timeout(250)
            shots[name] = {**self.jpeg(page, 'public-desktop-%s.jpg' % name, quality=84), 'note': note}

        shot('initial', 'Public page at load, before any input')
        # Real keys on the page: hold W (the world is where the start pose looks), then turn with E.
        page.keyboard.press('KeyR')
        page.keyboard.down('KeyW')
        page.wait_for_timeout(900)
        page.keyboard.up('KeyW')
        page.keyboard.down('KeyE')
        page.wait_for_timeout(500)
        page.keyboard.up('KeyE')
        shot('walked', 'After real key holds W 900 ms and E 500 ms')
        try:
            self.visible(page, SEL['compare_open'], 'Compare').click()
            page.wait_for_selector(SEL['compare_dialog'], timeout=10_000)
            page.wait_for_timeout(600)
            shots['compare'] = {**self.jpeg(page, 'public-desktop-compare.jpg', quality=84),
                                'note': 'Compare dialog opened with the mouse'}
            page.locator(SEL['compare_close']).first.click()
            page.wait_for_function('() => !document.querySelector("dialog#compare[open]")', timeout=10_000)
        except CaptureError as exc:
            self.fail('public-desktop: ' + str(exc))
        try:
            original = self.visible(page, SEL['original_open'], 'the original inspector opener')
            original.click()
            page.wait_for_selector(SEL['original_dialog'], timeout=10_000)
            page.wait_for_timeout(600)
            shots['original'] = {**self.jpeg(page, 'public-desktop-original.jpg', quality=84),
                                 'note': 'Original inspector opened with the mouse'}
            page.locator(SEL['original_close']).first.click()
            page.wait_for_function('() => !document.querySelector("dialog#original[open]")', timeout=10_000)
        except CaptureError as exc:
            self.fail('public-desktop: ' + str(exc))
        try:
            self.visible(page, SEL['reset'], 'Reset').click()
            shot('reset', 'After clicking Reset')
        except CaptureError as exc:
            self.fail('public-desktop: ' + str(exc))
        record['difference_from_initial'] = {
            name: image_difference(self.out / shots['initial']['file'], self.out / shots[name]['file'])
            for name in ('walked', 'reset') if name in shots}
        record['has_touch_class_after_mouse_use'] = page.evaluate('() => document.documentElement.classList.contains("has-touch")')
        ctx.close()

    def mobile_context(self, browser, p, *, dsf, video_dir=None):
        cfg = self.plan.get('mobile', {})
        viewport = cfg.get('viewport', [390, 844])
        ua = p.devices['Pixel 7']['user_agent']
        ctx = self.context(browser, viewport=viewport, dsf=dsf, video_dir=video_dir,
                           mobile={'is_mobile': True, 'has_touch': True, 'user_agent': ua})
        return ctx, viewport

    def touch_sequence(self, page, rig, cfg, after, record):
        """Pad hold, one-finger drag, then pad plus a second finger together; `after(name, note)` observes each.

        Returns the stage box and look-start point used. A control that is not there or is covered is a failure,
        recorded, and the gestures that need it are skipped; nothing is dispatched at a guessed place.
        """
        stage = page.locator(SEL['stage_view']).bounding_box()
        record['stage_box_css'] = stage
        pad = page.locator(SEL['joystick'])
        visible = pad.is_visible()
        if not visible:
            # The pad may be revealed by the first touch: give it one real tap on the look surface.
            rig.tap((stage['x'] + stage['width'] * 0.5, stage['y'] + stage['height'] * 0.3))
            page.wait_for_timeout(300)
            visible = pad.is_visible()
            record['pad_revealed_by_first_touch'] = visible
        record['joystick_visible'] = visible
        record['has_touch_class'] = page.evaluate('() => document.documentElement.classList.contains("has-touch")')
        a = None
        for fx, fy in ((0.65, 0.4), (0.5, 0.3), (0.7, 0.55), (0.35, 0.35)):
            candidate = (stage['x'] + stage['width'] * fx, stage['y'] + stage['height'] * fy)
            hit = self.point_open(page, candidate[0], candidate[1], SEL['stage_view'])
            covered = self.point_open(page, candidate[0], candidate[1], SEL['joystick'])['hit']
            if hit['hit'] and not covered:
                a = candidate
                break
        record['look_start_css'] = a
        centre = target = together_target = None
        if visible:
            box = pad.bounding_box()
            record['joystick_box_css'] = box
            centre = (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
            if not self.point_open(page, centre[0], centre[1], SEL['joystick'])['hit']:
                self.fail('mobile: the centre of #joystick is covered by another element')
                centre = None
            else:
                travel = box['width'] / 2 * 0.62  # src/controls.ts JOYSTICK_TRAVEL
                vx, vy = cfg.get('joystick_vector', [0, -0.85])
                target = (centre[0] + vx * travel, centre[1] + vy * travel)
                # The pad is held again with the second finger, after the drag has turned the view: a plan may
                # point it elsewhere (mobile.together_vector) when the first direction now faces a wall.
                tx, ty = cfg.get('together_vector', [vx, vy])
                together_target = (centre[0] + tx * travel, centre[1] + ty * travel)
        else:
            self.fail('mobile: #joystick is not visible on the phone page, even after a first touch')
        if a is None:
            self.fail('mobile: no point of #stage-view is free of the controls to start a look drag')
        dx, dy = cfg.get('drag_px', [-140, 0])
        if centre:
            hold_ms = cfg.get('joystick_ms', 1600)
            rig.hold_pad(centre, target, hold_ms)
            after('joystick', 'After holding the touch pad at %s of travel for %d ms' % (cfg.get('joystick_vector', [0, -0.85]), hold_ms))
        if a:
            rig.drag(a, (a[0] + dx, a[1] + dy), cfg.get('drag_ms', 700))
            after('drag', 'After a one-finger touch drag of (%+d, %+d) CSS px on the stage' % (dx, dy))
        if centre and a:
            rig.mark('together:start')
            rig.together(centre, together_target, a, (a[0] - dx, a[1] - dy), cfg.get('together_ms', 1200))
            rig.mark('together:end')
            after('together', 'Pad held with one finger while a second finger drags the opposite way')

    def mobile(self, browser, p):
        self.check_time('mobile')
        cfg = self.plan.get('mobile', {})
        dsf = cfg.get('device_scale_factor', 3)
        scale = cfg.get('screenshot_scale', 'device')
        record = {'label': {
            'emulated': True, 'real_device': False,
            'method': 'Desktop %s with Playwright device emulation: %dx%d CSS viewport, DPR %s, touch, '
                      'mobile user agent (Pixel 7 string). Touch via CDP Input.dispatchTouchEvent.' % (
                          self.args.browser, *cfg.get('viewport', [390, 844]), dsf)},
            'url': self.urls['public'], 'shots': {}}
        self.result['mobile'] = record
        with tempfile.TemporaryDirectory(prefix='painting-capture-mobile-') as video_dir:
            ctx, viewport = self.mobile_context(browser, p, dsf=dsf, video_dir=Path(video_dir))
            record['viewport'], record['device_scale_factor'] = viewport, dsf
            page = ctx.new_page()
            video_t0 = time.monotonic()
            self.listen(page, 'mobile')
            page.goto(self.urls['public'], wait_until='load')
            self.wait_stage_ready(page)
            record['review_api_absent_on_public_page'] = page.evaluate('() => window.__paintingReview === undefined')
            page.wait_for_timeout(self.settle)
            record['layout'] = page.evaluate(LAYOUT)
            layout = record['layout']
            if layout['document'][0] > layout['inner'][0] + 1:
                self.fail('mobile: the page scrolls sideways (document %s wider than the %s viewport)' % (
                    layout['document'], layout['inner']))
            t_video_start = time.monotonic() - video_t0
            cdp = ctx.new_cdp_session(page)
            rig = TouchRig(page, cdp)
            shots = record['shots']
            page.evaluate(TOUCH_SAMPLER_START)

            def shot(name, note):
                self.frames(page)
                page.wait_for_timeout(250)
                shots[name] = {**self.jpeg(page, 'mobile-emulated-%s.jpg' % name, scale=scale, quality=82), 'note': note}

            shot('initial', 'Public page at load, before any input')
            boxes = {}
            for key, label in (('joystick', 'walk pad'), ('compare_open', 'Compare'), ('reset', 'Reset'),
                               ('original_open', 'original thumbnail')):
                locator = page.locator(SEL[key] + ':visible')
                box = locator.first.bounding_box() if locator.count() else None
                boxes[key] = box
                inside = bool(box) and box['x'] >= -0.5 and box['y'] >= -0.5 and \
                    box['x'] + box['width'] <= viewport[0] + 0.5 and box['y'] + box['height'] <= viewport[1] + 0.5
                if key != 'joystick' and not inside:  # the pad may legitimately appear only after a first touch
                    self.fail('mobile: %s is %s at %dx%d' % (
                        label, 'not fully inside the viewport' if box else 'not visible', viewport[0], viewport[1]))
            record['control_boxes_css_before_touch'] = boxes

            self.touch_sequence(page, rig, cfg, shot, record)

            try:
                self.visible(page, SEL['compare_open'], 'Compare').tap()
                page.wait_for_selector(SEL['compare_dialog'], timeout=10_000)
                page.wait_for_timeout(600)
                shots['compare'] = {**self.jpeg(page, 'mobile-emulated-compare.jpg', scale=scale, quality=82),
                                    'note': 'Compare dialog opened by tapping Compare'}
                page.locator(SEL['compare_close']).first.tap()
                page.wait_for_function('() => !document.querySelector("dialog#compare[open]")', timeout=10_000)
            except CaptureError as exc:
                self.fail('mobile: ' + str(exc))
            try:
                self.visible(page, SEL['original_open'], 'the original inspector opener').tap()
                page.wait_for_selector(SEL['original_dialog'], timeout=10_000)
                page.wait_for_timeout(600)
                shots['original'] = {**self.jpeg(page, 'mobile-emulated-original.jpg', scale=scale, quality=82),
                                     'note': 'Original inspector opened by tapping the original thumbnail'}
                page.locator(SEL['original_close']).first.tap()
                page.wait_for_function('() => !document.querySelector("dialog#original[open]")', timeout=10_000)
            except CaptureError as exc:
                self.fail('mobile: ' + str(exc))
            try:
                self.visible(page, SEL['reset'], 'Reset').tap()
                shot('reset', 'After tapping Reset')
            except CaptureError as exc:
                self.fail('mobile: ' + str(exc))
            page.wait_for_timeout(400)
            sampler = page.evaluate(TOUCH_SAMPLER_STOP)
            record['touch_frames'] = touch_interval_stats(sampler['frames'])
            record['two_touch_proof'] = touch_proof(sampler)
            if not record['two_touch_proof']['genuine_two_touch']:
                self.fail('mobile: two-touch proof failed: ' + record['two_touch_proof'].get('reason', ''))
            t_video_end = time.monotonic() - video_t0
            video = page.video
            ctx.close()
            record['difference_from_initial'] = {
                name: image_difference(self.out / shots['initial']['file'], self.out / shots[name]['file'])
                for name in ('joystick', 'drag', 'together', 'reset') if name in shots}
            record['difference_note'] = ('Mean absolute grey difference (0-255) against the initial screenshot; '
                                         'raw numbers, not a pass/fail threshold.')
            record['video'] = transcode(Path(video.path()), self.out / 'mobile.mp4', t_video_start - 0.2,
                                        t_video_end - t_video_start + 0.2,
                                        self.plan['limits']['max_mobile_video_seconds'])
            self.files.append(record['video']['file'])
            self.film_gate(record['video'])

    def mobile_readings(self, browser, p):
        """The same gestures on the diagnostic page with the pad forced on, reading the camera after each."""
        self.check_time('mobile-readings')
        cfg = self.plan.get('mobile', {})
        record = {'label': 'phone emulation on the diagnostic page; camera read after each real touch gesture',
                  'url': build_url(self.base, self.world, review=True, extra={'joystick': 1})}
        self.result['mobile_readings'] = record
        ctx, viewport = self.mobile_context(browser, p, dsf=1)
        page = ctx.new_page()
        self.listen(page, 'mobile-readings')
        page.goto(record['url'], wait_until='load')
        self.wait_ready(page)
        page.wait_for_timeout(self.settle)
        if not page.locator(SEL['joystick']).is_visible():
            record.update(status='skipped', reason='#joystick is not shown on the diagnostic page (no joystick=1 '
                          'support there); the public-page proof above stands without camera readings')
            ctx.close()
            return
        cdp = ctx.new_cdp_session(page)
        rig = TouchRig(page, cdp)
        page.evaluate(TOUCH_SAMPLER_START)
        poses = {'start': self.pose(self.read(page))}

        def after(name, note):
            self.frames(page)
            page.wait_for_timeout(200)
            poses[name] = {**self.pose(self.read(page)), 'note': note}

        self.touch_sequence(page, rig, cfg, after, record)
        sampler = page.evaluate(TOUCH_SAMPLER_STOP)
        record['two_touch_proof'] = touch_proof(sampler)
        record['poses'] = poses

        def moved(a, b):
            return math.hypot(poses[b]['position'][0] - poses[a]['position'][0],
                              poses[b]['position'][2] - poses[a]['position'][2])

        def turned(a, b):
            return abs((poses[b]['yaw'] - poses[a]['yaw'] + 180) % 360 - 180)

        effects = {}
        if 'joystick' in poses:
            effects['joystick_moved_m'] = round(moved('start', 'joystick'), 3)
        if 'drag' in poses and 'joystick' in poses:
            effects['drag_turned_deg'] = round(turned('joystick', 'drag'), 2)
        if 'together' in poses and 'drag' in poses:
            effects['together_moved_m'] = round(moved('drag', 'together'), 3)
            effects['together_turned_deg'] = round(turned('drag', 'together'), 2)
        record['effects'] = effects
        # Any movement at all counts: a small room may wall the pad in after a metre. Zero is a real blocker.
        for key, floor, text in (('joystick_moved_m', 0.05, 'the pad did not move the camera'),
                                 ('drag_turned_deg', 1.0, 'the one-finger drag did not turn the camera'),
                                 ('together_turned_deg', 1.0, 'the second finger did not turn the camera while the pad was held'),
                                 ('together_moved_m', 0.05, 'the held pad did not move the camera while the second finger dragged')):
            if key in effects and effects[key] < floor:
                self.fail('mobile-readings: %s (%s = %s; floor %s). Touch contacts are proven separately; when they '
                          'were genuine, the camera most likely faces an obstacle at that moment of the '
                          'sequence (check capture.json mobile_readings.poses). The harness does not route around '
                          'it: point mobile.joystick_vector / mobile.together_vector in the plan away from the wall' % (
                              text, key, effects[key], floor))
        if not record['two_touch_proof']['genuine_two_touch']:
            self.fail('mobile-readings: two-touch proof failed: ' + record['two_touch_proof'].get('reason', ''))
        record['status'] = 'done'
        ctx.close()

    # -- output

    def skeleton(self):
        """Evidence entries for the reviewer; deliberately unfilled and failing validation."""
        rel_dir = self.out.resolve().relative_to(self.args.manifest_dir.resolve())
        def rel(name):
            return (rel_dir / name).as_posix()
        dirs = self.result.get('directions', {})
        captures = [{'view': view, 'file': rel(shot['file']), 'position': shot['pose']['position'],
                     'yaw': shot['pose']['yaw'], 'pitch': shot['pose']['pitch'], 'viewport': shot['viewport'],
                     'inspected': False, 'passed': None, 'observation': ''} for view, shot in dirs.items()]
        routes = [{'purpose': r['purpose'], 'input': r['input'], 'start': r['start_pose']['position'],
                   'end': r['end_pose']['position'], 'file': rel(r['endpoint']['file']),
                   'inspected': False, 'passed': None, 'observation': ''} for r in self.result.get('routes', [])]
        mobile = self.result.get('mobile', {})
        checks = {k: {'passed': None, 'note': ''} for k in
                  ('composition', 'sky', 'surroundings', 'hero_detail', 'runtime', 'mobile', 'lighting')}
        if mobile.get('shots', {}).get('initial'):
            checks['mobile'].update(file=rel(mobile['shots']['initial']['file']), viewport=mobile['viewport'])
        checks['lighting'].update(file=rel(dirs['front']['file']) if 'front' in dirs else '',
                                  moved_file=routes[0]['file'] if routes else '')
        skeleton = {
            '_unfilled': 'Generated by tools/capture/capture.py. Fill in observations after looking at each file; '
                         'set inspected/passed yourself. This skeleton fails validation until then.',
            'worlds': [{
                'id': self.world, 'revision': self.result['git'].get('describe') or '',
                'status': 'needs-work', 'sky_mode': self.plan['sky_mode'],
                'issues': [{'kind': 'missing-evidence', 'note': 'Captured; visual inspection not yet recorded.'}],
                'plan': {k: '' for k in ('front', 'left', 'right', 'back', 'up')},
                'hero_features': [], 'captures': captures, 'routes': routes, 'checks': checks,
            }],
        }
        (self.out / 'manifest.skeleton.json').write_text(json.dumps(skeleton, indent=2, ensure_ascii=False) + '\n')
        self.files.append('manifest.skeleton.json')

    def write(self, status):
        self.result['finished'] = dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
        self.result['status'] = status
        self.result['browser_errors'] = self.errors
        self.result['failures'] = self.failures
        self.result['files'] = sorted(set(self.files))
        self.result['total_output_bytes'] = sum((self.out / f).stat().st_size for f in self.result['files']
                                                if (self.out / f).exists())
        self.out.mkdir(parents=True, exist_ok=True)
        (self.out / 'capture.json').write_text(json.dumps(repo_relative(self.result), indent=2, ensure_ascii=False) + '\n')


def regeneration_commands():
    """Core worlds first (original order), then every other tools/capture/<id>.json that loads as a valid plan."""
    rows, seen = [], set()
    for world in WORLDS:
        plan = TOOLS / 'capture' / (world + '.json')
        seen.add(world)
        rows.append('%-10s %s%s' % (
            world, '$PY tools/capture/capture.py %s --out evidence/%s/capture' % (world, world),
            '' if plan.exists() else '    # plan tools/capture/%s.json not written yet' % world))
    for plan in sorted((TOOLS / 'capture').glob('*.json')):
        world = plan.stem
        if world in seen:
            continue
        try:
            load_plan(plan)
        except (CaptureError, ValueError, OSError, KeyError, TypeError, AttributeError) as exc:
            rows.append('%-10s # tools/capture/%s.json skipped: %s' % (world, plan.name, str(exc).splitlines()[0]))
            continue
        rows.append('%-10s $PY tools/capture/capture.py %s --out evidence/%s/capture' % (world, world, world))
    return '\n'.join(rows)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('plan', type=str, nargs='?', help='plan path (tools/capture/paris.json) or a world id '
                                                          '(any tools/capture/<id>.json; --commands lists them)')
    parser.add_argument('--out', type=Path, help='output folder (default evidence/<world>/capture)')
    parser.add_argument('--commands', action='store_true', help='print the regeneration command of every world and exit')
    parser.add_argument('--url', help='base URL of a running site (dev server or deployment); the page is '
                                      '<url>?world=<id>[&review=1]. Without it dist/ is served locally.')
    parser.add_argument('--dist', type=Path, default=ROOT / 'dist', help='built site (npm run build); ignored with --url')
    parser.add_argument('--size', default='960',
                        help='desktop viewport at the painting aspect: 960 = long side 960 (default), native = the '
                             'original image size, long:N, width:N or height:N')
    parser.add_argument('--desktop-viewport', default='%dx%d' % DESKTOP_VIEWPORT,
                        help='viewport of the real public-page desktop pass (default %(default)s)')
    parser.add_argument('--browser', choices=('chrome', 'chromium'), default='chrome',
                        help='chrome = installed Google Chrome (GPU); chromium = Playwright build')
    parser.add_argument('--headless', action='store_true', help='headless (recorded in capture.json; GPU may differ)')
    parser.add_argument('--skip-mobile', action='store_true', help='skip both phone passes')
    parser.add_argument('--skip-public', action='store_true', help='skip the real public desktop pass')
    parser.add_argument('--max-minutes', type=float, default=12.0, help='overall time limit')
    parser.add_argument('--manifest-dir', type=Path, help='folder of the manifest the skeleton paths are relative '
                                                          'to (default: parent of --out)')
    args = parser.parse_args(argv)
    if args.commands:
        print(regeneration_commands())
        return 0
    if not args.plan:
        parser.error('a plan path or world id is required (or --commands)')
    try:
        args.size_spec = parse_size(args.size)
        args.desktop_viewport = tuple(int(x) for x in args.desktop_viewport.lower().split('x'))
        if len(args.desktop_viewport) != 2 or min(args.desktop_viewport) < 200:
            raise ValueError
        if args.url:
            normalise_base(args.url)
    except ValueError as exc:
        parser.error(str(exc) or '--desktop-viewport must be WxH')
    args.plan = resolve_plan(args.plan)
    args.dist = args.dist.resolve()
    try:
        plan = load_plan(args.plan)
    except (OSError, ValueError, CaptureError) as exc:
        print(str(exc), file=sys.stderr)
        return 2
    args.out = (args.out or ROOT / 'evidence' / plan['world'] / 'capture').resolve()
    args.manifest_dir = (args.manifest_dir or args.out.parent).resolve()
    try:
        args.out.relative_to(args.manifest_dir)
    except ValueError:
        parser.error('--out must be inside --manifest-dir so manifest paths stay relative')
    try:
        runner = Runner(args, plan)
    except CaptureError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    try:
        runner.run()
    except Exception as exc:  # keep whatever was captured, with the reason
        runner.result['failure'] = '%s: %s' % (exc.__class__.__name__, exc)
        runner.write('incomplete')
        print('capture incomplete: %s\nsee %s' % (runner.result['failure'], args.out / 'capture.json'), file=sys.stderr)
        return 1
    runner.write('complete')
    print(json.dumps({'out': repo_relative(str(args.out)), 'files': runner.result['files'],
                      'total_output_bytes': runner.result['total_output_bytes'],
                      'browser_errors': len(runner.errors),
                      'next': 'Inspect every file, then write the manifest from manifest.skeleton.json and run '
                              'python3 tools/validate.py <manifest> --require-passed'}, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
