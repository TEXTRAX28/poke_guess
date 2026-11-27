"""Compare the actual shipped WOFF cuts before and after the numeral redraw."""

import io
import tempfile
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

if __package__:
    from .pixel_fonts import make
else:
    from pixel_fonts import make

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "web/assets/fonts"
SAMPLE = "0 1 2 3 4 5 6 7 8 9    S O I T / #"
CUTS = [
    ("Pixelify Sans · caption", "field-caption.woff"),
    ("Pixelify Sans · regular", "field-regular.woff"),
    ("Pixelify Sans · bold", "field-bold.woff"),
    ("Silkscreen", "field-tiny.woff"),
]
SIZES = (12, 16, 32)


def face(raw, size):
    sfnt = TTFont(io.BytesIO(raw))
    sfnt.flavor = None
    data = io.BytesIO()
    sfnt.save(data)
    return ImageFont.truetype(io.BytesIO(data.getvalue()), size)


def draw():
    width, row = 1792, 53
    paper, dark, muted, accent = "#fff8e6", "#172d35", "#4b625a", "#e9af55"
    im = Image.new("RGB", (width, 99 + len(CUTS) * len(SIZES) * row + 57), paper)
    pen = ImageDraw.Draw(im)
    label = ImageFont.truetype(str(FONTS / "pixelifysans.ttf"), 19)
    heading = ImageFont.truetype(str(FONTS / "pixelifysans.ttf"), 30)
    pen.rectangle((0, 0, width, 53), fill=dark)
    pen.text((22, 10), "PokeGuess   /   Numeral proofs", font=heading, fill=paper)
    pen.text((22, 66), "Face and size", font=label, fill=muted)
    for x, title in [(300, "Previous cut"), (1040, "Shipped cut")]:
        pen.text((x, 66), title, font=label, fill=muted)
    y = 99
    original_cuts = [("pixelifysans.ttf", 12, 350), ("pixelifysans.ttf", 16, 400),
                     ("pixelifysans.ttf", 16, 700), ("silkscreen.ttf", 8, 400)]
    for (family, file), (source, grid, weight) in zip(CUTS, original_cuts, strict=True):
        with tempfile.TemporaryDirectory() as temporary:
            prior = Path(temporary) / file
            make(source, prior, grid, weight, custom_digits=False)
            old = prior.read_bytes()
        new = (FONTS / file).read_bytes()
        for size in SIZES:
            pen.line((22, y, width - 22, y), fill="#c7ccad")
            pen.text((22, y + 17), f"{family}   {size}px", font=label, fill=dark)
            for x, raw in [(300, old), (1040, new)]:
                font = face(raw, size)
                assert font.getlength(SAMPLE) < 730
                pen.text((x, y + 34), SAMPLE, font=font, fill=dark, anchor="ls")
            shipped = face(new, size)
            for group in ["71T", "58S", "0O", "1I"]:
                images = [tuple(shipped.getmask(char)) for char in group]
                assert len(set(images)) == len(group), (file, size, group)
            y += row
    pen.rectangle((0, y, width, im.height), fill=dark)
    pen.text((22, y + 13), "In play", font=label, fill=accent)
    pen.text(
        (150, y + 13),
        "7 questions   25 seconds   DAILY #1   3/7   #025   125 pts",
        font=face((FONTS / "field-regular.woff").read_bytes(), 32),
        fill=paper,
    )
    target = ROOT / "docs/numerals-contact-sheet.png"
    target.parent.mkdir(exist_ok=True)
    im.save(target, optimize=True)


if __name__ == "__main__":
    draw()
