"""Small Pillow helpers shared by the tools (fonts, hashing, captions)."""
from __future__ import annotations

import hashlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent

INK = (38, 40, 31)
PAPER = (246, 241, 230)
MUTED = (112, 108, 96)
CLARET = (128, 36, 48)

_SANS = (
    '/System/Library/Fonts/Helvetica.ttc',
    '/System/Library/Fonts/Supplemental/Arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/dejavu/DejaVuSans.ttf',
    'C:/Windows/Fonts/arial.ttf',
)
_SANS_BOLD = (
    '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
    'C:/Windows/Fonts/arialbd.ttf',
)
_SERIF = (
    '/System/Library/Fonts/Supplemental/Georgia.ttf',
    '/System/Library/Fonts/Supplemental/Baskerville.ttc',
    '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
    'C:/Windows/Fonts/georgia.ttf',
)


def font(size: int, kind: str = 'sans'):
    """A TrueType font of the requested size, falling back to Pillow's own."""
    candidates = {'sans': _SANS, 'bold': _SANS_BOLD + _SANS, 'serif': _SERIF + _SANS}[kind]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=size)  # Pillow >= 10.1
    except TypeError:  # pragma: no cover - very old Pillow
        return ImageFont.load_default()


def sha256(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def text_size(draw: ImageDraw.ImageDraw, text: str, face) -> tuple[int, int]:
    left, top, right, bottom = draw.textbbox((0, 0), text, font=face)
    return right - left, bottom - top


def fit_text(draw: ImageDraw.ImageDraw, text: str, face, width: int) -> str:
    """Shorten text with an ellipsis so it fits in `width` pixels."""
    if text_size(draw, text, face)[0] <= width:
        return text
    while text and text_size(draw, text + '…', face)[0] > width:
        text = text[:-1]
    return text + '…'


def open_rgb(path: Path) -> Image.Image:
    with Image.open(path) as image:
        image.load()
        return image.convert('RGB')
