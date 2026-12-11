"""Regression tests for tools/publish_review.py walk links.

    python3 tools/test_publish_review.py

Times are shaped like real capture.json files: video_window_s is on the raw
screencast clock and walks.mp4 is trimmed to start at walk_video.start_s.
"""
from __future__ import annotations

import importlib.util
import sys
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


if __name__ == '__main__':
    unittest.main()
