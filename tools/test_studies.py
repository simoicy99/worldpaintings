#!/usr/bin/env python3
"""Offline checks for the shipped NGA depth studies. Stdlib only; no network, browser or captured evidence."""
import hashlib
import json
import math
import os
import re
import struct
import unittest
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, 'public', 'art')
COLLECTION = os.path.join(ROOT, 'src', 'collection.json')
HEADER = 8  # uint16 LE width, height, sw, sh
MAX_SIDE = 640  # src/studio/collection.ts MAX_SIDE
MIN_SPREAD = 13  # src/studio/collection.ts MIN_SPREAD (8-bit steps)
LONG_SIDE = 322  # src/studio/depth.ts LONG_SIDE
PATCH = 14  # src/studio/collection.ts DEPTH_PATCH
MIN_EDGE = 56  # src/studio/inference/tensor.ts MIN_EDGE
UUID_RE = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')


def rel(path):
    return os.path.relpath(path, ROOT)


def sha256_file(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def js_round(x):
    return math.floor(x + 0.5)  # Math.round: halves go up, unlike Python's round()


def choose_input_size(width, height, long_side=LONG_SIDE, multiple=PATCH):
    """Mirror of chooseInputSize in src/studio/inference/tensor.ts."""
    long = max(multiple, js_round(long_side / multiple) * multiple)
    scale = long / max(width, height)

    def fit(edge):
        return min(long, max(MIN_EDGE, js_round(edge * scale / multiple) * multiple))

    return fit(width), fit(height)


def parse_depth(data):
    """Mirror of the depth.bin layout read in src/studio/collection.ts. Raises ValueError when malformed."""
    if len(data) < HEADER:
        raise ValueError('shorter than its 8-byte header')
    width, height, sw, sh = struct.unpack_from('<4H', data, 0)
    if width < 2 or height < 2 or max(width, height) > MAX_SIDE:
        raise ValueError(f'unusable depth size {width}x{height}')
    has_sal = sw > 0 and sh > 0
    if has_sal and (min(sw, sh) < 2 or max(sw, sh) > MAX_SIDE):
        raise ValueError(f'unusable saliency size {sw}x{sh}')
    cells = width * height
    sal_cells = sw * sh if has_sal else 0
    expected = HEADER + cells + sal_cells
    if len(data) != expected:
        raise ValueError(f'{len(data)} bytes; header implies {expected}')
    return {
        'width': width,
        'height': height,
        'depth': data[HEADER:HEADER + cells],
        'saliency': data[HEADER + cells:] if has_sal else b'',
    }


def load_entries():
    with open(COLLECTION, encoding='utf-8') as f:
        return json.load(f)


class TestNgaCatalogue(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entries = load_entries()

    def test_hundred_distinct_sources(self):
        self.assertEqual(len(self.entries), 100, f'expected 100 studies, found {len(self.entries)}')
        for key in ('id', 'objectid', 'uuid', 'sha256'):
            dupes = [v for v, n in Counter(x[key] for x in self.entries).items() if n > 1]
            self.assertFalse(dupes, f'duplicate {key} values in {rel(COLLECTION)}: {dupes[:5]}')
        for x in self.entries:
            self.assertEqual(x['id'], f"nga-{x['objectid']}", f"{x['id']} does not match objectid {x['objectid']}")
            self.assertRegex(x['uuid'], UUID_RE, f"{x['id']} has a malformed uuid")
            self.assertIs(x['openaccess'], True, f"{x['id']} is not marked openaccess")

    def test_ten_groups_of_ten(self):
        counts = Counter(x['group'] for x in self.entries)
        self.assertEqual(len(counts), 10, f'expected 10 groups, found {sorted(counts)}')
        bad = {g: n for g, n in counts.items() if n != 10}
        self.assertFalse(bad, f'groups not of size 10: {bad}')

    def test_files_match_catalogue(self):
        for x in self.entries:
            folder = os.path.join(ART, x['id'])
            for name in ('original.jpg', 'thumb.webp', 'depth.bin'):
                self.assertTrue(os.path.isfile(os.path.join(folder, name)), f'missing {rel(os.path.join(folder, name))}')
            original = os.path.join(folder, 'original.jpg')
            size = os.path.getsize(original)
            self.assertEqual(size, x['bytes'], f"{rel(original)} is {size} bytes; catalogue says {x['bytes']}")
            self.assertEqual(sha256_file(original), x['sha256'], f"{rel(original)} sha256 differs from {rel(COLLECTION)}")

    def test_depth_layout_and_dimensions(self):
        for x in self.entries:
            path = os.path.join(ART, x['id'], 'depth.bin')
            with open(path, 'rb') as f:
                data = f.read()
            try:
                parsed = parse_depth(data)
            except ValueError as err:
                self.fail(f'{rel(path)}: {err}')
            w, h = parsed['width'], parsed['height']
            self.assertEqual((w % PATCH, h % PATCH), (0, 0), f'{rel(path)}: {w}x{h} is not a multiple of the {PATCH}px patch')
            expected = choose_input_size(*x['size'])
            self.assertEqual((w, h), expected, f"{rel(path)}: depth is {w}x{h}; catalogue size {x['size']} snaps to {expected}")
            spread = max(parsed['depth']) - min(parsed['depth'])
            self.assertGreaterEqual(spread, MIN_SPREAD, f'{rel(path)}: depth spread {spread} is below {MIN_SPREAD}; the map is nearly flat')

    def test_no_duplicates_with_other_source_art(self):
        mine = {x['sha256'] for x in self.entries}
        clashes = []
        for name in sorted(os.listdir(ART)):
            original = os.path.join(ART, name, 'original.jpg')
            if name.startswith('nga-') or not os.path.isfile(original):
                continue
            if sha256_file(original) in mine:
                clashes.append(name)
        self.assertFalse(clashes, f'public/art entries duplicate an NGA original: {clashes}')


class TestDepthLayoutSynthetic(unittest.TestCase):
    @staticmethod
    def pack(w, h, sw, sh, depth, sal=b''):
        return struct.pack('<4H', w, h, sw, sh) + bytes(depth) + bytes(sal)

    def test_accepts_depth_only(self):
        parsed = parse_depth(self.pack(2, 3, 0, 0, range(6)))
        self.assertEqual(parsed['saliency'], b'', 'a 0x0 saliency header should yield no saliency bytes')

    def test_accepts_saliency(self):
        parsed = parse_depth(self.pack(2, 2, 2, 3, [0, 1, 2, 3], [4] * 6))
        self.assertEqual(len(parsed['saliency']), 6, 'saliency should be sw*sh = 6 bytes')

    def test_rejects_short_header(self):
        with self.assertRaises(ValueError, msg='a 7-byte file must fail the header check'):
            parse_depth(b'\x00' * 7)

    def test_rejects_truncated_depth(self):
        with self.assertRaises(ValueError, msg='3 bytes of a 2x2 depth map must fail'):
            parse_depth(self.pack(2, 2, 0, 0, [0, 1, 2]))

    def test_rejects_trailing_bytes_without_saliency(self):
        with self.assertRaises(ValueError, msg='a stray byte after a depth-only map must fail'):
            parse_depth(self.pack(2, 2, 0, 0, [0] * 4) + b'\x00')

    def test_rejects_bad_saliency_length(self):
        with self.assertRaises(ValueError, msg='2x2 saliency with 3 bytes must fail'):
            parse_depth(self.pack(2, 2, 2, 2, [0] * 4, [0] * 3))

    def test_rejects_one_pixel_and_oversized(self):
        with self.assertRaises(ValueError, msg='a 1-pixel edge must fail'):
            parse_depth(self.pack(1, 2, 0, 0, [0, 0]))
        with self.assertRaises(ValueError, msg='an edge above 640 must fail'):
            parse_depth(self.pack(641, 2, 0, 0, []))

    def test_snapping_to_322_long_edge(self):
        self.assertEqual(choose_input_size(1440, 1080), (322, 238), 'landscape should snap height to 238')
        self.assertEqual(choose_input_size(1151, 1440), (252, 322), 'portrait should snap width to 252')


if __name__ == '__main__':
    unittest.main()
