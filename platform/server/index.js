// Hack & Seek server: login, sessions, per-team timer, admin "Go".
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const { openDb, DB_PATH } = require('./db');
const { startBackups } = require('./lib/backup');
const { createLimiter } = require('./lib/limiter');
const { createSession, getSessionTeam, deleteSession, cookieHeader, clearCookieHeader } = require('./lib/sessions');
const { getTeamState, getSetting, setSetting } = require('./lib/timer');
const { inboxRoutes } = require('./routes/inbox');
const { phoneRoutes } = require('./routes/phone');
const { gameRoutes } = require('./routes/game');
const { mazeRoutes } = require('./routes/maze');
const { chatRoutes } = require('./routes/chat');
const { defuseRoutes } = require('./routes/defuse');
const { createModel } = require('./lib/guard');
const { adminRoutes } = require('./routes/admin');
const { leaderboardRoutes } = require('./routes/leaderboard');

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

      // The admin can close logins from the admin page.
      if (getSetting(db, 'login_open') === '0') return res.status(403).json({ error: 'Login is closed' });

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
      run: Number(getSetting(db, 'run_no')) || 0, // changes on every start, so team pages reload
      ...getTeamState(db, req.team, t),
    });
  });

  // Challenges, flag submission, hints (see routes/game.js)
  app.use('/api', gameRoutes(db, { now, flagSecret, requireTeam }));
  app.use('/api', phoneRoutes(db, { now, flagSecret, requireTeam }));
  app.use('/api', mazeRoutes(db, { now, flagSecret, requireTeam }));
  app.use('/api', inboxRoutes(db, { now, flagSecret, requireTeam }));
  const askModel = opts.askModel || createModel({ model: opts.guardModel, max: opts.guardMax });
  app.use('/api', chatRoutes(db, { now, requireTeam, askModel }));
  app.use('/api', defuseRoutes(db, { now, flagSecret, requireTeam, askModel }));

  // ---------- public leaderboard ----------
  app.use('/api', leaderboardRoutes(db, { now }));

  // ---------- admin API (header: x-admin-key), see routes/admin.js ----------
  app.use('/api/admin', adminRoutes(db, { now, requireAdmin }));

  // ---------- pages ----------
  const landingDir = path.join(__dirname, '..', '..', 'landing');
  const publicDir = path.join(__dirname, '..', 'public');
  if (fs.existsSync(landingDir)) app.use(express.static(landingDir));

  // Projector leaderboard (public) and admin page (the page is static; its API needs the admin key).
  app.use('/leaderboard', express.static(path.join(__dirname, '..', 'leaderboard')));
  app.use('/admin', express.static(path.join(__dirname, '..', 'admin')));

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
  const backupDir = path.join(path.dirname(process.env.DB_PATH || DB_PATH), 'backups');
  startBackups(db, { dir: backupDir, everyMin: Number(process.env.BACKUP_MINUTES) || 3 });
  createApp(db, { adminPassword, flagSecret, guardModel: process.env.GUARD_MODEL, guardMax: Number(process.env.GUARD_MAX) || 3 }).listen(port, '0.0.0.0', () => {
    console.log(`Hack & Seek server running. Teams open one of:`);
    for (const list of Object.values(os.networkInterfaces()))
      for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`  http://${i.address}:${port}/`);
    console.log(`  http://localhost:${port}/  (this machine)`);
  });
}
