const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDb } = require('../server/db');
const { backupNow } = require('../server/lib/backup');

test('backup: the copy opens with the same data, and only the newest are kept', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-backup-'));
  const db = openDb(path.join(dir, 'live.db'));
  db.prepare("INSERT INTO teams (name, password_hash, seed) VALUES ('Alpha', 'x', 1)").run();
  const out = path.join(dir, 'backups');
  let last;
  for (let i = 0; i < 4; i++) {
    last = await backupNow(db, out, 2);
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.strictEqual(fs.readdirSync(out).filter((f) => f.endsWith('.db')).length, 2);
  const copy = openDb(last);
  assert.strictEqual(copy.prepare('SELECT name FROM teams').get().name, 'Alpha');
  copy.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
