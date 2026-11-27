import copy
import unittest

import content_admin as admin


class PublicationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bank = admin.read(admin.BANK)
        cls.entities, cls.collisions = admin.validate(cls.bank)
        cls.questions = {q["id"]: q for q in cls.bank["questions"]}

    def test_source_release_has_full_reviewed_pools(self):
        expected = {
            "main-series-ds": 9, "main-series-gba": 5, "diamond-gym-leaders": 8,
            "galactic-command": 4, "films-early": 8, "films-late": 8,
            "anime-seasons-1": 5, "anime-seasons-6": 5, "viz-first-volumes": 4,
            "kanto-water": 32, "kanto-fire": 12, "kanto-electric": 9, "effort-berries": 6,
            "sinnoh-settlements": 14, "weak-grass": 5, "weak-rock": 5, "water-moves": 9,
            "kanto-abilities": 6,
        }
        self.assertEqual(expected, {qid: len(q["answers"]) for qid, q in self.questions.items()})
        self.assertEqual(admin.digest(self.bank), self.bank["history"][-1]["digest"])

    def test_aliases_and_concepts_keep_distinct_meanings(self):
        self.assertIn("Platinum", self.entities["game-platinum"]["aliases"])
        self.assertIn("game-platinum", self.questions["main-series-ds"]["answers"])
        self.assertNotIn("game-platinum", self.questions["main-series-gba"]["answers"])
        self.assertEqual(self.questions["diamond-gym-leaders"]["scope_entity_ids"], ["game-diamond"])
        self.assertEqual(self.collisions["psychic"], ["move-94", "type-14"])
        self.assertNotEqual(self.entities["pokemon-species-29"]["name"], self.entities["pokemon-species-32"]["name"])
        self.assertIn("Pomeg", self.entities["item-146"]["aliases"])
        self.assertNotIn("item-132", self.questions["effort-berries"]["answers"])  # Oran Berry
        self.assertIn("pokemon-species-37", self.questions["kanto-fire"]["answers"])
        self.assertEqual("pokemon-species-37", self.entities["pokemon-form-10205"]["species_id"])
        self.assertNotIn("pokemon-form-10205", self.questions["kanto-fire"]["answers"])

    def test_release_market_and_series_granularity(self):
        self.assertEqual("UK", self.entities["game-platinum"]["release_market"])
        self.assertEqual("2009-05-22", self.entities["game-platinum"]["release_date"])
        self.assertNotIn("game-black-2", self.questions["main-series-gba"]["answers"])
        self.assertIn("game-black-2", self.questions["main-series-ds"]["answers"])
        titles = [self.entities[k]["name"] for k in self.questions["viz-first-volumes"]["answers"]]
        self.assertIn("Pokémon Diamond and Pearl Adventure!", titles)
        self.assertNotIn("Pokémon Adventures: Diamond and Pearl/Platinum", titles)

    def test_editorial_pipeline_requires_review_after_any_mutation(self):
        draft = self.fresh()
        admin.approve(draft, "Test reviewer", "Test only")
        draft["entities"][0]["aliases"].append("Changed since review")
        with self.assertRaisesRegex(ValueError, "changed since approval"):
            admin.release(draft, self.bank, "Test publisher", "Test only")

    def test_conflicting_question_version_and_singletons_cannot_publish(self):
        draft = self.fresh()
        draft["questions"][0]["scope"] += " (changed)"
        admin.approve(draft, "Test reviewer", "Test only")
        with self.assertRaisesRegex(ValueError, "Bump the changed question version"):
            admin.release(draft, self.bank, "Test publisher", "Test only")
        q = draft["questions"][0]
        q["answers"] = {next(iter(q["answers"])): 10}
        with self.assertRaisesRegex(ValueError, "three distinct"):
            admin.approve(draft, "Test reviewer", "Test only")

    def test_retirement_preserves_the_old_bank(self):
        draft = self.fresh()
        draft["questions"][0]["status"] = "retired"
        admin.approve(draft, "Test reviewer", "Retire one question")
        admin.release(draft, self.bank, "Test publisher", "Test only")
        self.assertEqual("retired", draft["questions"][0]["status"])
        self.assertEqual("published", self.bank["questions"][0]["status"])
        self.assertEqual(2, len(draft["history"]) - len(self.bank["history"]))

    def fresh(self):
        draft = copy.deepcopy(self.bank)
        draft["version"] += "-test"
        for q in draft["questions"]:
            q["status"] = "draft"
        return draft


if __name__ == "__main__":
    unittest.main()
