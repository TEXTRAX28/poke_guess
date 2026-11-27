"""Render the previous and shipped game digits at every live text size from the WOFF files."""

import io
import itertools
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "web/assets/fonts"
SIZES = (16, 18, 20, 24, 32)
CUTS = [("Round-three Pixelify Sans", "field-regular.woff"), ("PokeGuess Field", "field-text.woff")]
GROUPS = ("aoecs", "CO0", "ilI1", "178", "58S", "8B", "7T")
SAMPLE = "0 1 2 3 4 5 6 7 8 9    S O I T / #"


def face(raw, size):
    sfnt = TTFont(io.BytesIO(raw))
    sfnt.flavor = None
    data = io.BytesIO()
    sfnt.save(data)
    return ImageFont.truetype(io.BytesIO(data.getvalue()), size)


def glyph_differences(raw, size):
    font = face(raw, size)
    masks = {}
    for char in set("".join(GROUPS)):
        cell = Image.new("L", (size * 2, size * 2))
        ImageDraw.Draw(cell).text((2, size), char, font=font, fill=255, anchor="ls")
        masks[char] = cell.point(lambda v: 255 if v >= 96 else 0)
    return {
        a + "/" + b: ImageChops.difference(masks[a], masks[b]).histogram()[255]
        for group in GROUPS for a, b in itertools.combinations(group, 2)
    }


def draw():
    width, height = 1600, 780
    paper, ink, forest, gold = "#fff0ce", "#172d35", "#34594a", "#e9af55"
    shipped = (FONTS / "field-text.woff").read_bytes()
    im = Image.new("RGB", (width, height), paper)
    pen = ImageDraw.Draw(im)
    heading, label = face(shipped, 32), face(shipped, 20)
    pen.rectangle((0, 0, width, 67), fill=ink)
    pen.text((28, 10), "PokeGuess numeral contact sheet", font=heading, fill=paper)
    pen.text((28, 83), "Face and size", font=label, fill=forest)
    pen.text((390, 83), "Digits, letters and symbols", font=label, fill=forest)
    pen.text((1100, 83), "In the game", font=label, fill=forest)
    y = 128
    for name, filename in CUTS:
        raw = (FONTS / filename).read_bytes()
        for size in SIZES:
            font = face(raw, size)
            pen.line((28, y, width - 28, y), fill="#c0baa4")
            pen.text((28, y + 12), f"{name}   {size}px", font=label, fill=ink)
            pen.text((390, y + 36), SAMPLE, font=font, fill=ink, anchor="ls")
            pen.text((1100, y + 36), "18s  3/7  #025  LV 16  +850", font=font, fill=ink, anchor="ls")
            y += 53
    pen.rectangle((0, y + 8, width, height), fill=ink)
    pen.text((28, y + 20), "PokeGuess Field   ·   24px", font=label, fill=gold)
    pen.text((28, y + 64), "7 questions  ·  25 seconds  ·  Daily #1  ·  1,240 / 1,500 XP", font=face(shipped, 24), fill=paper)
    im.save(ROOT / "docs/numerals-contact-sheet.png", optimize=True)
    for size in SIZES:
        differences = glyph_differences(shipped, size)
        assert min(differences.values()) > 0, differences
        print(f"{size}px: {len(differences)} confusable pairs differ; smallest difference {min(differences.values())} ink pixels.")


if __name__ == "__main__":
    draw()
