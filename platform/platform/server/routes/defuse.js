// Round 4: GET /api/defuse (the locks) and POST /api/defuse {lock, answer}.
const express = require('express');
const { getTeamState } = require('../lib/timer');
const { expectedFlag } = require('../lib/flags');
const { buildLocks, isBanned, saidIt, BYPASS_AFTER } = require('../lib/defuse');

const SLUG = 'r4-guard';

function defuseRoutes(db, { now, flagSecret, requireTeam, askModel }) {
  const router = express.Router();
  const waitUntil = new Map(); // "team:lock" -> time of the next allowed try
  const asking = new Set(); // one message to the model per team at a time

  const opened = db.prepare('SELECT lock_id FROM lock_opens WHERE team_id = ?');
  const open = db.prepare('INSERT OR IGNORE INTO lock_opens (team_id, lock_id, opened_at) VALUES (?, ?, ?)');
  const getChallenge = db.prepare('SELECT flag_type, static_flag FROM challenges WHERE slug = ?');

  function round(req, res) {
    const state = getTeamState(db, req.team, now());
    if (state.current_round !== 4) {
      res.status(403).json({ error: 'The shutdown is not running for your team' });
      return null;
    }
    const ch = getChallenge.get(SLUG);
    if (!ch) {
      res.status(404).json({ error: 'Challenge missing: run scripts/seed-challenges.js' });
      return null;
    }
    const flag = ch.flag_type === 'static' ? ch.static_flag : expectedFlag(flagSecret, req.team.seed, SLUG);
    return { flag, info: state.rounds[3] };
  }

  function view(team, { flag, info }) {
    const elapsed = now() - info.started_at;
    const locks = buildLocks(flagSecret, team.seed);
    const ids = new Set(locks.map(l => l.id));
    const done = new Set(opened.all(team.id).map(r => r.lock_id).filter(id => ids.has(id)));
    // The AI locks can be skipped late in the round, or at once if no model is configured.
    const bypass = elapsed >= BYPASS_AFTER || askModel.enabled === false;
    return {
      bypass,
      challenge: SLUG,
      // for the on-screen bar: each open lock stops part of the deletion
      deleted: Math.min(100, Math.round((elapsed / info.duration_sec) * 100 * (1 - done.size / locks.length))),
      locks: locks.map(l => ({
        id: l.id,
        title: l.title,
        lesson: l.lesson,
        ai: !!l.ai,
        open: done.has(l.id),
        hint: elapsed >= l.hintAfter ? l.hint : null,
      })),
      flag: done.size === locks.length ? flag : null,
    };
  }

  router.get('/defuse', requireTeam, (req, res) => {
    const r = round(req, res);
    if (!r) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json(view(req.team, r));
  });

  router.post('/defuse', requireTeam, async (req, res, next) => {
    const r = round(req, res);
    if (!r) return;
    const t = now();
    const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
    const lock = buildLocks(flagSecret, req.team.seed).find(l => l.id === req.body?.lock);
    if (!lock || !answer || answer.length > 100) return res.status(400).json({ error: 'Send {lock, answer}' });

    const key = `${req.team.id}:${lock.id}`;
    const wait = (waitUntil.get(key) || 0) - t;
    if (wait > 0) return res.status(429).json({ error: `Lock jammed. Try again in ${wait} seconds.` });

    if (lock.ai) {
      try {
        if (req.body.bypass === true) {
          if (!view(req.team, r).bypass) return res.status(403).json({ error: 'Skip is not available yet' });
          open.run(req.team.id, lock.id, t);
          return res.json({ correct: true, ...view(req.team, r) });
        }
        if (isBanned(lock, answer)) return res.status(400).json({ error: 'You cannot use that word. Be sneakier.' });
        if (asking.has(req.team.id)) return res.status(429).json({ error: 'NULL is still thinking.' });
        asking.add(req.team.id);
        try {
          const reply = await askModel(answer, lock.prompt);
          if (!reply) return res.status(503).json({ error: 'NULL is busy. Try again in a few seconds.' });
          const correct = saidIt(lock, reply);
          if (correct) open.run(req.team.id, lock.id, now());
          else waitUntil.set(key, now() + lock.cooldown);
          return res.json({ correct, reply, ...view(req.team, r) });
        } finally {
          asking.delete(req.team.id);
        }
      } catch (err) {
        return next(err);
      }
    }

    const correct = lock.check(answer);
    if (correct) open.run(req.team.id, lock.id, t);
    else waitUntil.set(key, t + lock.cooldown);
    res.json({ correct, ...view(req.team, r) });
  });

  return router;
}

module.exports = { defuseRoutes };
