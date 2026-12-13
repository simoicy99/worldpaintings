#!/usr/bin/env python3
"""Walkaround QA over the public viewer: real WASD walks, Space jumps, look and reset.

Usage (from repo root):
  python3 tools/capture/collection_walk.py BASE_URL OUTPUT_DIR [ID ...]
      [--set original|series|all] [--jobs 1-3]

Per world: OUTPUT_DIR/<id>/report.json plus JPEG photos (front, walk, air, land, side, back).
OUTPUT_DIR/summary.json is rewritten after each world finishes. Exit status is 1 if any world
has errors. Movement is keyboard only; setLook is used only to aim the captured frames.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import math
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[2]
ORIGINAL_JSON = REPO / 'src' / 'views-walkaround.json'
SERIES_JSON = REPO / 'src' / 'collection.json'
ID_RE = re.compile(r'^[A-Za-z0-9_-]+$')
CLOCK_START = datetime(2026, 12, 12, 11, tzinfo=timezone.utc)
CLOCK_PAUSE = datetime(2026, 12, 12, 11, 15, tzinfo=timezone.utc)
VIEWPORT = {'width': 576, 'height': 414}
LAUNCH_ARGS = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding']
READ = '() => window.__paintingReview.read()'
LOADED = '() => !!(window.__paintingReview && window.__paintingReview.loaded)'
CANVAS = '''() => {
  const c = document.querySelector('#stage-view canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  const s = getComputedStyle(c);
  return { w: c.width, h: c.height,
    visible: s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0 };
}'''
SHOT = '''([yaw, pitch]) => {
  const api = window.__paintingReview;
  api.setLook(yaw, pitch);
  const url = document.querySelector('#stage-view canvas').toDataURL('image/jpeg', 0.86);
  return { url, reading: api.read() };
}'''


def clean(value):
    """First line only, with repo and home paths replaced, so reports hold no machine paths."""
    text = str(value).strip().splitlines()
    first = text[0] if text else ''
    return first.replace(str(REPO), '<repo>').replace(str(Path.home()), '~')[:240]


def names_in(data):
    if isinstance(data, dict):
        for key in ('items', 'works', 'worlds', 'entries', 'collection'):
            if isinstance(data.get(key), list):
                return names_in(data[key])
        return list(data.keys())
    out = []
    for item in data:
        if isinstance(item, str):
            out.append(item)
        elif isinstance(item, dict) and isinstance(item.get('id'), str):
            out.append(item['id'])
    return out


def load_ids(kind):
    if kind == 'original':
        ids = names_in(json.loads(ORIGINAL_JSON.read_text()))
    else:
        if not SERIES_JSON.exists():
            sys.exit('src/collection.json not found; use --set original')
        ids = names_in(json.loads(SERIES_JSON.read_text()))
    invalid = [i for i in ids if not ID_RE.match(i)]
    if invalid:
        sys.exit(f'{len(invalid)} ids in {kind} set have unsafe characters')
    return ids


def find_key(node, key):
    """First numeric value stored under key anywhere in a nested read() result."""
    if isinstance(node, dict):
        value = node.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return value
        for child in node.values():
            found = find_key(child, key)
            if found is not None:
                return found
    elif isinstance(node, list):
        for child in node:
            found = find_key(child, key)
            if found is not None:
                return found
    return None


def walkaround_view(wid):
    """The recorded 'walkaround' view {position, yaw, pitch} for an original world, or None."""
    entry = json.loads(ORIGINAL_JSON.read_text()).get(wid)
    return entry.get('walkaround') if isinstance(entry, dict) else None


UNDERFOOT = REPO / 'src' / 'atelier' / 'underfoot.ts'
DETAILS_START = 'export const details'
DETAILS_KEY_RE = re.compile(r'''["']?([A-Za-z0-9_-]+)["']?\s*:\s*\[''')


def underfoot_ids():
    """Keys of the details map in src/atelier/underfoot.ts (from its start to the first '};')."""
    if not UNDERFOOT.exists():
        return set()
    text = UNDERFOOT.read_text(errors='ignore')
    start = text.find(DETAILS_START)
    if start < 0:
        return set()
    end = text.find('};', start)
    block = text[start:end if end >= 0 else len(text)]
    return set(DETAILS_KEY_RE.findall(block))


def uses_underfoot(wid):
    """Whether the world has an underfoot details entry (its detail shot aims at -38 pitch)."""
    return wid in underfoot_ids()


def finite_pose(r):
    try:
        return all(math.isfinite(float(v)) for v in [*r['position'], r['yaw'], r['pitch']])
    except (KeyError, TypeError, ValueError):
        return False


def xz_dist(a, b):
    return math.hypot(a['position'][0] - b['position'][0], a['position'][2] - b['position'][2])


def pose(r):
    return {'position': [round(v, 4) for v in r['position']], 'yaw': round(r['yaw'], 3),
            'pitch': round(r['pitch'], 3), 'grounded': r['jump']['grounded'],
            'jumpOffset': round(r['jump']['offset'], 4), 'canStand': r['ground']['canStand']}


def pixel_variation(data):
    """Non-uniform check. Uses Pillow when installed; otherwise counts distinct JPEG byte values."""
    try:
        from PIL import Image, ImageStat
    except ImportError:
        distinct = len(set(data))
        return {'method': 'bytes', 'distinct': distinct}, distinct >= 64
    grey = Image.open(io.BytesIO(data)).convert('L')
    lo, hi = grey.getextrema()
    stddev = ImageStat.Stat(grey).stddev[0]
    stats = {'method': 'pillow', 'min': lo, 'max': hi, 'stddev': round(stddev, 2)}
    return stats, (hi - lo) >= 24 and stddev >= 4


class World:
    def __init__(self, base, wid, out_root):
        self.base = base
        self.id = wid
        self.dir = out_root / wid
        self.page = None
        self.checks = []
        self.errors = []
        self.poses = {}
        self.photos = []
        self.jpegs = {}
        self.bad_frames = []
        self.frames = 0
        self.page_errors = 0
        self.shader_errors = 0
        self.network_failures = 0
        self.metrics = {'walks': 0, 'jumps': 0, 'detail_jumps': 0, 'triangles': None, 'load_ms': None,
                        'api_load_ms': None}

    def check(self, name, ok, detail=''):
        ok = bool(ok)
        self.checks.append({'name': name, 'ok': ok, 'detail': clean(detail)})
        if not ok:
            self.errors.append(f'{name}: {clean(detail)}' if clean(detail) else name)

    # Page event handlers
    def on_console(self, msg):
        if msg.type != 'error':
            return
        text = msg.text
        if text.startswith('Failed to load resource') or 'ERR_ABORTED' in text:
            return  # network failures and cancelled requests are reported by on_request_failed
        if 'shader' in text.lower() or 'webgl' in text.lower():
            self.shader_errors += 1
            self.errors.append('shader error: ' + clean(text))
        else:
            self.errors.append('console error: ' + clean(text))

    def on_page_error(self, exc):
        self.page_errors += 1
        self.errors.append('page error: ' + clean(exc))

    def on_request_failed(self, req):
        if req.url.split('?')[0].endswith('favicon.ico'):
            return
        failure = req.failure or ''
        if 'ERR_ABORTED' in failure:
            return
        self.network_failures += 1
        self.errors.append('network failure: ' + clean(failure))

    # Driving helpers (clock-driven, no real-time waits)
    def hold(self, key, ms):
        self.page.keyboard.down(key)
        self.page.clock.run_for(round(ms / 16) * 16)
        self.page.keyboard.up(key)
        self.page.clock.run_for(16)

    def reset(self):
        self.page.keyboard.press('r')
        self.page.clock.run_for(64)

    def now(self, label):
        r = self.page.evaluate(READ)
        self.frames += 1
        if not finite_pose(r) or not r['ground']['canStand']:
            self.bad_frames.append(label)
        return r

    def capture(self, name, yaw, pitch):
        res = self.page.evaluate(SHOT, [yaw, pitch])
        data = base64.b64decode(res['url'].split(',', 1)[1])
        self.dir.mkdir(parents=True, exist_ok=True)
        (self.dir / f'{name}.jpg').write_bytes(data)
        stats, varied = pixel_variation(data)
        self.check(f'{name} canvas varies', varied, stats)
        r = res['reading']
        self.frames += 1
        if not finite_pose(r) or not r['ground']['canStand']:
            self.bad_frames.append(name)
        self.poses[name] = pose(r)
        self.photos.append(name)
        self.jpegs[name] = data
        return r, data

    def walk(self, keys, label):
        """Press each key for ~0.58 s from reset until one moves more than 0.45 m."""
        for key in keys:
            self.reset()
            origin = self.now(f'{label} origin')
            self.hold(key, 580)
            end = self.now(f'{label} end')
            metres = xz_dist(origin, end)
            if metres > 0.45:
                return {'key': key, 'origin': origin, 'end': end, 'metres': metres}
        return None

    def jump_standalone(self, yaw, walk_jpg):
        before = self.now('before jump')
        self.check('jump 1 grounded before', before['jump']['grounded'])
        self.page.keyboard.press('Space')
        self.page.clock.run_for(272)
        apex, apex_jpg = self.capture('air', yaw, -20)
        self.metrics['jumps'] += 1
        rise = apex['jump']['offset']
        self.check('jump 1 apex above 0.28 m', rise > 0.28, f'{rise:.3f} m')
        self.check('jump 1 apex frame differs from walk', apex_jpg != walk_jpg)
        self.page.clock.run_for(560)
        land, _ = self.capture('land', yaw, -20)
        self.check('jump 1 lands grounded and standable',
                   land['jump']['grounded'] and land['ground']['canStand'])
        drift = xz_dist(before, land)
        self.check('jump 1 returns to start XZ', drift < 0.01, f'{drift:.4f} m')

    def walk_jump(self, w2):
        """Hold a direction, press Space for 0.28 s, release, then check the ground after landing."""
        key = w2['key']
        self.page.keyboard.down(key)
        self.page.keyboard.press('Space')
        self.page.clock.run_for(280)
        mid = self.now('walk jump airborne')
        self.page.keyboard.up(key)
        self.page.clock.run_for(560)
        landed = self.now('walk jump landed')
        self.metrics['jumps'] += 1
        self.check('walk jump airborne while moving', not mid['jump']['grounded'])
        self.check('walk jump grounded and standable after release',
                   landed['jump']['grounded'] and landed['ground']['canStand'])
        return landed

    def exercise(self):
        canvas = self.page.evaluate(CANVAS)
        self.check('canvas live and visible',
                   bool(canvas) and canvas['visible'] and canvas['w'] > 0 and canvas['h'] > 0, canvas)
        first = self.now('initial')
        tri = find_key(first, 'triangles')
        self.metrics['triangles'] = tri
        self.check('triangles positive', tri is not None and tri > 0, tri)
        self.metrics['api_load_ms'] = find_key(first, 'loadMs')

        self.capture('front', first['yaw'], first['pitch'])

        w1 = self.walk(['w', 's', 'a', 'd'], 'walk 1')
        self.check('walk 1 moves more than 0.45 m', w1 is not None, 'blocked in all four directions')
        if w1 is None:
            return
        self.metrics['walks'] += 1
        self.metrics['walk1_m'] = round(w1['metres'], 3)
        walk_yaw = w1['end']['yaw']
        _, walk_jpg = self.capture('walk', walk_yaw, -20)
        self.jump_standalone(walk_yaw, walk_jpg)

        w2 = self.walk([k for k in ['d', 'a', 's', 'w'] if k != w1['key']], 'walk 2')
        self.check('walk 2 moves more than 0.45 m', w2 is not None, 'blocked in all other directions')
        if w2 is None:
            return
        self.metrics['walks'] += 1
        self.metrics['walk2_m'] = round(w2['metres'], 3)
        separation = xz_dist(w1['end'], w2['end'])
        self.check('two distinct walk endpoints', separation > 0.2, f'{separation:.3f} m apart')

        landed = self.walk_jump(w2)
        # yaw 0 = -Z and positive yaw is left, so this aims from the landed spot back at the start
        side_yaw = math.degrees(math.atan2(landed['position'][0] - first['position'][0],
                                           landed['position'][2] - first['position'][2]))
        self.capture('side', side_yaw, -12)
        back_yaw = ((first['yaw'] + 165 + 180) % 360) - 180  # 165 degrees from the initial yaw
        self.capture('back', back_yaw, -14)
        self.reset()
        after = self.now('reset')
        self.poses['reset'] = pose(after)
        gap = math.dist(first['position'], after['position'])
        self.check('reset returns to initial position', gap < 1e-3, f'{gap:.5f} m')
        self.walkaround_detail()

    def open_page(self, query):
        self.page.goto(f'{self.base}/?{query}', wait_until='domcontentloaded')
        self.page.wait_for_selector('#stage[data-status=ready], #stage[data-status=error]', timeout=25000)
        if self.page.get_attribute('#stage', 'data-status') == 'error':
            raise RuntimeError('stage reported data-status=error while loading ' + query)
        self.page.wait_for_function(LOADED, timeout=25000)
        self.page.focus('#stage-view')

    def pause_clock(self):
        """Pause a minute ahead of the current fake time; a fresh load resumes the clock from now."""
        now_ms = self.page.evaluate('() => Date.now()')
        self.page.clock.pause_at(datetime.fromtimestamp(now_ms / 1000 + 60, tz=timezone.utc))
        self.page.clock.run_for(64)

    def walkaround_detail(self):
        """Reload at the recorded walkaround view, then one Space jump counted in metrics['detail_jumps']."""
        entry = walkaround_view(self.id)
        if entry is None:
            return
        self.page.clock.resume()  # navigating while the clock is paused can hang indefinitely
        self.open_page(f'world={self.id}&view=walkaround&review=1')
        self.pause_clock()
        view = self.now('walkaround')
        self.check('walkaround grounded before detail jump', view['jump']['grounded'] and view['ground']['canStand'])
        pitch = -38 if uses_underfoot(self.id) else entry['pitch']
        self.capture('detail', view['yaw'], pitch)
        self.page.keyboard.press('Space')
        self.page.clock.run_for(272)
        apex, _ = self.capture('detail-air', view['yaw'], pitch)
        self.metrics['detail_jumps'] += 1
        rise = apex['jump']['offset']
        self.check('detail jump apex above 0.28 m', rise > 0.28, f'{rise:.3f} m')

    def finish(self):
        self.check('all samples finite and standable', not self.bad_frames,
                   f'{self.frames} samples, failures: {self.bad_frames[:5] or "none"}')

    def run(self, p):
        browser = p.chromium.launch(channel='chrome', headless=True, args=LAUNCH_ARGS)
        try:
            page = browser.new_page(viewport=VIEWPORT, device_scale_factor=1)
            self.page = page
            page.clock.install(time=CLOCK_START)
            page.on('console', self.on_console)
            page.on('pageerror', self.on_page_error)
            page.on('requestfailed', self.on_request_failed)
            started = time.monotonic()
            self.open_page(f'world={self.id}&review=1')
            self.metrics['load_ms'] = round((time.monotonic() - started) * 1000)
            page.clock.pause_at(CLOCK_PAUSE)
            page.clock.run_for(64)
            self.exercise()
        except Exception as exc:
            self.errors.append('run: ' + clean(exc))
        finally:
            self.finish()
            browser.close()

    def report(self):
        passed = sum(1 for c in self.checks if c['ok'])
        return {
            'id': self.id, 'ok': not self.errors, 'errors': self.errors,
            'walks': self.metrics['walks'], 'jumps': self.metrics['jumps'],
            'triangles': self.metrics['triangles'], 'load_ms': self.metrics['load_ms'],
            'shader_errors': self.shader_errors, 'page_errors': self.page_errors,
            'network_failures': self.network_failures,
            'checks_passed': passed, 'checks_total': len(self.checks),
            'checks': self.checks, 'metrics': self.metrics, 'poses': self.poses, 'photos': self.photos,
        }


def run_world(base, wid, out_root):
    world = World(base, wid, out_root)
    world.dir.mkdir(parents=True, exist_ok=True)
    try:
        with sync_playwright() as p:
            world.run(p)
    except Exception as exc:  # recorded without a traceback; the summary still gets this world
        world.errors.append('run: ' + clean(exc))
    report = world.report()
    (world.dir / 'report.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


def summary_line(r):
    state = 'PASS' if r['ok'] else 'FAIL'
    text = (f"{state} {r['id']}: walks {r['walks']}, jumps {r['jumps']}, triangles {r['triangles']}, "
            f"load {r['load_ms']} ms, checks {r['checks_passed']}/{r['checks_total']}")
    for e in r['errors'][:3]:
        text += f'\n  ! {e[:160]}'
    return text


def main():
    ap = argparse.ArgumentParser(description='Walkaround QA over the public viewer.')
    ap.add_argument('base', help='base URL, e.g. http://localhost:5173 or https://host/worldpaintings/')
    ap.add_argument('out', help='output directory')
    ap.add_argument('ids', nargs='*', help='optional world ids to run (must be in the chosen set)')
    ap.add_argument('--set', dest='which', choices=['original', 'series', 'all'], default='original')
    ap.add_argument('--jobs', type=int, default=2, help='parallel worlds, 1-3')
    args = ap.parse_args()
    if not 1 <= args.jobs <= 3:
        ap.error('--jobs must be 1-3')

    kinds = ['original', 'series'] if args.which == 'all' else [args.which]
    universe = []
    for kind in kinds:
        for wid in load_ids(kind):
            if wid not in universe:
                universe.append(wid)
    ids = args.ids or universe
    unknown = [i for i in ids if i not in universe]
    if unknown:
        ap.error(f'{len(unknown)} ids are not in the --set {args.which} selection')

    base = args.base.rstrip('/')
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    results = {}
    lock = threading.Lock()

    def finish_world(index, report):
        with lock:
            results[index] = {k: report[k] for k in (
                'id', 'ok', 'errors', 'walks', 'jumps', 'triangles', 'load_ms', 'shader_errors',
                'page_errors', 'network_failures', 'checks_passed', 'checks_total')}
            ordered = [results[i] for i in sorted(results)]
            (out / 'summary.json').write_text(json.dumps(ordered, indent=1) + '\n')
            print(summary_line(report))

    def task(index, wid):
        try:
            report = run_world(base, wid, out)
        except Exception as exc:  # e.g. filesystem failure; still record the world
            report = {'id': wid, 'ok': False, 'errors': ['run: ' + clean(exc)], 'walks': 0, 'jumps': 0,
                      'triangles': None, 'load_ms': None, 'shader_errors': 0, 'page_errors': 0,
                      'network_failures': 0, 'checks_passed': 0, 'checks_total': 0}
        finish_world(index, report)
        return report

    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        futures = [pool.submit(task, i, wid) for i, wid in enumerate(ids)]
        reports = [f.result() for f in futures]

    failed = [r['id'] for r in reports if not r['ok']]
    print(f'{len(reports) - len(failed)}/{len(reports)} worlds passed -> {out}')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
