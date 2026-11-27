from itertools import product
import json
from pathlib import Path
import unittest

from matcher import Match, Resolver, _one_edit
from evaluation.run import evaluate


FIXTURE = Path(__file__).resolve().parents[1] / "evaluation" / "dictionary.json"


class MatchingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entities = json.loads(FIXTURE.read_text(encoding="utf-8"))
        cls.resolver = Resolver(cls.entities)

    def test_strong_unique_typo(self):
        for typo in ("blastose", "blastiose"):
            self.assertEqual(self.resolver.resolve(typo, "species"), Match("typo", "blastoise"))

    def test_aliases_collapse_but_distinct_entities_compete(self):
        # Both fixture labels Blastoise and Blastoize are one substitution away.
        self.assertEqual(self.resolver.resolve("blastoixe", "species"), Match("typo", "blastoise"))
        for ordered in (self.entities, self.entities[::-1]):
            altered = Resolver(ordered + [{"name": "Blastosa", "id": "distractor", "type": "species"}])
            self.assertEqual(altered.resolve("blastose", "species"), Match("ambiguous"))

    def test_global_exact_name_guards_other_type(self):
        resolver = Resolver(self.entities + [{"name": "Blastose", "id": "material", "type": "item"}])
        self.assertEqual(resolver.resolve("blastose", "species"), Match("exact", "material"))
        self.assertEqual(self.resolver.resolve("mew", "species"), Match("exact", "mew"))
        self.assertEqual(self.resolver.resolve("platinum", "item"), Match("alias", "platinum"))

    def test_exact_collision_uses_declared_type_only(self):
        resolver = Resolver(self.entities + [{"name": "Black", "id": "book", "type": "book"}])
        self.assertEqual(resolver.resolve("Black", "game"), Match("alias", "black"))
        self.assertEqual(resolver.resolve("Black", "book"), Match("exact", "book"))
        self.assertEqual(resolver.resolve("Black", "item"), Match("ambiguous"))
        self.assertEqual(resolver.resolve("Blue", "release"), Match("ambiguous"))
        self.assertEqual(resolver.resolve("Dawn", "character"), Match("ambiguous"))

    def test_short_names_scoped_berry_suffix(self):
        for raw in ("poke berry", "pome berry", "pome", "berry", "pomeg berries"):
            self.assertEqual(self.resolver.resolve(raw, "item"), Match("unrecognised"))
        self.assertEqual(self.resolver.resolve("pomeg", "item"), Match("alias", "pomeg"))
        self.assertEqual(self.resolver.resolve("POMEG   BERRY", "item"), Match("exact", "pomeg"))
        self.assertEqual(self.resolver.resolve("poemg berry", "item"), Match("typo", "pomeg"))
        self.assertEqual(self.resolver.resolve("blastoixe berry", "species"), Match("unrecognised"))
        missing_alias = Resolver([{"id": "p", "name": "Pomeg Berry", "type": "item"}])
        self.assertEqual(missing_alias.resolve("pomeh", "item"), Match("unrecognised"))

    def test_protected_markers_and_titles(self):
        for raw, kind in [
            ("Nidoran", "species"), ("Porygon3", "species"), ("Pokémon Black Version 3", "game"),
            ("blue (uk)", "release"), ("Galarian Raichu", "form"), ("Farfetchd", "species"),
        ]:
            self.assertEqual(self.resolver.resolve(raw, kind), Match("unrecognised"))
        self.assertEqual(self.resolver.resolve("Nidoran♂", "species"), Match("exact", "nidoran-m"))
        self.assertEqual(self.resolver.resolve("Nidoran♀", "species"), Match("exact", "nidoran-f"))
        self.assertEqual(self.resolver.resolve("Porygon 2", "species"), Match("alias", "porygon2"))
        self.assertEqual(self.resolver.resolve("Poke\u0301mon Platinum Version", "game"), Match("exact", "platinum"))

    def test_invalid_input_and_id_collision(self):
        for raw in ("", "  ", None, ["Pomeg"], "z" * 161):
            self.assertEqual(self.resolver.resolve(raw, "species"), Match("unrecognised"))
        with self.assertRaises(ValueError):
            Resolver(self.entities + self.entities[:1])

    def test_multiword_correction_keeps_structure_and_qualifiers(self):
        release = Resolver([
            {"id": "black", "name": "Pokémon Black Version", "type": "Game title"},
            {"id": "black2", "name": "Pokémon Black Version 2", "type": "Game title"},
            {"id": "city", "name": "Jubilife City", "type": "Place"},
        ])
        self.assertEqual(release.resolve("Jublife City", "Place"), Match("typo", "city"))
        self.assertEqual(release.resolve("Pokémon Blakc Version 2", "Game title"), Match("typo", "black2"))
        for query in ("Pokémon Black Version 3", "Pokémon Black Versiom 2", "Pokémon Black 2"):
            self.assertEqual(release.resolve(query, "Game title"), Match("unrecognised"))
        self.assertEqual(release.resolve("Jublife Town", "Place"), Match("unrecognised"))

    def test_distance_one_against_exhaustive_edit_generator(self):
        # Independent oracle enumerates every legal neighbouring string over this alphabet.
        alphabet = "ab"
        words = ["".join(chars) for length in range(5) for chars in product(alphabet, repeat=length)]
        for word in words:
            neighbours = set()
            for i in range(len(word) + 1):
                for letter in alphabet:
                    neighbours.add(word[:i] + letter + word[i:])
                    if i < len(word):
                        neighbours.add(word[:i] + letter + word[i+1:])
                if i < len(word):
                    neighbours.add(word[:i] + word[i+1:])
                if i + 1 < len(word):
                    neighbours.add(word[:i] + word[i:i+2][::-1] + word[i+2:])
            neighbours.discard(word)
            for other in words:
                self.assertEqual(_one_edit(word, other), other in neighbours, (word, other))

    def test_regression_corpus(self):
        totals, failures = evaluate()
        self.assertEqual(sum(row["false_acceptance"] for row in totals.values()), 0)
        self.assertEqual(sum(row["false_correction"] for row in totals.values()), 0)
        self.assertEqual({row[1] for row in failures}, {"pome", "Farfetchd", "Onxi"})
        self.assertEqual(sum(row["ambiguous"] for row in totals.values()), 4)

    def test_release_dictionary_key_decisions_and_answer_reachability(self):
        bank_path = Path(__file__).resolve().parents[1] / "catalogue" / "bank.json"
        bank = json.loads(bank_path.read_text(encoding="utf-8"))
        resolver = Resolver(bank["entities"])
        self.assertEqual(resolver.resolve("blastose", "Pokémon"), Match("typo", "pokemon-species-9"))
        self.assertEqual(resolver.resolve("poke berry", "Item"), Match("unrecognised"))
        self.assertEqual(resolver.resolve("pomeg", "Item"), Match("alias", "item-146"))
        self.assertEqual(resolver.resolve("Platinum", "Game title"), Match("alias", "game-platinum"))
        self.assertNotEqual(resolver.resolve("Psychic", "Move").entity_id,
                            resolver.resolve("Psychic", "Battle type").entity_id)
        dictionary = {entity["id"]: entity for entity in bank["entities"]}
        for question in bank["questions"]:
            if question["status"] != "published":
                continue
            for key in question["answers"]:
                entity = dictionary[key]
                labels = [entity["name"], *entity.get("aliases", [])]
                self.assertTrue(any(resolver.resolve(label, question["answer_type"]).entity_id == key
                                    for label in labels), (question["id"], key))


if __name__ == "__main__":
    unittest.main()
