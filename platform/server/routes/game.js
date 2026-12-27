// Game endpoints for a logged-in team: list challenges, submit a flag, buy a hint.
// Every rule (round open? already solved? cooldown? penalty?) is decided here on the server.
const express = require('express');
const { getTeamState, clearRound } = require('../lib/timer');
const { checkFlag } = require('../lib/flags');
const { buildInbox } = require('../lib/inbox');

const COOLDOWN_SEC = 2;            // minimum gap between a team's wrong answers
const MAX_WRONG_PER_CHALLENGE = 100; // hard stop against bulk guessing
const MAX_ANSWER_LEN = 200;

function gameRoutes(db, { now, flagSecret, requireTeam }) {
  const router = express.Router();

  const getChallenge = db.prepare('SELECT * FROM challenges WHERE slug = ?');
  const isSolved = db.prepare('SELECT 1 FROM submissions WHERE team_id = ? AND challenge_id = ? AND is_correct = 1');
  const countWrong = db.prepare(
    "SELECT COUNT(*) AS n FROM submissions WHERE team_id = ? AND challenge_id = ? AND is_correct = 0 AND source = 'player'"
  );
  const lastWrong = db.prepare(
    "SELECT MAX(submitted_at) AS t FROM submissions WHERE team_id = ? AND is_correct = 0 AND source = 'player'"
  );
  const insertSub = db.prepare(
    'INSERT INTO submissions (team_id, challenge_id, submitted_at, answer, is_correct) VALUES (?, ?, ?, ?, ?)'
  );
  const unsolvedInRound = db.prepare(
    `SELECT COUNT(*) AS n FROM challenges c
      WHERE c.round_no = ?
        AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.team_id = ? AND s.challenge_id = c.id AND s.is_correct = 1)`
  );

  // What the team can work on right now (only the running round). Hint text appears only after buying.
  router.get('/challenges', requireTeam, (req, res) => {
    const t = now();
    const team = req.team;
    const state = getTeamState(db, team, t);
    if (state.current_round == null) return res.json({ status: state.status, round: null, challenges: [] });

    const rows = db.prepare(
      `SELECT c.id, c.slug, c.title, c.points, c.free_attempts, c.penalty, s.wrong, s.solved_at
         FROM challenges c JOIN v_challenge_state s ON s.challenge_id = c.id AND s.team_id = ?
        WHERE c.round_no = ? ORDER BY c.id`
    ).all(team.id, state.current_round);
    const hintsFor = db.prepare(
      `SELECT h.level, h.cost, h.text, (u.hint_id IS NOT NULL) AS bought
         FROM hints h LEFT JOIN hint_uses u ON u.hint_id = h.id AND u.team_id = ?
        WHERE h.challenge_id = ? ORDER BY h.level`
    );

    res.json({
      status: state.status,
      round: state.current_round,
      remaining_sec: state.remaining_sec,
      challenges: rows.map(c => ({
        slug: c.slug,
        title: c.title,
        solved: c.solved_at != null,
        wrong_attempts: c.wrong,
        free_attempts_left: Math.max(0, c.free_attempts - c.wrong),
        hints: hintsFor.all(team.id, c.id).map(h => ({
          level: h.level,
          bought: !!h.bought,
          ...(h.bought ? { text: c.slug === 'r2-phishing' ? buildInbox(flagSecret, team.seed).hint(h.level) : h.text } : {}),
        })),
      })),
    });
  });

  // Submit a flag: { challenge: "<slug>", flag: "FLAG{...}" }
  router.post('/submit', requireTeam, (req, res) => {
    const t = now();
    const team = req.team;
    const slug = typeof req.body?.challenge === 'string' ? req.body.challenge : '';
    const answer = typeof req.body?.flag === 'string' ? req.body.flag.trim() : '';
    if (!slug || !answer || answer.length > MAX_ANSWER_LEN)
      return res.status(400).json({ error: 'Send {challenge, flag} (flag up to 200 characters)' });

    const ch = getChallenge.get(slug);
    if (!ch) return res.status(404).json({ error: 'Unknown challenge' });

    // Only the round the team is currently in accepts flags (this also applies timeouts).
    const state = getTeamState(db, team, t);
    if (state.current_round !== ch.round_no)
      return res.status(403).json({ error: 'This round is not open for your team', code: 'round_not_active' });

    try {
      const result = db.transaction(() => {
        if (isSolved.get(team.id, ch.id))
          return { status: 409, body: { error: 'Already solved', code: 'already_solved' } };

        const wrongBefore = countWrong.get(team.id, ch.id).n;
        if (wrongBefore >= MAX_WRONG_PER_CHALLENGE)
          return { status: 403, body: { error: 'Too many wrong attempts on this challenge', code: 'locked' } };

        const lw = lastWrong.get(team.id).t;
        if (lw != null && t - lw < COOLDOWN_SEC) {
          const retry = COOLDOWN_SEC - (t - lw);
          return { status: 429, body: { error: 'Slow down', code: 'cooldown', retry_after: retry }, retry };
        }

        // Round 2 answers are a mail number.
        const inbox = ch.slug === 'r2-phishing' ? buildInbox(flagSecret, team.seed) : null;

        const ok = inbox ? answer === String(inbox.human.id) : checkFlag(ch, team, answer, flagSecret);
        insertSub.run(team.id, ch.id, t, answer, ok ? 1 : 0);

        if (!ok) {
          const wrong = wrongBefore + 1;
          return {
            status: 200,
            body: {
              correct: false,
              wrong_attempts: wrong,
              free_attempts_left: Math.max(0, ch.free_attempts - wrong),
              costs_marks: wrong > ch.free_attempts,
            },
          };
        }

        // Correct. If that was the last unsolved challenge in the round, clear the round.
        let roundCleared = false;
        if (unsolvedInRound.get(ch.round_no, team.id).n === 0) roundCleared = clearRound(db, team, ch.round_no, t);
        return {
          status: 200,
          body: { correct: true, round_cleared: roundCleared },
        };
      })();

      if (result.retry) res.setHeader('Retry-After', String(result.retry));
      return res.status(result.status).json(result.body);
    } catch (err) {
      // Two correct submissions at once hit the unique index: treat as already solved.
      if (err && err.code === 'SQLITE_CONSTRAINT_UNIQUE')
        return res.status(409).json({ error: 'Already solved', code: 'already_solved' });
      console.error('submit error', err);
      return res.status(500).json({ error: 'Server error' });
    }
  });

  // Buy a hint: { challenge: "<slug>", level: 1 }. Hints must be bought in order. Buying twice is free.
  router.post('/hint', requireTeam, (req, res) => {
    const t = now();
    const team = req.team;
    const slug = typeof req.body?.challenge === 'string' ? req.body.challenge : '';
    const level = Number.isInteger(req.body?.level) ? req.body.level : 0;
    const ch = slug ? getChallenge.get(slug) : null;
    if (!ch || level < 1) return res.status(400).json({ error: 'Send {challenge, level}' });

    const state = getTeamState(db, team, t);
    if (state.current_round !== ch.round_no)
      return res.status(403).json({ error: 'This round is not open for your team', code: 'round_not_active' });
    if (isSolved.get(team.id, ch.id)) return res.status(409).json({ error: 'Already solved', code: 'already_solved' });

    const hint = db.prepare('SELECT * FROM hints WHERE challenge_id = ? AND level = ?').get(ch.id, level);
    if (!hint) return res.status(404).json({ error: 'No such hint' });

    const textOf = () => (ch.slug === 'r2-phishing' ? buildInbox(flagSecret, team.seed).hint(level) : hint.text);

    const result = db.transaction(() => {
      const owned = db.prepare('SELECT 1 FROM hint_uses WHERE team_id = ? AND hint_id = ?').get(team.id, hint.id);
      if (owned) return { status: 200, body: { text: textOf() } };

      const boughtCount = db.prepare(
        'SELECT COUNT(*) AS n FROM hint_uses u JOIN hints h ON h.id = u.hint_id WHERE u.team_id = ? AND h.challenge_id = ?'
      ).get(team.id, ch.id).n;
      if (level !== boughtCount + 1)
        return { status: 400, body: { error: 'Buy hints in order', next_level: boughtCount + 1 } };

      db.prepare('INSERT INTO hint_uses (team_id, hint_id, used_at) VALUES (?, ?, ?)').run(team.id, hint.id, t);
      return { status: 200, body: { text: textOf() } };
    })();
    res.status(result.status).json(result.body);
  });

  return router;
}

module.exports = { gameRoutes };