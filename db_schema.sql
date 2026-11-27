PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS catalogues (
    version TEXT PRIMARY KEY, digest TEXT NOT NULL, imported_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS entities (
    catalogue TEXT NOT NULL REFERENCES catalogues(version),
    id TEXT NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL, source TEXT NOT NULL,
    PRIMARY KEY (catalogue, id)
);
CREATE INDEX IF NOT EXISTS entity_type ON entities(catalogue, type, name);
CREATE TABLE IF NOT EXISTS entity_details (
    catalogue TEXT NOT NULL, entity TEXT NOT NULL, description TEXT NOT NULL, species TEXT,
    PRIMARY KEY(catalogue,entity),
    FOREIGN KEY(catalogue,entity) REFERENCES entities(catalogue,id),
    FOREIGN KEY(catalogue,species) REFERENCES entities(catalogue,id)
);
CREATE TABLE IF NOT EXISTS aliases (
    catalogue TEXT NOT NULL, entity TEXT NOT NULL, name TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en', source TEXT NOT NULL,
    PRIMARY KEY (catalogue, entity, name),
    FOREIGN KEY (catalogue,entity) REFERENCES entities(catalogue,id)
);
CREATE TABLE IF NOT EXISTS questions (
    catalogue TEXT NOT NULL REFERENCES catalogues(version),
    id TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL,
    category TEXT NOT NULL, difficulty TEXT NOT NULL, answer_type TEXT NOT NULL,
    scope TEXT NOT NULL, prompt TEXT NOT NULL, hint TEXT NOT NULL,
    explanation TEXT NOT NULL, source TEXT NOT NULL,
    PRIMARY KEY(catalogue,id)
);
CREATE TABLE IF NOT EXISTS answer_scores (
    catalogue TEXT NOT NULL, question TEXT NOT NULL, entity TEXT NOT NULL,
    points INTEGER NOT NULL CHECK(points IN (10,25,50,75,100)),
    PRIMARY KEY(catalogue,question,entity),
    FOREIGN KEY(catalogue,question) REFERENCES questions(catalogue,id),
    FOREIGN KEY(catalogue,entity) REFERENCES entities(catalogue,id)
);
CREATE TABLE IF NOT EXISTS scope_entities (
    catalogue TEXT NOT NULL, question TEXT NOT NULL, entity TEXT NOT NULL,
    PRIMARY KEY(catalogue,question,entity),
    FOREIGN KEY(catalogue,question) REFERENCES questions(catalogue,id),
    FOREIGN KEY(catalogue,entity) REFERENCES entities(catalogue,id)
);
CREATE TABLE IF NOT EXISTS puzzles (
    id TEXT PRIMARY KEY, daily_date TEXT UNIQUE, catalogue TEXT NOT NULL REFERENCES catalogues(version),
    matcher TEXT NOT NULL, rules TEXT NOT NULL, seconds INTEGER NOT NULL,
    count INTEGER NOT NULL, attempt_limit INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS puzzle_rounds (
    puzzle TEXT NOT NULL REFERENCES puzzles(id), position INTEGER NOT NULL,
    question TEXT NOT NULL, version INTEGER NOT NULL,
    PRIMARY KEY(puzzle,position), UNIQUE(puzzle,question)
);
CREATE TABLE IF NOT EXISTS score_snapshots (
    puzzle TEXT NOT NULL, position INTEGER NOT NULL, model TEXT NOT NULL,
    sample_size INTEGER NOT NULL CHECK(sample_size >= 0), cutoff_day TEXT NOT NULL,
    PRIMARY KEY(puzzle,position),
    FOREIGN KEY(puzzle,position) REFERENCES puzzle_rounds(puzzle,position)
);
CREATE TABLE IF NOT EXISTS frequency_awards (
    puzzle TEXT NOT NULL, position INTEGER NOT NULL, entity TEXT NOT NULL,
    points INTEGER NOT NULL CHECK(points IN (10,25,50,75,100)),
    responses INTEGER NOT NULL CHECK(responses >= 0),
    PRIMARY KEY(puzzle,position,entity),
    FOREIGN KEY(puzzle,position) REFERENCES score_snapshots(puzzle,position)
);
CREATE VIEW IF NOT EXISTS frozen_answers AS
SELECT pr.puzzle,pr.position,p.catalogue,a.entity,COALESCE(f.points,a.points) AS points,f.responses
FROM puzzle_rounds pr JOIN puzzles p ON p.id=pr.puzzle
JOIN answer_scores a ON a.catalogue=p.catalogue AND a.question=pr.question
LEFT JOIN frequency_awards f ON f.puzzle=pr.puzzle AND f.position=pr.position AND f.entity=a.entity;
CREATE TABLE IF NOT EXISTS void_days (
    puzzle TEXT PRIMARY KEY REFERENCES puzzles(id), reason TEXT NOT NULL, recorded_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, guest TEXT NOT NULL, puzzle TEXT NOT NULL REFERENCES puzzles(id),
    position INTEGER NOT NULL DEFAULT 1, completed INTEGER NOT NULL DEFAULT 0,
    started_at REAL NOT NULL, UNIQUE(guest,puzzle)
);
CREATE INDEX IF NOT EXISTS guest_history ON sessions(guest, started_at DESC);
CREATE TABLE IF NOT EXISTS starts (
    session TEXT NOT NULL REFERENCES sessions(id), position INTEGER NOT NULL,
    started_at REAL NOT NULL, deadline REAL, PRIMARY KEY(session,position)
);
CREATE TABLE IF NOT EXISTS attempts (
    session TEXT NOT NULL REFERENCES sessions(id), position INTEGER NOT NULL,
    key TEXT NOT NULL, fingerprint TEXT NOT NULL, verdict TEXT NOT NULL,
    created_at REAL NOT NULL, PRIMARY KEY(session,key)
);
CREATE INDEX IF NOT EXISTS round_attempts ON attempts(session,position);
CREATE TABLE IF NOT EXISTS outcomes (
    session TEXT NOT NULL REFERENCES sessions(id), position INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('accepted','skip','timeout')),
    entity TEXT, submitted TEXT, match TEXT, points INTEGER NOT NULL, created_at REAL NOT NULL,
    PRIMARY KEY(session,position)
);
CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY, session TEXT NOT NULL, position INTEGER NOT NULL,
    catalogue TEXT NOT NULL, question TEXT NOT NULL, version INTEGER NOT NULL,
    note TEXT, status TEXT NOT NULL DEFAULT 'queued', created_at REAL NOT NULL,
    UNIQUE(session,position),
    FOREIGN KEY(session,position) REFERENCES outcomes(session,position)
);
CREATE VIEW IF NOT EXISTS ranked_counts AS
SELECT p.catalogue,pr.question,pr.version,p.rules,p.matcher,p.seconds,o.entity,COUNT(*) AS responses
FROM outcomes o JOIN sessions s ON o.session=s.id JOIN puzzles p ON s.puzzle=p.id
JOIN puzzle_rounds pr ON p.id=pr.puzzle AND o.position=pr.position
WHERE p.daily_date IS NOT NULL AND o.status='accepted'
AND NOT EXISTS (SELECT 1 FROM void_days v WHERE v.puzzle=p.id)
GROUP BY p.catalogue,pr.question,pr.version,p.rules,p.matcher,p.seconds,o.entity;
PRAGMA user_version = 2;
