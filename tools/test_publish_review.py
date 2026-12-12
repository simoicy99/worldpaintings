"""Regression tests for tools/publish_review.py walk links.

    python3 tools/test_publish_review.py

Times are shaped like real capture.json files: video_window_s is on the raw
screencast clock and walks.mp4 is trimmed to start at walk_video.start_s.
"""
from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('publish_review', str(HERE / 'publish_review.py'))
pr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pr)

# (trim start_s, movie seconds, [window1, window2]) as recorded for two worlds
PARIS = (0.93, 28.40, [[1.23, 22.06], [22.06, 28.85]])
HIROSHIGE = (1.16, 41.84, [[1.46, 17.29], [17.29, 42.48]])


class TrimWindows(unittest.TestCase):
    def test_subtracts_trim_from_both_ends(self):
        for trim, dur, wins in (PARIS, HIROSHIGE):
            got = [pr.trim_window(w, trim, dur, 'w') for w in wins]
            self.assertEqual(got[0][1], got[1][0])               # still contiguous
            self.assertAlmostEqual(got[0][0], wins[0][0] - trim, 2)
            self.assertTrue(all(0 <= a < b <= dur for a, b in got))

    def test_exact_values(self):
        self.assertEqual([pr.trim_window(w, PARIS[0], PARIS[1], 'w') for w in PARIS[2]],
                         [(0.30, 21.13), (21.13, 27.92)])

    def test_old_method_overruns_the_movie(self):
        # the unadjusted times written before the fix ran past the trimmed file
        self.assertGreater(PARIS[2][1][1], PARIS[1])
        self.assertGreater(HIROSHIGE[2][1][1], HIROSHIGE[1])

    def test_clamps_rounding_only(self):
        self.assertEqual(pr.trim_window([1.2, 29.4], 0.93, 28.40, 'w')[1], 28.4)   # 28.47, 0.07 over
        self.assertEqual(pr.trim_window([0.90, 5], 0.93, 10, 'w')[0], 0.0)         # -0.03
        self.assertEqual(pr.trim_window([1, 11.1], 0.5, 10.4, 'w')[1], 10.4)       # +0.2 over

    def test_rejects(self):
        bad = [[1, 2, 3], 'ab', None, [float('nan'), 5], [1, float('inf')], [True, 5], ['1', 5],
               [5, 5], [6, 5], [0.0, 5], [2, 2.05], [50, 60], [1, 40]]
        for w in bad:
            with self.assertRaises(pr.Fail, msg=repr(w)):
                pr.trim_window(w, 1.0, 28.4, 'w')


class Names(unittest.TestCase):
    def test_named_ids_and_plan_target(self):
        self.assertEqual(pr.route_name({'id': 'route-1-wedge'}, {}, 1), 'Wedge')
        plan = {'route-2': {'target': 'red-bow-dancer'}}
        self.assertEqual(pr.route_name({'id': 'route-2'}, plan, 2), 'Red bow dancer')
        self.assertEqual(pr.route_name({'id': 'route-1'}, {}, 1), 'Walk 1')


class IndexLinks(unittest.TestCase):
    def test_fragments(self):
        plan = {'id': 'paris', 'ref': {'title': 'T', 'artist': 'A', 'date': '', 'museum': '', 'record': '', 'rights': ''},
                'walks': [{'name': 'Wedge', 'start': 0.3, 'end': 21.13, 'still': 'route-1-end.jpg'},
                          {'name': 'Pair', 'start': 21.13, 'end': 27.92, 'still': 'route-2-end.jpg'}],
                'anchor': False, 'revision': 'abcdef012', 'emulated': True, 'phone': '390×844 CSS px'}
        page = pr.render_index([plan], None)
        self.assertIn('paris/walks.mp4#t=0.30,21.13"', page)
        self.assertIn('paris/walks.mp4#t=21.13,27.92"', page)


class FigureReview(unittest.TestCase):
    """--figure-review with synthetic temporary evidence (no repository files)."""
    JPEG = b'\xff\xd8\xff\xe0' + b'x' * 16 + b'\xff\xd9'
    MP4 = b'\x00\x00\x00\x18ftypisom' + b'\x00' * 8 + b'moov' + b'mdat'

    def fixture(self, root: Path):
        d = root / 'evidence' / pr.FIGURE_DIR
        d.mkdir(parents=True)
        for name in pr.FIGURE_FILES:
            data = (self.JPEG if name.endswith('.jpg') else self.MP4 if name.endswith('.mp4')
                    else b'{}' if name.endswith('.json') else b'<!doctype html>')
            (d / name).write_bytes(data)
        return root / 'evidence', d

    def test_exports_every_declared_file(self):
        with tempfile.TemporaryDirectory() as t:
            ev, _ = self.fixture(Path(t))
            errors = []
            copies = pr.plan_figure_review(ev, errors)
            self.assertEqual(errors, [])
            self.assertEqual([n for _, n in copies], list(pr.FIGURE_FILES))
            self.assertEqual(len(pr.FIGURE_FILES), 16)
            self.assertEqual(pr.atomic_write(Path(t) / 'out' / pr.FIGURE_DIR / 'phone-check.jpg', src=copies[0][0]), 'written')

    def test_missing_or_empty_fails_clearly(self):
        with tempfile.TemporaryDirectory() as t:
            ev, d = self.fixture(Path(t))
            (d / 'geometry-comparisons.jpg').unlink()
            (d / 'socrates-aisle.mp4').write_bytes(b'')
            errors = []
            pr.plan_figure_review(ev, errors)
            self.assertEqual(len(errors), 2)
            self.assertIn('geometry-comparisons.jpg', errors[0])
            self.assertIn('socrates-aisle.mp4', errors[1])

    def test_index_link_is_opt_in(self):
        plan = {'id': 'paris', 'ref': {'title': 'T', 'artist': 'A', 'date': '', 'museum': '', 'record': '', 'rights': ''},
                'walks': [], 'anchor': False, 'revision': 'abcdef012', 'emulated': True, 'phone': 'p'}
        self.assertNotIn('figure-reconstruction', pr.render_index([plan], None))
        page = pr.render_index([plan], None, True)
        self.assertEqual(page.count('figure-reconstruction/index.html'), 1)


class WalkaroundReview(unittest.TestCase):
    """--walkaround-review with synthetic temporary evidence (no repository media)."""
    JPEG = FigureReview.JPEG
    MP4 = FigureReview.MP4
    IDS = ['circus-sideshow', 'paris']

    def fixture(self, root: Path, change=None):
        d = root / 'evidence' / pr.WALK_DIR
        d.mkdir(parents=True)
        for name in (*pr.WALK_FILES, 'paris.jpg', 'sky-1.jpg'):
            (d / name).write_bytes(self.MP4 if name.endswith('.mp4') else self.JPEG)
        data = {'version': 1, 'method': 'fixture <method>', 'metrics': {'extra': 1},
                'worlds': [{'id': 'circus-sideshow', 'status': 'repaired', 'observation': 'a & b'},
                           {'id': 'paris', 'status': 'reviewed', 'observation': 'c', 'comparison': 'paris.jpg'}],
                'skySheets': [{'file': 'sky-1.jpg', 'label': 'fixture sheet'}]}
        if change:
            change(data, d)
        (d / 'review.json').write_text(json.dumps(data))
        return root / 'evidence', d

    def plan(self, change=None, ids=None):
        with tempfile.TemporaryDirectory() as t:
            ev, _ = self.fixture(Path(t), change)
            errors = []
            walk = pr.plan_walk_review(ev, ids or self.IDS, errors)
            return walk, ' | '.join(errors)

    def test_copies_declared_files_and_renders_escaped_links(self):
        walk, errors = self.plan()
        self.assertEqual(errors, '')
        self.assertEqual({n for _, n in walk['copies']}, {'review.json', *pr.WALK_FILES, 'paris.jpg', 'sky-1.jpg'})
        ref = {'title': 'T<', 'artist': 'A', 'date': ''}
        page = pr.render_walk_review([{'id': i, 'ref': ref} for i in self.IDS], walk)
        for part in ('fixture &lt;method&gt;', 'a &amp; b', 'T&lt;', '../../?world=paris&amp;view=walkaround',
                     'view=seller-profile', 'view=ticket-window', 'href="../paris/compare-front.jpg"',
                     'href="paris.jpg"', 'href="sky-1.jpg"', "url('../../fonts/"):
            self.assertIn(part, page)
        self.assertNotIn('<img src="paris.jpg"', page)  # rows link, they do not load images

    def test_rejects_bad_input(self):
        def world(**kw):
            return lambda data, d: data['worlds'][1].update(kw)
        cases = {
            'version must be 1': lambda data, d: data.update(version=True),
            'method must be': lambda data, d: data.update(method=' '),
            'status must be': world(status=['repaired']),
            'observation must be': world(observation=3),
            "comparison must be 'paris.jpg'": world(comparison='../paris.jpg'),
            'duplicate world': lambda data, d: data['worlds'].append(data['worlds'][1]),
            'ids not in this export: nowhere': world(id='nowhere'),
            'does not cover: paris': lambda data, d: data['worlds'].pop(),
            'skySheets[0] needs': lambda data, d: data['skySheets'][0].update(file='../sky-1.jpg'),
            'duplicate sky sheet': lambda data, d: data['skySheets'].append(data['skySheets'][0]),
            'phone.jpg': lambda data, d: (d / 'phone.jpg').unlink(),
            'not a complete JPEG': lambda data, d: (d / 'sky-1.jpg').write_bytes(self.JPEG[:-2]),
            'seller-after.jpg: unreadable': lambda data, d: (d / 'seller-after.jpg').write_bytes(b'x'),
            'is not an MP4': lambda data, d: (d / 'stage-walk.mp4').write_bytes(self.JPEG),
        }
        for message, change in cases.items():
            walk, errors = self.plan(change)
            self.assertIsNone(walk, message)
            self.assertIn(message, errors)

    def test_failure_writes_nothing_and_index_link_is_opt_in(self):
        with tempfile.TemporaryDirectory() as t:
            ev, _ = self.fixture(Path(t))
            (ev / pr.WALK_DIR / 'review.json').write_text('{"version": 1, "version": 1}')
            errors = []
            self.assertIsNone(pr.plan_walk_review(ev, self.IDS, errors))
            self.assertIn('duplicate object key', errors[0])
            out = Path(t) / 'out'
            self.assertEqual(pr.main(['--out', str(out), '--evidence', str(ev), '--walkaround-review', 'paris']), 1)
            self.assertFalse(out.exists())
        plan = {'id': 'paris', 'ref': {'title': 'T', 'artist': 'A', 'date': '', 'museum': '', 'record': '', 'rights': ''},
                'walks': [], 'anchor': False, 'revision': 'abcdef012', 'emulated': True, 'phone': 'p'}
        self.assertNotIn('walkaround', pr.render_index([plan], None))
        self.assertEqual(pr.render_index([plan], None, walkaround=True).count('walkaround/index.html'), 1)


if __name__ == '__main__':
    unittest.main()
