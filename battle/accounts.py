"""Server-owned partner progress; battle finalization shares the answer transaction."""

import json
import secrets
import unicodedata
from datetime import datetime, timezone

from engine import GameError
from . import families, moves, pokedex
from .config import RULES

LEGACY_PARTNER_MAX = 151


def level(xp):
    return min(RULES["MAX_LEVEL"], 1 + xp // RULES["XP_PER_LEVEL"])


def thresholds(root):
    return [(n - 1) * RULES["XP_PER_LEVEL"] for n in RULES["EVOLUTION_LEVELS"][str(families.family(root)["depth"])]]


def trainer_name(raw):
    name = " ".join(unicodedata.normalize("NFC", raw).replace("’", "'").replace("‘", "'").split())
    if not 1 <= len(name) <= 12 or any(not (c.isalnum() or c in " '-") for c in name):
        raise GameError(422, "Use 1–12 letters, digits, spaces, hyphens or apostrophes.")
    return name


class Accounts:
    def __init__(self, engine):
        self.engine = engine
        self.clock = engine.clock
        self.species = {row["id"] for row in pokedex.index()["species"]}

    def new_player(self, db, player=None):
        player = player or secrets.token_urlsafe(24)
        now = self.clock()
        db.execute("INSERT INTO players(id,created_at,last_seen_at) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
                   (player, now, now))
        return player

    def lock_player(self, db, player):
        lock = " FOR UPDATE" if self.engine.database.postgres else ""
        row = db.execute("SELECT * FROM players WHERE id=?" + lock, (player,)).fetchone()
        if not row and not getattr(self.engine, "authenticated_players", False):
            self.new_player(db, player)
            row = db.execute("SELECT * FROM players WHERE id=?" + lock, (player,)).fetchone()
        if not row:
            raise GameError(401, "Your session has ended. Reload the game.")
        return row

    def _start(self, db, player, root):
        if root not in families.roots():
            raise GameError(422, "Choose a first-stage partner from the field roster.")
        now = self.clock()
        db.execute("""INSERT INTO partners(player_id,root_species_id,current_species_id,xp_total,path,created_at,updated_at)
                      VALUES(?,?,?,0,?,?,?) ON CONFLICT(player_id,root_species_id) DO NOTHING""",
                   (player, root, root, json.dumps([root]), now, now))
        db.execute("UPDATE players SET active_root_species_id=? WHERE id=?", (root, player))

    def run_partner(self, db, player, requested=None):
        owner = self.lock_player(db, player)
        root = owner["active_root_species_id"]
        if root is None:
            root = requested if requested is not None else RULES["DEFAULT_PARTNER_ROOT"]
            self._start(db, player, root)
        row = self._partner(db, player, root)
        return root, row["current_species_id"]

    @staticmethod
    def _partner(db, player, root):
        row = db.execute("SELECT * FROM partners WHERE player_id=? AND root_species_id=?", (player, root)).fetchone()
        if not row:
            raise GameError(404, "This partner is unavailable.")
        return row

    @staticmethod
    def _card(row):
        root = row["root_species_id"]
        path = json.loads(row["path"])
        if families.family_root(row["current_species_id"]) != root or path != families.lineage(row["current_species_id"]):
            raise RuntimeError("Stored partner path does not belong to its family")
        limits = thresholds(root)
        stage = len(path)
        return dict(rootSpeciesId=root, currentSpeciesId=row["current_species_id"], xpTotal=row["xp_total"],
                    level=level(row["xp_total"]), stage=stage, depth=len(limits) + 1, path=path,
                    nextThreshold=limits[stage-1] if stage <= len(limits) else None,
                    battlesPlayed=row["battles_played"], battlesWon=row["battles_won"])

    def profile(self, db, player):
        owner = db.execute("SELECT * FROM players WHERE id=?", (player,)).fetchone()
        if not owner:
            raise GameError(401, "Reload the game to start a new profile.")
        partners = [self._card(row) for row in db.execute(
            "SELECT * FROM partners WHERE player_id=? ORDER BY root_species_id", (player,))]
        discoveries = [dict(speciesId=r["species_id"], source=r["source"], firstRunId=r["first_run_id"],
                            discoveredAt=r["discovered_at"]) for r in db.execute(
            "SELECT * FROM pokedex_discoveries WHERE player_id=? ORDER BY species_id", (player,))]
        events = [self._event(row) for row in db.execute(
            "SELECT * FROM evolution_events WHERE player_id=? AND seen_at IS NULL ORDER BY created_at,stage_from,id",
            (player,))]
        if events:
            first_evolution = db.execute(
                """SELECT id FROM evolution_events WHERE player_id=?
                   AND NOT EXISTS (SELECT 1 FROM recovery_codes WHERE player_id=?)
                   ORDER BY created_at,stage_from,id LIMIT 1""", (player, player)).fetchone()
            events[0]["offerRecoveryCode"] = bool(first_evolution and first_evolution["id"] == events[0]["id"])
        active = owner["active_root_species_id"]
        return dict(id=player, trainerName=owner["trainer_name"], activeRootSpeciesId=active,
                    activePartner=next((p for p in partners if p["rootSpeciesId"] == active), None),
                    partners=partners, events=events, discoveries=discoveries, pokedexCount=len(discoveries),
                    importedAt=owner["imported_at"])

    def set_name(self, db, player, name):
        db.execute("UPDATE players SET trainer_name=? WHERE id=?", (trainer_name(name), player))

    def choose_partner(self, db, player, root):
        self.lock_player(db, player)
        self._start(db, player, root)

    @staticmethod
    def daily_completed(db, player, day, difficulty):
        return bool(db.execute("SELECT 1 FROM daily_completions WHERE player_id=? AND day=? AND difficulty=?",
                               (player, day, difficulty)).fetchone())

    @staticmethod
    def credit_daily_pick(db, run, position):
        return bool(db.execute("""INSERT INTO daily_answer_credits VALUES(?,?,?,?)
                                  ON CONFLICT(player_id,day,difficulty,position) DO NOTHING""",
                               (run["guest"], run["day"], run["difficulty"], position)).rowcount)

    def discover(self, db, player, species, source, run=None):
        if species not in self.species:
            raise GameError(422, "Choose a species from the Pokédex.")
        return bool(db.execute("""INSERT INTO pokedex_discoveries VALUES(?,?,?,?,?)
                                  ON CONFLICT(player_id,species_id) DO NOTHING""",
                               (player, species, source, run, self.clock())).rowcount)

    def import_local(self, db, player, name, old_partner, discoveries):
        owner = self.lock_player(db, player)
        if owner["imported_at"] is not None:
            return
        if old_partner is not None and not 1 <= old_partner <= LEGACY_PARTNER_MAX:
            raise GameError(422, "The partner was outside the previous version's roster.")
        if not set(discoveries) <= self.species:
            raise GameError(422, "The saved Pokédex contains an unknown species.")
        if name is not None:
            validated = trainer_name(name)
            if owner["trainer_name"] is None:
                self.set_name(db, player, validated)
        for species in set(discoveries):
            self.discover(db, player, species, "import")
        if old_partner is not None:
            root = families.family_root(old_partner)
            if root is not None and not owner["active_root_species_id"]:
                path = families.lineage(old_partner)
                self._start(db, player, root)
                xp = 0 if len(path) == 1 else thresholds(root)[len(path) - 2]
                db.execute("""UPDATE partners SET current_species_id=?,path=?,xp_total=?,version=version+1
                              WHERE player_id=? AND root_species_id=?""",
                           (old_partner, json.dumps(path), xp, player, root))
            elif root is None:
                self.discover(db, player, old_partner, "import")
        db.execute("UPDATE players SET imported_at=? WHERE id=?", (self.clock(), player))

    @staticmethod
    def _event(row):
        old, new = row["from_species_id"], row["to_species_id"]
        old_moves = {m["key"] for m in moves.available(old)}
        return dict(id=row["id"], rootSpeciesId=row["root_species_id"], fromSpeciesId=old, toSpeciesId=new,
                    options=json.loads(row["options"]), status=row["status"], runId=row["run_id"],
                    xpTotalAtEvent=row["xp_total_at_event"], level=level(row["xp_total_at_event"]),
                    newMoves=[m for m in moves.available(new) if m["key"] not in old_moves] if new else [],
                    newEntry=bool(row["new_entry"]), appliedAt=row["applied_at"], seenAt=row["seen_at"])

    def _apply(self, db, event, to_species):
        player, root = event["player_id"], event["root_species_id"]
        if to_species not in json.loads(event["options"]) or families.family_root(to_species) != root:
            raise GameError(422, "Choose one of these evolutions.")
        partner = self._partner(db, player, root)
        if partner["current_species_id"] != event["from_species_id"]:
            raise GameError(409, "This evolution was already resolved.")
        path = [*json.loads(partner["path"]), to_species]
        found = self.discover(db, player, to_species, "evolution", event["run_id"])
        now = self.clock()
        db.execute("""UPDATE partners SET current_species_id=?,path=?,updated_at=?,version=version+1
                      WHERE player_id=? AND root_species_id=?""", (to_species, json.dumps(path), now, player, root))
        db.execute("""UPDATE evolution_events SET to_species_id=?,status='applied',applied_at=?,new_entry=?
                      WHERE id=?""", (to_species, now, int(found), event["id"]))

    def _evolve(self, db, player, root, run_id):
        limits = thresholds(root)
        while True:
            partner = self._partner(db, player, root)
            stage = len(json.loads(partner["path"]))
            if stage > len(limits) or partner["xp_total"] < limits[stage - 1]:
                return
            old = partner["current_species_id"]
            options = list(families.children(old))
            if not options:
                return
            new_id = secrets.token_urlsafe(16)
            created = db.execute("""INSERT INTO evolution_events
                (id,player_id,root_species_id,from_species_id,options,status,xp_total_at_event,run_id,created_at,stage_from)
                VALUES(?,?,?,?,?,'pending_choice',?,?,?,?) ON CONFLICT(player_id,root_species_id,from_species_id) DO NOTHING""",
                (new_id, player, root, old, json.dumps(options), partner["xp_total"], run_id, self.clock(), stage)).rowcount
            if not created or len(options) != 1:
                return
            self._apply(db, self._owned_event(db, player, new_id), options[0])

    @staticmethod
    def _owned_event(db, player, event):
        row = db.execute("SELECT * FROM evolution_events WHERE id=? AND player_id=?", (event, player)).fetchone()
        if not row:
            raise GameError(404, "Evolution unavailable.")
        return row

    def choose_evolution(self, db, player, event, to_species):
        self.lock_player(db, player)
        row = self._owned_event(db, player, event)
        if row["status"] == "applied":
            if row["to_species_id"] != to_species:
                raise GameError(409, "This evolution was already chosen.")
            return
        self._apply(db, row, to_species)
        self._evolve(db, player, row["root_species_id"], row["run_id"])

    def see_evolution(self, db, player, event):
        row = self._owned_event(db, player, event)
        if row["status"] != "applied":
            raise GameError(409, "Choose an evolution first.")
        db.execute("UPDATE evolution_events SET seen_at=COALESCE(seen_at,?) WHERE id=?", (self.clock(), event))

    def finalize(self, db, run, score, won, breakdown=None):
        player, root = run["player_id"], run["partner_root_species_id"]
        self.lock_player(db, player)
        stored = self.result(db, run["id"])
        if stored is not None:
            return stored
        now = self.clock()
        prior = self._partner(db, player, root)["xp_total"]
        gain = min(int(score * RULES["XP_MULTIPLIERS"][run["mode"]]),
                   max(0, (RULES["MAX_LEVEL"] - 1) * RULES["XP_PER_LEVEL"] - prior))
        if run["mode"] == "unlimited":
            day = datetime.fromtimestamp(now, timezone.utc).date().isoformat()
            used = db.execute("SELECT xp FROM unlimited_usage WHERE player_id=? AND day=?", (player, day)).fetchone()
            gain = min(gain, max(0, RULES["UNLIMITED_XP_DAILY_CAP"] - (used["xp"] if used else 0)))
            db.execute("""INSERT INTO unlimited_usage VALUES(?,?,?) ON CONFLICT(player_id,day)
                          DO UPDATE SET xp=unlimited_usage.xp+excluded.xp""", (player, day, gain))
        else:
            db.execute("INSERT INTO daily_completions VALUES(?,?,?) ON CONFLICT DO NOTHING",
                       (player, run["day"], run["difficulty"]))
        db.execute("INSERT INTO xp_ledger VALUES(?,?,?,?,?,?,?)",
                   (secrets.token_urlsafe(16), player, root, run["id"], gain, run["mode"], now))
        db.execute("""UPDATE partners SET xp_total=xp_total+?,battles_played=battles_played+1,
                      battles_won=battles_won+?,updated_at=?,version=version+1 WHERE player_id=? AND root_species_id=?""",
                   (gain, int(won), now, player, root))
        self._evolve(db, player, root, run["id"])
        result = {**(breakdown or {}), "score": score, "total": score, "xpAwarded": gain,
                  "xpBefore": prior, "xpAfter": prior + gain, "levelBefore": level(prior),
                  "levelAfter": level(prior + gain), "rootSpeciesId": root}
        db.execute("UPDATE battles SET completed_at=?,finalized_at=?,xp_awarded=?,result_json=? WHERE id=?",
                   (now, now, gain, json.dumps(result), run["id"]))
        return self.result(db, run["id"])

    def result(self, db, run_id):
        row = db.execute("SELECT result_json FROM battles WHERE id=?", (run_id,)).fetchone()
        if not row or not row["result_json"]:
            return None
        result = json.loads(row["result_json"])
        result["events"] = [self._event(event) for event in db.execute(
            "SELECT * FROM evolution_events WHERE run_id=? ORDER BY created_at,stage_from,id", (run_id,))]
        return result
