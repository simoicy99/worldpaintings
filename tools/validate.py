"""Validate a world evidence manifest: pinned upstream checks plus local gates.

    python3 tools/validate.py evidence/paris/manifest.json [--require-passed]

1. Runs the pinned, unmodified upstream checker
   vendor/painting-3d-world/scripts/validate-world-evidence.py (structure,
   directions, routes, duplicate screenshots, strict pass rules).
2. Local evidence-file gate: every referenced image path must be relative,
   stay inside the manifest's directory (no '..', absolute paths or symlinks
   escaping it), exist, fully decode as a genuine PNG or JPEG, and not be a
   single-colour blank image.
3. Local lighting gate: every world needs checks.lighting with a boolean
   `passed`, a written observation (`note`, same text rule as upstream), `file` naming at
   least one inspected capture of that same world and `moved_file` naming at
   least one inspected route that actually moved. The two must be different
   files with different content. A world marked passed (or any world under
   --require-passed) cannot carry a failed or missing lighting result.

Like upstream, this checks evidence completeness, not visual fidelity. Only a
person (or reviewing agent) looking at the renders can judge them.

Requires Python 3.9+ and Pillow (pip install pillow) for full image decoding.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import io
import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
UPSTREAM = ROOT / 'vendor' / 'painting-3d-world' / 'scripts' / 'validate-world-evidence.py'

# Same movement threshold the upstream checker uses for routes.
MIN_ROUTE_MOVE = 0.3
MIN_IMAGE_SIDE = 64

PNG_SIGNATURE = b'\x89PNG\r\n\x1a\n'
JPEG_SIGNATURE = b'\xff\xd8\xff'


class Missing(Exception):
    """Raised when a required dependency is absent."""


def load_upstream():
    sys.dont_write_bytecode = True  # never leave __pycache__ inside the pinned vendor tree
    spec =importlib.util.spec_from_file_location('upstream_world_evidence', str(UPSTREAM))
    if spec is None or spec.loader is None:
        raise Missing('cannot load pinned upstream checker at ' + str(UPSTREAM))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def load_pillow():
    try:
        from PIL import Image, ImageFile
    except ImportError as exc:  # pragma: no cover - environment dependent
        raise Missing('Pillow is required for full image decoding: python3 -m pip install pillow') from exc
    ImageFile.LOAD_TRUNCATED_IMAGES = False  # truncated data must fail, never be padded
    return Image


def is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def vector3(value):
    return isinstance(value, list) and len(value) == 3 and all(is_number(v) for v in value)


def written(value):
    """Same text rule as the pinned upstream checker."""
    return isinstance(value, str) and len(value.strip()) >= 6 and value.strip() != '...'


class EvidenceFiles:
    """Resolves and decodes manifest image references once each."""

    def __init__(self, base: Path):
        self.base = base.resolve()
        self.cache: dict[str, tuple[Path | None, str | None, str | None]] = {}
        self.Image = load_pillow()

    def resolve(self, name):
        """Return (path, sha256, error) for a manifest file reference."""
        if not isinstance(name, str) or not name.strip():
            return None, None, 'missing file path'
        if name in self.cache:
            return self.cache[name]
        result = self._check(name)
        self.cache[name] = result
        return result

    def _check(self, name):
        if '\\' in name or name.startswith(('/', '~')) or Path(name).is_absolute():
            return None, None, 'evidence path must be relative to the manifest folder: ' + name
        if any(part == '..' for part in Path(name).parts):
            return None, None, 'evidence path may not use "..": ' + name
        candidate = self.base / name
        try:
            path = candidate.resolve(strict=True)
        except (OSError, RuntimeError):
            return None, None, 'evidence file does not exist: ' + name
        try:
            path.relative_to(self.base)
        except ValueError:
            return None, None, 'evidence path escapes the manifest folder: ' + name
        if not path.is_file():
            return None, None, 'evidence path is not a regular file: ' + name
        try:
            raw = path.read_bytes()
        except OSError as exc:
            return None, None, 'cannot read %s: %s' % (name, exc)
        problem = self._image_problem(raw)
        if problem:
            return None, None, '%s: %s' % (name, problem)
        return path, hashlib.sha256(raw).hexdigest(), None

    def _image_problem(self, raw):
        Image = self.Image
        if raw.startswith(PNG_SIGNATURE):
            expected = 'PNG'
        elif raw.startswith(JPEG_SIGNATURE):
            expected = 'JPEG'
        else:
            return 'not a PNG or JPEG file'
        try:
            with Image.open(io.BytesIO(raw)) as probe:
                if probe.format != expected:
                    return 'file signature does not match decoded format'
                probe.verify()  # structural pass (PNG chunk CRCs etc.)
            with Image.open(io.BytesIO(raw)) as image:
                image.load()  # full pixel decode; truncated or corrupt data raises
                width, height = image.size
                if min(width, height) < MIN_IMAGE_SIDE:
                    return 'image too small to inspect (%dx%d)' % (width, height)
                rgb = image.convert('RGB')
        except Image.DecompressionBombError:
            return 'image dimensions are implausibly large'
        except Exception as exc:  # Pillow raises many types for corrupt data
            return 'image does not fully decode (%s)' % exc.__class__.__name__
        if rgb.getcolors(1) is not None:  # every pixel exactly the same colour
            return 'blank placeholder image (a single flat colour)'
        return None


def file_refs(world):
    """Yield (label, file) for every image a world's manifest entry names."""
    label = str(world.get('id') or 'world')
    for c in world.get('captures') or []:
        if isinstance(c, dict) and 'file' in c:
            yield '%s/%s' % (label, c.get('view')), c.get('file')
    for i, r in enumerate(world.get('routes') or []):
        if isinstance(r, dict) and 'file' in r:
            yield '%s/route-%d' % (label, i + 1), r.get('file')
    checks = world.get('checks')
    if isinstance(checks, dict):
        for key, check in checks.items():
            if not isinstance(check, dict):
                continue
            for field in ('file', 'moved_file'):
                value = check.get(field)
                names = value if isinstance(value, list) else [value] if field in check else []
                for name in names:
                    yield '%s/checks.%s.%s' % (label, key, field), name


def as_list(value):
    if isinstance(value, str):
        return [value]
    if isinstance(value, list) and value and all(isinstance(v, str) for v in value):
        return value
    return None


def lighting_errors(world, files, require_passed):
    label = str(world.get('id') or 'world')
    must_pass = require_passed or world.get('status') == 'passed'
    errors = []
    checks = world.get('checks')
    lighting = checks.get('lighting') if isinstance(checks, dict) else None
    if not isinstance(lighting, dict):
        return [label + ': missing checks.lighting (separate lighting review is required)']
    pre = label + '/lighting: '

    passed = lighting.get('passed')
    if not isinstance(passed, bool):
        errors.append(pre + 'passed must be the boolean true or false')
    elif must_pass and passed is not True:
        errors.append(pre + 'lighting check failed; a passed world cannot carry failed lighting')

    if not written(lighting.get('note')):
        errors.append(pre + 'note must be a written observation of the lighting seen in the renders')

    def index(records):
        out = {}
        for record in records or []:
            if isinstance(record, dict):
                path, _, problem = files.resolve(record.get('file'))
                if path is not None and problem is None:
                    out.setdefault(path, record)
        return out

    captures = index(world.get('captures'))
    routes = index(world.get('routes'))
    chosen = {}
    for field, records, other, kind in (('file', captures, routes, 'capture'),
                                        ('moved_file', routes, captures, 'route')):
        names = as_list(lighting.get(field))
        if names is None:
            errors.append(pre + '%s must name at least one %s file of this world' % (field, kind))
            continue
        if len(set(names)) != len(names):
            errors.append(pre + field + ' lists the same file twice')
        for name in names:
            path, digest, problem = files.resolve(name)
            if problem:
                errors.append(pre + field + ': ' + problem)
                continue
            record = records.get(path)
            if record is None:
                where = ('it is a route image; use moved_file' if field == 'file'
                         else 'it is a direction capture; use file') if path in other else \
                        'it is not referenced by any %s record of this world' % kind
                errors.append(pre + '%s %s is not associated: %s' % (field, name, where))
                continue
            if record.get('inspected') is not True or not written(record.get('observation')):
                errors.append(pre + '%s %s points to a %s that was not visually inspected' % (field, name, kind))
            if must_pass and record.get('passed') is not True:
                errors.append(pre + '%s %s points to a %s that did not pass' % (field, name, kind))
            if kind == 'route':
                start, end = record.get('start'), record.get('end')
                if not (vector3(start) and vector3(end)) or math.dist(start, end) < MIN_ROUTE_MOVE:
                    errors.append(pre + 'moved_file %s points to a route without real movement' % name)
            chosen.setdefault(field, []).append((name, path, digest))

    still = chosen.get('file', [])
    moved = chosen.get('moved_file', [])
    for name_a, path_a, digest_a in still:
        for name_b, path_b, digest_b in moved:
            if path_a == path_b:
                errors.append(pre + 'file and moved_file must be different files (%s)' % name_a)
            elif digest_a == digest_b:
                errors.append(pre + 'file %s and moved_file %s have identical content' % (name_a, name_b))
    return errors


def validate(data, base, require_passed=False):
    """Return (upstream_errors, local_errors, world_summaries)."""
    upstream = load_upstream()
    up_errors, summaries = upstream.validate(data, base, require_passed)
    local = []
    worlds = data.get('worlds') if isinstance(data, dict) else None
    if isinstance(worlds, list):
        files = EvidenceFiles(base)
        seen_problems = set()
        for world in worlds:
            if not isinstance(world, dict):
                continue
            start = len(local)
            for label, name in file_refs(world):
                _, _, problem = files.resolve(name)
                if problem and (label, problem) not in seen_problems:
                    seen_problems.add((label, problem))
                    local.append(label + ': ' + problem)
            local.extend(lighting_errors(world, files, require_passed))
            for summary in summaries:
                if summary.get('id') == world.get('id'):
                    summary['local_gates_valid'] = len(local) == start
                    checks = world.get('checks')
                    lighting = checks.get('lighting') if isinstance(checks, dict) else None
                    summary['lighting_passed'] = lighting.get('passed') if isinstance(lighting, dict) else None
    return up_errors, local, summaries


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('--require-passed', action='store_true',
                        help='release mode: every world, check, capture and route must be passed')
    args = parser.parse_args(argv)
    try:
        data = json.loads(args.manifest.read_text(encoding='utf-8'))
        up_errors, local, worlds = validate(data, args.manifest.resolve().parent, args.require_passed)
    except Missing as exc:
        print(json.dumps({'error': str(exc)}, indent=2))
        return 2
    except (OSError, ValueError) as exc:
        up_errors, local, worlds = [str(exc)], [], []
    print(json.dumps({
        'mode': 'require-passed' if args.require_passed else 'default',
        'upstream_checker': str(UPSTREAM.relative_to(ROOT)),
        'evidence_structure_valid': not up_errors,
        'local_gates_valid': not local,
        'visual_judgment': 'Human inspection required; these tools do not assess image content.',
        'worlds': worlds,
        'errors': up_errors,
        'local_errors': local,
    }, ensure_ascii=False, indent=2))
    return 1 if (up_errors or local) else 0


if __name__ == '__main__':
    sys.exit(main())
