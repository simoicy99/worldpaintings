#!/usr/bin/env python3
"""Bake self-hosted depth (and optional salience) for NGA collection paintings.

Usage:
  python3 tools/bake_collection_depth.py http://localhost:4936 /tmp/x [--timeout 120]
                                         [--no-salience] [--channel chrome]

Input:
  /tmp/x/collection.json        JSON array of {"id": "nga-N", "sha256": "<hex>", ...}
  /tmp/x/art/nga-N/original.jpg source image (hash must match "sha256")

Output per image:
  /tmp/x/art/nga-N/depth.bin    8-byte header, then depth, then optional salience:
                                  uint16 LE depthWidth, depthHeight,
                                         salienceWidth, salienceHeight (zeros if absent)
                                  depth bytes   (w*h, row-major, uint8 0..255)
                                  salience bytes (sw*sh, uint8 0..255, optional)
Summary:
  /tmp/x/depth.json             JSON array of per-image records (id, sizes, hashes, success)

Pipeline: one headless Chrome, one page on the local Vite dev server at /__bake.html
(intercepted, blank), which imports /src/studio/depth.ts once and calls the repo's
estimateDepth() on each image served from disk at /__bake/<id>.jpg. Every other
network request is aborted, so only the local Vite server (and its model files) is used.
No uploads, no external services.

Resumable: a record is only trusted if the source hash, depth.bin hash, length, and
header all still match. Failures are recorded per image; the script exits 1 if any fail.
"""

import argparse
import base64
import hashlib
import json
import os
import re
import struct
import sys
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ID_RE = re.compile(r"^nga-\d+$")
SHA_RE = re.compile(r"^[0-9a-f]{64}$")
IMG_ROUTE_RE = re.compile(r"^(nga-\d+)\.jpg$")
HEADER = struct.Struct("<HHHH")
MAX_DIM = 65535
LOG_EVERY = 10

BAKE_HTML = """<!doctype html>
<meta charset="utf-8">
<title>bake</title>
<script type="module">
window.__bakeStatus = 'loading';
import('/src/studio/depth.ts').then(
  (m) => { window.__bakeEstimate = m.estimateDepth; window.__bakeStatus = 'ready'; },
  (e) => { window.__bakeStatus = 'error: ' + (e && e.message ? e.message : String(e)); }
);
</script>
"""

# Runs inside the page. Returns native-size uint8 arrays (clamped, rounded, base64).
ESTIMATE_JS = """async (arg) => {
  const { id, salience, timeoutMs } = arg;
  const work = (async () => {
    const img = new Image();
    img.src = '/__bake/' + id + '.jpg';
    await img.decode();
    const map = await window.__bakeEstimate(img, undefined, { saliency: salience });
    if (!map) throw new Error('estimateDepth returned null');
    const pack = (w, h, values) => {
      if (!(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0)) {
        throw new Error('bad dimensions ' + w + 'x' + h);
      }
      if (!values || values.length !== w * h) throw new Error('array length mismatch');
      const out = new Uint8Array(w * h);
      for (let i = 0; i < out.length; i++) {
        const v = values[i];
        if (!Number.isFinite(v)) throw new Error('non-finite value at ' + i);
        out[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
      }
      let s = '';
      for (let i = 0; i < out.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
      }
      return btoa(s);
    };
    const res = {
      dw: map.width, dh: map.height,
      depth: pack(map.width, map.height, map.values),
      sw: 0, sh: 0, sal: null,
    };
    if (map.saliency) {
      res.sw = map.saliency.width;
      res.sh = map.saliency.height;
      res.sal = pack(res.sw, res.sh, map.saliency.values);
    }
    return res;
  })();
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout after ' + timeoutMs + ' ms')), timeoutMs);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}"""

READY_JS = ("() => window.__bakeStatus === 'ready' || "
            "String(window.__bakeStatus).indexOf('error') === 0")


def log(msg: str) -> None:
    print(msg, flush=True)


def file_sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def expected_length(dw: int, dh: int, sw: int, sh: int) -> int:
    return HEADER.size + dw * dh + sw * sh


def load_collection(path: str) -> List[Dict[str, Any]]:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, list):
        raise SystemExit("collection.json must be a JSON array")
    seen = set()
    out = []
    for i, entry in enumerate(data):
        if not isinstance(entry, dict):
            raise SystemExit("collection entry %d is not an object" % i)
        eid = entry.get("id")
        sha = entry.get("sha256")
        if not isinstance(eid, str) or not ID_RE.match(eid):
            raise SystemExit("collection entry %d has invalid id %r" % (i, eid))
        if not isinstance(sha, str) or not SHA_RE.match(sha.lower()):
            raise SystemExit("%s has invalid sha256" % eid)
        if eid in seen:
            raise SystemExit("duplicate id %s" % eid)
        seen.add(eid)
        entry["sha256"] = sha.lower()
        out.append(entry)
    return out


def load_records(path: str) -> Dict[str, Dict[str, Any]]:
    if not os.path.exists(path):
        return {}
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, list):
            raise ValueError("not a list")
        return {r["id"]: r for r in data}
    except (ValueError, KeyError, TypeError) as exc:
        # Refuse to overwrite a summary we cannot read; completed work must not be lost.
        raise SystemExit("cannot parse %s (%s); move it aside and rerun" % (path, exc))


def write_summary(path: str, collection: List[Dict[str, Any]], records: Dict[str, Dict[str, Any]]) -> None:
    order = [e["id"] for e in collection]
    ordered = [records[i] for i in order if i in records]
    ordered += [r for i, r in records.items() if i not in set(order)]
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(ordered, f, indent=2)
        f.write("\n")
    os.replace(tmp, path)


def verify_existing(entry: Dict[str, Any], rec: Optional[Dict[str, Any]], art: str) -> bool:
    """True only if the source, depth.bin, header and length all still match the record."""
    if not rec or rec.get("success") is not True or rec.get("sha256") != entry["sha256"]:
        return False
    src = os.path.join(art, entry["id"], "original.jpg")
    bin_path = os.path.join(art, entry["id"], "depth.bin")
    try:
        if file_sha256(src) != entry["sha256"] or not os.path.isfile(bin_path):
            return False
        with open(bin_path, "rb") as f:
            blob = f.read()
    except OSError:
        return False
    if len(blob) < HEADER.size or len(blob) != rec.get("bytes"):
        return False
    if hashlib.sha256(blob).hexdigest() != rec.get("bin_sha256"):
        return False
    dw, dh, sw, sh = HEADER.unpack(blob[:HEADER.size])
    if [dw, dh] != rec.get("depth_size") or [sw, sh] != rec.get("salience_size"):
        return False
    if (sw == 0) != (sh == 0) or dw == 0 or dh == 0:
        return False
    return len(blob) == expected_length(dw, dh, sw, sh)


def bake_one(page: Any, entry: Dict[str, Any], art: str, salience: bool, timeout_s: float) -> Dict[str, Any]:
    eid = entry["id"]
    folder = os.path.join(art, eid)
    src = os.path.join(folder, "original.jpg")
    if file_sha256(src) != entry["sha256"]:
        raise ValueError("source sha256 does not match collection.json")

    raw = page.evaluate(ESTIMATE_JS, {
        "id": eid,
        "salience": salience,
        "timeoutMs": int(timeout_s * 1000),
    })

    dw, dh = int(raw["dw"]), int(raw["dh"])
    if not (0 < dw <= MAX_DIM and 0 < dh <= MAX_DIM):
        raise ValueError("depth dimensions out of range: %dx%d" % (dw, dh))
    depth = base64.b64decode(raw["depth"], validate=True)
    if len(depth) != dw * dh:
        raise ValueError("depth length %d != %d" % (len(depth), dw * dh))

    sw = sh = 0
    sal = b""
    if raw.get("sal") is not None:
        sw, sh = int(raw["sw"]), int(raw["sh"])
        if not (0 < sw <= MAX_DIM and 0 < sh <= MAX_DIM):
            raise ValueError("salience dimensions out of range: %dx%d" % (sw, sh))
        sal = base64.b64decode(raw["sal"], validate=True)
        if len(sal) != sw * sh:
            raise ValueError("salience length %d != %d" % (len(sal), sw * sh))

    blob = HEADER.pack(dw, dh, sw, sh) + depth + sal
    expected = expected_length(dw, dh, sw, sh)
    if len(blob) != expected:
        raise ValueError("assembled length %d != expected %d" % (len(blob), expected))

    out = os.path.join(folder, "depth.bin")
    tmp = out + ".tmp"
    with open(tmp, "wb") as f:
        f.write(blob)
    os.replace(tmp, out)
    if os.path.getsize(out) != expected:
        raise ValueError("written file size mismatch")

    return {
        "id": eid,
        "sha256": entry["sha256"],
        "success": True,
        "error": None,
        "depth_size": [dw, dh],
        "salience_size": [sw, sh],
        "bytes": expected,
        "bin_sha256": hashlib.sha256(blob).hexdigest(),
    }


def make_router(origin: str, art: str):
    origin_parts = urlparse(origin)

    def route(r: Any) -> None:
        u = urlparse(r.request.url)
        if u.scheme in ("data", "blob"):
            r.continue_()
            return
        if (u.scheme, u.netloc) != (origin_parts.scheme, origin_parts.netloc):
            r.abort("blockedbyclient")
            return
        if u.path == "/__bake.html":
            r.fulfill(status=200, content_type="text/html", body=BAKE_HTML)
            return
        if u.path.startswith("/__bake/"):
            m = IMG_ROUTE_RE.match(u.path[len("/__bake/"):])
            src = os.path.join(art, m.group(1), "original.jpg") if m else ""
            if not m or not os.path.isfile(src):
                r.fulfill(status=404, body="")
                return
            with open(src, "rb") as f:
                r.fulfill(status=200, content_type="image/jpeg", body=f.read())
            return
        r.continue_()

    return route


def open_bake_page(context: Any, origin: str, timeout_s: float) -> Any:
    page = context.new_page()
    page.goto(origin + "/__bake.html", wait_until="load", timeout=timeout_s * 1000)
    page.wait_for_function(READY_JS, timeout=timeout_s * 1000)
    status = page.evaluate("() => window.__bakeStatus")
    if status != "ready":
        page.close()
        raise RuntimeError("depth module failed to load: %s" % status)
    return page


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Bake depth/salience for NGA paintings.")
    ap.add_argument("base_url", help="local Vite origin, e.g. http://localhost:4936")
    ap.add_argument("out_dir", help="directory holding collection.json and art/")
    ap.add_argument("--timeout", type=float, default=120.0, help="seconds per image (default 120)")
    ap.add_argument("--no-salience", action="store_true", help="skip the salience model")
    ap.add_argument("--channel", default="chrome", help="Playwright browser channel (default chrome)")
    args = ap.parse_args(argv)

    base = urlparse(args.base_url)
    if base.scheme != "http" or base.hostname not in ("localhost", "127.0.0.1"):
        ap.error("base_url must be http://localhost or http://127.0.0.1 (local Vite only)")
    origin = "%s://%s" % (base.scheme, base.netloc)

    out_dir = os.path.abspath(args.out_dir)
    art = os.path.join(out_dir, "art")
    summary_path = os.path.join(out_dir, "depth.json")
    collection = load_collection(os.path.join(out_dir, "collection.json"))
    records = load_records(summary_path)

    pending = []
    skipped = 0
    for entry in collection:
        if verify_existing(entry, records.get(entry["id"]), art):
            skipped += 1
        else:
            pending.append(entry)
    log("%d images: %d verified, %d to bake" % (len(collection), skipped, len(pending)))
    if not pending:
        write_summary(summary_path, collection, records)
        log("nothing to do")
        return 0

    failures: List[str] = []
    processed = 0
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=args.channel, headless=True)
        context = None
        try:
            context = browser.new_context(service_workers="block")
            context.route("**/*", make_router(origin, art))
            page = open_bake_page(context, origin, args.timeout)
            for entry in pending:
                eid = entry["id"]
                try:
                    if page.is_closed():
                        page = open_bake_page(context, origin, args.timeout)
                    rec = bake_one(page, entry, art, not args.no_salience, args.timeout)
                except Exception as exc:  # per-image isolation; page stays for the rest
                    rec = {"id": eid, "sha256": entry["sha256"], "success": False,
                           "error": str(exc)}
                    failures.append(eid)
                    log("FAIL %s: %s" % (eid, exc))
                records[eid] = rec
                processed += 1
                write_summary(summary_path, collection, records)
                if processed % LOG_EVERY == 0 or processed == len(pending):
                    log("progress %d/%d (failed so far %d)" % (processed, len(pending), len(failures)))
        finally:
            if context is not None:
                context.close()
            browser.close()

    ok = len(collection) - len([e for e in collection if records.get(e["id"], {}).get("success") is not True])
    log("done: %d ok, %d failed; summary %s" % (ok, len(failures), summary_path))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
