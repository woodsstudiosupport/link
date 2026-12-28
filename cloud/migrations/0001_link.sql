CREATE TABLE IF NOT EXISTS login_transactions (
  id_hash TEXT PRIMARY KEY, state TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY, subject TEXT NOT NULL, display_name TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS pair_codes (
  code_hash TEXT PRIMARY KEY, session_hash TEXT NOT NULL REFERENCES sessions(id_hash) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, session_hash TEXT NOT NULL REFERENCES sessions(id_hash) ON DELETE CASCADE,
  name TEXT NOT NULL, last_seen INTEGER NOT NULL, port_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS devices_session ON devices(session_hash);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, subject TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('native','hosted')),
  code TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_owner ON projects(subject,updated_at);
