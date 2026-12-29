#!/usr/bin/env node
// Puts the event back to "not started". Keeps teams, passwords, challenges and settings.
// Wipes all progress: answers, round clocks, hints used, chat and opened locks.
//   node scripts/reset-event.js --yes
const path = require('path');
const { openDb, DB_PATH } = require('../server/db');

if (!process.argv.includes('--yes')) {
  console.log('This wipes ALL progress. Run again with --yes to confirm.');
  process.exit(1);
}

(async () => {
  const db = openDb();
  const backup = path.join(path.dirname(DB_PATH), `before-reset-${Date.now()}.db`);
  await db.backup(backup);
  db.transaction(() => {
    for (const table of ['submissions', 'round_starts', 'hint_uses', 'chat_log', 'lock_opens'])
      db.prepare(`DELETE FROM ${table}`).run();
    db.prepare("DELETE FROM settings WHERE key IN ('event_started_at', 'event_ended_at', 'leaderboard_frozen_at')").run();
  })();
  db.close();
  console.log('Event reset. Backup saved to ' + backup);
})();