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


class SimPage:
    """Kinematic stand-in for the viewer: Q/E turn 90 deg/s, W walks 2.7 m/s toward -Z at yaw 0, a drag turns
    0.225 deg per px (dx -> yaw, dy -> pitch). A wall may stop the walker. Time only advances in wait_for_timeout."""
    viewport_size = {'width': 960, 'height': 600}

    def __init__(self, pos=(0.0, 1.6, 0.0), yaw=0.0, wall_z=None):
        self.pos, self.yaw, self.pitch, self.wall_z = list(pos), yaw, 0.0, wall_z
        self.held, self.dragging, self.last = set(), False, None
        self.keyboard, self.mouse = self, self
        self.log = []
        self.pressed = 0

    def down(self, key=None):
        if key is None:
            self.dragging = True
            return
        self.held.add(key)
        self.pressed += 1

    def up(self, key=None):
        if key is None:
            self.dragging = False
        else:
            self.held.discard(key)

    def move(self, x, y):
        if self.dragging and self.last is not None:
            self.yaw = cap.wrap_deg(self.yaw + (x - self.last[0]) * cap.DRAG_DEG_PER_PX)
            self.pitch += (y - self.last[1]) * cap.DRAG_DEG_PER_PX
        self.last = (x, y)

    def wait_for_timeout(self, ms):
        import math
        t = 0
        while t < ms:
            dt = min(16.7, ms - t)
            t += dt
            turn = ('KeyQ' in self.held) - ('KeyE' in self.held)
            self.yaw = cap.wrap_deg(self.yaw + turn * 90 * dt / 1000)
            if 'KeyW' in self.held or 'KeyS' in self.held:
                f = (('KeyW' in self.held) - ('KeyS' in self.held)) * 2.7 * dt / 1000
                a = math.radians(self.yaw)
                nx, nz = self.pos[0] - math.sin(a) * f, self.pos[2] - math.cos(a) * f
                if self.wall_z is None or nz > self.wall_z:
                    self.pos[0], self.pos[2] = nx, nz
        self.log.append(ms)


class AimedSteps(unittest.TestCase):
    def runner(self, page):
        r = cap.Runner.__new__(cap.Runner)
        r.read = lambda p: {'position': [round(v, 3) for v in p.pos], 'yaw': round(p.yaw, 3), 'pitch': round(p.pitch, 3),
                            'ground': {'canStand': True}}
        r.point_open = lambda p, x, y, sel: {'hit': True}
        return r

    def go(self, page, step, limits=None):
        r = self.runner(page)
        record = {'trace': [], 'obstructions': [], 'snapshots': []}
        r.run_step(page, step, {'id': 't'}, 0, record, limits or {'obstruction_ratio': 0.35})
        return record

    def test_walk_to_arrives_within_tolerance_without_teleport(self):
        page = SimPage()
        rec = self.go(page, {'walk_to': [3.0, -4.0]})
        self.assertLess(((page.pos[0] - 3.0) ** 2 + (page.pos[2] + 4.0) ** 2) ** 0.5, 0.25)
        self.assertEqual(page.held, set())
        self.assertEqual(rec['trace'][0]['obstructed'], False)
        self.assertGreater(page.pressed, 1)  # turned with Q/E and walked with W

    def test_walk_to_behind_the_walker(self):
        page = SimPage()
        self.go(page, {'walk_to': [-1.0, 3.0]})
        self.assertLess(((page.pos[0] + 1.0) ** 2 + (page.pos[2] - 3.0) ** 2) ** 0.5, 0.25)

    def test_walk_to_reports_wall_and_releases_keys(self):
        page = SimPage(wall_z=-2.0)
        with self.assertRaisesRegex(cap.CaptureError, 'blocked: stopped at'):
            self.go(page, {'walk_to': [0.0, -6.0]})
        self.assertEqual(page.held, set())

    def test_expected_obstruction_is_not_an_error(self):
        page = SimPage(wall_z=-2.0)
        rec = self.go(page, {'walk_to': [0.0, -6.0], 'expect_obstruction': True})
        self.assertEqual(rec['obstructions'], [])

    def test_face_toward_aims_by_drag(self):
        page = SimPage()
        self.go(page, {'face_toward': [-4.0, 2.2, -4.0]})
        yaw, pitch = cap.aim_angles(page.pos, [-4.0, 2.2, -4.0])
        self.assertLess(abs(page.yaw - yaw), 1.6)
        self.assertLess(abs(page.pitch - pitch), 1.6)

    def test_walk_is_smooth_enough(self):
        page = SimPage()
        self.go(page, {'walk_to': [0.0, -5.0]})
        self.assertLessEqual(max(page.log), 60)  # no single blind wait longer than ~60 ms

    def test_helpers(self):
        self.assertAlmostEqual(cap.bearing_yaw([0, 0, 0], 0, -5), 0)
        self.assertAlmostEqual(cap.bearing_yaw([0, 0, 0], -5, 0), 90)  # left of -Z is +yaw

    def test_plan_validation_and_waypoint_expansion(self):
        route = {'id': 'r', 'waypoints': [[1, -2], [2, -3]], 'look_at': [0, 1, -9], 'steps': [{'snapshot': 's'}]}
        cap.expand_route(route)
        self.assertEqual([next(iter(s)) for s in route['steps']], ['walk_to', 'walk_to', 'face_toward', 'snapshot'])
        problems = []
        cap.check_routes({'limits': {'require_end_regions': False, 'max_route_seconds': 40,
                                     'max_walk_video_seconds': 80}, 'settle_ms': 700,
                          'routes': [{'id': 'a', 'steps': [{'walk_to': [1]}]},
                                     {'id': 'b', 'steps': [{'face_toward': [1, 2, 3]}, {'walk_to': [0, 0]}]}]},
                         problems)
        self.assertEqual(len(problems), 1)
        self.assertIn('walk_to needs [x, z]', problems[0])


if __name__ == '__main__':
    unittest.main()
