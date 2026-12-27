const { teamScore } = require('../server/lib/scoring');
const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const { clearRound } = require('../server/lib/timer');
const { expectedFlag } = require('../server/lib/flags');
const { start, PW, SECRET } = require('./helpers');

// Server with the four challenges (100 pts each) already in place, event started, team logged in.
async function setup() {
  const s = await start();
  const ins = s.db.prepare('INSERT INTO challenges (round_no, slug, title, points) VALUES (?, ?, ?, 100)');
  ins.run(1, 'r1', 'Maze'); ins.run(2, 'r2', 'Phish'); ins.run(3, 'r3a', 'Crack A'); ins.run(3, 'r3b', 'Crack B'); ins.run(4, 'r4', 'Guard');
  s.db.prepare('INSERT INTO hints (challenge_id, level, text, cost) SELECT id, 1, ?, 10 FROM challenges WHERE slug = ?').run('First hint', 'r1');
  s.db.prepare('INSERT INTO hints (challenge_id, level, text, cost) SELECT id, 2, ?, 20 FROM challenges WHERE slug = ?').run('Second hint', 'r1');
  const { cookie } = await s.login();
  await s.go();
  const team = s.db.prepare('SELECT * FROM teams').get();
  const submit = (challenge, flag) => s.post('/api/submit', { challenge, flag }, { cookie });
  const flagOf = slug => expectedFlag(SECRET, team.seed, slug);
  // Wrong guesses need >= 2 s between them (cooldown), so move the clock each time.
  const wrong = async slug => { s.clock.t += 3; return (await submit(slug, 'FLAG{nope}')).json(); };
  return { ...s, cookie, team, submit, flagOf, wrong };
}

test('wrong answers: 3 free, then -5 each; correct answer scores and clears the round', async () => {
  const s = await setup();
  let r;
  for (let i = 1; i <= 3; i++) {
    r = await s.wrong('r1');
    assert.deepStrictEqual([r.correct, r.wrong_attempts, r.costs_marks, teamScore(s.db, s.team.id)], [false, i, false, 0]);
  }
  assert.strictEqual(r.free_attempts_left, 0);
  r = await s.wrong('r1'); assert.deepStrictEqual([r.costs_marks, teamScore(s.db, s.team.id)], [true, 0]);
  r = await s.wrong('r1'); assert.deepStrictEqual([r.costs_marks, teamScore(s.db, s.team.id)], [true, 0]);

  s.clock.t += 3;
  const ok = await (await s.submit('r1', s.flagOf('r1'))).json();
  assert.deepStrictEqual([ok.correct, ok.round_cleared, teamScore(s.db, s.team.id)], [true, true, 90]);

  const me = await s.me(s.cookie);
  assert.strictEqual(me.current_round, 2);
  assert.strictEqual(teamScore(s.db, s.team.id), 90);
  s.close();
});

test('rules: closed rounds, double solve, cooldown, other team\'s flag, bad input', async () => {
  const s = await setup();
  // Round 2 is not open yet.
  assert.strictEqual((await s.submit('r2', s.flagOf('r2'))).status, 403);
  assert.strictEqual((await s.submit('nope', 'FLAG{x}')).status, 404);
  assert.strictEqual((await s.post('/api/submit', { challenge: 'r1' }, { cookie: s.cookie })).status, 400);
  assert.strictEqual((await s.submit('r1', 'x'.repeat(201))).status, 400);
  assert.strictEqual((await s.post('/api/submit', { challenge: 'r1', flag: 'FLAG{a}' })).status, 401); // no cookie

  // Cooldown: second wrong answer in the same second is refused and NOT counted.
  s.clock.t += 3;
  assert.strictEqual((await s.submit('r1', 'FLAG{a}')).status, 200);
  const fast = await s.submit('r1', 'FLAG{b}');
  assert.strictEqual(fast.status, 429);
  assert.ok(Number(fast.headers.get('retry-after')) >= 1);
  assert.strictEqual((await s.get('/api/challenges', s.cookie)).challenges[0].wrong_attempts, 1);

  // Another team's flag is wrong for this team.
  s.clock.t += 3;
  const other = expectedFlag(SECRET, s.team.seed + 1, 'r1');
  assert.strictEqual((await (await s.submit('r1', other)).json()).correct, false);

  // Solve, then solving again is refused.
  s.clock.t += 3;
  assert.strictEqual((await (await s.submit('r1', s.flagOf('r1'))).json()).correct, true);
  assert.strictEqual((await s.submit('r1', s.flagOf('r1'))).status, 403); // round 1 closed now
  s.close();
});

test('a round with two challenges clears only when both are solved', async () => {
  const s = await setup();
  const t0 = s.clock.t;
  clearRound(s.db, s.team, 1, t0 + 10);
  clearRound(s.db, s.team, 2, t0 + 20);
  s.clock.t = t0 + 30;
  assert.strictEqual((await s.me(s.cookie)).current_round, 3);

  const a = await (await s.submit('r3a', s.flagOf('r3a'))).json();
  assert.deepStrictEqual([a.correct, a.round_cleared], [true, false]);
  assert.strictEqual((await s.submit('r3a', s.flagOf('r3a'))).status, 409);
  const b = await (await s.submit('r3b', s.flagOf('r3b'))).json();
  assert.deepStrictEqual([b.correct, b.round_cleared], [true, true]);
  assert.strictEqual((await s.me(s.cookie)).current_round, 4);
  s.close();
});

test('after the deadline the round is closed and submissions are refused', async () => {
  const s = await setup();
  s.clock.t += 15 * 60 + 1;
  assert.strictEqual((await s.submit('r1', s.flagOf('r1'))).status, 403);
  const me = await s.me(s.cookie);
  assert.strictEqual(me.rounds[0].state, 'timed_out');
  assert.strictEqual(me.current_round, 2);
  assert.strictEqual(teamScore(s.db, me.team.id), 0);
  s.close();
});

test('hints: in order, cost points, text hidden until bought, buying twice is free', async () => {
  const s = await setup();
  let list = await s.get('/api/challenges', s.cookie);
  const h = list.challenges[0].hints;
  assert.deepStrictEqual(h.map(x => [x.level, x.cost, x.bought, x.text]), [[1, undefined, false, undefined], [2, undefined, false, undefined]]);

  const hint = lvl => s.post('/api/hint', { challenge: 'r1', level: lvl }, { cookie: s.cookie });
  assert.strictEqual((await hint(2)).status, 400); // must buy level 1 first
  let r = await (await hint(1)).json();
  assert.deepStrictEqual([r.text, teamScore(s.db, s.team.id)], ['First hint', 0]);
  r = await (await hint(1)).json();
  assert.deepStrictEqual([r.text, teamScore(s.db, s.team.id)], ['First hint', 0]);

  list = await s.get('/api/challenges', s.cookie);
  assert.strictEqual(list.challenges[0].hints[0].text, 'First hint');
  assert.strictEqual(list.challenges[0].hints[1].text, undefined);

  s.clock.t += 3;
  const ok = await (await s.submit('r1', s.flagOf('r1'))).json();
  assert.strictEqual(teamScore(s.db, s.team.id), 90); // 100 - 10 hint
  s.close();
});

test('static flags work, and a flag is never shown by any endpoint', async () => {
  const s = await setup();
  s.db.prepare("UPDATE challenges SET flag_type='static', static_flag='FLAG{shared-one}' WHERE slug='r1'").run();
  const list = JSON.stringify(await s.get('/api/challenges', s.cookie));
  assert.ok(!list.includes('FLAG{'));
  s.clock.t += 3;
  assert.strictEqual((await (await s.submit('r1', 'FLAG{shared-one}')).json()).correct, true);
  s.close();
});

test('flags are per team and deterministic', () => {
  assert.strictEqual(expectedFlag(SECRET, 1, 'r1'), expectedFlag(SECRET, 1, 'r1'));
  assert.notStrictEqual(expectedFlag(SECRET, 1, 'r1'), expectedFlag(SECRET, 2, 'r1'));
  assert.notStrictEqual(expectedFlag(SECRET, 1, 'r1'), expectedFlag(SECRET, 1, 'r2'));
  assert.notStrictEqual(expectedFlag(SECRET, 1, 'r1'), expectedFlag('another-secret-0123456', 1, 'r1'));
  assert.match(expectedFlag(SECRET, 1, 'r1'), /^FLAG\{[0-9a-f]{16}\}$/);
});
