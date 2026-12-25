// Load test: 50 teams x 3 devices = 150 players against a throwaway server and database.
// Your real data is not touched.   Run from platform/:  node scripts/load-test.js [seconds]
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SECONDS = Number(process.argv[2]) || 60;
const TEAMS = 50, DEVICES = 3, PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = 'load-test-admin', SECRET = 'load-test-flag-secret-0123456789';
const root = path.join(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-load-'));
const env = { ...process.env, DB_PATH: path.join(dir, 'event.db'), PORT: String(PORT),
  ADMIN_PASSWORD: ADMIN, FLAG_SECRET: SECRET, BACKUP_MINUTES: '0.25' };

const stats = {}, problems = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function hit(name, url, opts = {}, ok = [200]) {
  const t = performance.now();
  try {
    const res = await fetch(BASE + url, { ...opts, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    const body = await res.text();
    (stats[name] ??= []).push(performance.now() - t);
    if (!ok.includes(res.status)) problems.push(`${name}: ${res.status} ${body.slice(0, 80)}`);
    return { res, body };
  } catch (err) {
    problems.push(`${name}: ${err.cause?.code || err.message}`);
    return null;
  }
}
const json = (cookie, body) => ({ method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });

async function main() {
  process.env.DB_PATH = env.DB_PATH;
  const { openDb } = require('../server/db');
  const { createTeam } = require('../server/lib/teams');
  const { expectedFlag } = require('../server/lib/flags');

  console.log('Creating 50 test teams...');
  execFileSync('node', ['scripts/seed-challenges.js'], { cwd: root, env, stdio: 'ignore' });
  const db = openDb(env.DB_PATH);
  const teams = [];
  for (let i = 1; i <= TEAMS; i++) {
    const team = createTeam(db, { name: `load${i}` });
    team.seed = db.prepare('SELECT seed FROM teams WHERE id = ?').get(team.id).seed;
    teams.push(team);
  }
  db.close();

  const server = spawn('node', ['server/index.js'], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] });
  try {
    for (let i = 0; ; i++) {
      try { await fetch(BASE + '/ping'); break; } catch { if (i > 50) throw new Error('server did not start'); await sleep(100); }
    }

    console.log('150 players logging in over 10 seconds...');
    const players = teams.flatMap((team) => Array.from({ length: DEVICES }, (_, d) => ({ team, d })));
    await Promise.all(players.map(async (p) => {
      await sleep(Math.random() * 10000);
      await hit('page', '/');
      const r = await hit('login', '/api/login', json('', { team: p.team.name, password: p.team.password }));
      p.cookie = r?.res.headers.getSetCookie()[0]?.split(';')[0] || '';
    }));

    await hit('go', '/api/admin/go', { method: 'POST', headers: { 'x-admin-key': ADMIN } });
    console.log(`Playing for ${SECONDS} seconds...`);
    const end = Date.now() + SECONDS * 1000;
    const projector = (async () => { while (Date.now() < end) { await hit('leaderboard', '/api/leaderboard'); await sleep(5000); } })();

    await Promise.all(players.map(async (p) => {
      const headers = { cookie: p.cookie };
      for (const url of ['/platform/', '/platform/maze-round.js', '/platform/null/null.js']) await hit('page', url, { headers });
      await hit('maze', '/api/maze', { headers });
      await sleep(Math.random() * 5000);
      for (let n = 0; Date.now() < end; n++) {
        await hit('status', '/api/me', { headers });
        if (p.d === 0 && n % 2 === 0)
          await hit('wrong flag', '/api/submit', json(p.cookie, { challenge: 'r1-maze', flag: 'FLAG{0000000000000000}' }), [200, 429]);
        await sleep(Math.min(10000, Math.max(0, end - Date.now())));
      }
    }));
    await projector;

    console.log('All 50 teams submitting the right flag at once...');
    await sleep(2500); // wrong-answer cooldown
    await Promise.all(players.filter((p) => p.d === 0).map(async (p) => {
      const flag = expectedFlag(SECRET, p.team.seed, 'r1-maze');
      const r = await hit('right flag', '/api/submit', json(p.cookie, { challenge: 'r1-maze', flag }));
      if (r && !r.body.includes('"correct":true')) problems.push('right flag not accepted: ' + r.body.slice(0, 80));
    }));

    const backups = fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.endsWith('.db')).length;

    console.log('\nrequest        count   typical   95% under   slowest (ms)');
    for (const [name, list] of Object.entries(stats)) {
      list.sort((a, b) => a - b);
      const at = (q) => Math.round(list[Math.min(list.length - 1, Math.floor(q * list.length))]);
      console.log(name.padEnd(13), String(list.length).padStart(6), String(at(0.5)).padStart(8), String(at(0.95)).padStart(10), String(at(1)).padStart(9));
    }
    console.log('\nbackups made during the test:', backups);
    console.log('failed requests:', problems.length);
    for (const p of problems.slice(0, 5)) console.log('  ' + p);
    process.exitCode = problems.length || !backups ? 1 : 0;
    console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS');
  } finally {
    server.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((err) => { console.error(err); process.exit(1); });
