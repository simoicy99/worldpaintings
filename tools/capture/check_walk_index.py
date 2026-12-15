#!/usr/bin/env python3
"""Check the walk index and its reverse-view deep links against a running build.

Usage:
    python3 tools/capture/check_walk_index.py BASE_URL OUT_DIR [ID ...] [--index-only]

BASE_URL is the site root, such as http://localhost:5173. Optional IDs limit the
reverse-view routes to those works. The expected figure walk count is the number
of entries in src/views-reverse.json, and their ids must match the figure walks
in data.json. Results go to OUT_DIR/walk-index-report.json, with index-desktop.png
and index-phone.png. Needs Python 3.9+ and playwright, and runs the installed Google
Chrome (channel chrome) headless, so no Chromium download is needed. Route checks use a
640x460 viewport at device scale 1, and their Space jumps run on the Playwright clock.
Exits 1 when any check fails.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set
from urllib.parse import parse_qs, urljoin, urlsplit

from playwright.sync_api import Browser, Page, sync_playwright

REPO = Path(__file__).resolve().parents[2]
DATA_PATH = REPO / "public" / "review" / "all" / "data.json"
REVERSE_PATH = REPO / "src" / "views-reverse.json"
INDEX_PATH = "/review/all/index.html"
EXPECTED_WORKS = 145
POSITION_TOLERANCE = 0.02
ANGLE_TOLERANCE = 1.0
JUMP_STEP_MS = 35
JUMP_MAX_MS = 6000
LAUNCH_ARGS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
ROUTE_VIEWPORT = {"width": 640, "height": 460}
GRAPHICS_ERROR = re.compile(r"shader|glsl|webgl", re.IGNORECASE)
RESOURCE_ERROR = "Failed to load resource"
NO_MATCH_QUERY = "zz-no-such-work"

VIEWPORTS = [
    {"name": "desktop", "viewport": {"width": 1200, "height": 800}, "is_mobile": False, "has_touch": False},
    {"name": "phone", "viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True},
]

LOADED_JS = "(() => { const r = window.__paintingReview; return !!r && (r.loaded || r.status === 'error'); })()"
READ_JS = "() => window.__paintingReview.read()"
JUMP_JS = "() => window.__paintingReview.read().jump"
STATUS_JS = "() => document.getElementById('statusLine').textContent"
VISIBLE_JS = "() => Array.from(document.querySelectorAll('#works > li.work')).filter((c) => !c.hidden).map((c) => c.id)"
CARD_STATE_JS = """() => {
  const cards = Array.from(document.querySelectorAll('#works > li.work'));
  const images = Array.from(document.querySelectorAll('#works img'));
  const de = document.documentElement;
  return {
    total: cards.length,
    visible: cards.filter((c) => !c.hidden).length,
    images: images.length,
    brokenImages: images.filter((i) => i.naturalWidth === 0).map((i) => i.getAttribute('src')),
    overflowPx: de.scrollWidth - de.clientWidth,
    status: document.getElementById('statusLine').textContent,
  };
}"""
LINKS_JS = """() => Array.from(document.querySelectorAll('#works > li.work')).map((card) => ({
  id: card.id,
  links: Array.from(card.querySelectorAll('a')).map((a) => ({ text: a.textContent, href: a.href })),
}))"""


def fold(text: str) -> str:
    """Matches the index search: lower case with combining marks removed."""
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(ch for ch in decomposed if not 0x0300 <= ord(ch) <= 0x036F)


def wrap_degrees(value: float) -> float:
    return (value + 180.0) % 360.0 - 180.0


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


class ErrorLog:
    """Collects page errors, console errors and crashes for one page."""

    def __init__(self, page: Page) -> None:
        self.errors: List[str] = []
        page.on("pageerror", lambda exc: self.errors.append(str(exc)))
        page.on("console", self.on_console)
        page.on("crash", lambda _page: self.errors.append("page crashed"))

    def on_console(self, message: Any) -> None:
        if message.type == "error":
            self.errors.append(message.text)

    def graphics(self) -> List[str]:
        return [e for e in self.errors if GRAPHICS_ERROR.search(e)]

    def unexpected(self) -> List[str]:
        return [e for e in self.errors if not e.startswith(RESOURCE_ERROR)]


def scroll_through(page: Page) -> None:
    """Scrolls the index so lazy images load, waits for them, then returns to the top."""
    height = int(page.evaluate("document.documentElement.scrollHeight"))
    for top in range(0, height + 600, 600):
        page.evaluate("(top) => window.scrollTo(0, top)", top)
        page.wait_for_timeout(15)
    page.wait_for_function(
        "Array.from(document.querySelectorAll('#works img')).every((img) => img.complete)",
        timeout=60000,
    )
    page.evaluate("window.scrollTo(0, 0)")


def visible_ids(page: Page) -> List[str]:
    return list(page.evaluate(VISIBLE_JS))


def expected_links(index_url: str, rec: Dict[str, Any]) -> Set[str]:
    wanted = {urljoin(index_url, rec.get("scene") or "")}
    if rec.get("figure") and rec.get("reverse"):
        wanted.add(urljoin(index_url, rec["reverse"]))
    if str(rec.get("record") or "").startswith("https://"):
        wanted.add(rec["record"])
    return wanted


def audit_cards(cards: List[Dict[str, Any]], index_url: str, records: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    problems: List[str] = []
    card_ids = [card["id"] for card in cards]
    if sorted(card_ids) != sorted(records):
        problems.append(f"{len(card_ids)} cards do not match {len(records)} data ids")
    deep_actual: Set[str] = set()
    deep_expected: Set[str] = set()
    for card in cards:
        rec = records.get(card["id"])
        if rec is None:
            continue
        hrefs = [link["href"] for link in card["links"]]
        wanted = expected_links(index_url, rec)
        for href in sorted(wanted - set(hrefs)):
            problems.append(f"{card['id']} is missing link {href}")
        for href in sorted(set(hrefs) - wanted):
            problems.append(f"{card['id']} has unexpected link {href}")
        deep_expected.update(h for h in wanted if "world" in parse_qs(urlsplit(h).query))
        for href in hrefs:
            query = parse_qs(urlsplit(href).query)
            if "world" not in query:
                continue
            deep_actual.add(href)
            world = query["world"][0]
            if world not in records:
                problems.append(f"{card['id']} links to unknown id {world}")
            elif world != card["id"]:
                problems.append(f"{card['id']} links to the walk for {world}")
            if "view" in query and query["view"] != ["reverse"]:
                problems.append(f"{card['id']} has an unexpected view {query['view']}")
    for href in sorted(deep_expected - deep_actual):
        problems.append(f"deep link not on the index {href}")
    for href in sorted(deep_actual - deep_expected):
        problems.append(f"deep link not expected {href}")
    return {
        "cards": len(cards),
        "unique_deep_links": len(deep_actual),
        "expected_unique_deep_links": len(deep_expected),
        "deep_links_match": deep_actual == deep_expected,
        "problems": problems,
    }


def check_index(browser: Browser, index_url: str, spec: Dict[str, Any], exp: Dict[str, Any], out_dir: Path) -> Dict[str, Any]:
    name = spec["name"]
    failures: List[str] = []
    checks: Dict[str, Any] = {"viewport": spec["viewport"]}
    context = browser.new_context(
        viewport=spec["viewport"], is_mobile=spec["is_mobile"], has_touch=spec["has_touch"]
    )
    page = context.new_page()
    log = ErrorLog(page)
    try:
        page.goto(index_url, wait_until="load", timeout=60000)
        page.wait_for_function(
            "document.getElementById('statusLine').textContent.indexOf('Loading') === -1",
            timeout=30000,
        )
        scroll_through(page)
        state = page.evaluate(CARD_STATE_JS)
        checks["status"] = state["status"]
        checks["cards"] = state["total"]
        checks["visible_at_load"] = state["visible"]
        checks["images"] = state["images"]
        checks["broken_images"] = len(state["brokenImages"])
        checks["broken_image_urls"] = sorted({src for src in state["brokenImages"] if src})
        checks["overflow_px"] = state["overflowPx"]
        if state["total"] != exp["total"] or state["visible"] != exp["total"]:
            failures.append(f"loaded {state['visible']} of {state['total']} works, expected {exp['total']}")
        if state["overflowPx"] > 1:
            failures.append(f"horizontal overflow of {state['overflowPx']}px")
        if state["brokenImages"]:
            failures.append(f"{len(state['brokenImages'])} broken image URLs")
        page.screenshot(path=str(out_dir / f"index-{name}.png"))

        page.check("#figure")
        figures = visible_ids(page)
        checks["figure_walks"] = {"visible": len(figures), "status": page.evaluate(STATUS_JS)}
        if len(figures) != exp["figure_count"] or set(figures) != exp["figure_ids"]:
            failures.append(f"figure filter shows {len(figures)} works, expected {exp['figure_count']}")
        page.uncheck("#figure")

        page.fill("#q", exp["query"])
        found = visible_ids(page)
        checks["search"] = {"query": exp["query"], "visible": len(found)}
        if sorted(found) != exp["query_ids"]:
            failures.append(f"search for {exp['query']!r} shows {len(found)} works, expected {len(exp['query_ids'])}")

        page.fill("#q", NO_MATCH_QUERY)
        none = visible_ids(page)
        no_match_status = page.evaluate(STATUS_JS)
        checks["no_match"] = {"visible": len(none), "status": no_match_status}
        if none or "No works match" not in no_match_status:
            failures.append("a search with no match still shows works")

        page.click("#reset")
        after = visible_ids(page)
        checks["after_reset_visible"] = len(after)
        if len(after) != exp["total"] or page.is_checked("#figure") or page.input_value("#q") != "":
            failures.append("reset did not restore the full index")

        audit = audit_cards(page.evaluate(LINKS_JS), index_url, exp["by_id"])
        checks["deep_links"] = {k: audit[k] for k in ("cards", "unique_deep_links", "expected_unique_deep_links", "deep_links_match")}
        failures.extend(audit["problems"])

        unexpected = log.unexpected()
        checks["errors"] = unexpected
        if unexpected:
            failures.append(f"{len(unexpected)} browser errors on the index")
    except Exception as exc:
        failures.append(f"index check stopped {exc}")
    finally:
        page.close()
        context.close()
    return {"name": name, "checks": checks, "failures": failures}


def pose_problems(reading: Dict[str, Any], recorded: Dict[str, Any]) -> List[str]:
    problems: List[str] = []
    for axis, got, want in zip("xyz", reading["position"], recorded["position"]):
        if abs(got - want) > POSITION_TOLERANCE:
            problems.append(f"position {axis} {got} differs from recorded {want}")
    yaw = wrap_degrees(reading["yaw"] - recorded["yaw"])
    if abs(yaw) > ANGLE_TOLERANCE:
        problems.append(f"yaw {reading['yaw']} differs from recorded {recorded['yaw']}")
    pitch = reading["pitch"] - recorded["pitch"]
    if abs(pitch) > ANGLE_TOLERANCE:
        problems.append(f"pitch {reading['pitch']} differs from recorded {recorded['pitch']}")
    return problems


def pause_clock(page: Page) -> None:
    """Pause a minute ahead of the current fake time, so nothing moves until clock.run_for."""
    now_ms = page.evaluate("() => Date.now()")
    page.clock.pause_at(datetime.fromtimestamp(now_ms / 1000 + 60, tz=timezone.utc))
    page.clock.run_for(64)


def jump_check(page: Page) -> Dict[str, Any]:
    """Press Space, then advance the paused clock in fixed steps until the walker lands or time runs out."""
    before = page.evaluate(JUMP_JS)
    problems: List[str] = []
    page.keyboard.press("Space")
    airborne = False
    landed = False
    peak = 0.0
    elapsed = 0
    while elapsed < JUMP_MAX_MS:
        page.clock.run_for(JUMP_STEP_MS)
        elapsed += JUMP_STEP_MS
        jump = page.evaluate(JUMP_JS)
        if not jump["grounded"]:
            airborne = True
            peak = max(peak, jump["offset"])
        elif airborne:
            landed = True
            break
    final = page.evaluate(JUMP_JS)
    if not airborne:
        problems.append("Space did not start a jump")
    elif not landed:
        problems.append("the walker did not land in time")
    if final["jumps"] <= before["jumps"]:
        problems.append("the jump counter did not change")
    if abs(final["offset"]) > 0.01:
        problems.append(f"the walker did not settle, offset {final['offset']}")
    return {
        "airborne": airborne,
        "landed": landed,
        "peak_offset": round(peak, 4),
        "jumps_before": before["jumps"],
        "jumps_after": final["jumps"],
        "final_offset": final["offset"],
        "problems": problems,
    }


def check_route(browser: Browser, route_url: str, recorded: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    failures: List[str] = []
    checks: Dict[str, Any] = {"url": route_url, "pose_checked": recorded is not None}
    context = browser.new_context(viewport=ROUTE_VIEWPORT, device_scale_factor=1)
    page = context.new_page()
    log = ErrorLog(page)
    try:
        # The clock is installed before navigation. It is paused once the route reports loaded,
        # because waiting on a paused clock during navigation can hang.
        page.clock.install()
        page.goto(route_url, wait_until="load", timeout=60000)
        page.wait_for_function(LOADED_JS, timeout=120000)
        pause_clock(page)
        reading = page.evaluate(READ_JS)
        checks["status"] = reading["status"]
        if reading["status"] != "ready":
            failures.append(f"status {reading['status']} {reading.get('error') or ''}".strip())
        else:
            checks["pose"] = {"position": reading["position"], "yaw": reading["yaw"], "pitch": reading["pitch"]}
            if recorded is not None:
                failures.extend(pose_problems(reading, recorded))
            ground = reading.get("ground") or {}
            checks["ground"] = ground
            if ground.get("y") is None or not ground.get("canStand"):
                failures.append("the walker is not on a standable cell")
            jump = jump_check(page)
            failures.extend(jump.pop("problems"))
            checks["jump"] = jump
    except Exception as exc:
        failures.append(f"route stopped {exc}")
    finally:
        checks["errors"] = list(log.errors)
        if log.errors:
            failures.append(f"{len(log.errors)} browser errors")
        if log.graphics():
            failures.append(f"{len(log.graphics())} shader or WebGL errors")
        page.close()
        context.close()
    return {"checks": checks, "failures": failures}


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Check the walk index and reverse-view routes.")
    parser.add_argument("base_url")
    parser.add_argument("out_dir")
    parser.add_argument("ids", nargs="*", help="reverse-view work IDs to open (default all)")
    parser.add_argument("--index-only", action="store_true", help="skip the reverse-view routes")
    args = parser.parse_args(argv)
    if args.index_only and args.ids:
        parser.error("IDs cannot be combined with --index-only")

    records = read_json(DATA_PATH)
    recorded = read_json(REVERSE_PATH)
    by_id = {rec["id"]: rec for rec in records}
    figure_ids = {rec["id"] for rec in records if rec.get("figure")}
    reverse_ids = [rec["id"] for rec in records if rec.get("reverse")]
    unknown = [rid for rid in args.ids if rid not in reverse_ids]
    if unknown:
        parser.error("not a reverse-view work " + ", ".join(unknown))
    routes = args.ids or reverse_ids

    query = records[0]["title"]
    folded_query = fold(query).strip()
    exp = {
        "total": len(records),
        "by_id": by_id,
        "figure_ids": figure_ids,
        "figure_count": len(recorded),
        "query": query,
        "query_ids": sorted(
            rec["id"]
            for rec in records
            if folded_query in fold(f"{rec.get('title') or ''} {rec.get('artist') or ''}")
        ),
    }

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    base = args.base_url.rstrip("/")
    index_url = base + INDEX_PATH
    report: Dict[str, Any] = {
        "generated": datetime.now().isoformat(timespec="seconds"),
        "base_url": base,
        "expected": {"works": EXPECTED_WORKS, "figure_walks": len(recorded), "reverse_links": len(reverse_ids)},
        "data_counts": {"works": len(records), "unique_ids": len(by_id), "figure_walks": len(figure_ids)},
        "failures": [],
        "index": [],
        "routes": [],
    }
    failures: List[str] = report["failures"]
    if len(by_id) != len(records):
        failures.append("data.json has duplicate ids")
    if len(records) != EXPECTED_WORKS:
        failures.append(f"data.json lists {len(records)} works, expected {EXPECTED_WORKS}")
    recorded_ids = set(recorded)
    missing_ids = sorted(figure_ids - recorded_ids)
    extra_ids = sorted(recorded_ids - figure_ids)
    if missing_ids or extra_ids:
        failures.append(
            f"views-reverse.json has {len(recorded_ids)} ids, data.json lists {len(figure_ids)} figure walks, "
            f"missing {missing_ids or 'none'}, extra {extra_ids or 'none'}"
        )

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome", headless=True, args=LAUNCH_ARGS)
            try:
                for spec in VIEWPORTS:
                    result = check_index(browser, index_url, spec, exp, out_dir)
                    report["index"].append(result)
                    failures.extend(f"index {spec['name']} {msg}" for msg in result["failures"])
                if not args.index_only:
                    for rid in routes:
                        rec = by_id[rid]
                        reverse_url = urljoin(index_url, rec["reverse"])
                        route_url = reverse_url + ("&" if "?" in reverse_url else "?") + "review=1"
                        result = check_route(browser, route_url, recorded.get(rid))
                        result["id"] = rid
                        report["routes"].append(result)
                        failures.extend(f"route {rid} {msg}" for msg in result["failures"])
            finally:
                browser.close()
    except Exception as exc:
        failures.append(f"run stopped {exc}")

    report["passed"] = not failures
    report_path = out_dir / "walk-index-report.json"
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for msg in failures:
        print(f"FAIL {msg}")
    status = "PASS" if not failures else "FAIL"
    print(f"{status} {len(report['index'])} index views, {len(report['routes'])} reverse routes, {len(failures)} failures")
    print(f"report {report_path}")
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
