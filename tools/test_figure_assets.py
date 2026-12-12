"""Load check for the baked Circus Sideshow seller and Gulf Stream survivor.

    python3 tools/test_figure_assets.py

Both scenes fall back silently when their asset cannot be read, so a bad bake
still walks and jumps. This reads the checked-in JSON and binary the way the
loaders do (src/scenes/circus-sideshow/seller.ts, src/scenes/gulf-stream/man.ts)
and fails if they could not give a solid mesh. It does not judge how they look.
"""
from __future__ import annotations

import copy
import json
import math
import struct
import unittest
from pathlib import Path

ART = Path(__file__).resolve().parents[1] / 'public' / 'art'
CODES = {'int8': 'b', 'uint8': 'B', 'int16': 'h', 'uint16': 'H', 'uint32': 'I'}
# Smallest believable x, y, z size in metres, about half of each approved figure.
SELLER_EXTENT = (0.2, 0.4, 0.3)
SURVIVOR_EXTENT = (0.6, 0.5, 0.45)


class Bad(Exception):
    pass


def strict_json(text: str):
    """As JSON.parse: no NaN or Infinity; also no number that overflows to infinity."""
    def constant(name):
        raise Bad(f'{name} is not JSON')

    def number(s):
        x = float(s)
        if not math.isfinite(x):
            raise Bad(f'{s} is not finite')
        return x
    return json.loads(text, parse_constant=constant, parse_float=number)


def section(data: bytes, sections: dict, name: str, kind: str, count: int | None = None) -> tuple:
    s = sections.get(name)
    if not isinstance(s, dict):
        raise Bad(f'no {name} section')
    offset, length = s.get('offset'), s.get('length')
    size = struct.calcsize(CODES[kind])
    if type(offset) is not int or type(length) is not int or offset < 0 or length <= 0:
        raise Bad(f'{name}: bad offset or length {offset!r}, {length!r}')
    if offset % size or length % size:
        raise Bad(f'{name}: offset {offset} or length {length} not aligned to {kind}')
    if offset + length > len(data):
        raise Bad(f'{name}: ends at {offset + length}, file has {len(data)} bytes')
    if count is not None and length != count * size:
        raise Bad(f'{name}: {length} bytes, expected {count * size}')
    return struct.unpack_from(f'<{length // size}{CODES[kind]}', data, offset)


def triple(x, what: str) -> list:
    if not (isinstance(x, list) and len(x) == 3
            and all(type(v) in (int, float) and math.isfinite(v) for v in x)):
        raise Bad(f'{what}: {x!r} is not three finite numbers')
    return x


def positive(x, what: str) -> int:
    if type(x) is not int or x <= 0:
        raise Bad(f'{what}: {x!r} is not a positive integer')
    return x


def check_mesh(q: tuple, index: tuple, vertices: int, origin: list, step: list, bias: int, least: tuple):
    if len(q) != vertices * 3:
        raise Bad(f'{len(q)} position values for {vertices} vertices')
    if not index or len(index) % 3:
        raise Bad(f'{len(index)} indices is not a whole number of triangles')
    if max(index) >= vertices:
        raise Bad(f'index {max(index)} is out of range for {vertices} vertices')
    # extent of the vertices that are actually drawn, after quantisation
    drawn = set(index)
    for k, axis in enumerate('xyz'):
        values = [origin[k] + (q[i * 3 + k] + bias) * step[k] for i in drawn]
        lo, hi = min(values), max(values)
        if not (math.isfinite(lo) and math.isfinite(hi)):
            raise Bad(f'{axis}: decoded bounds are not finite')
        if not hi - lo >= least[k]:
            raise Bad(f'{axis}: extent {hi - lo:.3f} m is under {least[k]} m')


def check_seller(text: str, data: bytes):
    m = strict_json(text)
    if m.get('format') != 1:
        raise Bad(f"unknown format {m.get('format')!r}")
    vertices = positive(m['counts']['vertices'], 'vertices')
    triangles = positive(m['counts']['triangles'], 'triangles')
    s = m['sections']

    def read(name, kind, count):
        if s.get(name, {}).get('type') != kind:
            raise Bad(f'{name}: type {s.get(name, {}).get("type")!r}, expected {kind}')
        return section(data, s, name, kind, count)
    q = read('position', 'int16', vertices * 3)
    read('normal', 'int8', vertices * 3)
    read('color', 'uint8', vertices * 3)
    read('part', 'uint8', vertices)
    read('uv', 'uint16', vertices * 2)
    if 'puv' in s:
        read('puv', 'uint16', vertices * 2)
    kind = 'uint32' if s['index'].get('type') == 'uint32' else 'uint16'
    index = read('index', kind, triangles * 3)
    bounds = m.get('positionRange')
    if not isinstance(bounds, list) or len(bounds) != 2:
        raise Bad('positionRange is not [low, high]')
    lo, hi = triple(bounds[0], 'positionRange low'), triple(bounds[1], 'positionRange high')
    if not all(h > l for l, h in zip(lo, hi)):
        raise Bad(f'positionRange is flat or inverted: {bounds}')
    check_mesh(q, index, vertices, lo, [(h - l) / 65535 for l, h in zip(lo, hi)], 32768, SELLER_EXTENT)


def check_survivor(text: str, data: bytes):
    m = strict_json(text)
    if m.get('format') != 1:
        raise Bad(f"unknown format {m.get('format')!r}")
    vertices = positive(m['vertexCount'], 'vertexCount')
    triangles = positive(m['triangleCount'], 'triangleCount')
    s = m['sections']
    q = section(data, s, 'position', 'int16', vertices * 3)
    index = section(data, s, 'index', 'uint16', triangles * 3)
    section(data, s, 'color', 'uint8', vertices * 3)
    section(data, s, 'kind', 'uint8', vertices)
    origin = triple(m['position']['min'], 'position.min')
    step = triple(m['position']['step'], 'position.step')
    if not all(v > 0 for v in step):
        raise Bad(f'position.step must be positive: {step}')
    triple(m['head']['centre'], 'head.centre')  # man.ts places the look-at point here
    check_mesh(q, index, vertices, origin, step, 32767, SURVIVOR_EXTENT)


def asset(world: str, name: str):
    return ((ART / world / f'{name}.json').read_text(encoding='utf-8'),
            (ART / world / f'{name}.bin').read_bytes())


class CheckedInAssets(unittest.TestCase):
    def test_seller(self):
        check_seller(*asset('circus-sideshow', 'seller'))

    def test_survivor(self):
        check_survivor(*asset('gulf-stream', 'survivor'))


class BrokenCopiesFail(unittest.TestCase):
    """The real seller with one thing broken in memory; nothing is written."""

    @classmethod
    def setUpClass(cls):
        cls.text, cls.data = asset('circus-sideshow', 'seller')
        cls.manifest = json.loads(cls.text)

    def fails(self, message, change=None, data=None):
        m = copy.deepcopy(self.manifest)
        if change:
            change(m)
        with self.assertRaisesRegex(Bad, message):
            check_seller(json.dumps(m), self.data if data is None else data)

    def test_nonfinite_bounds(self):
        for value in (math.nan, math.inf):  # json.dumps writes the literals NaN, Infinity
            self.fails('is not JSON', lambda m: m['positionRange'][0].__setitem__(1, value))
        with self.assertRaisesRegex(Bad, 'not finite'):
            strict_json('{"positionRange": 1e999}')

    def test_flat_bounds(self):
        self.fails('flat or inverted', lambda m: m['positionRange'][1].__setitem__(2, m['positionRange'][0][2]))
        self.fails('z: extent', lambda m: m['positionRange'][1].__setitem__(2, m['positionRange'][0][2] + 0.01))

    def test_truncated_and_misaligned_sections(self):
        self.fails('index: ends at', data=self.data[:-2])
        self.fails('index: .* expected', lambda m: m['sections']['index'].update(length=m['sections']['index']['length'] - 6))
        self.fails('not aligned', lambda m: m['sections']['position'].update(offset=1))

    def test_index_out_of_range(self):
        broken = bytearray(self.data)
        struct.pack_into('<H', broken, self.manifest['sections']['index']['offset'], 65535)
        self.fails('out of range', data=bytes(broken))


if __name__ == '__main__':
    unittest.main()
