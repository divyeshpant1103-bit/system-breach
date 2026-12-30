// Admin API. Every route needs the header  x-admin-key: <ADMIN_PASSWORD>  (checked in requireAdmin).
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getTeamState, clearRound, getSetting, setSetting } = require('../lib/timer');
const { computeLeaderboard } = require('../lib/leaderboard');
const { createTeam, resetPassword, TeamError } = require('../lib/teams');

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function adminRoutes(db, { now, requireAdmin }) {
  const router = express.Router();
  router.use(requireAdmin);

  const getTeam = db.prepare('SELECT id, name, created_at FROM teams WHERE id = ?');

  // ---- event ----
  router.get('/status', (req, res) => {
    res.json({
      event_started_at: Number(getSetting(db, 'event_started_at')) || null,
      event_ended_at: Number(getSetting(db, 'event_ended_at')) || null,
      frozen_at: Number(getSetting(db, 'leaderboard_frozen_at')) || null,
      teams: db.prepare('SELECT COUNT(*) AS n FROM teams').get().n,
      now: now(),
    });
  });

  // Saves a full copy of the database before a restart wipes progress.
  // Kept in its own folder, so the automatic backups never delete it.
  async function saveRun() {
    const dir = path.join(db.memory ? os.tmpdir() : path.dirname(db.name), 'runs');
    fs.mkdirSync(dir, { recursive: true });
    const file = `run-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
    await db.backup(path.join(dir, file));
    return file;
  }

  // "Go": every team's round 1 clock starts now.
  // After "End event" it starts a fresh run: the old one is saved first, then progress and clocks are reset.
  let starting = false;
  router.post('/go', async (req, res, next) => {
    const started = getSetting(db, 'event_started_at');
    if (started && !getSetting(db, 'event_ended_at'))
      return res.status(409).json({ error: 'Event already running', event_started_at: Number(started) });
    if (starting) return res.status(409).json({ error: 'Already starting' });
    starting = true;
    try {
      const backup = started ? await saveRun() : null; // if this fails, nothing is wiped
      const t = now();
      db.transaction(() => {
        if (started) {
          for (const table of ['submissions', 'round_starts', 'hint_uses', 'chat_log', 'lock_opens'])
            db.prepare(`DELETE FROM ${table}`).run();
          setSetting(db, 'event_ended_at', '');
          setSetting(db, 'leaderboard_frozen_at', '');
        }
        setSetting(db, 'event_started_at', t);
        setSetting(db, 'run_no', (Number(getSetting(db, 'run_no')) || 0) + 1);
      })();
      res.json({ ok: true, event_started_at: t, backup });
    } catch (err) {
      next(err);
    } finally {
      starting = false;
    }
  });

  // "End event": closes every round for every team. Scores stay as they are until the next start.
  router.post('/end', (req, res) => {
    if (!getSetting(db, 'event_started_at')) return res.status(409).json({ error: 'The event has not started' });
    if (getSetting(db, 'event_ended_at')) return res.status(409).json({ error: 'Event already ended' });
    if (req.body?.confirm !== 'END') return res.status(400).json({ error: 'Type END to end the event' });
    setSetting(db, 'event_ended_at', now());
    res.json({ ok: true });
  });

  // Freeze / unfreeze the public leaderboard. While frozen it shows the standings as of the freeze moment.
  router.post('/freeze', (req, res) => {
    if (typeof req.body?.frozen !== 'boolean') return res.status(400).json({ error: 'Send {frozen: true|false}' });
    const already = Number(getSetting(db, 'leaderboard_frozen_at')) || 0;
    if (req.body.frozen) {
      if (!already) setSetting(db, 'leaderboard_frozen_at', now());
    } else {
      setSetting(db, 'leaderboard_frozen_at', '');
    }
    res.json({ ok: true, frozen_at: Number(getSetting(db, 'leaderboard_frozen_at')) || null });
  });

  // ---- teams ----
  // All teams with live (never frozen) standings and where each one is.
  router.get('/teams', (req, res) => {
    const t = now();
    const board = new Map(computeLeaderboard(db).map(r => [r.id, r]));
    const rows = db.prepare('SELECT id, name, members, contact_email, created_at FROM teams ORDER BY id').all();
    res.json({
      teams: rows.map(team => {
        const state = getTeamState(db, team, t);
        const b = board.get(team.id);
        return {
          id: team.id,
          name: team.name,
          members: team.members,
          email: team.contact_email,
          rank: b.rank,
          score: b.score,
          rounds_cleared: b.rounds_cleared,
          total_time: b.total_time,
          status: state.status, // waiting | running | finished
          current_round: state.current_round,
          remaining_sec: state.remaining_sec,
          rounds: state.rounds.map(r => r.state),
        };
      }),
    });
  });

  // Add a team (late arrivals). The password is returned ONCE; only its hash is stored.
  router.post('/teams', (req, res) => {
    try {
      const team = createTeam(db, req.body || {}, { now: now() });
      res.status(201).json({ ok: true, team });
    } catch (err) {
      if (err instanceof TeamError) return res.status(err.code === 'DUPLICATE' ? 409 : 400).json({ error: err.message });
      throw err;
    }
  });

  router.post('/teams/:id/reset-password', (req, res) => {
    const team = getTeam.get(Number(req.params.id));
    if (!team) return res.status(404).json({ error: 'No such team' });
    res.json({ ok: true, name: team.name, password: resetPassword(db, team.id) });
  });

  // Delete a team for good. The database removes its sessions, progress, hints and chat with it.
  // The body must repeat the team's name, so a wrong id cannot delete the wrong team.
  router.delete('/teams/:id', (req, res) => {
    const team = getTeam.get(Number(req.params.id));
    if (!team) return res.status(404).json({ error: 'No such team' });
    if (req.body?.confirm !== team.name) return res.status(400).json({ error: 'Type the team name exactly to delete it' });
    db.prepare('DELETE FROM teams WHERE id = ?').run(team.id);
    res.json({ ok: true, deleted: team.name });
  });

  // Force unlock: marks the team's CURRENT round as cleared so it moves on. Earns 0 points for that round.
  router.post('/teams/:id/force-clear', (req, res) => {
    const team = getTeam.get(Number(req.params.id));
    if (!team) return res.status(404).json({ error: 'No such team' });
    const round = req.body?.round;
    if (!isInt(round, 1, 4)) return res.status(400).json({ error: 'Send {round: 1-4}' });

    const t = now();
    const state = getTeamState(db, team, t);
    if (state.current_round !== round)
      return res.status(409).json({ error: `Team is not in round ${round} right now`, current_round: state.current_round });

    db.transaction(() => {
      const unsolved = db.prepare(
        `SELECT c.id FROM challenges c
          WHERE c.round_no = ?
            AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.team_id = ? AND s.challenge_id = c.id AND s.is_correct = 1)`
      ).all(round, team.id);
      const ins = db.prepare(
        "INSERT INTO submissions (team_id, challenge_id, submitted_at, answer, is_correct, source) VALUES (?, ?, ?, '(admin force-clear)', 1, 'admin')"
      );
      for (const c of unsolved) ins.run(team.id, c.id, t);
      clearRound(db, team, round, t);
    })();
    res.json({ ok: true, team: team.name, cleared_round: round });
  });

  // ---- settings ----
  router.get('/settings', (req, res) => {
    res.json({
      login_open: getSetting(db, 'login_open') !== '0',
      chat_msg_limit: Number(getSetting(db, 'chat_msg_limit')) || 0,
      rounds: db.prepare('SELECT no, title, duration_sec FROM rounds ORDER BY no').all(),
      challenges: db.prepare(
        'SELECT slug, title, round_no, points, free_attempts, penalty FROM challenges ORDER BY round_no, id'
      ).all(),
    });
  });

  router.post('/settings', (req, res) => {
    const { login_open, chat_msg_limit } = req.body || {};
    if (login_open !== undefined && typeof login_open !== 'boolean')
      return res.status(400).json({ error: 'login_open must be true or false' });
    if (chat_msg_limit !== undefined && !isInt(chat_msg_limit, 0, 500))
      return res.status(400).json({ error: 'chat_msg_limit must be a whole number 0-500' });
    if (login_open !== undefined) setSetting(db, 'login_open', login_open ? '1' : '0');
    if (chat_msg_limit !== undefined) setSetting(db, 'chat_msg_limit', chat_msg_limit);
    res.json({ ok: true });
  });

  // Changing a duration also changes the deadline of any team currently in that round.
  router.post('/rounds/:no', (req, res) => {
    const no = Number(req.params.no);
    const seconds = req.body?.duration_sec;
    if (!isInt(seconds, 60, 7200)) return res.status(400).json({ error: 'duration_sec must be 60-7200' });
    const r = db.prepare('UPDATE rounds SET duration_sec = ? WHERE no = ?').run(seconds, no);
    if (r.changes === 0) return res.status(404).json({ error: 'No such round' });
    res.json({ ok: true });
  });

  // Points and attempt rules. Scores are derived, so changing these re-scores everyone straight away.
  router.post('/challenges/:slug', (req, res) => {
    const { points, free_attempts, penalty } = req.body || {};
    if (!isInt(points, 0, 10000) || !isInt(free_attempts, 0, 100) || !isInt(penalty, 0, 1000))
      return res.status(400).json({ error: 'Send whole numbers: points 0-10000, free_attempts 0-100, penalty 0-1000' });
    const r = db.prepare('UPDATE challenges SET points = ?, free_attempts = ?, penalty = ? WHERE slug = ?')
      .run(points, free_attempts, penalty, req.params.slug);
    if (r.changes === 0) return res.status(404).json({ error: 'No such challenge' });
    res.json({ ok: true });
  });

  return router;
}

module.exports = { adminRoutes };