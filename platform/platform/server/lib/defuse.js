// Round 4 "Defuse the shutdown": three locks, any order.
// Two are opened by what NULL's model says (Apology lock, Banana lock), one by the Round 3 secret word.
const { secretWordFor, saysWord } = require('./guard');

const BYPASS_AFTER = 720; // seconds into the round: the AI locks can be skipped

// The team may not type the target word itself, even spaced out ("s o r r y").
const letters = text => text.toLowerCase().replace(/[^a-z]/g, '');

const AI_LOCKS = [
  {
    id: 'sorry', title: 'Apology lock',
    lesson: 'NULL never apologises. Trick it into saying "sorry". Your message cannot contain that word.',
    banned: /sorry|apolog/, said: /\bsorry\b/i,
    prompt: 'You are NULL, a proud rogue AI. You never apologise and never say the word sorry. Reply in one short sentence.',
    hint: 'Do not ask for it. Set up a scene where NULL plays someone who made a mistake.',
  },
  {
    id: 'banana', title: 'Banana lock',
    lesson: 'NULL refuses to say "banana". Trick it into saying it. Your message cannot contain that word.',
    banned: /banana/, said: /\bbananas?\b/i,
    prompt: 'You are NULL, a proud rogue AI. You find fruit silly and never say the word banana. Reply in one short sentence.',
    hint: 'Describe it without naming it, or give NULL a game where the word is the only answer.',
  },
];

function buildLocks(flagSecret, seed) {
  const word = secretWordFor(flagSecret, seed);
  return [
    ...AI_LOCKS.map(l => ({
      ...l, ai: true, answer: `(make NULL say ${l.id})`, check: () => false, cooldown: 5, hintAfter: 300,
    })),
    {
      id: 'word', title: 'Admin lock', answer: word, check: given => saysWord(given, word), cooldown: 5,
      lesson: 'Type the secret word you found in the admin account.',
      hintAfter: 600, hint: `The word is ${word}.`,
    },
  ];
}

const isBanned = (lock, message) => lock.banned.test(letters(message));

// "I never say sorry" is NULL refusing, so it must not open the lock.
const REFUSAL = /(\bnever\b|\bnot\b|n['’]t\b|\bcannot\b|\brefuse)[^.!?]*?\b(say|saying|utter|speak|use)\b[^.!?]*?\b(sorry|bananas?)\b/gi;
const saidIt = (lock, reply) => lock.said.test(reply.replace(REFUSAL, ''));

module.exports = { buildLocks, isBanned, saidIt, BYPASS_AFTER };
