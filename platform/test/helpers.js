// Shared test setup: a fresh in-memory server on a random port with a fake clock.
const bcrypt = require('bcryptjs');
const { openDb } = require('../server/db');
const { createApp } = require('../server/index');

const PW = 'pw123456';
const ADMIN = 'admin-secret-1';
const SECRET = 'test-flag-secret-0123456789';

async function start() {
  const db = openDb(':memory:');
  const clock = { t: Math.floor(Date.now() / 1000) + 1000 };
  db.prepare('INSERT INTO teams (name, password_hash, seed, created_at) VALUES (?, ?, ?, ?)')
    .run('Alpha', bcrypt.hashSync(PW, 4), 12345, clock.t - 100);
  const app = createApp(db, { now: () => clock.t, adminPassword: ADMIN, flagSecret: SECRET });
  const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const call = (method, url, body, headers = {}) =>
    fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const post = (url, body, headers) => call('POST', url, body || {}, headers);
  const login = async (team = 'Alpha', password = PW) => {
    const res = await post('/api/login', { team, password });
    const cookie = (res.headers.getSetCookie()[0] || '').split(';')[0];
    return { res, cookie };
  };
  const me = async cookie => (await fetch(base + '/api/me', { headers: { cookie } })).json();
  const get = async (url, cookie) => (await fetch(base + url, { headers: { cookie } })).json();
  const go = () => post('/api/admin/go', {}, { 'x-admin-key': ADMIN });
  // Admin call with the right key: adm('POST', '/teams', {...}) -> Response
  const adm = (method, url, body) => call(method, '/api/admin' + url, body, { 'x-admin-key': ADMIN });
  return { db, clock, base, call, post, login, me, get, go, adm, close: () => server.close() };
}

module.exports = { start, PW, ADMIN, SECRET };
