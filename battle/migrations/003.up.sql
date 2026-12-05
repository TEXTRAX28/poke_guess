CREATE TABLE battle_unlimited_picks (
    version TEXT NOT NULL, prompt TEXT NOT NULL, answer TEXT NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY(version,prompt,answer)
);

CREATE VIEW battle_beta_picks AS
    SELECT version,prompt,answer,SUM(count) AS count
    FROM (
        SELECT version,prompt,answer,count FROM battle_picks
        UNION ALL
        SELECT version,prompt,answer,count FROM battle_unlimited_picks
    ) AS picks
    GROUP BY version,prompt,answer;
