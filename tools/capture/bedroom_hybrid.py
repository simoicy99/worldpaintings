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
        self.frames = []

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
        r = self.page.evaluate(READ)
        self.frames.append(('read', r))
        return r

    def capture(self, name, yaw, pitch):
        res = self.page.evaluate(SHOT, [yaw, pitch])
        (self.out / f'{name}.jpg').write_bytes(base64.b64decode(res['url'].split(',', 1)[1]))
        r = res['reading']
        self.frames.append((name, r))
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
        same_y = abs(before['position'][1] - landed['position'][1]) < 1e-3
        self.check(f'{land} same Y', same_y,
                   f"y={before['position'][1]} -> {landed['position'][1]}")
        # Deterministic in the fixed Chrome capture: takeoff is the pre-jump view, so its JPG
        # differs from the apex frame and matches the landing frame byte for byte.
        takeoff = air[:-len('-air')] if air.endswith('-air') else air
        takeoff_jpg = (self.out / f'{takeoff}.jpg').read_bytes()
        self.check(f'{air} apex differs from {takeoff} takeoff', takeoff_jpg != (self.out / f'{air}.jpg').read_bytes())
        self.check(f'{land} matches {takeoff} takeoff', takeoff_jpg == (self.out / f'{land}.jpg').read_bytes())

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

    def displacement(self, name, before, after, minimum=0.2):
        dx = after['position'][0] - before['position'][0]
        dz = after['position'][2] - before['position'][2]
        d = math.hypot(dx, dz)
        self.check(f'{name} measured XZ move', d >= minimum, f'{d:.3f} m (dx={dx:.3f}, dz={dz:.3f}), min {minimum}')

    def frame_checks(self):
        n = len(self.frames)

        def label(i, name):
            return f'{i} {name}'

        bad_cam = [label(i, name) for i, (name, r) in enumerate(self.frames)
                   if not all(math.isfinite(float(v)) for v in [*r['position'], r['yaw'], r['pitch']])]
        bad_stand = [label(i, name) for i, (name, r) in enumerate(self.frames) if not r['ground']['canStand']]
        bad_y = [label(i, name) for i, (name, r) in enumerate(self.frames)
                 if not abs(r['ground']['y']) <= 1e-3]
        self.check('all frame cameras finite', not bad_cam,
                   f'{n} samples; failures: {bad_cam or "none"}')
        self.check('all frame positions standable', not bad_stand,
                   f'{n} samples; failures: {bad_stand or "none"}')
        self.check('all frame ground y zero', not bad_y,
                   f'{n} samples; failures: {bad_y or "none"}')

    def path4(self):
        self.reset()
        origin = self.now()
        self.hold('w', 392)
        approach = self.now()
        self.displacement('path4 footboard approach', origin, approach)
        self.capture('footboard', -43, -12)
        self.hold('a', 110)
        self.hold('w', 418)
        bedside = self.now()
        self.displacement('path4 bedside walk', approach, bedside)
        self.capture('fabric', -88, -38)
        self.jump('fabric-air', 'fabric-land', -88, -38)
        self.capture('crest', -111, -21)
        self.look(-141, -17)
        retreat_from = self.now()
        self.hold('s', 260)
        self.displacement('path4 rail retreat', retreat_from, self.now())
        self.capture('rail', -73, -48)
        self.jump('rail-air', 'rail-land', -73, -48)
        self.reset()
        foot_from = self.now()
        self.hold('d', 366)
        self.hold('w', 490)
        self.displacement('path4 foot approach', foot_from, self.now())
        self.capture('foot', 6, -16)
        self.jump('foot-air', 'foot-land', 6, -16)

    def path5(self):
        self.reset()
        self.hold('a', 110)
        self.hold('w', 1020)
        self.capture('ladder', 22, -45)
        self.jump('ladder-air', 'ladder-land', 22, -45)
        self.capture('pegs', -6, -8)
        self.jump('pegs-air', 'pegs-land', -6, -8)
        self.capture('rush', 13, -57)
        self.capture('collar', -14, 2)
        self.reset()
        self.hold('a', 150)
        self.hold('w', 850)
        self.hold('a', 560)
        self.hold('w', 330)
        self.capture('sleeve', -41, -6)
        self.jump('sleeve-air', 'sleeve-land', -41, -6)
        self.reset()
        self.hold('a', 150)
        self.hold('w', 830)
        self.hold('a', 202)
        self.capture('sidechair', -25, -32)
        self.jump('sidechair-air', 'sidechair-land', -25, -32)
        self.reset()
        self.hold('a', 150)
        self.hold('w', 850)
        self.hold('a', 560)
        self.hold('w', 330)
        self.look(-41, -6)
        self.hold('a', 345)
        self.hold('w', 830)
        self.capture('thread', -17, -39)
        self.jump('thread-air', 'thread-land', -17, -39)
        self.reset()
        self.hold('w', 260)
        self.capture('near', 51, -29)
        self.reset()
        self.hold('a', 218)
        self.hold('s', 120)
        self.capture('rack', 32, -2)
        self.jump('rack-air', 'rack-land', 32, -2)
        self.reset()
        self.hold('s', 260)
        self.capture('hall', -150, -1)
        self.frame_checks()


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
                walk.path4()
                walk.path5()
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
