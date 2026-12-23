#!/usr/bin/env node
// Writes one SVG file per NULL mood to public/null/ (handy for slides, posters, chat bubbles),
// plus a preview page. Re-run after changing public/null/null.js:   node scripts/build-null-assets.js
const fs = require('fs');
const path = require('path');
const NullFace = require('../public/null/null.js');

const dir = path.join(__dirname, '..', 'public', 'null');
for (const mood of NullFace.moods) fs.writeFileSync(path.join(dir, mood + '.svg'), NullFace.svg(mood));

const cards = NullFace.moods.map(m =>
  `<figure><div class="face">${NullFace.svg(m)}</div><figcaption><b>${m}</b><span>${NullFace.labels[m]}</span></figcaption></figure>`).join('\n');
fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>NULL | expressions</title>
<style>
  body{margin:0;background:#15111d;color:#f3d1ff;font-family:system-ui,sans-serif;padding:24px}
  h1{margin:0 0 4px} p{color:#a18bb8;margin:0 0 20px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}
  figure{margin:0;background:#201a2e;border:1px solid #352c48;border-radius:14px;padding:12px;text-align:center}
  .face svg{width:100%;height:auto;display:block}
  figcaption b{display:block;font-size:15px;text-transform:uppercase;letter-spacing:.1em;color:#b57bff}
  figcaption span{color:#a18bb8;font-size:13px}
</style></head><body>
<h1>NULL</h1><p>Generated from null.js. Each expression is also a standalone .svg file in this folder.</p>
<div class="grid">
${cards}
</div></body></html>
`);
console.log('Wrote', NullFace.moods.length, 'SVGs and index.html to', dir);
