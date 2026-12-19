#!/usr/bin/env python3
"""Derive the tab, home-screen and install icons from the brand mark.

The mark is one PNG cut at three sizes by hand; everything else the site and the
manifest need is generated here so a new cut only means dropping in three files
and re-running this.
"""
from PIL import Image

PAPER = (246, 242, 234)
BRAND = "assets/brand"
ICONS = "assets/icons"


def flatten(im, size):
    """Home-screen icons: iOS paints black behind transparency, so sit the mark on paper."""
    canvas = Image.new("RGB", (size, size), PAPER)
    m = im.convert("RGBA").resize((size, size), Image.LANCZOS)
    canvas.paste(m, (0, 0), m)
    return canvas


def maskable(mark, size=512, fill=0.74):
    """Android masks the icon to a shape: keep the mark inside the safe zone."""
    inner = int(size * fill)
    canvas = Image.new("RGB", (size, size), PAPER)
    m = mark.convert("RGBA").resize((inner, inner), Image.LANCZOS)
    off = (size - inner) // 2
    canvas.paste(m, (off, off), m)
    return canvas


def faint(mark, alpha=0.10):
    """The page watermark: the mark with its own alpha scaled to 10%, so the
    placement is pure CSS and the paper shows through at exactly that strength."""
    m = mark.copy().convert("RGBA")
    m.putalpha(m.getchannel("A").point(lambda v: int(round(v * alpha))))
    return m


mark512 = Image.open(f"{BRAND}/rz-mark-512.png").convert("RGBA")
mark180 = Image.open(f"{BRAND}/rz-mark-180.png").convert("RGBA")

flatten(mark180, 180).save(f"{BRAND}/apple-touch-icon-180.png", optimize=True)
flatten(mark180, 180).save(f"{ICONS}/apple-touch-icon-180.png", optimize=True)
mark512.resize((192, 192), Image.LANCZOS).save(f"{ICONS}/icon-192.png", optimize=True)
mark512.save(f"{ICONS}/icon-512.png", optimize=True)
maskable(mark512).save(f"{ICONS}/icon-maskable-512.png", optimize=True)
faint(mark512).save(f"{BRAND}/rz-mark-10.png", optimize=True)

for p in [f"{BRAND}/favicon-32.png", f"{BRAND}/rz-mark-512.png", f"{BRAND}/rz-mark-180.png", f"{BRAND}/rz-mark-10.png",
          f"{BRAND}/apple-touch-icon-180.png", f"{ICONS}/icon-192.png", f"{ICONS}/icon-512.png",
          f"{ICONS}/icon-maskable-512.png", f"{ICONS}/apple-touch-icon-180.png"]:
    im = Image.open(p)
    print(f"{p:44s} {im.mode:5s} {im.size}")
