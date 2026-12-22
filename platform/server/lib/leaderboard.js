// Leaderboard: score, then rounds cleared, then lowest total time.
// Computed fresh from submissions, hint_uses and round_starts every time (nothing stored).
// "As of" lets the freeze work: only events up to the freeze moment are counted.
const { getSetting } = require('./timer');

const FOREVER = Number.MAX_SAFE_INTEGER;

const SQL = `
WITH st AS (
  SELECT t.id AS team_id, c.points, c.free_attempts, c.penalty,
    (SELECT COUNT(*) FROM submissions s
       WHERE s.team_id = t.id AND s.challenge_id = c.id
         AND s.is_correct = 0 AND s.source = 'player' AND s.submitted_at <= :asof) AS wrong,
    EXISTS (SELECT 1 FROM submissions s
       WHERE s.team_id = t.id AND s.challenge_id = c.id
         AND s.is_correct = 1 AND s.source = 'player' AND s.submitted_at <= :asof) AS solved,
    COALESCE((SELECT SUM(h.cost) FROM hint_uses u JOIN hints h ON h.id = u.hint_id
       WHERE u.team_id = t.id AND h.challenge_id = c.id AND u.used_at <= :asof), 0) AS hint_cost
  FROM teams t CROSS JOIN challenges c
),
sc AS (
  SELECT team_id,
         SUM((CASE WHEN solved THEN points ELSE 0 END)
             - MAX(0, wrong - free_attempts) * penalty - hint_cost) AS score
  FROM st GROUP BY team_id
),
rd AS (
  SELECT team_id, COUNT(*) AS cleared, SUM(cleared_at - started_at) AS total_time
  FROM round_starts WHERE cleared_at IS NOT NULL AND cleared_at <= :asof GROUP BY team_id
)
SELECT t.id, t.name,
       COALESCE(sc.score, 0)      AS score,
       COALESCE(rd.cleared, 0)    AS rounds_cleared,
       COALESCE(rd.total_time, 0) AS total_time
FROM teams t
LEFT JOIN sc ON sc.team_id = t.id
LEFT JOIN rd ON rd.team_id = t.id
ORDER BY score DESC, rounds_cleared DESC, total_time ASC, t.name COLLATE NOCASE ASC
`;

// Rows with a rank. Teams that are completely level share a rank (1, 2, 2, 4).
function computeLeaderboard(db, asOf = FOREVER) {
  const rows = db.prepare(SQL).all({ asof: asOf });
  let prev = null;
  rows.forEach((r, i) => {
    const same = prev && prev.score === r.score && prev.rounds_cleared === r.rounds_cleared && prev.total_time === r.total_time;
    r.rank = same ? prev.rank : i + 1;
    prev = r;
  });
  return rows;
}

// What the public board shows: the live standings, or the frozen ones if the admin froze it.
function currentBoard(db) {
  const frozenAt = Number(getSetting(db, 'leaderboard_frozen_at')) || 0;
  return {
    frozen: frozenAt > 0,
    as_of: frozenAt || null,
    teams: computeLeaderboard(db, frozenAt || FOREVER),
  };
}

module.exports = { computeLeaderboard, currentBoard, FOREVER };
