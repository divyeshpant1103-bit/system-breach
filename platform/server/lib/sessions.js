// Login sessions. The browser gets a random token in an HttpOnly cookie;
// the database only stores a SHA-256 hash of it, so a leaked DB can't be replayed.
const crypto = require('crypto');

const COOKIE = 'hs_sid';
const TTL_SEC = 8 * 60 * 60; // longer than the whole event

const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function readToken(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return null;
}

function createSession(db, teamId, now) {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now); // tidy up old ones
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, team_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha(token), teamId, now, now + TTL_SEC);
  return token;
}

// Returns the team row for this request's cookie, or null.
function getSessionTeam(db, req, now) {
  const token = readToken(req);
  if (!token) return null;
  return db.prepare(
    `SELECT t.id, t.name, t.created_at, t.seed
       FROM sessions s JOIN teams t ON t.id = s.team_id
      WHERE s.token_hash = ? AND s.expires_at > ?`
  ).get(sha(token), now) || null;
}

function deleteSession(db, req) {
  const token = readToken(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
}

function cookieHeader(token) {
  // No "Secure" flag: the event runs over plain http on a LAN.
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${TTL_SEC}`;
}
const clearCookieHeader = () => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;

module.exports = { createSession, getSessionTeam, deleteSession, cookieHeader, clearCookieHeader };
