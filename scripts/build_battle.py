"""Build a distributable, offline FastAPI application and enforce its asset budgets."""

import gzip
import hashlib
import json
import zipfile

from battle.config import ROOT, RULES
from battle.content import compile_library, release, validate
from battle.import_data import read_archive
from battle.moves import availability_table
from scripts.front_bounds import measure_fronts

CLIENT = (
    "battle-ui.js",
    "battle-client.js",
    "scene.js",
    "trainer-house.js",
    "companion.js",
    "move-fx.js",
    "move-controls.js",
    "icons.js",
    "pixels.js",
    "unicode-ranges.js",
    "fonts/unicode.css",
    "fonts/field-last.woff",
    "fonts/unifont-pixel.woff",
    "fonts/unifont_upper-pixel.woff",
    "fonts/unifont-OFL.txt",
    "trainer.js",
    "pokedex.js",
    "front.js",
    "sprites/bounds.json",
    "pixel-glyphs.js",
    "fonts/field-regular.woff",
    "fonts/field-bold.woff",
    "fonts/field-caption.woff",
    "fonts/field-tiny.woff",
    "legacy-result.js",
    "battle.css",
    "battle-mark.svg",
    "pokeguess.png",
)


def build():
    if not __debug__:
        raise ValueError("Run validation with Python assertions enabled")
    facts = read_archive("facts.json.gz")
    data = release()
    validate(data, facts)
    assert data["questions"] == compile_library(facts)[0]
    assets = ROOT / "web/assets"
    locks = json.loads((ROOT / "battle/assets.lock.json").read_text())["files"]
    locks.update(json.loads((ROOT / "battle/dex-art.json").read_text())["files"])
    for name, digest in locks.items():
        assert hashlib.sha256((assets / name).read_bytes()).hexdigest() == digest, name
    home_art = measure_fronts(assets, locks)
    for pose, pool in (("front", "OPPONENT_POOL"), ("back", "PARTNER_POOL")):
        lo, hi = RULES[pool]
        assert all(f"sprites/{pose}/{n}.png" in locks for n in range(lo, hi + 1))
    js_bytes = sum(len(gzip.compress((assets / n).read_bytes())) for n in CLIENT if n.endswith(".js"))
    art_bytes = sum(
        (assets / f).stat().st_size for f in ("scene.js", "trainer-house.js", "move-fx.js")
    ) + sum(
        max(f.stat().st_size for f in (assets / "sprites" / pose).glob("*.png")) for pose in ("back", "front")
    )
    assert js_bytes < 100_000 and art_bytes < 400_000, (js_bytes, art_bytes)

    dest = ROOT / "dist/pokeguess.zip"
    dest.parent.mkdir(exist_ok=True)
    table = availability_table()
    assert table in (ROOT / "FIELD_UPDATE.md").read_text(encoding="utf8"), "Partner report needs regeneration"
    (dest.parent / "partner-moves.md").write_text(table + "\n", encoding="utf8")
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
            "README.md",
            "DECISIONS.md",
            "FIELD_UPDATE.md",
            "ROUND3_REPORT.md",
            "web/index.html",
            "catalogue/bank.json",
        )
    ]
    parts.extend(p for p in (ROOT / "battle").rglob("*") if p.is_file() and "__pycache__" not in p.parts)
    parts.extend(assets / n for n in (*CLIENT, *locks))
    parts.extend(home_art)
    parts.extend(p for p in (ROOT / "verification/field").glob("*") if p.suffix in {".png", ".json"})
    parts.extend(p for p in (ROOT / "docs").rglob("*") if p.suffix in {".png", ".json"})
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for p in sorted(parts):
            item = zipfile.ZipInfo(p.relative_to(ROOT).as_posix(), (2026, 11, 26, 0, 0, 0))
            archive.writestr(item, p.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
    print(f"Offline build: {dest.name}, {dest.stat().st_size:,} bytes; {len(locks)} verified assets.")
    print(
        f"Client JavaScript {js_bytes:,} bytes gzipped; scene code and largest sprite pair {art_bytes:,} bytes."
    )


if __name__ == "__main__":
    build()
