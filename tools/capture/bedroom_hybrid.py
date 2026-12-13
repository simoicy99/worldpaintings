#!/usr/bin/env python3
"""QA capture: matched bedroom frames from real keyboard walks and jumps.

Usage (from repo root): python3 tools/capture/bedroom_hybrid.py BASE_URL OUTPUT_DIR
Run once per build with the same poses; compare the JPEGs by name.
Movement is keyboard only; setLook is used to aim in place for captures.
"""
import base64
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

PLAN = json.loads((Path(__file__).resolve().parent / 'bedroom.json').read_text())
ROUTE_END = {'path1': PLAN['routes'][0]['end_region'], 'path2': PLAN['routes'][1]['end_region']}
CLOCK_START = datetime(2026, 12, 12, 11, tzinfo=timezone.utc)
CLOCK_PAUSE = datetime(2026, 12, 12, 11, 15, tzinfo=timezone.utc)
READ = '() => window.__paintingReview.read()'
LOOK = '([yaw, pitch]) => window.__paintingReview.setLook(yaw, pitch)'
SHOT = '''([yaw, pitch]) => {
  const api = window.__paintingReview;
  api.setLook(yaw, pitch);
  const url = document.querySelector('#stage-view canvas').toDataURL('image/jpeg', 0.94);
  return { url, reading: api.read() };
}'''
LAUNCH_ARGS = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding']


class Walk:
    def __init__(self, out):
        self.out = out
        self.page = None
        self.checks = []
        self.shots = {}

    def check(self, name, ok, detail=''):
        self.checks.append({'name': name, 'ok': bool(ok), 'detail': str(detail)})

    def hold(self, key, ms):
        self.page.keyboard.down(key)
        self.page.clock.run_for(round(ms / 16) * 16)
        self.page.keyboard.up(key)
        self.page.clock.run_for(16)

    def reset(self):
        self.page.keyboard.press('r')
        self.page.clock.run_for(64)

    def look(self, yaw, pitch):
        self.page.evaluate(LOOK, [yaw, pitch])

    def now(self):
        return self.page.evaluate(READ)

    def capture(self, name, yaw, pitch):
        res = self.page.evaluate(SHOT, [yaw, pitch])
        (self.out / f'{name}.jpg').write_bytes(base64.b64decode(res['url'].split(',', 1)[1]))
        r = res['reading']
        pose = {'name': name, 'position': r['position'], 'yaw': r['yaw'], 'pitch': r['pitch'],
                'jump': r['jump'], 'ground': r['ground']}
        (self.out / f'{name}.json').write_text(json.dumps(pose, indent=1))
        self.shots[name] = r
        return r

    def jump(self, air, land, yaw, pitch):
        before = self.now()
        self.check(f'{air} grounded before jump', before['jump']['grounded'])
        self.page.keyboard.press('Space')
        self.page.clock.run_for(272)
        apex = self.capture(air, yaw, pitch)
        self.check(f'{air} rise > 0.56', apex['jump']['offset'] > 0.56, apex['jump']['offset'])
        self.page.clock.run_for(530)
        landed = self.capture(land, yaw, pitch)
        same_xz = abs(before['position'][0] - landed['position'][0]) < 1e-3 and \
            abs(before['position'][2] - landed['position'][2]) < 1e-3
        same_pose = abs(before['yaw'] - landed['yaw']) < 0.01 and abs(before['pitch'] - landed['pitch']) < 0.01
        self.check(f'{land} grounded and standable', landed['jump']['grounded'] and landed['ground']['canStand'])
        self.check(f'{land} same XZ and pose', same_xz and same_pose,
                   f"xz={before['position'][0]},{before['position'][2]} -> {landed['position'][0]},{landed['position'][2]}")

    def region(self, name, spec, reading):
        x, z = reading['position'][0], reading['position'][2]
        d = math.hypot(x - spec['centre'][0], z - spec['centre'][1])
        self.check(f'{name} end region', d <= spec['radius'], f'{d:.3f} m, radius {spec["radius"]}')

    def path1(self):
        self.reset()
        self.hold('a', 150)
        self.hold('w', 420)
        self.capture('aisle', 0, -18)
        self.capture('cover', -60, -38)
        self.jump('cover-air', 'cover-land', -60, -38)
        self.look(0, -17.38)
        self.hold('w', 430)
        self.hold('a', 560)
        self.hold('w', 330)
        self.capture('jug', -20, -41)
        self.jump('jug-air', 'jug-land', -20, -41)
        self.capture('window', 0, -4)
        self.capture('wash', -60, -26)
        self.region('path1 wash', ROUTE_END['path1'], self.shots['wash'])
        self.look(0, 72)
        self.capture('zenith', 0, 72)
        self.look(0, -18)
        self.hold('s', 300)
        self.capture('return', 0, -18)

    def path2(self):
        self.reset()
        self.hold('a', 110)
        self.hold('w', 1020)
        self.capture('pillow', -34, -24)
        self.jump('pillow-air', 'pillow-land', -34, -24)
        self.capture('seat', 22, -42)
        self.capture('fold', -113, -47)
        self.look(0, -17)
        self.hold('q', 1850)
        now = self.now()
        door = self.capture('door', now['yaw'], now['pitch'])
        self.region('path2 door', ROUTE_END['path2'], door)
        self.jump('door-air', 'door-land', now['yaw'], now['pitch'])

    def path3(self):
        self.reset()
        self.hold('s', 240)
        self.hold('a', 400)
        left = self.capture('side-left', 0, -15)
        self.hold('d', 776)
        right = self.capture('side-right', 0, -15)
        moved = math.hypot(right['position'][0] - left['position'][0], right['position'][2] - left['position'][2])
        self.check('side lateral travel', moved >= 1.95, f'{moved:.3f} m')


def main():
    if len(sys.argv) != 3:
        sys.exit('usage: python3 tools/capture/bedroom_hybrid.py BASE_URL OUTPUT_DIR')
    base, out = sys.argv[1].rstrip('/'), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    walk = Walk(out)
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='chrome', headless=True, args=LAUNCH_ARGS)
            try:
                page = browser.new_page(viewport={'width': 1124, 'height': 880}, device_scale_factor=1)
                walk.page = page
                page.clock.install(time=CLOCK_START)
                page.on('console', lambda m: errors.append(f'console: {m.text}') if m.type == 'error' else None)
                page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
                page.goto(base + '/?world=bedroom&review=1', wait_until='networkidle')
                page.wait_for_selector('#stage[data-status=ready]', timeout=120000)
                page.focus('#stage-view')
                page.clock.pause_at(CLOCK_PAUSE)
                page.clock.run_for(64)
                first = walk.now()
                (out / 'initial.json').write_text(json.dumps(
                    {k: first.get(k) for k in ('renderer', 'landmarks', 'frames', 'fov', 'loadMs', 'canvas')}, indent=1))
                walk.capture('front', first['yaw'], first['pitch'])
                walk.capture('back', 180, -12)
                walk.capture('up', 0, 65)
                walk.capture('left', 90, -5)
                walk.capture('right', -90, -5)
                walk.path1()
                walk.path2()
                walk.path3()
            finally:
                browser.close()
    except Exception as exc:  # still write checks.json below
        errors.append(f'run: {exc}')
    finally:
        ok = not errors and bool(walk.shots) and all(c['ok'] for c in walk.checks)
        (out / 'checks.json').write_text(json.dumps({
            'ok': ok, 'base': sys.argv[1], 'captures': list(walk.shots), 'checks': walk.checks, 'errors': errors,
        }, indent=1))
        failed = [c for c in walk.checks if not c['ok']]
        print(f"{'PASS' if ok else 'FAIL'}: {len(walk.shots)} captures, "
              f"{len(walk.checks) - len(failed)}/{len(walk.checks)} checks, {len(errors)} errors -> {out}")
        for c in failed[:10]:
            print(f"  x {c['name']}: {c['detail']}")
        for e in errors[:5]:
            print(f"  ! {e[:200]}")
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
