// GET /api/maze: the logged-in team's Round 1 maze. Only QR images leave the server, never their text.
const express = require('express');
const { getTeamState } = require('../lib/timer');
const { expectedFlag } = require('../lib/flags');
const { buildMaze, qrSvg } = require('../lib/maze');

const SLUG = 'r1-maze';

function mazeRoutes(db, { now, flagSecret, requireTeam }) {
  const router = express.Router();
  const cache = new Map(); // same team, same maze: draw the QR codes once

  router.get('/maze', requireTeam, async (req, res, next) => {
    try {
      const team = req.team;
      const state = getTeamState(db, team, now());
      if (state.current_round !== 1) return res.status(403).json({ error: 'The maze is not open for your team' });

      const ch = db.prepare('SELECT flag_type, static_flag FROM challenges WHERE slug = ?').get(SLUG);
      if (!ch) return res.status(404).json({ error: 'Maze challenge missing: run scripts/seed-challenges.js' });

      const flag = ch.flag_type === 'static' ? ch.static_flag : expectedFlag(flagSecret, team.seed, SLUG);
      const key = `${team.id}:${team.seed}:${flag}`;
      if (!cache.has(key)) {
        const maze = buildMaze({ seed: team.seed, secret: flagSecret, flag });
        const rooms = await Promise.all(maze.rooms.map(async (r) => ({ name: r.name, svg: await qrSvg(r.content) })));
        cache.set(key, { challenge: SLUG, start: maze.start, rooms });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(cache.get(key));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { mazeRoutes };
