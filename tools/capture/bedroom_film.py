#!/usr/bin/env python3
"""QA film: keyboard-driven bedroom walks replayed to 25 fps MP4.

Usage (from repo root): python3 tools/capture/bedroom_film.py BASE_URL OUTPUT_DIR
Writes washstand.mp4 / bedside.mp4 / chair.mp4 plus compact per-video JSON. Movement is real
keyboard input; setLook only turns the camera in place. No overlays are drawn.
"""
import base64
import json
import math
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

FPS = 25
STEP_MS = 40
SIZE = (1080, 780)
CLOCK_START = datetime(2026, 12, 12, 11, tzinfo=timezone.utc)
CLOCK_PAUSE = datetime(2026, 12, 12, 11, 15, tzinfo=timezone.utc)
LAUNCH_ARGS = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding']
READ = '() => window.__paintingReview.read()'
SHOT = '''([yaw, pitch]) => {
  const api = window.__paintingReview;
  api.setLook(yaw, pitch);
  const url = document.querySelector('#stage-view canvas').toDataURL('image/jpeg', 0.956);
  return { url, reading: api.read() };
}'''
SHADER_WORDS = ('shader', 'glsl', 'webgl')
# (x, z) target and radius in metres for the walk's end pose.
TARGETS = {'washstand': (-1.4, -2.63, 0.36), 'bedside': (-0.3, -2.77, 0.38),
           'chair': (-0.3, -2.77, 0.38)}
MIN_JUMP = 0.56
# Filmed jumps per video: washstand has two stationary jumps; bedside has one walking jump, then three stationary;
# chair has two stationary jumps.
EXPECTED_JUMPS = {'washstand': 2, 'bedside': 4, 'chair': 2}
MOVING_JUMP_M = 0.7
FIELDS = ['x', 'y', 'z', 'yaw', 'pitch', 'jump', 'grounded']


def S(frames, keys='', look=None, space=False, mark=None):
    """One timeline step: frame count, held keys, eased look target, Space tap, end mark."""
    return {'frames': frames, 'keys': keys, 'look': look, 'space': space, 'mark': mark}


PATH1 = [
    S(17), S(4, 'a'), S(10, 'w'), S(22, look=(-56, -32)), S(6), S(23, space=True),
    S(20, look=(0, -17.38)), S(11, 'w'), S(14, 'a'), S(8, 'w', mark='washstand'),
    S(16, look=(-22, -39)), S(16), S(26, space=True), S(26, look=(-14, 7)), S(30),
]
PATH2 = [
    S(16), S(3, 'a'), S(5, 'w'), S(20, 'w', space=True, mark='bedside'), S(20, look=(-33, -26)), S(8),
    S(25, space=True), S(34, look=(-105, -43)), S(10), S(24, space=True), S(42, look=(-193, -16)), S(20),
    S(25, space=True, look=(-193, -24)), S(14),
]
PATH3 = [
    S(3, 'a'), S(25, 'w', mark='chair'), S(20, look=(22, -43)), S(8), S(25, space=True), S(24, look=(-7, -6)), S(10),
    S(25, space=True), S(30, look=(22, -42)), S(14), S(16),
]


def ease(t):
    return t * t * (3 - 2 * t)


def ffmpeg_cmd(exe, path):
    return [exe, '-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', str(FPS),
            '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'veryfast',
            '-movflags', '+faststart', str(path)]


def film(page, exe, out, name, steps):
    page.keyboard.press('r')
    page.clock.run_for(64)
    start = page.evaluate(READ)
    yaw, pitch = start['yaw'], start['pitch']
    held, rows, marks = set(), [], {}
    proc = subprocess.Popen(ffmpeg_cmd(exe, out / f'{name}.mp4'), stdin=subprocess.PIPE)
    try:
        for step in steps:
            want = set(step['keys'])
            for k in sorted(held - want):
                page.keyboard.up(k)
            for k in sorted(want - held):
                page.keyboard.down(k)
            held = want
            if step['space']:
                page.keyboard.press('Space')
            y0, p0 = yaw, pitch
            ty, tp = step['look'] if step['look'] else (y0, p0)
            for i in range(step['frames']):
                if step['look']:
                    e = ease((i + 1) / step['frames'])
                    yaw, pitch = y0 + (ty - y0) * e, p0 + (tp - p0) * e
                page.clock.run_for(STEP_MS)
                res = page.evaluate(SHOT, [yaw, pitch])
                proc.stdin.write(base64.b64decode(res['url'].split(',', 1)[1]))
                r = res['reading']
                rows.append([round(r['position'][0], 3), round(r['position'][1], 3), round(r['position'][2], 3),
                             round(r['yaw'], 2), round(r['pitch'], 2), round(r['jump']['offset'], 3),
                             int(bool(r['jump']['grounded']))])
            if step['mark']:
                marks[step['mark']] = [rows[-1][0], rows[-1][2]]
    finally:
        for k in held:
            page.keyboard.up(k)
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError(f'ffmpeg failed for {name}')
    return rows, marks


def jump_runs(rows):
    """Contiguous airborne spans as (first, last) row indices."""
    runs, start = [], None
    for i, row in enumerate(rows):
        if not row[6] and start is None:
            start = i
        elif row[6] and start is not None:
            runs.append((start, i - 1))
            start = None
    if start is not None:
        runs.append((start, len(rows) - 1))
    return runs


def check_video(name, rows, marks):
    max_jump = max(row[5] for row in rows)
    runs = jump_runs(rows)
    peaks = [max(rows[i][5] for i in range(a, b + 1)) for a, b in runs]
    landed = [b + 1 < len(rows) and bool(rows[b + 1][6]) for a, b in runs]
    checks = [
        {'name': f'{len(runs)} jumps, expected {EXPECTED_JUMPS[name]}', 'ok': len(runs) == EXPECTED_JUMPS[name],
         'detail': len(runs)},
        {'name': 'every jump >= 0.56 m', 'ok': bool(peaks) and all(p >= MIN_JUMP for p in peaks),
         'detail': [round(p, 3) for p in peaks]},
        {'name': 'every jump returns grounded', 'ok': bool(landed) and all(landed), 'detail': landed},
        {'name': 'last frame grounded', 'ok': bool(rows[-1][6]), 'detail': rows[-1][6]},
    ]
    if name == 'bedside':
        # Horizontal path length flown during each airborne span, with the landing required for the jump to count.
        travel = [sum(math.hypot(rows[i + 1][0] - rows[i][0], rows[i + 1][2] - rows[i][2]) for i in range(a, b))
                  for a, b in runs]
        moving = [k for k, t in enumerate(travel) if t > MOVING_JUMP_M and landed[k]]
        checks.append({'name': f'walking jump > {MOVING_JUMP_M} m airborne, lands grounded',
                       'ok': bool(moving), 'detail': [round(t, 3) for t in travel]})
    tx, tz, radius = TARGETS[name]
    if name in marks:
        d = math.hypot(marks[name][0] - tx, marks[name][1] - tz)
        checks.append({'name': f'{name} position within {radius} m', 'ok': d <= radius, 'detail': round(d, 3)})
    else:
        checks.append({'name': f'{name} position mark', 'ok': False, 'detail': 'missing'})
    return max_jump, checks


def main():
    if len(sys.argv) != 3:
        sys.exit('usage: python3 tools/capture/bedroom_film.py BASE_URL OUTPUT_DIR')
    base, out = sys.argv[1].rstrip('/'), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    exe = imageio_ffmpeg.get_ffmpeg_exe()
    errors, results = [], []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='chrome', headless=True, args=LAUNCH_ARGS)
            try:
                page = browser.new_page(viewport={'width': SIZE[0], 'height': SIZE[1]}, device_scale_factor=1)
                page.clock.install(time=CLOCK_START)
                page.on('console', lambda m: errors.append(f'console: {m.text}')
                        if m.type == 'error' and any(w in m.text.lower() for w in SHADER_WORDS) else None)
                page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
                page.goto(base + '/?world=bedroom&review=1', wait_until='networkidle')
                page.wait_for_selector('#stage[data-status=ready]', timeout=120000)
                page.focus('#stage-view')
                page.clock.pause_at(CLOCK_PAUSE)
                page.clock.run_for(64)
                for name, steps in (('washstand', PATH1), ('bedside', PATH2), ('chair', PATH3)):
                    rows, marks = film(page, exe, out, name, steps)
                    max_jump, checks = check_video(name, rows, marks)
                    ok = all(c['ok'] for c in checks)
                    video = {'video': f'{name}.mp4', 'fps': FPS, 'frames': len(rows), 'fields': FIELDS,
                             'max_jump': round(max_jump, 3), 'marks': marks, 'checks': checks,
                             'rows': rows}
                    (out / f'{name}.json').write_text(json.dumps(video, separators=(',', ':')))
                    results.append((name, ok, len(rows), max_jump, checks))
            finally:
                browser.close()
    except Exception as exc:  # report and still write the summary below
        errors.append(f'run: {exc}')
    ok = not errors and len(results) == 3 and all(r[1] for r in results)
    for name, good, n, mj, checks in results:
        print(f"{'PASS' if good else 'FAIL'}: {name}.mp4 {n} frames, max jump {mj:.3f} m -> {out / (name + '.mp4')}")
        for c in checks:
            if not c['ok']:
                print(f"  x {c['name']}: {c['detail']}")
    for e in errors[:5]:
        print(f'  ! {e[:200]}')
    if not results:
        print(f'FAIL: no films written -> {out}')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
