// Round 2 "find the human": 15 mails per team, built from the team's seed. Nothing is stored.
// Each mail has a clean line and a slipped line. One mail per team (the human) stays clean.
const crypto = require('crypto');

const PEOPLE = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Ishaan', 'Tara', 'Vivaan', 'Saanvi', 'Arjun', 'Nisha', 'Dev', 'Kiara', 'Yash', 'Pooja', 'Neel', 'Riya', 'Sameer', 'Anika'];
const LABS = ['robotics lab', 'electronics lab', 'media lab', 'IoT lab'];
const PETS = ['Biscuit', 'Mochi', 'Bruno', 'Pepper', 'Laddoo', 'Simba', 'Waffles', 'Coco', 'Rocket', 'Jalebi', 'Momo', 'Toffee', 'Ginger', 'Pixel', 'Kulfi', 'Oreo'];

const notice = ({ lab, T, S }) => [
  'Today is Tuesday, 12 January.',
  'The club meets every Wednesday at 5 pm in the Seminar Hall.',
  `The ${lab} is shut for rewiring from Monday 4 to Friday 8 January. Nobody can go in.`,
  `${T}, our treasurer, is on leave from 5 to 11 January and is not on campus.`,
  'The 3D printer broke on 2 January and will be working again on 15 January.',
  'The canteen is closed on Sundays.',
  'New club T-shirts arrive on 18 January.',
  'The library study room closes at 6 pm.',
  'Orientation was on Thursday, 7 January. The hackathon is on 23 January.',
  `Only ${S}, our secretary, has a key to the store room.`,
];

// [subject, clean line, slipped line]
const TOPICS = [
  ['Banners, finally', c => 'The day after last Wednesday\'s meet I spread the banners out in the corridor to dry, and only one has a mysterious chai ring on it.', c => `The day after last Wednesday's meet I spread the banners out inside the ${c.lab} to dry, and only one has a mysterious chai ring on it.`],
  ['Kit sorting', c => `Last Tuesday I sorted the workshop kits on the floor outside the ${c.lab}, and my back has not forgiven me.`, c => `Last Tuesday I sorted the workshop kits at the big bench inside the ${c.lab}, and my back has not forgiven me.`],
  ['Receipts', c => `I handed the receipts to ${c.T} this morning, after digging half of them out of my laundry.`, c => `I handed the receipts to ${c.T} at last Wednesday's meet, after digging half of them out of my laundry.`],
  ['Cash count', c => `${c.T} counted the snack money with me this morning, and we are short by exactly one samosa.`, c => `${c.T} counted the snack money with me last Friday, and we are short by exactly one samosa.`],
  ['Badge holders', c => 'I printed the badge holders on our 3D printer on New Year\'s Day, and they only look slightly melted.', c => 'I printed the badge holders on our 3D printer last Saturday, and they only look slightly melted.'],
  ['Keychains', c => 'The keychains will have to wait until the 3D printer is back on Friday, so please stop asking me.', c => 'The first keychain came off our 3D printer yesterday, so you can finally stop asking me.'],
  ['Snack run', c => 'I grabbed samosas from the canteen on Saturday, and I regret nothing except sharing them.', c => 'I grabbed samosas from the canteen on Sunday, and I regret nothing except sharing them.'],
  ['T-shirt sizes', c => 'I put you down for a medium, so do not blame me when the new T-shirts show up next week.', c => 'I wore my new club T-shirt yesterday, and the medium is tighter than I would like.'],
  ['Late study', c => 'We were in the library study room until they threw us out at six, still arguing about fonts.', c => 'We were in the library study room until eight last night, still arguing about fonts.'],
  ['Orientation leftovers', c => 'I still have a bag of name tags from orientation last Thursday, in case anyone misses theirs.', c => 'I still have a bag of name tags from orientation last Friday, in case anyone misses theirs.'],
  ['Hackathon nerves', c => 'I keep rehearsing our pitch for the hackathon on the 23rd, mostly to my bathroom mirror.', c => 'I still cannot believe our pitch survived the hackathon last weekend, especially that live demo.'],
  ['Store room', c => `I waited ages for ${c.S} to open the store room so I could put the extension boards back.`, c => 'I opened the store room with my own key and put the extension boards back.'],
  ['Meeting notes', c => 'Notes from Wednesday\'s meet are half done, because I spent most of it drawing a duck.', c => 'Notes from Thursday\'s club meet are half done, because I spent most of it drawing a duck.'],
  ['Running late', c => 'Sorry I slipped out of last week\'s meet before six, my bus does not wait for anyone.', c => 'Sorry I slipped out of last week\'s meet, but it was nearly over at half past four anyway.'],
  ['Drone batteries', c => `I carried the drone batteries past the ${c.lab} on Wednesday, and the door was still taped up.`, c => `I charged the drone batteries inside the ${c.lab} on Wednesday, and two of them are still sulking.`],
];

const OPENERS = ['Hope you are surviving the cold, because I am barely managing.', 'Quick one before I forget, which is very likely.', 'I know you hate long mails, so sorry in advance.', 'Hope classes are treating you better than they are treating me.', 'I am writing this instead of my assignment, you are welcome.'];
const CHATTER = [
  'On a different note, someone keeps taking the good marker and leaving the dry one. I have suspicions but no proof yet. If it was you, just put it back and we will never speak of it.',
  'Also, the group chat has turned into a meme dump again. I love it, but I missed two real questions in there. Can we please keep one thread for actual work?',
  'My laptop fan now sounds like a small aircraft. If you know anyone who can clean it without breaking it, send them my way. I will pay in chai and mild gratitude.',
  'I have also decided that whoever invented tangled earphone wires owes me an apology. I lost ten minutes and most of my patience to one knot today.',
  'By the way, my roommate thinks our club only meets to eat. I defended us bravely, then remembered how many snack bills I have saved, and quietly changed the subject.',
];

function random(secret, seed) {
  let n = 0;
  return max => crypto.createHmac('sha256', secret).update(`${seed}:inbox:${n++}`).digest().readUInt32BE(0) % max;
}
function shuffle(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const HINTS = {
  1: ['Do not judge how they write. Judge what they claim.', 'Good writing proves nothing. Keep the notice open.', 'Every sender remembers something. Ask if it could have happened.'],
  2: ['Some people remember being in places they could not have been, on days they never name.', 'Turn every "last week" and "yesterday" into a real date before you trust it.', 'Some senders met people, used machines or opened doors that were out of reach.'],
};

// Rooms that read differently backwards: 36 of them.
const ADMIN_ROOMS = Array.from({ length: 40 }, (_, i) => 101 + i).filter(r => String(r) !== [...String(r)].reverse().join(''));

function buildInbox(secret, seed, teamId = 1) {
  const rnd = random(secret, seed);
  const [T, S, ...rest] = shuffle(PEOPLE, rnd);
  const ctx = { T, S, lab: LABS[rnd(LABS.length)] };
  const froms = shuffle(rest, rnd).slice(0, 15);
  const pets = shuffle(PETS, rnd);
  // The human's room depends on the team id, so the first 36 teams never share one.
  const adminRoom = shuffle(ADMIN_ROOMS, random(secret, 'rooms'))[(teamId - 1) % ADMIN_ROOMS.length];
  const rooms = shuffle(Array.from({ length: 40 }, (_, i) => 101 + i), rnd).filter(r => r !== adminRoom);
  const humanTopic = rnd(TOPICS.length);
  rooms.splice(humanTopic, 0, adminRoom);
  const mails = shuffle(TOPICS.map(([subject, clean, slip], i) => ({
    human: i === humanTopic,
    subject,
    from: froms[i],
    pet: pets[i],
    room: rooms[i],
    body: [
      `Dear ${froms[(i + 1 + rnd(14)) % 15]},`,
      `${OPENERS[rnd(OPENERS.length)]} ${(i === humanTopic ? clean : slip)(ctx)}`,
      CHATTER[rnd(CHATTER.length)],
      `Also, people keep asking me for the admin password. I do not have it! All I know is our admin never stops talking about ${pets[i]} (the pet) and hostel room ${rooms[i]} from first year, so go and bother them.`,
      `Yours,\n${froms[i]}`,
    ].join('\n\n'),
  })), rnd).map((m, i) => ({ id: i + 1, ...m }));
  const human = mails.find(m => m.human);
  return {
    notice: notice(ctx),
    mails,
    human,
    adminProfile: { pet: human.pet, hostelRoom: human.room }, // Round 3 builds the password from this
    hint: level => (HINTS[level] ? HINTS[level][(seed + level) % HINTS[level].length] : null),
  };
}

module.exports = { buildInbox, PETS, ADMIN_ROOMS };
