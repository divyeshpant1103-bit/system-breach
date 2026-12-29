// Per-team round timer.
//
// Rules (decided):
//  - Admin presses "Go" -> settings.event_started_at. Every team's round 1 starts then.
//  - Clearing a round starts the next one immediately (cleared_at).
//  - If a round's deadline passes first, it closes with no points ("timed_out")
//    and the next round's clock starts AT THE DEADLINE, not when the team next loads the page.
//  - Nothing runs in the background. Every call to getTeamState() catches the team up.

function getSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : '';
}

function setSetting(db, key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}

// team = { id, created_at }. Returns the team's full progress as a plain object.
function getTeamState(db, team, now) {
  const rounds = db.prepare('SELECT no, title, duration_sec FROM rounds ORDER BY no').all();
  const eventStart = Number(getSetting(db, 'event_started_at')) || 0;

  if (!eventStart || now < eventStart) {
    return {
      status: 'waiting',
      current_round: null,
      remaining_sec: null,
      rounds: rounds.map(r => ({ ...r, state: 'locked' })),
    };
  }

  const getRow = db.prepare('SELECT * FROM round_starts WHERE team_id = ? AND round_no = ?');
  const insert = db.prepare('INSERT INTO round_starts (team_id, round_no, started_at) VALUES (?, ?, ?)');
  const markTimeout = db.prepare('UPDATE round_starts SET timed_out = 1 WHERE team_id = ? AND round_no = ?');

  // After "End event" the clock stops there: no later round opens and nothing is left running.
  const eventEnd = Number(getSetting(db, 'event_ended_at')) || 0;
  if (eventEnd) now = Math.min(now, eventEnd);

  // Catch the team up: close finished rounds and open the next ones.
  db.transaction(() => {
    // A team added late (after Go) starts when it was created.
    if (!getRow.get(team.id, 1)) insert.run(team.id, 1, Math.max(eventStart, team.created_at));

    for (let i = 0; i < rounds.length; i++) {
      const r = rounds[i];
      const row = getRow.get(team.id, r.no);
      if (!row) break;

      const deadline = row.started_at + r.duration_sec;
      let timedOut = row.timed_out;
      if (row.cleared_at == null && !timedOut && now >= deadline) {
        markTimeout.run(team.id, r.no);
        timedOut = 1;
      }

      const endedAt = row.cleared_at != null ? row.cleared_at : timedOut ? deadline : null;
      if (endedAt == null) break; // this round is still running

      const next = rounds[i + 1];
      if (next && !getRow.get(team.id, next.no)) insert.run(team.id, next.no, endedAt);
    }
  })();

  // Describe where the team is now.
  const rows = new Map(
    db.prepare('SELECT * FROM round_starts WHERE team_id = ?').all(team.id).map(r => [r.round_no, r])
  );
  let current = null;
  const out = rounds.map(r => {
    const row = rows.get(r.no);
    if (!row) return { ...r, state: 'locked' };
    const deadline = row.started_at + r.duration_sec;
    const state = row.cleared_at != null ? 'cleared' : row.timed_out ? 'timed_out' : 'running';
    if (state === 'running' && !current) current = { no: r.no, deadline };
    return { ...r, state, started_at: row.started_at, deadline, cleared_at: row.cleared_at };
  });

  if (eventEnd) current = null;

  return {
    status: current ? 'running' : 'finished',
    current_round: current ? current.no : null,
    remaining_sec: current ? Math.max(0, current.deadline - now) : null,
    rounds: out,
  };
}

// Mark a round cleared (step 4 calls this after the last flag in the round is correct).
// Returns false if the round was not running or its deadline already passed.
function clearRound(db, team, roundNo, now) {
  getTeamState(db, team, now); // apply any pending timeouts first
  const round = db.prepare('SELECT duration_sec FROM rounds WHERE no = ?').get(roundNo);
  const res = db.prepare(
    `UPDATE round_starts SET cleared_at = ?
      WHERE team_id = ? AND round_no = ? AND cleared_at IS NULL AND timed_out = 0
        AND started_at + ? > ?`
  ).run(now, team.id, roundNo, round.duration_sec, now);
  if (res.changes === 0) return false;
  getTeamState(db, team, now); // opens the next round
  return true;
}

module.exports = { getTeamState, clearRound, getSetting, setSetting };