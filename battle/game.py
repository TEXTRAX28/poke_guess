"""Server-authoritative battle turns, rarity awards and transactional run completion."""

import base64
import hashlib
import json
import random
import secrets
from datetime import date, datetime, time, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

from engine import GameError
from .config import DIFFICULTIES, ROOT, RULES, TIERS
from .content import choose_set, release
from .import_data import read_archive
from . import beginner, families, moves, pokedex, silhouettes
from .accounts import Accounts
from .matching import BattleMatcher, normalise


@lru_cache(maxsize=1)
def resources():
    facts = read_archive("facts.json.gz")
    return facts, BattleMatcher(facts), release()


def award(fame, count, total, minimum=RULES["OBSERVED_MINIMUM"]):
    prior = next(t for t in TIERS if t["fame"] == (fame or 1))
    if total < minimum:
        return prior, "fame"
    weight = RULES["PRIOR_WEIGHT"]
    share = (count + weight * prior["prior"]) / (total + weight) if count else 0
    return next(t for t in TIERS if share >= t["min_share"]), "observed"


def score(difficulty, turns):
    hits = sum(row["status"] == "hit" for row in turns)
    won = hits >= RULES["HITS_TO_KO"]
    saved = RULES["ROUNDS"] - len(turns) if won else 0
    ko = DIFFICULTIES[difficulty]["ko"] if won else 0
    speed = saved * RULES["SPEED_BONUS_PER_UNUSED_ROUND"]
    clean = won and len(turns) == RULES["HITS_TO_KO"] and all(row["triesUsed"] == 1 for row in turns)
    perfect = RULES["PERFECT_KO_BONUS"] if clean else 0
    points = sum(row["points"] for row in turns)
    return dict(
        hits=hits,
        ko=ko,
        answerPoints=points,
        roundsSaved=saved,
        speedBonus=speed,
        perfectBonus=perfect,
        total=points + ko + speed + perfect,
    )


def share_text(run, history, total):
    name = f"Daily #{run['daily_number']}" if run["mode"] == "daily" else "Unlimited game"
    win = sum(turn["status"] == "hit" for turn in history) >= RULES["HITS_TO_KO"]
    outcome = "Victory in" if win else "Escape in"
    squares = {t["points"]: t["square"] for t in TIERS}
    strip = "".join(squares.get(turn["points"], "⬛") for turn in history)
    title = DIFFICULTIES[run["difficulty"]]["label"]
    return f"PokeGuess {name} · {title} · {outcome} {len(history)}/{RULES['ROUNDS']} · {total} pts\n{strip}"


class Battles:
    def __init__(self, engine, *, beta=False):
        self.engine = engine
        self.beta = beta
        self.observed_minimum = RULES["BETA_OBSERVED_MINIMUM"] if beta else RULES["OBSERVED_MINIMUM"]
        self.pick_totals = "battle_beta_picks" if beta else "battle_picks"
        self.accounts = Accounts(engine)
        self.facts, self.matcher, self.release = resources()
        self.dex = pokedex.index()["species"]
        self.animated = set(json.loads((ROOT / "battle/dex-art.json").read_text())["animated"])
        visual = silhouettes.questions(self.dex, self.facts)
        self.silhouette_pool = {
            tier: [key for key, q in visual.items() if q["difficulty"] == tier] for tier in ("medium", "hard")
        }
        self.questions = {**self.release["questions"], **visual}
        self.portraits = json.loads((ROOT / "battle/assets.lock.json").read_text())["portraits"]
        self.front_bounds = json.loads((ROOT / "web/assets/sprites/bounds.json").read_text())["front"]
        self.tz = ZoneInfo(RULES["DAILY_RESET_TZ"])
        self.launch = date.fromisoformat(RULES["LAUNCH_DATE"])
        self.cleanup_after = 0

    def calendar(self):
        now = datetime.fromtimestamp(self.engine.clock(), self.tz)
        tomorrow = datetime.combine(now.date() + timedelta(days=1), time(), self.tz)
        return now.date().isoformat(), (now.date() - self.launch).days + 1, int(tomorrow.timestamp() * 1000)

    def home(self, guest):
        day, number, reset = self.calendar()
        with self.engine._connection() as db:
            rows = db.execute(
                "SELECT difficulty,id,completed_at FROM battles WHERE guest=? AND day=? AND mode='daily'",
                (guest, day),
            )
            dailies = {r["difficulty"]: {"id": r["id"], "done": r["completed_at"] is not None} for r in rows}
            for row in db.execute(
                "SELECT difficulty FROM daily_completions WHERE player_id=? AND day=?", (guest, day)
            ):
                dailies.setdefault(row["difficulty"], {"id": None, "done": True})
        return dict(
            day=day,
            number=number,
            reset=reset,
            daily=dailies,
            rules={
                **RULES,
                "OBSERVED_MINIMUM": self.observed_minimum,
                "COUNT_UNLIMITED_PICKS": self.beta,
                "PARTNER_POOL": list(families.roots()),
            },
            discoverable=len(self.dex),
            now=int(self.engine.clock() * 1000),
        )

    def actor(self, number):
        fact = self.facts["pokemon-species-" + str(number)]
        return dict(id=number, name=fact["name"], types=fact["types"], animated=number in self.animated)

    def partners(self, guest):
        with self.engine._connection() as db:
            stored = dict(
                db.execute(
                    "SELECT root_species_id,current_species_id FROM partners WHERE player_id=?", (guest,)
                )
            )
        roster = []
        for root in families.roots():
            current = stored.get(root, root)
            roster.append(
                {
                    **self.actor(current),
                    "rootSpeciesId": root,
                    "rootName": self.actor(root)["name"],
                    "depth": families.family(root)["depth"],
                    "moves": moves.available(current),
                    "bounds": self.portraits["back"][str(current)],
                }
            )
        return roster

    def create(self, guest, mode, difficulty, partner=None):
        if mode not in ("daily", "unlimited") or difficulty not in DIFFICULTIES:
            raise GameError(400, "Choose a battle mode and difficulty.")
        if partner is not None and (type(partner) is not int or partner not in families.roots()):
            raise GameError(400, "Choose a first-stage partner from the roster.")
        day, number, _ = self.calendar()
        with self.engine._transaction() as db:
            self.accounts.lock_player(db, guest)
            if mode == "daily":
                saved = db.execute(
                    "SELECT * FROM battles WHERE guest=? AND day=? AND difficulty=? AND mode='daily'",
                    (guest, day, difficulty),
                ).fetchone()
                if saved:
                    return self._view(db, saved)
                if self.accounts.daily_completed(db, guest, day, difficulty):
                    raise GameError(409, "This Daily battle is already finished.")
            root, current = self.accounts.run_partner(db, guest, partner)
            sid = secrets.token_urlsafe(24)
            rng = random.Random(f"{day}/{difficulty}" if mode == "daily" else sid)
            version = self.release["version"]
            issued = None
            if mode == "daily":
                issued = db.execute("SELECT deck,version FROM battles WHERE mode='daily' AND day=? "
                                    "AND difficulty=? ORDER BY id LIMIT 1", (day, difficulty)).fetchone()
                if issued:
                    deck, version = json.loads(issued["deck"]), issued["version"]
                else:
                    rotation = self.release["calendar"][difficulty]
                    deck = rotation[(number - 1) % len(rotation)]
            else:
                pool = [q for q in self.release["questions"].values() if q["difficulty"] == difficulty]
                deck = beginner.deck(pool, rng) if difficulty == "easy" else choose_set(pool, rng)
            if not issued and difficulty in self.silhouette_pool:
                seed = day if mode == "daily" else sid
                deck = list(deck)
                deck[1] = random.Random(f"silhouette/{seed}/{difficulty}").choice(self.silhouette_pool[difficulty])
            mystery = self.questions[deck[1]].get("silhouette")
            low, high = RULES["OPPONENT_POOL"]
            opponents = list(range(low, high + 1))
            if difficulty == "easy":
                opponents = RULES["EASY_OPPONENTS"][:]
            elif difficulty == "medium":
                opponents = [
                    i
                    for i in opponents
                    if "nonlegendary" in self.facts[f"pokemon-species-{i}"]["tags"]
                    and "mythical" not in self.facts[f"pokemon-species-{i}"]["tags"]
                ]
            rng.shuffle(opponents)
            opponent = next(i for i in opponents if i != mystery and families.family_root(i) != root)
            db.execute(
                """INSERT INTO battles(id,guest,mode,difficulty,day,daily_number,version,deck,partner,
                     opponent,player_id,partner_root_species_id,partner_species_id_at_start,rules_version)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,2)""",
                (
                    sid,
                    guest,
                    mode,
                    difficulty,
                    day,
                    number,
                    version,
                    json.dumps(deck),
                    current,
                    opponent,
                    guest,
                    root,
                    current,
                ),
            )
            return self._view(db, self._run(db, guest, sid))

    @staticmethod
    def _run(db, guest, sid):
        row = db.execute("SELECT * FROM battles WHERE guest=? AND id=?", (guest, sid)).fetchone()
        if not row:
            raise GameError(404, "This battle belongs to its original browser.")
        if db.execute("SELECT 1 FROM battle_abandoned WHERE battle=?", (sid,)).fetchone():
            raise GameError(410, "This Unlimited battle has been abandoned.")
        return row

    def abandon(self, guest, sid):
        with self.engine._transaction() as db:
            self.accounts.lock_player(db, guest)
            row = db.execute(
                "SELECT mode,completed_at FROM battles WHERE id=? AND guest=?", (sid, guest)
            ).fetchone()
            if not row:
                raise GameError(404, "This battle belongs to its original browser.")
            if row["mode"] != "unlimited":
                raise GameError(409, "Daily battles stay saved.")
            if row["completed_at"] is None:
                db.execute(
                    "INSERT INTO battle_abandoned VALUES(?,?) ON CONFLICT DO NOTHING",
                    (sid, self.engine.clock()),
                )
            return {"left": True}

    def entry(self, key):
        e = self.facts[key]
        return dict(
            id=key,
            name=e["name"],
            category=e["kind"],
            fact=e["fact"],
            source=e["source"],
            dex=e.get("dex"),
            bounds=self.portraits["front"].get(str(e.get("dex"))),
        )

    def clue_image(self, guest, sid, position, kind):
        with self.engine._connection() as db:
            self._run(db, guest, sid)
            turn = db.execute(
                "SELECT prompt FROM battle_turns WHERE battle=? AND position=?", (sid, position)
            ).fetchone()
        species = self.questions[turn["prompt"]].get(kind) if turn else None
        if species is None:
            raise GameError(404, "No such picture for this round.")
        if kind == "picture":
            return (ROOT / f"web/assets/sprites/front/{species}.png").read_bytes()
        return base64.b64decode(silhouettes.masks()[str(species)])

    def _finish(self, db, run, turn, text, status, key=None, form=None):
        question = self.questions[turn["prompt"]]
        # A round opened by an older client may predate the choices table.
        options = moves.available(run["partner"])
        if options:
            db.execute(
                "INSERT INTO battle_move_choices VALUES(?,?,?) ON CONFLICT DO NOTHING",
                (run["id"], turn["position"], options[0]["key"]),
            )
        if form:
            db.execute("INSERT INTO battle_forms VALUES(?,?,?)", (run["id"], turn["position"], form[1]))
        points, tier_name, basis = 0, None, None
        if key and "silhouette" in question:
            points, basis = RULES["SILHOUETTE_POINTS"], "silhouette"
        elif key:
            pick_version = question.get("pickVersion", run["version"])
            # Different trainers can cross the threshold on the same prompt at the same time.
            # SQLite already serializes writers with BEGIN IMMEDIATE.
            if self.engine.database.postgres:
                db.execute("SELECT pg_advisory_xact_lock(hashtext(?),hashtext(?))", (pick_version, question["id"]))
            total, count = db.execute(
                f"""SELECT COALESCE(SUM(count),0),
                    COALESCE(SUM(CASE WHEN answer=? THEN count ELSE 0 END),0)
                    FROM {self.pick_totals} WHERE version=? AND prompt=?""",
                (key, pick_version, question["id"]),
            ).fetchone()
            tier, basis = award(self.facts[key].get("fame"), int(count), int(total), self.observed_minimum)
            points, tier_name = tier["points"], tier["label"]
            daily = run["mode"] == "daily"
            contributes = self.accounts.credit_daily_pick(db, run, turn["position"]) if daily else self.beta
            if contributes:
                table = "battle_picks" if daily else "battle_unlimited_picks"
                db.execute(
                    f"""INSERT INTO {table}(version,prompt,answer,count) VALUES(?,?,?,1)
                        ON CONFLICT(version,prompt,answer) DO UPDATE SET count={table}.count+1""",
                    (pick_version, question["id"], key),
                )
        if key:
            entry = self.facts[key]
            if entry["kind"] == "Species" and entry.get("dex") and run["player_id"]:
                self.accounts.discover(db, run["player_id"], entry["dex"], "answer", run["id"])
        now = self.engine.clock()
        db.execute(
            """UPDATE battle_turns SET resolved=?,submitted=?,answer=?,status=?,tier=?,points=?,basis=?
                      WHERE battle=? AND position=?""",
            (
                now,
                text if status != "timeout" else None,
                key,
                status,
                tier_name,
                points,
                basis,
                run["id"],
                turn["position"],
            ),
        )
        self._complete_if_finished(db, run)

    def _complete_if_finished(self, db, run):
        if run["completed_at"] is not None:
            return
        turns = list(
            db.execute(
                'SELECT status,points,try_count AS "triesUsed" FROM battle_turns '
                "WHERE battle=? AND resolved IS NOT NULL ORDER BY position",
                (run["id"],),
            )
        )
        tally = score(run["difficulty"], turns)
        won = tally["hits"] >= RULES["HITS_TO_KO"]
        if not won and len(turns) < RULES["ROUNDS"]:
            return
        if run["rules_version"] == 1:
            # Already-open battles predate family ownership and XP. Preserve their earned points.
            legacy_bonus = 100 if tally["hits"] == 7 else 0
            total = tally["answerPoints"] + tally["ko"] + legacy_bonus
            tally.update(
                roundsSaved=0,
                speedBonus=0,
                perfectBonus=0,
                score=total,
                total=total,
                legacyBonus=legacy_bonus,
                archived=True,
                xpAwarded=0,
                xpBefore=0,
                xpAfter=0,
                levelBefore=1,
                levelAfter=1,
            )
            now = self.engine.clock()
            db.execute(
                "UPDATE battles SET completed_at=?,finalized_at=?,xp_awarded=0,result_json=? WHERE id=?",
                (now, now, json.dumps(tally), run["id"]),
            )
            if run["player_id"] and run["mode"] == "daily":
                db.execute(
                    "INSERT INTO daily_completions VALUES(?,?,?) ON CONFLICT DO NOTHING",
                    (run["player_id"], run["day"], run["difficulty"]),
                )
            return
        self.accounts.finalize(db, run, tally["total"], won, breakdown=tally)

    def _active(self, db, run):
        now = self.engine.clock()
        if now >= self.cleanup_after:
            db.execute(
                "UPDATE battle_turns SET submitted=NULL,tried='[]' WHERE "
                "(submitted IS NOT NULL OR tried<>'[]') AND resolved<?",
                (now - 7 * 86400,),
            )
            self.cleanup_after = now + 3600
        if run["completed_at"] is not None:
            return db.execute(
                "SELECT * FROM battle_turns WHERE battle=? AND resolved IS NOT NULL "
                "ORDER BY position DESC LIMIT 1",
                (run["id"],),
            ).fetchone()
        turn = db.execute(
            "SELECT * FROM battle_turns WHERE battle=? ORDER BY position DESC LIMIT 1", (run["id"],)
        ).fetchone()
        if turn and turn["resolved"] is None and now >= turn["started"] + RULES["ROUND_SECONDS"]:
            self._finish(db, run, turn, "", "timeout")
            return db.execute(
                "SELECT * FROM battle_turns WHERE battle=? AND position=?", (run["id"], turn["position"])
            ).fetchone()
        return turn

    def _view(self, db, run):
        # A battle left open in a previous release can already have its fourth hit.
        if run["rules_version"] == 1 and run["completed_at"] is None:
            self._complete_if_finished(db, run)
            run = self._run(db, run["guest"], run["id"])
        current = self._active(db, run)
        selections = dict(
            db.execute("SELECT position,move FROM battle_move_choices WHERE battle=?", (run["id"],))
        )
        options = moves.available(run["partner"])
        by_key = {m["key"]: m for m in options}
        forms = dict(db.execute("SELECT position, name FROM battle_forms WHERE battle=?", (run["id"],)))
        history = []
        for r in db.execute(
            "SELECT * FROM battle_turns WHERE battle=? AND resolved IS NOT NULL ORDER BY position",
            (run["id"],),
        ):
            q = self.questions[r["prompt"]]
            pick_version = q.get("pickVersion", run["version"])
            top = None
            if "silhouette" not in q and (
                db.execute(
                    f"SELECT COALESCE(SUM(count),0) FROM {self.pick_totals} WHERE version=? AND prompt=?",
                    (pick_version, q["id"]),
                ).fetchone()[0]
                >= RULES["REVEAL_MINIMUM"]
            ):
                top = [
                    dict(name=self.facts[a]["name"], count=int(c))
                    for a, c in db.execute(
                        f"SELECT answer,count FROM {self.pick_totals} WHERE version=? AND prompt=? ORDER BY count DESC,answer LIMIT 5",
                        (pick_version, q["id"]),
                    )
                ]
            history.append(
                dict(
                    index=r["position"],
                    prompt=q["text"],
                    category=q["category"],
                    valid_count=len({self.matcher.labels[a] for a in q["answers"]}) + len(q.get("formSpecies", ())),
                    submitted=r["submitted"],
                    entry=self.entry(r["answer"]) if r["answer"] else None,
                    form=forms.get(r["position"]),
                    move=by_key.get(selections.get(r["position"])),
                    status=r["status"],
                    tier=r["tier"],
                    points=r["points"],
                    triesUsed=r["try_count"],
                    basis=r["basis"],
                    sources=q["sources"],
                    top=top,
                )
            )
            if "silhouette" in q:
                history[-1]["silhouetteAnswer"] = self.entry(q["answers"][0])
            elif q["id"].startswith("casual-") and len(q["answers"]) <= 12:
                history[-1]["acceptedNames"] = sorted(self.facts[a]["name"] for a in q["answers"])
        run = self._run(db, run["guest"], run["id"])
        tally = score(run["difficulty"], history)
        hits = tally["hits"]
        complete = run["completed_at"] is not None
        result = self.accounts.result(db, run["id"]) if complete else None
        if result:
            for field in ("ko", "answerPoints", "roundsSaved", "speedBonus", "perfectBonus"):
                tally[field] = result.get(field, tally[field])
            tally["total"] = result["score"]
        phase = (
            "intro"
            if not current and not complete
            else "complete"
            if complete
            else "active"
            if current["resolved"] is None
            else "feedback"
        )
        state = dict(
            id=run["id"],
            mode=run["mode"],
            difficulty=run["difficulty"],
            day=run["day"],
            number=run["daily_number"],
            partner={
                **self.actor(run["partner"]),
                "rootSpeciesId": run["partner_root_species_id"],
                "moves": options,
            },
            opponent=self.actor(run["opponent"]),
            index=len(history) if complete else current["position"] if current else 0,
            phase=phase,
            history=history,
            hp=max(0, RULES["HITS_TO_KO"] - hits),
            complete=complete,
            escaping=hits + RULES["ROUNDS"] - len(history) < RULES["HITS_TO_KO"],
            now=int(self.engine.clock() * 1000),
            **tally,
        )
        if complete:
            state["result"] = result
            state["share"] = share_text(run, history, tally["total"])
        if phase == "active":
            q = self.questions[current["prompt"]]
            state["round"] = dict(
                token=current["token"],
                move=by_key.get(selections.get(current["position"])) or next(iter(options), None),
                text=q["text"],
                category=q["category"],
                era=q["era"],
                triesLeft=RULES["ATTEMPTS_PER_ROUND"] - current["try_count"],
                deadline=int((current["started"] + RULES["ROUND_SECONDS"]) * 1000),
            )
            if "silhouette" in q:
                state["round"]["silhouette"] = f"/api/battle/runs/{run['id']}/rounds/{current['position']}/silhouette.png"
            elif "picture" in q:
                state["round"]["picture"] = f"/api/battle/runs/{run['id']}/rounds/{current['position']}/picture.png"
                state["round"]["pictureBounds"] = self.front_bounds[str(q["picture"])]
        return state

    def get(self, guest, sid):
        with self.engine._transaction() as db:
            self.accounts.lock_player(db, guest)
            return self._view(db, self._run(db, guest, sid))

    def start(self, guest, sid, position):
        with self.engine._transaction() as db:
            self.accounts.lock_player(db, guest)
            run = self._run(db, guest, sid)
            if run["rules_version"] == 1 and run["completed_at"] is None:
                self._complete_if_finished(db, run)
                if self._run(db, guest, sid)["completed_at"] is not None:
                    return self._view(db, run)
            if run["completed_at"] is not None:
                raise GameError(409, "This battle is finished.")
            current = self._active(db, run)
            if self._run(db, guest, sid)["completed_at"] is not None:
                return self._view(db, run)
            last = current["position"] if current else 0
            if position == last and current:
                return self._view(db, run)
            if (
                position != last + 1
                or position > RULES["ROUNDS"]
                or (current and current["resolved"] is None)
            ):
                raise GameError(409, "This battle is on a different round.")
            q = json.loads(run["deck"])[position - 1]
            db.execute(
                "INSERT INTO battle_turns(battle,position,prompt,token,started) VALUES(?,?,?,?,?)",
                (sid, position, q, secrets.token_urlsafe(24), self.engine.clock()),
            )
            previous = db.execute(
                "SELECT move FROM battle_move_choices WHERE battle=? AND position=?", (sid, position - 1)
            ).fetchone()
            options = moves.available(run["partner"])
            if options:
                pick = (
                    previous["move"]
                    if previous and any(m["key"] == previous["move"] for m in options)
                    else options[0]["key"]
                )
                self._choose(db, run, position, pick)
            return self._view(db, run)

    @staticmethod
    def _choose(db, run, position, pick):
        if pick not in [m["key"] for m in moves.available(run["partner"])]:
            raise GameError(400, "This partner cannot use that move.")
        db.execute(
            """INSERT INTO battle_move_choices VALUES(?,?,?)
                      ON CONFLICT(battle,position) DO UPDATE SET move=excluded.move""",
            (run["id"], position, pick),
        )

    def choose_move(self, guest, sid, index, token, pick):
        with self.engine._transaction() as db:
            self.accounts.lock_player(db, guest)
            run = self._run(db, guest, sid)
            if run["completed_at"] is not None:
                raise GameError(409, "This battle is finished.")
            active = self._active(db, run)
            if (
                not active
                or active["position"] != index
                or not secrets.compare_digest(active["token"], token)
                or active["resolved"] is not None
            ):
                raise GameError(409, "The move for this round is locked.")
            self._choose(db, run, index, pick)
            return {"move": pick}

    def answer(self, guest, sid, index, token, text, move=None):
        if not isinstance(text, str) or len(text) > 120:
            raise GameError(400, "Use an answer of up to 120 characters.")
        with self.engine._transaction() as db:
            self.accounts.lock_player(db, guest)
            run = self._run(db, guest, sid)
            row = db.execute(
                "SELECT * FROM battle_turns WHERE battle=? AND position=?", (sid, index)
            ).fetchone()
            if not row or not secrets.compare_digest(token, row["token"]):
                raise GameError(409, "This answer belongs to a different round.")
            tried = json.loads(row["tried"])
            fingerprint = hashlib.sha256((token + "\0" + normalise(text)).encode()).hexdigest()
            if row["resolved"] is not None:
                if tried and secrets.compare_digest(tried[-1], fingerprint):
                    return self._view(db, run)
                if row["status"] == "timeout" and not text.strip():
                    return self._view(db, run)
                raise GameError(409, "This round is finished.")
            if run["completed_at"] is not None:
                raise GameError(409, "This battle is finished.")
            if run["rules_version"] == 1:
                self._complete_if_finished(db, run)
                if self._run(db, guest, sid)["completed_at"] is not None:
                    return self._view(db, run)
            now = self.engine.clock()
            if now >= row["started"] + RULES["ROUND_SECONDS"]:
                self._finish(db, run, row, "", "timeout")
                return self._view(db, run)
            remaining = RULES["ATTEMPTS_PER_ROUND"] - row["try_count"]
            if not text.strip():
                return {"status": "empty", "triesLeft": remaining}
            if fingerprint in tried:
                return {"status": "repeat", "triesLeft": remaining}
            last_try = row["last_try_at"]
            if (
                last_try is not None
                and round(now * 1000) - round(last_try * 1000) < RULES["ATTEMPT_INTERVAL_MS"]
            ):
                return {"status": "throttled", "triesLeft": remaining}
            if move is not None:
                self._choose(db, run, index, move)
            tried.append(fingerprint)
            db.execute(
                "UPDATE battle_turns SET try_count=try_count+1,last_try_at=?,tried=? "
                "WHERE battle=? AND position=?",
                (now, json.dumps(tried), sid, index),
            )
            question = self.questions[row["prompt"]]
            form = pokedex.resolve_form(text, question)
            key = form[0] if form else self.matcher.resolve(text, question["answers"])
            if not key and remaining > 1:
                return {"status": "wrong", "triesLeft": remaining - 1}
            self._finish(db, run, row, text, "hit" if key else "miss", key, form)
            return self._view(db, run)
