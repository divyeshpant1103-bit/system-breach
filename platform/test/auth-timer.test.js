// Run: npm test
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const { clearRound } = require('../server/lib/timer');
const { start, PW, ADMIN } = require('./helpers');

test('login: good, bad, demo, case-insensitive, no session', async () => {
  const s = await start();
  assert.strictEqual((await s.login('Alpha', 'wrong')).res.status, 401);
  assert.strictEqual((await s.login('demo', 'demo')).res.status, 401); // demo mode must not work here
  assert.strictEqual((await s.login('nobody', PW)).res.status, 401);
  const ok = await s.login('ALPHA');
  assert.strictEqual(ok.res.status, 200);
  assert.ok(ok.cookie.startsWith('hs_sid='));
  assert.strictEqual((await fetch(s.base + '/api/me')).status, 401);
  assert.strictEqual((await fetch(s.base + '/platform/', { redirect: 'manual' })).status, 302);
  const me = await s.me(ok.cookie);
  assert.strictEqual(me.team.name, 'Alpha');
  assert.strictEqual(me.status, 'waiting');
  // logout kills the session
  await s.post('/api/logout', {}, { cookie: ok.cookie });
  assert.strictEqual((await fetch(s.base + '/api/me', { headers: { cookie: ok.cookie } })).status, 401);
  s.close();
});

test('login: 429 after 5 wrong passwords, even for the right password', async () => {
  const s = await start();
  for (let i = 0; i < 5; i++) assert.strictEqual((await s.login('Alpha', 'wrong')).res.status, 401);
  const blocked = await s.login('Alpha', PW);
  assert.strictEqual(blocked.res.status, 429);
  assert.ok(Number(blocked.res.headers.get('retry-after')) > 0);
  s.clock.t += 301; // window passes
  assert.strictEqual((await s.login('Alpha', PW)).res.status, 200);
  s.close();
});

test('admin: key required, Go works once', async () => {
  const s = await start();
  assert.strictEqual((await s.post('/api/admin/go', {}, { 'x-admin-key': 'nope' })).status, 401);
  assert.strictEqual((await s.post('/api/admin/go')).status, 401);
  assert.strictEqual((await s.go()).status, 200);
  assert.strictEqual((await s.go()).status, 409);
  s.close();
});

test('timer: round 1 runs from Go, timeouts chain, finishes', async () => {
  const s = await start();
  const { cookie } = await s.login();
  await s.go();
  const t0 = s.clock.t;

  s.clock.t = t0 + 60;
  let me = await s.me(cookie);
  assert.strictEqual(me.status, 'running');
  assert.strictEqual(me.current_round, 1);
  assert.strictEqual(me.remaining_sec, 15 * 60 - 60);

  // Round 1 (15 min) runs out: round 2 starts at the deadline, not "now".
  s.clock.t = t0 + 15 * 60 + 30;
  me = await s.me(cookie);
  assert.strictEqual(me.current_round, 2);
  assert.strictEqual(me.rounds[0].state, 'timed_out');
  assert.strictEqual(me.rounds[1].started_at, t0 + 15 * 60);
  assert.strictEqual(me.remaining_sec, 20 * 60 - 30);

  // Team never loaded the page for a long time: everything catches up in one call.
  s.clock.t = t0 + (15 + 20 + 20 + 25) * 60 + 1;
  me = await s.me(cookie);
  assert.strictEqual(me.status, 'finished');
  assert.deepStrictEqual(me.rounds.map(r => r.state), ['timed_out', 'timed_out', 'timed_out', 'timed_out']);
  s.close();
});

test('timer: clearing a round starts the next one at that moment, once only', async () => {
  const s = await start();
  const { cookie } = await s.login();
  await s.go();
  const t0 = s.clock.t;
  const team = s.db.prepare('SELECT id, created_at FROM teams').get();

  s.clock.t = t0 + 100;
  assert.strictEqual(clearRound(s.db, team, 1, s.clock.t), true);
  assert.strictEqual(clearRound(s.db, team, 1, s.clock.t), false); // already cleared
  assert.strictEqual(clearRound(s.db, team, 3, s.clock.t), false); // not running yet
  const me = await s.me(cookie);
  assert.strictEqual(me.current_round, 2);
  assert.strictEqual(me.rounds[0].state, 'cleared');
  assert.strictEqual(me.rounds[1].started_at, t0 + 100);

  // Too late to clear round 2 once its deadline passed.
  s.clock.t = t0 + 100 + 20 * 60;
  assert.strictEqual(clearRound(s.db, team, 2, s.clock.t), false);
  s.close();
});

test('a team added after Go starts at its own creation time', async () => {
  const s = await start();
  await s.go();
  const t0 = s.clock.t;
  s.clock.t = t0 + 300;
  s.db.prepare('INSERT INTO teams (name, password_hash, seed, created_at) VALUES (?, ?, ?, ?)')
    .run('Late', bcrypt.hashSync(PW, 4), 999, s.clock.t);
  const { cookie } = await s.login('Late');
  const me = await s.me(cookie);
  assert.strictEqual(me.rounds[0].started_at, t0 + 300);
  assert.strictEqual(me.remaining_sec, 15 * 60);
  s.close();
});
