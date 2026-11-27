"""Restore the public checkout's pinned artwork and verify it before use."""

import concurrent.futures
import hashlib
import json
import os
import tempfile
import time
from pathlib import Path

import httpx

from battle.config import ROOT
from scripts.front_bounds import measure_fronts


def restore():
    assets = ROOT / "web/assets"
    core = json.loads((ROOT / "battle/assets.lock.json").read_bytes())
    extra = json.loads((ROOT / "battle/dex-art.json").read_bytes())
    if core["sprites"] != extra["revision"]:
        raise ValueError("Sprite manifests specify different upstream revisions")
    base = f"https://raw.githubusercontent.com/PokeAPI/sprites/{core['sprites']}/sprites/pokemon/"
    gen_v = "versions/generation-v/black-white/"
    files = {**core["files"], **extra["files"]}
    jobs = []
    for name, digest in files.items():
        if not name.startswith("sprites/"):
            continue
        _, pose, filename = name.split("/")
        upstream = (gen_v if name in core["files"] or pose == "animated" else "")
        upstream += (pose + "/" if pose != "front" else "") + filename
        jobs.append((name, digest, base + upstream))

    def acquire(job):
        name, digest, url = job
        dest = assets / name
        if dest.is_file() and hashlib.sha256(dest.read_bytes()).hexdigest() == digest:
            return
        for attempt in range(4):
            try:
                response = client.get(url)
                response.raise_for_status()
                break
            except (httpx.TransportError, httpx.HTTPStatusError) as exc:
                if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code < 500 and exc.response.status_code != 429:
                    raise
                if attempt == 3:
                    raise
                time.sleep(2**attempt)
        if hashlib.sha256(response.content).hexdigest() != digest:
            raise ValueError(f"Upstream bytes differ from the pinned manifest for {name}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as temp:
            temp.write(response.content)
        try:
            os.replace(temp.name, dest)
        finally:
            Path(temp.name).unlink(missing_ok=True)

    with httpx.Client(timeout=30, follow_redirects=True, headers={"User-Agent": "PokeGuess-build"}) as client:
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as workers:
            for count, _ in enumerate(workers.map(acquire, jobs), 1):
                if count % 500 == 0:
                    print(f"Verified {count}/{len(jobs)} source sprites", flush=True)
    courtyard = measure_fronts(assets, files)
    print(f"Verified {len(jobs)} source sprites and rebuilt {len(courtyard)} courtyard poses.")


if __name__ == "__main__":
    restore()
