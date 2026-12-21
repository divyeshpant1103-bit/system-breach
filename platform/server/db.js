// Opens the SQLite file, applies settings, and makes sure the tables exist.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'event.db');

function openDb(file = DB_PATH) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');   // readers don't block the writer
  db.pragma('busy_timeout = 5000');  // wait up to 5 s instead of failing with "database is locked"
  db.pragma('foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')); // safe to re-run
  return db;
}

module.exports = { openDb, DB_PATH };
