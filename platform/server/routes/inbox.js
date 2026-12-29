// GET /api/inbox: Round 2 shows all mails. Round 3 shows only the human mail, for its clues.
const express = require('express');
const { getTeamState } = require('../lib/timer');
const { buildInbox } = require('../lib/inbox');

function inboxRoutes(db, { now, flagSecret, requireTeam }) {
  const router = express.Router();
  router.get('/inbox', requireTeam, (req, res) => {
    const round = getTeamState(db, req.team, now()).current_round;
    if (round !== 2 && round !== 3) return res.status(403).json({ error: 'The inbox is not open for your team' });
    const inbox = buildInbox(flagSecret, req.team.seed, req.team.id);
    const view = ({ id, subject, from, body }) => ({ id, subject, from, body }); // never send "human"
    res.setHeader('Cache-Control', 'no-store');
    res.json(round === 2
      ? { challenge: 'r2-phishing', notice: inbox.notice, mails: inbox.mails.map(view) }
      : { notice: [], mails: [view(inbox.human)] });
  });
  return router;
}

module.exports = { inboxRoutes };
