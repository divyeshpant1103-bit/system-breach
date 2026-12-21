// Scores are never stored. They are always summed from submissions + hint_uses
// through the v_challenge_score view (see schema.sql).

function teamScore(db, teamId) {
  return db.prepare('SELECT COALESCE(SUM(net_points), 0) AS s FROM v_challenge_score WHERE team_id = ?').get(teamId).s;
}

module.exports = { teamScore };
