// Round 3 "the phone NULL forgot": built from the team's seed and id. Nothing is stored.
const crypto = require('crypto');
const { buildInbox, PETS, ADMIN_ROOMS } = require('./inbox');

const rev = v => [...String(v)].reverse().join('');
const half = v => v.slice(0, Math.ceil(v.length / 2));

// make() builds both the old and the new password. oldMake differs only where NULL changed habits.
const PATTERNS = [
  { make: (pet, room) => `${pet}#${rev(room)}`, chat: 'I never type my room the right way round.' },
  { make: (pet, room) => `${room}#${pet}`, chat: 'Home comes first, then my pet.' },
  { make: (pet, room) => `${half(pet)}#${room}`, chat: 'My pet only gets half a mention.' },
  { make: (pet, room) => `${rev(room)}${pet}${room}`, chat: 'I like my door from both sides.' },
  { make: (pet, room) => `${room}${half(pet)}`, oldMake: (pet, room) => `${room}#${pet}`,
    chat: 'From now on my pet only gets half a mention. And that # symbol? Deleted.' },
];

function buildPhone(secret, seed, teamId) {
  let n = 0;
  const pick = list => list[crypto.createHmac('sha256', secret).update(`${seed}:phone:${n++}`).digest().readUInt32BE(0) % list.length];
  const { pet, hostelRoom: room } = buildInbox(secret, seed, teamId).adminProfile;
  const oldPet = pick(PETS.filter(p => p !== pet));
  const cafePet = pick(PETS.filter(p => p !== pet && p !== oldPet));
  const oldRoom = pick(ADMIN_ROOMS.filter(r => r !== room));
  const friendRoom = pick(ADMIN_ROOMS.filter(r => r !== room && r !== oldRoom));
  const pattern = PATTERNS[(teamId - 1) % PATTERNS.length];
  const password = pattern.make(pet, room);
  const oldPassword = (pattern.oldMake || pattern.make)(oldPet, oldRoom);
  const apps = [
    { name: 'Gallery', items: [`[Photo] A cat bed with ${pet.toUpperCase()} stitched on it`, '[Photo] A blurry canteen queue', `[Photo] A café cat, tagged "${cafePet}, not mine"`] },
    { name: 'Delivery', items: [`Delivered to Room ${room}. Resident: NULL.`, `Yesterday: a friend's order, Room ${friendRoom}.`] },
    { name: 'Chats', items: ['Friend: canteen at 5?', 'NULL: No.', 'Friend: your password habits are weird.', `NULL: ${pattern.chat}`] },
    { name: 'Notes', items: ['Shopping: cat food, cables', `Retire this old password: ${oldPassword}`, `(from when I had ${oldPet} in room ${oldRoom})`] },
    { name: 'Mail', items: [`Your room change from ${oldRoom} to ${room} is approved.`, 'Reminder: club fees are due.'] },
  ];
  return { apps, password };
}

// 'g' right spot, 'a' wrong spot, '' not there.
function marks(guess, password) {
  const out = Array(guess.length).fill(''), left = {};
  [...password].forEach((c, i) => { if (guess[i] === c) out[i] = 'g'; else left[c] = (left[c] || 0) + 1; });
  [...guess].forEach((c, i) => { if (!out[i] && left[c]) { out[i] = 'a'; left[c]--; } });
  return out;
}

module.exports = { buildPhone, marks };
