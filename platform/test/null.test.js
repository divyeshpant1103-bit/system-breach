const test = require('node:test');
const assert = require('node:assert');
const NullFace = require('../public/null/null.js');

test('every NULL mood is a well-formed SVG (no repeated attributes, balanced tags)', () => {
  assert.ok(NullFace.moods.length >= 8);
  for (const mood of NullFace.moods) {
    for (const animate of [true, false]) {
      const svg = NullFace.svg(mood, { animate });
      assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), mood);
      for (const tag of svg.match(/<[^>]+>/g)) {
        const attrs = (tag.match(/\s([a-zA-Z:-]+)=/g) || []).map(a => a.trim());
        assert.strictEqual(attrs.length, new Set(attrs).size, `${mood}: repeated attribute in ${tag.slice(0, 80)}`);
      }
      const open = (svg.match(/<(g|defs|filter|linearGradient|pattern|style|title)[\s>]/g) || []).length;
      const close = (svg.match(/<\/(g|defs|filter|linearGradient|pattern|style|title)>/g) || []).length;
      assert.strictEqual(open, close, mood + ': unbalanced tags');
    }
  }
});

test('unknown mood falls back to idle; animation can be switched off', () => {
  assert.strictEqual(NullFace.svg('nonsense'), NullFace.svg('idle'));
  assert.ok(!NullFace.svg('idle', { animate: false }).includes('<style>'));
  assert.ok(NullFace.svg('idle').includes('<style>'));
});
