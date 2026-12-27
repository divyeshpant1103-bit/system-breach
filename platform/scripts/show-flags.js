#!/usr/bin/env node
// Prints the correct flag of every challenge for one team (or all teams). For organisers only:
// use it to test the platform, or to check a team's claim. Keep the output private.
//
//   node --env-file=.env scripts/show-flags.js "Alpha Squad"
//   node --env-file=.env scripts/show-flags.js --all          (CSV: team,challenge,flag)

const { openDb } = require('../server/db');
const { expectedFlag } = require('../server/lib/flags');
const { buildLocks } = require('../server/lib/defuse');

const secret = process.env.FLAG_SECRET || '';
if (secret.length < 16) {
  console.error('FLAG_SECRET is missing. Run with:  node --env-file=.env scripts/show-flags.js "<team>"');
  process.exit(1);
}
const arg = process.argv[2];
if (!arg) { console.error('Usage: scripts/show-flags.js "<team name>" | --all'); process.exit(1); }

const db = openDb();
const teams = arg === '--all'
  ? db.prepare('SELECT * FROM teams ORDER BY id').all()
  : db.prepare('SELECT * FROM teams WHERE name = ?').all(arg);
if (!teams.length) { console.error(`No team named "${arg}"`); process.exit(1); }

const challenges = db.prepare('SELECT * FROM challenges ORDER BY round_no, id').all();
if (arg === '--all') console.log('team,challenge,flag');
for (const t of teams) {
  // Round 4 lock answers. Round 3 must show the "word" answer inside the admin account.
  for (const l of buildLocks(secret, t.seed)) {
    console.log(arg === '--all' ? `"${t.name.replace(/"/g, '""')}",r4-${l.id},${l.answer}` : `${('lock ' + l.id).padEnd(14)} ${l.answer}`);
  }
  for (const c of challenges) {
    const flag = c.flag_type === 'static' ? c.static_flag : expectedFlag(secret, t.seed, c.slug);
    console.log(arg === '--all' ? `"${t.name.replace(/"/g, '""')}",${c.slug},${flag}` : `${c.slug.padEnd(14)} ${flag}`);
  }
}
