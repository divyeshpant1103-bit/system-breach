// Run once from platform/:  node scripts/add-backups.js
const fs = require('fs');
const file = 'server/index.js';
let s = fs.readFileSync(file, 'utf8');
if (s.includes('startBackups')) {
  console.log('Backups are already added. Nothing changed.');
} else {
  const edits = [
    ["const { openDb } = require('./db');", "const { openDb, DB_PATH } = require('./db');\nconst { startBackups } = require('./lib/backup');"],
    ['  const db = openDb();\n', "  const db = openDb();\n  const backupDir = path.join(path.dirname(process.env.DB_PATH || DB_PATH), 'backups');\n  startBackups(db, { dir: backupDir, everyMin: Number(process.env.BACKUP_MINUTES) || 3 });\n"],
  ];
  for (const [find, put] of edits) {
    if (!s.includes(find)) { console.error('Could not find this line in server/index.js, so nothing was changed:\n' + find); process.exit(1); }
    s = s.replace(find, () => put);
  }
  fs.writeFileSync(file, s);
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  if (!pkg.scripts.test.includes('backup.test.js')) pkg.scripts.test += ' test/backup.test.js';
  fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
  console.log('Done. Restart the server to start backups.');
}
