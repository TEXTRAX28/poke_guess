import base64
import json
import string
from collections import Counter

from fontTools.ttLib import TTFont
from PIL import Image, ImageSequence

from battle.config import ROOT
from battle.families import reachable
from scripts.numeral_sheet import CUTS, FONTS, SIZES, face
from scripts.front_bounds import COMPACT


def test_courtyard_sprite_manifest_matches_source_pixels():
    assets = ROOT / "web/assets/sprites"
    data = json.loads((assets / "bounds.json").read_text())
    for pose, extension in [("front", "png"), ("animated", "gif"), ("grounded", "webp"), ("compact", "png")]:
        assert set(data[pose]) == {p.stem for p in (assets / pose).glob("*." + extension)}
        for species, measure in data[pose].items():
            if int(species) not in reachable():
                continue
            with Image.open(assets / pose / f"{species}.{extension}") as sprite:
                silhouette = Image.new("L", sprite.size)
                boxes = []
                for frame in ImageSequence.Iterator(sprite):
                    alpha = frame.convert("RGBA").getchannel("A")
                    silhouette.paste(255, mask=alpha)
                    box = alpha.getbbox()
                    if box:
                        boxes.append(box)
                        if pose == "grounded":
                            assert box[3] == sprite.height, (species, "ground contact")
                x, y, right, bottom = silhouette.getbbox()
                assert measure[:4] == [x, y, right - x, bottom - y]
                if len(measure) == 5:
                    assert min(b[3] - b[1] for b in boxes) == measure[4]
                rows = base64.b64decode(data["edge"][f"{pose}/{species}"])
                mask = silhouette.crop((x, y, right, bottom))
                assert list(rows) == [
                    max((i + 1 for i in range(mask.width) if mask.getpixel((i, j))), default=0)
                    for j in range(mask.height)
                ]
            if pose == "compact":
                with (
                    Image.open(assets / f"animated/{species}.gif") as source,
                    Image.open(assets / pose / f"{species}.png") as output,
                ):
                    source.seek(COMPACT[int(species)][0])
                    original = Counter(pixel for pixel in source.convert("RGBA").getdata() if pixel[3])
                    assert original == Counter(pixel for pixel in output.getdata() if pixel[3])


def test_shipped_lettering_and_numeral_proof():
    with Image.open(ROOT / "web/assets/pokeguess.png") as mark:
        assert mark.size == (104, 16)
        assert {c[:3] for _, c in mark.getcolors() if c[3]} == {
            (255, 240, 206),
            (233, 175, 85),
            (23, 45, 53),
            (52, 89, 74),
        }
    with Image.open(ROOT / "docs/numerals-contact-sheet.png") as sheet:
        assert sheet.width >= 1600 and sheet.height > 700
    for _, filename in CUTS:
        for size in SIZES:
            shipped = face((FONTS / filename).read_bytes(), size)
            for group in ("71T", "58S", "0O", "1I"):
                assert len({tuple(shipped.getmask(c)) for c in group}) == len(group)


def test_reading_alphabet_uses_square_cells_including_pokemon_names():
    with TTFont(FONTS / "field-text.woff") as font:
        cell = font["head"].unitsPerEm // 8
        cmap = font.getBestCmap()
        for char in string.ascii_letters + string.digits + string.punctuation + "ÉèéñŌōū♀♂’…":
            glyph = font["glyf"][cmap[ord(char)]]
            coords, ends, _ = glyph.getCoordinates(font["glyf"])
            assert coords, char
            assert all(x % cell == y % cell == 0 for x, y in coords), char
            start = 0
            for end in ends:
                points = list(coords[start:end + 1])
                for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1]):
                    assert x1 == x2 or y1 == y2, char
                start = end + 1
        assert len({font["hmtx"][cmap[ord(d)]][0] for d in string.digits}) == 1
