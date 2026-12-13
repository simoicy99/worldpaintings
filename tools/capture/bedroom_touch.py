#!/usr/bin/env python3
"""Mobile QA for the bedroom world (touch emulation).

Usage: python3 tools/capture/bedroom_touch.py BASE_URL OUT_DIR chrome|webkit [WORLD_ID]

WORLD_ID is optional and defaults to bedroom. It may contain only a-z, 0-9 and hyphens.
Chrome runs use the Playwright Chrome channel; webkit uses Playwright WebKit.
The iPhone 13 profile is emulated on the host; frame intervals are host measurements.
"""
import json
import math
import os
import re
import statistics
import sys
import time

from playwright.sync_api import sync_playwright

DEVICE = 'iPhone 13'
READ_JS = "() => window.__paintingReview.read()"
FRAME_INIT_JS = """() => {
  const s = { bucket: 'idle', data: {}, last: null, on: true };
  window.__qaFrames = s;
  const tick = (t) => {
    if (s.last !== null) {
      (s.data[s.bucket] = s.data[s.bucket] || []).push(t - s.last);
    }
    s.last = t;
    if (s.on) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}"""
JUMP_START_JS = """(ms) => {
  const rec = { samples: [], done: false };
  window.__qaJump = rec;
  const t0 = performance.now();
  const step = (t) => {
    let j = {};
    try {
      const r = window.__paintingReview.read() || {};
      j = r.jump || {};
    } catch (e) {
      rec.error = String(e);
    }
    rec.samples.push({
      t: Math.round(t - t0),
      offset: typeof j.offset === 'number' ? j.offset : null,
      grounded: j.grounded === undefined ? null : j.grounded,
    });
    if (t - t0 < ms) requestAnimationFrame(step); else rec.done = true;
  };
  requestAnimationFrame(step);
}"""
PERF_JS = """() => {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const res = performance.getEntriesByType('resource').map((e) => ({
    name: e.name, initiatorType: e.initiatorType,
    encodedBodySize: e.encodedBodySize, transferSize: e.transferSize,
  }));
  return {
    navigation: {
      transferSize: nav.transferSize, encodedBodySize: nav.encodedBodySize,
      decodedBodySize: nav.decodedBodySize, type: nav.type,
    },
    resources: res,
  };
}"""


def read(page):
    try:
        return page.evaluate(READ_JS) or {}
    except Exception as exc:
        return {'_error': str(exc)}


def num(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    return None


def vec_xz(p):
    if isinstance(p, dict):
        if 'x' in p and 'z' in p:
            return float(p['x']), float(p['z'])
        return None
    if isinstance(p, (list, tuple)) and len(p) >= 3:
        return float(p[0]), float(p[2])
    return None


def horiz_dist(a, b):
    pa, pb = vec_xz(a), vec_xz(b)
    if not pa or not pb:
        return None
    return math.hypot(pa[0] - pb[0], pa[1] - pb[1])


def stats(vals):
    if not vals:
        return {'count': 0}
    s = sorted(vals)
    p95 = s[min(len(s) - 1, int(round(0.95 * (len(s) - 1))))]
    return {
        'count': len(s),
        'mean_ms': round(statistics.mean(s), 2),
        'median_ms': round(statistics.median(s), 2),
        'p95_ms': round(p95, 2),
        'max_ms': round(s[-1], 2),
    }


def snapshot(r):
    ground = r.get('ground') if isinstance(r.get('ground'), dict) else {}
    return {
        'renderer': r.get('renderer'),
        'fps': r.get('fps'),
        'canStand': ground.get('canStand'),
        'position': r.get('position'),
        'headroom': r.get('headroom', ground.get('headroom')),
        'yaw': r.get('yaw'),
        'jump': r.get('jump'),
        'error': r.get('_error'),
    }


def shot(page, path):
    page.screenshot(path=path, type='jpeg', quality=80)


def set_bucket(page, name):
    page.evaluate("(b) => { window.__qaFrames.bucket = b; }", name)


def touch(cdp, kind, points):
    cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})


def gesture(page, cdp, x0, y0, x1, y1, steps=10):
    """Touch start at (x0,y0), move linearly to (x1,y1), hold 440ms, release, wait 100ms."""
    touch(cdp, 'touchStart', [{'x': x0, 'y': y0}])
    for i in range(1, steps + 1):
        t = i / steps
        touch(cdp, 'touchMove', [{'x': x0 + (x1 - x0) * t, 'y': y0 + (y1 - y0) * t}])
        page.wait_for_timeout(16)
    page.wait_for_timeout(440)
    touch(cdp, 'touchEnd', [])
    page.wait_for_timeout(100)


def jump_test(page, out_dir, tag, fails):
    page.evaluate(JUMP_START_JS, 1400)
    page.wait_for_timeout(50)
    page.tap('#jump', timeout=10000)
    page.wait_for_timeout(185)
    apex = read(page)
    shot(page, os.path.join(out_dir, tag + '_jump_apex.jpg'))
    page.wait_for_function('() => window.__qaJump && window.__qaJump.done', timeout=8000)
    samples = page.evaluate('() => window.__qaJump.samples')
    landed = read(page)
    shot(page, os.path.join(out_dir, tag + '_jump_landed.jpg'))

    with_offset = [s for s in samples if s.get('offset') is not None]
    peak = max(with_offset, key=lambda s: s['offset']) if with_offset else None
    peak_off = peak['offset'] if peak else None
    j = landed.get('jump') or {}
    end_off = num(j.get('offset'))
    g = j.get('grounded')
    grounded = bool(g) if g is not None else (end_off is not None and abs(end_off) < 0.01)

    if peak_off is None or peak_off < 0.48:
        fails.append('%s jump peak %s < 0.48m' % (tag, peak_off))
    if not grounded:
        fails.append('%s jump did not end grounded' % tag)
    return {
        'peak_offset_m': peak_off,
        'peak_t_ms': peak['t'] if peak else None,
        'grounded_end': grounded,
        'apex_state': snapshot(apex),
        'end_state': snapshot(landed),
        'offset_samples': samples,
    }


def run(page, cdp, which, url, out_dir, report):
    fails = report['failures']
    steps = report['steps']

    page.goto(url, wait_until='networkidle', timeout=90000)
    page.wait_for_selector('#stage[data-status=ready]', state='attached', timeout=90000)

    vp = page.viewport_size
    W, H = float(vp['width']), float(vp['height'])

    for sel in ('#joystick', '#jump'):
        ok = True
        try:
            page.locator(sel).wait_for(state='visible', timeout=15000)
        except Exception:
            ok = False
        report['visible'][sel[1:]] = ok
        if not ok:
            fails.append(sel + ' not visible')

    shot(page, os.path.join(out_dir, 'opening.jpg'))
    page.evaluate(FRAME_INIT_JS)
    t_start = time.monotonic()
    initial = read(page)
    steps['initial'] = snapshot(initial)

    if cdp is not None:
        box = page.locator('#joystick').bounding_box()
        cx = box['x'] + box['width'] / 2.0
        cy = box['y'] + box['height'] / 2.0

        before = read(page)
        set_bucket(page, 'walk')
        gesture(page, cdp, cx, cy, cx, cy - 0.36 * H)
        after = read(page)
        dist = horiz_dist(before.get('position'), after.get('position'))
        steps['walk'] = {'distance_m': dist, 'before': snapshot(before), 'after': snapshot(after)}
        if dist is None or dist <= 0.45:
            fails.append('walk distance %s <= 0.45m' % dist)

        set_bucket(page, 'view')
        pre = read(page)
        gesture(page, cdp, W * 0.5, H * 0.5, W * 0.5 - 0.25 * W, H * 0.5)
        post = read(page)
        yaw0, yaw1 = num(pre.get('yaw')), num(post.get('yaw'))
        dyaw = None if yaw0 is None or yaw1 is None else yaw1 - yaw0
        steps['view'] = {'yaw_before': yaw0, 'yaw_after': yaw1, 'yaw_delta': dyaw,
                         'after': snapshot(post)}
        if dyaw is None or abs(dyaw) < 0.01:
            fails.append('yaw did not change after drag (delta %s)' % dyaw)
    else:
        steps['walk'] = 'skipped (webkit: touch jump only)'
        steps['view'] = 'skipped (webkit: touch jump only)'

    set_bucket(page, 'jump')
    steps['jump'] = jump_test(page, out_dir, which, fails)

    remaining = 4.5 - (time.monotonic() - t_start)
    if remaining > 0:
        page.wait_for_timeout(int(remaining * 1000))
    set_bucket(page, 'idle')
    fps_read = read(page)
    steps['renderer'] = {
        'initial': initial.get('renderer'),
        'after_4_5s': fps_read.get('renderer'),
        'fps': fps_read.get('fps'),
        'snapshot': snapshot(fps_read),
    }

    frames = page.evaluate("() => { window.__qaFrames.on = false; return window.__qaFrames.data; }")
    report['frame_intervals'] = {k: stats(v) for k, v in (frames or {}).items()}

    perf = page.evaluate(PERF_JS)
    nav = perf['navigation']
    res = perf['resources']
    report['transfer'] = {
        'navigation': nav,
        'resource_count': len(res),
        'total_transfer_bytes': (nav.get('transferSize') or 0)
        + sum((r.get('transferSize') or 0) for r in res),
        'total_encoded_body_bytes': (nav.get('encodedBodySize') or 0)
        + sum((r.get('encodedBodySize') or 0) for r in res),
        'resources': res,
    }


def main():
    if len(sys.argv) not in (4, 5) or sys.argv[3].lower() not in ('chrome', 'webkit'):
        sys.stderr.write(__doc__)
        return 2
    world = sys.argv[4] if len(sys.argv) == 5 else 'bedroom'
    if not re.fullmatch(r'[a-z0-9-]+', world):
        sys.stderr.write(__doc__)
        return 2
    base, out_dir, which = sys.argv[1], sys.argv[2], sys.argv[3].lower()
    os.makedirs(out_dir, exist_ok=True)
    url = base.rstrip('/') + '/?world=' + world + '&review=1&joystick=1'

    errors = {'console': [], 'shader': [], 'exceptions': []}
    report = {
        'url': url,
        'visible': {},
        'errors': errors,
        'failures': [],
        'steps': {},
    }
    fails = report['failures']

    def on_console(msg):
        text = msg.text
        if msg.type == 'error':
            errors['console'].append(text)
        if 'shader' in text.lower() and msg.type in ('error', 'warning'):
            errors['shader'].append('%s: %s' % (msg.type, text))

    try:
        with sync_playwright() as pw:
            if which == 'chrome':
                browser = pw.chromium.launch(channel='chrome', headless=True)
            else:
                browser = pw.webkit.launch()
            try:
                context = browser.new_context(**pw.devices[DEVICE])
                page = context.new_page()
                page.on('console', on_console)
                page.on('pageerror', lambda exc: errors['exceptions'].append(str(exc)))
                cdp = context.new_cdp_session(page) if which == 'chrome' else None
                try:
                    run(page, cdp, which, url, out_dir, report)
                except Exception as exc:
                    fails.append('flow: %s' % exc)
            finally:
                browser.close()
    except Exception as exc:
        fails.append('launch: %s' % exc)

    if errors['console']:
        fails.append('%d console error(s)' % len(errors['console']))
    if errors['shader']:
        fails.append('%d shader error(s)' % len(errors['shader']))
    if errors['exceptions']:
        fails.append('%d page exception(s)' % len(errors['exceptions']))

    report['passed'] = not fails
    path = os.path.join(out_dir, 'report.json')
    with open(path, 'w') as f:
        json.dump(report, f, indent=2, default=str)
    print(json.dumps({'browser': which, 'passed': report['passed'],
                      'failures': fails, 'report': path}))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
