#!/usr/bin/env python3
"""Check angle_scout --replay reports and export the rear-view poses.

Usage: python3 tools/capture/export_poses.py REPLAYDIR

REPLAYDIR holds one folder per world. Each folder contains exactly one report
named <id>.json somewhere below it. Every world must pass before anything is
written.

The expected worlds are the 20 ids in evidence/character-backs/routes.json, the
five extra scenes seashore, trouville, govardhan, oude-kerk and hiroshige, and
the 20 keys in src/studio/geometry/study-cast.ts. Each one needs a report folder.

Outputs:
  src/views-reverse.json                                measured rear camera per id
  evidence/collection-recheck/figure-routes.json        planned route per id
  evidence/collection-recheck/figure-measurements.json  metrics per id, legs left out
"""

import argparse
import json
import math
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
ROUTES = REPO / "evidence" / "character-backs" / "routes.json"
CAST = REPO / "src" / "studio" / "geometry" / "study-cast.ts"
VIEWS_OUT = REPO / "src" / "views-reverse.json"
RECHECK_DIR = REPO / "evidence" / "collection-recheck"
ROUTES_OUT = RECHECK_DIR / "figure-routes.json"
MEASUREMENTS_OUT = RECHECK_DIR / "figure-measurements.json"

# Mirrors REAR_MIN_DEG in tools/capture/character_rear.py. It is copied here
# because importing that module would run its top-level code.
REAR_MIN_DEG = 110.0
ROUTE_COUNT = 20
CAST_COUNT = 20
EXTRA_IDS = ["seashore", "trouville", "govardhan", "oude-kerk", "hiroshige"]

ID_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
CAST_KEY_PATTERN = re.compile(r"^  ['\"]([a-z0-9-]+)['\"]\s*:\s*\[", re.MULTILINE)

REQUIRED_PATHS = [
    ("planned",),
    ("actual", "front"),
    ("actual", "rear"),
    ("actual", "rear", "position"),
    ("actual", "rear", "yaw"),
    ("actual", "rear", "pitch"),
    ("actual", "rear", "grounded"),
    ("actual", "rear", "canStand"),
    ("actual", "air"),
    ("actual", "air", "grounded"),
    ("actual", "air", "canStand"),
    ("metrics",),
    ("metrics", "rear_angle_deg"),
    ("metrics", "airborne"),
    ("metrics", "landing"),
    ("metrics", "landing", "landed"),
    ("metrics", "landing", "grounded"),
    ("metrics", "landing", "canStand"),
]

MISSING = object()


def reject_constant(name):
    raise ValueError("non-finite constant " + name)


def is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def dig(node, *keys):
    for key in keys:
        if not isinstance(node, dict) or key not in node:
            return MISSING
        node = node[key]
    return node


def first_nonfinite(value, path="report"):
    if value is None or isinstance(value, (bool, str)):
        return None
    if isinstance(value, (int, float)):
        return None if math.isfinite(value) else path
    if isinstance(value, dict):
        pairs = [(f"{path}.{key}", child) for key, child in value.items()]
    elif isinstance(value, list):
        pairs = [(f"{path}[{index}]", child) for index, child in enumerate(value)]
    else:
        return None
    for child_path, child in pairs:
        found = first_nonfinite(child, child_path)
        if found:
            return found
    return None


def load_expected():
    routes = json.loads(ROUTES.read_text(encoding="utf-8"))
    cast_ids = CAST_KEY_PATTERN.findall(CAST.read_text(encoding="utf-8"))
    return set(routes), set(cast_ids)


def load_report(folder, wid):
    if not ID_PATTERN.match(wid):
        return None, [f"{wid} is not a strict id"]
    found = sorted(folder.rglob(wid + ".json"))
    if len(found) != 1:
        return None, [f"{wid} has {len(found)} reports, expected 1"]
    try:
        text = found[0].read_text(encoding="utf-8")
        return json.loads(text, parse_constant=reject_constant), []
    except (OSError, ValueError) as error:
        return None, [f"{wid} report cannot be read ({error})"]


def check_world(wid, report):
    if not isinstance(report, dict):
        return [f"{wid} report is not a JSON object"], None

    problems = []
    for path in REQUIRED_PATHS:
        if dig(report, *path) is MISSING:
            problems.append(f"{wid} is missing {'.'.join(path)}")
    bad = first_nonfinite(report)
    if bad:
        problems.append(f"{wid} has a nonfinite number at {bad}")

    rear = dig(report, "actual", "rear")
    air = dig(report, "actual", "air")
    metrics = dig(report, "metrics")
    landing = dig(metrics, "landing")
    angle = dig(metrics, "rear_angle_deg")
    position = dig(rear, "position")
    gates = [
        (report.get("id") == wid, "report id does not match its folder"),
        (report.get("ok") is True, "ok is not true"),
        (report.get("failures") == [], "failures are missing or not empty"),
        (report.get("errors") == [], "errors are missing or not empty"),
        (isinstance(dig(report, "planned"), dict), "planned is not an object"),
        (dig(rear, "grounded") is True and dig(rear, "canStand") is True,
         "actual.rear is not grounded and standable"),
        (isinstance(position, list) and len(position) == 3
         and all(is_number(value) for value in position),
         "actual.rear.position is not three numbers"),
        (is_number(dig(rear, "yaw")) and is_number(dig(rear, "pitch")),
         "actual.rear yaw or pitch is not a number"),
        (is_number(angle) and angle >= REAR_MIN_DEG,
         f"metrics.rear_angle_deg is missing or below {REAR_MIN_DEG:g}"),
        (dig(metrics, "airborne") is True, "metrics.airborne is not true"),
        (dig(air, "grounded") is False and dig(air, "canStand") is True,
         "actual.air is not an airborne standable pose"),
        (dig(landing, "landed") is True and dig(landing, "grounded") is True
         and dig(landing, "canStand") is True,
         "metrics.landing is not a grounded standable landing"),
    ]
    for passed, message in gates:
        if not passed:
            problems.append(f"{wid} {message}")

    if problems:
        return problems, None

    record = {
        "view": {"position": list(position), "yaw": rear["yaw"], "pitch": rear["pitch"]},
        "planned": report["planned"],
        "measurement": dict(
            {key: value for key, value in metrics.items() if key != "legs"},
            rear=rear,
            air=air,
        ),
    }
    return [], record


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Validate replay reports and export rear poses.")
    parser.add_argument("replaydir", type=Path, help="folder with one subfolder per world")
    args = parser.parse_args(argv)
    replay = args.replaydir

    if not replay.is_dir():
        print(f"{replay} is not a directory", file=sys.stderr)
        return 1

    try:
        routes, cast_ids = load_expected()
    except (OSError, ValueError) as error:
        print(f"cannot read the expected id sources ({error})", file=sys.stderr)
        return 1

    expected = routes | cast_ids | set(EXTRA_IDS)
    problems = []
    if len(routes) != ROUTE_COUNT:
        problems.append(f"routes.json lists {len(routes)} worlds, expected {ROUTE_COUNT}")
    if len(cast_ids) != CAST_COUNT:
        problems.append(f"study-cast.ts lists {len(cast_ids)} ids, expected {CAST_COUNT}")

    folder_ids = {path.name for path in replay.iterdir() if path.is_dir()}
    for wid in sorted(expected - folder_ids):
        problems.append(f"{wid} has no report folder")
    for wid in sorted(folder_ids - expected):
        problems.append(f"{wid} is not an expected world")

    records = {}
    for wid in sorted(folder_ids & expected):
        report, load_problems = load_report(replay / wid, wid)
        problems.extend(load_problems)
        if report is None:
            continue
        check_problems, record = check_world(wid, report)
        problems.extend(check_problems)
        if record is not None:
            records[wid] = record

    if problems:
        for line in problems:
            print(line, file=sys.stderr)
        print(f"{len(problems)} problem(s) found, nothing written", file=sys.stderr)
        return 1

    RECHECK_DIR.mkdir(parents=True, exist_ok=True)
    write_json(VIEWS_OUT, {wid: records[wid]["view"] for wid in sorted(records)})
    write_json(ROUTES_OUT, {wid: records[wid]["planned"] for wid in sorted(records)})
    write_json(MEASUREMENTS_OUT, {wid: records[wid]["measurement"] for wid in sorted(records)})
    print(f"exported {len(records)} worlds")
    return 0


if __name__ == "__main__":
    sys.exit(main())
