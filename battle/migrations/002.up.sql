CREATE TABLE players (
    id TEXT PRIMARY KEY, created_at REAL NOT NULL, last_seen_at REAL NOT NULL, trainer_name TEXT,
    active_root_species_id INTEGER CHECK(active_root_species_id BETWEEN 1 AND 649), imported_at REAL,
    legacy_guest_hash TEXT UNIQUE
);
CREATE INDEX players_activity ON players(last_seen_at);
CREATE TABLE player_sessions (
    token_hash TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    created_at REAL NOT NULL, expires_at REAL NOT NULL
);
CREATE INDEX sessions_by_player ON player_sessions(player_id);
CREATE TABLE recovery_codes (
    player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE, code_hash TEXT NOT NULL UNIQUE,
    created_at REAL NOT NULL, rotated_at REAL NOT NULL
);
CREATE TABLE auth_identities (
    provider TEXT NOT NULL, subject TEXT NOT NULL, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    PRIMARY KEY(provider,subject)
);
CREATE INDEX identities_by_player ON auth_identities(player_id);
CREATE TABLE partners (
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    root_species_id INTEGER NOT NULL CHECK(root_species_id BETWEEN 1 AND 649),
    current_species_id INTEGER NOT NULL CHECK(current_species_id BETWEEN 1 AND 649), xp_total INTEGER NOT NULL CHECK(xp_total>=0),
    path TEXT NOT NULL, battles_played INTEGER NOT NULL DEFAULT 0, battles_won INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL, updated_at REAL NOT NULL, version INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(player_id,root_species_id)
);
ALTER TABLE battles ADD COLUMN player_id TEXT REFERENCES players(id) ON DELETE CASCADE;
ALTER TABLE battles ADD COLUMN partner_root_species_id INTEGER CHECK(partner_root_species_id BETWEEN 1 AND 649);
ALTER TABLE battles ADD COLUMN partner_species_id_at_start INTEGER CHECK(partner_species_id_at_start BETWEEN 1 AND 649);
ALTER TABLE battles ADD COLUMN xp_awarded INTEGER;
ALTER TABLE battles ADD COLUMN finalized_at REAL;
ALTER TABLE battles ADD COLUMN result_json TEXT;
ALTER TABLE battles ADD COLUMN rules_version INTEGER NOT NULL DEFAULT 1;
CREATE INDEX battles_by_player ON battles(player_id);
ALTER TABLE battle_turns ADD COLUMN try_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE battle_turns ADD COLUMN last_try_at REAL;
ALTER TABLE battle_turns ADD COLUMN tried TEXT NOT NULL DEFAULT '[]';
CREATE TABLE daily_completions (
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, day TEXT NOT NULL, difficulty TEXT NOT NULL,
    PRIMARY KEY(player_id,day,difficulty)
);
CREATE TABLE daily_answer_credits (
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, day TEXT NOT NULL, difficulty TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 7), PRIMARY KEY(player_id,day,difficulty,position)
);
CREATE TABLE unlimited_usage (
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, day TEXT NOT NULL,
    xp INTEGER NOT NULL CHECK(xp>=0), PRIMARY KEY(player_id,day)
);
CREATE TABLE xp_ledger (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL, root_species_id INTEGER NOT NULL,
    run_id TEXT NOT NULL UNIQUE REFERENCES battles(id) ON DELETE CASCADE,
    xp_delta INTEGER NOT NULL CHECK(xp_delta>=0), mode TEXT NOT NULL, created_at REAL NOT NULL,
    FOREIGN KEY(player_id,root_species_id) REFERENCES partners(player_id,root_species_id) ON DELETE CASCADE
);
CREATE INDEX ledger_player_day ON xp_ledger(player_id,mode,created_at);
CREATE TABLE evolution_events (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL, root_species_id INTEGER NOT NULL,
    from_species_id INTEGER NOT NULL CHECK(from_species_id BETWEEN 1 AND 649),
    to_species_id INTEGER CHECK(to_species_id BETWEEN 1 AND 649), options TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending_choice','applied')), xp_total_at_event INTEGER NOT NULL,
    run_id TEXT NOT NULL REFERENCES battles(id) ON DELETE CASCADE, created_at REAL NOT NULL, applied_at REAL, seen_at REAL,
    new_entry INTEGER NOT NULL DEFAULT 0, stage_from INTEGER NOT NULL,
    UNIQUE(player_id,root_species_id,from_species_id),
    FOREIGN KEY(player_id,root_species_id) REFERENCES partners(player_id,root_species_id) ON DELETE CASCADE
);
CREATE INDEX evolutions_by_owner ON evolution_events(player_id,seen_at,created_at);
CREATE TABLE pokedex_discoveries (
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    species_id INTEGER NOT NULL CHECK(species_id BETWEEN 1 AND 1025),
    source TEXT NOT NULL CHECK(source IN ('answer','evolution','import')),
    first_run_id TEXT REFERENCES battles(id) ON DELETE SET NULL, discovered_at REAL NOT NULL,
    PRIMARY KEY(player_id,species_id)
);
CREATE TABLE rate_limits (
    bucket TEXT PRIMARY KEY, last_used REAL NOT NULL, timestamps TEXT NOT NULL
);
