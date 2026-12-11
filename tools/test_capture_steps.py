"""Regression: Runner.run_step must handle trace rows for drag steps (no step_trace) without KeyError,
while still recording obstructed movement holds."""
from __future__ import annotations

import importlib.util
import sys
import time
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
    0.225 deg per px (dx -> yaw, dy -> pitch). A wall may stop the walker. Time only advances in wait_for_timeout;
    lag_ms is extra time every wait really takes (a host under CPU competition that polls late)."""
    viewport_size = {'width': 960, 'height': 600}

    def __init__(self, pos=(0.0, 1.6, 0.0), yaw=0.0, wall_z=None, lag_ms=0, gain=None, spikes=None):
        self.pos, self.yaw, self.pitch, self.wall_z = list(pos), yaw, 0.0, wall_z
        self.held, self.dragging, self.last = set(), False, None
        self.keyboard, self.mouse = self, self
        self.log = []
        self.pressed = 0
        self.keys = []
        self.points = []
        self.lag_ms, self.spikes, self.waits = lag_ms, dict(spikes or {}), 0
        self.gain = cap.DRAG_DEG_PER_PX if gain is None else gain

    def down(self, key=None):
        if key is None:
            self.dragging = True
            return
        self.held.add(key)
        self.pressed += 1
        self.keys.append(key)

    def up(self, key=None):
        if key is None:
            self.dragging = False
        else:
            self.held.discard(key)

    def move(self, x, y):
        if self.dragging and self.last is not None:
            self.yaw = cap.wrap_deg(self.yaw + (x - self.last[0]) * self.gain)
            self.pitch += (y - self.last[1]) * self.gain
        self.last = (x, y)
        self.points.append((x, y))

    def wait_for_timeout(self, ms):
        import math
        extra = self.lag_ms + self.spikes.get(self.waits, 0)
        self.waits += 1
        ms += extra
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
        self.log.append(ms - extra)


class AimedSteps(unittest.TestCase):
    def runner(self, page):
        r = cap.Runner.__new__(cap.Runner)
        r.read = lambda p: {'position': [round(v, 3) for v in p.pos], 'yaw': round(p.yaw, 3), 'pitch': round(p.pitch, 3),
                            'ground': {'canStand': True}}
        r.point_open = lambda p, x, y, sel: {'hit': True}
        r.stage_box = lambda p: (0.0, 0.0, float(p.viewport_size['width']), float(p.viewport_size['height']))
        r.frames = lambda p, n=3: None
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
        self.assertGreater(page.pressed, 0)  # walked with W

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
        # Polls stay at 25 ms; the only longer blind waits are the bounded W sub-holds near the waypoint.
        self.assertLessEqual(max(page.log), cap.WALK_SUBHOLD_MAX_MS)
        self.assertLessEqual(sorted(page.log)[len(page.log) // 2], 60)

    def test_late_host_turns_by_drag_and_lands_on_waypoints(self):
        # Trouville route-2 shape: a Q/E hold polled every 25 ms + 110 ms of host lag overshoots ~12 degrees per
        # poll. Stage drags turn by pixels, so the same lag cannot spoil the aim; W sub-holds bound the overshoot.
        page = SimPage(yaw=-159.0, lag_ms=110)
        r = self.runner(page)
        record = {'trace': [], 'obstructions': [], 'snapshots': []}
        start = list(page.pos)
        for i, wp in enumerate([[0.9, 2.6], [1.8, 5.4], [3.0, 9.0], [3.0, 13.9]]):
            r.run_step(page, {'walk_to': wp}, {'id': 'route-2'}, i, record, {'obstruction_ratio': 0.35})
            self.assertLessEqual(((page.pos[0] - wp[0]) ** 2 + (page.pos[2] - wp[1]) ** 2) ** 0.5, 0.2, wp)
        self.assertNotIn('KeyQ', page.keys)
        self.assertNotIn('KeyE', page.keys)
        self.assertEqual(set(page.keys), {'KeyW'})
        self.assertEqual(page.held, set())
        self.assertFalse(page.dragging)
        self.assertEqual(record['obstructions'], [])
        self.assertTrue(all(0 < x < page.viewport_size['width'] and 0 < y < page.viewport_size['height']
                            for x, y in page.points))
        self.assertTrue(all(row['turn_drags'] >= 1 for row in record['trace'][:1]))
        # The route's path length is every measured hold displacement, at least the straight legs.
        legs = sum(((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** 0.5 for a, b in zip(
            [[start[0], start[2]], [0.9, 2.6], [1.8, 5.4], [3.0, 9.0]], [[0.9, 2.6], [1.8, 5.4], [3.0, 9.0], [3.0, 13.9]]))
        total = cap.path_length(start, record['trace'], page.pos)
        self.assertGreaterEqual(total, legs - 0.4)
        self.assertAlmostEqual(total, sum(row['path_m'] for row in record['trace']), places=2)

    def test_late_host_overshooting_hold_walks_back(self):
        page = SimPage(spikes={0: 700})  # the host stalls on the first poll: the hold runs ~2 m, past 1.5 m
        rec = self.go(page, {'walk_to': [0.0, -1.5]})
        self.assertLessEqual(abs(page.pos[2] + 1.5), 0.2)
        row = rec['trace'][0]
        self.assertGreaterEqual(row['overshoots'], 1)
        self.assertGreater(row['path_m'], row['moved_m'] + 0.5)  # the way back is counted as walked

    def test_late_host_wall_is_still_reported(self):
        page = SimPage(wall_z=-2.0, lag_ms=110)
        with self.assertRaisesRegex(cap.CaptureError, 'blocked: stopped at'):
            self.go(page, {'walk_to': [0.0, -6.0]})
        self.assertEqual(page.held, set())

    def test_drag_that_is_not_ordinary_mouse_look_fails(self):
        page = SimPage(yaw=-120.0, gain=cap.DRAG_DEG_PER_PX * 0.5)
        with self.assertRaisesRegex(cap.CaptureError, 'ordinary mouse sensitivity'):
            self.go(page, {'walk_to': [0.0, -3.0]})

    def test_half_turn_drag_wraps_to_the_same_angle(self):
        # +800 px is a genuine 180 degree turn that reads back as -180 in wrapped yaw
        page = SimPage(yaw=0.0)
        r = self.runner(page)
        reading = r.turn_to(page, lambda rd: 180.0, 1.0, time.monotonic() + 60)
        self.assertLessEqual(abs(cap.wrap_deg(reading['yaw'] - 180.0)), 1.0)
        # a half-gain drag at the same angle is still rejected
        page = SimPage(yaw=0.0, gain=cap.DRAG_DEG_PER_PX * 0.5)
        with self.assertRaisesRegex(cap.CaptureError, 'ordinary mouse sensitivity'):
            self.runner(page).turn_to(page, lambda rd: 180.0, 1.0, time.monotonic() + 60)

    def test_turn_time_is_credited_but_bounded(self):
        clock = [1000.0]
        real = cap.time.monotonic
        cap.time.monotonic = lambda: clock[0]
        try:
            # Overshoot a 4 m approach by 0.5 m; every turn costs 3 s of slow-laptop real time.
            page = SimPage(pos=(0.0, 1.6, -4.5), yaw=0.0)
            r = self.runner(page)
            orig = r.drag_look

            def slow_drag(*a, **k):
                clock[0] += 3.0
                return orig(*a, **k)
            r.drag_look = slow_drag
            record = {'trace': [], 'obstructions': [], 'snapshots': []}
            r.run_step(page, {'walk_to': [0.6, -4.0], 'timeout_ms': 4000}, {'id': 't'}, 0, record,
                       {'obstruction_ratio': 0.35})
            self.assertLessEqual(((page.pos[0] - 0.6) ** 2 + (page.pos[2] + 4.0) ** 2) ** 0.5, 0.25)
            # a walk that never gets there still times out once the credit is spent
            page = SimPage(yaw=0.0)
            r = self.runner(page)
            r.read = lambda p: (clock.__setitem__(0, clock[0] + 5.0), {'position': [0.0, 1.6, 0.0], 'yaw': 0.0,
                                'pitch': 0.0, 'ground': {'canStand': True}})[1]
            with self.assertRaisesRegex(cap.CaptureError, 'timed out'):
                r.walk_to(page, {'walk_to': [0.0, -4.0], 'timeout_ms': 4000}, {'id': 't'}, 0,
                          {'trace': [], 'obstructions': []}, {'obstruction_ratio': 0.35})
        finally:
            cap.time.monotonic = real

    def test_drag_sensitivity_matches_controls(self):
        import math
        import re
        src = (HERE.parent / 'src' / 'controls.ts').read_text(encoding='utf-8')
        m = re.search(r'MOUSE_LOOK_RADIANS_PER_PX\s*=\s*Math\.PI\s*/\s*(\d+)', src)
        self.assertIsNotNone(m)
        self.assertAlmostEqual(cap.DRAG_DEG_PER_PX, math.degrees(math.pi / int(m.group(1))))

    def test_aborted_walk_keeps_its_travel_in_path_length(self):
        trace = [{'position': [0, 0, 3], 'path_m': 3.0}, {'position': [0, 0, 4], 'path_m': 2.0}]
        self.assertEqual(cap.path_length([0, 0, 0], trace, [0, 0, 5]), 6.0)
        self.assertEqual(cap.path_length([0, 0, 0], [{'position': [3, 0, 4]}], [3, 0, 4]), 5.0)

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
