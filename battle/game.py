"""Server-authoritative battle state. Reuse the existing SQLite transaction boundary."""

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
from . import moves, pokedex
from .matching import BattleMatcher


@lru_cache(maxsize=1)
def resources():
    facts = read_archive("facts.json.gz")
    return facts, BattleMatcher(facts), release()


def award(fame, count, total):
    prior = next(t for t in TIERS if t["fame"] == (fame or 1))
    if total < RULES["OBSERVED_MINIMUM"]:
        return prior, "fame"
    weight = RULES["PRIOR_WEIGHT"]
    share = (count + weight * prior["prior"]) / (total + weight) if count else 0
    return next(t for t in TIERS if share >= t["min_share"]), "observed"


def bonuses(difficulty, hits):
    return (
        DIFFICULTIES[difficulty]["ko"] if hits >= RULES["HITS_TO_KO"] else 0,
        RULES["FLAWLESS_BONUS"] if hits == RULES["ROUNDS"] else 0,
    )


class Battles:
    def __init__(self, engine):
        self.engine = engine
        self.facts, self.matcher, self.release = resources()
        self.dex = pokedex.index()["species"]
        self.animated = set(json.loads((ROOT / "battle/dex-art.json").read_text())["animated"])
        self.questions = self.release["questions"]
        self.portraits = json.loads((ROOT / "battle/assets.lock.json").read_text())["portraits"]
        with engine._connection() as db:
            db.executescript((ROOT / "battle/schema.sql").read_text(encoding="utf-8"))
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
        return dict(
            day=day,
            number=number,
            reset=reset,
            daily=dailies,
            rules=RULES,
            discoverable=len(self.dex),
            now=int(self.engine.clock() * 1000),
        )

    def actor(self, number):
        fact = self.facts["pokemon-species-" + str(number)]
        return dict(id=number, name=fact["name"], types=fact["types"], animated=number in self.animated)

    def partners(self):
        lo, hi = RULES["PARTNER_POOL"]
        return [
            {**self.actor(i), "moves": moves.available(i), "bounds": self.portraits["back"][str(i)]}
            for i in range(lo, hi + 1)
        ]

    def create(self, guest, mode, difficulty, partner):
        if mode not in ("daily", "unlimited") or difficulty not in DIFFICULTIES:
            raise GameError(400, "Choose a battle mode and difficulty.")
        lo, hi = RULES["PARTNER_POOL"]
        if type(partner) is not int or not lo <= partner <= hi:
            raise GameError(400, "Choose a partner from the roster.")
        day, number, _ = self.calendar()
        with self.engine._transaction() as db:
            if mode == "daily":
                saved = db.execute(
                    "SELECT * FROM battles WHERE guest=? AND day=? AND difficulty=? AND mode='daily'",
                    (guest, day, difficulty),
                ).fetchone()
                if saved:
                    return self._view(db, saved)
            sid = secrets.token_urlsafe(24)
            rng = random.Random(f"{day}/{difficulty}" if mode == "daily" else sid)
            if mode == "daily":
                rotation = self.release["calendar"][difficulty]
                deck = rotation[(number - 1) % len(rotation)]
            else:
                deck = choose_set([q for q in self.questions.values() if q["difficulty"] == difficulty], rng)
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
            opponent = next(i for i in opponents if i != partner)
            db.execute(
                "INSERT INTO battles VALUES(?,?,?,?,?,?,?,?,?,?,NULL)",
                (
                    sid,
                    guest,
                    mode,
                    difficulty,
                    day,
                    number,
                    self.release["version"],
                    json.dumps(deck),
                    partner,
                    opponent,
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
            row = db.execute(
                "SELECT mode,completed_at FROM battles WHERE id=? AND guest=?", (sid, guest)
            ).fetchone()
            if not row:
                raise GameError(404, "This battle belongs to its original browser.")
            if row["mode"] != "unlimited":
                raise GameError(409, "Daily battles stay saved.")
            if row["completed_at"] is None:
                db.execute("INSERT OR IGNORE INTO battle_abandoned VALUES(?,?)", (sid, self.engine.clock()))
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

    def _finish(self, db, run, turn, text, timeout):
        question = self.questions[turn["prompt"]]
        # A round opened by an older client may predate the choices table.
        options = moves.available(run["partner"])
        if options:
            db.execute(
                "INSERT OR IGNORE INTO battle_move_choices VALUES(?,?,?)",
                (run["id"], turn["position"], options[0]["key"]),
            )
        form = None if timeout else pokedex.resolve_form(text, question)
        key = form[0] if form else None if timeout else self.matcher.resolve(text, question["answers"])
        if form:
            db.execute("INSERT INTO battle_forms VALUES(?,?,?)", (run["id"], turn["position"], form[1]))
        points, tier_name, basis = 0, None, None
        if key:
            total, count = db.execute(
                """SELECT COALESCE(SUM(count),0),
                    COALESCE(SUM(CASE WHEN answer=? THEN count ELSE 0 END),0)
                    FROM battle_picks WHERE version=? AND prompt=?""",
                (key, run["version"], question["id"]),
            ).fetchone()
            tier, basis = award(self.facts[key].get("fame"), count, total)
            points, tier_name = tier["points"], tier["label"]
            if run["mode"] == "daily":
                db.execute(
                    """INSERT INTO battle_picks VALUES(?,?,?,1)
                          ON CONFLICT(version,prompt,answer) DO UPDATE SET count=count+1""",
                    (run["version"], question["id"], key),
                )
        status = "hit" if key else "timeout" if timeout else "miss"
        now = self.engine.clock()
        db.execute(
            """UPDATE battle_turns SET resolved=?,submitted=?,answer=?,status=?,tier=?,points=?,basis=?
                      WHERE battle=? AND position=?""",
            (
                now,
                text if not timeout else None,
                key,
                status,
                tier_name,
                points,
                basis,
                run["id"],
                turn["position"],
            ),
        )
        if turn["position"] == RULES["ROUNDS"]:
            db.execute("UPDATE battles SET completed_at=? WHERE id=?", (now, run["id"]))

    def _active(self, db, run):
        now = self.engine.clock()
        if now >= self.cleanup_after:
            db.execute(
                "UPDATE battle_turns SET submitted=NULL WHERE submitted IS NOT NULL AND resolved<?",
                (now - 7 * 86400,),
            )
            self.cleanup_after = now + 3600
        turn = db.execute(
            "SELECT * FROM battle_turns WHERE battle=? ORDER BY position DESC LIMIT 1", (run["id"],)
        ).fetchone()
        if (
            turn
            and turn["resolved"] is None
            and self.engine.clock() > turn["started"] + RULES["ROUND_SECONDS"] + RULES["GRACE_SECONDS"]
        ):
            self._finish(db, run, turn, "", True)
            return db.execute(
                "SELECT * FROM battle_turns WHERE battle=? AND position=?", (run["id"], turn["position"])
            ).fetchone()
        return turn

    def _view(self, db, run):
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
            top = None
            if (
                db.execute(
                    "SELECT COALESCE(SUM(count),0) FROM battle_picks WHERE version=? AND prompt=?",
                    (run["version"], q["id"]),
                ).fetchone()[0]
                >= RULES["REVEAL_MINIMUM"]
            ):
                top = [
                    dict(name=self.facts[a]["name"], count=c)
                    for a, c in db.execute(
                        "SELECT answer,count FROM battle_picks WHERE version=? AND prompt=? ORDER BY count DESC,answer LIMIT 5",
                        (run["version"], q["id"]),
                    )
                ]
            history.append(
                dict(
                    index=r["position"],
                    prompt=q["text"],
                    category=q["category"],
                    valid_count=len(q["answers"]),
                    submitted=r["submitted"],
                    entry=self.entry(r["answer"]) if r["answer"] else None,
                    form=forms.get(r["position"]),
                    move=by_key.get(selections.get(r["position"])),
                    status=r["status"],
                    tier=r["tier"],
                    points=r["points"],
                    basis=r["basis"],
                    sources=q["sources"],
                    top=top,
                )
            )
        hits = sum(r["status"] == "hit" for r in history)
        ko, flawless = bonuses(run["difficulty"], hits)
        complete = len(history) == RULES["ROUNDS"]
        phase = (
            "intro"
            if not current
            else "active"
            if current["resolved"] is None
            else "complete"
            if complete
            else "feedback"
        )
        state = dict(
            id=run["id"],
            mode=run["mode"],
            difficulty=run["difficulty"],
            day=run["day"],
            number=run["daily_number"],
            partner={**self.actor(run["partner"]), "moves": options},
            opponent=self.actor(run["opponent"]),
            index=current["position"] if current else 0,
            phase=phase,
            history=history,
            hits=hits,
            hp=max(0, RULES["HITS_TO_KO"] - hits),
            ko=ko,
            flawless=flawless,
            complete=complete,
            escaping=hits + RULES["ROUNDS"] - len(history) < RULES["HITS_TO_KO"],
            now=int(self.engine.clock() * 1000),
            total=sum(r["points"] for r in history) + ko + flawless,
        )
        if phase == "active":
            q = self.questions[current["prompt"]]
            state["round"] = dict(
                token=current["token"],
                move=by_key.get(selections.get(current["position"])) or next(iter(options), None),
                text=q["text"],
                category=q["category"],
                era=q["era"],
                deadline=int((current["started"] + RULES["ROUND_SECONDS"]) * 1000),
            )
        return state

    def get(self, guest, sid):
        with self.engine._transaction() as db:
            return self._view(db, self._run(db, guest, sid))

    def start(self, guest, sid, position):
        with self.engine._transaction() as db:
            run = self._run(db, guest, sid)
            current = self._active(db, run)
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
            run = self._run(db, guest, sid)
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
        with self.engine._transaction() as db:
            run = self._run(db, guest, sid)
            row = db.execute(
                "SELECT * FROM battle_turns WHERE battle=? AND position=?", (sid, index)
            ).fetchone()
            if not row or not secrets.compare_digest(token, row["token"]):
                raise GameError(409, "This answer belongs to a different round.")
            if row["resolved"] is None:
                expired = (
                    self.engine.clock() > row["started"] + RULES["ROUND_SECONDS"] + RULES["GRACE_SECONDS"]
                )
                if not expired and move is not None:
                    self._choose(db, run, index, move)
                self._finish(db, run, row, text, expired)
            return self._view(db, run)
