"""Private anonymous identities, recoverable sessions, expiry and account data lifecycle."""

import hashlib
import hmac
import json
import re
import secrets
from datetime import datetime, timezone
from typing import Protocol

from engine import GameError

SESSION_SECONDS = 90 * 86400
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")
CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
LEGACY_CHILDREN = ("reports", "outcomes", "attempts", "starts")
BATTLE_CHILDREN = ("battle_forms", "battle_move_choices", "battle_abandoned", "battle_turns")


class AuthProvider(Protocol):
    """Future provider adapters verify a credential before returning a unique provider subject."""
    provider: str

    def verify_subject(self, credential: str) -> str: ...


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


class Identity:
    def __init__(self, accounts):
        self.accounts = accounts
        self.engine = accounts.engine
        self.clock = accounts.clock

    def session(self, token, legacy):
        now = self.clock()
        with self.engine.database.transaction() as db:
            for raw in (token, legacy):
                if raw and TOKEN_PATTERN.fullmatch(raw):
                    key = digest(raw)
                    row = db.execute("SELECT player_id,expires_at FROM player_sessions WHERE token_hash=? AND expires_at>?",
                                     (key, now)).fetchone()
                    if row:
                        player = row["player_id"]
                        renew = row["expires_at"] <= now + SESSION_SECONDS - 86400 or raw != token
                        if renew:
                            db.execute("UPDATE player_sessions SET expires_at=? WHERE token_hash=?", (now + SESSION_SECONDS, key))
                        db.execute("UPDATE players SET last_seen_at=? WHERE id=? AND last_seen_at<?", (now, player, now-60))
                        return player, raw, renew
            player = self.accounts.new_player(db)
            raw = secrets.token_urlsafe(32)
            if legacy and TOKEN_PATTERN.fullmatch(legacy):
                key = digest(legacy)
                if self.engine.database.postgres:
                    db.execute("SELECT pg_advisory_xact_lock(?)", (int(key[:15], 16),))
                # A simultaneous first request may have just migrated the same guest.
                saved = db.execute("SELECT player_id FROM player_sessions WHERE token_hash=? AND expires_at>?",
                                   (key, now)).fetchone()
                if saved:
                    db.execute("DELETE FROM players WHERE id=?", (player,))
                    return saved["player_id"], legacy, True
                moved = db.execute("UPDATE battles SET guest=?,player_id=? WHERE guest=? AND player_id IS NULL",
                                   (player, player, key)).rowcount
                moved += db.execute("UPDATE sessions SET guest=? WHERE guest=?", (player, key)).rowcount
                if moved:
                    raw = legacy
                    db.execute("UPDATE players SET legacy_guest_hash=? WHERE id=?", (key, player))
                    db.execute("""INSERT INTO daily_completions SELECT ?,day,difficulty FROM battles
                        WHERE player_id=? AND mode='daily' AND completed_at IS NOT NULL ON CONFLICT DO NOTHING""",
                        (player, player))
                    db.execute("""INSERT INTO daily_answer_credits SELECT ?,b.day,b.difficulty,t.position FROM battles b
                        JOIN battle_turns t ON t.battle=b.id WHERE b.player_id=? AND b.mode='daily' AND t.status='hit'
                        ON CONFLICT DO NOTHING""", (player, player))
            self._issue(db, player, raw)
            return player, raw, True

    def _issue(self, db, player, raw):
        now = self.clock()
        db.execute("INSERT INTO player_sessions VALUES(?,?,?,?)", (digest(raw), player, now, now + SESSION_SECONDS))

    def limit(self, db, bucket, maximum, seconds, *, record=True):
        now = self.clock()
        key = digest(bucket)
        db.execute("INSERT INTO rate_limits VALUES(?,?,'[]') ON CONFLICT DO NOTHING", (key, now))
        lock = " FOR UPDATE" if self.engine.database.postgres else ""
        previous = db.execute("SELECT timestamps FROM rate_limits WHERE bucket=?" + lock, (key,)).fetchone()[0]
        stamps = [s for s in json.loads(previous) if s > now - seconds]
        if len(stamps) >= maximum:
            return False
        if record:
            db.execute("UPDATE rate_limits SET last_used=?,timestamps=? WHERE bucket=?",
                       (now, json.dumps([*stamps, now]), key))
        return True

    def recovery_code(self, player):
        with self.engine.database.transaction() as db:
            self.accounts.lock_player(db, player)
            if not self.limit(db, "issue/" + player, 5, 3600):
                raise GameError(429, "Please wait before creating another recovery code.")
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(20))
            now = self.clock()
            db.execute("""INSERT INTO recovery_codes VALUES(?,?,?,?) ON CONFLICT(player_id)
                          DO UPDATE SET code_hash=excluded.code_hash,rotated_at=excluded.rotated_at""",
                       (player, digest(code), now, now))
        return "-".join(code[i:i+4] for i in range(0, 20, 4))

    def restore(self, text, address, old_token):
        code = re.sub(r"[\s-]", "", text.upper())
        keys = ["restore-ip/" + address, "restore-prefix/" + code[:4]]
        with self.engine.database.transaction() as db:
            if not all(self.limit(db, key, 5, 3600, record=False) for key in keys):
                raise GameError(429, "Too many attempts. Try again in an hour.")
            hashed = digest(code)
            row = db.execute("SELECT player_id,code_hash FROM recovery_codes WHERE code_hash=?", (hashed,)).fetchone()
            recognized = hmac.compare_digest(hashed, row["code_hash"] if row else digest("invalid-code"))
            if row and recognized:
                self.accounts.lock_player(db, row["player_id"])
                # A rotation may have committed while we were acquiring the player lock.
                current = db.execute("SELECT code_hash FROM recovery_codes WHERE player_id=?", (row["player_id"],)).fetchone()
                recognized = bool(current and hmac.compare_digest(hashed, current["code_hash"]))
            if row and recognized:
                raw = secrets.token_urlsafe(32)
                self._issue(db, row["player_id"], raw)
                if old_token:
                    db.execute("DELETE FROM player_sessions WHERE token_hash=?", (digest(old_token),))
                db.execute("UPDATE players SET last_seen_at=? WHERE id=?", (self.clock(), row["player_id"]))
                return self.accounts.profile(db, row["player_id"]), raw
            for key in keys:
                self.limit(db, key, 5, 3600)
        raise GameError(400, "That recovery code was not recognized.")

    @staticmethod
    def _clear_runs(db, player):
        for table in LEGACY_CHILDREN:
            db.execute(f"DELETE FROM {table} WHERE session IN (SELECT id FROM sessions WHERE guest=?)", (player,))
        db.execute("DELETE FROM sessions WHERE guest=?", (player,))
        for table in BATTLE_CHILDREN:
            db.execute(f"DELETE FROM {table} WHERE battle IN (SELECT id FROM battles WHERE guest=?)", (player,))
        db.execute("DELETE FROM battles WHERE guest=?", (player,))

    def reset(self, db, player):
        self.accounts.lock_player(db, player)
        self._clear_runs(db, player)
        db.execute("DELETE FROM pokedex_discoveries WHERE player_id=?", (player,))
        db.execute("DELETE FROM partners WHERE player_id=?", (player,))
        day = datetime.fromtimestamp(self.clock(), timezone.utc).date().isoformat()
        for table in ("daily_answer_credits", "unlimited_usage"):
            db.execute(f"DELETE FROM {table} WHERE player_id=? AND day<?", (player, day))
        db.execute("UPDATE players SET trainer_name=NULL,active_root_species_id=NULL,imported_at=COALESCE(imported_at,?) WHERE id=?",
                   (self.clock(), player))
        return self.accounts.profile(db, player)

    def delete(self, db, player):
        self.accounts.lock_player(db, player)
        self._clear_runs(db, player)
        db.execute("DELETE FROM rate_limits WHERE bucket=?", (digest("issue/" + player),))
        db.execute("DELETE FROM players WHERE id=?", (player,))

    def expire(self):
        now = self.clock()
        today = datetime.fromtimestamp(now, timezone.utc)
        try:
            cutoff = today.replace(year=today.year - 1)
        except ValueError:  # The previous February ended on the 28th.
            cutoff = today.replace(year=today.year - 1, day=28)
        with self.engine.database.transaction() as db:
            db.execute("DELETE FROM player_sessions WHERE expires_at<=?", (now,))
            db.execute("DELETE FROM rate_limits WHERE last_used<?", (now - 86400,))
            for table in ("daily_answer_credits", "unlimited_usage"):
                db.execute(f"DELETE FROM {table} WHERE day<?", (today.date().isoformat(),))
            candidates = list(db.execute("""SELECT id FROM players WHERE last_seen_at<? AND NOT EXISTS
                (SELECT 1 FROM auth_identities a WHERE a.player_id=players.id)""", (cutoff.timestamp(),)))
            removed = 0
            for row in candidates:
                lock = " FOR UPDATE" if self.engine.database.postgres else ""
                owner = db.execute("SELECT last_seen_at FROM players WHERE id=?" + lock, (row["id"],)).fetchone()
                linked = db.execute("SELECT 1 FROM auth_identities WHERE player_id=?", (row["id"],)).fetchone()
                if owner and not linked and owner["last_seen_at"] < cutoff.timestamp():
                    self.delete(db, row["id"])
                    removed += 1
            return removed

    def link_verified(self, player, provider: AuthProvider, credential: str):
        """Internal extension point for a future verified identity provider."""
        subject = provider.verify_subject(credential)
        if not provider.provider or not subject:
            raise GameError(400, "Provider identity unavailable.")
        with self.engine.database.transaction() as db:
            self.accounts.lock_player(db, player)
            db.execute("INSERT INTO auth_identities VALUES(?,?,?) ON CONFLICT(provider,subject) DO NOTHING",
                       (provider.provider, subject, player))
            owner = db.execute("SELECT player_id FROM auth_identities WHERE provider=? AND subject=?",
                               (provider.provider, subject)).fetchone()
            if owner["player_id"] != player:
                raise GameError(409, "That identity belongs to another player.")

    def export(self, db, player):
        def rows(sql, args=(player,)):
            return [dict(row) for row in db.execute(sql, args)]
        data = {"profile": self.accounts.profile(db, player), "player": rows("SELECT * FROM players WHERE id=?")[0]}
        for table in ("player_sessions", "recovery_codes", "auth_identities", "partners", "xp_ledger",
                      "evolution_events", "pokedex_discoveries", "daily_completions", "daily_answer_credits", "unlimited_usage"):
            data[table] = rows(f"SELECT * FROM {table} WHERE player_id=?")
        data["runs"] = rows("SELECT * FROM battles WHERE guest=?")
        for table in BATTLE_CHILDREN:
            data[table] = rows(f"SELECT * FROM {table} WHERE battle IN (SELECT id FROM battles WHERE guest=?)")
        for turn in data["battle_turns"]:
            turn.pop("token", None)
        data["expeditions"] = rows("SELECT * FROM sessions WHERE guest=?")
        for table in LEGACY_CHILDREN:
            data[table] = rows(f"SELECT * FROM {table} WHERE session IN (SELECT id FROM sessions WHERE guest=?)")
        return data
