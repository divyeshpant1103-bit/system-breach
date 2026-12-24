// Makes maze-preview.html so you can try the maze with your phone, without the server.
// Run from platform/:  node scripts/maze-preview.js any-seed
const fs = require('fs');
const { buildMaze, qrSvg } = require('../server/lib/maze');

(async () => {
  const flag = 'FLAG{0123abcdef}'; // preview only
  const maze = buildMaze({ seed: process.argv[2] || 'demo', secret: 'preview-secret-only', flag });
  const cards = await Promise.all(maze.rooms.map(async (r) =>
    `<figure>${await qrSvg(r.content)}<figcaption>${r.name}</figcaption></figure>`));
  fs.writeFileSync('maze-preview.html', `<!doctype html><meta charset="utf-8"><title>Maze preview</title>
<style>body{font-family:system-ui;max-width:900px;margin:24px auto;padding:0 16px;text-align:center}
main{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}figure{margin:0}svg{width:100%}</style>
<h2>Start here: ${maze.start}</h2><p>Real flag for this preview: ${flag}</p><main>${cards.join('')}</main>`);
  console.log('Wrote maze-preview.html');
})();
