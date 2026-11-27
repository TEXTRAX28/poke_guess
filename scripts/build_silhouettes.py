"""Make anonymous, transparent black clues from the game's bundled front sprites."""

import base64
from io import BytesIO

from PIL import Image

from battle.config import ROOT, RULES
from battle.import_data import DATA, write_archive


def build_masks():
    first, last = RULES["OPPONENT_POOL"]
    masks = {}
    for species in range(first, last + 1):
        with Image.open(ROOT / f"web/assets/sprites/front/{species}.png") as front:
            alpha = front.convert("RGBA").getchannel("A")
        # Keep only the occupied pixels. Both palette entries are black and index zero is transparent.
        mask = alpha.crop(alpha.getbbox()).point(lambda value: int(value > 0)).convert("P")
        mask.putpalette([0, 0, 0, 0, 0, 0])
        output = BytesIO()
        mask.save(output, format="PNG", bits=1, transparency=0)
        masks[str(species)] = base64.b64encode(output.getvalue()).decode("ascii")
    return masks


if __name__ == "__main__":
    write_archive(DATA / "silhouettes.json.gz", build_masks())
