# PokeGuess backend

FastAPI serves the game and its API from one origin. The original catalogue, battle turns, rarity counts and player accounts share one database. Local development uses SQLite with foreign keys and a write-ahead log. Production uses PostgreSQL. No production host or domain has been selected.

## Running the service

Run `python run.py` for the loopback SQLite server. Startup creates the schema and installs the published catalogue. For production set `POKEGUESS_ENV=production`, supply `DATABASE_URL` from the hosting platform's secret store and set `POKEGUESS_ORIGIN` to the site's exact HTTPS origin. Use an HTTPS reverse proxy, permit forwarded headers only from that proxy, and start `uvicorn server:app` behind it. The browser and API must share their scheme, host and port. [Environment template](../.env.example)

The health probe is `GET /health`. To migrate explicitly, run `python -m battle.operations migrate`. Version 1 contains the prior catalogue and battle schema. Version 2 adds accounts, attempt state and recorded results. Startup recognizes previous SQLite revisions. A migration turns historical browser-owned runs into private player records, preserves their recorded awards and credits them zero XP. An existing browser can present its old cookie and import its trainer name, partner and discoveries on its first visit.

To test a rollback, restore a backup into a separate database and run `python -m battle.operations migrate --target 1`. Downgrading removes the newer account, XP and evolution tables. Target zero removes the baseline game schema too. The database CI job upgrades, downgrades and upgrades an empty PostgreSQL instance and exercises the same ownership and transaction tests against PostgreSQL and SQLite.

## Schema

```mermaid
erDiagram
    players ||--o{ player_sessions : authenticates
    players ||--o| recovery_codes : recovers
    players ||--o{ auth_identities : links
    players ||--o{ partners : trains
    players ||--o{ battles : plays
    players ||--o{ daily_completions : completes
    players ||--o{ daily_answer_credits : contributes
    players ||--o{ unlimited_usage : earns
    players ||--o{ pokedex_discoveries : records
    partners ||--o{ xp_ledger : accrues
    partners ||--o{ evolution_events : evolves
    battles ||--o| xp_ledger : awards
    battles ||--o{ evolution_events : triggers
    battles ||--o{ battle_turns : contains
    battle_turns ||--o| battle_move_choices : uses
```

Each family has one partner row per player. Its ordered species path identifies every branch already chosen. A run freezes its partner root, current species and question deck. The XP ledger has one row per finished run. Daily completion keys include the player, UTC day and difficulty. Aggregate `battle_picks` contain only the question version, prompt, accepted answer and count.

## HTTP API

JSON writes require an exact same-origin `Origin` and `X-Atlas-Request: 1`. Errors include a numeric HTTP status and message in `error`, plus the message in `detail` for existing clients.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/v1/me` | Profile, partners, active form, discoveries and unfinished or unseen evolution events |
| PUT | `/api/v1/me/name` | Validates and saves a 1–12 character trainer name |
| POST | `/api/v1/me/import` | Imports validated local data once and records the import time |
| POST | `/api/v1/partners` | Starts or selects a family by `rootSpeciesId` |
| POST | `/api/v1/me/recovery-code` | Creates a private recovery code, replacing the previous one |
| POST | `/api/v1/session/restore` | Validates a code and attaches the device to its saved profile |
| GET | `/api/v1/me/export` | Downloads account data, progress, histories and authentication metadata as JSON |
| POST | `/api/v1/me/reset` | Erases play history, name, partners, events, XP ledger and discoveries |
| DELETE | `/api/v1/me` | Requires `{"confirmation":"DELETE"}`, then deletes the account, credentials and related records |
| POST | `/api/v1/evolutions/{id}/choice` | Applies one of the event's allowed species |
| POST | `/api/v1/evolutions/{id}/seen` | Acknowledges an applied evolution |
| GET | `/api/battle/home`, `/api/battle/partners`, `/api/battle/pokedex` | Game calendar, selectable families and species records |
| POST | `/api/battle/runs` | Starts a game or resumes this player's Daily |
| GET | `/api/battle/runs/{id}` | Saved run, current turn and final result when available |
| POST | `/api/battle/runs/{id}/start`, `/answer`, `/move`, `/abandon` | Start a turn, submit a guess, select a move or leave an Unlimited game |

## Awarding progress

1. Resolve the final turn and score its hits and bonuses inside the battle transaction. Hit four ends in a win. With fewer hits the seventh turn ends in a loss.
2. Serialize writes for the player. SQLite takes its write lock at transaction start. PostgreSQL locks the player row. This also serializes two different partner families sharing one player's daily Unlimited allowance.
3. Return the recorded result if the run already finalized. Otherwise grant Daily XP at the full score or Unlimited XP at half rounded down. Apply the UTC daily limit and the partner's remaining XP before level 50. Insert the per-run ledger row and update the partner counters and run snapshot.
4. Walk each crossed threshold in order. Apply a single evolution, store its new species in the Pokédex and retain its unseen event. At a branching stage record an unresolved event and its allowed species. Choosing a branch resumes the walk when subsequent thresholds were crossed.
5. Commit the score, XP, Daily completion and events together. A retry returns the saved award. The next profile read includes unfinished choices and unseen evolutions. Reset retains minimal Daily completion and contribution keys, import status and the UTC Unlimited allowance.

At 100 XP per level, levels 16, 20 and 36 require 1,500, 1,900 and 3,500 XP. At 450 XP per Daily win those thresholds take 4, 5 and 8 wins from zero. The gap from level 16 to 36 is 2,000 XP, or 5 wins when starting at exactly level 16. The values live in the [battle configuration](../battle/rules.json).

## Security and privacy

| Risk | Protection |
| --- | --- |
| A stolen browser session | Random 256-bit bearer token with only its SHA-256 digest in the database. The cookie is HttpOnly and SameSite=Lax, requires HTTPS in production and renews during use. A session expires after 90 days of inactivity. |
| Guessing a recovery code | Twenty random base32 characters provide 100 bits. Only the digest is stored. Verification uses a constant-time comparison. The server allows five failed attempts per hour per address and code prefix, across all workers. Secret rotation invalidates the old code. |
| Foreign requests or replay | Same-origin and custom-header checks protect every write. A player's session owns their runs and evolution events. The round token, normalized guess fingerprints, unique ledger and checked event state make repeat submissions safe. |
| Client-supplied XP or score | Request schemas accept player actions. Scores, XP multipliers, caps, eligibility and available branches come from server records. |
| Unlimited farming or reset loops | A player-wide UTC limit applies across every family. Reset retains the daily allowance and each Daily answer's contribution key. A repeated Daily hit cannot increase the aggregate frequency twice. |

The server stores a random player ID, hashed session tokens, trainer name, partner progress, discoveries, run history and the optional recovery-code hash. Profile exports omit usable session secrets, live round tokens and the original recovery code. Trainer names are private and excluded from share text. There are no public rankings, analytics or third-party scripts. Short-lived rate-limit counters use hashed buckets. The application deletes expired sessions and anonymous profiles inactive for twelve calendar months on startup and at the UTC daily rollover. A separate scheduler can also run `python -m battle.operations expire`.

## Backup and restore

Keep backups outside the public repository. Limit access to the database operator, encrypt the files and expire them under the same retention policy. A restore should run the expiry job before serving traffic.

- **SQLite.** Use the SQLite shell's `.backup` command or Python's `sqlite3.Connection.backup()` to take a consistent snapshot while the game runs. Restore to a separate SQLite file and run `PRAGMA integrity_check` and `PRAGMA foreign_key_check`. Set `POKEGUESS_DB` to the restored file, run the migrations and verify the health endpoint and a sampled result. [SQLite backup API](https://www.sqlite.org/backup.html)
- **PostgreSQL.** Configure the standard PostgreSQL client environment through the hosting platform. Run `pg_dump --format=custom --file=field-backup.dump`. Restore into a newly created empty database using `pg_restore --exit-on-error --no-owner --dbname=pokeguess_restore field-backup.dump`. Point a separate game instance at that database, migrate, then verify its health, partner counts and one known completed run before switching production traffic. [PostgreSQL backup and restore](https://www.postgresql.org/docs/18/backup-dump.html)
