#!/usr/bin/env python3
"""Regression checks for the walk controls and the public toolbar.

Usage: python3 tools/capture/easy_controls.py BASE_URL OUTDIR [--webkit]

Walk checks use the installed Chrome channel, or Playwright WebKit with --webkit.
They run on ?world=paris&review=1&joystick=1&dpr=1 with a fake clock and read the
pose from window.__paintingReview.read(). Toolbar checks run on the public
?world=paris page at four sizes and save one screenshot per size. Results go to
OUTDIR/easy_controls.json. The script exits 1 on any failed check or page error.
"""
import json
import math
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

CLOCK_START = datetime(2026, 12, 12, 11, tzinfo=timezone.utc)
CLOCK_PAUSE = datetime(2026, 12, 12, 11, 15, tzinfo=timezone.utc)
REVIEW_QUERY = '/?world=paris&review=1&joystick=1&dpr=1'
PUBLIC_QUERY = '/?world=paris'
READY = '#stage[data-status=ready]'
READ = '() => window.__paintingReview.read()'
LAUNCH_ARGS = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding']
PUBLIC_SIZES = [
    ('desktop', 1240, 780, False),
    ('phone', 390, 844, True),
    ('small-phone', 320, 640, True),
    ('landscape-phone', 844, 390, True),
]
REQUIRED_TOOLS = ('turn-around', 'source', 'reset', 'compare')
TOUCH_TOOLS = ('jump', 'joystick')


def pose(page):
    return page.evaluate(READ)


def run(page, ms):
    page.clock.run_for(ms)


def gap(a, b):
    """Ground distance in metres between two poses."""
    return math.hypot(a['position'][0] - b['position'][0], a['position'][2] - b['position'][2])


def wrap(angle):
    return (angle + math.pi) % (2 * math.pi) - math.pi


def heading(yaw_rad):
    """Forward and right as (x, z). Yaw 0 looks down -Z; positive yaw turns left."""
    return (-math.sin(yaw_rad), -math.cos(yaw_rad)), (math.cos(yaw_rad), -math.sin(yaw_rad))


def move_parts(a, b, f):
    """Forward and right components of the move from pose a to pose b."""
    fwd, right = heading(a['yaw'] * f)
    dx = b['position'][0] - a['position'][0]
    dz = b['position'][2] - a['position'][2]
    return dx * fwd[0] + dz * fwd[1], dx * right[0] + dz * right[1]


def radian_factor(page):
    """setLook takes degrees; the reading may come back in radians or degrees."""
    page.evaluate('() => window.__paintingReview.setLook(90, 0)')
    yaw = pose(page)['yaw']
    page.evaluate('() => window.__paintingReview.setLook(0, 0)')
    run(page, 16)
    return math.pi / 180 if abs(yaw - 90) < 1 else 1.0


def look(page, yaw, pitch):
    page.evaluate('([y, p]) => window.__paintingReview.setLook(y, p)', [yaw, pitch])
    run(page, 16)


def stage_xy(page, fx, fy):
    box = page.locator('#stage-view').bounding_box()
    return box['x'] + box['width'] * fx, box['y'] + box['height'] * fy


def centre(box):
    return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2


def mouse_tap(page, fx=0.5, fy=0.42):
    x, y = stage_xy(page, fx, fy)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.up()


def reset(page):
    page.keyboard.press('r')
    run(page, 64)


def visible_box(loc):
    if loc.count() == 0 or not loc.first.is_visible():
        return None
    return loc.first.bounding_box()


def overlaps(a, b):
    return (a['x'] < b['x'] + b['width'] - 0.5 and b['x'] < a['x'] + a['width'] - 0.5
            and a['y'] < b['y'] + b['height'] - 0.5 and b['y'] < a['y'] + a['height'] - 0.5)


# Walk cases: each takes (run, page, f) where f converts reading units to radians.

def center_tap(r, page, f):
    p0 = pose(page)
    mouse_tap(page)
    d = []
    for _ in range(9):
        d.append(gap(pose(page), p0))
        run(page, 100)
    final = d[-1]
    r.check('center click steps about 1.25 m', abs(final - 1.25) <= 0.1, f'{final:.3f} m at 0.8 s')
    eased = all(b >= a - 1e-4 for a, b in zip(d, d[1:])) and 0.2 < d[2] < final - 0.02
    r.check('center click moves smoothly', eased, [round(x, 3) for x in d])
    stopped = pose(page)
    run(page, 800)
    r.check('center click stops', gap(pose(page), stopped) < 0.01)


def side_taps(r, page, f):
    for name, fx, sign in (('right', 0.9, 1), ('left', 0.1, -1)):
        reset(page)
        p0 = pose(page)
        mouse_tap(page, fx, 0.5)
        run(page, 1000)
        p1 = pose(page)
        fw, rt = move_parts(p0, p1, f)
        length = math.hypot(fw, rt)
        r.check(f'side click {name} moves {name}', length > 0.8 and sign * rt > 0.2 * length,
                f'forward {fw:.3f}, right {rt:.3f} m')


def drag_looks(r, page, f):
    p0 = pose(page)
    x, y = stage_xy(page, 0.5, 0.5)
    page.mouse.move(x, y)
    page.mouse.down()
    for i in range(1, 7):
        page.mouse.move(x + 20 * i, y)
    page.mouse.up()
    run(page, 800)
    p1 = pose(page)
    turned = abs(wrap((p1['yaw'] - p0['yaw']) * f))
    r.check('drag only looks', gap(p1, p0) < 1e-3 and turned > 0.2,
            f'moved {gap(p1, p0):.4f} m, turned {turned:.3f} rad')


def long_press(r, page, f):
    p0 = pose(page)
    x, y = stage_xy(page, 0.5, 0.5)
    page.mouse.move(x, y)
    page.mouse.down()
    run(page, 700)
    page.mouse.up()
    run(page, 800)
    r.check('long press does not step', gap(pose(page), p0) < 1e-3, f'{gap(pose(page), p0):.4f} m')


def arrows_turn(r, page, f):
    p0 = pose(page)
    page.keyboard.down('ArrowLeft')
    run(page, 400)
    page.keyboard.up('ArrowLeft')
    run(page, 16)
    p1 = pose(page)
    left = wrap((p1['yaw'] - p0['yaw']) * f)
    page.keyboard.down('ArrowRight')
    run(page, 400)
    page.keyboard.up('ArrowRight')
    run(page, 16)
    right = wrap((pose(page)['yaw'] - p1['yaw']) * f)
    r.check('ArrowLeft turns left and ArrowRight turns back', left > 0.3 and right < -0.3,
            f'left {left:.3f}, right {right:.3f} rad')


def arrows_walk(r, page, f):
    p0 = pose(page)
    page.keyboard.down('ArrowUp')
    run(page, 400)
    page.keyboard.up('ArrowUp')
    run(page, 16)
    p1 = pose(page)
    fw, lat = move_parts(p0, p1, f)
    r.check('ArrowUp walks forward', fw > 0.6 and abs(lat) < 0.3, f'forward {fw:.3f}, lateral {lat:.3f} m')
    page.keyboard.down('ArrowDown')
    run(page, 400)
    page.keyboard.up('ArrowDown')
    run(page, 16)
    back, _ = move_parts(p1, pose(page), f)
    r.check('ArrowDown walks back', back < -0.6, f'forward {back:.3f} m')


def turn_around(r, page, f):
    look(page, 0, -20)
    p0 = pose(page)
    page.keyboard.press('t')
    run(page, 600)
    p1 = pose(page)
    turned = wrap((p1['yaw'] - p0['yaw']) * f)
    r.check('T turns around in place', abs(abs(turned) - math.pi) < 0.05 and gap(p1, p0) < 1e-3,
            f'turned {math.degrees(turned):.1f} deg, moved {gap(p1, p0):.4f} m')
    r.check('T leaves pitch level', abs(p1['pitch'] * f) < 0.01, f'pitch {math.degrees(p1["pitch"] * f):.2f} deg')


def jump_mid_step(r, page, f):
    page.keyboard.down('w')
    run(page, 300)
    page.keyboard.press('Space')
    run(page, 272)
    apex = pose(page)['jump']
    r.check('Space jumps mid-step', apex['offset'] > 0.45, f'offset {apex["offset"]:.3f} m')
    run(page, 600)
    page.keyboard.up('w')
    run(page, 16)
    landed = pose(page)['jump']
    r.check('Space lands on the ground', landed['grounded'] and abs(landed['offset']) < 0.01, landed)


def keyboard_cancels(r, page, f):
    reset(page)
    p0 = pose(page)
    mouse_tap(page)
    run(page, 150)
    mid = pose(page)
    page.keyboard.press('a')
    run(page, 900)
    end = pose(page)
    r.check('a key press cancels a tap walk',
            gap(mid, p0) > 0.05 and gap(end, mid) < 0.02 and gap(end, p0) < 1.2,
            f'{gap(mid, p0):.3f} m at 0.15 s, {gap(end, mid):.3f} m after')


def blur_cancels(r, page, f):
    reset(page)
    p0 = pose(page)
    mouse_tap(page)
    run(page, 150)
    mid = pose(page)
    page.evaluate("() => window.dispatchEvent(new Event('blur'))")
    run(page, 900)
    end = pose(page)
    r.check('blur cancels a tap walk', gap(mid, p0) > 0.05 and gap(end, mid) < 0.02,
            f'{gap(end, mid):.3f} m after blur')


def reset_cancels(r, page, f):
    reset(page)
    p0 = pose(page)
    mouse_tap(page)
    run(page, 150)
    mid = pose(page)
    page.keyboard.press('r')
    run(page, 64)
    at_reset = pose(page)
    run(page, 900)
    end = pose(page)
    r.check('Reset cancels a tap walk and restores home',
            gap(mid, p0) > 0.05 and gap(at_reset, p0) < 0.02 and gap(end, at_reset) < 0.02,
            f'home offset {gap(at_reset, p0):.3f} m, drift {gap(end, at_reset):.3f} m')


def held_keys(r, page, f):
    reset(page)
    p0 = pose(page)
    page.keyboard.down('w')
    run(page, 900)
    page.keyboard.up('w')
    run(page, 16)
    released = pose(page)
    run(page, 800)
    r.check('no step after a held key is released', gap(pose(page), released) < 0.02,
            f'{gap(pose(page), released):.3f} m after release')
    key_only = gap(released, p0)
    reset(page)
    p0 = pose(page)
    page.keyboard.down('w')
    run(page, 300)
    mouse_tap(page)
    run(page, 600)
    page.keyboard.up('w')
    run(page, 16)
    with_tap = gap(pose(page), p0)
    r.check('a tap while a key is held does not stack', abs(with_tap - key_only) < 0.25,
            f'key only {key_only:.3f} m, with tap {with_tap:.3f} m')


def touch_tap_jump(r, page, f):
    p0 = pose(page)
    x, y = stage_xy(page, 0.5, 0.42)
    page.touchscreen.tap(x, y)
    run(page, 600)
    p1 = pose(page)
    r.check('touch tap steps about 1.25 m', abs(gap(p1, p0) - 1.25) <= 0.1, f'{gap(p1, p0):.3f} m')
    jx, jy = centre(page.locator('#jump').bounding_box())
    page.touchscreen.tap(jx, jy)
    run(page, 272)
    r.check('touch Jump rises', pose(page)['jump']['offset'] > 0.45, pose(page)['jump'])
    run(page, 600)
    landed = pose(page)
    r.check('touch Jump lands in place', landed['jump']['grounded'] and abs(landed['jump']['offset']) < 0.01
            and gap(landed, p1) < 0.02, landed['jump'])


def is_compare_open(page):
    return page.evaluate("() => document.querySelector('#compare').open")


class Run:
    def __init__(self, browser, base, out):
        self.browser, self.base, self.out = browser, base, out
        self.checks, self.errors = [], []

    def check(self, name, ok, detail=''):
        self.checks.append({'name': name, 'ok': bool(ok), 'detail': str(detail)})

    def new_page(self, size, touch):
        ctx = self.browser.new_context(viewport={'width': size[0], 'height': size[1]},
                                       device_scale_factor=1, has_touch=touch, is_mobile=touch)
        page = ctx.new_page()
        page.set_default_timeout(10000)
        page.on('pageerror', lambda e: self.errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: self.errors.append(f'console: {m.text}') if m.type == 'error' else None)
        return ctx, page

    def case(self, name, fn, page, f):
        try:
            fn(self, page, f)
        except Exception as exc:
            self.check(name, False, f'exception: {str(exc)[:200]}')

    def walk(self, label, size, touch, cases):
        """One fresh review context per group, with a fake clock as in bedroom_hybrid.py."""
        ctx, page = self.new_page(size, touch)
        try:
            page.clock.install(time=CLOCK_START)
            page.goto(self.base + REVIEW_QUERY, wait_until='networkidle')
            page.wait_for_selector(READY, timeout=120000)
            page.clock.pause_at(CLOCK_PAUSE)
            run(page, 64)
            page.focus('#stage-view')
            f = radian_factor(page)
            for name, fn in cases:
                self.case(name, fn, page, f)
        except Exception as exc:
            self.check(f'{label} loads', False, str(exc)[:300])
        finally:
            ctx.close()

    def public(self, name, w, h, touch):
        ctx, page = self.new_page((w, h), touch)
        before = len(self.errors)
        try:
            page.goto(self.base + PUBLIC_QUERY, wait_until='networkidle')
            page.wait_for_selector(READY, timeout=120000)
            page.screenshot(path=str(self.out / f'public-{name}.png'))
            self.toolbar(page, name, w, h, touch)
            self.interact(page, name, touch)
        except Exception as exc:
            self.check(f'{name} loads and runs', False, str(exc)[:300])
        finally:
            ctx.close()
        self.check(f'{name} page errors', len(self.errors) == before, self.errors[before:][:3])

    def toolbar(self, page, tag, w, h, touch):
        source_hide = page.locator('#source-hide')
        tools = {
            'turn-around': page.locator('#turn-around'),
            'jump': page.locator('#jump'),
            'source': source_hide if source_hide.is_visible() else page.locator('#source-show'),
            'reset': page.get_by_role('button', name=re.compile('reset', re.I)).first,
            'compare': page.get_by_role('button', name=re.compile('compare', re.I)).first,
            'joystick': page.locator('#joystick'),
        }
        boxes = {}
        for key, loc in tools.items():
            box = visible_box(loc)
            boxes[key] = box
            if key in REQUIRED_TOOLS or (touch and key in TOUCH_TOOLS):
                self.check(f'{tag} {key} visible', box is not None)
            if box:
                inside = (box['x'] >= -0.5 and box['y'] >= -0.5 and box['x'] + box['width'] <= w + 0.5
                          and box['y'] + box['height'] <= h + 0.5)
                self.check(f'{tag} {key} inside viewport', inside, box)
        shown = [k for k in boxes if boxes[k]]
        pairs = [f'{a}/{b}' for i, a in enumerate(shown) for b in shown[i + 1:] if overlaps(boxes[a], boxes[b])]
        self.check(f'{tag} toolbar controls do not overlap', not pairs, pairs)

    def interact(self, page, tag, touch):
        def activate(x, y):
            if touch:
                page.touchscreen.tap(x, y)
            else:
                page.mouse.click(x, y)

        x, y = stage_xy(page, 0.5, 0.5)
        activate(x, y)
        active = page.evaluate('() => document.activeElement && document.activeElement.id')
        self.check(f'{tag} stage takes focus', active == 'stage-view', active)

        turn = page.locator('#turn-around')
        covered = turn.evaluate(
            "el => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint("
            "r.x + r.width / 2, r.y + r.height / 2); return !!t && el.contains(t); }")
        self.check(f'{tag} turn-around is not covered', covered)
        before = len(self.errors)
        activate(*centre(turn.bounding_box()))
        page.wait_for_timeout(200)
        self.check(f'{tag} turn-around {"tap" if touch else "click"} runs without error', len(self.errors) == before)

        compare = page.get_by_role('button', name=re.compile('compare', re.I)).first
        if compare.count():
            compare.click()
            page.wait_for_timeout(100)
            self.check(f'{tag} compare dialog opens', is_compare_open(page))
            page.keyboard.press('Escape')
            page.wait_for_timeout(100)
            self.check(f'{tag} compare dialog closes', not is_compare_open(page))
        else:
            self.check(f'{tag} compare button found', False)

        if page.locator('#source-hide').is_visible():
            page.locator('#source-hide').click()
        self.check(f'{tag} Hide removes the original',
                   page.locator('#source').is_hidden() and page.locator('#source-show').is_visible())
        page.locator('#source-show').click()
        self.check(f'{tag} Original shows again', page.locator('#source').is_visible())

        reset_button = page.get_by_role('button', name=re.compile('^reset', re.I)).first
        before = len(self.errors)
        if reset_button.count():
            reset_button.click()
            page.wait_for_timeout(200)
        self.check(f'{tag} Reset runs and stage stays ready',
                   reset_button.count() > 0 and page.locator(READY).count() == 1 and len(self.errors) == before)


def main():
    webkit = '--webkit' in sys.argv[1:]
    args = [a for a in sys.argv[1:] if a != '--webkit']
    if len(args) != 2:
        sys.exit('usage: python3 tools/capture/easy_controls.py BASE_URL OUTDIR [--webkit]')
    base, out = args[0].rstrip('/'), Path(args[1])
    out.mkdir(parents=True, exist_ok=True)
    desk = (1124, 880)
    with sync_playwright() as p:
        if webkit:
            browser = p.webkit.launch(headless=True)
        else:
            browser = p.chromium.launch(channel='chrome', headless=True, args=LAUNCH_ARGS)
        r = Run(browser, base.rstrip('/'), out)
        try:
            r.walk('pointer', desk, False, [
                ('center click', center_tap), ('side clicks', side_taps),
                ('drag looks only', drag_looks), ('long press', long_press)])
            r.walk('keys', desk, False, [
                ('arrow turns', arrows_turn), ('arrow walks', arrows_walk),
                ('T turn around', turn_around), ('Space jump mid-step', jump_mid_step)])
            r.walk('cancel', desk, False, [
                ('keyboard cancel', keyboard_cancels), ('blur cancel', blur_cancels),
                ('reset cancel', reset_cancels)])
            r.walk('held', desk, False, [('held keys', held_keys)])
            r.walk('touch', (390, 844), True, [('touch tap and Jump', touch_tap_jump)])
            for name, w, h, touch in PUBLIC_SIZES:
                r.public(name, w, h, touch)
        finally:
            browser.close()

    failed = [c for c in r.checks if not c['ok']]
    ok = not failed and not r.errors
    (out / 'easy_controls.json').write_text(json.dumps(
        {'ok': ok, 'base': args[0], 'checks': r.checks, 'errors': r.errors}, indent=1))
    print(f"{'PASS' if ok else 'FAIL'}: {len(r.checks) - len(failed)}/{len(r.checks)} checks, "
          f"{len(r.errors)} page errors -> {out / 'easy_controls.json'}")
    for c in failed:
        print(f"  x {c['name']}: {c['detail']}")
    for e in r.errors[:5]:
        print(f'  ! {e[:200]}')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
