#!/usr/bin/env python3
"""Publish the walking index at public/review/all from QA runs.

Usage (from the repo root):
  python3 tools/publish_walks.py COLLECTIONDIR REPLAYDIR

COLLECTIONDIR has one folder per work with report.json, walk.jpg and air.jpg,
as written by tools/capture/collection_walk.py. REPLAYDIR has one folder per
work that has a tested figure walk. Each holds <id>.json plus <id>-rear.jpg and
<id>-air.jpg, either directly or one run folder down.

All 145 works (45 authored, 100 NGA) and every replay are checked before
anything is written. Only public/review/all/data.json and the JPEGs it names
are written. Requires Python 3.9 or later and no third-party packages.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
OUT = REPO / 'public' / 'review' / 'all'
CATALOG_TS = REPO / 'src' / 'catalog.ts'
ADDITIONS = REPO / 'src' / 'catalog-additions.json'
STUDIES_DIR = REPO / 'public' / 'review' / 'studies'
STUDIES_JSON = STUDIES_DIR / 'data.json'
ART_DIR = REPO / 'public' / 'art'
ID_RE = re.compile(r'^[A-Za-z0-9_-]+$')
AUTHORED_COUNT = 45
NGA_COUNT = 100
AUTHORED = 'Authored worlds'
NGA = 'NGA open access'


def load_json(path, errors):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        errors.append(f'{path}: {exc}')
        return None


def dig(node, *keys):
    for key in keys:
        if not isinstance(node, dict):
            return None
        node = node.get(key)
    return node


def ts_string(segment, key, required=True):
    """Value of a single-quoted string property inside one catalog.ts entry."""
    match = re.search(r"(?<![A-Za-z])" + key + r": '((?:[^'\\]|\\.)*)'", segment)
    if match is None:
        if required:
            raise ValueError(f'catalog.ts entry has no {key}')
        return None
    return match.group(1).replace("\\'", "'").replace('\\\\', '\\')


def core_works(text):
    """The five core worlds, read from CORE_WORLD_IDS and the coreWorlds array in catalog.ts."""
    ids_match = re.search(r'CORE_WORLD_IDS = \[([^\]]*)\]', text)
    start = text.find('const coreWorlds')
    end = text.find('\n];', start)
    if ids_match is None or start < 0 or end < 0:
        raise ValueError('catalog.ts layout not recognised')
    ids = re.findall(r"'([^']+)'", ids_match.group(1))
    block = text[start:end]
    works = []
    for wid in ids:
        at = block.find("id: '" + wid + "'")
        if at < 0:
            raise ValueError(f'catalog.ts has no coreWorlds entry for {wid}')
        nxt = block.find("kind: '", at + 1)
        segment = block[at:nxt] if nxt > 0 else block[at:]
        works.append({
            'id': wid,
            'title': ts_string(segment, 'title'),
            'artist': ts_string(segment, 'artist'),
            'date': ts_string(segment, 'date', False),
            'href': ts_string(segment, 'href', False),
        })
    return works


def plain_works(items, label, errors):
    """Entries with a usable id, title and artist. Others are reported, not published."""
    works = []
    for item in items:
        usable = isinstance(item, dict) and all(
            isinstance(item.get(k), str) and item.get(k) for k in ('id', 'title', 'artist'))
        if usable:
            works.append(item)
        else:
            errors.append(f'{label} has an entry without a usable id, title or artist')
    return works


def check_collection(collection, ids, errors):
    """Every work needs a passing report with two walks, two jumps, and both photos."""
    if not collection.is_dir():
        errors.append(f'COLLECTIONDIR is not a folder: {collection}')
        return
    reported = {p.name for p in collection.iterdir() if (p / 'report.json').is_file()}
    for extra in sorted(reported - set(ids)):
        errors.append(f'{extra}: has a report but is not one of the 145 works')
    for wid in ids:
        folder = collection / wid
        path = folder / 'report.json'
        if not path.is_file():
            errors.append(f'{wid}: report.json missing')
            continue
        report = load_json(path, errors)
        if report is None:
            continue
        if not isinstance(report, dict):
            errors.append(f'{wid}: report.json is not an object')
            continue
        problems = []
        if report.get('id') != wid:
            problems.append('report id is ' + repr(report.get('id')))
        if report.get('ok') is not True:
            problems.append('ok is not true')
        if report.get('errors') != []:
            problems.append('has errors')
        if report.get('walks') != 2:
            problems.append('walks is not 2')
        if report.get('jumps') != 2:
            problems.append('jumps is not 2')
        for name in ('walk.jpg', 'air.jpg'):
            if not (folder / name).is_file():
                problems.append('missing ' + name)
        errors.extend(f'{wid}: {p}' for p in problems)


def replay_problems(wid, record):
    if not isinstance(record, dict):
        return ['run json is not an object']
    problems = []
    if record.get('id') != wid:
        problems.append('id does not match its folder')
    if record.get('ok') is not True:
        problems.append('ok is not true')
    if record.get('errors') != []:
        problems.append('has errors')
    if record.get('failures') != []:
        problems.append('has failures')
    rear = dig(record, 'actual', 'rear')
    if not isinstance(rear, dict) or rear.get('grounded') is not True or rear.get('canStand') is not True:
        problems.append('rear pose is not grounded and standable')
    return problems


def check_replays(replay_dir, ids, errors):
    """Passing figure walks as {id: run folder}. Every replay folder present must pass."""
    if not replay_dir.is_dir():
        errors.append(f'REPLAYDIR is not a folder: {replay_dir}')
        return {}
    passed = {}
    for folder in sorted(p for p in replay_dir.iterdir() if p.is_dir()):
        wid = folder.name
        if wid not in ids:
            errors.append(f'{wid}: replay folder is not one of the 145 works')
            continue
        runs = [folder / (wid + '.json')] if (folder / (wid + '.json')).is_file() else []
        runs += sorted(folder.glob('*/' + wid + '.json'))
        if len(runs) != 1:
            errors.append(f'{wid}: expected one run json, found {len(runs)}')
            continue
        run = runs[0].parent
        record = load_json(runs[0], errors)
        if record is None:
            continue
        problems = replay_problems(wid, record)
        for name in (wid + '-rear.jpg', wid + '-air.jpg'):
            if not (run / name).is_file():
                problems.append('missing ' + name)
        errors.extend(f'{wid}: {p}' for p in problems)
        if not problems:
            passed[wid] = run
    return passed


def pick_source(wid, kind, collection, copies):
    """The shared studies JPEG when it exists, otherwise the QA photo queued for copying."""
    name = wid + '-' + kind + '.jpg'
    if (STUDIES_DIR / name).is_file():
        return '../studies/' + name
    copies.append((collection / wid / (kind + '.jpg'), name))
    return name


def build_record(work, group, collection, replays, copies):
    wid = work['id']
    figure = wid in replays
    views = [{'label': 'Original', 'src': '../../art/' + wid + '/thumb.webp'}]
    if figure:
        for kind, label in (('rear', 'Other side'), ('air', 'Jump')):
            name = wid + '-' + kind + '.jpg'
            copies.append((replays[wid] / name, name))
            views.append({'label': label, 'src': name})
    else:
        views.append({'label': 'Walk', 'src': pick_source(wid, 'walk', collection, copies)})
        views.append({'label': 'Jump', 'src': pick_source(wid, 'air', collection, copies)})
    record = {
        'id': wid,
        'title': work['title'],
        'artist': work['artist'],
        'date': work.get('date') or '',
        'group': group,
        'figure': figure,
        'scene': '../../?world=' + wid,
        'views': views,
    }
    if figure:
        record['reverse'] = '../../?world=' + wid + '&view=reverse'
    href = work.get('href')
    if isinstance(href, str) and href.startswith('https://'):
        record['record'] = href
    return record


def report(errors):
    print(f'{len(errors)} problem(s), nothing written:', file=sys.stderr)
    for line in errors[:200]:
        print('  ' + line[:300], file=sys.stderr)
    if len(errors) > 200:
        print(f'  and {len(errors) - 200} more', file=sys.stderr)
    return 1


def main(argv=None):
    parser = argparse.ArgumentParser(description='Publish the walking index at public/review/all.')
    parser.add_argument('collectiondir', type=Path,
                        help='QA folder with one folder per work, each holding report.json, walk.jpg and air.jpg')
    parser.add_argument('replaydir', type=Path,
                        help='figure walk replay folder with one folder per work')
    args = parser.parse_args(argv)

    errors = []
    try:
        core = core_works(CATALOG_TS.read_text(encoding='utf-8'))
        additions = json.loads(ADDITIONS.read_text(encoding='utf-8'))
        studies = json.loads(STUDIES_JSON.read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        print(f'Could not read the catalog inputs: {exc}', file=sys.stderr)
        return 1
    if not isinstance(additions, list) or not isinstance(studies, list):
        print('catalog-additions.json and studies data.json must each be a list', file=sys.stderr)
        return 1

    authored = plain_works(core + additions, 'authored', errors)
    nga = plain_works(studies, 'NGA', errors)
    if len(authored) != AUTHORED_COUNT:
        errors.append(f'expected {AUTHORED_COUNT} authored works, found {len(authored)}')
    if len(nga) != NGA_COUNT:
        errors.append(f'expected {NGA_COUNT} NGA works, found {len(nga)}')

    ids = [w['id'] for w in authored + nga]
    if len(set(ids)) != len(ids):
        errors.append('work ids are not unique across the authored and NGA sets')
    for wid in ids:
        if not ID_RE.match(wid):
            errors.append(f'{wid}: id has unsafe characters')
    if errors:
        return report(errors)

    for wid in ids:
        if not (ART_DIR / wid / 'thumb.webp').is_file():
            errors.append(f'{wid}: public/art/{wid}/thumb.webp is missing')
    check_collection(args.collectiondir, ids, errors)
    replays = check_replays(args.replaydir, set(ids), errors)
    if errors:
        return report(errors)

    copies = []
    records = []
    for work in authored:
        records.append(build_record(work, AUTHORED, args.collectiondir, replays, copies))
    for work in nga:
        records.append(build_record(work, NGA, args.collectiondir, replays, copies))

    try:
        OUT.mkdir(parents=True, exist_ok=True)
        for source, name in copies:
            shutil.copyfile(str(source), str(OUT / name))
        (OUT / 'data.json').write_text(json.dumps(records, ensure_ascii=False, indent=1) + '\n',
                                       encoding='utf-8')
    except OSError as exc:
        print(f'Could not write {OUT}: {exc}', file=sys.stderr)
        return 1

    figures = sum(1 for r in records if r['figure'])
    print(f'Wrote {len(records)} works, {figures} figure walks, {len(copies)} JPEGs copied to {OUT}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
