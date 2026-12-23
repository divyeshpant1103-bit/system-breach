// Creating teams and resetting passwords. Used by scripts/import-teams.js and the admin page.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

// No 0/O/1/l/I so passwords are easy to read out loud and type.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makePassword(len = 8) {
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}
const makeSeed = () => crypto.randomInt(1, 2 ** 32); // 32-bit, never 0

class TeamError extends Error {
  constructor(code, message) { super(message); this.code = code; } // code: INVALID | DUPLICATE
}

function validateTeamName(name) {
  if (typeof name !== 'string' || !name.trim()) return 'Team name is required';
  const n = name.trim();
  if (n.length > 40) return 'Team name is too long (max 40 characters)';
  if (/[\u0000-\u001f\u007f]/.test(n)) return 'Team name has invalid characters';
  if (n.toLowerCase() === 'demo') return 'That name is reserved';
  return null;
}

const cleanText = v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);

// Returns { id, name, password }. The password exists only in this return value (the DB keeps a hash).
function createTeam(db, { name, members, email }, { now = Math.floor(Date.now() / 1000), cost = 10 } = {}) {
  const problem = validateTeamName(name);
  if (problem) throw new TeamError('INVALID', problem);
  const n = name.trim();
  // teams.name is COLLATE NOCASE, so this also catches "alpha" vs "Alpha".
  if (db.prepare('SELECT 1 FROM teams WHERE name = ?').get(n))
    throw new TeamError('DUPLICATE', 'A team with that name already exists');

  const password = makePassword();
  const info = db.prepare(
    'INSERT INTO teams (name, password_hash, seed, members, contact_email, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(n, bcrypt.hashSync(password, cost), makeSeed(), cleanText(members), cleanText(email), now);
  return { id: Number(info.lastInsertRowid), name: n, password };
}

// New random password; logs the team out everywhere. Returns the password, or null if no such team.
function resetPassword(db, teamId, { cost = 10 } = {}) {
  const password = makePassword();
  const res = db.prepare('UPDATE teams SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, cost), teamId);
  if (res.changes === 0) return null;
  db.prepare('DELETE FROM sessions WHERE team_id = ?').run(teamId);
  return password;
}

module.exports = { createTeam, resetPassword, validateTeamName, TeamError, makePassword, makeSeed };
