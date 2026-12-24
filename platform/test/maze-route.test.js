const test = require('node:test');
const assert = require('node:assert');
const { start, SECRET } = require('./helpers');
const { expectedFlag } = require('../server/lib/flags');

test('maze: needs login, sends only QR images, and its real flag clears round 1', async () => {
  const s = await start();
  try {
    s.db.prepare("INSERT INTO challenges (round_no, slug, title, points) VALUES (1, 'r1-maze', 'Maze', 100)").run();
    assert.strictEqual((await s.call('GET', '/api/maze')).status, 401);

    const { cookie } = await s.login();
    assert.strictEqual((await s.call('GET', '/api/maze', undefined, { cookie })).status, 403);

    await s.go();
    const res = await s.call('GET', '/api/maze', undefined, { cookie });
    assert.strictEqual(res.status, 200);
    const body = await res.text();
    assert.ok(!body.includes('FLAG{') && !body.includes('Next clue'));
    assert.strictEqual(JSON.parse(body).rooms.length, 16);

    const flag = expectedFlag(SECRET, 12345, 'r1-maze');
    const sub = await (await s.post('/api/submit', { challenge: 'r1-maze', flag }, { cookie })).json();
    assert.ok(sub.correct && sub.round_cleared);
    assert.strictEqual((await s.call('GET', '/api/maze', undefined, { cookie })).status, 403);
  } finally {
    s.close();
  }
});
