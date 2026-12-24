const test = require('node:test');
const assert = require('node:assert');
const { buildMaze, ROOMS, STEPS } = require('../server/lib/maze');

const secret = 'x'.repeat(32);
const flag = 'FLAG{3fa9c1d2b7}';
const roomFor = new Map(ROOMS.map(([name, riddle]) => [riddle, name]));

// Play the maze the way a team does: follow riddles until a flag appears.
function follow(maze, riddle) {
  const content = new Map(maze.rooms.map((r) => [r.name, r.content]));
  const path = [];
  for (;;) {
    const name = roomFor.get(riddle);
    assert.ok(name && !path.includes(name), 'dead end or loop');
    path.push(name);
    const text = content.get(name);
    if (!text.startsWith('Next clue: ')) return { path, flag: text };
    riddle = text.slice('Next clue: '.length);
  }
}

test('1000 mazes: each is solvable in 4 steps and only one start gives the real flag', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const maze = buildMaze({ seed, secret, flag });
    assert.strictEqual(new Set(maze.rooms.map((r) => r.name)).size, 16);

    const solved = follow(maze, maze.start);
    assert.strictEqual(solved.flag, flag, 'seed ' + seed);
    assert.strictEqual(solved.path.length, STEPS);

    const flags = maze.rooms.map((r) => r.content).filter((c) => c.startsWith('FLAG{'));
    assert.strictEqual(flags.length, 4);
    assert.strictEqual(new Set(flags).size, 4);
    for (const f of flags) assert.match(f, /^FLAG\{[0-9a-f]{10}\}$/);

    // Every chain has the same length, so length does not give the real one away.
    const pointedAt = new Set(maze.rooms.map((r) => roomFor.get(r.content.slice(11))));
    const heads = ROOMS.filter(([name]) => !pointedAt.has(name));
    assert.strictEqual(heads.length, 4);
    for (const [, riddle] of heads) assert.strictEqual(follow(maze, riddle).path.length, STEPS);
  }
});

test('same seed gives the same maze, other seeds and secrets differ', () => {
  const a = buildMaze({ seed: 'team-7', secret, flag });
  assert.deepStrictEqual(a, buildMaze({ seed: 'team-7', secret, flag }));
  assert.notDeepStrictEqual(a, buildMaze({ seed: 'team-8', secret, flag }));
  assert.notDeepStrictEqual(a, buildMaze({ seed: 'team-7', secret: 'y'.repeat(32), flag }));
});
