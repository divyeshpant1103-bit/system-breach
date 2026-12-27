-- Hack & Seek: database schema (SQLite)
-- Times are unix seconds (INTEGER). Run PRAGMAs from code on every connection:
--   journal_mode = WAL, busy_timeout = 5000, foreign_keys = ON
-- Scores are NEVER stored. They come from the views at the bottom.

PRAGMA foreign_keys = ON;

-- One row per team. The password is only ever stored as a bcrypt hash.
CREATE TABLE IF NOT EXISTS teams (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  seed          INTEGER NOT NULL,          -- random 32-bit; drives maze + variants + HMAC flags
  members       TEXT,                      -- free text from the Google Form
  contact_email TEXT,                      -- used only to email credentials
  created_at    INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  CHECK (lower(name) <> 'demo')            -- the landing page's demo login must never exist for real
);

-- Login sessions. Cookie holds a random token; only its hash is stored.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  team_id    INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  expires_at INTEGER NOT NULL
);

-- The four rounds and their time limits (seconds).
CREATE TABLE IF NOT EXISTS rounds (
  no           INTEGER PRIMARY KEY CHECK (no BETWEEN 1 AND 4),
  title        TEXT NOT NULL,
  duration_sec INTEGER NOT NULL
);

-- Things a team can submit a flag for. Usually one per round.
CREATE TABLE IF NOT EXISTS challenges (
  id            INTEGER PRIMARY KEY,
  round_no      INTEGER NOT NULL REFERENCES rounds(no),
  slug          TEXT NOT NULL UNIQUE,
  title         TEXT NOT NULL,
  points        INTEGER NOT NULL DEFAULT 0,   -- not decided yet
  flag_type     TEXT NOT NULL DEFAULT 'hmac' CHECK (flag_type IN ('hmac','static')),
  static_flag   TEXT,                         -- only when flag_type = 'static'
  variants      INTEGER NOT NULL DEFAULT 1,   -- N in (seed % N) for rounds 2 and 3
  free_attempts INTEGER NOT NULL DEFAULT 3,
  penalty       INTEGER NOT NULL DEFAULT 5,   -- points lost per wrong attempt after the free ones
  CHECK (flag_type = 'hmac' OR static_flag IS NOT NULL)
);

-- When each team started (and cleared) each round. Drives the per-team timer
-- and the "lowest total time" tie-break. Deadline = started_at + rounds.duration_sec.
CREATE TABLE IF NOT EXISTS round_starts (
  team_id    INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  round_no   INTEGER NOT NULL REFERENCES rounds(no),
  started_at INTEGER NOT NULL,
  cleared_at INTEGER,                         -- NULL until every challenge in the round is solved
  timed_out  INTEGER NOT NULL DEFAULT 0,      -- 1 = deadline passed first; next round's started_at = this deadline
  PRIMARY KEY (team_id, round_no)
);

-- Every flag attempt, right or wrong. 'admin' rows are force-clears from the admin page.
CREATE TABLE IF NOT EXISTS submissions (
  id           INTEGER PRIMARY KEY,
  team_id      INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  challenge_id INTEGER NOT NULL REFERENCES challenges(id),
  submitted_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  answer       TEXT NOT NULL,                 -- server truncates to ~200 chars before insert
  is_correct   INTEGER NOT NULL CHECK (is_correct IN (0,1)),
  source       TEXT NOT NULL DEFAULT 'player' CHECK (source IN ('player','admin'))
);
CREATE INDEX IF NOT EXISTS idx_sub_team_ch ON submissions(team_id, challenge_id);
-- A team can only solve a challenge once (also protects against double-click races).
CREATE UNIQUE INDEX IF NOT EXISTS uq_sub_solved
  ON submissions(team_id, challenge_id) WHERE is_correct = 1;

-- Hint text lives here and is only sent to a team after it buys the hint.
CREATE TABLE IF NOT EXISTS hints (
  id           INTEGER PRIMARY KEY,
  challenge_id INTEGER NOT NULL REFERENCES challenges(id),
  level        INTEGER NOT NULL,              -- 1 = first hint, 2 = second, ...
  text         TEXT NOT NULL,
  cost         INTEGER NOT NULL,
  UNIQUE (challenge_id, level)
);

CREATE TABLE IF NOT EXISTS hint_uses (
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  hint_id INTEGER NOT NULL REFERENCES hints(id),
  used_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  PRIMARY KEY (team_id, hint_id)
);

-- Round 4 conversation. 'content' is what the team saw (unlock token already stripped).
CREATE TABLE IF NOT EXISTS chat_log (
  id         INTEGER PRIMARY KEY,
  team_id    INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user','bot')),
  content    TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_team ON chat_log(team_id, id);

-- Round 4 locks a team has opened.
CREATE TABLE IF NOT EXISTS lock_opens (
  team_id   INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  lock_id   TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  PRIMARY KEY (team_id, lock_id)
);

-- Simple key/value switches the admin page edits.
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Defaults (durations from the brief)
INSERT OR IGNORE INTO rounds(no, title, duration_sec) VALUES
  (1, 'QR maze',            15*60),
  (2, 'AI phishing emails', 20*60),
  (3, 'Password cracking',  20*60),
  (4, 'AI guard chatbot',   25*60);

INSERT OR IGNORE INTO settings(key, value) VALUES
  ('event_started_at',      ''),     -- '' = not started; admin "Go" sets this, teams then start round 1
  ('leaderboard_frozen_at', ''),     -- '' = live; otherwise unix seconds of the freeze
  ('chat_msg_limit',        '30'),   -- round 4 messages per team
  ('login_open',            '1');

-- ---------- Derived scores (nothing below is stored) ----------

-- One row per (team, challenge): what happened so far.
CREATE VIEW IF NOT EXISTS v_challenge_state AS
SELECT
  t.id AS team_id,
  c.id AS challenge_id,
  c.round_no,
  c.points,
  c.free_attempts,
  c.penalty,
  (SELECT COUNT(*) FROM submissions s
     WHERE s.team_id = t.id AND s.challenge_id = c.id
       AND s.is_correct = 0 AND s.source = 'player')            AS wrong,
  (SELECT MIN(s.submitted_at) FROM submissions s
     WHERE s.team_id = t.id AND s.challenge_id = c.id
       AND s.is_correct = 1)                                     AS solved_at,
  EXISTS (SELECT 1 FROM submissions s
     WHERE s.team_id = t.id AND s.challenge_id = c.id
       AND s.is_correct = 1 AND s.source = 'player')             AS solved_by_player,
  COALESCE((SELECT SUM(h.cost) FROM hint_uses u
     JOIN hints h ON h.id = u.hint_id
     WHERE u.team_id = t.id AND h.challenge_id = c.id), 0)       AS hint_cost
FROM teams t CROSS JOIN challenges c;

-- Net points per (team, challenge).
-- Admin force-clears move a team on but earn 0 points.
DROP VIEW IF EXISTS v_challenge_score;
CREATE VIEW v_challenge_score AS
SELECT
  team_id, challenge_id, round_no, solved_at, wrong, hint_cost,
  MAX(0, wrong - free_attempts) * penalty                        AS penalty_points,
  MAX(0, (CASE WHEN solved_by_player THEN points ELSE 0 END)
    - MAX(0, wrong - free_attempts) * penalty
    - hint_cost)                                                 AS net_points
FROM v_challenge_state;
