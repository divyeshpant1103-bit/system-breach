// Hack & Seek server: login, sessions, per-team timer, admin "Go".
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const { openDb } = require('./db');
const { createLimiter } = require('./lib/limiter');
const { createSession, getSessionTeam, deleteSession, cookieHeader, clearCookieHeader } = require('./lib/sessions');
const { getTeamState, getSetting, setSetting } = require('./lib/timer');
const { teamScore } = require('./lib/scoring');
const { gameRoutes } = require('./routes/game');

// Used so an unknown team name takes as long to reject as a wrong password (no name guessing by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const sameString = (a, b) =>
  crypto.timingSafeEqual(
    crypto.createHash('sha256').update(a).digest(),
    crypto.createHash('sha256').update(b).digest()
  );

function createApp(db, opts = {}) {
  const now = opts.now || (() => Math.floor(Date.now() / 1000));
  const adminPassword = opts.adminPassword || '';
  const flagSecret = opts.flagSecret || '';
  if (flagSecret.length < 16) throw new Error('flagSecret must be at least 16 characters (set FLAG_SECRET in .env)');

  // 5 wrong passwords per team+device in 5 min, 300 per device overall (about 150 players may
  // share one Wi-Fi/NAT address), 10 wrong admin keys.
  const teamLimiter = createLimiter({ max: 5, windowSec: 300 });
  const ipLimiter = createLimiter({ max: 300, windowSec: 300 });
  const adminLimiter = createLimiter({ max: 10, windowSec: 300 });

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  const tooMany = (res, retryAfter) => {
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'Too many attempts. Wait and try again.', retry_after: retryAfter });
  };

  // ---------- helpers ----------
  function requireTeam(req, res, next) {
    const team = getSessionTeam(db, req, now());
    if (!team) return res.status(401).json({ error: 'Not logged in' });
    req.team = team;
    next();
  }

  function requireAdmin(req, res, next) {
    const t = now();
    const key = `admin:${req.ip}`;
    const lim = adminLimiter.check(key, t);
    if (lim.blocked) return tooMany(res, lim.retryAfter);
    const given = req.get('x-admin-key') || '';
    if (!adminPassword || !sameString(given, adminPassword)) {
      adminLimiter.fail(key, t);
      return res.status(401).json({ error: 'Admin key required' });
    }
    next();
  }

  // ---------- public ----------
  // Open this on a phone/laptop before the event to check the network reaches the server.
  app.get('/ping', (req, res) => res.json({ ok: true, time: now() }));

  // Login contract: 200 ok, 401 bad credentials, 429 rate limited.
  app.post('/api/login', async (req, res) => {
    try {
      const t = now();
      const team = typeof req.body?.team === 'string' ? req.body.team.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const bad = () => res.status(401).json({ error: 'Invalid team or password' });

      if (!team || !password || team.length > 64 || password.length > 128) return bad();

      const teamKey = `team:${req.ip}|${team.toLowerCase()}`;
      const ipKey = `ip:${req.ip}`;
      for (const [lim, key] of [[teamLimiter, teamKey], [ipLimiter, ipKey]]) {
        const c = lim.check(key, t);
        if (c.blocked) return tooMany(res, c.retryAfter);
      }

      // teams.name is COLLATE NOCASE, so "alpha" finds "Alpha". Parameterized query only.
      const row = db.prepare('SELECT id, password_hash FROM teams WHERE name = ?').get(team);
      const match = await bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);

      if (!row || !match) {
        teamLimiter.fail(teamKey, t);
        ipLimiter.fail(ipKey, t);
        return bad();
      }

      teamLimiter.reset(teamKey);
      res.setHeader('Set-Cookie', cookieHeader(createSession(db, row.id, t)));
      return res.json({ ok: true });
    } catch (err) {
      console.error('login error', err);
      return res.status(500).json({ error: 'Server error' });
    }
  });

  // ---------- team (needs login) ----------
  app.post('/api/logout', (req, res) => {
    deleteSession(db, req);
    res.setHeader('Set-Cookie', clearCookieHeader());
    res.json({ ok: true });
  });

  // Who am I + where am I. The page polls this and counts down using `now` from the server.
  app.get('/api/me', requireTeam, (req, res) => {
    const t = now();
    res.json({
      team: { id: req.team.id, name: req.team.name },
      now: t,
      score: teamScore(db, req.team.id),
      ...getTeamState(db, req.team, t),
    });
  });

  // Challenges, flag submission, hints (see routes/game.js)
  app.use('/api', gameRoutes(db, { now, flagSecret, requireTeam }));

  // ---------- admin (header: x-admin-key) ----------
  app.get('/api/admin/status', requireAdmin, (req, res) => {
    const teams = db.prepare('SELECT COUNT(*) AS n FROM teams').get().n;
    res.json({ event_started_at: Number(getSetting(db, 'event_started_at')) || null, teams, now: now() });
  });

  app.post('/api/admin/go', requireAdmin, (req, res) => {
    const started = getSetting(db, 'event_started_at');
    if (started) return res.status(409).json({ error: 'Event already started', event_started_at: Number(started) });
    const t = now();
    setSetting(db, 'event_started_at', t);
    res.json({ ok: true, event_started_at: t });
  });

  // ---------- pages ----------
  const landingDir = path.join(__dirname, '..', '..', 'landing');
  const publicDir = path.join(__dirname, '..', 'public');
  if (fs.existsSync(landingDir)) app.use(express.static(landingDir));

  // /platform/ is only for logged-in teams; everyone else goes back to the landing page.
  app.use(
    '/platform',
    (req, res, next) => (getSessionTeam(db, req, now()) ? next() : res.redirect('/')),
    express.static(publicDir)
  );

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.status && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  });

  return app;
}

module.exports = { createApp };

// Run directly: node server/index.js
if (require.main === module) {
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (adminPassword.length < 8) {
    console.error('Set ADMIN_PASSWORD (at least 8 characters) in platform/.env, see .env.example');
    process.exit(1);
  }
  const flagSecret = process.env.FLAG_SECRET || '';
  if (flagSecret.length < 16) {
    console.error('Set FLAG_SECRET (at least 16 random characters) in platform/.env, see .env.example');
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 3000;
  const db = openDb();
  createApp(db, { adminPassword, flagSecret }).listen(port, '0.0.0.0', () => {
    console.log(`Hack & Seek server running. Teams open one of:`);
    for (const list of Object.values(os.networkInterfaces()))
      for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`  http://${i.address}:${port}/`);
    console.log(`  http://localhost:${port}/  (this machine)`);
  });
}
