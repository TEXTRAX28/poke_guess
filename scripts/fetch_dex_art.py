"""Fetch and lock the additional *existing* front sprite files at the project's pinned revision."""

import concurrent.futures
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import quote
from PIL import Image
from battle.config import ROOT
from battle.pokedex import index
from scripts.fetch_battle_assets import SPRITES_REV, fetch

BASE = f"https://raw.githubusercontent.com/PokeAPI/sprites/{SPRITES_REV}/sprites/pokemon/"
ART = ROOT / "web/assets"
LOCK = ROOT / "battle/dex-art.json"


def build():
    old = json.loads(LOCK.read_text()) if LOCK.exists() else {}
    folder = "sprites/pokemon/versions/generation-v/black-white/animated"
    cache = ROOT / "var/source" / ("bw-tree-" + SPRITES_REV[:8] + ".json")
    if not cache.exists():
        url = "https://api.github.com/repos/PokeAPI/sprites/git/trees/" + SPRITES_REV
        for part in folder.split("/"):
            parent = json.loads(fetch(url))
            url = next(
                entry["url"] for entry in parent["tree"] if entry["type"] == "tree" and entry["path"] == part
            )
        tree = json.loads(fetch(url))
        if tree["truncated"]:
            raise ValueError("Incomplete upstream sprite tree")
        cache.write_text(json.dumps(tree["tree"]))
    listed = json.loads(cache.read_bytes())
    ids = {row["id"] for row in index()["species"]}
    animated = {
        int(Path(r["path"]).stem)
        for r in listed
        if r["path"].endswith(".gif") and Path(r["path"]).stem.isdecimal()
    } & ids
    jobs = []
    for row in index()["species"]:
        n = row["id"]
        if n in animated:
            jobs.append((f"sprites/animated/{n}.gif", f"versions/generation-v/black-white/animated/{n}.gif"))
        if not (ART / f"sprites/front/{n}.png").exists() or f"sprites/front/{n}.png" in old.get("files", {}):
            jobs.append((f"sprites/front/{n}.png", f"{n}.png"))

    def acquire(job):
        name, url = job
        dest = ART / name
        dest.parent.mkdir(exist_ok=True, parents=True)
        data = dest.read_bytes() if dest.exists() else fetch(BASE + quote(url, safe="/"))
        with Image.open(io.BytesIO(data)) as im:
            assert (
                im.format == ("GIF" if name.endswith("gif") else "PNG") and im.width > 0 and im.height > 0
            ), name
        sha = hashlib.sha256(data).hexdigest()
        if name in old.get("files", {}):
            assert sha == old["files"][name], name
        if not dest.exists():
            dest.write_bytes(data)
        return name, sha

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        files = dict(pool.map(acquire, jobs))
    # Include any already-cached later-generation fronts when resuming an interrupted first download.
    core = json.loads((ROOT / "battle/assets.lock.json").read_text())["files"]
    for row in index()["species"]:
        name = f"sprites/front/{row['id']}.png"
        if name not in core:
            files[name] = hashlib.sha256((ART / name).read_bytes()).hexdigest()
    LOCK.write_text(
        json.dumps(
            dict(revision=SPRITES_REV, animated=sorted(animated), files=files), indent=2, sort_keys=True
        )
        + "\n"
    )
    print(len(files), "additional local images;", len(animated), "animated fronts")


if __name__ == "__main__":
    build()
