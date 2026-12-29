const { teamScore } = require('../server/lib/scoring');
const test = require('node:test');
const assert = require('node:assert');
const { createTeam } = require('../server/lib/teams');
const { expectedFlag } = require('../server/lib/flags');
const { start, PW, SECRET } = require('./helpers');

// Two challenges (round 1 and 2) so teams can have different progress.
async function setup() {
  const s = await start();
  const ins = s.db.prepare('INSERT INTO challenges (round_no, slug, title, points) VALUES (?, ?, ?, 100)');
  ins.run(1, 'r1', 'Maze'); ins.run(2, 'r2', 'Phish');
  const mk = name => createTeam(s.db, { name }, { now: s.clock.t - 100, cost: 4 });
  // Directly record a solved round: score 100 and a round cleared in `secs` seconds.
  const solve = (teamId, slug, round, secs, at = s.clock.t) => {
    const ch = s.db.prepare('SELECT id FROM challenges WHERE slug = ?').get(slug).id;
    s.db.prepare("INSERT INTO submissions (team_id, challenge_id, submitted_at, answer, is_correct) VALUES (?, ?, ?, 'FLAG', 1)").run(teamId, ch, at);
    s.db.prepare('INSERT INTO round_starts (team_id, round_no, started_at, cleared_at) VALUES (?, ?, ?, ?)').run(teamId, round, at - secs, at);
  };
  const board = async () => (await (await fetch(s.base + '/api/leaderboard')).json());
  return { ...s, mk, solve, board };
}

test('admin API refuses requests without the right key', async () => {
  const s = await setup();
  for (const [m, u] of [['GET', '/teams'], ['POST', '/teams'], ['GET', '/settings'], ['POST', '/freeze'], ['POST', '/go']]) {
    const body = m === 'GET' ? undefined : {};
    assert.strictEqual((await s.call(m, '/api/admin' + u, body, {})).status, 401, m + ' ' + u);
    assert.strictEqual((await s.call(m, '/api/admin' + u, body, { 'x-admin-key': 'wrong' })).status, 401);
  }
  s.close();
});

test('leaderboard order: score, then rounds cleared, then lowest total time; ties share a rank', async () => {
  const s = await setup();
  const alpha = s.db.prepare("SELECT id FROM teams WHERE name = 'Alpha'").get().id;
  const b = s.mk('Bravo').id, c = s.mk('Charlie').id, d = s.mk('Delta').id, e = s.mk('Echo').id;
  s.solve(alpha, 'r1', 1, 60);            // 100 pts, 1 round, 60 s
  s.solve(b, 'r1', 1, 30);                // 100 pts, 1 round, 30 s  -> beats Alpha on time
  s.solve(c, 'r1', 1, 30); s.solve(c, 'r2', 2, 30); // 200 pts, 2 rounds -> first
  // Delta and Echo have nothing: completely level.

  const { teams } = await s.board();
  assert.deepStrictEqual(teams.map(t => [t.name, t.rank, t.score, t.rounds_cleared, t.total_time]), [
    ['Charlie', 1, 200, 2, 60],
    ['Bravo', 2, 100, 1, 30],
    ['Alpha', 3, 100, 1, 60],
    ['Delta', 4, 0, 0, 0],
    ['Echo', 4, 0, 0, 0],
  ]);
  s.close();
});

test('leaderboard is public and shows no secrets', async () => {
  const s = await setup();
  s.mk('Bravo');
  s.db.prepare("UPDATE teams SET contact_email = 'private@x.com', members = 'Secret Person'").run();
  const res = await fetch(s.base + '/api/leaderboard'); // no cookie
  assert.strictEqual(res.status, 200);
  const text = await res.text();
  for (const bad of ['seed', 'private@x.com', 'Secret Person', 'password', 'FLAG{']) assert.ok(!text.includes(bad), bad);
  s.close();
});

test('freeze: board shows the standings at the freeze moment until unfrozen', async () => {
  const s = await setup();
  const d = s.mk('Delta').id;
  assert.strictEqual((await s.adm('POST', '/freeze', { frozen: true })).status, 200);
  const frozenAt = s.clock.t;

  s.clock.t += 10;
  s.solve(d, 'r1', 1, 5, s.clock.t); // happens AFTER the freeze
  let b = await s.board();
  assert.strictEqual(b.frozen, true);
  assert.strictEqual(b.as_of, frozenAt);
  assert.strictEqual(b.teams.find(t => t.name === 'Delta').score, 0);

  // Freezing again keeps the original moment.
  s.clock.t += 5;
  await s.adm('POST', '/freeze', { frozen: true });
  assert.strictEqual((await s.board()).as_of, frozenAt);

  await s.adm('POST', '/freeze', { frozen: false });
  b = await s.board();
  assert.strictEqual(b.frozen, false);
  assert.strictEqual(b.teams.find(t => t.name === 'Delta').score, 100);
  assert.strictEqual((await s.adm('POST', '/freeze', { frozen: 'yes' })).status, 400);
  s.close();
});

test('add team: password works once, duplicates and reserved names refused, reset logs out', async () => {
  const s = await setup();
  let r = await s.adm('POST', '/teams', { name: '  Late Comers ', members: 'A, B', email: 'l@x.com' });
  assert.strictEqual(r.status, 201);
  const { team } = await r.json();
  assert.strictEqual(team.name, 'Late Comers');
  assert.strictEqual(team.password.length, 8);

  const first = await s.login('late comers', team.password); // case-insensitive
  assert.strictEqual(first.res.status, 200);

  assert.strictEqual((await s.adm('POST', '/teams', { name: 'LATE comers' })).status, 409);
  assert.strictEqual((await s.adm('POST', '/teams', { name: 'Demo' })).status, 400);
  assert.strictEqual((await s.adm('POST', '/teams', { name: '   ' })).status, 400);
  assert.strictEqual((await s.adm('POST', '/teams', { name: 'x'.repeat(41) })).status, 400);

  // Reset: old password and old session both stop working.
  const reset = await (await s.adm('POST', `/teams/${team.id}/reset-password`, {})).json();
  assert.notStrictEqual(reset.password, team.password);
  assert.strictEqual((await s.login('Late Comers', team.password)).res.status, 401);
  assert.strictEqual((await fetch(s.base + '/api/me', { headers: { cookie: first.cookie } })).status, 401);
  assert.strictEqual((await s.login('Late Comers', reset.password)).res.status, 200);
  assert.strictEqual((await s.adm('POST', '/teams/9999/reset-password', {})).status, 404);

  // The team list never contains passwords or hashes.
  const list = JSON.stringify(await (await s.adm('GET', '/teams')).json());
  assert.ok(!list.includes('password') && !list.includes('$2'));
  s.close();
});

test('a team added after Go starts its round 1 clock when it was added', async () => {
  const s = await setup();
  await s.go();
  s.clock.t += 300;
  const { team } = await (await s.adm('POST', '/teams', { name: 'Late' })).json();
  const { cookie } = await s.login('Late', team.password);
  const me = await s.me(cookie);
  assert.strictEqual(me.current_round, 1);
  assert.strictEqual(me.remaining_sec, 15 * 60);
  s.close();
});

test('force-clear: moves the team on with 0 points, only for its current round', async () => {
  const s = await setup();
  const { cookie } = await s.login();
  await s.go();
  const alpha = s.db.prepare("SELECT id FROM teams WHERE name = 'Alpha'").get().id;

  assert.strictEqual((await s.adm('POST', `/teams/${alpha}/force-clear`, { round: 2 })).status, 409);
  assert.strictEqual((await s.adm('POST', `/teams/${alpha}/force-clear`, { round: 9 })).status, 400);
  assert.strictEqual((await s.adm('POST', '/teams/9999/force-clear', { round: 1 })).status, 404);

  s.clock.t += 40;
  assert.strictEqual((await s.adm('POST', `/teams/${alpha}/force-clear`, { round: 1 })).status, 200);
  const me = await s.me(cookie);
  assert.strictEqual(me.current_round, 2);
  assert.strictEqual(me.rounds[0].state, 'cleared');
  assert.strictEqual(teamScore(s.db, me.team.id), 0);
  assert.strictEqual(s.db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE source = 'admin'").get().n, 1);

  // The admin team list shows where everyone is.
  const row = (await (await s.adm('GET', '/teams')).json()).teams.find(t => t.name === 'Alpha');
  assert.deepStrictEqual([row.status, row.current_round, row.rounds_cleared], ['running', 2, 1]);
  s.close();
});

test('settings: login can be closed, numbers are validated, points re-score immediately', async () => {
  const s = await setup();
  // login_open
  assert.strictEqual((await s.adm('POST', '/settings', { login_open: false })).status, 200);
  assert.strictEqual((await s.login()).res.status, 403);
  await s.adm('POST', '/settings', { login_open: true });
  assert.strictEqual((await s.login()).res.status, 200);

  assert.strictEqual((await s.adm('POST', '/settings', { chat_msg_limit: -1 })).status, 400);
  assert.strictEqual((await s.adm('POST', '/settings', { login_open: 'no' })).status, 400);
  await s.adm('POST', '/settings', { chat_msg_limit: 25 });
  let cfg = await (await s.adm('GET', '/settings')).json();
  assert.deepStrictEqual([cfg.login_open, cfg.chat_msg_limit], [true, 25]);

  // rounds
  assert.strictEqual((await s.adm('POST', '/rounds/1', { duration_sec: 30 })).status, 400);
  assert.strictEqual((await s.adm('POST', '/rounds/1', { duration_sec: 600 })).status, 200);
  assert.strictEqual((await s.adm('POST', '/rounds/9', { duration_sec: 600 })).status, 404);

  // challenge points: solve r1 for real, then change its points
  const { cookie } = await s.login();
  await s.go();
  const team = s.db.prepare("SELECT * FROM teams WHERE name = 'Alpha'").get();
  s.clock.t += 3;
  await s.post('/api/submit', { challenge: 'r1', flag: expectedFlag(SECRET, team.seed, 'r1') }, { cookie });
  assert.strictEqual(teamScore(s.db, (await s.me(cookie)).team.id), 100);
  assert.strictEqual((await s.adm('POST', '/challenges/r1', { points: 250, free_attempts: 3, penalty: 5 })).status, 200);
  assert.strictEqual(teamScore(s.db, (await s.me(cookie)).team.id), 250);
  assert.strictEqual((await s.adm('POST', '/challenges/r1', { points: -5, free_attempts: 3, penalty: 5 })).status, 400);
  assert.strictEqual((await s.adm('POST', '/challenges/nope', { points: 1, free_attempts: 1, penalty: 1 })).status, 404);
  cfg = await (await s.adm('GET', '/settings')).json();
  assert.strictEqual(cfg.rounds[0].duration_sec, 600);
  s.close();
});

test('delete team: needs the name, removes login, progress and leaderboard entry only', async () => {
  const s = await setup();
  const bravo = s.mk('Bravo').id;
  const { cookie } = await s.login();
  const alpha = (await s.me(cookie)).team.id;
  s.solve(alpha, 'r1', 1, 30); s.solve(bravo, 'r1', 1, 30);
  const del = (id, confirm) => s.adm('DELETE', `/teams/${id}`, { confirm });

  assert.strictEqual((await s.call('DELETE', `/api/admin/teams/${alpha}`, { confirm: 'Alpha' }, {})).status, 401);
  assert.strictEqual((await del(alpha, 'Bravo')).status, 400);
  assert.strictEqual((await del(9999, 'Alpha')).status, 404);
  assert.strictEqual((await del(alpha, 'Alpha')).status, 200);

  assert.strictEqual((await fetch(s.base + '/api/me', { headers: { cookie } })).status, 401);
  assert.strictEqual((await s.login()).res.status, 401);
  for (const table of ['sessions', 'submissions', 'round_starts'])
    assert.strictEqual(s.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE team_id = ?`).get(alpha).n, 0, table);
  assert.deepStrictEqual((await s.board()).teams.map(t => [t.name, t.score]), [['Bravo', 100]]);
  s.close();
});

test('end event: closes every round, blocks answers, needs END, works once', async () => {
  const s = await setup();
  const { cookie } = await s.login();
  assert.strictEqual((await s.adm('POST', '/end', { confirm: 'END' })).status, 409);
  await s.go();
  const team = s.db.prepare("SELECT * FROM teams WHERE name = 'Alpha'").get();
  await s.me(cookie);
  assert.strictEqual((await s.adm('POST', '/end', {})).status, 400);
  assert.strictEqual((await s.adm('POST', '/end', { confirm: 'END' })).status, 200);
  assert.strictEqual((await s.adm('POST', '/end', { confirm: 'END' })).status, 409);

  s.clock.t += 3600;
  const me = await s.me(cookie);
  assert.deepStrictEqual([me.status, me.current_round], ['finished', null]);
  assert.strictEqual(me.rounds[1].state, 'locked');
  const res = await s.post('/api/submit', { challenge: 'r1', flag: expectedFlag(SECRET, team.seed, 'r1') }, { cookie });
  assert.strictEqual(res.status, 403);
  s.close();
});

test('admin and leaderboard pages are served', async () => {
  const s = await setup();
  for (const p of ['/admin/', '/leaderboard/']) {
    const res = await fetch(s.base + p);
    assert.strictEqual(res.status, 200, p);
    assert.match(await res.text(), /<title>/);
  }
  s.close();
});