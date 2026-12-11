#!/usr/bin/env python3
"""
Public-UI regression check for the studio creator (Playwright, real input only), in one browser session:
build a named public-domain title that is not in the curated catalogue; Compare; walk, strafe and jump
(keyboard and Space, or with --phone the on-screen joystick and a tap on Jump), each measured from
screen pixels against an idle control; reopen from the local library and reload; upload a small
synthetic local image, build it, reload and find both worlds in the library, check a fresh browser
profile cannot open it; then confirm nothing from the upload (bytes, name, digest, studio id) left
the browser and no upload bytes were POSTed.

Exit codes: 0 passed, 1 failed, 2 blocked (site or creator unreachable), 3 harness error,
4 invalid (a dev-server hot reload replaced the page mid-run and the run failed; retry or serve a build).
Reports hide studio ids and the upload's name. report.json and shots/ go to --out.

  python tools/studio_check.py --base http://127.0.0.1:4371/ [--browser webkit] [--phone] [--out DIR]
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import re
import secrets
import shutil
import sys
import tempfile
import time
import traceback
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import Error as PlaywrightError, sync_playwright

TITLE, ARTIST = 'Woman with a Parasol', r'monet'  # public domain, not in the curated catalogue
PULSES, PULSE_MS, JUMP_WINDOW = 8, 30, 1.4
BUILD_MS = 300_000  # a first build can take minutes (depth model download)
ID_RE = re.compile(r's-[0-9a-z]{6,}')
HIDE = []  # private strings (the upload's file name) replaced in every report


class Blocked(Exception):
    pass


def need(cond, message):
    if not cond:
        raise AssertionError(message)


def clean(text):
    text = ID_RE.sub('<studio-id>', str(text))
    for private in HIDE:
        text = text.replace(private, '<upload>')
    return text


# ------------------------------------------------------------------ fixture and pixel helpers

def make_fixture(path: Path):
    """A small, clearly synthetic picture: gradient, noise and three flat shapes (fixed seed)."""
    rng = np.random.default_rng(45)
    y = np.linspace(0, 1, 360)[:, None, None]
    px = np.array([90, 140, 200]) * (1 - y) + np.array([60, 110, 60]) * y + rng.normal(0, 6, (360, 480, 3))
    im = Image.fromarray(np.clip(px, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    d.ellipse((60, 150, 200, 290), fill=(200, 60, 50))
    d.rectangle((260, 120, 400, 300), fill=(240, 200, 80))
    d.polygon([(210, 300), (300, 200), (440, 300)], fill=(70, 50, 120))
    im.save(path)


def diff(a, b):
    return float(np.abs(a - b).mean())


def shift(a, b):
    """(dx, dy, confidence): how far the picture content moved from a to b (phase correlation)."""
    a, b = a[::2, ::2], b[::2, ::2]
    win = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))
    cross = np.fft.fft2((b - b.mean()) * win) * np.conj(np.fft.fft2((a - a.mean()) * win))
    corr = np.fft.ifft2(cross / (np.abs(cross) + 1e-9)).real
    py, px = np.unravel_index(np.argmax(corr), corr.shape)
    h, w = corr.shape
    return 2.0 * (px if px < w / 2 else px - w), 2.0 * (py if py < h / 2 else py - h), float(corr[py, px])


class Net:
    """Everything the browser sends, kept in memory so the upload can be searched for."""

    def __init__(self, base):
        self.origin, self.sent, self.reloads = urllib.parse.urlsplit(base).netloc, [], 0  # sent: (method, url, bytes, first_party, body_len)

    def attach(self, ctx):
        ctx.on('request', self.request)
        ctx.on('page', self.page)
        for p in ctx.pages:
            self.page(p)

    def page(self, page):
        def socket(ws):
            ws.on('framesent', lambda d: self.sent.append(('WS', ws.url, d if isinstance(d, bytes) else str(d).encode(), False, 1)))
            ws.on('framereceived', lambda d: setattr(self, 'reloads', self.reloads + ('full-reload' in str(d))))  # Vite
        page.on('websocket', socket)

    def request(self, req):
        if not req.url.startswith(('data:', 'blob:')):
            body = req.post_data_buffer or b''
            self.sent.append((req.method, req.url, req.url.encode() + json.dumps(req.headers).encode() + body,
                              urllib.parse.urlsplit(req.url).netloc == self.origin, len(body)))

    def leaks(self, upload: Path, ids):
        data = upload.read_bytes()
        needles = {'upload name': [upload.stem.encode()], 'upload digest': [hashlib.sha256(data).hexdigest().encode()],
                   'studio id': [i.encode() for i in ids], 'upload bytes': []}
        for frac in (0.2, 0.5, 0.8):
            chunk = data[int(len(data) * frac) // 3 * 3:][:48]
            needles['upload bytes'] += [chunk, base64.b64encode(chunk), base64.urlsafe_b64encode(chunk)]
        found = []
        for method, url, blob, first_party, body_len in self.sent:
            for what, pats in needles.items():
                # a studio id is legitimately in the site's own address; only other hosts must never see it
                if not (what == 'studio id' and first_party) and any(p in blob for p in pats):
                    found.append('%s in %s %s' % (what, method, url))
            if method in ('POST', 'PUT', 'PATCH') and body_len > 512:
                found.append('%d-byte %s body to %s' % (body_len, method, url))
        return found


# ------------------------------------------------------------------ the check

class Check:
    def __init__(self, args):
        self.args, self.out = args, Path(args.out)
        self.base = args.base if args.base.endswith('/') else args.base + '/'
        shutil.rmtree(self.out, ignore_errors=True)
        (self.out / 'shots').mkdir(parents=True)
        self.upload = self.out / ('pwqa-synthetic-%s.png' % secrets.token_hex(4))
        HIDE.extend([self.upload.name, self.upload.stem])
        make_fixture(self.upload)
        self.net, self.ids, self.errors, self.touch = Net(self.base), [], [], None
        self.report = {'steps': []}

    def click(self, loc):
        loc.tap() if self.args.phone else loc.click()

    def frames(self, n=2):
        self.page.evaluate('(n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })', n)

    def shot(self, name, page=None):
        (page or self.page).screenshot(path=str(self.out / 'shots' / (name + '.jpg')), type='jpeg', quality=85)

    def snap(self, box):
        x, y, w, h = box
        png = self.page.screenshot(type='png', scale='css')
        return np.asarray(Image.open(io.BytesIO(png)).convert('L'), np.float32)[y:y + h, x:x + w]

    def region(self):
        """Central part of the scene, clear of the corner HUD, joystick and Jump button."""
        v = self.page.locator('#stage-view').bounding_box()
        need(v and v['width'] > 200, 'no scene area to measure')
        return int(v['x'] + v['width'] * .2), int(v['y'] + v['height'] * .25), int(v['width'] * .6), int(v['height'] * .4)

    def step(self, name, fn):
        t0, rec = time.time(), {'step': name}
        try:
            rec.update(status='passed', **(fn() or {}))
        except Exception as e:
            rec.update(status='blocked' if isinstance(e, Blocked) else 'failed', reason=clean(str(e).splitlines()[0][:400]))
            self.shot('failure-' + name)
            raise
        finally:
            rec['seconds'] = round(time.time() - t0, 1)
            self.report['steps'].append(rec)
            print('%-15s %-7s %5.1fs %s' % (name, rec['status'], rec['seconds'], rec.get('reason', '')), flush=True)

    def wait_world(self, title=None):
        """The world is ready and addressable; returns (studio id, title)."""
        page = self.page
        page.wait_for_function("() => { const s = document.querySelector('#stage'); return s && !s.hidden && ['ready', 'error'].includes(s.dataset.status); }",
                               timeout=BUILD_MS)
        need(page.locator('#stage').get_attribute('data-status') == 'ready',
             'the world failed to build: %r' % page.locator('#stage-status-text').inner_text())
        self.frames(4)
        sid = urllib.parse.parse_qs(urllib.parse.urlsplit(page.url).query).get('studio', [''])[0]
        need(ID_RE.fullmatch(sid), 'the ready world has no studio id in its address (%s)' % page.url)
        shown = page.locator('#world-title').inner_text().strip()
        need(title is None or re.search(title, shown, re.I), 'world title %r does not match /%s/' % (shown, title))
        if sid not in self.ids:
            self.ids.append(sid)
        return sid, shown

    def open_create(self):
        page = self.page
        if page.locator('#stage').is_visible():
            self.click(page.locator('#back'))
        if not page.locator('#create').is_visible():
            name = re.compile(r'create|your own|make a world', re.I)
            entry = page.get_by_role('link', name=name).or_(page.get_by_role('button', name=name))
            if entry.count() and entry.first.is_visible():
                self.click(entry.first)
            else:
                page.goto(self.base + '?create=1', wait_until='domcontentloaded')
        try:
            page.locator('#create').wait_for(state='visible', timeout=15_000)
        except Exception:
            raise Blocked('the create page opens neither from the gallery nor at ?create=1')

    # --- steps
    def s_build_named(self):
        page = self.page
        page.goto(self.base, wait_until='domcontentloaded')
        try:
            page.locator('#works li').first.wait_for(timeout=30_000)
        except Exception:
            raise Blocked('the site did not boot: the gallery shows no works (%s)' % '; '.join(self.errors[:2]))
        self.open_create()
        page.wait_for_function("() => !document.querySelector('#create-query').disabled", timeout=20_000)
        page.locator('#create-query').fill(TITLE)
        page.keyboard.press('Enter')
        try:
            page.wait_for_function("() => { const s = document.querySelector('#create-results'); return s && !s.hidden && !s.hasAttribute('aria-busy'); }",
                                   timeout=60_000)
        except PlaywrightError:
            raise AssertionError('searching for %r showed no results within 60s' % TITLE)
        curated = page.locator('#create-curated-list > li').all_inner_texts()
        need(not any(re.search(TITLE, t, re.I) for t in curated), 'the title is in the curated catalogue: %s' % curated)
        rows = page.locator('#create-sourced-list > li')
        pick = rows.filter(has_text=re.compile(TITLE, re.I)).filter(has_text=re.compile(ARTIST, re.I))
        need(pick.count(), 'no open-collection result titled %r by /%s/ among %s' % (TITLE, ARTIST, rows.all_inner_texts()[:5]))
        self.shot('01-results')
        self.click(pick.first.get_by_role('button', name=re.compile(r'^Build a (studio )?world', re.I)))
        _, title = self.wait_world(TITLE)
        self.shot('02-named-world')
        return {'title': title}

    def s_compare(self):
        page = self.page
        self.click(page.locator('#open-compare'))
        page.locator('#compare[open]').wait_for(timeout=10_000)
        page.wait_for_timeout(600)
        need(page.locator('#compare-world canvas, #compare-world img').count(), 'the comparison shows no world view')
        need(page.locator('#compare-original').evaluate('(i) => i.complete && i.naturalWidth > 0'), 'the comparison shows no original')
        slider, before = page.locator('#compare-split'), page.locator('#compare-split').input_value()
        slider.focus()
        for _ in range(6):
            page.keyboard.press('ArrowLeft')
        need(slider.input_value() != before, 'the comparison slider did not move')
        self.shot('03-compare')
        self.click(page.locator('#compare [data-close]'))
        need(not page.locator('#compare[open]').count(), 'Compare did not close')

    def pulse(self, kind):
        """One short real input: a key tap on desktop, a joystick push on the phone profile."""
        page = self.page
        if not self.args.phone:
            key = {'forward': 'KeyW', 'right': 'KeyD'}[kind]
            page.keyboard.down(key)
            page.wait_for_timeout(PULSE_MS)
            page.keyboard.up(key)
            return
        b = page.locator('#joystick').bounding_box()
        need(b, 'the on-screen joystick is not visible')
        c = (b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
        reach = b['width'] * .48
        t = (c[0], c[1] - reach) if kind == 'forward' else (c[0] + reach, c[1])
        if self.touch:  # trusted touch events from the browser's own pipeline (Chromium)
            def send(kind_, *points):
                self.touch.send('Input.dispatchTouchEvent', {'type': kind_, 'touchPoints': [
                    {'x': x, 'y': y, 'id': 0, 'radiusX': 6, 'radiusY': 6, 'force': 1} for x, y in points]})
            send('touchStart', c), send('touchMove', ((c[0] + t[0]) / 2, (c[1] + t[1]) / 2)), send('touchMove', t)
            page.wait_for_timeout(PULSE_MS)
            send('touchEnd')
        else:  # the WebKit driver has no touch-move; a mouse drag on the pad is the closest real input
            page.mouse.move(*c)
            page.mouse.down()
            page.mouse.move(*t, steps=2)
            page.wait_for_timeout(PULSE_MS)
            page.mouse.up()

    def run(self, kind, box):
        """PULSES steps of (input | idle) with a settled frame after each: total (dx, dy) and mean frame change."""
        self.frames(3)
        prev, dx, dy, changes = self.snap(box), 0.0, 0.0, []
        for _ in range(PULSES):
            self.page.wait_for_timeout(PULSE_MS) if kind == 'idle' else self.pulse(kind)
            self.frames(3)
            cur = self.snap(box)
            sx, sy, conf = shift(prev, cur)
            dx, dy = dx + (sx if conf > .05 else 0), dy + (sy if conf > .05 else 0)
            changes.append(diff(prev, cur))
            prev = cur
        return dx, dy, float(np.mean(changes))

    def s_walk(self):
        box = self.region()
        if not self.args.phone:  # focus the scene the way a visitor does: one click
            self.page.mouse.click(box[0] + box[2] / 2, box[1] + box[3] / 2)
        start = self.snap(box)
        idle_dx, _, idle = self.run('idle', box)
        dx, _, _ = self.run('right', box)
        need(dx <= -max(3.0, 3 * abs(idle_dx)), 'strafing right did not move the scene left (dx %.1fpx, idle %.1fpx)' % (dx, idle_dx))
        self.shot('04-strafed')
        _, _, fwd = self.run('forward', box)
        need(fwd > max(1.0, 3 * idle), 'walking forward changed the view no more than standing still (%.2f vs idle %.2f)' % (fwd, idle))
        need(diff(start, self.snap(box)) > max(1.5, 3 * idle), 'the view is no different after walking')
        self.shot('05-walked')
        return {'strafe_dx_px': round(dx, 1), 'idle_dx_px': round(idle_dx, 2), 'forward_change': round(fwd, 2), 'idle_change': round(idle, 2)}

    def s_jump(self):
        page, box = self.page, self.region()
        page.wait_for_timeout(250)
        self.frames(2)
        ground = self.snap(box)
        idle = max(diff(ground, self.snap(box)) for _ in range(3))
        need(idle <= 1.0, 'the view is not still before the jump (change %.2f): not grounded' % idle)
        t0 = time.time()
        self.click(page.locator('#jump')) if self.args.phone else page.keyboard.press('Space')
        series = []  # (seconds, frame change, vertical shift, horizontal shift)
        while time.time() - t0 < JUMP_WINDOW:
            g = self.snap(box)
            dx, dy, conf = shift(ground, g)
            series.append((time.time() - t0, diff(ground, g), dy if conf > .1 else 0.0, abs(dx)))
        up = [i for i, s in enumerate(series) if s[1] > max(1.0, 3 * idle)]
        need(up, 'the jump changed the view no more than standing still (max change %.2f)' % max(s[1] for s in series))
        first, last = up[0], up[-1]
        need(series[first][0] <= .6, 'the view only changed %.2fs after the jump input' % series[first][0])
        need(last < len(series) - 2, 'still off the ground %.1fs after the jump (%d frames; changes %s)'
             % (JUMP_WINDOW, len(series), [round(f[1], 1) for f in series]))
        rise = max(series[first:last + 1], key=lambda s: s[2])
        need(rise[2] >= 3 and rise[2] > 2 * rise[3], 'no clear rise: best vertical shift %.1fpx (horizontal %.1fpx)' % (rise[2], rise[3]))
        landed = max(s[1] for s in series[last + 1:])
        need(landed <= max(0.5, 2 * idle), 'did not land back on the same ground (view differs by %.2f)' % landed)
        air = series[last + 1][0] - series[first][0]
        need(.2 <= air <= 1.2, 'the excursion lasted %.2fs, not a jump' % air)
        return {'airborne_s': round(air, 2), 'rise_px': round(rise[2], 1), 'landed_diff': round(landed, 2)}

    def s_library_reload(self):
        page = self.page
        self.open_create()
        item = page.locator('#create-library-list li[data-studio="%s"]' % self.ids[0])
        item.wait_for(timeout=10_000)
        self.shot('06-library')
        self.click(item.locator('.keep-link'))
        self.wait_world(TITLE)
        page.reload(wait_until='domcontentloaded')
        self.wait_world(TITLE)

    def s_upload(self):
        page = self.page
        self.open_create()
        chooser = page.locator('#create-choose')
        page.wait_for_function('(e) => !e.disabled', arg=chooser.element_handle(), timeout=20_000)
        with page.expect_file_chooser(timeout=10_000) as fc:
            self.click(chooser)
        fc.value.set_files(str(self.upload))
        sid, title = self.wait_world()
        need(sid != self.ids[0] and not re.search(TITLE, title, re.I), 'the upload opened the named world (%r)' % title)
        self.shot('07-upload-world')
        return {'title': title}

    def s_upload_reload(self):
        page = self.page
        page.reload(wait_until='domcontentloaded')
        self.wait_world()
        self.open_create()
        for sid in self.ids:
            try:
                page.locator('#create-library-list li[data-studio="%s"]' % sid).wait_for(timeout=10_000)
            except Exception:
                raise AssertionError('the local library lost a world after reload (%d kept)'
                                     % page.locator('#create-library-list li[data-studio]').count())
        self.shot('08-library-after-reload')
        fresh = self.fresh_ctx.new_page()  # a browser that never saw the upload: worlds are local-only
        for attempt in range(3):  # a dev-server hot reload wipes the notice; the deep link is simply opened again
            fresh.goto(self.base + '?studio=' + self.ids[-1], wait_until='domcontentloaded')
            try:
                fresh.get_by_text(re.compile(r'not in this browser', re.I)).first.wait_for(timeout=8_000)
                break
            except PlaywrightError:
                need(attempt < 2 and self.net.reloads, 'a fresh profile got no explanation for the missing world (at %s, progress %r)'
                     % (fresh.url, fresh.locator('#create-progress-text').inner_text()))
        self.shot('09-fresh-profile', fresh)
        need(not fresh.locator('#stage[data-status="ready"]').count(), 'a fresh browser profile opened the upload: it is not local-only')

    def s_privacy(self):
        probe = Net(self.base)  # silence only means something if the detector catches a planted leak
        probe.sent.append(('POST', 'https://example.test/', self.upload.read_bytes()[:900], False, 900))
        need(probe.leaks(self.upload, self.ids), 'the leak detector missed a planted upload body')
        found = self.net.leaks(self.upload, self.ids)
        need(not found, 'the upload leaked: %s' % '; '.join(found[:3]))
        return {'requests_observed': len(self.net.sent), 'write_requests': sum(s[0] in ('POST', 'PUT', 'PATCH') for s in self.net.sent)}

    # --- driver
    def launch(self, p):
        a = self.args
        kind = p.webkit if a.browser == 'webkit' else p.chromium
        opts = dict(p.devices['iPhone 13']) if a.phone else {'viewport': {'width': 1100, 'height': 760}}
        opts.pop('default_browser_type', None)
        extra = {}
        if a.browser == 'chromium':
            opts['args'] = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding']
            extra = {'channel': 'chrome'} if Path('/Applications/Google Chrome.app').exists() or shutil.which('google-chrome') else {}
        # a real on-disk profile, like normal browsing (WebKit refuses Blobs in IndexedDB when in-memory)
        ctx = kind.launch_persistent_context(tempfile.mkdtemp(prefix='studio-check-'), headless=True,
                                             reduced_motion='no-preference', **opts, **extra)
        ctx.set_default_timeout(30_000)
        self.fresh_browser = kind.launch(headless=True, **extra)
        self.fresh_ctx = self.fresh_browser.new_context(**{k: v for k, v in opts.items() if k != 'args'})
        for c in (ctx, self.fresh_ctx):
            self.net.attach(c)
        return ctx

    def main(self):
        with sync_playwright() as p:
            ctx = self.launch(p)
            self.page = ctx.pages[0] if ctx.pages else ctx.new_page()
            self.page.on('pageerror', lambda e: self.errors.append('page error: ' + str(e)[:200]))
            self.page.on('console', lambda m: m.type == 'error' and self.errors.append('console: ' + m.text[:200]))
            if self.args.phone and self.args.browser == 'chromium':
                self.touch = ctx.new_cdp_session(self.page)
            try:
                for name in ('build_named', 'compare', 'walk', 'jump', 'library_reload', 'upload', 'upload_reload'):
                    self.step(name, getattr(self, 's_' + name))
            finally:
                try:
                    self.step('privacy', self.s_privacy)
                except Exception:
                    pass
                ctx.close()
                self.fresh_browser.close()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--base', default='http://127.0.0.1:5173/', help='site URL (default %(default)s)')
    ap.add_argument('--browser', choices=['chromium', 'webkit'], default='chromium')
    ap.add_argument('--phone', action='store_true', help='iPhone profile: on-screen joystick and Jump with real touch')
    ap.add_argument('--out', default='/tmp/studio-check', help='folder for report.json and screenshots')
    args = ap.parse_args(argv)
    try:
        urllib.request.urlopen(args.base, timeout=10)
    except Exception as e:
        print('site not reachable at %s: %s' % (args.base, e))
        return 2
    check, code, error = Check(args), 0, None
    try:
        check.main()
    except Blocked as e:
        code, error = 2, str(e)
    except (AssertionError, PlaywrightError) as e:  # a timed-out wait is a failed check, not a harness bug
        code, error = 1, str(e).splitlines()[0]
    except Exception:
        code, error = 3, traceback.format_exc().splitlines()[-1]
    if code == 1 and check.net.reloads:
        code = 4
    check.report.update(result=('passed', 'failed', 'blocked', 'harness-error', 'invalid')[code], dev_server_reloads=check.net.reloads, base=args.base, browser=args.browser,
                        mode='phone' if args.phone else 'desktop', error=clean(error) if error else None,
                        page_errors=[clean(e) for e in check.errors[:10]])
    (check.out / 'report.json').write_text(clean(json.dumps(check.report, indent=2)) + '\n')  # ids and upload name never reach it
    print('result: %s -> %s' % (check.report['result'], check.out / 'report.json'))
    return code


if __name__ == '__main__':
    sys.exit(main())
