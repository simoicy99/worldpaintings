#!/usr/bin/env python3
"""Scout walkable camera angles for hard-to-see subjects, then walk them with public controls.

Usage (from repo root):
  python3 tools/capture/angle_scout.py BASE_URL OUTDIR ID... --plan-url URL [--targets PATH]
      [--study [--person N ...]] [--offsets '0,30,-30,53,-53,67,-67'] [--radii '1.65,2.45,3.2,1.15,4.5,7']
  python3 tools/capture/angle_scout.py BASE_URL OUTDIR ID... --replay PLAN_JSON

Search plans one route per offset on the canStand grid from the Vite planning page. A planning
call that a Vite refresh interrupts is retried once on a new page, and other errors still stop the run. Offsets are
degrees around the target, measured from the direction away from the opening start, so 0 is
directly beyond the target. Each offset makes one plan_route call over every radius at -10, -5,
0, 5 and 10 degrees around that offset. Each unique reachable route is walked with
character_rear.run_world at a reduced shot size, in its own folder. The plan grid reaches the
widest radius, so a 7 m radius is covered.

--study reads the person-* landmarks of each id from the planning world, in one world build
per id. Every person-* position is printed and recorded in metres. The first --person ordinal
(default 1) is the target when --targets has no entry for the id, and it takes precedence over
character_rear.TARGETS. Each requested ordinal must have a finite position or the id FAILS.

Replay walks the routes in a JSON file of id to route, with no planning, at the full
character_rear shot size. Each replayed route keeps the target it was planned with.

Every candidate is labelled UNREVIEWED, or FAIL when a movement check fails. An id with no
reachable route, a planning error or a missing person landmark is marked FAILED in the summary,
and the exit status is 1. The manual OBSTRUCTED notes in character_rear describe the historical
pose. They show on the sheet and never make a candidate BLOCKED. The movement checks are
character_rear's own and are not changed.
"""
import argparse
import json
import math
import sys
from collections import Counter
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright

import character_rear as cr

NAV_RACE = 'Execution context was destroyed'
SMALL_VIEWPORT = {'width': 540, 'height': 355}
FULL_VIEWPORT = dict(cr.VIEWPORT)
PLAN_PAD = 4.5
TOLERANCES = (0, -5, 5, -10, 10)
SHOTS = ('rear', 'air', 'quarter')
HISTORICAL = {wid: list(xyz) for wid, xyz in cr.TARGETS.items()}  # captured before any override
MARGIN = 8
LINE = 17
LABEL_LINES = 3
HEAD = 3 * LINE + 12


def fmt(value, places=1):
    return 'n/a' if value is None else f'{value:.{places}f}'


def floats(text):
    return [float(v) for v in text.split(',') if v.strip()]


def plan_pad(radii):
    """Grid margin around the start and target. It reaches the widest radius plus a snap margin."""
    return max(PLAN_PAD, cr.PAD, max(radii) + 0.5)


def load_targets(ids, path, study):
    table = {}
    if path:
        table = {wid: [float(v) for v in xyz] for wid, xyz in json.loads(Path(path).read_text()).items()}
    targets = {}
    for wid in ids:
        if wid in table:
            targets[wid] = table[wid]
        elif study:
            targets[wid] = None  # the person landmark sets the target, read from the planning world
        elif wid in cr.TARGETS:
            targets[wid] = list(cr.TARGETS[wid])
        else:
            raise SystemExit(f'no target for {wid}, add it to --targets or to character_rear.TARGETS')
    return targets


def historical_note(wid, target):
    """The manual note for the historical pose. It is shown only when the target matches that pose."""
    if HISTORICAL.get(wid) == list(target):
        return cr.OBSTRUCTED.get(wid)
    return None


def plan_call(browser, plan_url, args):
    """Run cr.PLAN on a fresh page and navigation. A Vite refresh can destroy the context during the call,
    so that one error is retried once. Any other error, or a second one, is raised.
    """
    for attempt in (1, 2):
        page = browser.new_page(viewport=cr.VIEWPORT)
        try:
            page.goto(plan_url + '/', wait_until='domcontentloaded')
            try:
                return page.evaluate(cr.PLAN, args)
            except PlaywrightError as exc:
                if attempt == 2 or NAV_RACE not in str(exc):
                    raise
                print('planning was interrupted by a page refresh, retrying once on a new page')
        finally:
            page.close()


def plan_grid(browser, plan_url, wid, target, path, pad, person):
    """Plan once per world on the Vite page, or reuse a saved grid with the same target, pad and cell.

    A None target comes from the person landmark, so that grid is always planned fresh.
    """
    if target is not None and path.exists():
        saved = json.loads(path.read_text())
        if saved.get('target') == target and saved.get('pad') == pad and saved.get('cell') == cr.CELL \
                and 'landmarks' in saved.get('data', {}):
            return saved['data']
    if not plan_url:
        raise RuntimeError('no saved grid, pass --plan-url to plan it')
    data = plan_call(browser, plan_url, [wid, target, pad, cr.CELL, person])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({'target': data['target'], 'pad': pad, 'cell': cr.CELL, 'data': data},
                               indent=1) + '\n')
    return data


def check_landmarks(entry, wid, landmarks, persons):
    """Print and record every person-* position in metres. A requested ordinal without one fails the id."""
    entry['landmarks'] = landmarks
    for name in sorted(landmarks):
        xyz = landmarks[name]
        if xyz is None:
            print(f'{wid} {name} has no finite position')
        else:
            print(f'{wid} {name} at x {xyz[0]:.3f} y {xyz[1]:.3f} z {xyz[2]:.3f} m')
    missing = [f'person-{n}' for n in persons if landmarks.get(f'person-{n}') is None]
    if missing:
        entry['failed'] = 'no finite position for ' + ', '.join(missing)


def arc_candidates(start, target, offset, radii):
    """Camera points at each radius and tolerance around offset, away from the opening start.

    The index of a point is tolerance index times len(radii) plus radius index.
    """
    tx, tz = target[0], target[2]
    dx, dz = tx - start[0], tz - start[2]
    n = math.hypot(dx, dz)
    ux, uz = (dx / n, dz / n) if n > 1e-6 else (0.0, -1.0)
    points = []
    for tol in TOLERANCES:
        a = math.radians(offset + tol)
        vx = ux * math.cos(a) - uz * math.sin(a)
        vz = ux * math.sin(a) + uz * math.cos(a)
        for r in radii:
            points.append((tx + r * vx, tz + r * vz))
    return points


def plan_offsets(data, target, offsets, radii):
    """One plan_route call per offset. Each attempt keeps a route, or the reason it has none."""
    attempts = []
    for off in offsets:
        cands = arc_candidates(data['start']['position'], target, off, radii)
        try:
            route = cr.plan_route(data, target, candidates=cands)
        except RuntimeError as exc:
            attempts.append({'offset': off, 'status': 'unreachable', 'reason': cr.clean(exc)})
            continue
        if route['rear_angle_deg'] < cr.REAR_MIN_DEG:
            reason = f"only a side view at {route['rear_angle_deg']} deg"
            attempts.append({'offset': off, 'status': 'skipped', 'reason': reason})
            continue
        end = route['waypoints'][-1]
        i = min(range(len(cands)), key=lambda k: math.dist(cands[k], end))
        attempts.append({'offset': off, 'status': 'route', 'route': route,
                         'tolerance': TOLERANCES[i // len(radii)], 'radius': radii[i % len(radii)]})
    return attempts


def unique_routes(attempts):
    """Mark a route as a duplicate when its rear point and quarter point match an earlier route."""
    seen = set()
    for a in attempts:
        if a['status'] != 'route':
            continue
        r = a['route']
        quarter = (r['quarter'] or {}).get('point', [])
        key = (tuple(round(v, 1) for v in r['waypoints'][-1]), tuple(round(v, 1) for v in quarter))
        if key in seen:
            a['status'] = 'duplicate'
        else:
            seen.add(key)
    return [a for a in attempts if a['status'] == 'route']


def walk(browser, base, folder, wid, route, meta):
    """Walk one route with character_rear, then relabel it as an unreviewed candidate."""
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'route.json').write_text(json.dumps({wid: route}, indent=1) + '\n')
    report = cr.run_world(browser, base, folder, wid, route)
    report['blocked'] = None
    report['classification'] = 'FAIL' if not report['ok'] else 'UNREVIEWED'
    report['candidate'] = meta
    (folder / f'{wid}.json').write_text(json.dumps(report, indent=1) + '\n')
    return report


def candidate_facts(report, wid, folder, meta):
    m = report.get('metrics') or {}
    actual = report.get('actual') or {}
    facts = {
        'folder': str(folder),
        'classification': report['classification'],
        'failures': report['failures'],
        'errors': report['errors'],
        'rear_angle_deg': m.get('rear_angle_deg'),
        'rear_distance_m': m.get('rear_distance_m'),
        'rear_position': (actual.get('rear') or {}).get('position'),
        'rear_endpoint_error_m': m.get('rear_endpoint_error_m'),
        'apex_rise_m': m.get('apex_rise_m'),
        'landed': (m.get('landing') or {}).get('landed'),
        'walked_m': m.get('walked_m'),
        'quarter_planned': report['planned'].get('quarter') is not None,
        'shots': [s for s in SHOTS if (folder / f'{wid}-{s}.jpg').exists()],
    }
    facts.update(meta)
    return facts


def row_lines(c):
    if c['offset'] is None:
        first = f"{c['name']}, replayed route, {c['classification']}"
    else:
        first = (f"{c['name']}, offset {c['offset']} deg, tolerance {c['tolerance']} deg, "
                 f"radius {c['radius']} m, {c['classification']}")
    pos = c['rear_position']
    xz = f'({pos[0]:.2f}, {pos[2]:.2f})' if pos else 'unknown'
    landing = 'n/a' if c['landed'] is None else ('ok' if c['landed'] else 'fail')
    second = (f"angle {fmt(c['rear_angle_deg'])} deg, distance {fmt(c['rear_distance_m'], 2)} m, "
              f"rear xz {xz}, apex {fmt(c['apex_rise_m'], 2)} m, landing {landing}")
    third = ' | '.join(c['failures']) if c['failures'] else 'movement ok'
    return [first, second, third[:160]]


def font():
    try:
        return ImageFont.load_default(size=14)
    except TypeError:
        return ImageFont.load_default()


def contact_sheet(rows, title, note, cell, path):
    """One row per walk, with rear, air and quarter shots side by side. Missing shots are marked."""
    cw, ch = cell
    fnt = font()
    width = MARGIN + 3 * (cw + MARGIN)
    height = HEAD + len(rows) * (LABEL_LINES * LINE + MARGIN + ch + MARGIN)
    sheet = Image.new('RGB', (width, height), 'white')
    draw = ImageDraw.Draw(sheet)
    draw.text((MARGIN, 4), title, fill='black', font=fnt)
    draw.text((MARGIN, 4 + LINE), note, fill='black', font=fnt)
    for col, shot in enumerate(SHOTS):
        draw.text((MARGIN + col * (cw + MARGIN), 4 + 2 * LINE), shot, fill='black', font=fnt)
    y = HEAD
    for row in rows:
        for k, line in enumerate(row['lines']):
            draw.text((MARGIN, y + k * LINE), line, fill='black', font=fnt)
        y += LABEL_LINES * LINE + MARGIN
        for col, shot in enumerate(SHOTS):
            x = MARGIN + col * (cw + MARGIN)
            shot_path = Path(row['folder']) / f"{row['wid']}-{shot}.jpg"
            if shot_path.exists():
                im = Image.open(shot_path).convert('RGB')
                im.thumbnail((cw, ch))
                sheet.paste(im, (x, y))
            else:
                draw.rectangle([x, y, x + cw - 1, y + ch - 1], outline='grey')
                draw.text((x + MARGIN, y + MARGIN), f'{shot} not captured', fill='grey', font=fnt)
        y += ch + MARGIN
    sheet.save(str(path))
    return str(path)


def write_survey(path, survey):
    path.write_text(json.dumps(survey, indent=1) + '\n')


def scout(browser, base, out, plan_url, ids, targets, offsets, radii, survey_path, study, persons):
    cr.VIEWPORT = dict(SMALL_VIEWPORT)
    pad = plan_pad(radii)
    survey = {}
    for wid in ids:
        entry = {'id': wid, 'mode': 'search', 'target': targets[wid], 'historical_note': None,
                 'landmarks': None, 'failed': None, 'attempts': [], 'candidates': [], 'sheet': None,
                 'error': None}
        survey[wid] = entry
        try:
            data = plan_grid(browser, plan_url, wid, targets[wid], out / 'grids' / f'{wid}.json', pad, persons[0])
            target = data['target']
            cr.TARGETS[wid] = target
            entry['target'] = target
            entry['historical_note'] = historical_note(wid, target)
            if study:
                check_landmarks(entry, wid, data['landmarks'], persons)
            attempts = plan_offsets(data, target, offsets, radii)
        except Exception as exc:
            entry['error'] = cr.clean(exc)
            print(f'{wid} not planned ({entry["error"]})')
            write_survey(survey_path, survey)
            continue
        routes = unique_routes(attempts)
        entry['attempts'] = [{k: v for k, v in a.items() if k != 'route'} for a in attempts]
        for a in entry['attempts']:
            print(f"{wid} offset {a['offset']} deg, {a['status']} {a.get('reason', '')}".rstrip())
        if not routes and not entry['failed']:
            entry['failed'] = 'no reachable route for any offset and radius'
        if entry['failed']:
            print(f"{wid} FAILED, {entry['failed']}")
        rows = []
        for k, a in enumerate(routes):
            name = f'{k:02d}'
            folder = out / wid / name
            meta = {'name': name, 'offset': a['offset'], 'tolerance': a['tolerance'],
                    'radius': a['radius'], 'historical_note': entry['historical_note']}
            facts = candidate_facts(walk(browser, base, folder, wid, a['route'], meta), wid, folder, meta)
            entry['candidates'].append(facts)
            rows.append({'wid': wid, 'folder': folder, 'lines': row_lines(facts)})
            print(f"{wid} {name} {facts['classification']}, offset {a['offset']} deg, "
                  f"angle {fmt(facts['rear_angle_deg'])} deg, distance {fmt(facts['rear_distance_m'], 2)} m")
        title = f'{wid} search, target {target}'
        failed = f"FAILED, {entry['failed']}, " if entry['failed'] else ''
        status = failed + 'all candidates UNREVIEWED, historical default pose note (not applied) ' \
            + (entry['historical_note'] or 'none')
        entry['sheet'] = contact_sheet(rows, title, status, (SMALL_VIEWPORT['width'], SMALL_VIEWPORT['height']),
                                       out / f'{wid}-sheet.png')
        print(f'{wid} sheet {entry["sheet"]}')
        write_survey(survey_path, survey)
    return survey


def replay(browser, base, out, ids, plans, survey_path):
    cr.VIEWPORT = dict(FULL_VIEWPORT)
    survey = {}
    for wid in ids:
        route = plans.get(wid)
        entry = {'id': wid, 'mode': 'replay', 'target': None, 'historical_note': None,
                 'candidates': [], 'sheet': None, 'error': None}
        survey[wid] = entry
        if not isinstance(route, dict) or 'waypoints' not in route or 'target' not in route:
            entry['error'] = 'no route for this id in the replay file'
            print(f'{wid} not replayed ({entry["error"]})')
            write_survey(survey_path, survey)
            continue
        target = route['target']
        cr.TARGETS[wid] = target
        note = historical_note(wid, target)
        entry['target'] = target
        entry['historical_note'] = note
        folder = out / 'replay' / wid
        meta = {'name': 'replay', 'offset': None, 'tolerance': None, 'radius': None, 'historical_note': note}
        facts = candidate_facts(walk(browser, base, folder, wid, route, meta), wid, folder, meta)
        entry['candidates'].append(facts)
        print(f"{wid} replay {facts['classification']}, angle {fmt(facts['rear_angle_deg'])} deg")
        title = f'{wid} replay, target {target}'
        status = 'UNREVIEWED, historical default pose note (not applied) ' + (note or 'none')
        entry['sheet'] = contact_sheet([{'wid': wid, 'folder': folder, 'lines': row_lines(facts)}], title, status,
                                       (FULL_VIEWPORT['width'], FULL_VIEWPORT['height']),
                                       out / 'replay' / f'{wid}-sheet.png')
        print(f'{wid} sheet {entry["sheet"]}')
        write_survey(survey_path, survey)
    return survey


def main():
    ap = argparse.ArgumentParser(description='Scout walkable camera angles, then walk them with public controls.')
    ap.add_argument('base', help='base URL of the site under test')
    ap.add_argument('out', help='output directory')
    ap.add_argument('ids', nargs='+', help='world ids')
    ap.add_argument('--plan-url', help='running Vite server for offline planning, e.g. http://localhost:4936/')
    ap.add_argument('--targets', help='JSON file of id to [x, y, z], default is character_rear.TARGETS')
    ap.add_argument('--study', action='store_true',
                    help='read the person-* landmarks from the planning world, needs --plan-url')
    ap.add_argument('--person', type=int, nargs='+', default=[1], metavar='N',
                    help='person ordinals, the first is the target for --study, default 1')
    ap.add_argument('--offsets', default='0,30,-30,53,-53,67,-67',
                    help='arc offsets in degrees from directly beyond the target')
    ap.add_argument('--radii', default='1.65,2.45,3.2,1.15,4.5,7', help='candidate radii in metres, up to 7')
    ap.add_argument('--replay', help='JSON file of id to route, walked at full size without planning')
    args = ap.parse_args()

    base = args.base.rstrip('/')
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    plan_url = args.plan_url.rstrip('/') if args.plan_url else None
    offsets, radii = floats(args.offsets), floats(args.radii)
    if not offsets or not radii:
        ap.error('--offsets and --radii each need at least one value')
    if args.study and (args.replay or not plan_url):
        ap.error('--study reads landmarks while searching, so pass --plan-url and not --replay')
    if any(n < 1 for n in args.person):
        ap.error('--person ordinals start at 1')

    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=cr.LAUNCH_ARGS)
        try:
            if args.replay:
                plans = json.loads(Path(args.replay).read_text())
                survey_path = out / 'replay-survey.json'
                survey = replay(browser, base, out, args.ids, plans, survey_path)
            else:
                targets = load_targets(args.ids, args.targets, args.study)
                survey_path = out / 'survey.json'
                survey = scout(browser, base, out, plan_url, args.ids, targets, offsets, radii, survey_path,
                               args.study, args.person)
        finally:
            browser.close()

    counts = Counter(c['classification'] for e in survey.values() for c in e['candidates'])
    print(f"{counts['UNREVIEWED']} UNREVIEWED, {counts['FAIL']} FAIL, survey in {survey_path}")
    failed = {wid: e.get('failed') or e.get('error') for wid, e in survey.items()
              if e.get('failed') or e.get('error')}
    for wid, why in failed.items():
        print(f'FAILED {wid}, {why}')
    if failed:
        print(f'{len(failed)} of {len(survey)} requested ids FAILED')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
