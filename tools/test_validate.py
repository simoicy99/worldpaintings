"""Tests for tools/validate.py using synthetic images.

    python3 tools/test_validate.py

The fixtures are generated noise images, clearly not world evidence. The
pinned upstream test suite is also run unchanged as part of this file.
"""
from __future__ import annotations

import copy
import importlib.util
import io
import os
import random
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

sys.dont_write_bytecode = True  # no __pycache__ in tools/ or the pinned vendor tree
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('local_validate', str(HERE / 'validate.py'))
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)

NOTE = ('Synthetic fixture text standing in for a lighting observation written after looking at '
        'the referenced front capture and the route image; not a real review.')


def noise(seed, size=(96, 80), fmt='PNG'):
    rng = random.Random(seed)
    image = Image.frombytes('RGB', size, bytes(rng.randrange(256) for _ in range(size[0] * size[1] * 3)))
    buffer = io.BytesIO()
    image.save(buffer, fmt, quality=90) if fmt == 'JPEG' else image.save(buffer, fmt)
    return buffer.getvalue()


def flat(color=(120, 120, 120), size=(96, 80)):
    buffer = io.BytesIO()
    Image.new('RGB', size, color).save(buffer, 'PNG')
    return buffer.getvalue()


class LightingGateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='painting-validate-fixtures-')
        self.addCleanup(self.temp.cleanup)
        self.outer = Path(self.temp.name)
        self.root = self.outer / 'evidence'
        (self.root / 'shots').mkdir(parents=True)
        for i in range(12):
            (self.root / 'shots' / f'{i}.png').write_bytes(noise(i))
        (self.root / 'shots' / '8.png').write_bytes(noise(8, size=(78, 169)))  # phone aspect
        (self.outer / 'outside.png').write_bytes(noise(99))
        views = [('front', 0, -5), ('left', 90, 0), ('right', -90, 0), ('back', 180, 0),
                 ('up', 0, 65), ('zenith', 0, 82)]
        captures = [dict(view=view, file=f'shots/{i}.png', position=[0, 1.7, 0], yaw=yaw, pitch=pitch,
                         viewport=[960, 800], inspected=True, passed=True,
                         observation='Synthetic fixture observation.')
                    for i, (view, yaw, pitch) in enumerate(views)]
        routes = [dict(purpose='Synthetic route fixture', input='Synthetic keyboard fixture',
                       start=[0, 1.7, 0], end=[-5 - i, 1.7, -20], file=f'shots/{6 + i}.png',
                       inspected=True, passed=True, observation='Synthetic route observation.')
                  for i in range(2)]
        checks = {k: dict(passed=True, note='Synthetic check note') for k in v.load_upstream().CHECKS}
        checks['mobile'].update(file='shots/8.png', viewport=[390, 844])
        checks['lighting'] = dict(passed=True, note=NOTE, file='shots/0.png', moved_file='shots/6.png')
        self.w = dict(id='fixture-world', revision='fixture-r1', status='passed', sky_mode='outdoor', issues=[],
                      plan={k: 'Synthetic spatial plan.' for k in ('front', 'left', 'right', 'back', 'up')},
                      hero_features=[dict(feature=f'Fixture feature {i}', source_basis='Synthetic basis',
                                          implementation='Synthetic implementation', passed=True)
                                     for i in range(3)],
                      captures=captures, routes=routes, checks=checks)
        self.data = dict(worlds=[self.w])
        self.light = checks['lighting']

    def run_gate(self, strict=True):
        up, local, _ = v.validate(self.data, self.root, strict)
        return up, local

    def assertAccepted(self, strict=True):
        up, local = self.run_gate(strict)
        self.assertEqual(up, [])
        self.assertEqual(local, [])

    def assertLocal(self, fragment, strict=True):
        _, local = self.run_gate(strict)
        self.assertTrue(any(fragment in e for e in local), '%r not in %r' % (fragment, local))

    # Accepted reviews
    def test_valid_review_accepted(self):
        self.assertAccepted()

    def test_genuine_jpeg_accepted(self):
        (self.root / 'shots' / 'front.jpg').write_bytes(noise(50, fmt='JPEG'))
        self.w['captures'][0]['file'] = 'shots/front.jpg'
        self.light['file'] = 'shots/front.jpg'
        self.assertAccepted()

    def test_lists_of_files_accepted(self):
        self.light['file'] = ['shots/0.png', 'shots/3.png']
        self.light['moved_file'] = ['shots/6.png', 'shots/7.png']
        self.assertAccepted()

    def test_dot_slash_path_matches_capture(self):
        self.light['file'] = './shots/0.png'
        self.assertAccepted()

    def test_needs_work_may_record_failed_lighting(self):
        self.w['status'] = 'needs-work'
        self.w['issues'] = [dict(kind='observed-defect', note='Synthetic lighting defect fixture')]
        self.light['passed'] = False
        self.assertAccepted(strict=False)
        self.assertLocal('lighting check failed', strict=True)

    # Missing / failed lighting
    def test_missing_lighting(self):
        del self.w['checks']['lighting']
        self.assertLocal('missing checks.lighting')
        self.assertLocal('missing checks.lighting', strict=False)

    def test_failed_lighting_in_passed_world_non_strict(self):
        self.light['passed'] = False
        self.assertLocal('lighting check failed', strict=False)

    def test_failed_lighting_strict(self):
        self.light['passed'] = False
        self.assertLocal('lighting check failed')

    def test_passed_must_be_boolean(self):
        for value in ('true', 1, None):
            self.light['passed'] = value
            self.assertLocal('boolean')
        del self.light['passed']
        self.assertLocal('boolean', strict=False)

    def test_concise_note_accepted(self):
        self.light['note'] = 'Soft overcast, no hard shadows.'
        self.assertAccepted()

    def test_missing_blank_or_placeholder_note_rejected(self):
        for value in ('', '   ', '...', ' ... ', 'ok', None, 7):
            self.light['note'] = value
            self.assertLocal('written observation')
        del self.light['note']
        self.assertLocal('written observation')

    # Missing / invalid / unassociated / duplicated evidence
    def test_missing_file_fields(self):
        del self.light['file']
        self.assertLocal('file must name')
        self.light['file'] = 'shots/0.png'
        del self.light['moved_file']
        self.assertLocal('moved_file must name')
        self.light['moved_file'] = []
        self.assertLocal('moved_file must name')

    def test_absent_file(self):
        self.light['file'] = 'shots/missing.png'
        self.assertLocal('does not exist')

    def test_path_traversal_rejected(self):
        self.light['file'] = '../outside.png'
        self.assertLocal('".."')
        self.light['file'] = 'shots/../../outside.png'
        self.assertLocal('".."')

    def test_absolute_path_rejected(self):
        self.light['file'] = str(self.root / 'shots' / '0.png')
        self.assertLocal('must be relative')

    def test_symlink_escape_rejected(self):
        link = self.root / 'shots' / 'link.png'
        try:
            os.symlink(self.outer / 'outside.png', link)
        except (OSError, NotImplementedError):
            self.skipTest('symlinks unavailable')
        self.w['captures'][0]['file'] = 'shots/link.png'
        self.light['file'] = 'shots/link.png'
        self.assertLocal('escapes the manifest folder')

    def test_capture_path_traversal_rejected_outside_lighting_too(self):
        self.w['captures'][1]['file'] = '../outside.png'
        self.assertLocal('".."')

    def test_unassociated_file(self):
        (self.root / 'shots' / 'stray.png').write_bytes(noise(77))
        self.light['file'] = 'shots/stray.png'
        self.assertLocal('not associated')

    def test_file_from_another_world(self):
        other = copy.deepcopy(self.w)
        other['id'] = 'other-fixture'
        for i, c in enumerate(other['captures']):
            c['file'] = f'other/{i}.png'
        for i, r in enumerate(other['routes']):
            r['file'] = f'other/r{i}.png'
        other['checks']['mobile']['file'] = 'other/m.png'
        other['checks']['lighting'].update(file='other/0.png', moved_file='other/r0.png')
        (self.root / 'other').mkdir()
        for i, name in enumerate([*(f'{i}.png' for i in range(6)), 'r0.png', 'r1.png']):
            (self.root / 'other' / name).write_bytes(noise(200 + i))
        (self.root / 'other' / 'm.png').write_bytes(noise(300, size=(78, 169)))
        self.data['worlds'].append(other)
        self.assertAccepted()
        self.light['file'] = 'other/0.png'
        self.assertLocal('not associated')

    def test_route_image_used_as_capture(self):
        self.light['file'] = 'shots/7.png'
        self.assertLocal('use moved_file')

    def test_capture_image_used_as_route(self):
        self.light['moved_file'] = 'shots/1.png'
        self.assertLocal('use file')

    def test_same_file_twice(self):
        self.light['moved_file'] = self.light['file']
        self.assertLocal('not associated')
        self.light['file'] = ['shots/0.png', 'shots/0.png']
        self.light['moved_file'] = 'shots/6.png'
        self.assertLocal('same file twice')

    def test_identical_content(self):
        (self.root / 'shots' / '6.png').write_bytes((self.root / 'shots' / '0.png').read_bytes())
        self.assertLocal('identical content')

    def test_uninspected_capture(self):
        self.w['captures'][0]['inspected'] = False
        self.assertLocal('not visually inspected')

    def test_route_without_movement(self):
        self.w['routes'][0]['end'] = self.w['routes'][0]['start']
        self.assertLocal('without real movement')

    def test_failed_referenced_route(self):
        self.w['routes'][0]['passed'] = False
        self.assertLocal('did not pass')

    def test_flat_placeholder_rejected(self):
        (self.root / 'shots' / '0.png').write_bytes(flat())
        self.assertLocal('placeholder')

    def test_subtle_overcast_image_accepted(self):
        # Few colours and very low contrast, but not one exact colour: still valid.
        rng = random.Random(6)
        pixels = bytes(128 + rng.randrange(2) for _ in range(96 * 80 * 3))
        Image.frombytes('RGB', (96, 80), pixels).save(self.root / 'shots' / '0.png')
        self.assertAccepted()

    def test_single_pixel_difference_is_not_flat(self):
        image = Image.new('RGB', (96, 80), (120, 120, 120))
        image.putpixel((0, 0), (121, 120, 120))
        image.save(self.root / 'shots' / '0.png')
        self.assertAccepted()

    def test_dark_but_real_image_accepted(self):
        # No brightness ceiling or floor: a dark, varied image is still a render.
        rng = random.Random(5)
        dark = Image.frombytes('RGB', (96, 80), bytes(rng.randrange(0, 40) for _ in range(96 * 80 * 3)))
        dark.save(self.root / 'shots' / '0.png')
        self.assertAccepted()

    def test_truncated_jpeg_rejected(self):
        data = noise(51, fmt='JPEG')
        (self.root / 'shots' / 'cut.jpg').write_bytes(data[: len(data) // 2])
        self.w['captures'][0]['file'] = 'shots/cut.jpg'
        self.light['file'] = 'shots/cut.jpg'
        self.assertLocal('does not fully decode')

    def test_header_only_png_rejected(self):
        data = noise(52)
        (self.root / 'shots' / 'fake.png').write_bytes(data[:40] + b'\x00' * 200)
        self.light['file'] = 'shots/fake.png'
        self.assertLocal('does not fully decode')

    def test_non_image_rejected(self):
        (self.root / 'shots' / 'text.png').write_bytes(b'not an image at all' * 10)
        self.light['file'] = 'shots/text.png'
        self.assertLocal('not a PNG or JPEG')

    def test_tiny_image_rejected(self):
        (self.root / 'shots' / '0.png').write_bytes(noise(1, size=(40, 40)))
        self.assertLocal('too small')


class UpstreamSuiteTests(unittest.TestCase):
    def test_pinned_upstream_suite_still_passes(self):
        path = v.ROOT / 'vendor' / 'painting-3d-world' / 'scripts' / 'test_world_evidence.py'
        upstream_spec = importlib.util.spec_from_file_location('upstream_tests', str(path))
        module = importlib.util.module_from_spec(upstream_spec)
        upstream_spec.loader.exec_module(module)
        suite = unittest.defaultTestLoader.loadTestsFromModule(module)
        self.assertGreater(suite.countTestCases(), 20)
        result = unittest.TextTestRunner(stream=io.StringIO(), verbosity=0).run(suite)
        self.assertTrue(result.wasSuccessful(), result.failures + result.errors)


if __name__ == '__main__':
    unittest.main(verbosity=2)
