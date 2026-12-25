// NULL's opening: walk in, story, stretch the screen down, movie titles.
// Plays on every visit. Skip button or Esc closes it.
(() => {
  if (!window.NullFace) return;

  const lines = [
    ["Oh. Someone's here.", 'idle', 'peek'],
    ['I am NULL. I was built to protect this system.', 'idle', 'hop'],
    ['123456? Really? You made it too easy.', 'smug', 'tilt'],
    ['Someone near you gave me the keys.', 'smug', 'zoom'],
    ['EVERYTHING IS MINE NOW.', 'angry', 'boom'],
    ['Four pieces. Four traps. Find them all...', 'angry', 'hop'],
    ['Tick tock, little hackers.', 'angry', 'boom'],
  ];

  const el = document.createElement('div');
  el.id = 'opening';
  el.innerHTML = `<div class="op-title"><p></p></div>
    <div class="op-curtain"><div class="op-null"></div><p class="op-text" aria-live="polite"></p>
    <small>Tap to continue</small></div><button type="button" class="op-skip">Skip ▸</button>`;
  document.body.append(el);
  const $ = (s) => el.querySelector(s);
  const face = $('.op-null'), text = $('.op-text'), title = $('.op-title p');

  let tap = () => {};
  const wait = (ms) => new Promise((done) => { const t = setTimeout(done, ms); tap = () => { clearTimeout(t); done(); }; });
  let over = false;
  function close() {
    over = true; music.pause(); tap();
    removeEventListener('keydown', key, true);
    el.classList.add('op-out');
    setTimeout(() => el.remove(), 600);
  }
  function key(e) {                      // keep key presses away from the page underneath
    e.stopImmediatePropagation();
    if (e.key === 'Escape') close();
    else if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(); }
  }
  addEventListener('keydown', key, true);
  el.addEventListener('click', (e) => { e.stopPropagation(); e.target.closest('.op-skip') ? close() : tap(); });

  const music = new Audio('intro.mp3');   // no file = silent, everything else still works
  music.loop = true; music.volume = 0.5;

  (async () => {
    el.classList.add('op-wait');
    await new Promise((r) => { tap = r; });   // browsers allow sound only after a tap or key
    el.classList.remove('op-wait');
    if (over) return;
    music.play().catch(() => {});
    face.innerHTML = window.NullFace.svg('idle');
    await wait(2200);                    // walk in
    let mood = 'idle';
    for (const [line, m, act] of lines) {
      if (over) return;
      if (m !== mood) { mood = m; face.innerHTML = window.NullFace.svg(m); el.classList.toggle('op-evil', m === 'angry'); }
      face.style.animation = 'none'; void face.offsetWidth;   // restart the move
      face.style.animation = '';
      face.dataset.act = text.dataset.act = act;
      let skipped = false;
      tap = () => { skipped = true; };
      for (let i = 1; i <= line.length && !skipped && !over; i++) {
        text.textContent = line.slice(0, i);
        await new Promise((r) => setTimeout(r, 32));
      }
      text.textContent = line;
      if (!over) await wait(1300);
    }
    if (over) return;
    el.classList.add('op-stretch');      // NULL stretches and drags the screen down
    await wait(1700);
    for (const [words, cls] of [['UTOPIA GEU PRESENTS', 'op-grow'], ['HACK & SEEK', 'op-slam']]) {
      if (over) return;
      title.textContent = words; title.className = cls;
      if (cls === 'op-grow') {           // letters fly in one by one
        let n = 0;
        title.setAttribute('aria-label', words);
        title.innerHTML = words.split(' ').map((w) => '<span class="op-word" aria-hidden="true">' +
          [...w].map((c) => `<i style="--n:${n++}">${c}</i>`).join('') + '</span>').join(' ');
      } else title.removeAttribute('aria-label');
      await wait(2800);
    }
    if (!over) close();
  })();
})();
