// Organiser answer key (private!): node --env-file=.env scripts/show-inbox.js ["Team Name"]
const { openDb } = require('../server/db');
const { buildInbox } = require('../server/lib/inbox');

const db = openDb();
const name = process.argv[2];
const teams = name ? db.prepare('SELECT name, seed FROM teams WHERE name = ?').all(name) : db.prepare('SELECT name, seed FROM teams ORDER BY name').all();
for (const t of teams) {
  const { human, adminProfile } = buildInbox(process.env.FLAG_SECRET, t.seed);
  console.log(`${t.name}: mail ${human.id} "${human.subject}" from ${human.from} | pet ${adminProfile.pet}, room ${adminProfile.hostelRoom}`);
}
