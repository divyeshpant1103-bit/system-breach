#!/usr/bin/env node
// Creates the four challenges (one per round) if they don't exist yet.
// POINTS ARE PLACEHOLDERS (100 each): final points per round are not decided yet.
// Change a value here and re-run with --update, or edit it in the database.
//
//   node scripts/seed-challenges.js            add missing challenges
//   node scripts/seed-challenges.js --update   also overwrite points/attempt rules of existing ones

const { openDb } = require('../server/db');

const CHALLENGES = [
  { round_no: 1, slug: 'r1-maze',     title: 'QR maze: find the exit',     points: 100, free_attempts: 3, penalty: 5 },
  { round_no: 2, slug: 'r2-phishing', title: 'Phishing inbox',             points: 100, free_attempts: 3, penalty: 5 },
  { round_no: 3, slug: 'r3-crack',    title: 'Password cracking',          points: 100, free_attempts: 3, penalty: 5 },
  { round_no: 4, slug: 'r4-guard',    title: 'Talk to the guard',          points: 100, free_attempts: 3, penalty: 5 },
];

const update = process.argv.includes('--update');
const db = openDb();
const exists = db.prepare('SELECT id FROM challenges WHERE slug = ?');
const insert = db.prepare(
  'INSERT INTO challenges (round_no, slug, title, points, free_attempts, penalty) VALUES (@round_no, @slug, @title, @points, @free_attempts, @penalty)'
);
const upd = db.prepare(
  'UPDATE challenges SET round_no=@round_no, title=@title, points=@points, free_attempts=@free_attempts, penalty=@penalty WHERE slug=@slug'
);

for (const c of CHALLENGES) {
  if (!exists.get(c.slug)) { insert.run(c); console.log('added  ', c.slug); }
  else if (update) { upd.run(c); console.log('updated', c.slug); }
  else console.log('exists ', c.slug);
}

// Round 2 hints: 10 then 15 marks. Their text is built per team in server/lib/inbox.js.
const addHint = db.prepare(
  `INSERT INTO hints (challenge_id, level, text, cost) SELECT id, ?, 'per team', ? FROM challenges WHERE slug = 'r2-phishing'
   ON CONFLICT (challenge_id, level) DO UPDATE SET cost = excluded.cost`
);
addHint.run(1, 10);
addHint.run(2, 15);

// Round 3 hints. Their cost still counts in the score, but the screen never shows it.
const r3Hint = db.prepare(
  `INSERT INTO hints (challenge_id, level, text, cost) SELECT id, ?, ?, ? FROM challenges WHERE slug = 'r3-crack'
   ON CONFLICT (challenge_id, level) DO UPDATE SET text = excluded.text, cost = excluded.cost`
);
r3Hint.run(1, 'Where did NULL live before, and where now? Which pet is really NULL\'s?', 10);
r3Hint.run(2, 'Build the new password like the old one, then apply any change NULL mentions in the chats.', 15);
