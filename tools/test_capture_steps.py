"""Regression: Runner.run_step must handle trace rows for drag steps (no step_trace) without KeyError,
while still recording obstructed movement holds."""
from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('capture_steps_under_test', str(HERE / 'capture' / 'capture.py'))
cap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cap)


class FakeKeyboard:
    def __init__(self, page): self.page = page
    def down(self, key): pass
    def up(self, key): pass


class FakeMouse:
    def move(self, x, y): pass
    def down(self): pass
    def up(self): pass


class FakePage:
    """Reports positions from a queue; a hold 'moves' only as far as the next queued position."""
    viewport_size = {'width': 800, 'height': 600}

    def __init__(self, positions):
        self.positions = list(positions)
        self.keyboard, self.mouse = FakeKeyboard(self), FakeMouse()

    def wait_for_timeout(self, ms): pass


class RunStepTrace(unittest.TestCase):
    def runner(self, page):
        r = cap.Runner.__new__(cap.Runner)
        r.read = lambda p: {'position': p.positions.pop(0), 'yaw': 0, 'pitch': 0, 'ground': {'canStand': True}}
        r.point_open = lambda p, x, y, sel: {'hit': True}
        return r

    def run_steps(self, steps, positions):
        page = FakePage(positions)
        r = self.runner(page)
        record = {'trace': [], 'obstructions': [], 'snapshots': []}
        for i, step in enumerate(steps):
            r.run_step(page, step, {'id': 't'}, i, record, {'obstruction_ratio': 0.5})
        return record

    def test_drag_row_has_obstructed_false_and_does_not_raise(self):
        rec = self.runner and self.run_steps([{'drag': [0, 85], 'ms': 600}], [[0, 1.6, 0], [0, 1.6, 0]])
        self.assertIs(rec['trace'][0]['obstructed'], False)
        self.assertEqual(rec['obstructions'], [])

    def test_free_walk_then_drag_succeeds(self):
        rec = self.run_steps([{'hold': ['KeyW'], 'ms': 2000}, {'drag': [10, 0], 'ms': 100}],
                             [[0, 1.6, 0], [0, 1.6, -5.3], [0, 1.6, -5.3], [0, 1.6, -5.3]])
        self.assertEqual(rec['obstructions'], [])

    def test_blocked_hold_is_still_recorded_unless_expected(self):
        rec = self.run_steps([{'hold': ['KeyW'], 'ms': 2000}], [[0, 1.6, 0], [0, 1.6, -0.4]])
        self.assertEqual(len(rec['obstructions']), 1)
        rec = self.run_steps([{'hold': ['KeyW'], 'ms': 2000, 'expect_obstruction': True}], [[0, 1.6, 0], [0, 1.6, -0.4]])
        self.assertEqual(rec['obstructions'], [])


if __name__ == '__main__':
    unittest.main()
