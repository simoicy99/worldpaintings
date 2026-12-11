"""Tests for the capture harness helpers (no browser): sizes, URLs, plans, walk checks, clean-shot checks.

    python3 tools/test_capture.py

Needs only Pillow. Synthetic fixtures stand in for renders; a few tests read the real
references/ and public/art/ files and skip when a world is not present yet.
"""
from __future__ import annotations

import base64
import contextlib
import copy
import importlib.util
import io
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location('capture_under_test', str(HERE / 'capture' / 'capture.py'))
cap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cap)
import side_by_side as sbs  # noqa: E402


def noise_image(size, seed=1):
    rng = random.Random(seed)
    return Image.frombytes('RGB', size, bytes(rng.randrange(256) for _ in range(size[0] * size[1] * 3)))


def data_url(image):
    buffer = io.BytesIO()
    image.save(buffer, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(buffer.getvalue()).decode()


def base_plan(**changes):
    plan = {
        'world': 'bedroom', 'sky_mode': 'interior',
        'directions': [
            {'view': 'front', 'yaw_offset': 0, 'pitch': 'start'},
            {'view': 'left', 'yaw_offset': 90, 'pitch': 'start'},
            {'view': 'right', 'yaw_offset': -90, 'pitch': 'start'},
            {'view': 'back', 'yaw_offset': 180, 'pitch': 'start'},
            {'view': 'up', 'yaw_offset': 0, 'pitch': 62},
        ],
        'routes': [
            {'id': 'route-1-bed', 'end_region': {'centre': [0.0, -1.0], 'radius': 0.4},
             'steps': [{'hold': ['KeyW'], 'ms': 500}, {'wait': 200}, {'snapshot': 'bed-near'}]},
            {'id': 'route-2-window', 'end_region': {'centre': [1.2, -1.0], 'radius': 0.4},
             'steps': [{'hold': ['KeyD', 'KeyW'], 'ms': 500}, {'drag': [0, 40], 'ms': 300}]},
        ],
    }
    plan.update(changes)
    return plan


@contextlib.contextmanager
def plan_file(plan, name='bedroom.json'):
    with tempfile.TemporaryDirectory(prefix='painting-capture-test-') as folder:
        path = Path(folder) / name
        path.write_text(json.dumps(plan), encoding='utf-8')
        yield path


def load(plan, name='bedroom.json'):
    with plan_file(plan, name) as path:
        return cap.load_plan(path)


class SizeTests(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(cap.parse_size('native'), ('native', None))
        self.assertEqual(cap.parse_size('960'), ('long', 960))
        self.assertEqual(cap.parse_size('width:800'), ('width', 800))
        self.assertEqual(cap.parse_size('height:900'), ('height', 900))
        for bad in ('huge', '12', 'width:', '99999', 'long:abc'):
            with self.assertRaises(ValueError):
                cap.parse_size(bad)

    def test_landscape_keeps_paris_size(self):
        self.assertEqual(cap.compute_viewport(('long', 960), (1686, 1309)), (960, 745))
        self.assertEqual(cap.compute_viewport(('native', None), (1686, 1309)), (1686, 1309))

    def test_portrait_long_side_is_height(self):
        self.assertEqual(cap.compute_viewport(('long', 960), (1075, 1650)), (625, 960))
        self.assertEqual(cap.compute_viewport(('width', 960), (1075, 1650)), (960, 1473))
        self.assertEqual(cap.compute_viewport(('native', None), (1467, 1650)), (1467, 1650))

    def test_aspect_is_within_half_a_pixel(self):
        for painting in ((1686, 1309), (1686, 1320), (1600, 1290), (1075, 1650), (1467, 1650)):
            for spec_ in (('long', 960), ('width', 777), ('height', 713), ('native', None)):
                w, h = cap.compute_viewport(spec_, painting)
                self.assertLessEqual(abs(w / h / (painting[0] / painting[1]) - 1), 0.5 / min(w, h) + 1e-9, (painting, spec_))


class UrlTests(unittest.TestCase):
    def test_public_and_diagnostic(self):
        base = 'http://127.0.0.1:5173/'
        self.assertEqual(cap.build_url(base, 'giverny'), 'http://127.0.0.1:5173/?world=giverny')
        self.assertEqual(cap.build_url(base, 'giverny', review=True), 'http://127.0.0.1:5173/?world=giverny&review=1')

    def test_sub_path_gets_a_slash_and_other_query_survives(self):
        url = cap.build_url('https://example.github.io/painting-worlds?dpr=1&review=1&world=paris', 'bedroom')
        self.assertEqual(url, 'https://example.github.io/painting-worlds/?dpr=1&world=bedroom')
        self.assertEqual(cap.build_url('https://x.test/a/index.html', 'paris'), 'https://x.test/a/index.html?world=paris')

    def test_extra_replaces(self):
        url = cap.build_url('http://localhost:5173/', 'vermeer', review=True, extra={'joystick': 1})
        self.assertEqual(url, 'http://localhost:5173/?world=vermeer&review=1&joystick=1')

    def test_rejects_non_http(self):
        with self.assertRaises(ValueError):
            cap.normalise_base('file:///tmp/dist/index.html')

    def test_resolve_plan(self):
        self.assertEqual(cap.resolve_plan('bedroom'), (HERE / 'capture' / 'bedroom.json').resolve())
        self.assertEqual(cap.resolve_plan('tools/capture/paris.json'), (Path.cwd() / 'tools/capture/paris.json').resolve())


class PlanTests(unittest.TestCase):
    def test_small_room_plan_is_accepted(self):
        plan = load(base_plan())
        self.assertEqual(plan['limits']['min_travel_m'], 0.3)
        self.assertEqual(plan['limits']['min_endpoint_separation_m'], 0.3)
        self.assertEqual({d['view'] for d in plan['directions']}, {'front', 'left', 'right', 'back', 'up'})

    def test_paris_plan_still_loads_with_both_routes(self):
        plan = cap.load_plan(HERE / 'capture' / 'paris.json')
        self.assertEqual(plan['world'], 'paris')
        self.assertEqual(plan['sky_mode'], 'outdoor')
        self.assertTrue(plan['_sky_mode_defaulted'])
        self.assertEqual([r['id'] for r in plan['routes']], ['route-1-wedge', 'route-2-pair'])
        self.assertEqual(plan['routes'][0]['end_region'], {'centre': [-14, -40], 'radius': 5})
        self.assertEqual(plan['original'], 'public/art/paris/original.jpg')

    def test_sky_mode_is_explicit_except_paris(self):
        plan = base_plan()
        del plan['sky_mode']
        with self.assertRaisesRegex(cap.CaptureError, 'sky_mode'):
            load(plan)
        plan['world'] = 'paris'
        self.assertEqual(load(plan, 'paris.json')['sky_mode'], 'outdoor')
        with self.assertRaisesRegex(cap.CaptureError, 'sky_mode'):
            load(base_plan(sky_mode='cave'))

    def test_outdoor_adds_default_zenith_interior_does_not(self):
        outdoor = load(base_plan(sky_mode='outdoor'))
        zenith = [d for d in outdoor['directions'] if d['view'] == 'zenith']
        self.assertEqual(len(zenith), 1)
        self.assertGreaterEqual(zenith[0]['pitch'], 75)
        self.assertTrue(zenith[0]['_defaulted'])
        self.assertFalse(any(d['view'] == 'zenith' for d in load(base_plan())['directions']))

    def test_canopy_needs_upper_connection_default_or_configured(self):
        canopy = load(base_plan(sky_mode='canopy'))
        views = {d['view']: d for d in canopy['directions']}
        self.assertIn('zenith', views)
        self.assertTrue(views['upper-connection']['_defaulted'])
        configured = base_plan(sky_mode='canopy')
        configured['directions'].append({'view': 'upper-connection', 'yaw_offset': 35, 'pitch': 28})
        views = {d['view']: d for d in load(configured)['directions']}
        self.assertEqual((views['upper-connection']['yaw_offset'], views['upper-connection']['pitch']), (35, 28))
        self.assertNotIn('_defaulted', views['upper-connection'])

    def test_validator_floors_for_directions(self):
        plan = base_plan(sky_mode='outdoor')
        plan['directions'].append({'view': 'zenith', 'yaw_offset': 0, 'pitch': 60})
        with self.assertRaisesRegex(cap.CaptureError, 'zenith'):
            load(plan)
        plan = base_plan()
        plan['directions'][4]['pitch'] = 40
        with self.assertRaisesRegex(cap.CaptureError, 'up: pitch'):
            load(plan)
        plan = base_plan()
        plan['directions'][1]['yaw_offset'] = -90
        with self.assertRaisesRegex(cap.CaptureError, 'left'):
            load(plan)

    def test_routes_must_reach_distinct_declared_regions(self):
        plan = base_plan()
        plan['routes'][1]['end_region'] = {'centre': [0.3, -1.0], 'radius': 0.4}
        with self.assertRaisesRegex(cap.CaptureError, 'overlap'):
            load(plan)
        plan = base_plan()
        del plan['routes'][1]['end_region']
        with self.assertRaisesRegex(cap.CaptureError, 'end_region is required'):
            load(plan)
        plan['limits'] = {'require_end_regions': False}
        load(plan)

    def test_step_problems(self):
        plan = base_plan()
        plan['routes'][0]['steps'].append({'hold': ['KeyR'], 'ms': 100})
        with self.assertRaisesRegex(cap.CaptureError, 'hold keys'):
            load(plan)
        plan = base_plan()
        plan['routes'][0]['steps'].append({'hold': ['KeyW']})
        with self.assertRaisesRegex(cap.CaptureError, 'needs ms'):
            load(plan)

    def test_world_defaults_follow_the_id(self):
        plan = load(base_plan(world='giverny', sky_mode='canopy'))
        self.assertEqual(plan['original'], 'public/art/giverny/original.jpg')
        self.assertEqual(plan['anchors'], 'references/giverny/anchors.json')


class WorldFilesTests(unittest.TestCase):
    def test_every_present_world_agrees_with_its_own_files(self):
        seen = 0
        for world in cap.WORLDS:
            if not (ROOT / 'public' / 'art' / world / 'original.jpg').exists() or not (ROOT / 'references' / world / 'anchors.json').exists():
                continue
            info = cap.painting_info({'world': world, 'original': 'public/art/%s/original.jpg' % world,
                                      'anchors': 'references/%s/anchors.json' % world})
            self.assertEqual(info['mismatches'], [], world)
            w, h = cap.compute_viewport(('long', 960), tuple(info['size']))
            self.assertEqual(max(w, h), 960)
            self.assertEqual(info['orientation'], 'portrait' if info['size'][1] > info['size'][0] else 'landscape')
            seen += 1
        self.assertGreaterEqual(seen, 1)

    def test_missing_original(self):
        with self.assertRaises(cap.CaptureError):
            cap.painting_info({'world': 'nowhere', 'original': 'public/art/nowhere/original.jpg', 'anchors': 'x.json'})

    def test_mismatching_sizes_are_reported(self):
        with tempfile.TemporaryDirectory(prefix='painting-capture-root-') as folder:
            root = Path(folder)
            (root / 'public/art/x').mkdir(parents=True)
            (root / 'references/x').mkdir(parents=True)
            Image.new('RGB', (200, 100)).save(root / 'public/art/x/original.jpg')
            (root / 'references/x/source.json').write_text(json.dumps({'size': [199, 100]}))
            (root / 'references/x/anchors.json').write_text(json.dumps({'crop': {'size': [200, 101]}, 'anchors': []}))
            info = cap.painting_info({'world': 'x', 'original': 'public/art/x/original.jpg',
                                      'anchors': 'references/x/anchors.json'}, root)
            self.assertEqual(len(info['mismatches']), 2)


class CaptionTests(unittest.TestCase):
    def test_paris_fallback_when_nothing_is_configured(self):
        self.assertEqual(sbs.original_label('paris'), sbs.DEFAULT_ORIGINAL_LABEL)
        self.assertEqual(sbs.original_label('paris', None, title=None, explicit=None), sbs.DEFAULT_ORIGINAL_LABEL)

    def test_built_from_source_json(self):
        source = {'museum': 'Art Institute of Chicago', 'accession': '1926.417', 'rights': 'Public domain. Museum open access.'}
        self.assertEqual(sbs.original_label('bedroom', source), 'Art Institute of Chicago 1926.417, public domain')
        self.assertEqual(sbs.original_label('bedroom', source, title='Vincent van Gogh, The Bedroom, 1889'),
                         'Vincent van Gogh, The Bedroom, 1889. Art Institute of Chicago 1926.417, public domain')

    def test_precedence(self):
        source = {'museum': 'M', 'accession': '1', 'comparison_label': 'Written in source.json'}
        self.assertEqual(sbs.original_label('x', source, explicit='plan text'), 'Written in source.json')
        self.assertEqual(sbs.original_label('x', {'museum': 'M'}, explicit='plan text'), 'plan text')
        self.assertEqual(sbs.original_label('x'), 'x, original')

    def test_real_source_json_files(self):
        for world in cap.WORLDS:
            source = sbs.load_source(world)
            if source is None:
                continue
            label = sbs.original_label(world, source)
            self.assertIn(source['museum'], label)
            self.assertIn(source['accession'], label)


class SideBySideTests(unittest.TestCase):
    def test_portrait_whole_and_same_height(self):
        with tempfile.TemporaryDirectory(prefix='painting-capture-sbs-') as folder:
            folder = Path(folder)
            noise_image((1075, 1650)).save(folder / 'o.jpg')
            noise_image((625, 960), 2).save(folder / 'r.jpg')
            info = sbs.side_by_side(folder / 'o.jpg', folder / 'r.jpg', folder / 'out.jpg')
            self.assertLess(info['size'][0], info['size'][1] * 1.3)  # two portrait tiles stay a modest sheet
            self.assertLessEqual(abs(info['original_aspect'] / info['render_aspect'] - 1), 0.01)

    def test_mismatched_aspect_refused(self):
        with tempfile.TemporaryDirectory(prefix='painting-capture-sbs-') as folder:
            folder = Path(folder)
            noise_image((1686, 1320)).save(folder / 'o.jpg')
            noise_image((960, 700), 2).save(folder / 'r.jpg')
            with self.assertRaisesRegex(ValueError, 'aspect'):
                sbs.side_by_side(folder / 'o.jpg', folder / 'r.jpg', folder / 'out.jpg')


class WalkCheckTests(unittest.TestCase):
    def test_expected_walk(self):
        self.assertAlmostEqual(cap.expected_walk_m(['KeyW'], 1000), 2.7)
        self.assertAlmostEqual(cap.expected_walk_m(['KeyW', 'KeyD'], 1000), 2.7)  # diagonals are normalised
        self.assertAlmostEqual(cap.expected_walk_m(['KeyW', 'KeyS'], 1000), 0.0)
        self.assertIsNone(cap.expected_walk_m(['KeyW', 'KeyQ'], 1000))

    def test_obstruction_is_detected_not_assumed(self):
        row = cap.step_trace([0, 1.6, 0], [0, 1.6, -0.4], ['KeyW'], 2000, 0.5)  # expected 5.4 m, moved 0.4 m
        self.assertTrue(row['obstructed'])
        free = cap.step_trace([0, 1.6, 0], [0, 1.6, -5.3], ['KeyW'], 2000, 0.5)
        self.assertFalse(free['obstructed'])

    def test_short_holds_and_turns_are_not_judged(self):
        self.assertFalse(cap.step_trace([0, 0, 0], [0, 0, 0], ['KeyW'], 65, 0.5)['obstructed'])
        self.assertFalse(cap.step_trace([0, 0, 0], [0, 0, 0], ['KeyQ'], 3000, 0.5)['obstructed'])

    def test_small_room_paths_pass_at_the_upstream_floor(self):
        limits = {'min_travel_m': 0.3, 'min_endpoint_separation_m': 0.3}
        routes = [route('a', (0, 0), (0.0, -0.45)), route('b', (0, 0), (0.35, -0.45))]
        self.assertEqual(cap.endpoint_checks(routes, limits), [])

    def test_no_movement_and_duplicate_endpoints_fail(self):
        limits = {'min_travel_m': 0.3, 'min_endpoint_separation_m': 0.3}
        problems = cap.endpoint_checks([route('a', (0, 0), (0.1, 0)), route('b', (0, 0), (0.1, -0.2))], limits)
        self.assertTrue(any('no meaningful movement' in p for p in problems))
        self.assertTrue(any('not distinct' in p for p in problems))

    def test_ending_in_the_other_routes_region_fails(self):
        limits = {'min_travel_m': 0.3, 'min_endpoint_separation_m': 0.3}
        a = route('a', (0, 0), (0, -2), region=((0, -2), 0.5))
        b = route('b', (0, 0), (0.1, -2.4), region=((3, -2), 0.5))
        problems = cap.endpoint_checks([a, b], limits)
        self.assertTrue(any('distinct' in p and 'b ended inside' in p for p in problems))


def route(rid, start, end, region=None):
    row = {'id': rid, 'start_pose': {'position': [start[0], 1.6, start[1]]},
           'end_pose': {'position': [end[0], 1.6, end[1]]},
           'straight_line_m': round(((end[0] - start[0]) ** 2 + (end[1] - start[1]) ** 2) ** 0.5, 3)}
    if region:
        row['end_region'] = {'centre': list(region[0]), 'radius': region[1]}
    return row


class TouchProofTests(unittest.TestCase):
    def sampler(self, counts, pointers):
        frames = [[i * 16.7, n] for i, n in enumerate(counts)]
        marks = [{'name': 'together:start', 't': 0, 'frames': 2, 'pointers': 0},
                 {'name': 'together:end', 't': 1, 'frames': len(frames), 'pointers': len(pointers)}]
        return {'frames': frames, 'pointers': pointers, 'marks': marks}

    def test_two_distinct_contacts_on_pad_and_stage(self):
        ptr = [{'t': 1, 'id': 4, 'type': 'touch', 'on': 'joystick'}, {'t': 2, 'id': 5, 'type': 'touch', 'on': 'stage-view'}]
        proof = cap.touch_proof(self.sampler([0, 0, 1, 2, 2, 2, 2, 2, 0], ptr))
        self.assertTrue(proof['genuine_two_touch'])
        self.assertEqual(proof['distinct_pointer_ids'], [4, 5])
        self.assertEqual(proof['frames_with_two_contacts'], 5)

    def test_one_finger_is_not_proof(self):
        ptr = [{'t': 1, 'id': 4, 'type': 'touch', 'on': 'joystick'}]
        self.assertFalse(cap.touch_proof(self.sampler([0, 0, 1, 1, 1, 1, 1, 0], ptr))['genuine_two_touch'])

    def test_two_contacts_on_the_same_control_are_not_proof(self):
        ptr = [{'t': 1, 'id': 4, 'type': 'touch', 'on': 'stage-view'}, {'t': 2, 'id': 5, 'type': 'touch', 'on': 'stage-view'}]
        self.assertFalse(cap.touch_proof(self.sampler([0, 0, 2, 2, 2, 2, 0], ptr))['genuine_two_touch'])

    def test_missing_window(self):
        proof = cap.touch_proof({'frames': [[0, 0]], 'pointers': [], 'marks': []})
        self.assertFalse(proof['genuine_two_touch'])


class FakePage:
    def __init__(self, payload):
        self.payload = payload

    def evaluate(self, script, *args):
        return self.payload


def bare_runner(out, painting_size):
    runner = object.__new__(cap.Runner)
    runner.out, runner.files = out, []
    runner.painting = {'size': list(painting_size), 'aspect': painting_size[0] / painting_size[1]}
    return runner


class CleanShotTests(unittest.TestCase):
    def payload(self, image):
        return {'dataUrl': data_url(image), 'width': image.width, 'height': image.height,
                'cssBox': [0, 0, image.width, image.height], 'reading': {'position': [0, 1.6, 0], 'yaw': 0, 'pitch': 0}}

    def test_native_aspect_canvas_is_saved_with_no_overlay_claim_broken(self):
        with tempfile.TemporaryDirectory(prefix='painting-capture-clean-') as folder:
            runner = bare_runner(Path(folder), (1075, 1650))
            shot, reading = runner.clean_shot(FakePage(self.payload(noise_image((625, 960)))), 'dir-front.jpg')
            self.assertEqual(shot['pixels'], [625, 960])
            self.assertEqual(shot['source'], 'webgl canvas')
            self.assertFalse(shot['overlays_in_image'])
            self.assertTrue((Path(folder) / 'dir-front.jpg').exists())
            self.assertEqual(reading['position'], [0, 1.6, 0])

    def test_wrong_aspect_is_refused(self):
        with tempfile.TemporaryDirectory(prefix='painting-capture-clean-') as folder:
            runner = bare_runner(Path(folder), (1686, 1309))
            with self.assertRaisesRegex(cap.CaptureError, 'not native aspect'):
                runner.clean_shot(FakePage(self.payload(noise_image((390, 844)))), 'x.jpg')
            self.assertEqual(list(Path(folder).iterdir()), [])

    def test_blank_canvas_is_refused(self):
        with tempfile.TemporaryDirectory(prefix='painting-capture-clean-') as folder:
            runner = bare_runner(Path(folder), (400, 300))
            with self.assertRaisesRegex(cap.CaptureError, 'flat colour'):
                runner.clean_shot(FakePage(self.payload(Image.new('RGB', (400, 300), (217, 210, 195)))), 'x.jpg')

    def test_missing_api_is_reported(self):
        with tempfile.TemporaryDirectory(prefix='painting-capture-clean-') as folder:
            runner = bare_runner(Path(folder), (400, 300))
            with self.assertRaisesRegex(cap.CaptureError, 'review=1'):
                runner.clean_shot(FakePage({'error': 'window.__paintingReview is missing (open the page with review=1)'}), 'x.jpg')


class CommandTests(unittest.TestCase):
    def test_commands_list_every_world(self):
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            self.assertEqual(cap.main(['--commands']), 0)
        text = buffer.getvalue()
        for world in cap.WORLDS:
            self.assertIn('capture.py %s --out evidence/%s/capture' % (world, world), text)

    def test_plan_error_exit_code(self):
        with plan_file(base_plan(sky_mode='cave')) as path:
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                self.assertEqual(cap.main([str(path), '--out', str(path.parent / 'out')]), 2)
            self.assertIn('sky_mode', err.getvalue())


def moving_frame(i, size=(200, 300), band=0, level=126, seed=0):
    """A textured, changing 'scene' frame with an optional flat full-width band of `level` at the bottom."""
    rng = random.Random(seed + i * 7)
    w, h = size
    image = Image.frombytes('RGB', (w, h), bytes(rng.randrange(40, 220) for _ in range(w * h * 3)))
    if band:
        image.paste((level, level, level), (0, h - band, w, h))
    return image


class FilmPaddingTests(unittest.TestCase):
    def frames(self, **kw):
        return [moving_frame(i, **kw) for i in range(7)]

    def test_known_signature_is_rejected(self):
        for band in (60, 120):
            verdict = cap.film_padding_verdict(self.frames(band=band))
            self.assertTrue(verdict['rejected'], band)
            self.assertEqual(verdict['band_rows'], [band] * 7)

    def test_band_height_may_wobble_a_little(self):
        frames = [moving_frame(i, band=70 + (i % 3) * 3) for i in range(7)]
        self.assertTrue(cap.film_padding_verdict(frames)['rejected'])

    def test_clean_film_passes(self):
        self.assertFalse(cap.film_padding_verdict(self.frames())['rejected'])

    def test_small_letterbox_passes(self):
        self.assertFalse(cap.film_padding_verdict(self.frames(band=20))['rejected'])

    def test_other_greys_pass(self):
        for level in (60, 180, 230):
            self.assertFalse(cap.film_padding_verdict(self.frames(band=100, level=level))['rejected'], level)

    def test_dark_scene_and_light_gradient_pass(self):
        dark = [Image.new('RGB', (200, 300), (8, 8, 10)) for _ in range(7)]
        self.assertFalse(cap.film_padding_verdict(dark)['rejected'])
        gradient = []
        for i in range(7):
            image = moving_frame(i, band=0)
            for y in range(150, 300):
                value = 100 + round(60 * (y - 150) / 150)  # passes through 126 but never stays there
                image.paste((value, value, value), (0, y, 200, y + 1))
            gradient.append(image)
        self.assertFalse(cap.film_padding_verdict(gradient)['rejected'])

    def test_needs_every_sample_and_enough_of_them(self):
        frames = self.frames(band=80)
        frames[3] = moving_frame(3)
        self.assertFalse(cap.film_padding_verdict(frames)['rejected'])
        self.assertFalse(cap.film_padding_verdict(self.frames(band=80)[:3])['rejected'])

    def test_static_picture_is_not_judged_by_this_check(self):
        still = moving_frame(0, band=80)
        self.assertFalse(cap.film_padding_verdict([still.copy() for _ in range(7)])['rejected'])

    def test_unstable_band_height_passes(self):
        frames = [moving_frame(i, band=50 + i * 12) for i in range(7)]
        self.assertFalse(cap.film_padding_verdict(frames)['rejected'])

    def test_failure_explains_and_gate_records_it(self):
        exe = cap.ffmpeg_exe()
        if not exe:
            self.skipTest('ffmpeg not available')
        import subprocess
        with tempfile.TemporaryDirectory() as tmp:
            bad, good = Path(tmp) / 'bad.mp4', Path(tmp) / 'good.mp4'
            for out, vf in ((bad, 'pad=320:400:0:0:0x7e7e7e'), (good, 'null')):
                subprocess.run([exe, '-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x300:rate=25',
                                '-t', '3', '-vf', vf, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', str(out)],
                               check=True, timeout=60)
            verdict = cap.check_film_padding(bad)
            self.assertEqual(verdict['status'], 'rejected')
            self.assertIn('fresh capture', verdict['rejected'])
            self.assertIn('bad.mp4', verdict['rejected'])
            self.assertEqual(cap.check_film_padding(good)['status'], 'ok')
            runner = cap.Runner.__new__(cap.Runner)
            runner.failures = []
            runner.film_gate({'frame_check': verdict})
            self.assertEqual(len(runner.failures), 1)
            runner.film_gate({'frame_check': cap.check_film_padding(good)})
            self.assertEqual(len(runner.failures), 1)

    def test_recorded_fixtures_when_present(self):
        """The two real corrupted films (reproduction fixtures) and their healthy neighbours, if still on disk."""
        base = Path('/tmp/painting-worlds-six/releases/d1792ea243/captures')
        bad = ['moonwatchers/capture/mobile.mp4', 'snap-the-whip/capture/walks.mp4']
        good = ['moonwatchers/capture/walks.mp4', 'snap-the-whip/capture/mobile.mp4',
                'dance-class/capture/walks.mp4', 'dance-class/capture/mobile.mp4']
        if not all((base / name).exists() for name in bad + good) or not cap.ffmpeg_exe():
            self.skipTest('recorded fixtures not on this machine')
        for name in bad:
            self.assertEqual(cap.check_film_padding(base / name)['status'], 'rejected', name)
        for name in good:
            self.assertEqual(cap.check_film_padding(base / name)['status'], 'ok', name)


class DragGestureAndFilmCoverage(unittest.TestCase):
    class Clock:
        def __init__(self, cost_ms=0.0):
            self.t, self.cost, self.moves = 0.0, cost_ms / 1000, []

        def now(self):
            return self.t

        def wait(self, ms):
            self.t += ms / 1000

        def move(self, x, y):
            self.moves.append((self.t * 1000, x, y))
            self.t += self.cost  # a slow protocol call

    def play(self, cost_ms, ms=400.0):
        c = self.Clock(cost_ms)
        cap.play_drag(c.move, c.wait, c.now, (100.0, 50.0), (460.0, 50.0), ms)
        return c

    def test_prompt_host_keeps_designed_duration_and_exact_end(self):
        c = self.play(0)
        self.assertEqual(c.moves[-1][1:], (460.0, 50.0))
        self.assertGreaterEqual(len(c.moves), cap.DRAG_MIN_SAMPLES)
        self.assertLessEqual(len(c.moves), 16)
        self.assertAlmostEqual(c.moves[-1][0], 400.0, delta=30)

    def test_slow_host_skips_samples_not_time(self):
        c = self.play(120)  # each call costs far more than the 25 ms sample step
        self.assertLess(len(c.moves), 8)
        self.assertEqual(c.moves[-1][1:], (460.0, 50.0))
        self.assertLess(c.moves[-1][0], 400 + 130)  # wall time bounded by design plus one slow call
        xs = [m[1] for m in c.moves]
        self.assertEqual(xs, sorted(xs))

    def test_covers_short_drags_with_min_gestures(self):
        c = self.Clock()
        n = cap.play_drag(c.move, c.wait, c.now, (0, 0), (10, 0), 5)
        self.assertGreaterEqual(n, cap.DRAG_MIN_SAMPLES)

    def test_film_coverage_flags_missing_and_partial_routes(self):
        marks, ids = [[1.0, 41.0], [42.0, 100.0], [101.0, 120.0]], ['a', 'b', 'c']
        self.assertEqual(cap.film_coverage_problems(marks, ids, 0.7, 119.5), [])
        self.assertEqual(cap.film_coverage_problems(marks, ids, 0.7, 119.3 + 0.2), [])  # inside rounding
        bad = cap.film_coverage_problems(marks, ids, 0.7, 80.0)
        self.assertEqual(len(bad), 2)
        self.assertIn('b is cut short', bad[0])
        self.assertIn('c is entirely missing', bad[1])


if __name__ == '__main__':
    unittest.main()
