#!/usr/bin/env node
// Import the Google Form CSV: creates a team (random password + seed) per row
// and prints the credentials so they can be emailed.
//
// Usage:
//   node scripts/import-teams.js responses.csv [--out credentials.csv] [--dry-run]
//        [--team-col "Team Name"] [--email-col "Email Address"] [--members-col "Member names"]
//
// Safe to re-run: teams whose name already exists are skipped (their password is NOT changed).
// Late teams can also be added from the admin page.

const fs = require('fs');
const { parse } = require('csv-parse/sync');
const { openDb } = require('../server/db');
const { createTeam, TeamError } = require('../server/lib/teams');

// ---- read command-line options ----
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const file = args[0]; // the CSV path must come first
const outFile = opt('--out', 'credentials.csv');
const dryRun = args.includes('--dry-run');
const TEAM_COL = opt('--team-col', 'Team Name');
const EMAIL_COL = opt('--email-col', 'Email Address');
const MEMBERS_COL = opt('--members-col', 'Member names');

if (!file || file.startsWith('--')) {
  console.error('Usage: node scripts/import-teams.js responses.csv [--out file] [--dry-run]');
  process.exit(1);
}

const csvCell = v => `"${String(v).replace(/"/g, '""')}"`;

// ---- read the CSV ----
const rows = parse(fs.readFileSync(file, 'utf8'), { columns: true, skip_empty_lines: true, trim: true, bom: true });
if (rows.length && !(TEAM_COL in rows[0])) {
  console.error(`Column "${TEAM_COL}" not found. Columns in the file:\n  ${Object.keys(rows[0]).join('\n  ')}\nUse --team-col "<name>".`);
  process.exit(1);
}

const db = openDb(dryRun ? ':memory:' : undefined);
const created = [];
const skipped = [];

for (const r of rows) {
  const name = (r[TEAM_COL] || '').trim();
  try {
    const team = createTeam(db, { name, members: r[MEMBERS_COL], email: r[EMAIL_COL] });
    created.push({ team: team.name, password: team.password, email: r[EMAIL_COL] || '' });
  } catch (err) {
    if (err instanceof TeamError) skipped.push([name || '(blank name)', err.message]);
    else throw err;
  }
}

// ---- report ----
console.log(`\n${dryRun ? '[DRY RUN] ' : ''}Created ${created.length} team(s), skipped ${skipped.length}.\n`);
if (created.length) {
  console.log('TEAM'.padEnd(28) + 'PASSWORD'.padEnd(12) + 'EMAIL');
  for (const c of created) console.log(c.team.padEnd(28) + c.password.padEnd(12) + c.email);
}
for (const [n, why] of skipped) console.log(`skipped: ${n} (${why})`);

if (created.length && !dryRun) {
  const lines = ['team,password,email', ...created.map(c => [c.team, c.password, c.email].map(csvCell).join(','))];
  fs.writeFileSync(outFile, lines.join('\n') + '\n', { mode: 0o600 });
  console.log(`\nCredentials saved to ${outFile} (keep it private; it is gitignored).`);
}
