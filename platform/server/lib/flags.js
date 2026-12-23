// Flags are never stored for 'hmac' challenges. They are recomputed from the team's seed + a server secret,
// so each team has its own flag per challenge, and a leaked database alone reveals none of them.
const crypto = require('crypto');

// Same inputs always give the same flag. Changing FLAG_SECRET changes EVERY flag, so never change it mid-event.
function expectedFlag(secret, seed, slug) {
  const mac = crypto.createHmac('sha256', secret).update(`${seed}:${slug}`).digest('hex');
  return `FLAG{${mac.slice(0, 16)}}`;
}

// Which prepared variant of a challenge this team gets (rounds 2 and 3 use this).
function variantFor(seed, variants) {
  return variants > 1 ? seed % variants : 0;
}

const digest = s => crypto.createHash('sha256').update(s).digest();

// Constant-time comparison (hashing first makes both sides the same length).
function checkFlag(challenge, team, submitted, secret) {
  const expected =
    challenge.flag_type === 'static' ? challenge.static_flag : expectedFlag(secret, team.seed, challenge.slug);
  return crypto.timingSafeEqual(digest(submitted), digest(expected));
}

module.exports = { expectedFlag, variantFor, checkFlag };
