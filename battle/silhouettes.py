from functools import lru_cache

from .config import RULES
from .import_data import ROMAN, read_archive


@lru_cache(maxsize=1)
def masks():
    return read_archive("silhouettes.json.gz")


def questions(dex, facts):
    familiar = set(RULES["EASY_OPPONENTS"])
    prompts = {}
    for species in dex:
        number = species["id"]
        if str(number) not in masks():
            continue
        answer = f"pokemon-species-{number}"
        key = f"silhouette-{number}"
        types = " / ".join(species["types"])
        prompts[key] = dict(
            id=key, silhouette=number, text="Guess the Pokémon", category="Silhouette",
            difficulty="medium" if number in familiar or facts[answer]["fame"] >= 4 else "hard",
            era=f"Generation {ROMAN[species['generation']]} · {types} type",
            answers=[answer], query={"kind": "Species", "all": []}, sources=[species["source"]],
        )
    return prompts
