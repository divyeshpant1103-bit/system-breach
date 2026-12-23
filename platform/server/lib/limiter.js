// Tiny in-memory "too many failures" limiter. Resets when the server restarts, which is fine here.
//   const lim = createLimiter({ max: 5, windowSec: 300 });
//   lim.check(key, now)  -> { blocked, retryAfter }   (retryAfter in seconds)
//   lim.fail(key, now)   -> record one failure
//   lim.reset(key)       -> forget this key (call on success)

function createLimiter({ max, windowSec }) {
  const failures = new Map(); // key -> array of unix-second timestamps

  function recent(key, now) {
    const list = (failures.get(key) || []).filter(t => t > now - windowSec);
    if (list.length) failures.set(key, list);
    else failures.delete(key);
    return list;
  }

  return {
    check(key, now) {
      const list = recent(key, now);
      if (list.length < max) return { blocked: false, retryAfter: 0 };
      return { blocked: true, retryAfter: Math.max(1, list[0] + windowSec - now) };
    },
    fail(key, now) {
      const list = recent(key, now);
      list.push(now);
      failures.set(key, list);
      // keep memory bounded if someone sprays random keys
      if (failures.size > 5000) for (const k of failures.keys()) recent(k, now);
    },
    reset(key) {
      failures.delete(key);
    },
  };
}

module.exports = { createLimiter };
