"""Reproducible browser capture for a walkable painting world.

    npm run build
    PY=/path/to/python-with-playwright-pillow-imageio_ffmpeg
    $PY tools/capture/capture.py tools/capture/paris.json --out evidence/paris/capture

What it records (all raw, nothing is judged):
  * directions: front/left/right/back/up/zenith from the reset pose via the
    review-only setLook (rotation in place), JPEG + exact pose for each;
  * compare-front.jpg: the original and the front render side by side, whole;
  * walks.mp4: one continuous clip of both routes, each starting with a real
    R reset and driven only by real keyboard holds, Q/E and mouse drags from
    the declarative plan, plus a JPEG and pose at every route endpoint;
  * mobile (Chrome device emulation, labelled as such): the public page UI at
    390x844 with touch on the pad, a touch drag, both at once, Compare and
    Reset, plus a short mobile.mp4;
  * capture.json: poses, landmark projections from the running world nodes
    compared with references/paris/anchors.json, browser errors, frame
    timings, same-origin cold transfer, environment and git revision;
  * manifest.skeleton.json: evidence entries with inspected/passed unset and
    empty observations for the reviewer to fill after looking at every file.

The camera is never moved between route endpoints by script: there is no
teleport API and none is used. Touch uses CDP Input.dispatchTouchEvent, which
feeds the browser's normal touch/pointer pipeline.
"""
from __future__ import annotations

import argparse
import datetime as dt
import functools
import hashlib
import http.server
import importlib.util
import json
import math
import platform
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.dont_write_bytecode = True
TOOLS = Path(__file__).resolve().parent.parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))

from PIL import Image, ImageChops, ImageStat  # noqa: E402

from side_by_side import side_by_side  # noqa: E402

MOVE_KEYS = {'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
             'KeyQ', 'KeyE', 'PageUp', 'PageDown'}
NATIVE = (1686, 1309)
SIZES = {'960': (960, 745), 'native': NATIVE}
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
# Passive, observe-only: counts live touch contacts and stamps every animation frame with the count.
TOUCH_SAMPLER_START = """() => {
  const s = (window.__captureTouch = { n: 0, frames: [], on: true });
  const sync = (e) => { s.n = e.touches.length; };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    window.addEventListener(type, sync, { passive: true, capture: true });
  }
  const tick = (t) => { if (!s.on) return; s.frames.push([t, s.n]); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}"""
TOUCH_SAMPLER_STOP = """() => { const s = window.__captureTouch; if (!s) return []; s.on = false; return s.frames; }"""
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


class CaptureError(Exception):
    pass


# ---------------------------------------------------------------- plan

def load_plan(path: Path) -> dict:
    plan = json.loads(path.read_text(encoding='utf-8'))
    limits = plan.setdefault('limits', {})
    limits.setdefault('max_route_seconds', 40)
    limits.setdefault('max_walk_video_seconds', 80)
    limits.setdefault('max_mobile_video_seconds', 40)
    plan.setdefault('settle_ms', 700)
    problems = []
    views = [d.get('view') for d in plan.get('directions', [])]
    for needed in ('front', 'left', 'right', 'back', 'up'):
        if needed not in views:
            problems.append('directions must include ' + needed)
    routes = plan.get('routes')
    if not isinstance(routes, list) or len(routes) < 2:
        problems.append('at least two routes are required')
        routes = []
    ids, total = set(), 0.0
    for route in routes:
        rid = route.get('id')
        if not isinstance(rid, str) or not rid or rid in ids or not rid.replace('-', '').isalnum():
            problems.append('route ids must be unique, simple names: %r' % rid)
        ids.add(rid)
        region = route.get('end_region')
        if region is not None:
            c = region.get('centre') if isinstance(region, dict) else None
            r = region.get('radius') if isinstance(region, dict) else None
            if not (isinstance(c, list) and len(c) == 2 and all(isinstance(x, (int, float)) for x in c)
                    and isinstance(r, (int, float)) and r > 0):
                problems.append('%s: end_region needs centre [x, z] and radius > 0 (metres)' % rid)
        seconds = 0.0
        for step in route.get('steps', []):
            kinds = [k for k in ('hold', 'drag', 'wait', 'snapshot') if k in step]
            if len(kinds) != 1:
                problems.append('%s: each step needs exactly one of hold/drag/wait/snapshot: %r' % (rid, step))
                continue
            kind = kinds[0]
            if kind == 'hold':
                keys = step['hold']
                if not isinstance(keys, list) or not keys or not set(keys) <= MOVE_KEYS:
                    problems.append('%s: hold keys must be from %s (R is the route start only)' % (
                        rid, sorted(MOVE_KEYS)))
                seconds += step.get('ms', 0) / 1000
            elif kind == 'drag':
                d = step['drag']
                if not (isinstance(d, list) and len(d) == 2 and all(isinstance(x, (int, float)) for x in d)):
                    problems.append('%s: drag must be [dx, dy] CSS pixels' % rid)
                seconds += step.get('ms', 400) / 1000
            elif kind == 'wait':
                seconds += step['wait'] / 1000
            elif kind == 'snapshot' and not str(step['snapshot']).replace('-', '').isalnum():
                problems.append('%s: snapshot names must be simple' % rid)
            if kind in ('hold', 'drag') and not (0 < step.get('ms', 400) <= 30000):
                problems.append('%s: step ms must be within 1..30000' % rid)
        if seconds > limits['max_route_seconds']:
            problems.append('%s lasts %.1fs, above limits.max_route_seconds' % (rid, seconds))
        route['_seconds'] = seconds
        total += seconds + plan['settle_ms'] / 1000 + 2
    if total > limits['max_walk_video_seconds']:
        problems.append('both walks need about %.0fs, above limits.max_walk_video_seconds' % total)
    if problems:
        raise CaptureError('plan %s is invalid:\n  ' % path + '\n  '.join(problems))
    return plan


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
            'bytes': out.stat().st_size, 'codec': 'h264 (libx264 crf 27), no audio',
            'source': 'Playwright screencast recording (about 25 fps); use capture.json for frame timings'}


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
    return {'anchors_file': str(anchors_path.relative_to(ROOT)), 'painting_size': [width, height],
            'camera': camera, 'landmarks': rows, 'anchors_without_world_landmark': missing,
            'note': 'frame_error compares frameUv (start.aspect frame) with the measured painting uv. '
                    'Numbers only; composition is judged by looking at compare-front.jpg.'}


# ---------------------------------------------------------------- runner

class Runner:
    def __init__(self, args, plan):
        self.args, self.plan = args, plan
        self.out: Path = args.out
        self.deadline = time.monotonic() + args.max_minutes * 60
        self.settle = plan['settle_ms']
        self.files = []
        self.errors = []
        self.result = {
            'tool': 'tools/capture/capture.py',
            'warning': 'Raw capture record. Nothing here is a visual judgment; inspect every image and video.',
            'started': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
            'plan_file': str(args.plan),
            'plan_sha256': digest(args.plan),
        }

    # -- infrastructure

    def check_time(self, phase):
        if time.monotonic() > self.deadline:
            raise CaptureError('time limit (--max-minutes) reached before ' + phase)

    def jpeg(self, page, name, *, scale='css', quality=88):
        path = self.out / name
        page.screenshot(path=str(path), type='jpeg', quality=quality, scale=scale, animations='disabled')
        self.files.append(name)
        with Image.open(path) as image:
            return {'file': name, 'pixels': list(image.size), 'bytes': path.stat().st_size}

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

    def wait_ready(self, page):
        page.wait_for_function('() => window.__paintingReview !== undefined', timeout=30_000)
        try:
            return page.evaluate('() => window.__paintingReview.ready()')
        except Exception as exc:
            raise CaptureError('world did not load: %s' % exc) from exc

    def frames(self, page, n=3):
        page.evaluate('(n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); '
                      'requestAnimationFrame(f); })', n)

    def read(self, page):
        return page.evaluate('() => window.__paintingReview.read()')

    @staticmethod
    def pose(reading):
        return {k: reading.get(k) for k in ('position', 'yaw', 'pitch', 'fov', 'eyeHeight', 'ground')}

    # -- phases

    def run(self):
        from importlib.metadata import version
        from playwright.sync_api import sync_playwright

        dist = self.args.dist
        if not (dist / 'index.html').exists():
            raise CaptureError('%s/index.html not found; run npm run build first (or pass --dist)' % dist)
        self.out.mkdir(parents=True, exist_ok=True)
        server = StaticServer(dist)
        base = server.url
        self.result['served'] = {'dist': str(dist), 'url': base,
                                 'index_sha256': digest(dist / 'index.html'),
                                 'note': 'Local uncompressed static server (no gzip/brotli); GitHub Pages compresses text.'}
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
                    self.directions(browser, base, server)
                    self.walks(browser, base)
                    if not self.args.skip_mobile:
                        self.mobile(browser, base, p)
                finally:
                    browser.close()
        finally:
            server.shutdown()
            server.server_close()
        self.skeleton()

    def directions(self, browser, base, server):
        self.check_time('directions')
        viewport = SIZES[self.args.size]
        ctx = self.context(browser, viewport=viewport)
        page = ctx.new_page()
        self.listen(page, 'directions')
        server.take()
        t0 = time.monotonic()
        page.goto(base + '?review=1', wait_until='load')
        start = self.wait_ready(page)
        ready_s = time.monotonic() - t0
        page.wait_for_load_state('networkidle')
        served = server.take()
        timing = page.evaluate(RESOURCES)
        origin = timing['origin']
        same = [r for r in timing['resources'] if r['name'].startswith(origin)]
        self.result['cold_load'] = {
            'context': 'fresh browser context (empty cache), desktop review page',
            'ready_seconds_wall': round(ready_s, 2),
            'viewer_load_ms': start.get('loadMs'),
            'server_bytes_total': sum(e['bytes'] for e in served),
            'server_requests': served,
            'resource_timing_same_origin': {
                'count': len(same) + 1,
                'transfer_bytes': sum(r['transferSize'] for r in same) + (timing['navigation'] or {}).get('transferSize', 0),
                'navigation': timing['navigation'], 'resources': same},
            'cross_origin_requests': [r['name'] for r in timing['resources'] if not r['name'].startswith(origin)],
        }
        self.result['environment']['gpu'] = page.evaluate(GPU)
        self.result['environment']['user_agent'] = page.evaluate('() => navigator.userAgent')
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
            reading = self.read(page)
            shot = self.jpeg(page, 'dir-%s.jpg' % d['view'])
            shots[d['view']] = {**shot, 'requested': {'yaw': s['yaw'] + d['yaw_offset'], 'pitch': pitch},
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
        self.result['projection_front'] = projections(shots['front']['reading'], ROOT / self.plan['anchors'])
        self.result['frames_directions_viewer'] = after.get('frames')
        compare = side_by_side(ROOT / self.plan['original'], self.out / 'dir-front.jpg', self.out / 'compare-front.jpg',
                               render_label='World render: front at reset, %dx%d, %s' % (
                                   viewport[0], viewport[1], self.result['git'].get('describe') or 'unknown'))
        self.files.append('compare-front.jpg')
        self.result['compare_front'] = compare
        ctx.close()

    def run_step(self, page, step, route_id, record):
        if 'hold' in step:
            for key in step['hold']:
                page.keyboard.down(key)
            page.wait_for_timeout(step['ms'])
            for key in reversed(step['hold']):
                page.keyboard.up(key)
        elif 'drag' in step:
            viewport = page.viewport_size
            cx, cy = viewport['width'] / 2, viewport['height'] / 2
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
            reading = self.read(page)
            shot = self.jpeg(page, '%s.jpg' % step['snapshot'])
            record['snapshots'].append({**shot, 'pose': self.pose(reading), 'landmarks': reading.get('landmarks')})

    def walks(self, browser, base):
        self.check_time('walks')
        viewport = SIZES[self.args.size]
        with tempfile.TemporaryDirectory(prefix='painting-capture-video-') as video_dir:
            ctx = self.context(browser, viewport=viewport, video_dir=Path(video_dir))
            page = ctx.new_page()
            video_t0 = time.monotonic()
            self.listen(page, 'walks')
            page.goto(base + '?review=1', wait_until='load')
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
                record = {'id': route['id'], 'purpose': route['purpose'], 'steps': route['steps'],
                          'input': 'Real input from %s: R reset, then %s' % (
                              self.args.plan.name, '; '.join(self.describe(s) for s in route['steps'])),
                          'start_pose': self.pose(start), 'snapshots': []}
                t_walk = time.monotonic()
                for step in route['steps']:
                    self.run_step(page, step, route['id'], record)
                record['walk_seconds_wall'] = round(time.monotonic() - t_walk, 2)
                times = page.evaluate(FRAME_SAMPLER_STOP)
                end = self.read(page)
                record['end_pose'] = self.pose(end)
                record['straight_line_m'] = round(math.dist(start['position'], end['position']), 3)
                record['frames_raf'] = interval_stats(times)
                record['frames_viewer'] = end.get('frames')
                record['endpoint'] = self.jpeg(page, '%s.jpg' % route['id'])
                record['endpoint_landmarks'] = end.get('landmarks')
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
                                      'radius %g m; start (%.2f, %.2f), walked %.2f m straight line; '
                                      'full pose and %s kept' % (
                                          route['id'], pos[0], pos[2], dist, region['centre'][0],
                                          region['centre'][1], region['radius'], start['position'][0],
                                          start['position'][2], record['straight_line_m'],
                                          record['endpoint']))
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
                                                  self.plan['limits']['max_walk_video_seconds'])
            self.files.append(self.result['walk_video']['file'])
        self.result['routes'] = routes
        if misses:
            raise CaptureError('route end outside planned region: ' + ' | '.join(misses))

    @staticmethod
    def describe(step):
        if 'hold' in step:
            return 'hold %s %d ms' % ('+'.join(step['hold']), step['ms'])
        if 'drag' in step:
            return 'mouse drag (%+d, %+d) px over %d ms' % (step['drag'][0], step['drag'][1], step.get('ms', 400))
        if 'wait' in step:
            return 'stop %d ms' % step['wait']
        return 'snapshot ' + step['snapshot']

    def mobile(self, browser, base, p):
        self.check_time('mobile')
        cfg = self.plan.get('mobile', {})
        viewport = cfg.get('viewport', [390, 844])
        dsf = cfg.get('device_scale_factor', 3)
        scale = cfg.get('screenshot_scale', 'device')
        ua = p.devices['Pixel 7']['user_agent']
        emulation = {'is_mobile': True, 'has_touch': True, 'user_agent': ua}
        label = {
            'emulated': True, 'real_device': False,
            'method': 'Desktop %s with Playwright device emulation: %dx%d CSS viewport, DPR %s, touch, '
                      'mobile user agent (Pixel 7 string). Touch via CDP Input.dispatchTouchEvent.' % (
                          self.args.browser, viewport[0], viewport[1], dsf),
        }
        record = {'label': label, 'viewport': viewport, 'device_scale_factor': dsf, 'shots': {}}
        with tempfile.TemporaryDirectory(prefix='painting-capture-mobile-') as video_dir:
            ctx = self.context(browser, viewport=viewport, dsf=dsf, video_dir=Path(video_dir), mobile=emulation)
            page = ctx.new_page()
            video_t0 = time.monotonic()
            self.listen(page, 'mobile')
            page.goto(base, wait_until='load')
            page.wait_for_selector('#stage[data-status="ready"]', timeout=90_000)
            record['review_api_absent_on_public_page'] = page.evaluate('() => window.__paintingReview === undefined')
            page.wait_for_timeout(self.settle)
            t_video_start = time.monotonic() - video_t0
            cdp = ctx.new_cdp_session(page)
            shots = record['shots']
            page.evaluate(TOUCH_SAMPLER_START)

            def shot(name, note):
                page.evaluate('() => window.scrollTo(0, 0)')
                self.frames(page)
                page.wait_for_timeout(250)
                shots[name] = {**self.jpeg(page, 'mobile-emulated-%s.jpg' % name, scale=scale, quality=82), 'note': note}

            def touch(kind, points):
                cdp.send('Input.dispatchTouchEvent', {
                    'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i, 'radiusX': 6, 'radiusY': 6, 'force': 1}
                                                  for i, (x, y) in points]})

            def gesture(tracks, ms):
                """tracks: {id: (start, end)}; all fingers move together over ms."""
                ids = sorted(tracks)
                touch('touchStart', [(i, tracks[i][0]) for i in ids])
                n = max(4, int(ms / 16))
                for k in range(1, n + 1):
                    touch('touchMove', [(i, lerp(tracks[i][0], tracks[i][1], k / n)) for i in ids])
                    page.wait_for_timeout(ms / n)
                touch('touchEnd', [])

            shot('initial', 'Public page at load, before any input')
            page.screenshot(path=str(self.out / 'mobile-emulated-page.jpg'), type='jpeg', quality=78,
                            full_page=True, scale='css')
            self.files.append('mobile-emulated-page.jpg')
            shots['page'] = {'file': 'mobile-emulated-page.jpg', 'note': 'Full public page, CSS scale'}

            pad = page.locator('#joystick')
            record['joystick_visible'] = pad.is_visible()
            stage = page.locator('#stage-view').bounding_box()
            record['stage_box_css'] = stage
            if record['joystick_visible']:
                box = pad.bounding_box()
                record['joystick_box_css'] = box
                centre = (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
                travel = box['width'] / 2 * 0.62
                vx, vy = cfg.get('joystick_vector', [0, -0.85])
                target = (centre[0] + vx * travel, centre[1] + vy * travel)
                hold_ms = cfg.get('joystick_ms', 1600)
                touch('touchStart', [(0, centre)])
                for k in range(1, 9):
                    touch('touchMove', [(0, lerp(centre, target, k / 8))])
                    page.wait_for_timeout(20)
                page.wait_for_timeout(hold_ms)
                touch('touchEnd', [])
                shot('joystick', 'After holding the touch pad at %s of travel for %d ms' % ([vx, vy], hold_ms))
            else:
                self.errors.append({'phase': 'mobile', 'kind': 'capture', 'text': '#joystick not visible on the public mobile page'})

            dx, dy = cfg.get('drag_px', [-140, 0])
            a = (stage['x'] + stage['width'] * 0.65, stage['y'] + stage['height'] * 0.4)
            gesture({0: (a, (a[0] + dx, a[1] + dy))}, cfg.get('drag_ms', 700))
            shot('drag', 'After a one-finger touch drag of (%+d, %+d) CSS px on the stage' % (dx, dy))

            if record['joystick_visible']:
                together = cfg.get('together_ms', 1200)
                touch('touchStart', [(0, centre)])
                touch('touchStart', [(0, centre), (1, a)])
                n = max(4, int(together / 16))
                for k in range(1, n + 1):
                    stick = lerp(centre, target, min(1.0, k / 6))
                    finger = lerp(a, (a[0] - dx, a[1] - dy), k / n)
                    touch('touchMove', [(0, stick), (1, finger)])
                    page.wait_for_timeout(together / n)
                touch('touchEnd', [])
                shot('together', 'Pad held with one finger while a second finger drags the opposite way')

            compare = page.locator('#open-compare')
            compare.scroll_into_view_if_needed()
            compare.tap()
            page.wait_for_selector('dialog#compare[open]', timeout=10_000)
            page.wait_for_timeout(600)
            shots['compare'] = {**self.jpeg(page, 'mobile-emulated-compare.jpg', scale=scale, quality=82),
                                'note': 'Compare dialog opened by tapping Compare'}
            page.locator('dialog#compare [data-close]').tap()
            page.wait_for_function('() => !document.querySelector("dialog#compare[open]")', timeout=10_000)

            reset = page.locator('[data-reset]:visible').first
            reset.scroll_into_view_if_needed()
            reset.tap()
            shot('reset', 'After tapping Reset view')
            page.wait_for_timeout(400)
            record['touch_frames'] = touch_interval_stats(page.evaluate(TOUCH_SAMPLER_STOP))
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
        self.result['mobile'] = record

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
                'id': self.plan.get('world', 'world'), 'revision': self.result['git'].get('describe') or '',
                'status': 'needs-work', 'sky_mode': 'outdoor',
                'issues': [{'kind': 'missing-evidence', 'note': 'Captured; visual inspection not yet recorded.'}],
                'plan': {k: '' for k in ('front', 'left', 'right', 'back', 'up')},
                'hero_features': [], 'captures': captures, 'routes': routes, 'checks': checks,
            }],
        }
        (self.out / 'manifest.skeleton.json').write_text(json.dumps(skeleton, indent=2, ensure_ascii=False) + '\n')

    def write(self, status):
        self.result['finished'] = dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
        self.result['status'] = status
        self.result['browser_errors'] = self.errors
        self.result['files'] = sorted(set(self.files))
        self.result['total_output_bytes'] = sum((self.out / f).stat().st_size for f in self.result['files']
                                                if (self.out / f).exists())
        self.out.mkdir(parents=True, exist_ok=True)
        (self.out / 'capture.json').write_text(json.dumps(repo_relative(self.result), indent=2, ensure_ascii=False) + '\n')


def lerp(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('plan', type=Path, help='declarative plan, e.g. tools/capture/paris.json')
    parser.add_argument('--out', type=Path, required=True, help='output folder, e.g. evidence/paris/capture')
    parser.add_argument('--dist', type=Path, default=ROOT / 'dist', help='built site (npm run build)')
    parser.add_argument('--size', choices=sorted(SIZES), default='960',
                        help='desktop viewport: 960 = 960x745 (default), native = 1686x1309')
    parser.add_argument('--browser', choices=('chrome', 'chromium'), default='chrome',
                        help='chrome = installed Google Chrome (GPU); chromium = Playwright build')
    parser.add_argument('--headless', action='store_true', help='headless (recorded in capture.json; GPU may differ)')
    parser.add_argument('--skip-mobile', action='store_true')
    parser.add_argument('--max-minutes', type=float, default=8.0, help='overall time limit')
    parser.add_argument('--manifest-dir', type=Path, help='folder of the manifest the skeleton paths are relative '
                                                          'to (default: parent of --out)')
    args = parser.parse_args(argv)
    args.plan = args.plan.resolve()
    args.out = args.out.resolve()
    args.dist = args.dist.resolve()
    args.manifest_dir = (args.manifest_dir or args.out.parent).resolve()
    try:
        args.out.relative_to(args.manifest_dir)
    except ValueError:
        parser.error('--out must be inside --manifest-dir so manifest paths stay relative')
    try:
        plan = load_plan(args.plan)
    except (OSError, ValueError, CaptureError) as exc:
        print(str(exc), file=sys.stderr)
        return 2
    runner = Runner(args, plan)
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
