const test = require('node:test');
const assert = require('node:assert');
const { start, SECRET } = require('./helpers');
const { buildInbox } = require('../server/lib/inbox');
const { buildPhone, marks } = require('../server/lib/phone');

test('phone: matches the round 2 mail, 30 teams get different passwords', () => {
  const all = new Set();
  for (let id = 1; id <= 30; id++) {
    const seed = id * 7919;
    const { pet, hostelRoom } = buildInbox(SECRET, seed, id).adminProfile;
    const { apps, password } = buildPhone(SECRET, seed, id);
    const text = JSON.stringify(apps);
    assert.ok(text.includes(pet.toUpperCase()) && text.includes(`Room ${hostelRoom}.`));
    assert.ok(!text.includes(password));
    all.add(password);
  }
  assert.strictEqual(all.size, 30);
  assert.deepStrictEqual(marks('aab', 'aba'), ['g', 'a', 'a']);
});

test('phone: round 3 opens, a right guess clears it and the word stays in round 4', async () => {
  const s = await start();
  try {
    const add = s.db.prepare('INSERT INTO challenges (round_no, slug, title, points) VALUES (?, ?, ?, 100)');
    add.run(1, 'r1-maze', 'Maze'); add.run(2, 'r2-phishing', 'Inbox'); add.run(3, 'r3-crack', 'Crack');
    const { cookie } = await s.login();
    await s.go();
    await s.me(cookie);
    const { expectedFlag } = require('../server/lib/flags');
    await s.post('/api/submit', { challenge: 'r1-maze', flag: expectedFlag(SECRET, 12345, 'r1-maze') }, { cookie });
    await s.post('/api/submit', { challenge: 'r2-phishing', flag: String(buildInbox(SECRET, 12345, 1).human.id) }, { cookie });
    assert.strictEqual((await s.me(cookie)).current_round, 3);
    const phone = await s.get('/api/phone', cookie);
    const { password } = buildPhone(SECRET, 12345, 1);
    assert.strictEqual(phone.length, password.length);
    const ok = await (await s.post('/api/phone', { guess: password }, { cookie })).json();
    assert.ok(ok.correct && ok.word);
    assert.strictEqual((await s.me(cookie)).current_round, 4);
    assert.strictEqual((await s.get('/api/phone', cookie)).word, ok.word);
  } finally { s.close(); }
});
