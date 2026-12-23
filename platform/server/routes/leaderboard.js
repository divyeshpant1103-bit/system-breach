// Public leaderboard (the projector page and the teams' own pages read this).
// Shows only name, score, rounds cleared and total time. No seeds, emails or flags.
const express = require('express');
const { currentBoard } = require('../lib/leaderboard');

function leaderboardRoutes(db, { now }) {
  const router = express.Router();
  const totalRounds = db.prepare('SELECT COUNT(*) AS n FROM rounds');

  router.get('/leaderboard', (req, res) => {
    const board = currentBoard(db);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      frozen: board.frozen,
      as_of: board.as_of,
      now: now(),
      total_rounds: totalRounds.get().n,
      teams: board.teams.map(t => ({
        rank: t.rank,
        name: t.name,
        score: t.score,
        rounds_cleared: t.rounds_cleared,
        total_time: t.total_time,
      })),
    });
  });

  return router;
}

module.exports = { leaderboardRoutes };
