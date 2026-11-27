CREATE TABLE IF NOT EXISTS battles (
    id TEXT PRIMARY KEY, guest TEXT NOT NULL, mode TEXT NOT NULL, difficulty TEXT NOT NULL,
    day TEXT NOT NULL, daily_number INTEGER NOT NULL, version TEXT NOT NULL, deck TEXT NOT NULL,
    partner INTEGER NOT NULL, opponent INTEGER NOT NULL, completed_at REAL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_daily_battle ON battles(guest,day,difficulty) WHERE mode='daily';
CREATE TABLE IF NOT EXISTS battle_turns (
    battle TEXT NOT NULL REFERENCES battles(id), position INTEGER NOT NULL,
    prompt TEXT NOT NULL, token TEXT NOT NULL, started REAL NOT NULL, resolved REAL,
    submitted TEXT, answer TEXT, status TEXT, tier TEXT, points INTEGER NOT NULL DEFAULT 0,
    basis TEXT, PRIMARY KEY(battle,position)
);
CREATE TABLE IF NOT EXISTS battle_picks (
    version TEXT NOT NULL, prompt TEXT NOT NULL, answer TEXT NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY(version,prompt,answer)
);

CREATE TABLE IF NOT EXISTS battle_forms (
    battle TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL,
    PRIMARY KEY(battle,position),
    FOREIGN KEY(battle,position) REFERENCES battle_turns(battle,position)
);

CREATE TABLE IF NOT EXISTS battle_move_choices (
    battle TEXT NOT NULL, position INTEGER NOT NULL, move TEXT NOT NULL, PRIMARY KEY(battle,position),
    FOREIGN KEY(battle,position) REFERENCES battle_turns(battle,position)
);

CREATE TABLE IF NOT EXISTS battle_abandoned (
    battle TEXT PRIMARY KEY REFERENCES battles(id), abandoned_at REAL NOT NULL
);
