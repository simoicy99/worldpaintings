#!/usr/bin/env python3
"""Export accepted review evidence into a static review folder with an index.

Reads evidence/<id>/manifest.json, evidence/<id>/capture/capture.json and
evidence/<id>/validation.json (read only), checks every file it will copy, then
writes <out>/<id>/... and finally <out>/index.html. Standard library only.

    python3 tools/publish_review.py --out dist/review paris giverny
    python3 tools/publish_review.py --out dist/review --all --expect 25
    python3 tools/publish_review.py --out dist/review --all --expect 45 --figure-review
    python3 tools/publish_review.py --out dist/review --all --expect 45 --figure-review --walkaround-review

--figure-review is opt-in. It also exports the checked-in figure review
(evidence/figure-reconstruction/) to <out>/figure-reconstruction/ and links it
once from the index. Every declared file must exist and be non-empty, or
nothing is written.

--walkaround-review is opt-in. It reads evidence/walkaround/review.json, checks
that it names exactly the worlds being exported, copies its declared media and
generates <out>/walkaround/index.html, linked once from the index.

Nothing is ever deleted. Source evidence is never written. No network, no git.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import math
import mmap
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
REPORT_EXT = {".jpg", ".jpeg", ".png", ".webp", ".json"}


class Fail(Exception):
    pass


# ---------------------------------------------------------------- reading

def load_json(path: Path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError) as e:
        raise Fail(f"{path}: cannot read JSON ({e})")


def safe_file(root: Path, rel: str, what: str) -> Path:
    """Resolve rel under root; it must be a real file that stays inside root."""
    if not isinstance(rel, str) or not rel or "\x00" in rel or Path(rel).is_absolute():
        raise Fail(f"{what}: bad path {rel!r}")
    p = (root / rel).resolve()
    root_r = root.resolve()
    if root_r != p and root_r not in p.parents:
        raise Fail(f"{what}: {rel!r} escapes {root}")
    if not p.is_file():
        raise Fail(f"{what}: missing file {p}")
    return p


def check_media(path: Path, what: str, recorded_bytes=None):
    size = path.stat().st_size
    if size == 0:
        raise Fail(f"{what}: {path} is empty")
    if isinstance(recorded_bytes, int) and recorded_bytes != size:
        raise Fail(f"{what}: {path.name} is {size} bytes, capture recorded {recorded_bytes}")
    with open(path, "rb") as f:
        head = f.read(12)
        ext = path.suffix.lower()
        if ext in (".jpg", ".jpeg"):
            f.seek(-2, os.SEEK_END)
            if head[:3] != b"\xff\xd8\xff" or f.read(2) != b"\xff\xd9":
                raise Fail(f"{what}: {path.name} is not a complete JPEG")
        elif ext == ".mp4":
            if head[4:8] != b"ftyp":
                raise Fail(f"{what}: {path.name} is not an MP4")
            with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mm:
                if mm.find(b"moov") < 0 or mm.find(b"mdat") < 0:
                    raise Fail(f"{what}: {path.name} has no complete movie data")


def walk_validation(node, out):
    if isinstance(node, dict):
        if "errors" in node:
            out.append(node)
        for v in node.values():
            walk_validation(v, out)


def check_validation(world: str, v) -> None:
    blocks: list = []
    walk_validation(v, blocks)
    if not blocks:
        raise Fail(f"{world}: validation.json has no validator result")
    seen = False
    for b in blocks:
        if b.get("errors"):
            raise Fail(f"{world}: validation errors: {b['errors']}")
        for k in ("evidence_structure_valid", "local_gates_valid"):
            if k in b and b[k] is not True:
                raise Fail(f"{world}: validation {k} is {b[k]!r}")
        for w in b.get("worlds", []):
            if w.get("id") == world:
                seen = True
                if w.get("status") != "passed" or w.get("evidence_valid") is not True:
                    raise Fail(f"{world}: validation entry not passed: {w}")
    if not seen:
        raise Fail(f"{world}: validation.json has no entry for this world")


def catalog_record(world: str) -> dict:
    """Fallback for works without references/<id>/source.json (original Paris)."""
    text = (REPO / "src" / "catalog.ts").read_text(encoding="utf-8")
    m = re.search(r"id:\s*'%s'," % re.escape(world), text)
    if not m:
        raise Fail(f"{world}: no references/{world}/source.json and no src/catalog.ts entry")
    block = text[m.end():].split("kind: 'world'", 1)[0]

    def field(name):
        mm = re.search(name + r":\s*'((?:[^'\\]|\\.)*)'", block)
        return mm.group(1).replace("\\'", "'") if mm else ""
    return {"title": field("title"), "artist": field("artist"), "date": field("date"),
            "museum": field("museum"), "record": field("href"), "rights": "",
            "origin": "src/catalog.ts"}


def source_record(refs: Path, world: str) -> dict:
    p = refs / world / "source.json"
    if not p.is_file():
        rec = catalog_record(world)
    else:
        s = load_json(p)
        if s.get("id") != world:
            raise Fail(f"{p}: id {s.get('id')!r} does not match {world}")
        rec = {k: str(s.get(k) or "") for k in ("title", "artist", "date", "museum", "record", "rights")}
        rec["origin"] = f"references/{world}/source.json"
    if not rec["title"] or not rec["artist"]:
        raise Fail(f"{world}: reference record lacks title or artist")
    return rec


def clock(s: float) -> str:
    s = int(round(s))
    return f"{s // 60}:{s % 60:02d}"


def mp4_duration(path: Path):
    """Movie duration in seconds from the mvhd box, or None if unreadable."""
    import struct
    with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mm:
        i = mm.find(b"mvhd")
        if i < 0:
            return None
        try:
            if mm[i + 4] == 1:
                ts, dur = struct.unpack(">IQ", mm[i + 24:i + 36])
            else:
                ts, dur = struct.unpack(">II", mm[i + 16:i + 24])
        except (struct.error, IndexError):
            return None
    return dur / ts if ts else None


def _num(x, what):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x):
        raise Fail(f"{what}: {x!r} is not a finite number")
    return float(x)


def trim_window(win, trim_start, duration, what):
    """video_window_s is on the raw screencast clock; walks.mp4 begins at trim_start.

    Returns the (start, end) to use as #t= on the trimmed file, in seconds,
    rounded to 10 ms. Rounding slop of 50 ms before 0 and 250 ms past the end
    is clamped; anything else outside the trimmed movie is rejected."""
    if not isinstance(win, (list, tuple)) or len(win) != 2:
        raise Fail(f"{what}: video_window_s {win!r} is not [start, end]")
    a = _num(win[0], what) - trim_start
    b = _num(win[1], what) - trim_start
    if -0.05 <= a < 0:
        a = 0.0
    if duration < b <= duration + 0.25:
        b = duration
    if a < 0 or a >= duration or b > duration or b - a < 0.1:
        raise Fail(f"{what}: window {win!r} minus trim {trim_start:g}s is {a:.2f}-{b:.2f}s, "
                   f"outside or empty in a {duration:.2f}s video")
    return round(a, 2), min(round(b, 2), math.floor(duration * 100) / 100)


def route_name(route: dict, plan_routes: dict, n: int) -> str:
    rid = str(route.get("id", ""))
    name = re.sub(r"^route-\d+-?", "", rid)
    if not name:  # bare 'route-1': use the as-built plan target
        name = str((plan_routes.get(rid) or {}).get("target") or "")
    name = name.replace("-", " ").strip()
    return (name[:1].upper() + name[1:]) if name else f"Walk {n}"


def plan_world(evidence: Path, refs: Path, world: str) -> dict:
    """Validate everything for one world; return the copy list and index data."""
    if not ID_RE.match(world):
        raise Fail(f"{world!r}: not a valid world id")
    root = evidence / world
    if not root.is_dir():
        raise Fail(f"{world}: no evidence directory {root}")
    cap_dir = root / "capture"

    man = load_json(root / "manifest.json")
    entries = [w for w in man.get("worlds", []) if isinstance(w, dict) and w.get("id") == world]
    if len(entries) != 1:
        raise Fail(f"{world}: manifest.json must contain exactly one entry for it")
    me = entries[0]
    if me.get("status") != "passed" or me.get("issues"):
        raise Fail(f"{world}: manifest status {me.get('status')!r}, issues {me.get('issues')!r}")
    if not isinstance(me.get("revision"), str) or not me["revision"]:
        raise Fail(f"{world}: manifest has no revision")

    cap = load_json(cap_dir / "capture.json")
    if cap.get("status") != "complete":
        raise Fail(f"{world}: capture status {cap.get('status')!r}")
    if cap.get("failures") or cap.get("browser_errors"):
        raise Fail(f"{world}: capture records failures {cap.get('failures')} / browser errors {cap.get('browser_errors')}")
    if cap.get("world", world) != world:
        raise Fail(f"{world}: capture.json is for {cap.get('world')!r}")
    check_validation(world, load_json(root / "validation.json"))

    copies: list[tuple[Path, str]] = []   # (source, name inside <out>/<id>/)

    def add(rel_root: Path, rel: str, name: str, what: str, rec=None):
        p = safe_file(rel_root, rel, f"{world} {what}")
        check_media(p, f"{world} {what}", rec)
        copies.append((p, name))

    add(cap_dir, "compare-front.jpg", "compare-front.jpg", "compare-front")
    add(cap_dir, "dir-front.jpg", "dir-front.jpg", "dir-front")

    wv = cap.get("walk_video") or {}
    if wv.get("file") != "walks.mp4":
        raise Fail(f"{world}: capture walk_video.file is {wv.get('file')!r}, expected walks.mp4")
    add(cap_dir, "walks.mp4", "walks.mp4", "walks video", wv.get("bytes"))

    mob = cap.get("mobile") or {}
    label = mob.get("label")
    if not isinstance(label, dict) or "emulated" not in label:
        raise Fail(f"{world}: capture has no mobile emulation label")
    mv = mob.get("video") or {}
    if mv.get("file") != "mobile.mp4":
        raise Fail(f"{world}: capture mobile.video.file is {mv.get('file')!r}, expected mobile.mp4")
    add(cap_dir, "mobile.mp4", "mobile.mp4", "mobile video", mv.get("bytes"))
    still = (mob.get("shots") or {}).get("initial") or {}
    if not still.get("file"):
        raise Fail(f"{world}: capture has no mobile initial still")
    add(cap_dir, still["file"], "mobile-first.jpg", "mobile first still", still.get("bytes"))

    routes = cap.get("routes") or []
    if len(routes) < 2:
        raise Fail(f"{world}: capture records {len(routes)} routes, two walks required")
    trim = _num(wv.get("start_s"), f"{world} walk_video.start_s")
    if trim < 0:
        raise Fail(f"{world}: walk_video.start_s is negative")
    rec_dur = _num(wv.get("duration_s"), f"{world} walk_video.duration_s")
    real_dur = mp4_duration(copies[-1][0])
    if real_dur is not None and abs(real_dur - rec_dur) > 1.0:
        raise Fail(f"{world}: walks.mp4 is {real_dur:.2f}s, capture recorded {rec_dur:.2f}s")
    duration = real_dur if real_dur is not None else rec_dur
    plan_routes = {}
    pf = cap.get("plan_file")
    if isinstance(pf, str):
        pp = (REPO / pf).resolve()
        if REPO in pp.parents and pp.is_file():
            try:
                plan_routes = {r.get("id"): r for r in load_json(pp).get("routes", []) if isinstance(r, dict)}
            except Fail:
                pass
    walks = []
    for i, r in enumerate(routes[:2], 1):
        a, b = trim_window(r.get("video_window_s"), trim, duration, f"{world} route {r.get('id')!r}")
        if walks and a < walks[-1]["end"] - 0.05:
            raise Fail(f"{world}: route windows overlap ({walks[-1]['end']} then {a})")
        ep = r.get("endpoint") or {}
        if not ep.get("file"):
            raise Fail(f"{world}: route {r.get('id')!r} has no endpoint image")
        name = f"route-{i}-end.jpg"
        add(cap_dir, ep["file"], name, f"route {i} endpoint", ep.get("bytes"))
        walks.append({"name": route_name(r, plan_routes, i), "start": a, "end": b, "still": name})

    anchor = root / "anchor-check.jpg"
    has_anchor = anchor.is_file()
    if has_anchor:
        add(root, "anchor-check.jpg", "anchor-check.jpg", "anchor check")

    git = cap.get("git") or {}
    rev_lines = [
        f"world: {world}",
        f"manifest revision: {me['revision']}",
        f"capture git head: {git.get('head', 'not recorded')}",
        f"capture dirty paths: {git.get('dirty_paths', 'not recorded')}",
        f"capture finished: {cap.get('finished', 'not recorded')}",
        f"plan sha256: {cap.get('plan_sha256', 'not recorded')}",
        "validation: validation.json passed",
        "",
    ]
    vp = mob.get("viewport") or []
    return {
        "id": world, "ref": source_record(refs, world), "copies": copies, "walks": walks,
        "anchor": has_anchor, "revision": me["revision"], "revision_text": "\n".join(rev_lines),
        "emulated": label.get("emulated") is True and label.get("real_device") is not True,
        "phone": (f"{vp[0]}×{vp[1]} CSS px" if len(vp) == 2 else "390×844 CSS px") + (f", DPR {mob['device_scale_factor']}" if mob.get("device_scale_factor") else ""),
    }


FIGURE_DIR = "figure-reconstruction"
FIGURE_FILES = (
    "index.html",
    *(f"{w}-{k}.jpg" for w in ("socrates", "card-players", "madame-x") for k in ("before", "after")),
    "opening-comparisons.jpg", "geometry-comparisons.jpg", "phone-check.jpg",
    "socrates-aisle.mp4", "socrates-passage.mp4",
    "verification.json",
    "gallery-walks-01-15.jpg", "gallery-walks-16-30.jpg", "gallery-walks-31-45.jpg",
)


def plan_figure_review(evidence: Path, errors: list) -> list:
    """(source, name) for every declared figure-review file; problems go to errors."""
    root = evidence / FIGURE_DIR
    copies = []
    for name in FIGURE_FILES:
        try:
            src = safe_file(root, name, f"figure review {name}")
            check_media(src, f"figure review {name}")
            if name.endswith(".json"):
                load_json(src)
            copies.append((src, name))
        except Fail as ex:
            errors.append(str(ex))
    return copies


WALK_DIR = "walkaround"
WALK_FILES = ("seller-before.jpg", "seller-after.jpg", "counter-walk.mp4", "stage-walk.mp4", "phone.jpg")
WALK_STATUS = {"repaired": "Repaired", "reviewed": "Reviewed"}
SKY_RE = re.compile(r"sky-[0-9]+\.jpg")


def load_strict_json(path: Path):
    """JSON with no repeated object keys and no NaN or Infinity."""
    def pairs(items):
        d = dict(items)
        if len(d) != len(items):
            raise ValueError("duplicate object key")
        return d

    def constant(name):
        raise ValueError(f"{name} is not JSON")
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f, object_pairs_hook=pairs, parse_constant=constant)
    except (OSError, ValueError, RecursionError) as e:
        raise Fail(f"{path}: cannot read JSON ({e})")


def _text(x) -> str:
    return x.strip() if isinstance(x, str) else ""


def walk_review_data(data, ids: list, errors: list):
    """Check review.json against the schema and the exported worlds.

    Extra keys are allowed and ignored. Returns (rows by id, sky sheets, media names)."""
    rows, sheets, media = {}, [], []
    if not isinstance(data, dict):
        errors.append("walkaround review.json: top level must be an object")
        return rows, sheets, media
    if type(data.get("version")) is not int or data["version"] != 1:
        errors.append(f"walkaround review.json: version must be 1, got {data.get('version')!r}")
    if not _text(data.get("method")):
        errors.append("walkaround review.json: method must be a non-empty string")

    worlds = data.get("worlds")
    if not isinstance(worlds, list):
        errors.append("walkaround review.json: worlds must be a list")
        worlds = []
    for n, w in enumerate(worlds):
        wid = w.get("id") if isinstance(w, dict) else None
        if not isinstance(wid, str) or not ID_RE.fullmatch(wid):
            errors.append(f"walkaround review.json: worlds[{n}] has no valid id")
            continue
        if wid in rows:
            errors.append(f"walkaround review.json: duplicate world {wid}")
            continue
        rows[wid] = w
        if not isinstance(w.get("status"), str) or w["status"] not in WALK_STATUS:
            errors.append(f"walkaround review.json: {wid} status must be 'repaired' or 'reviewed'")
        if not _text(w.get("observation")):
            errors.append(f"walkaround review.json: {wid} observation must be a non-empty string")
        if "comparison" in w:
            if w["comparison"] != f"{wid}.jpg":
                errors.append(f"walkaround review.json: {wid} comparison must be '{wid}.jpg', got {w['comparison']!r}")
            else:
                media.append(w["comparison"])
    unknown = sorted(set(rows) - set(ids))
    missing = sorted(set(ids) - set(rows))
    if unknown:
        errors.append(f"walkaround review.json: ids not in this export: {', '.join(unknown)}")
    if missing:
        errors.append(f"walkaround review.json: exported worlds it does not cover: {', '.join(missing)}")

    skies = data.get("skySheets")
    if not isinstance(skies, list):
        errors.append("walkaround review.json: skySheets must be a list")
        skies = []
    for n, sheet in enumerate(skies):
        name = sheet.get("file") if isinstance(sheet, dict) else None
        if not isinstance(name, str) or not SKY_RE.fullmatch(name) or not _text(sheet.get("label")):
            errors.append(f"walkaround review.json: skySheets[{n}] needs file 'sky-<number>.jpg' and a label")
        elif name in media:
            errors.append(f"walkaround review.json: duplicate sky sheet {name}")
        else:
            media.append(name)
            sheets.append(sheet)
    return rows, sheets, media


def plan_walk_review(evidence: Path, ids: list, errors: list, views: Path = REPO / "src" / "views-walkaround.json"):
    """Validate the walkaround evidence; problems go to errors. Writes nothing."""
    root = evidence / WALK_DIR
    before = len(errors)
    try:
        review = safe_file(root, "review.json", "walkaround review.json")
        rows, sheets, media = walk_review_data(load_strict_json(review), ids, errors)
        named = load_strict_json(views)
    except Fail as ex:
        errors.append(str(ex))
        return None
    for wid in ids:
        if "walkaround" not in named.get(wid, {}):
            errors.append(f"walkaround review: {wid} has no 'walkaround' view in {views.name}")
    for name in ("ticket-window", "seller-profile"):
        if name not in named.get("circus-sideshow", {}):
            errors.append(f"walkaround review: circus-sideshow has no '{name}' view in {views.name}")
    copies = [(review, "review.json")]
    for name in (*WALK_FILES, *media):
        try:
            src = safe_file(root, name, f"walkaround {name}")
            check_media(src, f"walkaround {name}")
            copies.append((src, name))
        except Fail as ex:
            errors.append(str(ex))
        except OSError as ex:  # e.g. a JPEG too short to seek in
            errors.append(f"walkaround {name}: unreadable ({ex})")
    if len(errors) > before:
        return None
    return {"copies": copies, "rows": rows, "sheets": sheets,
            "method": load_strict_json(review)["method"].strip()}


WALK_CSS = """
@font-face{font-family:'Baskervville';font-style:normal;font-weight:400;font-display:swap;src:url('../../fonts/baskervville-latin-400.woff2') format('woff2')}
@font-face{font-family:'Baskervville';font-style:italic;font-weight:400;font-display:swap;src:url('../../fonts/baskervville-italic-latin-400.woff2') format('woff2')}
@font-face{font-family:'Instrument Sans';font-style:normal;font-weight:400;font-display:swap;src:url('../../fonts/instrument-sans-latin-400.woff2') format('woff2')}
@font-face{font-family:'Instrument Sans';font-style:normal;font-weight:600;font-display:swap;src:url('../../fonts/instrument-sans-latin-600.woff2') format('woff2')}
:root{--paper:#f3ede1;--paper-2:#e9e1d0;--ink:#23221f;--ink-soft:#46433c;--ink-mute:#6b665b;--rule:#cdc3ae;--oxblood:#6c1d26;--oxblood-deep:#4f141b;
--serif:'Baskervville','Baskerville','Libre Baskerville','Baskerville Old Face','Georgia','Times New Roman',serif;
--sans:'Instrument Sans',system-ui,-apple-system,'Segoe UI','Helvetica Neue','Arial',sans-serif;--margin:clamp(1rem,3.2vw,3rem);color-scheme:light}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;background:var(--paper)}
body{margin:0;color:var(--ink);font-family:var(--serif);font-size:1.0625rem;line-height:1.55;overflow-wrap:break-word}
header,main,footer{max-width:72rem;margin:0 auto;padding-left:var(--margin);padding-right:var(--margin)}
header{padding-top:clamp(1.5rem,4vw,3rem);padding-bottom:1.25rem;border-bottom:1px solid var(--rule)}
section{padding-top:2rem}
h1,h2,h3{font-weight:400;line-height:1.15;margin:0}
h1{font-size:clamp(2rem,5vw,3.25rem);letter-spacing:-.01em}
h2{font-size:clamp(1.5rem,3.4vw,2.1rem);margin-bottom:.75rem}
h3{font-size:1.25rem}
p{margin:.55rem 0;max-width:46rem}
.mute{color:var(--ink-mute);font-size:.95rem}
a{color:var(--oxblood);text-underline-offset:.18em;text-decoration-thickness:1px}
a:hover{color:var(--oxblood-deep)}
a:focus-visible,video:focus-visible{outline:3px solid var(--oxblood);outline-offset:3px}
.play,.actions a{font-family:var(--sans);font-size:.9rem}
.play{display:inline-block;min-height:2.75rem;padding:.7rem 1.2rem;margin:.5rem 0;background:var(--oxblood);color:var(--paper);font-weight:600;text-decoration:none}
.play:hover{background:var(--oxblood-deep);color:var(--paper)}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr));gap:1rem}
figure{margin:0}
figcaption{font-family:var(--sans);font-size:.85rem;color:var(--ink-soft);padding-top:.35rem}
img,video{display:block;width:100%;height:auto}
video{background:var(--paper-2);aspect-ratio:3/2}
.phone{max-width:20rem}
.works{list-style:none;margin:0;padding:0}
.works li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);gap:.25rem 2rem;padding:1.1rem 0;border-top:1px solid var(--rule)}
.works p{margin:.2rem 0}
.status{font-family:var(--sans);font-size:.75rem;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-soft)}
.actions{display:flex;flex-wrap:wrap;gap:0 1.25rem}
.actions a{display:inline-block;padding:.5rem 0}
footer{padding-top:2rem;padding-bottom:2rem}
@media(max-width:46rem){.works li{grid-template-columns:minmax(0,1fr)}}
"""


def render_walk_review(plans: list[dict], walk: dict) -> str:
    """The page at <out>/walkaround/index.html; <out> sits one level below the site root."""
    def world(wid, view):
        return f"../../?world={e(wid)}&amp;view={view}"

    def shot(name, alt, caption, cls=""):
        attr = f' class="{cls}"' if cls else ""
        return (f'<figure{attr}><a href="{name}"><img src="{name}" alt="{e(alt)}" loading="lazy" decoding="async"></a>'
                f"<figcaption>{e(caption)}</figcaption></figure>")

    def film(name, caption):
        return (f'<figure><video controls playsinline preload="metadata" src="{name}" aria-label="{e(caption)}"></video>'
                f'<figcaption>{e(caption)}. <a href="{name}">Open the film</a></figcaption></figure>')

    rows = []
    for p in plans:
        i, r = p["id"], p["ref"]
        row = walk["rows"][i]
        date = f", {e(r['date'])}" if r["date"] else ""
        close = (f'<a href="{e(row["comparison"])}">Old and new, close up</a>') if "comparison" in row else ""
        rows.append(f"""<li id="{e(i)}">
<div><h3><cite>{e(r['title'])}</cite></h3><p class="mute">{e(r['artist'])}{date}</p></div>
<div><p class="status">{WALK_STATUS[row['status']]}</p><p>{e(row['observation'].strip())}</p>
<p class="actions"><a href="{world(i, 'walkaround')}">Open this viewpoint</a><a href="../{e(i)}/compare-front.jpg">Museum original beside render</a>{close}</p></div>
</li>""")
    skies = "".join(f'<li><a href="{e(s["file"])}">{e(s["label"].strip())}</a></li>' for s in walk["sheets"])
    skies = f'<h2>Horizon and overhead</h2>\n<ul>{skies}</ul>\n' if skies else ""
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f3ede1">
<title>Walking up close | Painting Worlds</title>
<style>{WALK_CSS}</style></head><body>
<header><h1>Walking up close</h1>
<p>{e(walk['method'])}</p>
<p><a class="play" href="{world('circus-sideshow', 'seller-profile')}">Walk to Seurat’s ticket seller</a></p>
<p><a href="../index.html">Review index</a> · <a href="#works">All {len(plans)} works</a></p></header>
<main>
<section>{skies}<h2>At the ticket window</h2>
<div class="pair">
{shot('seller-before.jpg', 'The ticket window before the repair', 'Before')}
{shot('seller-after.jpg', 'The ticket window after the repair', 'After')}
</div>
<p><a href="{world('circus-sideshow', 'ticket-window')}">Open at the ticket window</a></p></section>
<section><h2>Two walks</h2>
<div class="pair">
{film('counter-walk.mp4', 'Walk at the counter')}
{film('stage-walk.mp4', 'Walk at the stage')}
</div></section>
<section><h2>Phone check</h2>
{shot('phone.jpg', 'Emulated phone view', 'Emulated phone, not a real device', 'phone')}</section>
<section id="works"><h2>The works</h2>
<ul class="works">
{chr(10).join(rows)}
</ul></section>
</main>
<footer><p class="mute"><a href="review.json">Review data</a></p></footer>
</body></html>
"""


def missing_links(page: str, base: Path) -> list:
    """Local href/src targets of a generated page that are not files (playable links excluded)."""
    bad = []
    for ref in re.findall(r'(?:href|src)="([^"]+)"', page):
        if ref.startswith(("https://", "#", "../?world=", "../../?world=")):
            continue
        if not (base / ref.split("#", 1)[0]).is_file():
            bad.append(ref)
    return bad


def discover(evidence: Path) -> list[str]:
    ids = []
    for d in sorted(evidence.iterdir()):
        if d.is_dir() and ((d / "manifest.json").is_file() or (d / "capture" / "capture.json").is_file()):
            ids.append(d.name)
    return ids


# ---------------------------------------------------------------- writing

def sha(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def atomic_write(dest: Path, data: bytes | None = None, src: Path | None = None) -> str:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_symlink() or dest.is_dir():
        raise Fail(f"{dest}: refusing to replace a symlink or directory")
    want = hashlib.sha256(data).hexdigest() if data is not None else sha(src)
    if dest.is_file() and sha(dest) == want:
        return "same"
    fd, tmp = tempfile.mkstemp(prefix=".tmp-", dir=dest.parent)
    try:
        with os.fdopen(fd, "wb") as out:
            if data is not None:
                out.write(data)
            else:
                with open(src, "rb") as f:
                    shutil.copyfileobj(f, out, 1 << 20)
            out.flush()
            os.fsync(out.fileno())
        if sha(Path(tmp)) != want:
            raise Fail(f"{dest}: copy verification failed")
        os.replace(tmp, dest)
        tmp = ""
    finally:
        if tmp:
            try:
                os.unlink(tmp)
            except OSError:
                pass
    return "written"


def e(s) -> str:
    return html.escape(str(s), quote=True)


def https_or_empty(u: str) -> str:
    return u if re.match(r"^https://[^\s\"'<>]+$", u) else ""


CSS = """
:root{--bg:#f6f1e9;--ink:#2b2620;--mute:#6b6257;--line:#ddd3c4;--card:#fbf8f2;--link:#7a3b1d}
@media(prefers-color-scheme:dark){:root{--bg:#1f1c18;--ink:#eee6d8;--mute:#aca08f;--line:#3a352d;--card:#26221d;--link:#e7b184}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Georgia,'Iowan Old Style',serif}
a{color:var(--link);text-underline-offset:2px}a:focus-visible{outline:2px solid var(--link);outline-offset:2px}
header,main,footer{max-width:68rem;margin:0 auto;padding:0 1rem}
header{padding-top:1.5rem}h1{font-size:1.6rem;margin:0 0 .25rem}
p{margin:.4rem 0;max-width:46rem}.mute{color:var(--mute);font-size:.9rem}
table{width:100%;border-collapse:collapse;margin:1.25rem 0}
caption{text-align:left;color:var(--mute);font-size:.9rem;padding-bottom:.4rem}
th,td{text-align:left;vertical-align:top;padding:.7rem .6rem;border-top:1px solid var(--line)}
thead th{font-size:.8rem;text-transform:uppercase;letter-spacing:.05em;color:var(--mute);border-top:0}
td ul{margin:0;padding:0;list-style:none}td li{margin:.1rem 0}
.t{font-weight:bold}.enter{font-weight:bold}
footer{padding-bottom:2rem;color:var(--mute);font-size:.9rem}
@media(max-width:46rem){
 thead{position:absolute;left:-9999px}
 table,tbody,tr,td,th{display:block}
 tr{background:var(--card);border:1px solid var(--line);border-radius:6px;margin:0 0 .8rem;padding:.3rem .2rem}
 th,td{border:0;padding:.35rem .6rem}
 td[data-label]::before{content:attr(data-label);display:block;font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;color:var(--mute)}
 a{display:inline-block;padding:.15rem 0}
}
"""


def render_index(plans: list[dict], report: str | None, figure: bool = False, walkaround: bool = False) -> str:
    rows = []
    for p in plans:
        i, r = p["id"], p["ref"]
        date = f" ({e(r['date'])})" if r["date"] else ""
        rec = https_or_empty(r["record"])
        src = e(r["museum"] or "museum record")
        src_link = f'<a href="{e(rec)}">{src}</a>' if rec else src
        rights = f"<li>{e(r['rights'])}</li>" if r["rights"] else ""
        walks = "".join(
            f'<li><a href="{e(i)}/walks.mp4#t={w["start"]:.2f},{w["end"]:.2f}">{e(w["name"])}</a> '
            f'<span class="mute">{clock(w["start"])}–{clock(w["end"])}</span> '
            f'<a href="{e(i)}/{e(w["still"])}">end frame</a></li>' for w in p["walks"])
        anchor = f'<li><a href="{e(i)}/anchor-check.jpg">Anchor check</a></li>' if p["anchor"] else ""
        phone_kind = "emulated in desktop Chrome" if p["emulated"] else "real device"
        rows.append(f"""<tr>
<th scope="row" data-label="Work"><span class="t"><cite>{e(r['title'])}</cite></span><br>{e(r['artist'])}{date}</th>
<td data-label="Walk in"><a class="enter" href="../?world={e(i)}">Enter</a></td>
<td data-label="Original and render"><ul><li><a href="{e(i)}/compare-front.jpg">Original beside render</a></li><li><a href="{e(i)}/dir-front.jpg">Render, start view</a></li>{anchor}</ul></td>
<td data-label="Two walks"><ul>{walks}</ul></td>
<td data-label="Phone film"><ul><li><a href="{e(i)}/mobile.mp4">Phone film</a> <a href="{e(i)}/mobile-first.jpg">first frame</a></li><li class="mute">{e(p['phone'])}, {phone_kind}</li></ul></td>
<td data-label="Reference"><ul><li>{src_link}</li>{rights}</ul></td>
</tr>""")
    rep = f' <a href="{e(report)}">Jump report</a>.' if report else ""
    fig = (f' <a href="{FIGURE_DIR}/index.html">Walking around the figures</a>, old and revised views '
           'of three worlds, with a survey of the gallery.') if figure else ""
    walk = (f' <a href="{WALK_DIR}/index.html">Walking up close</a>: saved viewpoints, walk films '
            'and comparisons.') if walkaround else ""
    revs = ", ".join(sorted({p["revision"][:8] for p in plans}))
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Painting worlds: review index</title>
<style>{CSS}</style></head><body>
<header><h1>Painting worlds: review index</h1>
<p>Each row opens the playable world, shows the painting beside its render, plays the two recorded walks and a phone film.{rep}{fig}{walk}</p>
<p class="mute">Phone films are Chrome device emulation on a desktop (touch input, phone screen size), not a real phone. Reference images are the museums’ own public images, linked from each row.</p></header>
<main><table><caption>{len(plans)} works, in review order</caption>
<thead><tr><th scope="col">Work</th><th scope="col">Walk in</th><th scope="col">Original and render</th><th scope="col">Two walks</th><th scope="col">Phone film</th><th scope="col">Reference</th></tr></thead>
<tbody>
{chr(10).join(rows)}
</tbody></table></main>
<footer><p>Evidence revisions: {e(revs)}. Walk links jump to the recorded time inside one video.{rep}</p></footer>
</body></html>
"""


# ---------------------------------------------------------------- main

def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("worlds", nargs="*", help="world ids, in index order")
    ap.add_argument("--all", action="store_true", help="every evidence/<id> that has a manifest or capture record")
    ap.add_argument("--out", required=True, help="output directory (created if needed)")
    ap.add_argument("--expect", type=int, help="fail unless exactly this many worlds are published")
    ap.add_argument("--evidence", default=str(REPO / "evidence"), help="evidence root (read only)")
    ap.add_argument("--references", default=str(REPO / "references"))
    ap.add_argument("--jump-report", help="one verified report (.jpg/.png/.webp/.json) to copy and link")
    ap.add_argument("--figure-review", action="store_true",
                    help="also export evidence/figure-reconstruction/ and link it from the index (fails if any file is missing or empty)")
    ap.add_argument("--walkaround-review", action="store_true",
                    help="also build <out>/walkaround/ from evidence/walkaround/ and link it from the index")
    a = ap.parse_args(argv)

    evidence, refs = Path(a.evidence).resolve(), Path(a.references).resolve()
    out = Path(a.out).resolve()
    home = Path.home().resolve()
    if out == home or out in home.parents:
        sys.exit("refusing an output directory that is, or contains, the home directory")
    for guard in (evidence, refs):
        if out == guard or guard in out.parents or out in guard.parents:
            sys.exit(f"output directory overlaps source directory {guard}")
    if bool(a.worlds) == bool(a.all):
        sys.exit("give world ids or --all, not both or neither")
    if not evidence.is_dir():
        sys.exit(f"no evidence directory {evidence}")

    ids = discover(evidence) if a.all else a.worlds
    if len(set(ids)) != len(ids):
        sys.exit("duplicate world id in the request")
    if a.expect is not None and len(ids) != a.expect:
        sys.exit(f"expected {a.expect} worlds, got {len(ids)}")
    if not ids:
        sys.exit("no worlds selected")

    plans, errors = [], []
    for w in ids:
        try:
            plans.append(plan_world(evidence, refs, w))
        except Fail as ex:
            errors.append(str(ex))
        except Exception as ex:  # unexpected record shape: still loud, never skipped
            errors.append(f"{w}: unreadable evidence ({type(ex).__name__}: {ex})")
    figure = []
    if a.figure_review:
        if FIGURE_DIR in ids:
            errors.append(f"world id {FIGURE_DIR!r} collides with the figure review folder")
        figure = plan_figure_review(evidence, errors)
    walk = None
    if a.walkaround_review:
        if WALK_DIR in ids:
            errors.append(f"world id {WALK_DIR!r} collides with the walkaround review folder")
        walk = plan_walk_review(evidence, ids, errors)
    report = None
    if a.jump_report:
        rp = Path(a.jump_report).resolve()
        if rp.suffix.lower() not in REPORT_EXT or not rp.is_file() or rp.stat().st_size == 0:
            errors.append(f"jump report {rp} must be a non-empty .jpg/.png/.webp/.json file")
        else:
            report = rp
    if errors:
        print(f"NOT PUBLISHED: {len(errors)} problem(s); nothing was written", file=sys.stderr)
        for m in errors:
            print(f"  - {m}", file=sys.stderr)
        return 1

    counts = {"written": 0, "same": 0}
    for p in plans:
        dest = out / p["id"]
        for src, name in p["copies"]:
            counts[atomic_write(dest / name, src=src)] += 1
        counts[atomic_write(dest / "source-revision.txt", data=p["revision_text"].encode())] += 1
    report_href = None
    if report:
        report_href = "jump-report" + report.suffix.lower()
        counts[atomic_write(out / report_href, src=report)] += 1

    for src, name in figure:
        counts[atomic_write(out / FIGURE_DIR / name, src=src)] += 1

    page = render_index(plans, report_href, bool(figure), bool(walk))
    if walk:
        folder = out / WALK_DIR
        for src, name in walk["copies"]:
            counts[atomic_write(folder / name, src=src)] += 1
        walk_page = render_walk_review(plans, walk)
        # the walkaround page links back to the index, which is written last
        bad = [r for r in missing_links(walk_page, folder) if r != "../index.html"]
        if bad:
            print(f"walkaround links have no file: {', '.join(bad)}", file=sys.stderr)
            return 1
        counts[atomic_write(folder / "index.html", data=walk_page.encode("utf-8"))] += 1
    # every link in the index must resolve to a copied file (or the playable world)
    bad = missing_links(page, out)
    if bad:
        print(f"index links have no file: {', '.join(bad)}", file=sys.stderr)
        return 1
    counts[atomic_write(out / "index.html", data=page.encode("utf-8"))] += 1
    extra = f" and the figure review ({len(figure)} files)" if figure else ""
    if walk:
        extra += f" and the walkaround review ({len(walk['copies'])} files)"
    print(f"published {len(plans)} worlds{extra} to {out}: {counts['written']} files written, {counts['same']} unchanged")
    return 0


if __name__ == "__main__":
    sys.exit(main())
