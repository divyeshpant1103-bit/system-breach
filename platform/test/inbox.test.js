const test = require('node:test');
const assert = require('node:assert');
const { start, SECRET } = require('./helpers');
const { buildInbox } = require('../server/lib/inbox');
const { teamScore } = require('../server/lib/scoring');

test('inbox: 15 mails, one human, unique admin clues, differs per team', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { mails } = buildInbox(SECRET, seed);
    assert.strictEqual(mails.length, 15);
    assert.strictEqual(mails.filter(m => m.human).length, 1);
    assert.strictEqual(new Set(mails.map(m => m.pet)).size, 15);
    assert.strictEqual(new Set(mails.map(m => m.from)).size, 15);
  }
  assert.notDeepStrictEqual(buildInbox(SECRET, 1).mails, buildInbox(SECRET, 2).mails);
});

test('round 2: no marks sent to team, hint and wrong costs counted, human mail clears it', async () => {
  const s = await start();
  try {
    const add = s.db.prepare('INSERT INTO challenges (round_no, slug, title, points) VALUES (?, ?, ?, 100)');
    add.run(1, 'r1-maze', 'Maze'); add.run(2, 'r2-phishing', 'Inbox'); add.run(3, 'r3-crack', 'Crack');
    const hint = s.db.prepare("INSERT INTO hints (challenge_id, level, text, cost) SELECT id, ?, '-', ? FROM challenges WHERE slug = 'r2-phishing'");
    hint.run(1, 10); hint.run(2, 15);
    const { cookie } = await s.login();
    await s.go();
    await s.get('/api/me', cookie);
    await s.adm('POST', '/teams/1/force-clear', {});
    if ((await s.me(cookie)).current_round === 1) {
      const { expectedFlag } = require('../server/lib/flags');
      await s.post('/api/submit', { challenge: 'r1-maze', flag: expectedFlag(SECRET, 12345, 'r1-maze') }, { cookie });
    }
    const inbox = await s.get('/api/inbox', cookie);
    assert.strictEqual(inbox.mails.length, 15);
    assert.ok(!('human' in inbox.mails[0]) && !('score' in await s.me(cookie)));
    const before = teamScore(s.db, 1);
    for (const level of [1, 2]) {
      const h = await (await s.post('/api/hint', { challenge: 'r2-phishing', level }, { cookie })).json();
      assert.ok(h.text.length > 20 && !('score' in h) && !('charged' in h));
    }
    const answer = buildInbox(SECRET, 12345).human.id;
    const ok = await (await s.post('/api/submit', { challenge: 'r2-phishing', flag: String(answer) }, { cookie })).json();
    assert.ok(ok.correct && !('score' in ok));
    assert.strictEqual(teamScore(s.db, 1) - before, 75);
    assert.strictEqual((await s.get('/api/inbox', cookie)).mails.length, 1);
  } finally { s.close(); }
});
