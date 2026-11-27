DROP TABLE rate_limits;
DROP TABLE pokedex_discoveries;
DROP TABLE evolution_events;
DROP TABLE xp_ledger;
UPDATE battles SET guest=(SELECT legacy_guest_hash FROM players WHERE id=battles.player_id)
WHERE EXISTS(SELECT 1 FROM players WHERE id=battles.player_id AND legacy_guest_hash IS NOT NULL);
UPDATE sessions SET guest=(SELECT legacy_guest_hash FROM players WHERE id=sessions.guest)
WHERE EXISTS(SELECT 1 FROM players WHERE id=sessions.guest AND legacy_guest_hash IS NOT NULL);
DROP TABLE unlimited_usage;
DROP TABLE daily_answer_credits;
DROP TABLE daily_completions;
ALTER TABLE battle_turns DROP COLUMN tried;
ALTER TABLE battle_turns DROP COLUMN last_try_at;
ALTER TABLE battle_turns DROP COLUMN try_count;
DROP INDEX battles_by_player;
ALTER TABLE battles DROP COLUMN rules_version;
ALTER TABLE battles DROP COLUMN result_json;
ALTER TABLE battles DROP COLUMN finalized_at;
ALTER TABLE battles DROP COLUMN xp_awarded;
ALTER TABLE battles DROP COLUMN partner_species_id_at_start;
ALTER TABLE battles DROP COLUMN partner_root_species_id;
ALTER TABLE battles DROP COLUMN player_id;
DROP TABLE partners;
DROP TABLE auth_identities;
DROP TABLE recovery_codes;
DROP TABLE player_sessions;
DROP TABLE players;
