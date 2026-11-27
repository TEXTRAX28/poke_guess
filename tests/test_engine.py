"""Integration tests using real SQLite transactions and deterministic test clocks."""
import json
import copy
import random
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

import content_admin
from engine import Engine, GameError, frequency_award, select_questions
from matcher import MATCHER_VERSION


def sample_bank():
    # Small synthetic bank. Production content has separate source/review checks.
    bank = {"version": "fixture-1", "entities": [], "questions": []}
    for i in range(9):
        kind = f"Kind {i}"
        answers = {}
        for j in range(4):
            eid = f"e{i}-{j}"
            bank["entities"].append({"id": eid, "name": f"Entry {i}-{j}", "type": kind,
                                     "aliases": [f"Alias {i}-{j}"], "source": "https://example.org"})
            if j != 3:
                answers[eid] = (10, 50, 100)[j]
        for variant in range(2):
            bank["questions"].append({
                "id": f"q{i}-{variant}", "version": 1, "status": "published",
                "category": f"Category {i}", "difficulty": ["easy", "medium", "hard"][i % 3],
                "answer_type": kind, "scope": f"Collection {i}",
                "prompt": f"Hidden prompt {i}-{variant}", "hint": "Type an entry",
                "source": "https://example.org", "explanation": "Synthetic qualification.",
                "answers": answers.copy(),
            })
    return bank


class Sessions(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        root = Path(self.folder.name)
        self.path, self.bankfile = root / "test.db", root / "bank.json"
        self.bank = sample_bank()
        self.now = 1_800_010_000.0
        self.game = self.open_bank()

    def open_bank(self):
        self.bankfile.write_text(json.dumps(self.bank), encoding="utf-8")
        return Engine(self.path, self.bankfile, clock=lambda: self.now, require_release=False)

    def read(self, sql, params=()):
        db = sqlite3.connect(self.path)
        try:
            return db.execute(sql, params).fetchall()
        finally:
            db.close()

    @staticmethod
    def prefix(state):
        return state["round"]["answer_type"].split()[-1]

    def test_two_players_receive_frozen_sequence_and_scores_without_spoilers(self):
        self.game.prepare()
        secrets = [q["prompt"] for q in self.bank["questions"]]
        for i in range(1, 8):
            states = []
            for guest in ("a", "b"):
                ready = self.game.create(guest)
                self.assertEqual(ready["phase"], "ready")
                # Older prompts may be in history. Ready contains only next-round scope.
                self.assertNotIn("prompt", ready["round"])
                if i == 1:
                    self.assertTrue(all(p not in json.dumps(ready) for p in secrets))
                    self.assertNotIn("Entry", json.dumps(ready))
                active = self.game.start(guest, ready["id"], i)
                self.assertNotIn("valid_answers", active["round"])
                self.assertNotIn("answer_count", active["round"])
                self.assertEqual(len(active["history"]), i - 1)
                unseen = set(secrets) - {h["prompt"] for h in active["history"]} - {active["round"]["prompt"]}
                self.assertTrue(all(prompt not in json.dumps(active) for prompt in unseen))
                eid = self.prefix(active)
                for j in range(3):
                    self.assertNotIn(f"Entry {eid}-{j}", json.dumps(active))
                args = (guest, ready["id"], i, f"answer-{i}", "submit", f"Alias {eid}-2")
                outcome = self.game.act(*args)
                self.assertEqual(outcome["result"]["code"], "accepted_alias")
                self.assertEqual(outcome["result"]["answer_count"], 3)
                self.assertEqual(outcome["result"]["valid_answers"], [
                    {"name": f"Entry {eid}-2", "points": 100},
                    {"name": f"Entry {eid}-1", "points": 50},
                    {"name": f"Entry {eid}-0", "points": 10},
                ])
                self.assertEqual(outcome["result"]["canonical"], f"Entry {eid}-2")
                self.assertEqual(self.game.act(*args)["total"], i * 100)
                states.append((active["round"], outcome["total"]))
                done = self.game.advance(guest, ready["id"], i)
            self.assertEqual(states[0], states[1])
        self.assertEqual(done["phase"], "complete")
        self.assertEqual(self.game.create("a")["phase"], "complete")
        self.assertEqual(self.game.stats("a")["best"], 700)
        self.assertEqual(self.game.stats("a")["streak"], 1)
        self.assertEqual(self.read("SELECT SUM(responses) FROM ranked_counts"), [(14,)])

    def test_invalid_limit_wrong_scope_and_idempotent_retry(self):
        sid = self.game.create("a")["id"]
        a = self.game.start("a", sid, 1)
        bad = ("a", sid, 1, "key1", "submit", f"Entry {self.prefix(a)}-3")
        first = self.game.act(*bad)
        self.assertEqual(first["feedback"]["code"], "recognised_but_ineligible")
        self.assertEqual(self.game.act(*bad)["remaining_attempts"], 7)
        with self.assertRaises(GameError) as conflict:
            self.game.act("a", sid, 1, "key1", "skip")
        self.assertEqual(conflict.exception.status, 409)
        for i in range(7):
            self.game.act("a", sid, 1, f"bad-{i}", "submit", "Unknown")
        blocked = self.game.act("a", sid, 1, "try-again", "submit", f"Entry {self.prefix(a)}-0")
        self.assertEqual(blocked["feedback"]["code"], "attempt_limit")
        self.assertEqual(blocked["total"], 0)
        self.assertEqual(self.game.act("a", sid, 1, "skip", "skip")["result"]["status"], "skip")
        self.game.advance("a", sid, 1)
        # An old valid retransmission must not act on the next round.
        self.assertEqual(self.game.act(*bad)["phase"], "ready")
        with self.assertRaises(GameError):
            self.game.act("a", sid, 1, "stale", "skip")
        with self.assertRaises(GameError) as forbidden:
            self.game.get("b", sid)
        self.assertEqual(forbidden.exception.status, 404)

    def test_boundary_time_and_reconnect_after_restart(self):
        for guest, offset, expected in [("a", 24.999, "accepted"), ("b", 25, "timeout"), ("c", 26, "timeout")]:
            sid = self.game.create(guest)["id"]
            active = self.game.start(guest, sid, 1)
            deadline = active["round"]["deadline"]
            self.now += offset
            self.game = self.open_bank()
            self.assertEqual(self.game.start(guest, sid, 1)["round"]["deadline"], deadline)
            res = self.game.act(guest, sid, 1, "test", "submit", f"Entry {self.prefix(active)}-0")
            self.assertEqual(res["result"]["status"], expected)
        sid = self.game.create("d")["id"]
        self.game.start("d", sid, 1)
        self.now += 26
        self.assertEqual(self.game.get("d", sid)["result"]["status"], "timeout")

    def test_submit_skip_and_lost_response_races(self):
        for race in ("same-key", "different-keys", "skip-submit"):
            guest = race
            sid = self.game.create(guest)["id"]
            active = self.game.start(guest, sid, 1)
            valid = f"Entry {self.prefix(active)}-2"
            barrier = Barrier(6)
            def worker(n):
                barrier.wait(timeout=10)
                key = "retry" if race == "same-key" else str(n)
                skip = race == "skip-submit" and n % 2
                return self.game.act(guest, sid, 1, key, "skip" if skip else "submit", "" if skip else valid)
            with ThreadPoolExecutor(max_workers=6) as workers:
                results = list(workers.map(worker, range(6)))
            self.assertEqual(len({r["result"]["status"] for r in results}), 1)
            self.assertEqual(self.read("SELECT COUNT(*) FROM outcomes WHERE session=?", (sid,)), [(1,)])
            expected = 0 if results[0]["result"]["status"] == "skip" else 100
            self.assertEqual(self.game.get(guest, sid)["total"], expected)

    def test_snapshots_survive_new_content_alias_scores_and_rules_configuration(self):
        sid = self.game.create("a")["id"]
        active = self.game.start("a", sid, 1)
        i = self.prefix(active)
        self.bank["version"] = "fixture-2"
        for q in self.bank["questions"]:
            q["prompt"] = "Changed public wording"
            q["answers"] = dict.fromkeys(q["answers"], 25)
            q["version"] = 2
        for e in self.bank["entities"]:
            e["aliases"] = []
        self.open_bank()
        new = Engine(self.path, self.bankfile, clock=lambda: self.now, seconds=12, require_release=False)
        self.assertEqual(new.stats("a")["seconds"], 25)
        self.assertEqual(new.get("a", sid)["round"], active["round"])
        same_day = new.create("another")
        self.assertEqual(new.start("another", same_day["id"], 1)["round"], active["round"])
        self.assertEqual(new.act("a", sid, 1, "ok", "submit", f"Alias {i}-2")["total"], 100)
        practice = new.create("a", "unlimited", 0)
        p = new.start("a", practice["id"], 1)
        self.assertEqual(p["round"]["prompt"], "Changed public wording")
        self.now += 3600
        self.assertEqual(new.get("a", p["id"])["phase"], "active")
        val = new.act("a", p["id"], 1, "now", "submit", f"Entry {self.prefix(p)}-2")
        self.assertEqual(val["total"], 25)
        self.assertEqual(self.read("SELECT SUM(responses) FROM ranked_counts"), [(1,)])
        self.bank["questions"][0]["prompt"] += "unsafe"
        with self.assertRaisesRegex(ValueError, "same version"):
            self.open_bank()

    def test_report_and_privacy_and_journal(self):
        sid = self.game.create("reporter")["id"]
        a = self.game.start("reporter", sid, 1)
        with self.assertRaises(GameError):
            self.game.report("reporter", sid, 1, "early report")
        self.game.act("reporter", sid, 1, "commit", "submit", f"Alias {self.prefix(a)}-2")
        for _ in range(2):
            self.assertEqual(self.game.report("reporter", sid, 1, "Review my proposed answer"), {"status": "queued"})
        with self.assertRaises(GameError) as conflict:
            self.game.report("reporter", sid, 1, "Please record this different issue")
        self.assertEqual(conflict.exception.status, 409)
        self.assertEqual(self.read("SELECT note FROM reports"), [("Review my proposed answer",)])
        self.assertEqual(self.read("SELECT catalogue,version,status,COUNT(*) FROM reports"),
                         [("fixture-1", 1, "queued", 1)])
        self.assertEqual(self.game.journal("Review my proposed answer")["total"], 0)
        self.assertEqual(self.game.journal(kind="Kind 1")["total"], 4)
        self.assertEqual(len(self.game.journal(page=2)["items"]), 12)
        self.now += 31 * 86400
        kept = self.game.get("reporter", sid)["result"]
        self.assertIsNone(kept["submitted"])
        self.assertEqual(kept["canonical"], f"Entry {self.prefix(a)}-2")
        self.assertEqual(self.read("SELECT note FROM reports"), [(None,)])
        self.assertEqual(self.read("SELECT fingerprint FROM attempts"), [("",)])
        with self.assertRaisesRegex(GameError, "retry window has expired"):
            self.game.act("reporter", sid, 1, "commit", "submit", f"Alias {self.prefix(a)}-2")

    def test_selection_enforces_pool_size_lifecycle_and_mix(self):
        self.bank["version"] = "small"
        for q in self.bank["questions"]:
            if q["category"] == "Category 8":
                q["status"] = "retired"
            if q["category"] == "Category 7":
                q["answers"].pop(next(iter(q["answers"])))
        self.game = self.open_bank()
        sid = self.game.create("a")["id"]
        seen, levels = set(), set()
        for idx in range(1, 8):
            active = self.game.start("a", sid, idx)
            seen.add(active["round"]["category"])
            levels.add(active["round"]["difficulty"])
            self.game.act("a", sid, idx, str(idx), "skip")
            self.game.advance("a", sid, idx)
        self.assertEqual(seen, {f"Category {i}" for i in range(7)})
        self.assertTrue({"easy", "hard"} <= levels)
        self.bank["version"] = "insufficient"
        for q in self.bank["questions"]:
            if q["category"] == "Category 6":
                q["status"] = "draft"
        new = self.open_bank()
        with self.assertRaisesRegex(GameError, "reviewed categories"):
            new.create("a", "unlimited")
        self.assertEqual(new.create("a")["phase"], "complete")

    def test_selector_dislikes_recent_repeats_and_varies_order(self):
        bank = self.bank["questions"]
        recent = {q["id"]: 1 for q in bank if q["id"].endswith("-1")}
        orders = set()
        for seed in range(40):
            chosen = select_questions(bank, 7, recent, random.Random(seed))
            self.assertEqual(len({q["category"] for q in chosen}), 7)
            self.assertTrue(all(q["id"].endswith("-0") for q in chosen))
            orders.add(tuple(q["id"] for q in chosen))
        self.assertGreater(len(orders), 1)

    def test_void_day_applies_to_all_without_changing_evidence(self):
        self.game = Engine(self.path, self.bankfile, clock=lambda: self.now, rounds=1, require_release=False)
        for day_index in range(3):
            for guest in ("a", "b"):
                ready = self.game.create(guest)
                if day_index == 1:
                    faulty_day = ready["day"]
                    if guest == "a":
                        faulty_sid = ready["id"]
                active = self.game.start(guest, ready["id"], 1)
                self.game.act(guest, ready["id"], 1, "answer", "submit", f"Entry {self.prefix(active)}-2")
                self.game.advance(guest, ready["id"], 1)
            if day_index < 2:
                self.now += 86400
        self.game.void_day(faulty_day, "A material scope error affected this challenge.")
        self.assertEqual(self.read("SELECT SUM(responses) FROM ranked_counts"), [(4,)])
        for guest in ("a", "b"):
            stats = self.game.stats(guest)
            self.assertEqual((stats["completed"], stats["streak"]), (2, 2))
        record = self.game.get("a", faulty_sid)
        self.assertEqual(record["total"], 100)
        self.assertIn("scope error", record["void_reason"])

    def test_serving_and_scheduling_require_a_compatible_reviewed_release(self):
        staged = self.bank
        staged.update(version="reviewed-fixture", language="en", matching_version=MATCHER_VERSION,
                      scoring_version="editorial-v1")
        for e in staged["entities"]:
            e["description"] = "Synthetic test entry."
        for q in staged["questions"]:
            q["status"] = "draft"

        def publish(candidate):
            content_admin.approve(candidate, "Test", "Checked")
            content_admin.release(candidate, None, "Test", "Published")
            return candidate

        def load(candidate):
            self.bankfile.write_text(json.dumps(candidate), encoding="utf-8")
            return Engine(self.path, self.bankfile, clock=lambda: self.now)

        with self.assertRaisesRegex(ValueError, "without drafts"):
            load(staged)
        released = publish(copy.deepcopy(staged))
        self.assertTrue(load(released).prepare_day())
        edited = copy.deepcopy(released)
        edited["questions"][0]["scope"] = "Altered after publication"
        with self.assertRaisesRegex(ValueError, "recorded release"):
            load(edited)
        edited["history"][-1]["digest"] = content_admin.digest(edited)
        with self.assertRaisesRegex(ValueError, "matching review record"):
            load(edited)
        for field, message in [("matching_version", "matching policy"), ("scoring_version", "scoring policy")]:
            with self.subTest(field=field):
                future = dict(copy.deepcopy(staged), **{field: "future-policy"})
                with self.assertRaisesRegex(ValueError, message):
                    load(publish(future))

    def one_question(self):
        self.bank["version"] = "fixed-question"
        self.bank["questions"] = self.bank["questions"][:1]
        self.bankfile.write_text(json.dumps(self.bank), encoding="utf-8")
        return Engine(self.path, self.bankfile, clock=lambda: self.now, rounds=1, require_release=False)

    def test_empirical_cohort_and_immutable_closed_answer_sheet(self):
        self.game = game = self.one_question()
        def accept(guest, text, mode="daily"):
            sid = game.create(guest, mode)["id"]
            game.start(guest, sid, 1)
            return game.act(guest, sid, 1, "guess", "submit", text)

        other_timer = Engine(self.path, self.bankfile, clock=lambda: self.now, seconds=45, rounds=1,
                             require_release=False)
        other_sid = other_timer.create("extended-daily")["id"]
        other_timer.start("extended-daily", other_sid, 1)
        other_timer.act("extended-daily", other_sid, 1, "guess", "submit", "Entry 0-2")
        self.now += 86400
        # A voided date and a practice response must not enter calibration.
        excluded = accept("disputed", "Entry 0-2")
        game.void_day(excluded["day"], "Fixture correction")
        accept("learner", "Entry 0-2", "unlimited")
        self.now += 86400
        sid = game.create("ranked")["id"]
        game.start("ranked", sid, 1)
        barrier = Barrier(4)
        def duplicate(_):
            barrier.wait(timeout=10)
            return game.act("ranked", sid, 1, "lost-response", "submit", "Alias 0-2")
        with ThreadPoolExecutor(max_workers=4) as writers:
            self.assertTrue(all(r["result"]["points"] == 100 for r in writers.map(duplicate, range(4))))
        puzzle = self.read("SELECT puzzle FROM sessions WHERE id=?", (sid,))[0][0]
        # Bulk-load 498 additional historical valid responses in this synthetic DB.
        db = sqlite3.connect(self.path)
        with db:
            for i in range(498):
                player = f"fixture-{i}"
                db.execute("INSERT INTO sessions(id,guest,puzzle,started_at) VALUES(?,?,?,?)",
                           (player, player, puzzle, self.now))
                db.execute("INSERT INTO outcomes VALUES(?,1,'accepted','e0-2',NULL,'exact',100,?)",
                           (player, self.now))
        db.close()
        self.now += 86400
        cold = accept("ranked", "Entry 0-0")
        self.assertEqual(cold["result"]["sample_size"], 499)
        self.assertEqual(cold["result"]["score_version"], "editorial-v1")
        # A same-day accepted response cannot change this puzzle, or practice
        # prepared on the same date. Both reference the earlier UTC cutoff.
        skipped_id = game.create("skips")["id"]
        game.start("skips", skipped_id, 1)
        skipped = game.act("skips", skipped_id, 1, "skip", "skip")
        self.assertEqual(skipped["result"]["valid_answers"], cold["result"]["valid_answers"])
        early_practice = accept("practice", "Entry 0-2", "unlimited")
        self.assertEqual(early_practice["result"]["score_version"], "editorial-v1")
        late_id = game.create("late")["id"]
        self.now += 86400
        game.start("late", late_id, 1)
        game.act("late", late_id, 1, "late", "submit", "Entry 0-0")

        # 500 eligible before midnight: 499 popular answers to the originally
        # deepest choice, 1 accepted response to the originally most familiar.
        live = accept("ranked", "Entry 0-2")
        r = live["result"]
        self.assertEqual((r["points"], r["basis"], r["sample_size"]), (10, "Historical player responses", 500))
        self.assertEqual(r["valid_answers"], [
            {"name": "Entry 0-1", "points": 50, "responses": 0},
            {"name": "Entry 0-0", "points": 25, "responses": 1},
            {"name": "Entry 0-2", "points": 10, "responses": 499},
        ])
        self.assertEqual(r["answer_count"], len(r["valid_answers"]))
        # Voiding the training date changes subsequent preparations only.
        source_day = self.read("SELECT daily_date FROM puzzles WHERE id=?", (puzzle,))[0][0]
        game.void_day(source_day, "Disputed later")
        self.assertEqual(game.get("ranked", live["id"])["result"], r)
        timed = game.create("timeout")
        game.start("timeout", timed["id"], 1)
        self.now += 26
        closed = game.get("timeout", timed["id"])["result"]
        self.assertEqual(closed["status"], "timeout")
        self.assertEqual(closed["valid_answers"], r["valid_answers"])
        self.assertEqual(game.get("ranked", cold["id"])["result"], cold["result"])
        self.assertEqual(accept("practice", "Entry 0-2", "unlimited")["result"]["score_version"], "editorial-v1")

    def test_frequency_cutoffs_and_unseen_guard(self):
        # Combined prior weight 100 gives this entry one effective prior vote.
        for observed, expected in [(149,10), (148,25), (59,25), (58,50), (19,50), (18,75), (4,75), (3,100)]:
            self.assertEqual(frequency_award(observed, 900, 100, 100), expected)
        self.assertEqual(frequency_award(0, 100000, 75, 100), 75)
        self.assertEqual(frequency_award(0, 100000, 100, 100), 100)

    def test_existing_schema_one_puzzle_reveals_original_awards(self):
        game = self.one_question()
        sid = game.create("legacy")["id"]
        game.start("legacy", sid, 1)
        db = sqlite3.connect(self.path)
        db.executescript("""
            DROP VIEW frozen_answers;
            DROP TABLE frequency_awards;
            DROP TABLE score_snapshots;
            PRAGMA user_version=1;
        """)
        db.close()
        restored = self.one_question()
        self.assertEqual(self.read("PRAGMA user_version"), [(2,)])
        self.assertEqual(self.read("SELECT COUNT(*) FROM score_snapshots"), [(0,)])
        result = restored.act("legacy", sid, 1, "old-round", "submit", "Entry 0-2")["result"]
        self.assertEqual((result["score_version"], result["sample_size"], result["points"]), ("editorial-v1", 0, 100))
        self.assertEqual(result["valid_answers"][0], {"name":"Entry 0-2","points":100})


if __name__ == "__main__":
    unittest.main()
