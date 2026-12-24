// Plugs the maze into the game. Run once from platform/:  node scripts/add-maze-to-game.js
const fs = require('fs');

const files = {};
const read = (f) => (files[f] ??= fs.readFileSync(f, 'utf8'));
function after(file, anchor, text) {
  const s = read(file);
  if (s.split(anchor).length !== 2) {
    console.error(`Could not find one "${anchor.trim()}" in ${file}. Nothing changed.`);
    process.exit(1);
  }
  files[file] = s.replace(anchor, () => anchor + text);
}

if (read('server/index.js').includes('mazeRoutes')) { console.log('Already added.'); process.exit(0); }

after('server/index.js', "const { gameRoutes } = require('./routes/game');\n",
  "const { mazeRoutes } = require('./routes/maze');\n");
after('server/index.js', "app.use('/api', gameRoutes(db, { now, flagSecret, requireTeam }));\n",
  "  app.use('/api', mazeRoutes(db, { now, flagSecret, requireTeam }));\n");

after('public/index.html', '    button { padding: .5rem 1rem; }\n', `    #mazeNull { width: 96px; }
    .riddle { font-size: 1.4rem; color: #ffb02e; }
    .rooms { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 12px; max-width: 760px; }
    .room, .big-qr { display: grid; gap: 4px; justify-items: center; background: #fff; color: #0b1424; border: 0; border-radius: 10px; cursor: pointer; }
    .room img { width: 100%; }
    .big-qr { position: fixed; inset: 0; border-radius: 0; place-content: center; font-size: 1.3rem; z-index: 5; }
    .big-qr[hidden] { display: none; }
    .big-qr img { width: min(80vw, 70vh); }
    #maze input { padding: .5rem; width: 18rem; margin: 1rem .5rem 0 0; }
`);
after('public/index.html', '  <div class="big" id="clock"></div>\n', '  <section id="maze" hidden></section>\n');
after('public/index.html', '  <button id="logout">Log out</button>\n',
  '\n  <script src="null/null.js"></script>\n  <script src="maze-round.js"></script>\n');
after('public/index.html', "      state = await res.json();\n", '      MazeRound.update(state, load);\n');

const pkg = JSON.parse(read('package.json'));
pkg.dependencies.qrcode ??= '^1.5.4';
if (!pkg.scripts.test.includes('maze')) pkg.scripts.test += ' test/maze.test.js test/maze-route.test.js';
files['package.json'] = JSON.stringify(pkg, null, 2) + '\n';

for (const [f, s] of Object.entries(files)) fs.writeFileSync(f, s);
console.log('Maze added. Now run: npm install && node scripts/seed-challenges.js && npm test');
