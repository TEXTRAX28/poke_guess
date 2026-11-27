"""SQLite catalogue snapshots and server-owned quiz sessions."""
import hashlib
import json
import logging
import random
import secrets
import sqlite3
import time
from collections import defaultdict
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

import content_admin
from matcher import MATCHER_VERSION, Resolver


ROOT = Path(__file__).resolve().parent
RULES = "editorial-v1"
FREQUENCY_VERSION = "frequency-v1"
MIN_RESPONSES = 500
PRIOR_STRENGTH = 100
PRIOR_WEIGHTS = {10: 16, 25: 8, 50: 4, 75: 2, 100: 1}
ATTEMPT_LIMIT = 8
POINTS = {10, 25, 50, 75, 100}
MESSAGES = {
    "ambiguous": "That name could refer to more than one entry. Be more specific.",
    "unrecognised": "Name not recognised. Check the spelling.",
    "recognised_but_ineligible": "Recognised, but outside this question’s type or scope.",
    "attempt_limit": "Guess limit reached. Skip to continue.",
    "already_committed": "This round is already closed.",
}
LOG = logging.getLogger(__name__)


def frequency_award(responses, total, editorial, combined_weight):
    """Use exact integer comparisons at the published smoothed-share boundaries."""
    numerator = responses * combined_weight + PRIOR_STRENGTH * PRIOR_WEIGHTS[editorial]
    denominator = (total + PRIOR_STRENGTH) * combined_weight
    for per_thousand, points in ((150, 10), (60, 25), (20, 50), (5, 75)):
        if 1000 * numerator >= per_thousand * denominator:
            return points
    if not responses and editorial < 100:
        return 75
    return 100


class GameError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def select_questions(questions, count, recent, rng):
    """One distinct category per slot; guarantee easy and hard across the mix."""
    groups = defaultdict(list)
    for q in questions:
        groups[q["category"]].append(q)
    if len(groups) < count:
        raise GameError(503, f"The mix needs {count} reviewed categories with suitable pools.")
    # Shuffle first so ties in recent-play counts are random.
    def pick(pool):
        shuffled = list(pool)
        rng.shuffle(shuffled)
        return min(shuffled, key=lambda q: recent.get(q["id"], 0))

    chosen = []
    if count >= 2:
        pairs = [(a, b) for a in groups for b in groups if a != b
                 and any(q["difficulty"] == "easy" for q in groups[a])
                 and any(q["difficulty"] == "hard" for q in groups[b])]
        if not pairs:
            raise GameError(503, "The mix needs approachable and challenging questions in distinct categories.")
        rng.shuffle(pairs)
        def cost(group, difficulty):
            return min(recent.get(q["id"], 0) for q in groups[group] if q["difficulty"] == difficulty)
        a, b = min(pairs, key=lambda pair: cost(pair[0], "easy") + cost(pair[1], "hard"))
        for category, difficulty in [(a, "easy"), (b, "hard")]:
            chosen.append(pick(q for q in groups.pop(category) if q["difficulty"] == difficulty))
    candidates = [pick(pool) for pool in groups.values()]
    rng.shuffle(candidates)
    candidates.sort(key=lambda q: recent.get(q["id"], 0))
    chosen.extend(candidates[:count - len(chosen)])
    rng.shuffle(chosen)
    return chosen


class Engine:
    def __init__(self, db_path, bank_path=ROOT / "catalogue" / "bank.json", *,
                 clock=time.time, rounds=7, seconds=25, require_release=True):
        if rounds < 1 or seconds < 1:
            raise ValueError("A daily needs positive round and time limits.")
        self.path = Path(db_path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.clock = clock
        self.rounds = rounds
        self.seconds = seconds
        self._last_cleanup = float("-inf")
        bank = content_admin.read(Path(bank_path))
        if require_release:
            self._verify_release(bank)
        if bank.get("matching_version", MATCHER_VERSION) != MATCHER_VERSION:
            raise ValueError("Catalogue requires an unsupported matching policy")
        if bank.get("scoring_version", RULES) != RULES:
            raise ValueError("Catalogue requires an unsupported scoring policy")
        self.version = str(bank["version"])
        with self._connection() as db:
            db.execute("PRAGMA journal_mode=WAL")
            if db.execute("PRAGMA user_version").fetchone()[0] not in (0, 1, 2):
                raise ValueError("Unsupported database schema version")
            schema = (ROOT / "db_schema.sql").read_text(encoding="utf-8")
            db.executescript("BEGIN IMMEDIATE;\n" + schema + "\nCOMMIT;")
        with self._transaction() as db:
            self._install(db, bank)

    @staticmethod
    def _verify_release(bank):
        content_admin.validate(bank)
        if bank["language"] != "en":
            raise ValueError("The release must use the supported English dictionary")
        if {q["status"] for q in bank["questions"]} - {"published", "retired"}:
            raise ValueError("Serving requires a published release without drafts")
        history = bank.get("history", [])
        if len(history) < 2:
            raise ValueError("The release needs recorded review and publication events")
        reviewed, published = history[-2:]
        if (published.get("action") != "published" or published.get("version") != bank["version"]
                or published.get("digest") != content_admin.digest(bank)):
            raise ValueError("Published content differs from its recorded release")
        # Publication changes only the status of reviewed questions. Verify the
        # review event against that pre-publication representation as well.
        prior = dict(bank, questions=[
            dict(q, status="reviewed") if q["status"] == "published" else q for q in bank["questions"]
        ])
        if (reviewed.get("action") != "reviewed" or reviewed.get("version") != bank["version"]
                or reviewed.get("digest") != content_admin.digest(prior)):
            raise ValueError("The published content lacks a matching review record")

    @contextmanager
    def _connection(self):
        db = sqlite3.connect(self.path, timeout=8, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            yield db
        finally:
            db.close()

    @contextmanager
    def _transaction(self):
        with self._connection() as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                now = self.clock()
                cleanup_due = now - self._last_cleanup >= 3600
                if cleanup_due:
                    db.execute("UPDATE outcomes SET submitted=NULL WHERE submitted IS NOT NULL AND created_at < ?", (now - 7 * 86400,))
                    db.execute("UPDATE attempts SET fingerprint='' WHERE fingerprint<>'' AND created_at < ?",
                               (now - 7 * 86400,))
                    db.execute("UPDATE reports SET note=NULL WHERE note IS NOT NULL AND created_at < ?", (now - 30 * 86400,))
                yield db
                db.commit()
                if cleanup_due:
                    self._last_cleanup = now
            except BaseException:
                db.rollback()
                raise

    def _install(self, db, bank):
        v = self.version
        digest = hashlib.sha256(json.dumps(bank, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        existing = db.execute("SELECT digest FROM catalogues WHERE version=?", (v,)).fetchone()
        if existing:
            if existing["digest"] != digest:
                raise ValueError("Catalogue changed under the same version. Publish a new version.")
            return
        db.execute("INSERT INTO catalogues VALUES(?,?,?)", (v, digest, self.clock()))
        types = {}
        for entity in bank["entities"]:
            eid = entity["id"]
            types[eid] = entity["type"]
            db.execute("INSERT INTO entities VALUES(?,?,?,?,?)",
                       (v, eid, entity["type"], entity["name"], entity["source"]))
            db.executemany("INSERT INTO aliases(catalogue,entity,name,source) VALUES(?,?,?,?)",
                           [(v, eid, alias, f"Editorial alias review in catalogue {v}")
                            for alias in entity.get("aliases", [])])
        db.executemany("INSERT INTO entity_details VALUES(?,?,?,?)",
                       [(v, e["id"], e.get("description", ""), e.get("species_id")) for e in bank["entities"]])
        for q in bank["questions"]:
            if q["status"] not in {"draft", "reviewed", "published", "retired"}:
                raise ValueError(f"Invalid lifecycle for {q['id']}")
            if q["difficulty"] not in {"easy", "medium", "hard"}:
                raise ValueError(f"Invalid difficulty for {q['id']}")
            if q["status"] == "published" and len(q["answers"]) < 2:
                raise ValueError(f"Rare-answer pool too small for {q['id']}")
            db.execute("INSERT INTO questions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                       (v, *(q[k] for k in ("id", "version", "status", "category", "difficulty", "answer_type",
                                            "scope", "prompt", "hint", "explanation", "source"))))
            for eid, points in q["answers"].items():
                if types.get(eid) != q["answer_type"] or points not in POINTS:
                    raise ValueError(f"Invalid answer in {q['id']}: {eid}")
                db.execute("INSERT INTO answer_scores VALUES(?,?,?,?)", (v, q["id"], eid, points))
            db.executemany("INSERT INTO scope_entities VALUES(?,?,?)",
                           [(v, q["id"], eid) for eid in q.get("scope_entity_ids", [])])

    @lru_cache(maxsize=4)
    def _resolver(self, catalogue, policy):
        if policy != MATCHER_VERSION:
            raise GameError(503, "The resolver for this archived puzzle is unavailable.")
        with self._connection() as db:
            entities = {r["id"]: dict(r, aliases=[]) for r in
                        db.execute("SELECT id,name,type FROM entities WHERE catalogue=?", (catalogue,))}
            for r in db.execute("SELECT entity,name FROM aliases WHERE catalogue=?", (catalogue,)):
                entities[r["entity"]]["aliases"].append(r["name"])
        return Resolver(list(entities.values()))

    def _today(self):
        return datetime.fromtimestamp(self.clock(), timezone.utc).date().isoformat()

    def _freeze_awards(self, db, puzzle, cutoff_day):
        cutoff = datetime.fromisoformat(cutoff_day).replace(tzinfo=timezone.utc).timestamp()
        by_position = defaultdict(dict)
        # Only closed historical daily dates, with outcomes submitted before the
        # cutoff, can inform this puzzle. Practice always uses the ranked timer
        # as a reference, even when the practice timer itself is different.
        for r in db.execute("""
            SELECT target.position,o.entity,COUNT(*) AS responses
            FROM puzzles p JOIN puzzle_rounds pr ON pr.puzzle=p.id
            JOIN puzzle_rounds target ON target.puzzle=? AND target.question=pr.question AND target.version=pr.version
            JOIN sessions s ON s.puzzle=p.id
            JOIN outcomes o ON o.session=s.id AND o.position=pr.position
            WHERE p.daily_date<? AND o.created_at<? AND o.status='accepted'
              AND p.catalogue=? AND p.matcher=? AND p.rules=? AND p.seconds=? AND p.attempt_limit=? AND p.count=?
              AND NOT EXISTS (SELECT 1 FROM void_days v WHERE v.puzzle=p.id)
            GROUP BY target.position,o.entity
        """, (puzzle, cutoff_day, cutoff, self.version, MATCHER_VERSION, RULES, self.seconds,
              ATTEMPT_LIMIT, self.rounds)):
            by_position[r["position"]][r["entity"]] = r["responses"]
        pools = defaultdict(list)
        for row in db.execute("SELECT position,entity,points FROM frozen_answers WHERE puzzle=?", (puzzle,)):
            pools[row["position"]].append(row)
        for position, pool in pools.items():
            counts = by_position[position]
            total = sum(counts.values())
            model = FREQUENCY_VERSION if total >= MIN_RESPONSES else RULES
            db.execute("INSERT INTO score_snapshots VALUES(?,?,?,?,?)", (puzzle, position, model, total, cutoff_day))
            if model == FREQUENCY_VERSION:
                weight = sum(PRIOR_WEIGHTS[r["points"]] for r in pool)
                awards = []
                for r in pool:
                    observed = counts.get(r["entity"], 0)
                    points = frequency_award(observed, total, r["points"], weight)
                    awards.append((puzzle, position, r["entity"], points, observed))
                db.executemany("INSERT INTO frequency_awards VALUES(?,?,?,?,?)", awards)

    def _puzzle(self, db, day, seconds, guest=None):
        if day is not None:
            existing = db.execute("SELECT id FROM puzzles WHERE daily_date=?", (day,)).fetchone()
            if existing:
                return existing["id"]
        bank = list(db.execute("""
            SELECT q.id,q.version,q.category,q.difficulty FROM questions q
            JOIN answer_scores a ON q.catalogue=a.catalogue AND q.id=a.question
            WHERE q.catalogue=? AND q.status='published' GROUP BY q.id HAVING COUNT(*)>=3
        """, (self.version,)))
        recent = {}
        if guest:
            recent = dict(db.execute("""
                SELECT pr.question,COUNT(*) FROM
                  (SELECT s.id FROM sessions s JOIN puzzles p ON s.puzzle=p.id
                   WHERE s.guest=? AND p.daily_date IS NULL ORDER BY s.started_at DESC,s.rowid DESC LIMIT 3) recent
                JOIN starts st ON recent.id=st.session JOIN sessions s ON recent.id=s.id
                JOIN puzzle_rounds pr ON pr.puzzle=s.puzzle AND pr.position=st.position GROUP BY pr.question
            """, (guest,)))
        chosen = select_questions(bank, self.rounds, recent, random.SystemRandom())
        pid = secrets.token_urlsafe(18)
        db.execute("INSERT INTO puzzles VALUES(?,?,?,?,?,?,?,?)",
                   (pid, day, self.version, MATCHER_VERSION, RULES, seconds, len(chosen), ATTEMPT_LIMIT))
        db.executemany("INSERT INTO puzzle_rounds VALUES(?,?,?,?)",
                       [(pid, i, q["id"], q["version"]) for i, q in enumerate(chosen, 1)])
        today = self._today()
        self._freeze_awards(db, pid, min(day or today, today))
        return pid

    def prepare_day(self, day=None):
        """Offline scheduling hook; daily creation on first request is the fallback."""
        day = day or self._today()
        if date.fromisoformat(day).isoformat() != day:
            raise ValueError("Expected a UTC date in YYYY-MM-DD format")
        with self._transaction() as db:
            return self._puzzle(db, day, self.seconds)

    prepare = prepare_day

    def void_day(self, day, reason):
        """Private editorial operation. One public reason applies to every session."""
        if not isinstance(reason, str) or not 1 <= len(reason.strip()) <= 500:
            raise ValueError("A short public correction notice is required.")
        with self._transaction() as db:
            row = db.execute("SELECT id FROM puzzles WHERE daily_date=?", (day,)).fetchone()
            if not row:
                raise ValueError("Unknown challenge date")
            db.execute("INSERT INTO void_days VALUES(?,?,?)", (row["id"], reason.strip(), self.clock()))

    def create(self, guest, mode="daily", seconds=None):
        if mode not in ("daily", "unlimited"):
            raise GameError(400, "Choose daily or unlimited.")
        if seconds is not None and (type(seconds) is not int or
                                   mode == "daily" or seconds not in {0, self.seconds, 45}):
            raise GameError(400, "Choose a supported practice timer.")
        with self._transaction() as db:
            day = self._today() if mode == "daily" else None
            if mode == "unlimited":
                n = db.execute("""SELECT COUNT(*) FROM sessions s JOIN puzzles p ON s.puzzle=p.id
                                  WHERE s.guest=? AND s.started_at>=? AND p.daily_date IS NULL""",
                               (guest, self.clock() - 3600)).fetchone()[0]
                if n >= 40:
                    raise GameError(429, "Session limit reached. Try again later.")
            puzzle = self._puzzle(db, day, self.seconds if seconds is None else seconds,
                                  guest if mode == "unlimited" else None)
            row = db.execute("SELECT id FROM sessions WHERE guest=? AND puzzle=?", (guest, puzzle)).fetchone()
            sid = row["id"] if row else secrets.token_urlsafe(24)
            if not row:
                db.execute("INSERT INTO sessions(id,guest,puzzle,started_at) VALUES(?,?,?,?)",
                           (sid, guest, puzzle, self.clock()))
            return self._view(db, self._session(db, guest, sid))

    @staticmethod
    def _session(db, guest, sid):
        s = db.execute("""
            SELECT s.*,p.daily_date,p.catalogue,p.matcher,p.rules,p.seconds,p.count,p.attempt_limit,
                   (SELECT reason FROM void_days WHERE puzzle=p.id) void_reason
            FROM sessions s JOIN puzzles p ON s.puzzle=p.id WHERE s.id=? AND s.guest=?
        """, (sid, guest)).fetchone()
        if not s:
            raise GameError(404, "Session unavailable in this browser.")
        return s

    @staticmethod
    def _question(db, s):
        return db.execute("""
            SELECT q.* FROM puzzle_rounds pr JOIN questions q ON q.id=pr.question AND q.version=pr.version
            WHERE pr.puzzle=? AND pr.position=? AND q.catalogue=?
        """, (s["puzzle"], s["position"], s["catalogue"])).fetchone()

    def _expire(self, db, s, now):
        db.execute("""
            INSERT OR IGNORE INTO outcomes(session,position,status,points,created_at)
            SELECT session,position,'timeout',0,? FROM starts
            WHERE session=? AND position=? AND deadline<=?
        """, (now, s["id"], s["position"], now))

    @staticmethod
    def _history(db, s):
        outcomes = db.execute("""
            SELECT o.position AS 'index',o.status,o.points,o.submitted,o.match,e.name AS canonical,
                   q.prompt,q.scope,q.category,q.answer_type,q.explanation,q.source,q.id AS question_id,q.version,
                   COALESCE(ss.model,?) score_version,COALESCE(ss.sample_size,0) sample_size
            FROM outcomes o JOIN puzzle_rounds pr ON pr.position=o.position AND pr.puzzle=?
            JOIN questions q ON q.id=pr.question AND q.catalogue=?
            LEFT JOIN entities e ON e.catalogue=q.catalogue AND e.id=o.entity
            LEFT JOIN score_snapshots ss ON ss.puzzle=pr.puzzle AND ss.position=pr.position
            WHERE o.session=? ORDER BY o.position
        """, (RULES, s["puzzle"], s["catalogue"], s["id"])).fetchall()
        if not outcomes:
            return []
        answers = defaultdict(list)
        for row in db.execute("""
            SELECT o.position,e.name,f.points,f.responses FROM outcomes o
            JOIN frozen_answers f ON f.puzzle=? AND f.position=o.position
            JOIN entities e ON e.id=f.entity AND e.catalogue=f.catalogue
            WHERE o.session=? ORDER BY o.position,f.points DESC,e.name COLLATE NOCASE,e.id
        """, (s["puzzle"], s["id"])):
            answer = {"name": row["name"], "points": row["points"]}
            if row["responses"] is not None:
                answer["responses"] = row["responses"]
            answers[row["position"]].append(answer)
        history = []
        for row in outcomes:
            pool = answers[row["index"]]
            alternative = next((a["name"] for a in pool if a["name"] != row["canonical"]), None)
            code = "accepted_" + row["match"] if row["status"] == "accepted" else row["status"]
            basis = "Historical player responses" if row["score_version"] == FREQUENCY_VERSION else "Editorial familiarity"
            history.append(dict(row, corrected=row["match"] == "typo", code=code, basis=basis,
                                valid_answers=pool, answer_count=len(pool), alternative=alternative))
        return history

    def _view(self, db, s, feedback=None):
        now = self.clock()
        self._expire(db, s, now)
        q = self._question(db, s)
        r = {k: q[k] for k in ("category", "difficulty", "answer_type", "scope")}
        start = db.execute("SELECT deadline FROM starts WHERE session=? AND position=?",
                           (s["id"], s["position"])).fetchone()
        history = self._history(db, s)
        closed = history and history[-1]["index"] == s["position"]
        phase = "ready"
        if start:
            phase = "active"
        if closed:
            phase = "result"
        if s["completed"]:
            phase = "complete"
        response = {"id": s["id"], "mode": "daily" if s["daily_date"] else "unlimited",
                    "day": s["daily_date"], "rounds": s["count"], "index": s["position"],
                    "seconds": s["seconds"], "server_now": int(now * 1000), "phase": phase,
                    "round": r, "total": sum(item["points"] for item in history), "history": history,
                    "attempt_limit": s["attempt_limit"], "void_reason": s["void_reason"]}
        if phase in ("active", "result"):
            deadline = start["deadline"]
            r.update(prompt=q["prompt"], hint=q["hint"], deadline=int(deadline * 1000) if deadline is not None else None)
        if phase == "active":
            used = db.execute("SELECT COUNT(*) FROM attempts WHERE session=? AND position=?",
                              (s["id"], s["position"])).fetchone()[0]
            response["remaining_attempts"] = max(0, s["attempt_limit"] - used)
        if phase == "result":
            response["result"] = history[-1]
        if feedback:
            response["feedback"] = {"code": feedback, "message": MESSAGES[feedback]}
        return response

    def get(self, guest, sid):
        with self._transaction() as db:
            return self._view(db, self._session(db, guest, sid))

    @staticmethod
    def _check_index(s, index):
        if type(index) is not int or s["position"] != index:
            raise GameError(409, "Round changed. Resume the session.")

    def start(self, guest, sid, index):
        with self._transaction() as db:
            s = self._session(db, guest, sid)
            self._check_index(s, index)
            now = self.clock()
            deadline = now + s["seconds"] if s["seconds"] else None
            db.execute("INSERT OR IGNORE INTO starts VALUES(?,?,?,?)", (sid, index, now, deadline))
            return self._view(db, s)

    def act(self, guest, sid, index, key, action, text=""):
        if not isinstance(key, str) or not 1 <= len(key) <= 128:
            raise GameError(400, "A request key is required.")
        if action not in ("submit", "skip") or not isinstance(text, str) or len(text) > 160:
            raise GameError(400, "Enter a name of up to 160 characters.")
        if action == "submit" and not text.strip():
            raise GameError(400, "Enter an answer.")
        if type(index) is not int or action == "skip" and text:
            raise GameError(400, "Invalid round action.")
        fingerprint = hashlib.sha256(json.dumps([index,action,text]).encode()).hexdigest()
        with self._transaction() as db:
            now = self.clock()
            s = self._session(db, guest, sid)
            prior = db.execute("SELECT fingerprint,verdict FROM attempts WHERE session=? AND key=?", (sid, key)).fetchone()
            if prior:
                if not prior["fingerprint"]:
                    raise GameError(409, "The retry window has expired. Resume the session.")
                if fingerprint != prior["fingerprint"]:
                    raise GameError(409, "This request key was already used for another action.")
                view = self._view(db, s)
                if index == s["position"] and view["phase"] == "active" and prior["verdict"] in MESSAGES:
                    view["feedback"] = {"code": prior["verdict"], "message": MESSAGES[prior["verdict"]]}
                return view
            self._check_index(s, index)
            self._expire(db, s, now)
            if db.execute("SELECT 1 FROM outcomes WHERE session=? AND position=?", (sid, index)).fetchone():
                return self._view(db, s, "already_committed")
            if not db.execute("SELECT 1 FROM starts WHERE session=? AND position=?", (sid, index)).fetchone():
                raise GameError(409, "Start the round first.")
            verdict = "skip"
            if action == "submit":
                used = db.execute("SELECT COUNT(*) FROM attempts WHERE session=? AND position=?", (sid, index)).fetchone()[0]
                if used >= s["attempt_limit"]:
                    return self._view(db, s, "attempt_limit")
                q = self._question(db, s)
                match = self._resolver(s["catalogue"], s["matcher"]).resolve(text, q["answer_type"])
                answer = db.execute("SELECT points FROM frozen_answers WHERE puzzle=? AND position=? AND entity=?",
                                    (s["puzzle"], index, match.entity_id)).fetchone()
                verdict = match.status
                if answer is not None:
                    verdict = "accepted_" + verdict
                    db.execute("INSERT INTO outcomes VALUES(?,?,?,?,?,?,?,?)",
                               (sid, index, "accepted", match.entity_id, text, match.status, answer["points"], now))
                elif match.entity_id is not None:
                    verdict = "recognised_but_ineligible"
            else:
                db.execute("INSERT INTO outcomes(session,position,status,points,created_at) VALUES(?,?,'skip',0,?)",
                           (sid, index, now))
            db.execute("INSERT INTO attempts VALUES(?,?,?,?,?,?)", (sid, index, key, fingerprint, verdict, now))
            LOG.info("round action verdict=%s catalogue=%s matcher=%s", verdict, s["catalogue"], s["matcher"])
            return self._view(db, s, verdict if verdict in MESSAGES else None)

    def advance(self, guest, sid, index):
        with self._transaction() as db:
            s = self._session(db, guest, sid)
            if type(index) is int and s["position"] == index + 1:
                return self._view(db, s)
            self._check_index(s, index)
            self._expire(db, s, self.clock())
            if not db.execute("SELECT 1 FROM outcomes WHERE session=? AND position=?", (sid, index)).fetchone():
                raise GameError(409, "Finish the round first.")
            if index == s["count"]:
                db.execute("UPDATE sessions SET completed=1 WHERE id=?", (sid,))
            else:
                db.execute("UPDATE sessions SET position=position+1 WHERE id=?", (sid,))
            return self._view(db, self._session(db, guest, sid))

    def report(self, guest, sid, index, note):
        if type(index) is not int or not isinstance(note, str) or not 1 <= len(note.strip()) <= 500:
            raise GameError(400, "Describe the issue in 1–500 characters.")
        with self._transaction() as db:
            s = self._session(db, guest, sid)
            row = db.execute("""
                SELECT pr.question,pr.version FROM outcomes o JOIN puzzle_rounds pr ON pr.position=o.position
                WHERE o.session=? AND o.position=? AND pr.puzzle=?
            """, (sid, index, s["puzzle"])).fetchone()
            if not row:
                raise GameError(409, "Reports open after the round.")
            previous = db.execute("SELECT note,status FROM reports WHERE session=? AND position=?",
                                  (sid, index)).fetchone()
            if previous:
                if previous["note"] != note.strip():
                    raise GameError(409, "A report already exists for this round.")
                return {"status": previous["status"]}
            db.execute("""INSERT INTO reports(session,position,catalogue,question,version,note,created_at)
                          VALUES(?,?,?,?,?,?,?)""", (sid, index, s["catalogue"], row["question"], row["version"],
                                                     note.strip(), self.clock()))
            return {"status": "queued"}

    def journal(self, query="", kind="", page=1):
        if type(page) is not int or not 1 <= page <= 10000 or any(
                not isinstance(x, str) or len(x) > 160 for x in (query, kind)):
            raise GameError(400, "Invalid journal search.")
        needle = query.strip()
        args = (self.version, kind, kind, needle)
        where = "catalogue=? AND (?='' OR type=?) AND instr(lower(name),lower(?))>0"
        with self._connection() as db:
            total = db.execute(f"SELECT COUNT(*) FROM entities WHERE {where}", args).fetchone()[0]
            items = db.execute(f"""SELECT id,name,type,source,
                               (SELECT description FROM entity_details d WHERE d.catalogue=e.catalogue
                                AND d.entity=e.id) description
                               FROM entities e WHERE {where} ORDER BY name,id LIMIT 24 OFFSET ?""",
                               (*args, (page - 1) * 24)).fetchall()
            types = [r[0] for r in db.execute("SELECT DISTINCT type FROM entities WHERE catalogue=? ORDER BY type",
                                               (self.version,))]
        return {"items": [dict(r) for r in items], "types": types, "page": page,
                "pages": (total + 23) // 24, "total": total}

    def stats(self, guest):
        today = self._today()
        with self._transaction() as db:
            daily = db.execute("""SELECT s.id FROM sessions s JOIN puzzles p ON s.puzzle=p.id
                                  WHERE s.guest=? AND p.daily_date=?""", (guest, today)).fetchone()
            phase = self._view(db, self._session(db, guest, daily["id"]))["phase"] if daily else None
            frozen = db.execute("""SELECT seconds,count,v.reason FROM puzzles p LEFT JOIN void_days v ON p.id=v.puzzle
                                   WHERE daily_date=?""", (today,)).fetchone()
            counts = db.execute("""
                SELECT COUNT(*),COUNT(DISTINCT category) FROM questions q WHERE catalogue=? AND status='published'
                AND (SELECT COUNT(*) FROM answer_scores a WHERE a.question=q.id AND a.catalogue=q.catalogue)>=3
            """, (self.version,)).fetchone()
            entities = db.execute("SELECT COUNT(*) FROM entities WHERE catalogue=?", (self.version,)).fetchone()[0]
            rows = list(db.execute("""
                SELECT p.daily_date day,SUM(o.points) total FROM sessions s JOIN puzzles p ON s.puzzle=p.id
                JOIN outcomes o ON s.id=o.session WHERE s.guest=? AND s.completed=1 AND p.daily_date IS NOT NULL
                AND NOT EXISTS(SELECT 1 FROM void_days v WHERE v.puzzle=p.id)
                GROUP BY s.id
            """, (guest,)))
            void_days = {r[0] for r in db.execute("""
                SELECT p.daily_date FROM void_days v JOIN puzzles p ON p.id=v.puzzle WHERE p.daily_date<=?
            """, (today,))}
        days = {r["day"] for r in rows}
        cursor = date.fromisoformat(today)
        if today not in days:
            cursor -= timedelta(days=1)
        streak = 0
        while cursor.isoformat() in days or cursor.isoformat() in void_days:
            streak += int(cursor.isoformat() in days)
            cursor -= timedelta(days=1)
        tomorrow = datetime.fromisoformat(today).replace(tzinfo=timezone.utc) + timedelta(days=1)
        return {"completed": len(days), "best": max((r["total"] for r in rows), default=0),
                "streak": streak, "daily_id": daily["id"] if daily else None, "daily_phase": phase,
                "day": today, "next_reset": int(tomorrow.timestamp() * 1000),
                "seconds": frozen["seconds"] if frozen else self.seconds, "rounds": frozen["count"] if frozen else self.rounds,
                "questions": counts[0], "categories": counts[1], "entities": entities,
                "void_reason": frozen["reason"] if frozen else None}
