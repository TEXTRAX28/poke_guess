"""Snap the bundled OFL fonts to a real 16 (Pixelify) or 8 (Silkscreen) pixel em."""

import json
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "web/assets/fonts"
SYMBOLS = {
    "♀": ["01110", "11011", "10001", "11011", "01110", "00100", "01110", "00100"],
    "♂": ["0001111", "0000011", "0000111", "0111000", "1101100", "1000100", "1101100", "0111000"],
    "▸": ["1000", "1100", "1110", "1111", "1110", "1100", "1000"],
    "▶": ["10000", "11000", "11100", "11110", "11111", "11110", "11100", "11000", "10000"],
    "◀": ["00001", "00011", "00111", "01111", "11111", "01111", "00111", "00011", "00001"],
    "▾": ["1111111", "0111110", "0011100", "0001000"],
    "★": ["0001000", "0011100", "1111111", "0111110", "0011100", "0110110", "0100010"],
}

# Digits share one design across both families. The narrow cut has a seven-row
# cap height; the body cut gains two rows and wider counters at 16px and up.
DIGITS = dict(zip("0123456789", [
    "01110 10001 10011 10101 11001 10001 01110",
    "00100 01100 10100 00100 00100 00100 11111",
    "01110 10001 00001 00010 00100 01000 11111",
    "11110 00001 00001 01110 00001 00001 11110",
    "00010 00110 01010 10010 11111 00010 00010",
    "11111 10000 10000 11110 00001 00001 11110",
    "00110 01000 10000 11110 10001 10001 01110",
    "11111 00001 00010 00010 00100 00100 01000",
    "01110 10001 10001 01110 10001 10001 01110",
    "01110 10001 10001 01111 00001 00010 01100",
]))
BODY_DIGITS = dict(zip("0123456789", [
    "011110 110011 100001 100011 101101 110001 100001 110011 011110",
    "001100 011100 101100 001100 001100 001100 001100 001100 111111",
    "011110 110011 000011 000011 000110 001100 011000 110000 111111",
    "111110 000011 000011 000110 011100 000110 000011 000011 111110",
    "000110 001110 011110 110110 100110 111111 000110 000110 000110",
    "111111 110000 110000 111110 000011 000011 000011 000011 111110",
    "001110 011000 110000 110000 111110 110011 110011 110011 011110",
    "111111 000011 000011 000110 000110 001100 001100 011000 011000",
    "011110 110011 110011 110011 011110 110011 110011 110011 011110",
    "011110 110011 110011 110011 011111 000011 000011 000110 011100",
]))


def make(source, target, grid, weight, *, custom_digits=True):
    em = 768 if grid == 12 else 1024
    original = TTFont(FONTS / source)
    face = ImageFont.truetype(str(FONTS / source), grid)
    if "fvar" in original:
        face.set_variation_by_axes([weight])
    cmap, glyphs, metrics = {}, {}, {}
    for char in [
        "\ufffd",
        *(chr(n) for n in sorted(set(original.getBestCmap()) | {ord(c) for c in SYMBOLS})),
    ]:
        name = ".notdef" if char == "\ufffd" else "u%06X" % ord(char)
        pen = TTGlyphPen(None)
        if char in SYMBOLS or (custom_digits and char in DIGITS):
            if char in DIGITS:
                rows = (BODY_DIGITS if grid == 16 else DIGITS)[char].split()
            else:
                rows = SYMBOLS[char]
            dots = [(x, y) for y, row in enumerate(rows) for x, v in enumerate(row) if v == "1"]
            top = len(rows)
            advance = len(rows[0]) + 1
            left = 0
        else:
            left, t, r, b = face.getbbox(char, anchor="ls")
            image = Image.new("L", (max(1, r - left), max(1, b - t)))
            ImageDraw.Draw(image).text((-left, -t), char, font=face, fill=255, anchor="ls")
            dots = [
                (x, y)
                for y in range(image.height)
                for x in range(image.width)
                if image.getpixel((x, y)) >= 100
            ]
            top, advance = -t, round(face.getlength(char))
        unit = em // grid
        for x, y in dots:
            x, y = (left + x) * unit, (top - y) * unit
            pen.moveTo((x, y))
            pen.lineTo((x + unit, y))
            pen.lineTo((x + unit, y - unit))
            pen.lineTo((x, y - unit))
            pen.closePath()
        glyphs[name] = pen.glyph()
        metrics[name] = (advance * unit, min(((left + x) * unit for x, y in dots), default=0))
        if name != ".notdef":
            cmap[ord(char)] = name
    fb = FontBuilder(em, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=em * 7 // 8, descent=-em // 4)
    family = "PokeGuess Pixelify" if source.startswith("pixelify") else "PokeGuess Silkscreen"
    if grid == 12:
        family += " Caption"
    style = "Bold" if weight == 700 else "Regular"
    fb.setupNameTable(
        dict(
            familyName=family,
            styleName=style,
            fullName=family + " " + style,
            psName=family.replace(" ", "") + "-" + style,
            copyright=original["name"].getDebugName(0),
            licenseDescription="SIL Open Font License 1.1. Grid-fitted for PokeGuess.",
        )
    )
    fb.setupOS2(
        sTypoAscender=em * 7 // 8,
        sTypoDescender=-em // 4,
        usWinAscent=em * 5 // 4,
        usWinDescent=em * 3 // 8,
        usWeightClass=weight,
    )
    fb.setupPost()
    fb.font.flavor = "woff"
    fb.font.recalcTimestamp = False
    fb.font["head"].created = fb.font["head"].modified = 3866961600
    fb.font.save(FONTS / target)


if __name__ == "__main__":
    make("pixelifysans.ttf", "field-regular.woff", 16, 400)
    make("pixelifysans.ttf", "field-bold.woff", 16, 700)
    make("pixelifysans.ttf", "field-caption.woff", 12, 350)
    make("silkscreen.ttf", "field-tiny.woff", 8, 400)
    paths = {
        c: "".join(f"M{x} {y}h1v1h-1z" for y, r in enumerate(rows) for x, b in enumerate(r) if b == "1")
        for c, rows in SYMBOLS.items()
    }
    (ROOT / "web/assets/pixel-glyphs.js").write_text(
        "// Generated by scripts/pixel_fonts.py.\nexport const glyphs = "
        + json.dumps(paths, ensure_ascii=False, indent=2)
        + ";\n",
        encoding="utf8",
    )
