"""Factual species records and exact form identities from the pinned PokéAPI snapshot."""

import csv
from collections import defaultdict
from functools import lru_cache
from urllib.parse import quote

from .config import ROOT
from .import_data import DATA, read_archive, write_archive
from .matching import normalise


def build():
    cache = ROOT / "var/source"

    def rows(table):
        with (cache / (table + ".csv")).open(encoding="utf8", newline="") as src:
            yield from csv.DictReader(src)

    types = {r["id"]: r["identifier"].capitalize() for r in rows("types")}
    slots = defaultdict(list)
    for r in rows("pokemon_types"):
        slots[r["pokemon_id"]].append((int(r["slot"]), types[r["type_id"]]))
    species = {r["id"]: r for r in rows("pokemon_species")}
    pokemon = {r["id"]: r for r in rows("pokemon")}
    defaults = {r["species_id"]: r for r in pokemon.values() if r["is_default"] == "1"}
    names = {
        r["pokemon_species_id"]: r for r in rows("pokemon_species_names") if r["local_language_id"] == "9"
    }
    entries = []
    for sid in sorted(species, key=int):
        mon = defaults[sid]
        name = names[sid]["name"]
        entries.append(
            dict(
                id=int(sid),
                name=name,
                genus=names[sid]["genus"],
                generation=int(species[sid]["generation_id"]),
                types=[t for _, t in sorted(slots[mon["id"]])],
                height=int(mon["height"]),
                weight=int(mon["weight"]),
                source="https://pokeapi.co/api/v2/pokemon-species/" + sid + "/",
                bulbapedia="https://bulbapedia.bulbagarden.net/wiki/"
                + quote(name.replace(" ", "_") + "_(Pokémon)"),
            )
        )
    english = {r["pokemon_form_id"]: r for r in rows("pokemon_form_names") if r["local_language_id"] == "9"}
    forms = {}
    for r in rows("pokemon_forms"):
        mon = pokemon[r["pokemon_id"]]
        sid = mon["species_id"]
        suffix = r["form_identifier"]
        if not suffix:
            continue
        en = english.get(r["id"], {})
        name = names[sid]["name"]
        adjective = {"alola": "Alolan", "galar": "Galarian", "hisui": "Hisuian", "paldea": "Paldean"}.get(
            suffix, suffix.replace("-", " ").title()
        )
        label = en.get("pokemon_name") or (adjective + " " + name)
        if normalise(label) == normalise(name):
            label = adjective + " " + name
        form = dict(id=int(sid), name=label, types=[t for _, t in sorted(slots[mon["id"]])])
        for alias in {r["identifier"], label, adjective + " " + name, name + " " + adjective}:
            if normalise(alias) != normalise(name):
                forms[normalise(alias)] = form
    assert len(entries) == len(species) and all(
        e["types"] and e["genus"] and e["source"] and e["height"] > 0 for e in entries
    )
    write_archive(DATA / "pokedex.json.gz", dict(species=entries, forms=forms))
    print(len(entries), "species and", len(forms), "named form aliases")


@lru_cache(maxsize=1)
def index():
    return read_archive("pokedex.json.gz")


def resolve_form(text, question):
    form = index()["forms"].get(normalise(text))
    if not form:
        return None
    key = "pokemon-species-" + str(form["id"])
    if "formSpecies" in question:
        typ = question["query"]["all"][0].removeprefix("type:")
        if typ in form["types"] and (key in question["answers"] or key in question["formSpecies"]):
            return key, form["name"]
        return None
    if key not in question["answers"]:
        return None
    if "keys" in question["query"] and form["name"] not in question.get("alsoForms", ()):
        return None
    # Species identity persists across forms. Typing is checked on the named form as well.
    for tag in question["query"]["all"]:
        if tag.startswith("type:") and tag[5:] in form["types"]:
            continue
        if tag.startswith("gen:") or tag in {"regional", "legendary", "nonlegendary", "mythical"}:
            continue
        if tag == "dual" and len(form["types"]) == 2:
            continue
        if tag == "single" and len(form["types"]) == 1:
            continue
        return None
    return key, form["name"]


if __name__ == "__main__":
    build()
