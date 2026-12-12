"""Offline tests for tools/figure_view_check.py (no browser, no network).

    python3 tools/test_figure_view_check.py

Fixtures are synthetic 1092x657 frames with shared architecture and a different textured figure in each crop
for BEFORE (known bad) and AFTER (approved). They test the decision logic only. The thresholds are calibrated
on real frames by whoever runs the live controls.
"""
from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageStat

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('figure_view_check', str(Path(__file__).resolve().parent / 'figure_view_check.py'))
fv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fv)

WORLD = 'card-players'  # its two crops do not overlap
POSE_WORLD = 'madame-x'
ROIS = fv.WORLDS[WORLD]['rois']
FIRST, SECOND = ROIS


def architecture():
    rnd, im = random.Random(1), Image.new('RGB', fv.SIZE, (70, 62, 50))
    d = ImageDraw.Draw(im)
    for y in range(0, fv.SIZE[1], 40):
        for x in range(-(y // 40 % 2) * 60, fv.SIZE[0], 120):
            t = rnd.randint(-8, 8)
            d.rectangle((x + 2, y + 2, x + 117, y + 37), fill=(72 + t, 64 + t, 52 + t))
    return im


def paint(im, names, seed):
    """A textured 'figure' confined to each named crop; another seed is another art state."""
    rnd, out = random.Random(seed), im.copy()
    for name in names:
        box = tuple(round(f * s) for f, s in zip(ROIS[name], fv.SIZE + fv.SIZE))
        layer = out.copy()
        d = ImageDraw.Draw(layer)
        for _ in range(60):
            cx, cy, r = rnd.randint(box[0], box[2]), rnd.randint(box[1], box[3]), rnd.randint(10, 45)
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=tuple(rnd.randint(20, 235) for _ in range(3)))
        out.paste(layer.filter(ImageFilter.GaussianBlur(1.2)).crop(box), box)
    return out


def rerender(im, seed=7, shift=(0, 0), gain=1.02):
    """What a legitimate re-render looks like: grain, exposure drift, JPEG loss. Seeded, so identical every run."""
    rnd = random.Random(seed)
    im = ImageEnhance.Brightness(ImageChops.offset(im, *shift)).enhance(gain)
    noise = Image.merge('RGB', [Image.frombytes('L', im.size, rnd.randbytes(im.size[0] * im.size[1])).point(lambda v: 128 + (v - 128) // 21) for _ in range(3)])
    buf = io.BytesIO()
    ImageChops.add(im, noise, 1, -128).save(buf, 'JPEG', quality=80)
    return Image.open(io.BytesIO(buf.getvalue())).convert('RGB')


class Fixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.arch = architecture()
        cls.before = paint(cls.arch, ROIS, 11)
        cls.after = paint(cls.arch, ROIS, 22)

    def judge(self, cand, before=None, after=None):
        return fv.judge_frames(ROIS, cand, before or self.before, after or self.after)[1]

    def assertFails(self, failures, text):
        self.assertTrue(any(text in f for f in failures), '%r not in %r' % (text, failures))


class Decisions(Fixture):
    def test_exact_approved_frame_passes(self):
        self.assertEqual(self.judge(self.after), [])

    def test_rerendered_approved_frame_passes(self):
        for kw in ({}, dict(shift=(1, 0)), dict(gain=1.0), dict(gain=1.04, seed=3)):
            self.assertEqual(self.judge(rerender(self.after, **kw)), [], kw)

    def test_exact_old_frame_fails(self):
        got = self.judge(self.before)
        self.assertFails(got, 'nearer the known-bad BEFORE')
        self.assertEqual(len([f for f in got if 'differs from the approved AFTER' in f]), 2)

    def test_rerendered_old_frame_fails(self):
        self.assertFails(self.judge(rerender(self.before)), 'nearer the known-bad BEFORE')

    def test_blank_and_shifted_frames_fail(self):
        for colour in ((0, 0, 0), (70, 62, 50), (255, 255, 255)):
            self.assertFails(self.judge(Image.new('RGB', fv.SIZE, colour)), 'differs from the approved AFTER')
        for shift in ((10, 0), (0, -12), (-8, 6)):
            self.assertFails(self.judge(rerender(self.after, shift=shift)), 'differs from the approved AFTER')

    def test_absolute_error_ceiling_holds_even_when_low_frequency_agrees(self):
        grain = Image.frombytes('L', fv.SIZE, random.Random(5).randbytes(fv.SIZE[0] * fv.SIZE[1])).point(lambda v: 128 + (v - 128) // 6).convert('RGB')
        cand = ImageChops.add(self.after, grain, 1, -128)  # +-21 levels of grain, same average picture
        got, failures = fv.judge_frames(ROIS, cand, self.before, self.after)
        self.assertLess(got[FIRST]['lf_after'], fv.LF_MAX)
        self.assertGreater(got[FIRST]['mae_after'], fv.MAE_MAX)
        self.assertFails(failures, 'differs from the approved AFTER')

    def test_other_scene_fails(self):
        self.assertFails(self.judge(rerender(paint(architecture(), ROIS, 33))), 'differs from the approved AFTER')

    def test_empty_architecture_change_is_not_a_fix(self):
        cand = self.before.copy()
        ImageDraw.Draw(cand).rectangle((0, 0, 250, fv.SIZE[1]), fill=(120, 90, 60))  # left of both crops
        self.assertFails(self.judge(rerender(cand)), 'nearer the known-bad BEFORE')

    def test_empty_architecture_change_does_not_fail_a_fix(self):
        cand = rerender(self.after)
        ImageDraw.Draw(cand).rectangle((0, 0, 250, fv.SIZE[1]), fill=(30, 90, 140))
        self.assertEqual(self.judge(cand), [])

    def test_fix_confined_to_one_crop_passes_and_the_unchanged_crop_is_not_a_failure(self):
        after = paint(self.before, [FIRST], 22)  # repaired head, old good shoulder pixels kept
        got, failures = fv.judge_frames(ROIS, rerender(after), self.before, after)
        self.assertEqual(failures, [])
        self.assertLess(got[SECOND]['separation'], fv.SEP_MIN)
        self.assertGreater(got[FIRST]['separation'], fv.SEP_MIN)
        self.assertFails(self.judge(self.before, after=after), FIRST)

    def test_every_crop_is_held_to_the_approved_frame(self):
        cand = paint(self.after, [SECOND], 44)  # first crop right, second crop wrong
        got = self.judge(rerender(cand))
        self.assertFails(got, SECOND)
        self.assertFalse(any(f.startswith(FIRST) for f in got))

    def test_pair_without_a_separating_crop_is_reported(self):
        near = rerender(self.after, seed=5)
        self.assertFails(self.judge(rerender(self.after, seed=9), before=near), 'no crop separates')

    def test_per_crop_errors_are_reported(self):
        got = fv.judge_frames(ROIS, rerender(self.after), self.before, self.after)[0]
        self.assertEqual(set(got), set(ROIS))
        self.assertEqual(set(got[FIRST]), {'lf_after', 'mae_after', 'lf_before', 'mae_before', 'separation'})

    def test_crop_declarations(self):
        self.assertEqual(list(fv.WORLDS), ['socrates', 'card-players', 'madame-x'])
        for world in fv.WORLDS.values():
            self.assertEqual(len(world['rois']), 2)
            for x0, y0, x1, y1 in world['rois'].values():
                self.assertTrue(0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1)

    def test_crops_hold_figure_content_on_the_real_known_bad_frames(self):
        evidence = Path(__file__).resolve().parent.parent / 'evidence' / 'figure-reconstruction'
        for world, w in fv.WORLDS.items():
            frame = fv.load(evidence / (world + '-before.jpg'), world + ' BEFORE')
            for roi, box in w['rois'].items():
                self.assertGreater(ImageStat.Stat(fv.crop(frame, box).convert('L')).stddev[0], 8, (world, roi))


class Poses(unittest.TestCase):
    def reading(self, **over):
        x, y, z, yaw, pitch = fv.WORLDS[POSE_WORLD]['pose']
        r = dict(status='ready', position=[x, y, z], yaw=yaw, pitch=pitch, jump=dict(grounded=True, offset=0),
                 canvas=dict(pixelWidth=1092, pixelHeight=657, pixelRatio=1), start=dict(position=[0, y, 0]))
        return dict(r, **over)

    def test_each_measured_pose_passes(self):
        for world, w in fv.WORLDS.items():
            x, y, z, yaw, pitch = w['pose']
            self.assertEqual(fv.check_pose(self.reading(position=[x, y, z], yaw=yaw, pitch=pitch), w['pose']), [], world)

    def test_fallback_to_the_start_is_named(self):
        got = fv.check_pose(self.reading(position=[0, 1.6, 0], yaw=0, pitch=-8.6), fv.WORLDS[POSE_WORLD]['pose'])
        self.assertTrue(any('fell back' in p for p in got), got)

    def test_deviations_fail(self):
        for over in (dict(position=[1.3, 1.6, -4.4387]), dict(yaw=95.4), dict(yaw=94.7), dict(pitch=4.9), dict(status='loading'),
                     dict(jump=dict(grounded=False, offset=0.3)), dict(canvas=dict(pixelWidth=1092, pixelHeight=657, pixelRatio=2)),
                     dict(canvas=dict(pixelWidth=1000, pixelHeight=657, pixelRatio=1)), dict(position='x'), dict(yaw=None)):
            self.assertTrue(fv.check_pose(self.reading(**over), fv.WORLDS[POSE_WORLD]['pose']), over)
        self.assertTrue(fv.check_pose({}, fv.WORLDS[POSE_WORLD]['pose']))

    def test_yaw_wraps_and_rounding_is_tolerated(self):
        pose = (1.0, 1.6, 2.0, 359.9, 0.0)
        self.assertEqual(fv.check_pose(self.reading(position=[1.004, 1.6, 2.0], yaw=-0.05, pitch=0.05), pose), [])

    def test_live_capture_failures(self):
        pose = fv.WORLDS[POSE_WORLD]['pose']
        good = dict(reading=self.reading(), errors=[], stable=True)
        self.assertEqual(fv.live_problems(good, pose), [])
        self.assertEqual(fv.live_problems(dict(good, errors=['console: boom']), pose), ['browser error: console: boom'])
        self.assertEqual(fv.live_problems(dict(good, stable=False), pose), ['WebGL frame never stabilised'])
        self.assertTrue(fv.live_problems(dict(good, reading=self.reading(position=[0, 1.6, 0])), pose))

    def test_url(self):
        self.assertEqual(fv.view_url('http://127.0.0.1:5173', 'socrates'), 'http://127.0.0.1:5173/?world=socrates&view=right-aisle&review=1')
        self.assertEqual(fv.view_url('https://x.github.io/app/', 'card-players'), 'https://x.github.io/app/?world=card-players&view=blue-coat&review=1')
        for bad in ('file:///tmp/x', 'localhost:5173', 'http://h/?world=paris', 'http://h/#x', ''):
            with self.assertRaises(fv.Fail):
                fv.view_url(bad, 'socrates')


class Cli(Fixture):
    """The file-based path through main(), with baselines named by world."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        t = Path(self.tmp.name)
        self.base, self.src = t / 'evidence', t / 'frames'
        self.base.mkdir(), self.src.mkdir()
        self.before.save(self.base / (WORLD + '-before.jpg'), quality=95)
        self.after.save(self.base / (WORLD + '-after.jpg'), quality=95)
        self.baseline_bytes = {p.name: p.read_bytes() for p in self.base.iterdir()}

    def tearDown(self):
        self.tmp.cleanup()

    def run_cli(self, frame=None, *extra):
        if frame is not None:
            frame.save(self.src / (WORLD + '-candidate.png'))
        with contextlib.redirect_stdout(io.StringIO()) as so, contextlib.redirect_stderr(io.StringIO()) as se:
            code = fv.main(['--from', str(self.src), '--baselines', str(self.base), '--worlds', WORLD, *extra])
        return code, so.getvalue() + se.getvalue()

    def test_exact_approved_frame_passes_and_exact_old_frame_fails(self):
        # the approved baseline as stored (a decoded JPEG) is the positive control, the old one the negative
        self.assertEqual(self.run_cli(Image.open(self.base / (WORLD + '-after.jpg')).convert('RGB'))[0], 0)
        code, text = self.run_cli(Image.open(self.base / (WORLD + '-before.jpg')).convert('RGB'))
        self.assertEqual(code, 1)
        self.assertIn('foreground', text)
        self.assertIn('pose not verified', text)

    def test_baselines_are_never_touched(self):
        for frame in (self.before, self.after, Image.new('RGB', fv.SIZE)):
            self.run_cli(frame)
        self.assertEqual({p.name: p.read_bytes() for p in self.base.iterdir()}, self.baseline_bytes)

    def test_refuses_to_write_into_the_baselines(self):
        code, text = self.run_cli(self.after, '--out', str(self.base / 'results'))
        self.assertEqual(code, 1)
        self.assertFalse((self.base / 'results').exists())

    def test_report_is_written_when_asked(self):
        out = Path(self.tmp.name) / 'out'
        self.assertEqual(self.run_cli(rerender(self.after), '--out', str(out))[0], 0)
        report = json.loads((out / 'report.json').read_text())
        self.assertTrue(report['passed'])
        self.assertIn('lf_after', report['results'][0]['rois'][FIRST])

    def test_bad_inputs_fail_and_name_the_file(self):
        (self.base / (WORLD + '-after.jpg')).rename(self.base / 'x.jpg')
        code, text = self.run_cli(self.after)
        self.assertEqual(code, 1)
        self.assertIn(WORLD + '-after.jpg', text)
        (self.base / 'x.jpg').rename(self.base / (WORLD + '-after.jpg'))
        self.assertEqual(self.run_cli(self.after.resize((1090, 657)))[0], 1)
        (self.src / (WORLD + '-candidate.png')).write_bytes(b'not an image')
        self.assertIn('unreadable', self.run_cli()[1])
        (self.src / (WORLD + '-candidate.png')).unlink()
        self.assertEqual(self.run_cli()[0], 1)
        Image.new('RGB', (546, 328)).save(self.base / (WORLD + '-before.jpg'))
        self.assertIn('BEFORE baseline is 546x328', self.run_cli(self.after)[1])

    def test_usage_errors_exit_two(self):
        with contextlib.redirect_stderr(io.StringIO()):
            for argv in ([], ['--base', 'http://h/'], ['--from', str(self.src), '--worlds', 'paris']):
                with self.assertRaises(SystemExit) as cm:
                    fv.main(argv)
                self.assertEqual(cm.exception.code, 2)


if __name__ == '__main__':
    unittest.main()
