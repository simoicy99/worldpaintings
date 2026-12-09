"""Check per-world evidence completeness, not visual fidelity.

python3 validate-world-evidence.py manifest.json [--require-passed]
Only Python's standard library is required. No browser actions are performed.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct

VIEWS = ('front', 'left', 'right', 'back', 'up')
CHECKS = ('composition', 'sky', 'surroundings', 'hero_detail', 'runtime', 'mobile')


def image_size(data):
    if data.startswith(b'\x89PNG\r\n\x1a\n') and len(data) >= 24:
        return struct.unpack('>II', data[16:24])
    if data.startswith(b'\xff\xd8'):
        i = 2
        while i + 4 <= len(data):
            if data[i] != 255:
                i += 1
                continue
            tag = data[i+1]
            if tag in (0xd8, 0xd9):
                i += 2
                continue
            n = int.from_bytes(data[i+2:i+4], 'big')
            if n < 2:
                break
            if tag in (0xc0, 0xc1, 0xc2) and i + 9 <= len(data):
                return (int.from_bytes(data[i+7:i+9], 'big'),
                        int.from_bytes(data[i+5:i+7], 'big'))
            i += n + 2
    raise ValueError('not a readable PNG/JPEG screenshot')


def vector(value, n=3):
    return (isinstance(value, list) and len(value) == n
            and all(isinstance(v, (int, float)) and not isinstance(v, bool)
                    and math.isfinite(v) for v in value))


def text(value):
    return isinstance(value, str) and len(value.strip()) >= 6 and value.strip() != '...'


def validate(data, base, require_passed=False):
    errors, summaries, ids, hashes = [], [], set(), {}
    worlds = data.get('worlds') if isinstance(data, dict) else None
    if not isinstance(worlds, list) or not worlds:
        return ['worlds must be a nonempty array'], []

    def screenshot(item, label):
        name = item.get('file')
        if not isinstance(name, str) or not name:
            errors.append(label + ': missing screenshot file')
            return
        path = (base / name).resolve()
        try:
            raw = path.read_bytes()
            width, height = image_size(raw)
            if min(width, height) < 64:
                raise ValueError('screenshot too small to inspect')
        except (OSError, ValueError) as exc:
            errors.append(label + ': ' + str(exc))
            return
        digest = hashlib.sha256(raw).hexdigest()
        if digest in hashes:
            errors.append(label + ': screenshot reused from ' + hashes[digest])
        else:
            hashes[digest] = label
        if 'viewport' in item:
            vp = item['viewport']
            if not vector(vp, 2) or min(vp) <= 0:
                errors.append(label + ': invalid viewport')
            elif abs(width / height - vp[0] / vp[1]) > .03:
                errors.append(label + ': image/viewport aspect differs')

    for index, w in enumerate(worlds):
        if not isinstance(w, dict):
            errors.append('world %s is not an object' % index)
            continue
        wid = w.get('id')
        label = str(wid or 'world[%s]' % index)
        start_errors = len(errors)
        if not isinstance(wid, str) or not wid or wid in ids:
            errors.append(label + ': missing or duplicate id')
        else:
            ids.add(wid)
        if not text(w.get('revision')):
            errors.append(label + ': missing build revision')
        status = w.get('status')
        if status not in ('passed', 'needs-work'):
            errors.append(label + ': status must be passed or needs-work')
        must_pass = require_passed or status == 'passed'
        if require_passed and status != 'passed':
            errors.append(label + ': still needs work')
        issues = w.get('issues', [])
        if not isinstance(issues, list):
            errors.append(label + ': issues must be an array')
            issues = []
        if status == 'needs-work' and not issues:
            errors.append(label + ': needs-work must state observed/missing/stale evidence issue')
        if status == 'passed' and issues:
            errors.append(label + ': unresolved issues cannot be marked passed')
        for issue in issues:
            if (not isinstance(issue, dict) or issue.get('kind') not in
                    ('observed-defect', 'missing-evidence', 'stale-evidence') or not text(issue.get('note'))):
                errors.append(label + ': invalid issue type or explanation')
        mode = w.get('sky_mode')
        if mode not in ('outdoor', 'canopy', 'interior'):
            errors.append(label + ': explicit sky_mode required')
        plan = w.get('plan', {})
        for view in VIEWS:
            if not isinstance(plan, dict) or not text(plan.get(view)):
                errors.append(label + ': missing spatial plan for ' + view)
        heroes = w.get('hero_features', [])
        if not isinstance(heroes, list) or len(heroes) < 3:
            errors.append(label + ': at least three source-specific hero features required')
            heroes = []
        hero_names = set()
        for h in heroes:
            if not isinstance(h, dict):
                errors.append(label + ': invalid hero feature')
                continue
            for key in ('feature', 'source_basis', 'implementation'):
                if not text(h.get(key)):
                    errors.append(label + ': hero feature missing ' + key)
            name = h.get('feature')
            if isinstance(name, str):
                if name in hero_names:
                    errors.append(label + ': repeated hero feature')
                hero_names.add(name)
            if must_pass and h.get('passed') is not True:
                errors.append(label + ': hero feature did not pass')
        captures = w.get('captures', [])
        if not isinstance(captures, list):
            captures = []
        views = {}
        for c in captures:
            if not isinstance(c, dict):
                errors.append(label + ': invalid capture')
                continue
            view = c.get('view')
            if not isinstance(view, str):
                errors.append(label + ': capture view must be a string')
                continue
            cl = label + '/' + str(view)
            if view in views:
                errors.append(cl + ': duplicate view label')
            views[view] = c
            screenshot(c, cl)
            if not vector(c.get('position')) or not vector([c.get('yaw'), c.get('pitch')], 2):
                errors.append(cl + ': invalid camera pose (degrees required)')
            if not vector(c.get('viewport'), 2):
                errors.append(cl + ': missing viewport')
            if c.get('inspected') is not True or not text(c.get('observation')):
                errors.append(cl + ': missing actual visual inspection')
            if must_pass and c.get('passed') is not True:
                errors.append(cl + ': visual inspection failed')
        for view in VIEWS:
            if view not in views:
                errors.append(label + ': missing ' + view + ' screenshot')
        if mode in ('outdoor', 'canopy'):
            zenith = views.get('zenith', {})
            if not isinstance(zenith.get('pitch'), (int, float)) or zenith['pitch'] < 75:
                errors.append(label + ': outdoor/canopy needs zenith capture at >=75 degrees')
        if mode == 'canopy' and 'upper-connection' not in views:
            errors.append(label + ': canopy needs upper-connection screenshot')
        front = views.get('front', {})
        if vector(front.get('position')) and isinstance(front.get('yaw'), (int, float)):
            for view, target in (('left', 90), ('right', -90), ('back', 180)):
                c = views.get(view, {})
                if vector(c.get('position')) and math.dist(front['position'], c['position']) > .25:
                    errors.append(label + '/' + view + ': direction check changed camera position')
                yaw = c.get('yaw')
                if isinstance(yaw, (int, float)):
                    delta = (yaw-front['yaw']+180) % 360 - 180
                    # Engines differ in their yaw sign. Left/right must be opposite quarter turns.
                    if abs(abs(delta)-abs(target)) > 20:
                        errors.append(label + '/' + view + ': wrong horizontal direction')
            left, right = views.get('left', {}).get('yaw'), views.get('right', {}).get('yaw')
            if isinstance(left, (int, float)) and isinstance(right, (int, float)):
                if abs((left-right+180) % 360 - 180) < 120:
                    errors.append(label + ': left/right are not opposite directions')
            up = views.get('up', {})
            if vector(up.get('position')) and math.dist(front['position'], up['position']) > .25:
                errors.append(label + '/up: direction check changed camera position')
            zenith = views.get('zenith', {})
            if vector(zenith.get('position')) and math.dist(front['position'], zenith['position']) > .25:
                errors.append(label + '/zenith: direction check changed camera position')
        up_pitch = views.get('up', {}).get('pitch')
        if isinstance(up_pitch, (int, float)) and up_pitch < 55:
            errors.append(label + '/up: pitch must look up at least 55 degrees')
        routes = w.get('routes', [])
        if not isinstance(routes, list) or len(routes) < 2:
            errors.append(label + ': at least two traversed routes required')
            routes = []
        ends = []
        for i, r in enumerate(routes):
            rl = label + '/route-' + str(i+1)
            if not isinstance(r, dict):
                errors.append(rl + ': invalid route')
                continue
            screenshot(r, rl)
            if not vector(r.get('start')) or not vector(r.get('end')):
                errors.append(rl + ': missing actual start/end positions')
            else:
                if math.dist(r['start'], r['end']) < .3:
                    errors.append(rl + ': no meaningful movement')
                if any(math.dist(r['end'], p) < .3 for p in ends):
                    errors.append(rl + ': route endpoint duplicates another route')
                ends.append(r['end'])
            if not text(r.get('purpose')) or not text(r.get('input')) or not text(r.get('observation')) or r.get('inspected') is not True:
                errors.append(rl + ': missing route purpose or inspection')
            if must_pass and r.get('passed') is not True:
                errors.append(rl + ': route inspection failed')
        checks = w.get('checks', {})
        for key in CHECKS:
            check = checks.get(key, {}) if isinstance(checks, dict) else {}
            if not isinstance(check, dict) or not text(check.get('note')):
                errors.append(label + ': missing check result/note for ' + key)
                continue
            if must_pass and check.get('passed') is not True:
                errors.append(label + ': check failed: ' + key)
            if key == 'mobile':
                screenshot(check, label + '/mobile')
                vp = check.get('viewport')
                if not vector(vp, 2) or not 0 < vp[0] <= 600:
                    errors.append(label + ': mobile viewport must be recorded at <=600px width')
        summaries.append({'id': wid, 'status': status, 'evidence_valid': len(errors) == start_errors})
    return errors, summaries


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('--require-passed', action='store_true')
    args = parser.parse_args()
    try:
        data = json.loads(args.manifest.read_text(encoding='utf-8'))
        errors, worlds = validate(data, args.manifest.resolve().parent, args.require_passed)
    except (OSError, ValueError) as exc:
        errors, worlds = [str(exc)], []
    print(json.dumps({'evidence_structure_valid': not errors,
                      'visual_judgment': 'Human inspection required; this tool does not assess image content.',
                      'worlds': worlds, 'errors': errors}, ensure_ascii=False, indent=2))
    return 1 if errors else 0


if __name__ == '__main__':
    raise SystemExit(main())
