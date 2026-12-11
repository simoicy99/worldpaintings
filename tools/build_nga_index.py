#!/usr/bin/env python3 -I
"""Build the lazy NGA title/artist search shards (stdlib only).

Usage: python3 -I tools/build_nga_index.py [RAW_DIR] [OUT_DIR]
  RAW_DIR default /tmp/painting-worlds-45/nga (objects.csv, published_images.csv
  are downloaded there from the pinned commit if missing).
  OUT_DIR default public/studio-search
Source: NationalGalleryOfArt/opendata (CC0), pinned to COMMIT below.
Keeps only rows whose primary image is flagged openaccess=1 and has usable
size, with title + artist present. Paintings and drawings/prints go in
separate shards so the common case loads the smallest file.
"""
import csv, json, os, sys, urllib.request

COMMIT = "e7baa332e7e5bef08922101828ca07416694c627"
RAW = "https://raw.githubusercontent.com/NationalGalleryOfArt/opendata/%s/data/%%s.csv" % COMMIT
SHARDS = {  # shard file -> classifications
    "nga-paintings": ["Painting"],
    "nga-drawings": ["Drawing"],
    "nga-prints": ["Print"],
}
MIN_SIDE = 700  # px; skip tiny/thumbnail-grade masters

def fetch(raw_dir, name):
    path = os.path.join(raw_dir, name + ".csv")
    if not os.path.exists(path):
        os.makedirs(raw_dir, exist_ok=True)
        urllib.request.urlretrieve(RAW % name, path)
    return path

def main():
    raw_dir = sys.argv[1] if len(sys.argv) > 1 else "/tmp/painting-worlds-45/nga"
    out_dir = sys.argv[2] if len(sys.argv) > 2 else "public/studio-search"
    csv.field_size_limit(1 << 30)
    images = {}
    with open(fetch(raw_dir, "published_images"), encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if r["viewtype"] != "primary" or r["openaccess"] != "1" or not r["depictstmsobjectid"]:
                continue
            try:
                w, h = int(r["width"]), int(r["height"])
            except ValueError:
                continue
            if min(w, h) < MIN_SIDE or not r["iiifurl"].startswith("https://api.nga.gov/iiif/"):
                continue
            images[r["depictstmsobjectid"]] = r["iiifurl"].rsplit("/", 1)[1]
    by_class = {c: k for k, cs in SHARDS.items() for c in cs}
    rows = {k: [] for k in SHARDS}
    with open(fetch(raw_dir, "objects"), encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            shard = by_class.get(r["classification"])
            uuid = images.get(r["objectid"])
            title = " ".join(r["title"].split())
            artist = " ".join(r["attribution"].split())
            if not shard or not uuid or not title or not artist or r["isvirtual"] == "1":
                continue
            year = r["beginyear"] if r["beginyear"].lstrip("-").isdigit() else ""
            rows[shard].append([int(r["objectid"]), title, artist, uuid, year])
    os.makedirs(out_dir, exist_ok=True)
    for shard, rs in rows.items():
        rs.sort()
        doc = {"v": 1, "source": "National Gallery of Art Open Data (CC0)",
               "repo": "https://github.com/NationalGalleryOfArt/opendata",
               "commit": COMMIT, "fields": ["objectid", "title", "artist", "iiifuuid", "year"],
               "rows": rs}
        p = os.path.join(out_dir, shard + ".json")
        with open(p, "w", encoding="utf-8") as o:
            json.dump(doc, o, ensure_ascii=False, separators=(",", ":"))
            o.write("\n")
        print(shard, len(rs), os.path.getsize(p))

if __name__ == "__main__":
    main()
