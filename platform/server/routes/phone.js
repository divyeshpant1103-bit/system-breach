// Round 3: GET /api/phone (the clues) and POST /api/phone {guess}. The password never leaves the server.
const express = require('express');
const { getTeamState, clearRound } = require('../lib/timer');
const { buildPhone, marks } = require('../lib/phone');
const { secretWordFor } = require('../lib/guard');

const LOCK_AFTER = 4;   // wrong guesses before a lockout (0 turns the lockout off)
const LOCK_SEC = 60;
const GAP_SEC = 2;
const MAX_WRONG = 100;

function phoneRoutes(db, { now, flagSecret, requireTeam }) {
  const router = express.Router();
  const getChallenge = db.prepare("SELECT id FROM challenges WHERE slug = 'r3-crack'");
  const solved = db.prepare('SELECT 1 FROM submissions WHERE team_id = ? AND challenge_id = ? AND is_correct = 1');
  const wrong = db.prepare("SELECT COUNT(*) AS n, MAX(submitted_at) AS last FROM submissions WHERE team_id = ? AND challenge_id = ? AND is_correct = 0 AND source = 'player'");
  const insert = db.prepare('INSERT INTO submissions (team_id, challenge_id, submitted_at, answer, is_correct) VALUES (?, ?, ?, ?, ?)');

  // Seconds the team still has to wait, worked out from the database, so a restart changes nothing.
  function waitFor(team, ch, t) {
    const { n, last } = wrong.get(team.id, ch.id);
    if (last == null) return 0;
    const gap = LOCK_AFTER && n % LOCK_AFTER === 0 ? LOCK_SEC : GAP_SEC;
    return Math.max(0, last + gap - t);
  }

  const reward = team => ({ word: secretWordFor(flagSecret, team.seed), insider: 'ghost_byte' });

  router.get('/phone', requireTeam, (req, res) => {
    const round = getTeamState(db, req.team, now()).current_round;
    const ch = getChallenge.get();
    res.setHeader('Cache-Control', 'no-store');
    // In round 4, a team that cracked the password can still see what it won.
    if (round === 4 && ch && solved.get(req.team.id, ch.id)) return res.json({ solved: true, ...reward(req.team) });
    if (round !== 3 || !ch) return res.status(403).json({ error: 'The phone is not open for your team' });
    const { apps, password } = buildPhone(flagSecret, req.team.seed, req.team.id);
    res.json({ apps, length: password.length, wait: waitFor(req.team, ch, now()) });
  });

  router.post('/phone', requireTeam, (req, res) => {
    const t = now();
    const ch = getChallenge.get();
    if (getTeamState(db, req.team, t).current_round !== 3 || !ch) return res.status(403).json({ error: 'Round 3 is not running for your team' });
    const guess = typeof req.body?.guess === 'string' ? req.body.guess.trim() : '';
    const { password } = buildPhone(flagSecret, req.team.seed, req.team.id);
    if (guess.length !== password.length) return res.status(400).json({ error: `The password is ${password.length} characters.` });
    const wait = waitFor(req.team, ch, t);
    if (wait) return res.status(429).json({ error: `Wait ${wait} seconds.`, wait });
    if (wrong.get(req.team.id, ch.id).n >= MAX_WRONG) return res.status(403).json({ error: 'Too many wrong guesses' });

    const correct = guess === password;
    insert.run(req.team.id, ch.id, t, guess, correct ? 1 : 0);
    if (correct) clearRound(db, req.team, 3, t);
    res.json({ correct, marks: marks(guess, password), wait: correct ? 0 : waitFor(req.team, ch, t), ...(correct ? reward(req.team) : {}) });
  });

  return router;
}

module.exports = { phoneRoutes, LOCK_AFTER, LOCK_SEC };
