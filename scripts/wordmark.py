"""Draw the courtyard sign at native resolution. One character is one square pixel."""

from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
LETTERS = {
    "P": [
        "#######.", "########", "##....##", "##....##", "##....##", "########",
        "#######.", "##......", "##......", "##......", "##......", "##......",
    ],
    "O": [
        ".######.", "########", "##....##", "##....##", "##....##", "##....##",
        "##....##", "##....##", "##....##", "##....##", "########", ".######.",
    ],
    "K": [
        "##.....##", "##....###", "##...###.", "##..###..", "##.###...", "#####....",
        "#####....", "##.###...", "##..###..", "##...###.", "##....###", "##.....##",
    ],
    "E": [
        "########", "########", "##......", "##......", "##......", "#######.",
        "#######.", "##......", "##......", "##......", "########", "########",
    ],
    "G": [
        ".#######.", "#########", "##.....##", "##.......", "##.......", "##.......",
        "##..#####", "##..#####", "##.....##", "##.....##", "#########", ".#######.",
    ],
    "U": [
        "##....##", "##....##", "##....##", "##....##", "##....##", "##....##",
        "##....##", "##....##", "##....##", "##....##", "########", ".######.",
    ],
    "S": [
        ".######.", "########", "###...##", "##......", "###.....", ".#####..",
        "..#####.", ".....###", "......##", "##...###", "########", ".######.",
    ],
}


def draw():
    positions = []
    x = 1
    for i, letter in enumerate("POKEGUESS"):
        rows = LETTERS[letter]
        positions.append((x, rows, "#fff0ce" if i < 4 else "#e9af55"))
        x += len(rows[0]) + (5 if i == 3 else 3)
    size = (x, 16)
    fill = Image.new("RGBA", size)
    for start, rows, color in positions:
        mask = Image.new("L", size)
        for y, row in enumerate(rows, 1):
            for dx, ink in enumerate(row):
                if ink == "#":
                    mask.putpixel((start + dx, y), 255)
        fill.paste(color, (0, 0, *size), mask)
    outline = fill.getchannel("A").filter(ImageFilter.MaxFilter(3))
    sign = Image.new("RGBA", size)
    sign.paste("#34594a", (2, 2, size[0] + 2, size[1] + 2), outline)
    sign.paste("#172d35", (0, 0, *size), outline)
    sign.alpha_composite(fill)
    sign.save(ROOT / "web/assets/pokeguess.png", optimize=True)
    print(f"POKEGUESS bitmap: {size[0]} × {size[1]}")


if __name__ == "__main__":
    draw()
