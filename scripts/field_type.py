"""Build the field's reading face and the six-candidate, self-contained type specimen."""

import base64
import hashlib
import io
import json
import re
import shutil
from html import escape

from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

from battle.config import ROOT
from scripts.fetch_battle_assets import FONTS_REV, fetch
from scripts.field_letters import alphabet
from scripts.numeral_sheet import glyph_differences

FONTS = ROOT / "web/assets/fonts"
DOCS = ROOT / "docs"
READING_FACE = "PokeGuess Field"
REQUIRED = "é♀♂'.:-·/#"
SIZES = (16, 18, 20, 24)
SAMPLES = (
    "Name a Pokémon that evolves from another species in the Coastal Kalos Pokédex.",
    "Copy result · Other difficulty · Unlimited game",
    "aoeciu nm rn li ij",
    "Il1 O0 5S 8B 7T",
    "Nidoran♀ Farfetch'd Mr. Mime Pokémon",
    "LV 16 · 1,240 / 1,500 XP",
)
ALPHABET_PROOF = (
    ("ABCDEFGHI", "JKLMNOPQR", "STUVWXYZ"),
    ("abcdefghi", "jklmnopqr", "stuvwxyz"),
    ("1234567890", "?!.,:;()’", "/%-+=<>@#"),
)
# Each digest identifies the original, unmodified Google Fonts binary at FONTS_REV.
SOURCES = {
    "dotgothic16": ("DotGothic16", "DotGothic16-Regular.ttf", "3ad9af88726d42b40f7f365f0dcac785af73cf20ea6f1d5b44e57cc21150b8f1"),
    "vt323": ("VT323", "VT323-Regular.ttf", "cf4de751ada78ceac033dbe16a687742939995b77bc2a052ae17a4957958594d"),
    "jersey10": ("Jersey 10", "Jersey10-Regular.ttf", "db9cbd091617048a145d249daa2b815fe7083be6ab66ac26626e21a4e01c3e82"),
    "tiny5": ("Tiny5", "Tiny5[BLED,JITT,ROND,wdth,wght].ttf", "588626f2c1b164f55927c0d8123f4bc134651aad7d257da68fc19b0824b0d8fa"),
    "pressstart2p": ("Press Start 2P", "PressStart2P-Regular.ttf", "034c77f1f05ec89421e4a63f0e3a4ca1ecf852cc6d2bf611f126f275728e017d"),
}
LICENCES = {
    "dotgothic16": "b6630c61ea078cacd7fabe37d14ffe557a0b45b06683374a9aa9e24262993e33",
    "vt323": "27d9af34210253e7ca1251fbace86c6f65b40031d6ce1a75493a1b2093631298",
    "jersey10": "436d5836064cec796c7ddde6fb4faeabdb6f2f17443a24a30d0c38b75d13f922",
    "tiny5": "690fda321d0ebce403249c8d61dadddcee09dc8813424cc5a8f982efcff9a9a3",
    "pressstart2p": "705960c3281a5765ecc0b59bd4ed7ca59eed165748076bc2fc3e8fdbfeb944b0",
}


def cached(slug, file, digest):
    local = ROOT / "var/font-review" / slug / file
    if not local.exists():
        local.parent.mkdir(parents=True, exist_ok=True)
        base = f"https://raw.githubusercontent.com/google/fonts/{FONTS_REV}/ofl/{slug}/"
        local.write_bytes(fetch(base + file))
    if hashlib.sha256(local.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Source digest mismatch for {slug}/{file}")
    return local


def rename(face, family, style="Regular"):
    name = face["name"]
    for key in (1, 2, 3, 4, 6, 16, 17):
        name.removeNames(nameID=key)
    for key, value in {1: family, 2: style, 3: family.replace(" ", "") + "-v1", 4: family,
                       6: family.replace(" ", "") + "-" + style, 16: family, 17: style}.items():
        name.setName(value, key, 3, 1, 0x409)


def font_bytes(face):
    stream = io.BytesIO()
    face.recalcTimestamp = False
    face["head"].created = face["head"].modified = 3866961600
    face.flavor = "woff"
    face.save(stream)
    return stream.getvalue()


def trim(face, points):
    selection = subset.Subsetter()
    selection.populate(unicodes=points)
    selection.subset(face)


def reading_face(source):
    face = TTFont(source)
    cmap = face.getBestCmap()
    # One locally served core file covers every game label. Unicode names can load the additional ranges.
    points = {p for p in cmap if p < 0x0500 or 0x1e00 <= p < 0x2800}
    trim(face, points)
    cmap = face.getBestCmap()
    cell = face["head"].unitsPerEm // 8
    glyph_order = face.getGlyphOrder().copy()
    for letter, (rows, bottom) in alphabet().items():
        pen = TTGlyphPen(None)
        for y, row in enumerate(rows):
            top = (len(rows) - y + bottom) * cell
            for stroke in re.finditer(r"#+", row):
                left, right = stroke.start() * cell, stroke.end() * cell
                pen.moveTo((left, top))
                pen.lineTo((right, top))
                pen.lineTo((right, top - cell))
                pen.lineTo((left, top - cell))
                pen.closePath()
        point = ord(letter)
        name = cmap.get(point)
        if name is None:
            name = f"uni{point:04X}"
            glyph_order.append(name)
            for table in face["cmap"].tables:
                if table.isUnicode():
                    table.cmap[point] = name
        glyph = pen.glyph()
        face["glyf"][name] = glyph
        glyph.recalcBounds(face["glyf"])
        face["hmtx"][name] = ((len(rows[0]) + 1) * cell, glyph.xMin)
        face["vmtx"][name] = (face["head"].unitsPerEm, face["vhea"].ascent - glyph.yMax)
    face.setGlyphOrder(glyph_order)
    for space in (" ", "\u00a0"):
        face["hmtx"][cmap[ord(space)]] = (3 * cell, 0)
    face["OS/2"].sCapHeight = 7 * cell
    face["OS/2"].sxHeight = 5 * cell
    rename(face, READING_FACE)
    face["head"].fontRevision = 2
    face["name"].setName("PokeGuessField-Grid-v2", 3, 3, 1, 0x409)
    face["name"].setName("Version 2.000", 5, 3, 1, 0x409)
    target = FONTS / "field-text.woff"
    target.write_bytes(font_bytes(face))
    return target


def html_preview(text, available):
    return "".join(escape(c) if ord(c) in available else
                   f'<span class="missing" role="img" aria-label="Missing U+{ord(c):04X}"></span>' for c in text)


def build():
    notices = DOCS / "font-licences"
    notices.mkdir(exist_ok=True, parents=True)
    samples = [("Round-three Pixelify Sans", FONTS / "field-regular.woff", "pixelifysans")]
    shutil.copyfile(FONTS / "pixelifysans-OFL.txt", notices / "pixelifysans-OFL.txt")
    for slug, (family, name, digest) in SOURCES.items():
        licence = cached(slug, "OFL.txt", LICENCES[slug])
        if "SIL OPEN FONT LICENSE Version 1.1" not in licence.read_text(encoding="utf8"):
            raise ValueError(f"Missing OFL 1.1 for {slug}")
        shutil.copyfile(licence, notices / f"{slug}-OFL.txt")
        font = cached(slug, name, digest)
        samples.append((family, font, slug))
        if slug == "dotgothic16":
            target = reading_face(font)
            shutil.copyfile(licence, FONTS / "dotgothic16-OFL.txt")
    samples.append(("Shipped field face", target, "dotgothic16"))
    sections, faces, checks = [], [], []
    for index, (family, source, slug) in enumerate(samples):
        face = TTFont(source)
        if "fvar" in face:
            locations = {axis.axisTag: axis.defaultValue for axis in face["fvar"].axes}
            face = instantiateVariableFont(face, locations)
        available = set(face.getBestCmap())
        missing = "".join(c for c in REQUIRED if ord(c) not in available)
        checks.append({"family": family, "missing": missing, "licence": "OFL-1.1",
                       "source": f"https://github.com/google/fonts/tree/{FONTS_REV}/ofl/{slug}"})
        proof_text = "".join(SAMPLES) + REQUIRED
        if source == target:
            proof_text += "".join(line for group in ALPHABET_PROOF for line in group)
        trim(face, set(map(ord, proof_text)))
        # Subsets use new internal names, including derivatives of reserved-name fonts.
        rename(face, f"Field Specimen {index}")
        binary = font_bytes(face)
        checks[-1]["sizes"] = {}
        for size in SIZES:
            distances = glyph_differences(binary, size)
            checks[-1]["sizes"][size] = {"indistinguishable": [p for p, v in distances.items() if v == 0],
                                         "minimum_different_pixels": min(distances.values())}
        data = base64.b64encode(binary).decode("ascii")
        faces.append(f'@font-face{{font-family:F{index};src:url(data:font/woff;base64,{data}) format("woff")}}')
        lines = []
        for size in SIZES:
            rendered = "".join(f"<p>{html_preview(s, available)}</p>" for s in SAMPLES)
            lines.append(f'<section class="size"><h3>{size}px</h3><div style="font: {size}px/1.5 F{index}">{rendered}</div></section>')
        note = ("Missing " + " ".join(f"U+{ord(c):04X}" for c in missing)) if missing else "All required symbols present"
        sections.append(f'<article><header><h2>{family}</h2><small>{note}</small></header>{"".join(lines)}</article>')
    css = """
      *{box-sizing:border-box}body{margin:0;background:#fff0ce;color:#172d35;font:16px/1.5 sans-serif}
      main{max-width:2160px;margin:auto;padding:24px}.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
      article{background:#fff9e9;border:2px solid #34594a;padding:16px}header{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
      h1,h2,h3,p{margin:0}main>p{margin:4px 0 16px}header{background:#203b3a;color:#fff0ce;padding:8px 12px}
      h3{color:#34594a;font-size:16px}.size{display:grid;grid-template-columns:48px 1fr;gap:6px;border-bottom:1px solid #c9bf9d;padding:8px 0}
      .missing{display:inline-block;width:.6em;height:.8em;border:1px dashed #994f4e}.size:last-child{border:0}
      .alphabet{margin:18px 0;padding:18px 24px;background:#203b3a;color:#fff0ce}.alphabet h2{font-size:16px;color:#e9af55}
      .letters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px;font:32px/1.5 F6;letter-spacing:4px}
      @media(max-width:1000px){.cards{grid-template-columns:1fr}}"""
    alphabet_card = "".join("<div>" + "".join("<p>" + escape(line) + "</p>" for line in group) + "</div>"
                            for group in ALPHABET_PROOF)
    page = ("<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
            "<title>PokeGuess type specimen</title><style>" + "".join(faces) + css +
            "</style><main><h1>PokeGuess type specimen</h1><p>Six candidates and the shipped field face. "
            "Dashed boxes identify missing characters.</p><section class=alphabet><h2>PokeGuess Field</h2>"
            "<div class=letters>" + alphabet_card + "</div></section><div class=cards>" + "".join(sections) + "</div></main></html>")
    (DOCS / "font-specimen.html").write_text(page + "\n", encoding="utf8")
    (DOCS / "font-checklist.json").write_text(json.dumps(checks, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
    print("Built the licensed reading face and specimen for " + ", ".join(f[0] for f in samples))


if __name__ == "__main__":
    build()
