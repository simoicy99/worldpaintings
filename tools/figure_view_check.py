#!/usr/bin/env python3
"""Regression check for three figure close-ups that once shipped badly (Socrates, Cezanne, Sargent).

    python3 tools/figure_view_check.py --base http://127.0.0.1:5173/ --out /tmp/figure-views   # live browser
    python3 tools/figure_view_check.py --from /tmp/figure-views                                # saved frames, pixels only

Live mode opens ?world=<w>&view=<v>&review=1 in Chrome at 1092x657, device pixel ratio 1, waits for a stable
frame, checks the camera read from window.__paintingReview.read() against the measured pose, takes a real page
screenshot (<out>/<world>-candidate.png) and judges it. `--from DIR` judges <world>-candidate.png files without a
browser, so the pose and browser errors are not checked. Baselines are evidence/figure-reconstruction/
<world>-before.jpg (known bad) and <world>-after.jpg (approved), both 1092x657, and are only read.

Per world, two subject crops are compared (never the whole frame, so empty architecture cannot matter). Every
crop must stay within an absolute bound of the approved AFTER, which an exact AFTER meets and an exact BEFORE
does not. At least one crop must also differ clearly between BEFORE and AFTER, otherwise the pair cannot tell
fixed from broken. Crops that are unchanged for good reason are fine. This is a regression for these defects,
not a test that new artwork reads as a person. Exit 0 pass, 1 fail, 2 usage.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from PIL import Image, ImageChops, ImageStat

sys.dont_write_bytecode = True

BASELINES = Path(__file__).resolve().parent.parent / 'evidence' / 'figure-reconstruction'
SIZE = (1092, 657)

# Measured walk poses (metres, degrees), kept here and not read from the app so a view that falls back to the
# painter's start fails. Crops are (x0, y0, x1, y1) fractions of the frame, picked on the known-bad frames.
WORLDS = {
    'socrates': dict(view='right-aisle', pose=(3.896, 1.55, -5.9184, 83.732, 1.005),
                     rois={'face_arm': (0.33, 0.25, 0.56, 0.62), 'right_robes': (0.74, 0.27, 1.0, 1.0)}),
    'card-players': dict(view='blue-coat', pose=(1.6999, 1.58, -4.0036, 103.826, -13.966),
                         rois={'foreground': (0.22, 0.70, 0.85, 1.0), 'faces': (0.30, 0.15, 0.78, 0.70)}),
    'madame-x': dict(view='profile', pose=(1.2484, 1.6, -4.4387, 94.899, 4.491),
                     rois={'face_eye': (0.37, 0.40, 0.58, 0.76), 'neck_shoulder': (0.34, 0.74, 0.60, 1.0)}),
}

# Calibrated for this revision on the six painted-subject crops. A live replay from the saved public poses against
# the approved frames scored about LF 0.002 and MAE 0.004 to 0.005. The exact old frames scored LF 0.06 to 0.24 and
# MAE 0.05 to 0.17, and every crop separated BEFORE from AFTER by 0.06 or more. Re-encoding, mild noise and a 4 percent
# exposure change of a real frame stayed under about 0.015. The limits sit between these, so they are a basis for
# this revision, not a promise for new art or every GPU. Per-pair scores for each release are in verification.json.
LF_MAX = 0.025   # candidate vs AFTER, 16x16 area-average RGB RMS error (0..1), blind to pixel noise
MAE_MAX = 0.03   # candidate vs AFTER, full-resolution mean absolute RGB error (0..1), the absolute ceiling
SEP_MIN = 0.05   # BEFORE vs AFTER low-frequency error that counts a crop as genuinely discriminating
# Recorded poses carry 3 or 4 decimals. These allow about a pixel of camera difference at these distances.
POS_TOL, ANGLE_TOL = 0.005, 0.1


class Fail(Exception):
    """An input or browser precondition does not hold."""


def load(path, what):
    try:
        with Image.open(path) as im:
            frame = im.convert('RGB')
    except Exception as exc:
        raise Fail('%s unreadable or missing: %s (%s)' % (what, path, exc)) from exc
    if frame.size != SIZE:
        raise Fail('%s is %dx%d, expected %dx%d: %s' % (what, *frame.size, *SIZE, path))
    return frame


def crop(frame, box):
    return frame.crop(tuple(round(f * s) for f, s in zip(box, SIZE + SIZE)))


def lf(a, b, grid=16):
    """Grid RMS error of area-averaged crops, 0..1."""
    ga, gb = a.resize((grid, grid), Image.BOX), b.resize((grid, grid), Image.BOX)
    ss = sum((u - v) ** 2 for p, q in zip(ga.getdata(), gb.getdata()) for u, v in zip(p, q))
    return math.sqrt(ss / (grid * grid * 3)) / 255


def mae(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3 / 255


def judge_frames(rois, cand, before, after):
    """Per-crop errors and failure messages for one candidate frame."""
    out, failures = {}, []
    for name, box in rois.items():
        c, b, a = crop(cand, box), crop(before, box), crop(after, box)
        out[name] = r = {k: round(v, 5) for k, v in dict(
            lf_after=lf(c, a), mae_after=mae(c, a), lf_before=lf(c, b), mae_before=mae(c, b), separation=lf(b, a)).items()}
        if r['lf_after'] > LF_MAX or r['mae_after'] > MAE_MAX:
            near = ', nearer the known-bad BEFORE' if r['lf_before'] < r['lf_after'] else ''
            failures.append('%s differs from the approved AFTER (lf %.4f of %.4f, mae %.4f of %.4f%s)'
                            % (name, r['lf_after'], LF_MAX, r['mae_after'], MAE_MAX, near))
    if max(r['separation'] for r in out.values()) < SEP_MIN:
        failures.append('no crop separates BEFORE from AFTER (best %.4f, need %.4f), so the pair cannot tell fixed from broken'
                        % (max(r['separation'] for r in out.values()), SEP_MIN))
    return out, failures


def check_pose(reading, expected):
    """Problems with a window.__paintingReview.read() snapshot against the measured pose, empty when it matches."""
    try:
        got, yaw, pitch = [float(v) for v in reading['position']], float(reading['yaw']), float(reading['pitch'])
        want, wyaw, wpitch = expected[:3], expected[3], expected[4]
        problems = [] if reading.get('status') == 'ready' else ['stage status is %r, not ready' % reading.get('status')]
        if (max(abs(g - w) for g, w in zip(got, want)) > POS_TOL or abs((yaw - wyaw + 180) % 360 - 180) > ANGLE_TOL
                or abs(pitch - wpitch) > ANGLE_TOL):
            msg = 'pose is %s yaw %.3f pitch %.3f, expected %s yaw %s pitch %s' % (got, yaw, pitch, list(want), wyaw, wpitch)
            start = (reading.get('start') or {}).get('position')
            if start and max(abs(g - s) for g, s in zip(got, start)) <= POS_TOL:
                msg += ' (the painter\'s start, so the named view fell back)'
            problems.append(msg)
        jump, canvas = reading.get('jump') or {}, reading.get('canvas') or {}
        if jump.get('grounded') is not True or abs(jump.get('offset', 1)) > 0.005:
            problems.append('visitor is mid-jump')
        if (canvas.get('pixelWidth'), canvas.get('pixelHeight'), canvas.get('pixelRatio')) != (*SIZE, 1):
            problems.append('canvas is %sx%s at ratio %s, expected %dx%d at 1' % (canvas.get('pixelWidth'), canvas.get('pixelHeight'), canvas.get('pixelRatio'), *SIZE))
        return problems
    except (KeyError, TypeError, ValueError) as exc:
        return ['reading is malformed (%s: %s)' % (type(exc).__name__, exc)]


def live_problems(got, pose):
    """Browser-side failures of one live capture: wrong pose, browser errors, a frame that never settled."""
    return (check_pose(got['reading'], pose) + ['browser error: %s' % e for e in got['errors']]
            + ([] if got['stable'] else ['WebGL frame never stabilised']))


def view_url(base, world):
    parts = urlsplit(base)
    if parts.scheme not in ('http', 'https') or not parts.netloc or parts.query or parts.fragment:
        raise Fail('base must be http(s)://host[:port]/path without query or fragment, got %r' % base)
    return urlunsplit((parts.scheme, parts.netloc, parts.path or '/', 'world=%s&view=%s&review=1' % (world, WORLDS[world]['view']), ''))


def capture(base, worlds, out, browser_name='chrome'):
    """Real screenshot per world. Returns {world: {'path', 'reading', 'errors', 'stable'} or {'fatal'}}."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise Fail('playwright is not installed: %s' % exc) from exc
    read, got = '() => window.__paintingReview.read()', {}
    with sync_playwright() as pw:
        # Installed Chrome renders WebGL normally. Only the bundled Chromium may need the software renderer.
        launch = dict(headless=True, args=['--disable-background-timer-throttling', '--disable-renderer-backgrounding'])
        if browser_name == 'chrome':
            launch['channel'] = 'chrome'
        else:
            launch['args'].append('--enable-unsafe-swiftshader')
        browser = pw.chromium.launch(**launch)
        try:
            for world in worlds:
                ctx = browser.new_context(viewport=dict(width=SIZE[0], height=SIZE[1]), device_scale_factor=1)
                ctx.set_default_timeout(60_000)
                page, errors = ctx.new_page(), []
                page.on('console', lambda m, e=errors: m.type == 'error' and e.append('console: %s' % m.text))
                page.on('pageerror', lambda x, e=errors: e.append('page error: %s' % x))
                page.on('requestfailed', lambda r, e=errors: e.append('request failed: %s %s' % (r.url, r.failure)))
                page.on('response', lambda r, e=errors: r.status >= 400 and e.append('HTTP %d: %s' % (r.status, r.url)))
                try:
                    page.goto(view_url(base, world), wait_until='load')
                    page.wait_for_function('() => window.__paintingReview !== undefined', timeout=30_000)
                    page.evaluate('() => window.__paintingReview.ready()')
                    page.wait_for_selector('#stage[data-status="ready"]', timeout=90_000)
                    got[world] = dict(errors=errors, **stable_shot(page, Path(out) / ('%s-candidate.png' % world), read))
                except Exception as exc:  # this world fails, the others still run
                    got[world] = dict(errors=errors, fatal='world did not reach a stable frame: %s' % str(exc).splitlines()[0])
                finally:
                    ctx.close()
        finally:
            browser.close()
    return got


def stable_shot(page, path, read, tries=20):
    """Screenshot until two consecutive screenshots agree and the render loop is advancing; keep the last either way."""
    prev, frames0 = None, page.evaluate(read)['frames']['frames']
    for _ in range(tries):
        shot = page.screenshot(type='png')
        img, reading = Image.open(io.BytesIO(shot)).convert('RGB'), page.evaluate(read)
        stable = prev is not None and img.size == prev.size and mae(img, prev) <= 0.004 and reading['frames']['frames'] - frames0 >= 5
        if stable:
            break
        prev = img
        page.wait_for_timeout(300)
    path.write_bytes(shot)
    return dict(path=str(path), reading=reading, stable=stable)


def candidate_path(world, got, src):
    if got.get('path'):
        return got['path']
    found = [p for e in ('png', 'jpg') for p in [Path(src) / ('%s-candidate.%s' % (world, e))] if p.is_file()]
    return found[0] if found else Path(src) / (world + '-candidate.png')


def run(args):
    worlds = args.worlds or list(WORLDS)
    base_dir = Path(args.baselines).resolve()
    out = Path(args.out).resolve() if args.out else None
    if out and (out == base_dir or base_dir in out.parents):
        raise Fail('--out must not be inside the baseline directory, baselines are only read')
    if out:
        out.mkdir(parents=True, exist_ok=True)
    live = capture(args.base, worlds, out, args.browser) if args.base else {}
    results = []
    for world in worlds:
        got = live.get(world, {})
        res = dict(world=world, pose_verified=bool(args.base), failures=[])
        try:
            before, after = load(base_dir / (world + '-before.jpg'), 'BEFORE baseline'), load(base_dir / (world + '-after.jpg'), 'AFTER baseline')
            if got.get('fatal'):
                raise Fail(got['fatal'])
            cand = load(candidate_path(world, got, args.src), 'candidate frame')
            res['rois'], res['failures'] = judge_frames(WORLDS[world]['rois'], cand, before, after)
        except Fail as exc:
            res['failures'].append(str(exc))
        if 'reading' in got:
            res['reading'] = got['reading']
            res['failures'] += live_problems(got, WORLDS[world]['pose'])
        res['passed'] = not res['failures']
        results.append(res)
        print('%s  %s%s' % ('PASS' if res['passed'] else 'FAIL', world, '' if args.base else '  (pixels only, pose not verified)'))
        for name, r in sorted(res.get('rois', {}).items(), key=lambda kv: -kv[1]['separation']):
            print('   %-14s vs AFTER lf %.4f mae %.4f | vs BEFORE lf %.4f mae %.4f | BEFORE-AFTER %.4f'
                  % (name, r['lf_after'], r['mae_after'], r['lf_before'], r['mae_before'], r['separation']))
        for f in res['failures']:
            print('   ! %s' % f)
    passed = all(r['passed'] for r in results)
    if out:
        (out / 'report.json').write_text(json.dumps(dict(limits=dict(lf_max=LF_MAX, mae_max=MAE_MAX, sep_min=SEP_MIN), passed=passed, results=results), indent=1))
    return 0 if passed else 1


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--base', help='running site URL, e.g. http://127.0.0.1:5173/')
    mode.add_argument('--from', dest='src', metavar='DIR', help='judge <world>-candidate.png files in DIR, no browser')
    ap.add_argument('--out', help='keep screenshots and report.json here (required with --base)')
    ap.add_argument('--worlds', nargs='+', choices=list(WORLDS), help='default all')
    ap.add_argument('--browser', choices=('chrome', 'chromium'), default='chrome', help='chrome = installed Google Chrome, chromium = Playwright build (default %(default)s)')
    ap.add_argument('--baselines', default=str(BASELINES), help='default %(default)s')
    args = ap.parse_args(argv)
    if args.base and not args.out:
        ap.error('--base needs --out')
    try:
        return run(args)
    except Fail as exc:
        print('FAIL: %s' % exc, file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
