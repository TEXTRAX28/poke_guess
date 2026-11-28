"""Compile and validate first-stage partners from the pinned PokéAPI evolution chains."""

import argparse
import csv
import hashlib
import json
import sys
from collections import defaultdict
from math import ceil
from pathlib import Path

from battle import families, pokedex
from battle.config import ROOT, RULES
from battle.import_data import DATA, PIN, read_archive, write_archive
from scripts.fetch_battle_assets import SPRITES_REV, fetch, tables
from scripts.readme import README, split_section

SOURCE = "partner-source.json.gz"
BW_DIR = "sprites/pokemon/versions/generation-v/black-white"


def refresh_source():
    cache = ROOT / "var/source"
    if not (cache / "pokemon_species.csv").is_file():
        tables()

    def rows(name):
        with (cache / (name + ".csv")).open(encoding="utf8", newline="") as stream:
            yield from csv.DictReader(stream)

    chains = {int(row["id"]) for row in rows("evolution_chains")}
    defaults = {int(r["species_id"]): int(r["id"]) for r in rows("pokemon") if r["is_default"] == "1"}
    species = []
    for row in rows("pokemon_species"):
        number, chain = int(row["id"]), int(row["evolution_chain_id"])
        if chain not in chains:
            raise ValueError(f"Unknown evolution chain {chain} for #{number}")
        species.append([number, chain, int(row["evolves_from_species_id"] or 0), defaults[number]])

    def tree(url):
        data = json.loads(fetch(url))
        if data["truncated"]:
            raise ValueError("Incomplete pinned sprite tree: " + url)
        return data["tree"]

    entries = tree("https://api.github.com/repos/PokeAPI/sprites/git/trees/" + SPRITES_REV)
    for folder in BW_DIR.split("/"):
        entries = tree(next(r["url"] for r in entries if r["path"] == folder and r["type"] == "tree"))
    backs = tree(next(r["url"] for r in entries if r["path"] == "back" and r["type"] == "tree"))

    def pngs(entries):
        return {
            Path(r["path"]).stem: r["sha"]
            for r in entries
            if r["type"] == "blob" and r["path"].endswith(".png") and Path(r["path"]).stem.isdecimal()
        }

    write_archive(
        DATA / SOURCE,
        dict(
            dataRevision=PIN,
            spriteRevision=SPRITES_REV,
            species=species,
            front=pngs(entries),
            back=pngs(backs),
        ),
    )


def compile_families(source, filters):
    if (source["dataRevision"], source["spriteRevision"]) != (PIN, SPRITES_REV):
        raise ValueError("Partner source revisions differ from the game's pinned sources")
    low, high = filters["member_species_range"]
    ceiling = filters["max_species_id"]
    if not (1 <= low <= high and 1 <= ceiling <= 649):
        raise ValueError("Invalid family membership or Black/White sprite range")
    dex = {s["id"]: s for s in pokedex.index()["species"]}
    chains = defaultdict(list)
    for number, chain, parent, default in source["species"]:
        chains[chain].append((number, parent, default))
    available, excluded = [], []
    for chain, members in sorted(chains.items()):
        if not any(low <= n <= high for n, _, _ in members):
            continue
        starts = [n for n, parent, _ in members if not parent]
        if len(starts) != 1:
            raise ValueError(f"Evolution chain {chain} has {len(starts)} roots")
        root = starts[0]
        eligible = {n: (parent, default) for n, parent, default in members if n <= ceiling}
        missing = [
            f"#{n} {side}"
            for n, (_, default) in eligible.items()
            for side in ("front", "back")
            if str(default) not in source[side]
        ]
        if root not in eligible or len(eligible) < 2 or missing:
            reason = (
                "Missing Black/White sprite: " + ", ".join(missing)
                if missing
                else f"No complete evolution path through #{ceiling}."
            )
            excluded.append(dict(root=root, name=dex[root]["name"], reason=reason))
            continue
        descendants = defaultdict(list)
        for n, (parent, _) in eligible.items():
            descendants[parent].append(n)
        stage_rows = []
        queue = [(root, 1)]
        seen = set()
        for n, stage in queue:
            if n in seen:
                raise ValueError(f"Cycle in evolution chain {chain} at #{n}")
            seen.add(n)
            parent, default = eligible[n]
            kids = sorted(descendants[n])
            stage_rows.append(
                dict(
                    id=n,
                    defaultId=default,
                    name=dex[n]["name"],
                    parent=parent or None,
                    stage=stage,
                    children=kids,
                    front=f"/assets/sprites/front/{n}.png",
                    back=f"/assets/sprites/back/{n}.png",
                )
            )
            queue.extend((kid, stage + 1) for kid in kids)
        if seen != eligible.keys():
            raise ValueError(f"Disconnected stages in evolution chain {chain} rooted at #{root}")
        depths = {s["stage"] for s in stage_rows if not s["children"]}
        if len(depths) != 1:
            raise ValueError(f"Mixed branch depths in {dex[root]['name']}: {sorted(depths)}")
        depth = depths.pop()
        if len(RULES["EVOLUTION_LEVELS"].get(str(depth), [])) != depth - 1:
            raise ValueError(f"No evolution thresholds configured for {depth} stages")
        available.append(dict(root=root, chain=chain, depth=depth, stages=stage_rows))
    return dict(
        dataRevision=PIN,
        spriteRevision=SPRITES_REV,
        filter=filters,
        families=sorted(available, key=lambda g: g["root"]),
        excluded=sorted(excluded, key=lambda g: g["root"]),
    )


def report(manifest):
    pool, excluded = manifest["families"], manifest["excluded"]
    stage_count = sum(len(group["stages"]) for group in pool)
    lines = [
        f"{len(pool)} families qualify, with {stage_count} reachable forms. "
        "Every eligible branch has a front and back sprite in the pinned Black/White set.",
        "",
        "| Root | Family | Depth | Stages, grouped by level |",
        "| ---: | --- | ---: | --- |",
    ]
    for group in pool:
        stages = group["stages"]
        names = [
            " / ".join(s["name"] for s in stages if s["stage"] == depth)
            for depth in range(1, group["depth"] + 1)
        ]
        lines.append(
            f"| #{group['root']:03} | {stages[0]['name']} | {group['depth']} | {' → '.join(names)} |"
        )
    lines += ["", "#### Excluded families", "", "| Root | Family | Reason |", "| ---: | --- | --- |"]
    lines += [f"| #{g['root']:03} | {g['name']} | {g['reason']} |" for g in excluded]
    lines += [
        "",
        "#### Evolution pacing",
        "",
        "A Daily victory worth 450 points earns 450 XP. "
        "The final column rounds up to the next whole victory from level one.",
        "",
        "| Family stages | Evolution level | Total XP | Total 450-point wins |",
        "| ---: | ---: | ---: | ---: |",
    ]
    for depth, levels in sorted(RULES["EVOLUTION_LEVELS"].items()):
        for level in levels:
            xp = (level - 1) * RULES["XP_PER_LEVEL"]
            lines.append(f"| {depth} | {level} | {xp:,} | {ceil(xp / 450)} |")
    lines += [
        "",
        f"The species relationships and default forms come from [PokéAPI's pinned CSVs]"
        f"(https://github.com/PokeAPI/pokeapi/tree/{PIN}/data/v2/csv). The image inventory comes from "
        f"the [pinned Black/White sprite tree](https://github.com/PokeAPI/sprites/tree/{SPRITES_REV}/{BW_DIR}).",
    ]
    return "\n".join(lines) + "\n"


def validate():
    source = read_archive(SOURCE)
    expected = compile_families(source, RULES["PARTNER_FAMILY_FILTER"])
    if json.loads(families.MANIFEST.read_bytes()) != expected:
        raise ValueError("The partner manifest differs from the pinned evolution and sprite records")
    _, roster, _ = split_section(README.read_text(encoding="utf8"), "partner-families")
    if roster != report(expected):
        raise ValueError("Regenerate the partner table with npm run build:partners")
    if RULES["DEFAULT_PARTNER_ROOT"] not in {g["root"] for g in expected["families"]}:
        raise ValueError("The default partner must be a selectable root")
    for group in expected["families"]:
        for stage in group["stages"]:
            for side in ("front", "back"):
                image = ROOT / "web" / stage[side].lstrip("/")
                if not image.is_file():
                    raise ValueError(
                        f"Missing {side} for {stage['name']}. Run python -m scripts.restore_sprites"
                    )
                data = image.read_bytes()
                blob = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
                if blob != source[side][str(stage["defaultId"])]:
                    raise ValueError(f"{stage['name']}'s {side} does not match its pinned Black/White sprite")
    return expected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["build", "validate", "refresh-source"])
    action = parser.parse_args().action
    if action == "refresh-source":
        refresh_source()
        return
    if action == "build":
        manifest = compile_families(read_archive(SOURCE), RULES["PARTNER_FAMILY_FILTER"])
        before, current, after = split_section(README.read_text(encoding="utf8"), "partner-families")
        roster = report(manifest)
        families.MANIFEST.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
        )
        if current != roster:
            README.write_text(before + roster + after, encoding="utf8")
    else:
        manifest = validate()
    print("# Partner families\n\n" + report(manifest))


if __name__ == "__main__":
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8")
    main()
