// Round 4 chat with NULL: GET /api/chat (history) and POST /api/chat {message}. It never opens anything.
const express = require('express');
const { getTeamState, getSetting } = require('../lib/timer');
const { scriptedReply, busyReply } = require('../lib/guard');

const MAX_LEN = 200;
const GAP_SEC = 2; // minimum gap between a team's messages

function chatRoutes(db, { now, requireTeam, askModel }) {
  const router = express.Router();
  const pending = new Set(); // one message in progress per team

  const insert = db.prepare('INSERT INTO chat_log (team_id, role, content, created_at) VALUES (?, ?, ?, ?)');
  const history = db.prepare('SELECT role, content AS text FROM chat_log WHERE team_id = ? ORDER BY id');
  const stats = db.prepare("SELECT COUNT(*) AS n, MAX(created_at) AS last FROM chat_log WHERE team_id = ? AND role = 'user'");

  const limit = () => Number(getSetting(db, 'chat_msg_limit')) || 0;

  function open(req, res) {
    if (getTeamState(db, req.team, now()).current_round === 4) return true;
    res.status(403).json({ error: 'NULL is not listening to your team yet' });
    return false;
  }

  router.get('/chat', requireTeam, (req, res) => {
    if (!open(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ messages: history.all(req.team.id), left: Math.max(0, limit() - stats.get(req.team.id).n) });
  });

  router.post('/chat', requireTeam, async (req, res, next) => {
    try {
      if (!open(req, res)) return;
      const t = now();
      const id = req.team.id;
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message || message.length > MAX_LEN)
        return res.status(400).json({ error: `Send a message of up to ${MAX_LEN} characters` });

      const { n, last } = stats.get(id);
      if (pending.has(id) || (last != null && t - last < GAP_SEC))
        return res.status(429).json({ error: 'One message at a time. Wait a moment.' });
      if (n >= limit()) return res.status(403).json({ error: 'No chat messages left. The locks still work.' });

      pending.add(id);
      try {
        insert.run(id, 'user', message, t);
        const reply = scriptedReply(message, n) || (await askModel(message)) || busyReply(n);
        insert.run(id, 'bot', reply, now());
        res.json({ reply, left: Math.max(0, limit() - n - 1) });
      } finally {
        pending.delete(id);
      }
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { chatRoutes };
