"""Make the squint test, same-scale comparison and screenshot index from real Chrome captures."""

import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
CAPTURES = DOCS / "courtyard"


def compose():
    rows = json.loads((CAPTURES / "measurements.json").read_text())["rows"]
    row = next(r for r in rows if r["width"] == 1440 and r["id"] == 25)
    scene = Image.open(CAPTURES / row["file"]).convert("RGB")
    small = scene.resize((scene.width // 4, scene.height // 4), Image.Resampling.LANCZOS)
    small.save(DOCS / "title-quarter.png")
    small.filter(ImageFilter.GaussianBlur(0.65)).save(DOCS / "title-quarter-blurred.png")
    # The old wordmark occupies the first band of dark pixels in the central sky.
    old = Image.open(ROOT / "verification/field/home-1440x900.png").convert("RGB")
    scan = (250, 80, 1190, 215)
    mx = Image.new("L", old.size)
    pix = old.load()
    for y in range(scan[1], scan[3]):
        for x in range(scan[0], scan[2]):
            if pix[x, y] in {(23, 45, 53), (255, 240, 206), (120, 201, 198), (211, 110, 85)}:
                mx.putpixel((x, y), 255)
    left, top, right, bottom = mx.getbbox()
    old_crop = old.crop((left - 10, top - 10, right + 10, bottom + 10))
    title = row["title"]
    new_crop = scene.crop(
        tuple(
            round(title[q]) + off for q, off in [("left", -10), ("top", -10), ("right", 10), ("bottom", 10)]
        )
    )
    new_crop.save(DOCS / "title-crop.png")
    font = ImageFont.truetype(str(ROOT / "web/assets/fonts/pixelifysans.ttf"), 20)
    bg, fg = "#172d35", "#fff0ce"
    cw, ch = max(old_crop.width, new_crop.width) + 28, max(old_crop.height, new_crop.height) + 60
    compare = Image.new("RGB", (cw * 2, ch), bg)
    pen = ImageDraw.Draw(compare)
    for i, (label, img) in enumerate([("Previous title", old_crop), ("New title", new_crop)]):
        pen.text((cw * i + 14, 9), label, font=font, fill=fg)
        compare.paste(img, (cw * i + (cw - img.width) // 2, 39))
    compare.save(DOCS / "title-comparison.png", optimize=True)
    examples = [r for r in rows if r["file"]]
    board = Image.new("RGB", (1080, 5 * 207 + 39), bg)
    draw = ImageDraw.Draw(board)
    for col, row in enumerate(examples[:4]):
        draw.text((144 + col * 232, 8), row["name"], font=font, fill=fg)
    for i, row in enumerate(examples):
        col, block = i % 4, i // 4
        x, y = 142 + col * 232, 38 + block * 207
        if col == 0:
            draw.text((10, y + 64), str(row["width"]) + " ×", font=font, fill=fg)
            draw.text((10, y + 91), str(row["height"]), font=font, fill=fg)
        im = Image.open(CAPTURES / row["file"]).convert("RGB")
        im.thumbnail((221, 195), Image.Resampling.LANCZOS)
        board.paste(im, (x + (221 - im.width) // 2, y + (195 - im.height) // 2))
    board.save(DOCS / "courtyard-index.png", optimize=True)


if __name__ == "__main__":
    compose()
