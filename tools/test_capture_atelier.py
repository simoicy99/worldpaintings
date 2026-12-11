"""atelier_plan.py: layout validation, generated plan accepted by the capture runner's own validator, map files."""
from __future__ import annotations

import copy
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, str(file))
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


sys.path.insert(0, str(HERE))
atl = load('atelier_under_test', HERE / 'atelier_plan.py')
cap = load('capture_for_atelier', HERE / 'capture' / 'capture.py')

LAYOUT = {
    'title': 'Demo Valley', 'bounds': [-12, -20, 12, 4], 'painter': [0, 0], 'key': 'Stone step.', 'sky_mode': 'canopy',
    'features': [{'id': 'stone-step', 'label': 'Stone step', 'at': [0, 0.6], 'radius': 0.5},
                 {'id': 'old-oak', 'label': 'Old oak', 'at': [-6, -12], 'radius': 1.2},
                 {'id': 'mill', 'label': 'Mill house', 'at': [7, -14]}],
    'routes': [{'id': 'west-path', 'purpose': 'To the oak.', 'waypoints': [[-2, -3], [-5.5, -10.5]],
                'lookAt': [-6, 4, -12], 'target': 'old-oak'},
               {'id': 'east-path', 'purpose': 'To the mill.', 'waypoints': [[3, -4], [6, -12]],
                'lookAt': [7, 1.5, -14], 'target': 'mill'}],
    'map_note': 'Artist plan.',
}


def make_root(layout):
    root = Path(tempfile.mkdtemp(prefix='atelier-test-'))
    ref = root / 'references' / 'demo'
    ref.mkdir(parents=True)
    (ref / 'layout.json').write_text(json.dumps(layout))
    (ref / 'source.json').write_text(json.dumps({'title': 'Demo', 'museum': 'M', 'accession': '1', 'size': [1600, 1000]}))
    (ref / 'anchors.json').write_text(json.dumps({'crop': {'size': [1600, 1000]},
                                                  'anchors': [{'id': 'a', 'pixel': [800, 500], 'uv': [0.5, 0.5]}]}))
    return root


def problems_for(layout):
    p, w = [], []
    atl.check_layout(layout, p, w)
    return p


class Atelier(unittest.TestCase):
    def test_generates_plan_the_runner_accepts(self):
        root = make_root(LAYOUT)
        res = atl.process('demo', root, False, False)
        self.assertEqual(res['unplaced_labels'], [])
        plan = cap.load_plan(root / 'tools' / 'capture' / 'demo.json')
        self.assertEqual(plan['sky_mode'], 'canopy')
        views = {d['view']: d for d in plan['directions']}
        self.assertEqual(views['zenith']['pitch'], 84)
        self.assertIn('upper-connection', views)
        steps = plan['routes'][0]['steps']
        self.assertEqual([next(iter(s)) for s in steps[:3]], ['walk_to', 'walk_to', 'face_toward'])
        self.assertTrue(any('snapshot' in s for s in steps))
        self.assertGreater(plan['mobile']['joystick_ms'], 400)
        for name in ('overhead.png', 'overhead.txt'):
            self.assertTrue((root / 'references' / 'demo' / name).stat().st_size > 500)

    def test_artist_upper_connection_wins_and_interior_has_no_zenith(self):
        lay = copy.deepcopy(LAYOUT)
        lay['upper_connection'] = {'yaw_offset': -35, 'pitch': 50}
        plan = atl.build_plan('demo', lay, {'title': 'T'})
        uc = [d for d in plan['directions'] if d['view'] == 'upper-connection'][0]
        self.assertEqual((uc['yaw_offset'], uc['pitch']), (-35, 50))
        lay['sky_mode'] = 'interior'
        views = [d['view'] for d in atl.build_plan('demo', lay, {'title': 'T'})['directions']]
        self.assertNotIn('zenith', views)
        self.assertNotIn('upper-connection', views)

    def test_rejections(self):
        def bad(mutate, text):
            lay = copy.deepcopy(LAYOUT)
            mutate(lay)
            self.assertTrue(any(text in p for p in problems_for(lay)), (text, problems_for(lay)))
        bad(lambda l: l['features'].pop(), 'at least 3')
        bad(lambda l: l.update(sky_mode='space'), 'sky_mode')
        bad(lambda l: l['routes'][0]['waypoints'].append([40, 0]), 'outside bounds')
        bad(lambda l: l['routes'][0].update(target='nowhere'), 'not a feature')
        bad(lambda l: l['routes'][0].update(waypoints=[[0, 0.1]] * 7), 'fewer than seven')
        bad(lambda l: l['routes'][1].update(waypoints=[[-2, -3], [-5.5, -10.4]]), 'end regions')
        bad(lambda l: l['routes'][0].update(lookAt=[1, 2]), 'lookAt')
        bad(lambda l: l.update(bounds=[5, 5, 1, 1]), 'bounds')

    def test_long_route_is_a_warning_not_an_error(self):
        lay = copy.deepcopy(LAYOUT)
        lay['routes'][0]['waypoints'] = [[-2, -3], [-11, -19], [-11, 3], [11, 3], [11, -19]]  # about 76 m
        problems, warnings = [], []
        atl.check_layout(lay, problems, warnings)
        self.assertEqual(problems, [])
        self.assertTrue(any('composition guideline' in w for w in warnings))
        root = make_root(lay)
        atl.process('demo', root, False, False)
        plan = cap.load_plan(root / 'tools' / 'capture' / 'demo.json')  # time limits scale, so the runner accepts it
        self.assertGreater(plan['limits']['max_route_seconds'], 40)

    def test_invalid_world_writes_nothing_and_handmade_plan_is_protected(self):
        lay = copy.deepcopy(LAYOUT)
        lay['features'].pop()
        root = make_root(lay)
        with self.assertRaises(atl.PlanError):
            atl.process('demo', root, False, False)
        self.assertFalse((root / 'tools').exists())
        root = make_root(LAYOUT)
        (root / 'tools' / 'capture').mkdir(parents=True)
        (root / 'tools' / 'capture' / 'demo.json').write_text('{"world": "demo"}')
        with self.assertRaisesRegex(atl.PlanError, 'not generated'):
            atl.process('demo', root, False, False)
        atl.process('demo', root, True, False)

    def test_leading_painter_point_is_optional_and_never_mutates(self):
        lead = copy.deepcopy(LAYOUT)
        for r in lead['routes']:
            r['waypoints'] = [[0.004, 0]] + r['waypoints']
        before = json.dumps(lead)
        self.assertEqual(problems_for(lead), [])
        a = atl.build_plan('demo', lead, {'title': 'T'})
        b = atl.build_plan('demo', LAYOUT, {'title': 'T'})
        self.assertEqual(a['routes'], b['routes'])
        self.assertEqual(a['mobile'], b['mobile'])
        self.assertEqual(atl.overhead_text('demo', lead), atl.overhead_text('demo', LAYOUT))
        self.assertEqual(json.dumps(lead), before)
        root = make_root(lead)
        atl.process('demo', root, False, False)
        self.assertEqual(json.loads((root / 'tools/capture/demo.json').read_text())['routes'][0]['steps'][0],
                         {'walk_to': [-2, -3]})

    def test_painter_only_or_repeated_points_still_rejected(self):
        def bad(mutate, text):
            lay = copy.deepcopy(LAYOUT)
            mutate(lay)
            self.assertTrue(any(text in p for p in problems_for(lay)), (text, problems_for(lay)))
        bad(lambda l: l['routes'][0].update(waypoints=[[0, 0]]), 'travelled')
        bad(lambda l: l['routes'][0].update(waypoints=[[0, 0], [0, 0], [-2, -3]]), 'under 0.3 m')
        bad(lambda l: l['routes'][0].update(waypoints=[[0, 0], [-2, -3], [-4, -6], [-2, -3], [-5.5, -10.5]]), 'repeats')
        bad(lambda l: l['routes'][0].update(waypoints=[[0, 0]] + [[-i, -i * 2 - 1] for i in range(1, 8)]), 'travelled')

    def test_chart_title_has_no_dash_and_one_as_built(self):
        self.assertEqual(atl.chart_title('The Dance Class \u2014 rehearsal hall, as built'), 'The Dance Class: rehearsal hall')
        self.assertEqual(atl.chart_title('On the Beach: as-built plan'), 'On the Beach')
        self.assertEqual(atl.chart_title('A \u2013 B: C \u2014 D'), 'A, B: C, D')
        self.assertNotIn('\u2014', atl.overhead_text('demo', {**LAYOUT, 'title': 'X \u2014 Y, as-built'}).splitlines()[0])

    def test_sparse_keeps_names_and_dense_uses_pins_without_overlaps(self):
        root = make_root(LAYOUT)
        self.assertEqual(atl.process('demo', root, False, False)['mode'], 'names')
        dense = copy.deepcopy(LAYOUT)
        # twenty crowded features, two of them nearly coincident, with very long descriptions
        dense['features'] = [{'id': 'thing-%d' % i, 'label': 'A very long descriptive feature name number %d with detail' % i,
                              'at': [-3 + (i % 5) * 0.6, -8 + (i // 5) * 0.6], 'radius': 0.25} for i in range(20)]
        dense['features'][1]['at'] = list(dense['features'][0]['at'])
        dense['features'][1]['at'][0] += 0.05
        dense['features'].append({'id': 'old-oak', 'label': 'Old oak', 'at': [-6, -12], 'radius': 1.2})
        dense['features'].append({'id': 'mill', 'label': 'Mill house', 'at': [7, -14]})
        root = make_root(dense)
        res = atl.process('demo', root, False, False)
        self.assertEqual(res['mode'], 'pins')
        self.assertEqual(res['unplaced_labels'], [])
        text = (root / 'references' / 'demo' / 'overhead.txt').read_text()
        self.assertIn('21. old-oak', text)
        self.assertIn('Route 1 (west-path)', text)

    def test_real_layouts_have_no_unplaced_labels(self):
        for world in ('dance-class', 'trouville'):
            path = atl.ROOT / 'references' / world / 'layout.json'
            if not path.exists():
                continue
            root = Path(tempfile.mkdtemp(prefix='atelier-real-'))
            out = root / 'o.png'
            layout = json.loads(path.read_text())
            self.assertEqual(atl.draw_overhead(world, layout, out)['unplaced_labels'], [], world)

    def test_far_off_map_lookat_is_allowed_and_preserved(self):
        lay = copy.deepcopy(LAYOUT)
        lay['routes'][0]['lookAt'] = [26, 22, -246]
        self.assertEqual(problems_for(lay), [])
        for bad in ([float('nan'), 1, -5], [float('inf'), 1, -5], [1, 2]):
            l2 = copy.deepcopy(LAYOUT)
            l2['routes'][0]['lookAt'] = bad
            self.assertTrue(any('lookAt' in p for p in problems_for(l2)), bad)
        l3 = copy.deepcopy(LAYOUT)
        l3['routes'][0]['waypoints'].append([40, 0])
        self.assertTrue(any('outside bounds' in p for p in problems_for(l3)))
        root = make_root(lay)
        res = atl.process('demo', root, False, False)
        self.assertEqual(res['unplaced_labels'], [])
        plan = json.loads((root / 'tools/capture/demo.json').read_text())
        self.assertIn({'face_toward': [26, 22, -246]}, plan['routes'][0]['steps'])
        text = (root / 'references/demo/overhead.txt').read_text()
        self.assertIn('lookAt (26, 22, -246)  [off map', text)
        self.assertNotIn('off map', text.split('Route 2 (')[1])
        self.assertTrue((root / 'references/demo/overhead.png').stat().st_size > 500)
        self.assertTrue(atl.look_on_map(lay['bounds'], [-6, 4, -12]))
        self.assertFalse(atl.look_on_map(lay['bounds'], [26, 22, -246]))
        self.assertEqual(atl.exact_g(0.1234567), '0.1234567')

    def test_source_anchor_mismatch(self):
        problems = []
        atl.check_source('demo', {'title': 't', 'museum': 'm', 'accession': 'a', 'size': [100, 50]},
                         {'crop': {'size': [100, 60]}, 'anchors': [{'id': 'a', 'pixel': [500, 5], 'uv': [0.1, 0.1]}]}, None, problems)
        self.assertEqual(len(problems), 2)


if __name__ == '__main__':
    unittest.main()
