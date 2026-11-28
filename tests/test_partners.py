import math
import sys

import pytest

from battle import families, moves
from battle.config import ROOT, RULES
from battle.import_data import read_archive
from scripts import build_partners
from scripts.build_partners import SOURCE, compile_families, validate
from scripts.readme import split_section


def test_rebuilding_the_roster_preserves_the_rest_of_the_readme(tmp_path, monkeypatch):
    before, roster, after = split_section(build_partners.README.read_text(encoding="utf8"), "partner-families")
    readme = tmp_path / "README.md"
    before = "Local introduction\n" + before
    after += "\nLocal notes\n"
    readme.write_text(before + "Outdated roster\n" + after, encoding="utf8")
    monkeypatch.setattr(build_partners, "README", readme)
    monkeypatch.setattr(families, "MANIFEST", tmp_path / "families.json")
    monkeypatch.setattr(sys, "argv", ["build_partners", "build"])
    build_partners.main()
    assert readme.read_text(encoding="utf8") == before + roster + after


def test_complete_qualifying_chains_and_default_form_sprites():
    data = validate()
    source = read_archive(SOURCE)
    assert len(data["families"]) == 66 and len(families.reachable()) == 170
    assert families.family_root(25) == RULES["DEFAULT_PARTNER_ROOT"] == 172
    assert families.lineage(26) == [172, 25, 26]
    assert set(families.children(133)) == {134, 135, 136, 196, 197, 470, 471}
    assert 700 not in families.reachable() and 132 not in families.roots()
    assert len(data["excluded"]) == 12
    assert all("No complete evolution path" in row["reason"] for row in data["excluded"])
    assert set(families.children(61)) == {62, 186}
    assert set(families.children(236)) == {106, 107, 237}
    assert all(any(1 <= s["id"] <= 151 for s in g["stages"]) for g in data["families"])
    for n in families.reachable():
        assert str(n) in moves.catalog()["partners"]
        assert all((ROOT / "web/assets/sprites" / side / f"{n}.png").exists() for side in ("front", "back"))
    # A missing branch image excludes the whole family, including its otherwise usable base.
    del source["back"]["197"]
    affected = compile_families(source, RULES["PARTNER_FAMILY_FILTER"])
    assert 133 not in {g["root"] for g in affected["families"]}
    assert any(g["root"] == 133 and "#197 back" in g["reason"] for g in affected["excluded"])


def test_mixed_depth_is_reported_and_membership_is_configurable():
    source = read_archive(SOURCE)
    gen2 = compile_families(source, {"member_species_range": [152, 251], "max_species_id": 649})
    assert 152 in {g["root"] for g in gen2["families"]} and 152 not in families.roots()
    # A second, shorter branch makes the family ambiguous despite both real sprite pairs.
    chain = next(row[1] for row in source["species"] if row[0] == 1)
    umbreon = next(row for row in source["species"] if row[0] == 197)
    umbreon[1], umbreon[2] = chain, 1
    with pytest.raises(ValueError, match="Mixed branch depths in Bulbasaur"):
        compile_families(source, RULES["PARTNER_FAMILY_FILTER"])


def test_configured_evolution_pacing():
    rows = [
        (int(depth), level, (level - 1) * RULES["XP_PER_LEVEL"])
        for depth, levels in RULES["EVOLUTION_LEVELS"].items()
        for level in levels
    ]
    for depth, level, xp in rows:
        print(f"{depth} stages, level {level}: {xp} XP, {math.ceil(xp / 450)} total 450-point wins")
    assert rows == [(2, 20, 1900), (3, 16, 1500), (3, 36, 3500)]
    assert [math.ceil(xp / 450) for _, _, xp in rows] == [5, 4, 8]
