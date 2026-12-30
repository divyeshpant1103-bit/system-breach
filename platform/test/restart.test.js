const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { openDb } = require('../server/db');
const { createApp } = require('../server');
const { createTeam } = require('../server/lib/teams');

test('start, end, start again: clocks reset and the old run is saved', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-'));
  const db = openDb(path.join(dir, 'event.db'));
  let clock = 1000;
  const app = createApp(db, { now: () => clock, adminPassword: 'adminpass1', flagSecret: 'x'.repeat(32) });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (url, body, headers = { 'x-admin-key': 'adminpass1' }) => {
    const r = await fetch(base + url, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    });
    return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie') };
  };
  try {
    const team = createTeam(db, { name: 'Alpha' }, { now: 1, cost: 4 });
    const login = await call('/login', { team: 'Alpha', password: team.password }, {});
    const me = async () => (await call('/me', null, { cookie: login.cookie.split(';')[0] })).data;

    assert.strictEqual((await call('/admin/go', {})).status, 200);
    assert.strictEqual((await call('/admin/go', {})).status, 409);
    clock = 1600;
    assert.strictEqual((await me()).remaining_sec, 300);
    await call('/admin/end', { confirm: 'END' });
    assert.strictEqual((await me()).status, 'finished');

    clock = 5000;
    const again = await call('/admin/go', {});
    assert.strictEqual(again.status, 200);
    const now = await me(); // same login still works
    assert.strictEqual(now.status, 'running');
    assert.strictEqual(now.current_round, 1);
    assert.strictEqual(now.remaining_sec, 900);
    assert.strictEqual(now.run, 2);

    const saved = new Database(path.join(dir, 'runs', again.data.backup), { readonly: true });
    assert.strictEqual(saved.prepare('SELECT started_at FROM round_starts').get().started_at, 1000);
    saved.close();
  } finally {
    server.close();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
