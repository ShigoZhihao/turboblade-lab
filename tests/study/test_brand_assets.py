"""Checks the rendered brand files in web/brand (made by scripts/render_brand.py)."""
from pathlib import Path

import pytest
from PIL import Image

BRAND = Path(__file__).resolve().parents[2] / 'web' / 'brand'
ICONS = {'icon-512.png': 512, 'icon-192.png': 192, 'icon-64.png': 64, 'icon-32.png': 32, 'icon-16.png': 16}
SPLASH = {'splash-art.png': (800, 480), 'splash-art@2x.png': (1600, 960)}
BUDGET = 600_000  # bytes, all PNG and ICO files together
CORNER_RED = (0x9A, 0x1F, 0x10)


def rgba(name):
    return Image.open(BRAND / name).convert('RGBA')


def test_all_files_exist():
    for name in [*ICONS, *SPLASH, 'favicon.ico', 'README.md']:
        assert (BRAND / name).is_file(), name


@pytest.mark.parametrize('name,size', ICONS.items())
def test_icon_size_and_opaque_square_corners(name, size):
    im = rgba(name)
    assert im.size == (size, size)
    w = size - 1
    for x, y in [(0, 0), (w, 0), (0, w), (w, w)]:
        assert im.getpixel((x, y))[3] == 255, (name, x, y)
    assert im.getextrema()[3] == (255, 255), 'icon must be fully opaque'


@pytest.mark.parametrize('name,size', SPLASH.items())
def test_splash_size_and_right_corners(name, size):
    im = rgba(name)
    assert im.size == size
    w, h = size
    for x, y in [(w - 1, 0), (w - 1, h - 1)]:
        px = im.getpixel((x, y))
        assert px[3] == 255
        assert all(abs(a - b) <= 4 for a, b in zip(px[:3], CORNER_RED)), (name, (x, y), px)


def test_favicon_sizes():
    ico = Image.open(BRAND / 'favicon.ico')
    assert {(16, 16), (32, 32), (48, 48)} <= set(ico.info['sizes'])


def test_total_size_budget():
    total = sum(f.stat().st_size for f in BRAND.iterdir() if f.suffix in ('.png', '.ico'))
    assert total < BUDGET, total
