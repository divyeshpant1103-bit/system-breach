// Round 1: the short maze. 16 rooms, 4 chains of 4 rooms each.
// Only the chain that starts at the on-screen riddle ends in the real flag.
// Same seed + secret always gives the same maze, so nothing needs to be stored.
const crypto = require('crypto');

const STEPS = 4;

// [room name, riddle that points to it]  Edit the wording here.
const ROOMS = [
  ['Server Room',    'Machines hum here day and night, and never sleep.'],
  ['Mail Room',      'Letters arrive here, but no postman walks in.'],
  ['Password Vault', 'I keep the words that open every door.'],
  ['Firewall',       'I am a wall that stops strangers, not flames.'],
  ['Library',        'Thousands of stories wait here in silence.'],
  ['Camera Room',    'I watch everyone and never blink.'],
  ['Control Room',   'One button here can switch everything off.'],
  ['Network Hub',    'Every cable in the building meets inside me.'],
  ['Backup Store',   'I keep copies of what others have lost.'],
  ['Trash Bin',      'Unwanted files come here to wait for the end.'],
  ['Clock Tower',    'I count every second you waste.'],
  ['Printer Bay',    'I turn screens into paper, and jam when you hurry.'],
  ['Battery Room',   'When the power fails, I keep NULL awake.'],
  ['Code Lab',       'Bugs are born here, and sometimes fixed.'],
  ['Chat Room',      'Many voices, but not a single mouth.'],
  ['Night Archive',  'Old logs sleep here with the lights off.'],
];

// Repeatable random numbers from the seed.
function makeRandom(key) {
  let n = 0, buf = Buffer.alloc(0);
  return (max) => {
    if (buf.length < 4) buf = crypto.createHmac('sha256', key).update(String(n++)).digest();
    const v = buf.readUInt32BE(0);
    buf = buf.subarray(4);
    return v % max;
  };
}

function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// A fake flag with the same shape as the real one.
function fakeFlag(real, random) {
  const m = real.match(/^([^{]*\{)(.*)(\})$/);
  if (!m) throw new Error('flag must look like FLAG{...}');
  const hex = /^[0-9a-f_-]+$/.test(m[2]);
  const pick = (set) => set[random(set.length)];
  const body = m[2].replace(/[A-Za-z0-9]/g, (c) => {
    if (hex) return pick('0123456789abcdef');
    if (/[0-9]/.test(c)) return pick('0123456789');
    return pick(/[a-z]/.test(c) ? 'abcdefghijklmnopqrstuvwxyz' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  });
  return m[1] + body + m[3];
}

/**
 * Returns { start, rooms }.
 *   start: the riddle to show on the team's screen
 *   rooms: 16 x { name, content } in screen order. `content` goes inside the QR code.
 * NEVER send `content` to the browser as text; send only the QR image.
 */
function buildMaze({ seed, secret, flag }) {
  if (seed === undefined || seed === null || !secret || !flag) throw new Error('seed, secret and flag are required');
  const random = makeRandom(crypto.createHmac('sha256', secret).update('maze:' + seed).digest());

  const order = shuffle(ROOMS.map((_, i) => i), random);
  const content = new Array(ROOMS.length);
  const used = new Set([flag]);
  let start = '';

  for (let c = 0; c < ROOMS.length / STEPS; c++) {
    const chain = order.slice(c * STEPS, (c + 1) * STEPS);
    if (c === 0) start = ROOMS[chain[0]][1];
    for (let i = 0; i < STEPS - 1; i++) content[chain[i]] = 'Next clue: ' + ROOMS[chain[i + 1]][1];
    let end = flag;
    if (c > 0) {
      do end = fakeFlag(flag, random); while (used.has(end));
      used.add(end);
    }
    content[chain[STEPS - 1]] = end;
  }

  // The screen order is shuffled again so a chain is not sitting side by side.
  const rooms = shuffle(ROOMS.map(([name], i) => ({ name, content: content[i] })), random);
  return { start, rooms };
}

// The QR image for one room, as an SVG string.
function qrSvg(text) {
  return require('qrcode').toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
}

module.exports = { buildMaze, qrSvg, ROOMS, STEPS };
