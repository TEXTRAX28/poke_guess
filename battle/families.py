"""The playable family tree, compiled from pinned species, form and sprite records."""

import json
from functools import lru_cache

from .config import ROOT

MANIFEST = ROOT / "battle/data/partner-families.json"


@lru_cache(maxsize=1)
def index():
    groups = json.loads(MANIFEST.read_bytes())["families"]
    families = {group["root"]: group for group in groups}
    stages = {stage["id"]: (group["root"], stage) for group in groups for stage in group["stages"]}
    return families, stages


def family(root):
    return index()[0][root]


def roots():
    return tuple(index()[0])


def family_root(species_id):
    entry = index()[1].get(species_id)
    return entry[0] if entry else None


def reachable():
    return tuple(sorted(index()[1]))


def children(species_id):
    return tuple(index()[1][species_id][1]["children"])


def lineage(species_id):
    stages = index()[1]
    path = []
    while species_id is not None:
        path.append(species_id)
        species_id = stages[species_id][1]["parent"]
    return list(reversed(path))
