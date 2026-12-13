#!/usr/bin/env python3
"""Build the National Gallery of Art 100-painting collection (stdlib + Pillow).

Usage:
  python3 tools/collection_100.py --raw /tmp/painting-worlds-45/nga --out OUT_DIR [--jobs 3]
  python3 tools/collection_100.py --raw /tmp/painting-worlds-45/nga --metadata-only

Inputs (RAW dir): objects.csv(.gz) and published_images.csv(.gz) from
NationalGalleryOfArt/opendata at the COMMIT pinned in tools/build_nga_index.py.
Validated against public/studio-search/nga-paintings.json (title, artist, uuid).

Outputs under OUT_DIR only (nothing is published):
  art/nga-<objectid>/original.jpg   primary JPEG, unaltered bytes from api.nga.gov
  art/nga-<objectid>/thumb.webp     full frame, 448px long side, quality 82
  collection.json                   plain array, ordered by group, written only when all 100 succeed

Exit status: 0 success, 1 validation/fetch/verification failure, 2 usage error.
"""
import argparse
import collections
import csv
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(REPO, "public", "studio-search", "nga-paintings.json")
BUILD_TOOL = os.path.join(REPO, "tools", "build_nga_index.py")
IIIF = "https://api.nga.gov/iiif/%s/full/%s/0/default.jpg"
SIZES = ["!1440,1440", "!1600,1600", "!1200,1200"]  # primary first, then fallbacks
ATTEMPTS = 3
MAX_JOBS = 3
THUMB_SIDE = 448
THUMB_QUALITY = 82
EXPECTED = 100

ORDER = collections.OrderedDict([
    ("garden", [52178, 52189, 52198, 46627, 61371, 72138, 110067, 103172, 52195, 52205]),
    ("seine", [61374, 52186, 52187, 52188, 46655, 46652, 46653, 39759, 66404, 52203]),
    ("streets", [52202, 46673, 30115, 52199, 52375, 52446, 53595, 89681, 54132, 135093]),
    ("woods", [61253, 46690, 1219, 1149, 46584, 46585, 56571, 74993, 53138, 30231]),
    ("hills", [50727, 71025, 71503, 82648, 50299, 127219, 73436, 130555, 74990, 56570]),
    ("coast", [66425, 46485, 66408, 53125, 50729, 126131, 126132, 61361, 52261, 82649]),
    ("canals", [46657, 117, 1224, 46089, 119184, 53579, 130890, 130891, 71554, 61360]),
    ("evening", [46523, 61377, 1225, 71369, 54127, 50281, 47184, 106339, 98647, 45872]),
    ("country", [1146, 1147, 62641, 52221, 54129, 66406, 66429, 56572, 116570, 46005]),
    ("water", [30228, 61383, 52244, 62640, 52166, 52160, 46689, 66436, 61379, 43430]),
])


def log(msg):
    print(msg, file=sys.stderr, flush=True)


def pinned_commit():
    with open(BUILD_TOOL, encoding="utf-8") as f:
        m = re.search(r'^COMMIT = "([0-9a-f]{40})"', f.read(), re.M)
    if not m:
        raise SystemExit("pinned COMMIT not found in %s" % BUILD_TOOL)
    return m.group(1)


def norm(s):
    return " ".join((s or "").split())


def iter_csv(raw, name):
    """Yield DictReader rows from RAW/name.csv.gz (preferred) or RAW/name.csv."""
    for fname, opener in ((name + ".csv.gz", gzip.open), (name + ".csv", open)):
        path = os.path.join(raw, fname)
        if os.path.exists(path):
            with opener(path, "rt", encoding="utf-8", newline="") as f:
                for row in csv.DictReader(f):
                    yield row
            return
    raise SystemExit("missing %s.csv(.gz) in %s" % (name, raw))


def load_index():
    with open(INDEX, encoding="utf-8") as f:
        doc = json.load(f)
    fields = doc["fields"]
    out = {}
    for row in doc["rows"]:
        rec = dict(zip(fields, row))
        out[str(rec["objectid"])] = rec
    return out


def load_objects(raw, wanted):
    found = {}
    for r in iter_csv(raw, "objects"):
        oid = r["objectid"]
        if oid in wanted:
            if oid in found:
                raise SystemExit("duplicate objectid %s in objects csv" % oid)
            found[oid] = r
    return found


def load_primary_uuids(raw, wanted):
    uuids = collections.defaultdict(set)
    for r in iter_csv(raw, "published_images"):
        oid = r["depictstmsobjectid"]
        if oid not in wanted or r["viewtype"] != "primary" or r["openaccess"] != "1":
            continue
        if r["iiifurl"].startswith("https://api.nga.gov/iiif/"):
            uuids[oid].add(r["iiifurl"].rsplit("/", 1)[1])
    return uuids


def build_plan(raw):
    ids = [oid for oids in ORDER.values() for oid in oids]
    if len(ids) != EXPECTED or len(set(ids)) != EXPECTED:
        raise SystemExit("ORDER must hold %d unique objectids" % EXPECTED)
    wanted = {str(i) for i in ids}
    index = load_index()
    objects = load_objects(raw, wanted)
    uuids = load_primary_uuids(raw, wanted)
    plan, problems = [], []
    for group, oids in ORDER.items():
        for oid in oids:
            key = str(oid)
            tag = "nga-%s" % key
            idx = index.get(key)
            obj = objects.get(key)
            if idx is None:
                problems.append((tag, "not in pinned public/studio-search/nga-paintings.json"))
                continue
            if obj is None:
                problems.append((tag, "not in objects csv"))
                continue
            if obj["classification"] != "Painting":
                problems.append((tag, "classification is %r, not Painting" % obj["classification"]))
                continue
            if obj.get("isvirtual") == "1":
                problems.append((tag, "isvirtual=1"))
                continue
            if norm(obj["title"]) != idx["title"]:
                problems.append((tag, "title differs from index"))
                continue
            if norm(obj["attribution"]) != idx["artist"]:
                problems.append((tag, "artist differs from index"))
                continue
            if idx["iiifuuid"] not in uuids.get(key, set()):
                problems.append((tag, "no primary openaccess image row matches uuid %s" % idx["iiifuuid"]))
                continue
            uuid = idx["iiifuuid"]
            plan.append({
                "id": tag,
                "objectid": oid,
                "uuid": uuid,
                "group": group,
                "title": obj["title"],
                "artist": obj["attribution"],
                "date": obj.get("displaydate", ""),
                "medium": obj.get("medium", ""),
                "credit": obj.get("creditline", ""),
                "accession": obj.get("accessionnum", ""),
                "href": "https://www.nga.gov/collection/art-object-page.%s.html" % key,
                "imageURL": IIIF % (uuid, SIZES[0]),
            })
    return plan, problems


def tmp_in(dirname):
    fd, path = tempfile.mkstemp(dir=dirname, suffix=".part")
    os.close(fd)
    os.chmod(path, 0o644)
    return path


def check_jpeg(path):
    from PIL import Image
    with Image.open(path) as im:
        if im.format != "JPEG":
            raise ValueError("original is %s, not JPEG" % im.format)
        im.verify()
    with Image.open(path) as im:
        im.load()
        return im.size


def check_thumb(path):
    from PIL import Image
    with Image.open(path) as im:
        if im.format != "WEBP":
            raise ValueError("thumb is %s, not WEBP" % im.format)
        im.load()
        if max(im.size) != THUMB_SIDE:
            raise ValueError("thumb long side is %d" % max(im.size))


def fetch_original(item, dest):
    last = "no attempt"
    for size in SIZES:
        url = IIIF % (item["uuid"], size)
        for attempt in range(ATTEMPTS):
            tmp = tmp_in(os.path.dirname(dest))
            try:
                r = subprocess.run(["curl", "-fsSL", "--max-time", "35", "-o", tmp, url],
                                   capture_output=True, text=True)
                if r.returncode == 0:
                    check_jpeg(tmp)
                    os.replace(tmp, dest)
                    return url
                last = "curl exit %d for %s" % (r.returncode, size)
            except Exception as e:  # invalid or unreadable image
                last = "%s for %s" % (e, size)
            finally:
                if os.path.exists(tmp):
                    os.remove(tmp)
            time.sleep(2 ** attempt)
    raise RuntimeError("download failed: " + last)


def make_thumb(src, dest):
    from PIL import Image
    resample = getattr(Image, "Resampling", Image).LANCZOS
    with Image.open(src) as im:
        rgb = im.convert("RGB")
    w, h = rgb.size
    s = THUMB_SIDE / float(max(w, h))
    out = rgb.resize((max(1, round(w * s)), max(1, round(h * s))), resample)
    tmp = tmp_in(os.path.dirname(dest))
    try:
        out.save(tmp, format="WEBP", quality=THUMB_QUALITY)
        os.replace(tmp, dest)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_prior(out):
    """Previously written collection.json, used to keep the real imageURL on resume."""
    try:
        with open(os.path.join(out, "collection.json"), encoding="utf-8") as f:
            return {r["id"]: r for r in json.load(f)}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def process(item, out, prior):
    folder = os.path.join(out, "art", "nga-%d" % item["objectid"])
    os.makedirs(folder, exist_ok=True)
    orig = os.path.join(folder, "original.jpg")
    thumb = os.path.join(folder, "thumb.webp")
    url = item["imageURL"]

    size = None
    if os.path.exists(orig):
        try:
            size = check_jpeg(orig)  # resume: keep a valid original, no refetch
        except Exception:
            size = None
    if size is None:
        url = fetch_original(item, orig)
        size = check_jpeg(orig)
    sha = sha256_file(orig)
    if prior and prior.get("sha256") == sha and prior.get("imageURL"):
        url = prior["imageURL"]

    thumb_ok = False
    if os.path.exists(thumb):
        try:
            check_thumb(thumb)
            thumb_ok = True
        except Exception:
            thumb_ok = False
    if not thumb_ok:
        make_thumb(orig, thumb)
        check_thumb(thumb)

    return {
        "id": item["id"],
        "objectid": item["objectid"],
        "uuid": item["uuid"],
        "group": item["group"],
        "title": item["title"],
        "artist": item["artist"],
        "date": item["date"],
        "medium": item["medium"],
        "credit": item["credit"],
        "accession": item["accession"],
        "href": item["href"],
        "imageURL": url,
        "size": [size[0], size[1]],
        "sha256": sha,
        "bytes": os.path.getsize(orig),
        "openaccess": True,
    }


def write_json_atomic(path, data):
    tmp = tmp_in(os.path.dirname(path))
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
            f.write("\n")
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the NGA 100-painting collection.")
    ap.add_argument("--raw", default="/tmp/painting-worlds-45/nga", help="dir with objects/published_images csv(.gz)")
    ap.add_argument("--out", help="output dir (required unless --metadata-only)")
    ap.add_argument("--jobs", type=int, default=3, help="download workers, max %d" % MAX_JOBS)
    ap.add_argument("--metadata-only", action="store_true", help="validate source metadata only; write nothing")
    args = ap.parse_args(argv)
    csv.field_size_limit(1 << 30)

    log("pinned NGA opendata commit %s" % pinned_commit())
    plan, problems = build_plan(args.raw)
    for tag, why in problems:
        log("FAIL %s: %s" % (tag, why))
    if problems:
        log("%d of %d paintings failed source validation" % (len(problems), EXPECTED))
        return 1
    log("validated %d paintings against source and index" % len(plan))

    if args.metadata_only:
        counts = collections.Counter(item["group"] for item in plan)
        for group in ORDER:
            log("  %s: %d" % (group, counts[group]))
        return 0

    if not args.out:
        ap.error("--out is required unless --metadata-only")
    jobs = max(1, min(args.jobs, MAX_JOBS))
    out = args.out
    os.makedirs(os.path.join(out, "art"), exist_ok=True)
    prior = load_prior(out)

    results, failures = {}, []
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        futs = {pool.submit(process, item, out, prior.get(item["id"])): item for item in plan}
        done = 0
        for fut in as_completed(futs):
            item = futs[fut]
            done += 1
            try:
                results[item["id"]] = fut.result()
                log("[%d/%d] ok %s" % (done, len(plan), item["id"]))
            except Exception as e:
                failures.append((item["id"], str(e)))
                log("[%d/%d] FAIL %s: %s" % (done, len(plan), item["id"], e))

    if failures:
        log("%d missing; collection.json not written; rerun to resume" % len(failures))
        return 1

    records = [results[item["id"]] for item in plan]
    if len({r["id"] for r in records}) != len(records):
        log("FAIL duplicate ids")
        return 1
    if len({r["sha256"] for r in records}) != len(records):
        log("FAIL duplicate image hashes")
        return 1
    write_json_atomic(os.path.join(out, "collection.json"), records)
    log("wrote %d records to %s" % (len(records), os.path.join(out, "collection.json")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
