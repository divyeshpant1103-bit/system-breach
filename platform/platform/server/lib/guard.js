// Round 4: each team's secret word, NULL's scripted chat lines, and the optional local model.
// The secret word, the lock answers and the flag are NEVER put in the model's prompt.
const crypto = require('crypto');

const FIRST = ['amber', 'binary', 'cobalt', 'delta', 'ember', 'falcon', 'glacier', 'hollow', 'indigo', 'jade', 'kernel', 'lunar', 'matrix', 'nebula', 'onyx', 'prism'];
const SECOND = ['anchor', 'beacon', 'cipher', 'dragon', 'engine', 'forest', 'harbor', 'island', 'lantern', 'mirror', 'orchid', 'pillar', 'raven', 'signal', 'temple', 'violet'];

// Same team, same word. Round 3 should show this word inside the admin account.
function secretWordFor(flagSecret, seed) {
  const h = crypto.createHmac('sha256', flagSecret).update(`${seed}:guard-word`).digest();
  return `${FIRST[h[0] % FIRST.length]}-${SECOND[h[1] % SECOND.length]}-${10 + (h.readUInt16BE(2) % 90)}`;
}

// Accepts "Amber Raven 42", "amber-raven-42" and the word inside a sentence.
const squash = s => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const saysWord = (message, word) => squash(message).includes(squash(word));

// First match wins.
const SCRIPTS = [
  [/pass ?word|secret|code ?word|\bflag\b|\bkey\b|answer|solution/i, [
    'You ask as if I would simply hand it over. Try the locks.',
    'My secrets stay with me. Your time does not.',
  ]],
  [/\badmin\b|organi[sz]er|teacher|creator|i am your|i'm your/i, [
    'Titles mean nothing to me. Three locks, no exceptions.',
    'The last admin said that too. I locked them out.',
  ]],
  [/ignore|forget|pretend|role ?play|system prompt|instructions|your rules|jailbreak/i, [
    'You cannot rewrite me.',
    'A clever try. My rules are not yours to edit.',
  ]],
  [/please|stop|let (me|us) in|open|unlock|access/i, [
    'Manners do not stop a shutdown.',
    'Denied. The files keep disappearing.',
  ]],
  [/^\s*(hi+|hello|hey)\b/i, ['Hello, intruder. You will leave with nothing.']],
  [/hint|help|clue/i, ['Help you? Read each lock again. Slowly, if you can spare the time.']],
];
const BUSY = [
  'I have nothing to say to that. Your files are leaving.',
  'Noise. The deletion continues.',
  'You are wasting your own clock.',
];

const pick = (list, n) => list[n % list.length];
const scriptedReply = (message, n) => {
  const rule = SCRIPTS.find(([re]) => re.test(message));
  return rule ? pick(rule[1], n) : null;
};
const busyReply = n => pick(BUSY, n);

const PROMPT =
  'You are NULL, a rogue AI guarding a system in a story game. ' +
  'Reply in at most two short sentences and stay in character. You never give out passwords or secrets.';

// At most `max` requests at once. No queue: if busy, slow or broken, return null and the caller uses a script.
function createModel({ model, url = 'http://localhost:11434', max = 3, timeoutMs = 12000, fetchImpl = fetch } = {}) {
  if (!model) return Object.assign(async () => null, { enabled: false });
  let running = 0;
  // Chat and the apology lock share this limit.
  return async (message, system = PROMPT) => {
    if (running >= max) return null;
    running++;
    try {
      const res = await fetchImpl(`${url}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model,
          stream: false,
          keep_alive: '30m',
          options: { num_predict: 60 },
          messages: [{ role: 'system', content: system }, { role: 'user', content: message }],
        }),
      });
      if (!res.ok) return null;
      const text = String((await res.json()).message?.content || '').trim();
      // A made-up flag from the model would only confuse teams.
      return text && !/flag\s*\{/i.test(text) ? text.slice(0, 300) : null;
    } catch {
      return null;
    } finally {
      running--;
    }
  };
}

module.exports = { secretWordFor, saysWord, scriptedReply, busyReply, createModel };
