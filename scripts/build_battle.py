"""Build a distributable, offline FastAPI application and enforce its asset budgets."""

import gzip
import hashlib
import json
import re
import subprocess
import zipfile

from battle.config import ROOT, RULES
from battle.content import compile_library, release, validate
from battle.families import reachable
from battle.import_data import read_archive
from battle.moves import availability_table
from scripts.build_partners import validate as validate_partners
from scripts.build_silhouettes import build_masks
from scripts.front_bounds import measure_fronts
from scripts.readme import README, split_section


def release_bytes(path):
    """Normalize source line endings while preserving original artwork, fonts and licences."""
    data = path.read_bytes()
    if path.suffix in {".py", ".sql", ".js", ".css", ".html", ".svg", ".json", ".md"} or path.name in {
        "requirements.txt", ".env.example",
    }:
        return data.replace(b"\r\n", b"\n")
    return data


def client_files(assets):
    """Collect browser modules (including literal dynamic imports) and local CSS assets."""
    included = set()
    pending = [
        assets / name
        for name in (
            "battle-ui.js",
            "battle.css",
            "battle-mark.svg",
            "pokeguess.png",
            "sprites/bounds.json",
            "fonts/dotgothic16-OFL.txt",
            "fonts/unifont-OFL.txt",
        )
    ]
    while pending:
        path = pending.pop().resolve()
        if path in included:
            continue
        if not path.is_relative_to(assets) or not path.is_file():
            raise ValueError(f"Invalid client dependency: {path}")
        included.add(path)
        if path.suffix == ".js":
            references = re.findall(r"""["'](\.{1,2}/[^"'\n]+\.js)["']""", path.read_text(encoding="utf8"))
        elif path.suffix == ".css":
            css = path.read_text(encoding="utf8")
            references = re.findall(r"""url\(\s*["']?([^'")\s]+)["']?\s*\)""", css)
            references.extend(re.findall(r"""@import\s+["']([^"']+)["']""", css))
        else:
            continue
        pending.extend(path.parent / name for name in references)
    return included


def check_distribution(archive):
    for name in archive.namelist():
        if name.startswith(("devtools/", "scripts/", "tests/", ".git/", "var/")):
            raise ValueError(f"Development file in release: {name}")
        data = archive.read(name)
        if name.endswith(".gz"):
            data = gzip.decompress(data)
        if any(marker in data for marker in (b"RESET TODAY", b"dev:set-xp")):
            raise ValueError(f"Development control in release: {name}")


def build(destination=None):
    if not __debug__:
        raise ValueError("Run validation with Python assertions enabled")
    facts = read_archive("facts.json.gz")
    data = release()
    validate(data, facts)
    assert data["questions"] == compile_library(facts)[0]
    validate_partners()
    assert read_archive("silhouettes.json.gz") == build_masks(), "Rebuild the silhouette clues from the front sprites"
    subprocess.run(["node", str(ROOT / "scripts/check-shipped-type.cjs")], cwd=ROOT, check=True)
    assets = ROOT / "web/assets"
    locks = json.loads((ROOT / "battle/assets.lock.json").read_text())["files"]
    locks.update(json.loads((ROOT / "battle/dex-art.json").read_text())["files"])
    for name, digest in locks.items():
        assert hashlib.sha256((assets / name).read_bytes()).hexdigest() == digest, name
    home_art = measure_fronts(assets, locks)
    lo, hi = RULES["OPPONENT_POOL"]
    assert all(f"sprites/front/{n}.png" in locks for n in range(lo, hi + 1))
    assert all(f"sprites/back/{n}.png" in locks for n in reachable())
    client = client_files(assets)
    js_bytes = sum(len(gzip.compress(release_bytes(path))) for path in client if path.suffix == ".js")
    art_bytes = sum(
        (assets / f).stat().st_size for f in ("scene.js", "trainer-house.js", "move-fx.js")
    ) + sum(
        max(f.stat().st_size for f in (assets / "sprites" / pose).glob("*.png")) for pose in ("back", "front")
    )
    assert js_bytes < 100_000 and art_bytes < 400_000, (js_bytes, art_bytes)

    dest = destination or ROOT / "dist/pokeguess.zip"
    dest.parent.mkdir(exist_ok=True)
    table = availability_table()
    (dest.parent / "partner-moves.txt").write_text(table + "\n", encoding="utf8", newline="\n")
    parts = [
        ROOT / n
        for n in (
            "run.py",
            "server.py",
            "engine.py",
            "matcher.py",
            "db_schema.sql",
            "content_admin.py",
            "requirements.txt",
            ".env.example",
            "web/index.html",
            "catalogue/bank.json",
        )
    ]
    parts.extend(
        p
        for p in (ROOT / "battle").rglob("*")
        if p.suffix in {".sql", ".py", ".json", ".gz"} and p.name != "partner-source.json.gz"
    )
    parts.extend(client)
    parts.extend((ROOT / "web").glob("*.js"))
    parts.extend(assets / n for n in locks if n.startswith("sprites/"))
    parts.extend(home_art)
    entries = {p.relative_to(ROOT).as_posix(): p for p in parts}
    _, guide, _ = split_section(README.read_text(encoding="utf8"), "release-guide")
    release_guide = ("# Run PokeGuess\n\n" + guide).encode("utf8")
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name in sorted([*entries, "README.md"]):
            item = zipfile.ZipInfo(name, (2026, 11, 26, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            data = release_guide if name == "README.md" else release_bytes(entries[name])
            archive.writestr(item, data, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(dest) as archive:
        check_distribution(archive)
    print(f"Offline build: {dest.name}, {dest.stat().st_size:,} bytes; {len(locks)} verified assets.")
    print(
        f"Client JavaScript {js_bytes:,} bytes gzipped; scene code and largest sprite pair {art_bytes:,} bytes."
    )
    return dest


if __name__ == "__main__":
    build()
