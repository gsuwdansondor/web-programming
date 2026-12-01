CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (json_valid(state))
) STRICT;

CREATE INDEX IF NOT EXISTS rooms_expiry ON rooms(expires_at);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  player_one TEXT NOT NULL,
  player_two TEXT NOT NULL,
  pairs_one INTEGER NOT NULL,
  pairs_two INTEGER NOT NULL,
  moves INTEGER NOT NULL,
  finished_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS matches_finished ON matches(finished_at DESC);
