#!/usr/bin/env python3
"""Publish QA-passed collection studies to public/review/studies.

Usage (from the repo root):
    python3 tools/publish_studies.py <path-to-QA-out>

Every id in src/collection.json must have exactly one passing entry in
<QA-out>/summary.json and a matching <QA-out>/<id>/report.json that shows two
walks, two jumps and no errors. Nothing is written unless every id passes.
"""
import json
import re
import shutil
import sys
from pathlib import Path

EXPECTED = 100
OUT_DIR = Path('public/review/studies')
RISE_RE = re.compile(r'(-?\d+(?:\.\d+)?)\s*m\b')
ZERO_KEYS = ('shader_errors', 'page_errors', 'network_failures')


def fail(problems):
    for problem in problems:
        print('FAIL:', problem, file=sys.stderr)
    print(f'{len(problems)} problem(s); nothing published.', file=sys.stderr)
    sys.exit(1)


def load_json(path, problems):
    try:
        with path.open(encoding='utf-8') as fh:
            return json.load(fh)
    except (OSError, ValueError) as exc:
        problems.append(f'cannot read {path}: {exc}')
        return None


def is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def check_report(wid, report, base):
    """Return (record_fields, problems) for one id's report.json."""
    problems = []
    if report.get('id') != wid:
        problems.append(f'{wid}: report.json id is {report.get("id")!r}')
    if report.get('ok') is not True:
        problems.append(f'{wid}: report.json ok is not true')
    if report.get('errors'):
        problems.append(f'{wid}: report.json has errors: {report["errors"][:3]}')
    for key in ZERO_KEYS:
        if report.get(key) not in (0, None):
            problems.append(f'{wid}: {key} = {report.get(key)}')
    if report.get('walks') != 2:
        problems.append(f'{wid}: walks = {report.get("walks")}, expected 2')
    if report.get('jumps') != 2:
        problems.append(f'{wid}: jumps = {report.get("jumps")}, expected 2')

    metrics = report.get('metrics') if isinstance(report.get('metrics'), dict) else {}
    walk1, walk2 = metrics.get('walk1_m'), metrics.get('walk2_m')
    if not (is_number(walk1) and walk1 > 0):
        problems.append(f'{wid}: walk1_m missing or invalid ({walk1!r})')
    if not (is_number(walk2) and walk2 > 0):
        problems.append(f'{wid}: walk2_m missing or invalid ({walk2!r})')

    rise = None
    for check in report.get('checks') or []:
        if isinstance(check, dict) and str(check.get('name', '')).startswith('jump 1 apex above'):
            match = RISE_RE.search(str(check.get('detail', '')))
            if match:
                rise = float(match.group(1))
            break
    if rise is None or rise <= 0:
        problems.append(f'{wid}: jump 1 rise not found in report.json checks')

    for name in ('walk.jpg', 'air.jpg', 'back.jpg'):
        if not (base / name).is_file():
            problems.append(f'{wid}: missing {name}')

    fields = {'walk1': walk1, 'walk2': walk2, 'rise': rise}
    return fields, problems


def main():
    if len(sys.argv) != 2:
        print('usage: python3 tools/publish_studies.py <path-to-QA-out>', file=sys.stderr)
        sys.exit(2)

    repo = Path.cwd()
    qa = Path(sys.argv[1]).expanduser().resolve()
    problems = []

    collection = load_json(repo / 'src' / 'collection.json', problems)
    if not isinstance(collection, list):
        fail(problems or ['src/collection.json is not a list (run from the repo root)'])
    if len(collection) != EXPECTED or not all(isinstance(item, dict) for item in collection):
        fail([f'src/collection.json must hold {EXPECTED} objects, found {len(collection)}'])
    ids = [item.get('id') for item in collection]
    if len(set(ids)) != EXPECTED or not all(isinstance(i, str) and i for i in ids):
        fail(['src/collection.json ids must be unique non-empty strings'])

    summary = load_json(qa / 'summary.json', problems)
    if isinstance(summary, dict):
        summary = summary.get('worlds') or summary.get('results')
    if not isinstance(summary, list):
        fail(problems or [f'{qa / "summary.json"} has no list of results'])

    passed = {}
    for entry in summary:
        if isinstance(entry, dict) and entry.get('ok') is True:
            passed[entry.get('id')] = passed.get(entry.get('id'), 0) + 1

    records = []
    for item in collection:
        wid = item['id']
        count = passed.get(wid, 0)
        if count != 1:
            problems.append(f'{wid}: expected exactly one passed entry in summary.json, found {count}')
            continue
        base = qa / wid
        report = load_json(base / 'report.json', problems)
        if not isinstance(report, dict):
            continue
        fields, found = check_report(wid, report, base)
        problems.extend(found)
        if found:
            continue
        href = item.get('href')
        title = item.get('title')
        if not (isinstance(title, str) and title):
            problems.append(f'{wid}: missing title in src/collection.json')
        if not (isinstance(href, str) and href.startswith('https://')):
            problems.append(f'{wid}: missing museum href in src/collection.json')
        records.append({
            'id': wid,
            'title': title,
            'artist': item.get('artist') or '',
            'date': item.get('date') or 'Undated',
            'href': href,
            'walk1': round(fields['walk1'], 3),
            'walk2': round(fields['walk2'], 3),
            'rise': round(fields['rise'], 3),
        })

    if problems:
        fail(problems)

    try:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        for rec in records:
            for kind in ('walk', 'air', 'back'):
                shutil.copyfile(qa / rec['id'] / f'{kind}.jpg', OUT_DIR / f'{rec["id"]}-{kind}.jpg')
        (OUT_DIR / 'data.json').write_text(
            json.dumps(records, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    except OSError as exc:
        fail([f'publish failed: {exc}'])

    print(f'published {len(records)} studies -> {OUT_DIR}')


if __name__ == '__main__':
    main()
