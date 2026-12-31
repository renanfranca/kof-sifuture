CREATE TABLE used_sessions (
  session_id TEXT PRIMARY KEY,
  used_at INTEGER NOT NULL
);

CREATE INDEX idx_used_sessions_used_at ON used_sessions (used_at);

CREATE TABLE pending_replays (
  entry_id INTEGER PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  seed INTEGER NOT NULL,
  rules_version TEXT NOT NULL,
  declared_score INTEGER NOT NULL,
  steps INTEGER NOT NULL,
  inputs_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
