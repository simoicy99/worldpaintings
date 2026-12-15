#!/usr/bin/env python3
"""Camera-position QA: walk behind each subject with public controls and save matched views.

Usage (from repo root):
  python3 tools/capture/character_rear.py BASE_URL OUTDIR [WORLD ...] [--plan-url URL] [--routes PATH]

Routes are planned offline on a separate Vite page (--plan-url) from the scene's canStand grid
and saved to --routes (default OUTDIR/routes.json). Worlds already in that file are replayed
without Vite, so BASE_URL can be a built or production site. A cached route must have the same
target as TARGETS or the world fails. Movement is W, A, D and Space, aimed with setLook, on the
Playwright clock. A visible Vite error overlay fails the shot, so errors are never hidden.

This checks camera position only. It never checks whether the subject is visible. Each world
gets one classification, printed apart from the movement checks:
  FAIL       a movement check failed (rear endpoint, rear angle, airborne apex, landing, quarter
             endpoint), a browser error, a Vite error overlay, or a missing or stale route
  BLOCKED    movement passed, and the route is the historical OBSTRUCTED pair (target and endpoint
             within 0.1 m of evidence/character-backs/routes.json), so the subject is hidden
  POSE ONLY  movement passed and no finding is recorded, pending visual inspection
Exit status is 1 if any world is FAIL or BLOCKED, and 0 only when every world is POSE ONLY.
"""
import argparse
import base64
import heapq
import json
import math
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

# Edit a target here to override the landmark for one world.
TARGETS = {
    'socrates': [0.62, 1.25, -6.05],
    'paris': [0.57, 1.48, -2.8],
    'vermeer': [0, 1.23, -2.45],
    'childs-bath': [-0.06, 0.72, -2.64],
    'circus-sideshow': [6.31, 1.24, -4.86],
    'snap-the-whip': [-0.11, 1, -4.53],
    'horse-fair': [-0.24, 1.5, -9.88],
    'madame-x': [0.09, 1.34, -4.3],
    'dance-class': [1.45, 1.2, -3.92],
    'knitting': [-0.12, 1, -2.34],
    'card-players': [0.07, 1, -3.74],
    'grande-jatte': [1.33, 1.32, -3.19],
    'dutch-arbor': [-0.16, 1.26, -3.77],
    'prayer-mosque': [1.1, 1.24, -6.09],
    'harvesters': [0.8, -1.87, -7.25],
    'delaware-crossing': [-0.59, 1.65, -10.34],
    'moulin-rouge': [-0.11, 1, -1.86],
    'song-lark': [0.11, 1.2, -3.52],
    'moonwatchers': [-1.44, 2.1, -6.21],
    'gulf-stream': [0.99, 1.5, -8.08],
}
# Manual survey findings for the current targets. The camera reaches these views, but the subject
# is hidden, so each is BLOCKED and never POSE ONLY. socrates and vermeer only reach side views
# (a wall and an exclusion zone block the rear), so they FAIL the rear angle check and have no finding.
# Remove an entry when its target changes.
OBSTRUCTED = {
    'circus-sideshow': 'opaque wall hides the ticket seller',
    'dutch-arbor': 'view is of solid leaves',
    'horse-fair': 'blocked by other geometry',
    'harvesters': 'blocked by other geometry',
    'delaware-crossing': 'blocked by other geometry',
}
# The historical target and route endpoint (last waypoint, XZ) for each OBSTRUCTED id, copied from
# evidence/character-backs/routes.json. A finding applies only while the target and endpoint stay
# within OBSTRUCTED_TOL_M of these, so a repaired route to a different spot is not marked obstructed.
HISTORICAL_PAIRS = {
    'circus-sideshow': ([6.31, 1.24, -4.86], [7.8149999999999995, -6.614999999999999]),
    'dutch-arbor': ([-0.16, 1.26, -3.77], [1.6049999999999995, -5.414999999999999]),
    'horse-fair': ([-0.24, 1.5, -9.88], [-0.23500000000000032, -11.635000000000002]),
    'harvesters': ([0.8, -1.87, -7.25], [0.665, -9.004999999999999]),
    'delaware-crossing': ([-0.59, 1.65, -10.34], [-2.0149999999999997, -11.325]),
}
OBSTRUCTED_TOL_M = 0.1
CLOCK_START = datetime(2026, 12, 12, 11, tzinfo=timezone.utc)
VIEWPORT = {'width': 820, 'height': 540}
LAUNCH_ARGS = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding']
CELL = 0.11  # planning grid, metres
PAD = 5.0  # grid margin around start and target, metres
RADIUS = 1.65  # camera distance behind the target, metres
STEP = 2.7 * 0.016  # metres walked per 16 ms tick at 2.7 m/s
RISE_TICKS = 16  # 256 ms from Space to the air frame
MAX_JUMP_TICKS = 150
APEX_MIN_M = 0.15  # the jump must leave the floor by more than this
STRAFE = 0.55  # sideways move for the quarter view, metres
QUARTER_FIX_M = 0.05  # walk the last bit to the planned quarter point beyond this error
TOL = 0.04  # a walk leg stops correcting inside this distance
MAX_LEGS = 4
ENDPOINT_TOL = 0.22
REAR_MIN_DEG = 110.0
LANDING_DRIFT = 0.05
SQRT2 = math.sqrt(2)

READ = '() => window.__paintingReview.read()'
LOADED = '() => !!(window.__paintingReview && window.__paintingReview.loaded)'
LOOK = '([yaw, pitch]) => window.__paintingReview.setLook(yaw, pitch)'
SHOT = '''([yaw, pitch]) => {
  if (document.querySelector('vite-error-overlay')) throw new Error('vite error overlay is visible');
  const api = window.__paintingReview;
  api.setLook(yaw, pitch);
  const canvas = document.querySelector('#stage-view canvas');
  return { url: canvas.toDataURL('image/jpeg', 0.92), w: canvas.width, h: canvas.height, reading: api.read() };
}'''
# Runs in the planning page only. Builds the world for canStand, then disposes it.
PLAN = '''async ([wid, target, pad, cell, ordinal]) => {
  const THREE = await import('/node_modules/.vite/deps/three.js');
  const { loadWorldFactory } = await import('/src/world.ts');
  const scene = new THREE.Scene();
  const world = await (await loadWorldFactory(wid))(scene);
  try {
    const landmarks = {};
    for (const [name, o] of Object.entries(world.landmarks ?? {})) {
      if (!name.startsWith('person-')) continue;
      const p = o.getWorldPosition(new THREE.Vector3());
      const xyz = [p.x, p.y, p.z];
      landmarks[name] = xyz.every(Number.isFinite) ? xyz : null;
    }
    const tgt = target ?? landmarks[`person-${ordinal ?? 1}`];
    if (!tgt || !tgt.every(Number.isFinite)) throw new Error(`no finite person-${ordinal ?? 1} landmark`);
    const s = world.start;
    const x0 = Math.min(s.position[0], tgt[0]) - pad;
    const x1 = Math.max(s.position[0], tgt[0]) + pad;
    const z0 = Math.min(s.position[2], tgt[2]) - pad;
    const z1 = Math.max(s.position[2], tgt[2]) + pad;
    const nx = Math.ceil((x1 - x0) / cell);
    const nz = Math.ceil((z1 - z0) / cell);
    const rows = [];
    for (let j = 0; j < nz; j++) {
      const z = z0 + (j + 0.5) * cell;
      let row = '';
      for (let i = 0; i < nx; i++) row += world.canStand(x0 + (i + 0.5) * cell, z) ? '1' : '0';
      rows.push(row);
    }
    return { start: { position: s.position, yaw: s.yaw, pitch: s.pitch }, origin: [x0, z0], cell, rows, target: tgt, landmarks };
  } finally {
    world.dispose?.();
    scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material ?? [])) {
        for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
        m.dispose();
      }
    });
  }
}'''


def clean(value):
    """First line only, trimmed, so reports stay short."""
    lines = str(value).strip().splitlines()
    return (lines[0] if lines else '')[:200]


def angle_deg(a, b):
    """Angle in degrees between two XZ vectors."""
    la, lb = math.hypot(*a), math.hypot(*b)
    if la == 0 or lb == 0:
        return 0.0
    c = (a[0] * b[0] + a[1] * b[1]) / (la * lb)
    return math.degrees(math.acos(max(-1.0, min(1.0, c))))


def aim(pos, target):
    """Yaw and pitch in degrees that look from pos at target (yaw 0 is -Z, positive turns left)."""
    dx, dy, dz = target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]
    return math.degrees(math.atan2(-dx, -dz)), math.degrees(math.atan2(dy, math.hypot(dx, dz)))


def pose(r):
    return {'position': [round(v, 4) for v in r['position']], 'yaw': round(r['yaw'], 3),
            'pitch': round(r['pitch'], 3), 'jumpOffset': round(r['jump']['offset'], 4),
            'grounded': r['jump']['grounded'], 'canStand': r['ground']['canStand']}


def plan_route(data, target, candidates=None):
    """Waypoints from the canStand grid, preferring a camera directly behind the target (decreasing Z).

    candidates, when given, replaces the default fan of camera points with (x, z) pairs tried in order.
    """
    cell, (ox, oz), rows = data['cell'], data['origin'], data['rows']
    height, width = len(rows), len(rows[0])
    base = [[ch == '1' for ch in row] for row in rows]

    def at(mask, i, j):
        return 0 <= i < width and 0 <= j < height and mask[j][i]

    # Clearance mask: a cell and all eight neighbours are standable, about 0.1 m of room.
    strict = [[base[j][i] and all(at(base, i + a, j + b) for a in (-1, 0, 1) for b in (-1, 0, 1))
               for i in range(width)] for j in range(height)]

    def cell_of(x, z):
        return math.floor((x - ox) / cell), math.floor((z - oz) / cell)

    def centre(c):
        return ox + (c[0] + 0.5) * cell, oz + (c[1] + 0.5) * cell

    def snap(mask, x, z, reach=0.5):
        ci, cj = cell_of(x, z)
        for d in range(int(reach / cell) + 2):
            for a in range(-d, d + 1):
                for b in range(-d, d + 1):
                    if max(abs(a), abs(b)) == d and at(mask, ci + a, cj + b):
                        return ci + a, cj + b
        return None

    def astar(mask, start, goal):
        def h(p):
            dx, dz = abs(p[0] - goal[0]), abs(p[1] - goal[1])
            return max(dx, dz) + (SQRT2 - 1) * min(dx, dz)

        queue, came, cost = [(h(start), 0.0, start)], {start: None}, {start: 0.0}
        while queue:
            _, g, cur = heapq.heappop(queue)
            if cur == goal:
                path = []
                while cur is not None:
                    path.append(cur)
                    cur = came[cur]
                return path[::-1]
            if g > cost[cur]:
                continue
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    if di == 0 and dj == 0:
                        continue
                    nxt = (cur[0] + di, cur[1] + dj)
                    if not at(mask, *nxt):
                        continue
                    # No corner cutting: a diagonal step needs both orthogonal cells standable.
                    if di and dj and not (at(mask, cur[0] + di, cur[1]) and at(mask, cur[0], cur[1] + dj)):
                        continue
                    ng = g + (SQRT2 if di and dj else 1.0)
                    if ng < cost.get(nxt, math.inf):
                        cost[nxt], came[nxt] = ng, cur
                        heapq.heappush(queue, (ng + h(nxt), ng, nxt))
        return None

    def clear(mask, a, b):
        n = 2 * max(abs(b[0] - a[0]), abs(b[1] - a[1]))
        for k in range(n + 1):
            t = k / n if n else 0.0
            if not at(mask, round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t)):
                return False
        return True

    def simplify(mask, path):
        out, i = [path[0]], 0
        while i < len(path) - 1:
            j = len(path) - 1
            while j > i + 1 and not clear(mask, path[i], path[j]):
                j -= 1
            out.append(path[j])
            i = j
        return out

    s = data['start']['position']
    tx, tz = target[0], target[2]

    def rear_angle(p):
        return angle_deg((s[0] - tx, s[2] - tz), (p[0] - tx, p[1] - tz))

    def finish(path, mask, name, need):
        cells = simplify(mask, path)
        pts = [(s[0], s[2])] + [centre(c) for c in cells[1:]]
        length = sum(math.dist(pts[k], pts[k + 1]) for k in range(len(pts) - 1))
        rx, rz = pts[-1]
        n = math.hypot(tx - rx, tz - rz) or 1.0
        fx, fz = (tx - rx) / n, (tz - rz) / n
        quarter = None
        # Right is (-fz, fx) and left is (fz, -fx) for a forward vector (fx, fz) in XZ.
        for key, (ux, uz) in (('d', (-fz, fx)), ('a', (fz, -fx))):
            g = snap(mask, rx + STRAFE * ux, rz + STRAFE * uz, reach=0.2)
            if g and clear(mask, cell_of(rx, rz), g):
                quarter = {'key': key, 'point': list(centre(g))}
                break
        return {'start': data['start'], 'target': target, 'waypoints': [list(p) for p in pts],
                'quarter': quarter, 'distance_m': round(length, 3), 'clearance': name,
                'limited': not need, 'rear_angle_deg': round(rear_angle(pts[-1]), 1)}

    # Camera candidates at RADIUS from the target, fanning out from directly behind (0 degrees).
    cands = []
    if candidates is None:
        for deg in range(0, 91, 10):
            for sign in ((1, -1) if deg else (1,)):
                a = math.radians(deg * sign)
                cands.append((tx + RADIUS * math.sin(a), tz - RADIUS * math.cos(a)))
    else:
        cands = [(float(x), float(z)) for x, z in candidates]

    # First pass wants a rear angle of at least REAR_MIN_DEG. The second accepts a side view.
    for need in (True, False):
        for name, mask in (('clearance', strict), ('base', base)):
            start = snap(mask, s[0], s[2])
            if start is None:
                continue
            for p in cands:
                if need and rear_angle(p) < REAR_MIN_DEG:
                    continue
                goal = snap(mask, p[0], p[1])
                path = astar(mask, start, goal) if goal else None
                if path:
                    return finish(path, mask, name, need)
    raise RuntimeError('no reachable rear position')


def obstructed_note(wid, target, route):
    """The manual finding, only when the target and endpoint are the historical pair within OBSTRUCTED_TOL_M."""
    note, pair = OBSTRUCTED.get(wid), HISTORICAL_PAIRS.get(wid)
    if not note or not pair or not route or not route.get('waypoints'):
        return None
    old_target, old_end = pair
    end = route['waypoints'][-1]
    same_target = math.dist(target, old_target) <= OBSTRUCTED_TOL_M
    same_end = math.dist(end, old_end) <= OBSTRUCTED_TOL_M
    return note if same_target and same_end else None


def attach(page, errors):
    def on_console(msg):
        if msg.type == 'error' and 'Failed to load resource' not in msg.text:
            errors.append('console error (' + clean(msg.text) + ')')

    def on_request_failed(req):
        if 'ERR_ABORTED' not in (req.failure or '') and 'favicon' not in req.url:
            errors.append('request failed (' + clean(req.url) + ')')

    page.on('console', on_console)
    page.on('pageerror', lambda exc: errors.append('page error (' + clean(exc) + ')'))
    page.on('requestfailed', on_request_failed)


class Walker:
    """Public controls only: setLook to aim, W/A/D to move, Space to jump, on the page clock."""

    def __init__(self, page, out, wid, target):
        self.page, self.out, self.wid, self.target = page, out, wid, target
        self.legs = []

    def read(self):
        return self.page.evaluate(READ)

    def turn(self, yaw, pitch):
        self.page.evaluate(LOOK, [yaw, pitch])

    def hold(self, key, ticks):
        self.page.keyboard.down(key)
        self.page.clock.run_for(16 * ticks)
        self.page.keyboard.up(key)
        self.page.clock.run_for(16)

    def shoot(self, tag, yaw, pitch):
        res = self.page.evaluate(SHOT, [yaw, pitch])
        (self.out / f'{self.wid}-{tag}.jpg').write_bytes(base64.b64decode(res['url'].split(',', 1)[1]))
        return res

    def walk_to(self, wx, wz, label):
        p0 = self.read()['position']
        planned, walked, segments = math.hypot(wx - p0[0], wz - p0[2]), 0.0, 0
        for _ in range(MAX_LEGS):
            r = self.read()
            x, z = r['position'][0], r['position'][2]
            err = math.hypot(wx - x, wz - z)
            if err <= TOL:
                break
            self.turn(math.degrees(math.atan2(-(wx - x), -(wz - z))), r['pitch'])
            self.hold('w', max(1, round(err / STEP)))
            after = self.read()['position']
            walked += math.hypot(after[0] - x, after[2] - z)
            segments += 1
        self.legs.append({'label': label, 'planned_m': round(planned, 3), 'walked_m': round(walked, 3),
                          'segments': segments})

    def jump(self):
        pre = self.read()
        self.page.keyboard.press('Space')
        apex, ticks, air, r = 0.0, 0, None, pre
        while ticks < MAX_JUMP_TICKS:
            self.page.clock.run_for(16)
            ticks += 1
            r = self.read()
            apex = max(apex, r['jump']['offset'])
            if ticks == RISE_TICKS:
                air = self.shoot('air', *aim(r['position'], self.target))
            if ticks >= RISE_TICKS and r['jump']['grounded']:
                break
        drift = math.hypot(r['position'][0] - pre['position'][0], r['position'][2] - pre['position'][2])
        grounded, standable = r['jump']['grounded'], r['ground']['canStand']
        return {'air': air, 'airborne': not air['reading']['jump']['grounded'], 'apex_m': round(apex, 4),
                'grounded': grounded, 'canStand': standable, 'drift_m': round(drift, 4),
                'landed': grounded and standable and drift <= LANDING_DRIFT}

    def strafe(self, key):
        self.turn(*aim(self.read()['position'], self.target))
        self.hold(key, max(1, round(STRAFE / STEP)))
        return self.read()


def drive(page, route, target, wid, out, report):
    failures = report['failures']
    walk = Walker(page, out, wid, target)
    start = walk.read()
    s = route['start']['position']
    moved = math.hypot(start['position'][0] - s[0], start['position'][2] - s[2])
    if moved > 0.05:
        failures.append(f'start moved {moved:.2f} m since the route was planned, delete the routes file to re-plan')
    front = walk.shoot('front', start['yaw'], start['pitch'])
    for k, (x, z) in enumerate(route['waypoints'][1:], 1):
        walk.walk_to(x, z, f'leg {k}')
    rx, rz = route['waypoints'][-1]
    rear = walk.read()
    p = rear['position']
    rear_err = math.hypot(rx - p[0], rz - p[2])
    rear_shot = walk.shoot('rear', *aim(p, target))
    jump = walk.jump()
    q_err = q_gap = q_shot = None
    quarter = route.get('quarter')
    if quarter:
        qx, qz = quarter['point']
        q_pos = walk.strafe(quarter['key'])['position']
        q_gap = math.hypot(qx - q_pos[0], qz - q_pos[2])
        if q_gap > QUARTER_FIX_M:
            # The strafe is a fixed distance, so walk the rest of the way to the planned point.
            walk.walk_to(qx, qz, 'quarter fix')
            q_pos = walk.read()['position']
        q_err = math.hypot(qx - q_pos[0], qz - q_pos[2])
        q_shot = walk.shoot('quarter', *aim(q_pos, target))
    angle = angle_deg((start['position'][0] - target[0], start['position'][2] - target[2]),
                      (p[0] - target[0], p[2] - target[2]))

    if rear_err > ENDPOINT_TOL:
        failures.append(f'rear endpoint {rear_err:.2f} m from plan, limit {ENDPOINT_TOL}')
    if angle < REAR_MIN_DEG:
        failures.append(f'rear angle {angle:.0f} deg from the original view, minimum {REAR_MIN_DEG:.0f}')
    if not jump['airborne'] or jump['apex_m'] <= APEX_MIN_M:
        failures.append(f"no airborne apex (apex {jump['apex_m']} m, need over {APEX_MIN_M} m, "
                        f"air frame grounded {not jump['airborne']})")
    if not jump['landed']:
        failures.append(f"landing failed (grounded {jump['grounded']}, standable {jump['canStand']}, "
                        f"drift {jump['drift_m']} m)")
    if q_err is not None and q_err > ENDPOINT_TOL:
        failures.append(f'quarter endpoint {q_err:.2f} m from plan, limit {ENDPOINT_TOL}')

    report['actual'] = {'front': pose(front['reading']), 'rear': pose(rear_shot['reading']),
                        'air': pose(jump['air']['reading'])}
    if q_shot:
        report['actual']['quarter'] = pose(q_shot['reading'])
    report['metrics'] = {
        'rear_angle_deg': round(angle, 1),
        'rear_distance_m': round(math.hypot(p[0] - target[0], p[2] - target[2]), 3),
        'rear_endpoint_error_m': round(rear_err, 3),
        'quarter_strafe_error_m': None if q_gap is None else round(q_gap, 3),
        'quarter_endpoint_error_m': None if q_err is None else round(q_err, 3),
        'apex_rise_m': jump['apex_m'],
        'airborne': jump['airborne'],
        'landing': {'landed': jump['landed'], 'grounded': jump['grounded'], 'canStand': jump['canStand'],
                    'drift_m': jump['drift_m']},
        'walked_m': round(sum(leg['walked_m'] for leg in walk.legs), 3),
        'legs': walk.legs,
        'canvas': [front['w'], front['h']],
    }


def open_world(page, base, wid):
    page.goto(f'{base}/?world={wid}&review=1', wait_until='domcontentloaded')
    page.wait_for_selector('#stage[data-status=ready], #stage[data-status=error]', timeout=120000)
    if page.get_attribute('#stage', 'data-status') != 'ready':
        raise RuntimeError('stage did not reach ready')
    page.wait_for_function(LOADED, timeout=60000)
    page.focus('#stage-view')
    # Pause a minute ahead of the current fake time so the clock is deterministic from here on.
    now_ms = page.evaluate('() => Date.now()')
    page.clock.pause_at(datetime.fromtimestamp(now_ms / 1000 + 60, tz=timezone.utc))
    page.clock.run_for(64)


def run_world(browser, base, out, wid, route):
    report = {'id': wid, 'ok': False, 'failures': [], 'errors': [], 'target': TARGETS[wid],
              'planned': route, 'actual': {}, 'metrics': {}, 'blocked': None}
    if not route or 'waypoints' not in route:
        reason = (route or {}).get('error', 'not in the routes file, pass --plan-url to plan it')
        report['failures'].append(f'no route ({reason})')
    elif route.get('target') != TARGETS[wid]:
        report['failures'].append(f"cached route target {route.get('target')} differs from {TARGETS[wid]}, "
                                  'delete the route to re-plan')
    else:
        report['blocked'] = obstructed_note(wid, TARGETS[wid], route)
        page = browser.new_page(viewport=VIEWPORT, device_scale_factor=1)
        page.clock.install(time=CLOCK_START)
        attach(page, report['errors'])
        try:
            open_world(page, base, wid)
            drive(page, route, TARGETS[wid], wid, out, report)
        except Exception as exc:
            report['failures'].append(f'run ({clean(exc)})')
        finally:
            page.close()
    if report['errors']:
        report['failures'].append(f"{len(report['errors'])} browser errors")
    report['ok'] = not report['failures']
    report['classification'] = 'FAIL' if not report['ok'] else 'BLOCKED' if report['blocked'] else 'POSE ONLY'
    (out / f'{wid}.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


def plan_all(browser, plan_url, ids, routes, path):
    """Plan each world on the Vite page. Errors are recorded per world and the file is rewritten each time."""
    def open_plan_page():
        page = browser.new_page(viewport=VIEWPORT)
        page.goto(plan_url + '/', wait_until='domcontentloaded')
        return page

    page = open_plan_page()
    try:
        for wid in ids:
            args = [wid, TARGETS[wid], PAD, CELL]
            try:
                try:
                    data = page.evaluate(PLAN, args)
                except Exception as exc:
                    if 'context was destroyed' not in str(exc):
                        raise
                    # A dev HMR reload destroyed the context. Retry this planning step on a fresh page.
                    page.close()
                    page = open_plan_page()
                    data = page.evaluate(PLAN, args)
                routes[wid] = plan_route(data, TARGETS[wid])
                print(f"planned {wid} ({routes[wid]['distance_m']} m, {len(routes[wid]['waypoints'])} waypoints)")
            except Exception as exc:
                routes[wid] = {'error': clean(exc)}
                print(f"plan failed for {wid} ({routes[wid]['error']})")
            path.write_text(json.dumps(routes, indent=1) + '\n')
    finally:
        page.close()


def describe(r):
    """One compact line of movement facts, then failure reasons and any manual obstruction finding."""
    m = r['metrics']
    facts = ['movement ok' if r['ok'] else 'movement failed']
    if m:
        facts += [f"angle {m['rear_angle_deg']} deg", f"apex {m['apex_rise_m']} m",
                  f"landing {'ok' if m['landing']['landed'] else 'fail'}"]
    notes = list(r['failures'])
    if r['blocked']:
        notes.append(f"obstructed ({r['blocked']})")
    return ' | '.join(facts + notes)


def main():
    ap = argparse.ArgumentParser(description='Camera-position QA over the public viewer.')
    ap.add_argument('base', help='base URL of the site under test')
    ap.add_argument('out', help='output directory')
    ap.add_argument('worlds', nargs='*', help='world ids (default: all targets)')
    ap.add_argument('--plan-url', help='running Vite server for offline planning, e.g. http://localhost:4936/')
    ap.add_argument('--routes', help='routes JSON to reuse or write (default OUT/routes.json)')
    args = ap.parse_args()

    worlds = args.worlds or list(TARGETS)
    unknown = [w for w in worlds if w not in TARGETS]
    if unknown:
        ap.error('no target set for ' + ', '.join(unknown))
    base = args.base.rstrip('/')
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    routes_path = Path(args.routes) if args.routes else out / 'routes.json'
    routes_path.parent.mkdir(parents=True, exist_ok=True)
    routes = json.loads(routes_path.read_text()) if routes_path.exists() else {}
    missing = [w for w in worlds if 'waypoints' not in routes.get(w, {})]

    reports = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=LAUNCH_ARGS)
        try:
            if missing and args.plan_url:
                plan_all(browser, args.plan_url.rstrip('/'), missing, routes, routes_path)
            for wid in worlds:
                reports.append(run_world(browser, base, out, wid, routes.get(wid)))
        finally:
            browser.close()

    (out / 'summary.json').write_text(json.dumps(
        [{'id': r['id'], 'classification': r['classification'], 'failures': r['failures'],
          'blocked': r['blocked']} for r in reports], indent=1) + '\n')
    for r in reports:
        print(f"{r['classification']:<10} {r['id']:<18} {describe(r)}")
        for e in r['errors'][:3]:
            print(f'  error {e[:160]}')
    counts = Counter(r['classification'] for r in reports)
    print(f"{counts['POSE ONLY']} POSE ONLY (camera reached, not visually checked), "
          f"{counts['BLOCKED']} BLOCKED, {counts['FAIL']} FAIL, output in {out}")
    sys.exit(1 if any(r['classification'] != 'POSE ONLY' for r in reports) else 0)


if __name__ == '__main__':
    main()
