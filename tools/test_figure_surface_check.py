"""Offline tests for the portrait-head part of tools/figure_surface_check.py (no browser, no server).

    python3 tools/test_figure_surface_check.py

The originals are the installed source variants, decoded from public/art/portrait/*/heads.bin the same way
src/atelier/portrait/index.ts builds them (int16 positions times positionScale / 32767, head units).
"""
from __future__ import annotations

import array
import importlib.util
import json
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('figure_surface_check', str(HERE / 'figure_surface_check.py'))
fsc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fsc)

PACKS = {'socrates': '', 'card-players': 'card-players/', 'madame-x': 'madame-x/'}


def variants(pack_dir):
    """{variant: [(x, y, z), ...]} for one installed pack."""
    d = HERE.parent / 'public' / 'art' / 'portrait' / pack_dir
    manifest, data = json.loads((d / 'heads.json').read_text()), (d / 'heads.bin').read_bytes()
    n, out = manifest['counts']['positions'], {}
    for name, v in manifest['variants'].items():
        sec = manifest['sections'][name + '.position']
        q = array.array('h')
        q.frombytes(data[sec['offset']:sec['offset'] + sec['length']])
        k = v['positionScale'] / 32767
        out[name] = [(q[i] * k, q[i + 1] * k, q[i + 2] * k) for i in range(0, n * 3, 3)]
    return out


ORIGINALS = {world: variants(d) for world, d in PACKS.items()}


SPOTS = {}  # a fixed, distinct world position per placement name


def row(placement, variant, positions, **over):
    """A subject record as check_world hands it to judge_subjects, built from real or synthetic vertices."""
    r = dict(placement=placement, variant=variant, visible=True, heads=1, position=[SPOTS.setdefault(placement, 0.5 * len(SPOTS)), 0, 0],
             mesh=placement + ':head', material='portrait:' + variant,
             texture=dict(name='portrait:' + variant, width=1024, height=768), shape=fsc.head_shape(positions))
    r.update(over)
    return r


def installed(world):
    return [row(p, v, ORIGINALS[world][v]) for p, v in fsc.SUBJECTS[world].items()]


class Originals(unittest.TestCase):
    def test_every_installed_variant_is_a_solid_cranium(self):
        for world, packs in ORIGINALS.items():
            for name, pts in packs.items():
                self.assertIsNone(fsc.shape_problem(fsc.head_shape(pts)), (world, name, fsc.head_shape(pts)))

    def test_every_expected_placement_has_a_source_variant(self):
        for world, subjects in fsc.SUBJECTS.items():
            self.assertLessEqual(set(subjects.values()), set(ORIGINALS[world]), world)
        self.assertEqual([len(fsc.SUBJECTS[w]) for w in ('socrates', 'card-players', 'madame-x')], [10, 4, 1])

    def test_installed_worlds_pass(self):
        for world in fsc.SUBJECTS:
            self.assertEqual(fsc.judge_subjects(world, installed(world)), [], world)

    def test_longer_hidden_connector_and_high_chignon_do_not_matter(self):
        g = ORIGINALS['madame-x']['gautreau']
        neck = [(x * 0.6, y - 0.35, z * 0.6) for x, y, z in g if y < -0.45]       # underlap pushed 0.35 lower
        bun = [(x * 0.4, y + 0.25, z * 0.4 - 0.2) for x, y, z in g if y > 0.35]  # chignon raised above the crown
        shape = fsc.head_shape(g + neck + bun, neck_ring_y=[-0.5, -0.52, -0.5])
        self.assertGreater(shape['box'][1], fsc.head_shape(g)['box'][1] + 0.3)     # total height grew a lot
        self.assertIsNone(fsc.shape_problem(shape))
        self.assertIn('above_neck_cut', shape)

    def test_topology_is_not_counted(self):
        pts = ORIGINALS['card-players']['observer']
        self.assertIsNone(fsc.shape_problem(fsc.head_shape(pts[::3])))


class Rejections(unittest.TestCase):
    def test_flat_faces_fail(self):
        for world, packs in ORIGINALS.items():
            for name, pts in packs.items():
                flat = [(x, y, z * 0.03) for x, y, z in pts]           # the same face pressed into a relief
                self.assertIn('cranium_depth', fsc.shape_problem(fsc.head_shape(flat)), (world, name))
        card = [(x / 20 - 0.4, y / 20 - 0.5, 0.0) for x in range(17) for y in range(21)]   # a painted cutout card
        self.assertIsNotNone(fsc.shape_problem(fsc.head_shape(card)))

    def test_head_without_a_cranium_fails(self):
        stump = [p for p in ORIGINALS['socrates']['youth'] if p[1] < -0.2]
        self.assertIn('vertices in the cranial band', fsc.shape_problem(fsc.head_shape(stump)))

    def test_flat_mesh_fails_by_name_in_a_world(self):
        rows = installed('card-players')
        rows[2] = row('right-player:head', 'right-player', [(x, y, 0.01 * z) for x, y, z in ORIGINALS['card-players']['right-player']])
        fails = fsc.judge_subjects('card-players', rows)
        self.assertEqual(len(fails), 1)
        self.assertTrue(fails[0].startswith('right-player:head: not a solid fitted cranium'), fails)

    def test_fallbacks_and_identity(self):
        base = installed('socrates')
        cases = {
            'procedural fallback': [dict(r, texture=None) if r['placement'] == 'crito' else r for r in base],
            'is not the loaded portrait:plato': [dict(r, texture=dict(name='portrait:youth', width=1024, height=768)) if r['placement'] == 'plato' else r for r in base],
            'portrait:socrates paint': [dict(r, texture=dict(name='portrait:socrates', width=0, height=0)) if r['placement'] == 'socrates' else r for r in base],
            'no portrait head placed': [r for r in base if r['placement'] != 'boy'],
            'placed 2 times': base + [base[4]],
            'expected exactly 1': [dict(r, heads=2) if r['placement'] == 'door-man' else r for r in base],
            "variant 'youth', expected 'plato'": [dict(r, variant='youth') if r['placement'] == 'mourner-old' else r for r in base],
            'share one place': [dict(r, position=base[0]['position']) if r['placement'] == 'mourner-red' else r for r in base],
            'unexpected portrait placement': base + [row('stranger', 'youth', ORIGINALS['socrates']['youth'])],
        }
        for text, rows in cases.items():
            fails = fsc.judge_subjects('socrates', rows)
            self.assertTrue(any(text in f for f in fails), (text, fails))

    def test_all_packs_blocked(self):
        # Socrates keeps its groups with vertex-paint placeholders, the other works drop the portrait group
        placeholder = [(0.39 * x / 10, y / 20, 0.5 * z / 10) for x in range(-10, 11) for y in range(-10, 11) for z in range(-10, 11)
                       if abs((x / 10) ** 2 + (y / 10) ** 2 + (z / 10) ** 2 - 1) < 0.15]
        greek = [dict(row(p, v, placeholder), texture=None) for p, v in fsc.SUBJECTS['socrates'].items()]
        self.assertEqual(len([f for f in fsc.judge_subjects('socrates', greek) if 'procedural fallback' in f]), 10)
        for world in ('card-players', 'madame-x'):
            self.assertEqual(len(fsc.judge_subjects(world, [])), len(fsc.SUBJECTS[world]))



class SargentAnchors(unittest.TestCase):
    """The strap and hand rays must land on their installed parts, not the generic body or arm behind them."""

    def ray(self, *names):
        return dict(hits=[dict(name=n, path='atelier:madame-x/madame-x:sitter/' + n, distance=4.2 + 0.01 * i,
                               point=[0.1, 1.4, -4.2 - 0.01 * i]) for i, n in enumerate(names)], marker=[0.1, 1.4, -4.2])

    def check(self, key, *names):
        size, anchors = fsc.load_anchors('madame-x')
        anchor = next(a for a in anchors if a['id'] == key)
        return fsc.judge('madame-x', size, anchor, self.ray(*names))['fails']

    def test_exact_parts_pass(self):
        self.assertEqual(self.check('strap', 'madame-x:strap-front-left', 'madame-x:body'), [])
        self.assertEqual(self.check('hand', 'madame-x:left-hand-back', 'madame-x:left-arm'), [])

    def test_adjacent_body_and_arm_fail(self):
        for key, wrong in (('strap', 'madame-x:body'), ('strap', 'madame-x:strap-left'), ('hand', 'madame-x:left-arm'),
                           ('hand', 'madame-x:right-arm'), ('hand', 'madame-x:left-hand-back-old')):
            fails = self.check(key, wrong)
            self.assertTrue(fails and 'not the intended part' in fails[0], (key, wrong, fails))
        self.assertIn('0.01 m behind', ' '.join(self.check('strap', 'madame-x:body', 'madame-x:strap-front-left')))

if __name__ == '__main__':
    unittest.main()
