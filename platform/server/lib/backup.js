// Copies the database to data/backups/ every few minutes while the server runs.
// Uses SQLite's online backup, so it is safe while teams are playing.
const fs = require('fs');
const path = require('path');

async function backupNow(db, dir, keep = 100) {
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `event-${stamp}.db`);
  await db.backup(file + '.part');
  fs.renameSync(file + '.part', file); // a half-written copy never looks like a backup
  const old = fs.readdirSync(dir).filter((f) => /^event-.*\.db$/.test(f)).sort().slice(0, -keep);
  for (const f of old) fs.unlinkSync(path.join(dir, f));
  return file;
}

function startBackups(db, { dir, everyMin = 3, keep = 100 }) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try { await backupNow(db, dir, keep); }
    catch (err) { console.error('BACKUP FAILED:', err.message); }
    busy = false;
  };
  run(); // one at start-up
  const timer = setInterval(run, everyMin * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { backupNow, startBackups };
