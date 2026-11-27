"""Cache the chosen upstream files once. Runtime never needs these hosts."""

import argparse
import concurrent.futures
import hashlib
import io
import json
import struct
import sys
import time
import zipfile
from pathlib import Path
from urllib.error import URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "web/assets"
RULES = json.loads((ROOT / "battle/rules.json").read_text(encoding="utf-8"))
DATA_REV = "cd5f6c6232f23430aa6089896d96230f5f7ecef4"
SPRITES_REV = "c0542f7c51215d9672439012838c99f520596cbd"
FONTS_REV = "0eb7e7be6f65e356cfffd0de8caf3e74e4e9437c"


def fetch(url):
    for attempt in range(4):
        try:
            request = Request(quote(url, safe=":/?=&"), headers={"User-Agent": "PokeGuess-build/1"})
            with urlopen(request, timeout=40) as response:
                return response.read()
        except (URLError, TimeoutError):
            if attempt == 3:
                raise
            time.sleep(2**attempt)


def tables():
    cache = ROOT / "var/source"
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / ("pokeapi-" + DATA_REV[:8] + ".zip")
    if not archive.exists():
        archive.write_bytes(fetch("https://codeload.github.com/PokeAPI/pokeapi/zip/" + DATA_REV))
    with zipfile.ZipFile(io.BytesIO(archive.read_bytes())) as data:
        for name in data.namelist():
            if "/data/v2/csv/" in name and name.endswith(".csv"):
                (cache / Path(name).name).write_bytes(data.read(name))


def assets():
    from battle.families import reachable

    files = []
    lock = ROOT / "battle/assets.lock.json"
    previous = json.loads(lock.read_text())["files"] if lock.exists() else {}
    sprite_root = f"https://raw.githubusercontent.com/PokeAPI/sprites/{SPRITES_REV}/sprites/pokemon/versions/generation-v/black-white/"
    lo, hi = RULES["OPPONENT_POOL"]
    # Saved historical battles can still reference older, retired partner sprites.
    old_backs = {int(Path(name).stem) for name in previous if name.startswith("sprites/back/")}
    for pose, numbers in (("front", range(lo, hi + 1)), ("back", sorted(old_backs | set(reachable())))):
        for number in numbers:
            name = str(number) + ".png"
            files.append((f"sprites/{pose}/{name}", sprite_root + ("back/" if pose == "back" else "") + name))
    for family, file in (
        ("pixelifysans", "PixelifySans[wght].ttf"),
        ("silkscreen", "Silkscreen-Regular.ttf"),
    ):
        base = f"https://raw.githubusercontent.com/google/fonts/{FONTS_REV}/ofl/{family}/"
        files.extend([(f"fonts/{family}.ttf", base + file), (f"fonts/{family}-OFL.txt", base + "OFL.txt")])
    def acquire(item):
        name, url = item
        path = ASSETS / name
        path.parent.mkdir(parents=True, exist_ok=True)
        data = path.read_bytes() if path.exists() else fetch(url)
        if name.endswith(".png"):
            if data[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack(">II", data[16:24]) != (96, 96):
                raise ValueError("Unexpected Gen V sprite canvas: " + name)
        digest = hashlib.sha256(data).hexdigest()
        if previous.get(name, digest) != digest:
            raise ValueError("Asset differs from pinned manifest: " + name)
        if not path.exists():
            path.write_bytes(data)
        return name, digest

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as workers:
        hashes = dict(workers.map(acquire, files))
    from PIL import Image

    portraits: dict[str, dict[str, list[int]]] = {"front": {}, "back": {}}
    for name in hashes:
        if name.startswith("sprites/"):
            with Image.open(ASSETS / name) as image:
                bounds = image.convert("RGBA").getchannel("A").getbbox()
                if not bounds:
                    raise ValueError("Empty sprite: " + name)
                x, y, right, bottom = bounds
                portraits[name.split("/")[1]][Path(name).stem] = [x, y, right - x, bottom - y]
    payload = {"sprites": SPRITES_REV, "fonts": FONTS_REV, "files": hashes, "portraits": portraits}
    lock.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Verified {len(hashes)} local sprite and font files.")


if __name__ == "__main__":
    if not __package__:
        sys.path.insert(0, str(ROOT))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("part", choices=("data", "art", "all"), default="all", nargs="?")
    part = parser.parse_args().part
    if part in ("data", "all"):
        tables()
    if part in ("art", "all"):
        assets()
