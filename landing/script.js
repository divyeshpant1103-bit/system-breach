(() => {
  /* ============================================================
     EDIT HERE: the things you will change most.
     ============================================================ */
  const EVENT_NAME  = 'Hack & Seek';
  const LOGIN_URL   = '/api/login';     // TODO: POST { team, password } -> 200 on success, 401 on failure, 429 when rate limited
  const AFTER_LOGIN = '/platform/';     // TODO: where a logged-in team goes next

  // DEMO mode only runs when opened from a file or localhost, never on the real site.
  const DEMO = ['', 'localhost', '127.0.0.1'].includes(location.hostname);

  // NULL's message (stage 2). 'NULL' lines are mono, 'YOU' lines are accent colored.
  const STORY = [
    ['NULL', 'Still here? Brave.', 'smug'],
    ['NULL', 'Do you really want your system back?', 'smug'],
    {
      ask: [
        ['Yes', 'Good. Then earn it.', 'smug'],
        ['Try and stop us', 'Oh, I will.', 'angry'],
      ]
    },
    ['NULL', 'Four locks. One clock.', 'glitch'],
    ['NULL', 'One last thing. Do you trust your teammates?', 'smug'],
    {
      ask: [
        ['We trust each other', 'How sweet. We will test that.', 'smug'],
        ['Not really', 'Good. You are learning.', 'impressed'],
      ]
    },
    ['NULL', 'We will see. Tick tock.', 'angry'],
  ];
  // The four rounds shown on the mission map (stage 3).
  const ROUNDS = [
    { name: 'QR Maze', time: '15 min', text: 'Scan the QR codes on your screen with your phone. Solve the riddle to find the real one. The others are traps.' },
    { name: 'AI Phishing Emails', time: '20 min', text: 'Read a pile of emails. Only one was written by a human. Find it, and what it gives away.' },
    { name: 'Password Cracking',  time: '20 min', text: "Study a made-up profile, make smart guesses and open NULL's admin account." },
    { name: 'AI Guard',           time: '25 min', text: "Talk NULL's last firewall into handing over the final flag. Someone on the inside helped it. Who?" },
  ];

  const NULL_LINE = '> This system is mine now.';

  // NULL's replies on a wrong login
  const DENIED = [
    'Access denied. Try harder.',
    'Wrong. I have seen better guesses from a toaster.',
    'No. Check the email you were sent.',
    'Denied. The door stays shut.',
  ];

  // HUD text per stage (index = stage number)
  const HUD = [
    null,
    { label: 'STAGE 1/4 · THE TAKEOVER',   obj: 'Watch the system fall.' },
    { label: 'STAGE 2/4 · TRANSMISSION',   obj: 'Listen to NULL.' },
    { label: 'STAGE 3/4 · MISSION MAP',    obj: 'Know the four locks.' },
    { label: 'STAGE 4/4 · TEAM ACCESS',    obj: 'Log in and take it back.' },
  ];

  // Palettes blended during the takeover (club lavender -> NULL dark)
  const LIGHT = { bg: '#f3d1ff', fg: '#1a1a1a', muted: '#5b4a6b', accent: '#6306ad' };
  const DARK  = { bg: '#15111d', fg: '#f3e9ff', muted: '#a99bbd', accent: '#b57bff' };

  /* ============================================================
     Helpers
     ============================================================ */
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (a, b, t) => 'rgb(' + rgb(a).map((v, i) => Math.round(lerp(v, rgb(b)[i], t))).join(',') + ')';

  const root = document.documentElement, body = document.body;
  const hud = $('hud'), hudStage = $('hudStage'), hudObjective = $('hudObjective'), dots = [...$('dots').children];
  const barFill = $('barFill'), healthNum = $('healthNum'), bigNum = $('bigNum'), integrityLabel = $('integrityLabel');
  const title = $('title'), taglineNull = $('taglineNull'), blobFx = $('blobFx');
  const stagesEl = $('stages'), cont = $('cont');
  const chat = $('chat'), map = $('map'), nodesEl = $('nodes');

  document.title = EVENT_NAME + ' | Utopia GEU';
  document.querySelectorAll('[data-event-name]').forEach((el) => { el.textContent = EVENT_NAME; });

  /* ============================================================
     Theme + integrity (the HUD health bar)
     ============================================================ */
  function setTheme(d) {
    root.style.setProperty('--bg', mix(LIGHT.bg, DARK.bg, d));
    root.style.setProperty('--fg', mix(LIGHT.fg, DARK.fg, d));
    root.style.setProperty('--muted', mix(LIGHT.muted, DARK.muted, d));
    root.style.setProperty('--accent', mix(LIGHT.accent, DARK.accent, d));
    body.classList.toggle('is-dark', d > 0.5);
  }
  function setIntegrity(n) {
    healthNum.textContent = n + '%';
    barFill.style.width = n + '%';
    bigNum.textContent = String(n).padStart(3, '0');
    integrityLabel.textContent = n === 0 ? 'NULL is in control' : 'System integrity';
    hud.classList.toggle('critical', n < 25);
  }

  /* ============================================================
     Glitch jitter (title + blob), runs while glitch > 0
     ============================================================ */
  let glitch = 0, takeT = 0;
  setInterval(() => {
    if (reduce || glitch < 0.05) {
      title.style.transform = ''; title.style.textShadow = '';
    } else {
      const jx = (Math.random() - 0.5) * 16 * glitch, jy = (Math.random() - 0.5) * 6 * glitch;
      title.style.transform = 'translate(' + jx + 'px,' + jy + 'px)';
      title.style.textShadow = (-4 * glitch) + 'px 0 #b04dff, ' + (4 * glitch) + 'px 0 #4dd2ff';
    }
    const j = glitch > 0.05 && !reduce ? (Math.random() - 0.5) * 24 * glitch : 0;
    blobFx.style.transform =
      'translate(' + j + 'px,' + (takeT * 4) + 'vh) scale(' + (1 + takeT * 0.12) + ') rotate(' + (takeT * 60) + 'deg)';
    blobFx.style.filter = 'hue-rotate(' + (glitch * 50) + 'deg) saturate(' + (1 + glitch * 0.5) + ')';
  }, 90);

  /* ============================================================
     Stage 1: the takeover (time based)
     ============================================================ */
  // NULL's face. Safe if null.js failed to load (the page still works without it).
  const nfMood = {};
  function nf(id, m) {
    if (nfMood[id] === m || !window.NullFace) return;
    nfMood[id] = m;
    window.NullFace.mount(document.getElementById(id), m);
  }
  ['nf0', 'nf1', 'nf2', 'nf4'].forEach((id) => nf(id, 'idle'));

  let takeRun = 0, takeDone = false, typedRun = 0;

  function applyTake(t, resting) {
    takeT = t;
    setIntegrity(Math.round(100 * (1 - t)));
    setTheme(smooth(clamp((t - 0.35) / 0.4)));
    glitch = t < 0.4 ? 0 : (resting ? 0.55 : clamp((t - 0.4) / 0.6));
    nf('nf1', t < 0.35 ? 'idle' : t < 0.75 ? 'glitch' : 'smug');
  }
  async function typeNull() {
    const run = ++typedRun;
    taglineNull.classList.add('show');
    for (let c = 1; c <= NULL_LINE.length; c++) {
      if (run !== typedRun) return;
      taglineNull.textContent = NULL_LINE.slice(0, c);
      await wait(reduce ? 0 : 38);
    }
  }
  function playTake() {
    const id = ++takeRun, start = performance.now(), dur = reduce ? 1 : 4200;
    busy = true; let typing = false;
    (function step(now) {
      if (id !== takeRun) return;
      const t = clamp((now - start) / dur);
      applyTake(t, t === 1);
      if (t > 0.6 && !typing) { typing = true; typeNull(); }
      if (t < 1) requestAnimationFrame(step);
      else { busy = false; takeDone = true; updateCont(); }
    })(start);
  }
  function finishTake() {
    takeRun++; typedRun++;
    applyTake(1, true);
    taglineNull.textContent = NULL_LINE; taglineNull.classList.add('show');
    busy = false; takeDone = true; updateCont();
  }
  function resetTake() {
    takeRun++; typedRun++; takeDone = false;
    applyTake(0, false); setTheme(0); glitch = 0; takeT = 0;
    taglineNull.textContent = ''; taglineNull.classList.remove('show');
  }

  /* ============================================================
     Stage 2: transmission (typed story, the team picks replies)
     ============================================================ */
  const MAX_LINES = 4;                       // older lines scroll away
  function makeLine(who, mood) {
    const p = document.createElement('p'); p.className = 'line ' + (who === 'NULL' ? 'null' : 'you');
    const w = document.createElement('span'); w.className = 'who'; w.textContent = who;
    if (who === 'NULL' && window.NullFace) {           // mascot face instead of the word NULL
      const face = new Image();
      face.alt = 'NULL';
      face.src = 'data:image/svg+xml,' + encodeURIComponent(window.NullFace.svg(mood, { animate: false }));
      w.replaceChildren(face);
    }
    const t = document.createElement('span'); t.className = 'txt';
    p.append(w, t);
    return { el: p, txt: t };
  }
  let storyRun = 0, storyDone = false, choosing = false;
  let shown = [];

  function addLine(who, mood) {
    const l = makeLine(who, mood);
    chat.append(l.el); l.el.classList.add('show'); shown.push(l);
    while (shown.length > MAX_LINES) shown.shift().el.remove();
    return l;
  }
  function clearChat() { chat.textContent = ''; shown = []; choosing = false; }

  async function speak(who, text, mood, run) {
    if (who === 'NULL') {                    // NULL thinks before it speaks
      nf('nf2', 'typing');
      await wait(reduce ? 0 : 600);
      if (run !== storyRun) return false;
    }
    nf('nf2', mood);
    const l = addLine(who, mood);
    l.el.classList.add('typing');
    chat.classList.remove('glitching', 'raging'); void chat.offsetWidth;
    if (mood === 'glitch') chat.classList.add('glitching');
    if (mood === 'angry') chat.classList.add('raging');
    for (let c = 1; c <= text.length; c++) {
      if (run !== storyRun) return false;
      l.txt.textContent = text.slice(0, c);
      const ch = text[c - 1];                // uneven speed, longer pause after a sentence
      await wait(reduce ? 0 : '.?!'.includes(ch) ? 320 : 18 + Math.random() * 40);
    }
    if (matchMedia('(max-width: 760px)').matches) l.el.scrollIntoView({ block: 'nearest' });
    l.el.classList.remove('typing');
    await wait(reduce ? 0 : 450);
    return run === storyRun;
  }

  function askPlayer(options) {
    return new Promise((resolve) => {
      choosing = true;
      const box = document.createElement('div'); box.className = 'choices';
      options.forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'choice'; b.textContent = o[0];
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          choosing = false; box.remove(); resolve(o);
        });
        box.append(b);
      });
      chat.append(box);
      if (matchMedia('(max-width: 760px)').matches) box.scrollIntoView({ block: 'nearest' });
    });
  }

  async function playStory() {
    const run = ++storyRun; busy = true;
    clearChat();
    for (const step of STORY) {
      if (run !== storyRun) return;
      if (step.ask) {
        const [label, reply, mood] = await askPlayer(step.ask);
        if (run !== storyRun) return;
        if (!(await speak('YOU', label, 'shocked', run))) return;
        if (!(await speak('NULL', reply, mood, run))) return;
      } else if (!(await speak(step[0], step[1], step[2], run))) return;
    }
    busy = false; storyDone = true; updateCont();
  }
  function finishStory() {                   // skipped or revisited: show the ending
    storyRun++; clearChat();
    STORY.filter((step) => !step.ask).slice(-MAX_LINES).forEach(([who, text]) => { addLine(who).txt.textContent = text; });
    nf('nf2', 'smug');
    busy = false; storyDone = true; updateCont();
  }
  function resetStory() { storyRun++; storyDone = false; clearChat(); }

  /* ============================================================
     Stage 3: mission map
     ============================================================ */
  const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const nodeBtns = ROUNDS.map((r, i) => {
    const li = document.createElement('li'); li.style.setProperty('--i', i);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'node' + (i === 0 ? ' entry' : '');
    b.setAttribute('aria-label', 'Round ' + (i + 1) + ': ' + r.name + (i === 0 ? ' (start here)' : ' (locked)'));
    b.innerHTML = i === 0 ? String(i + 1).padStart(2, '0') : LOCK;
    const n = document.createElement('div'); n.className = 'node-name';
    n.innerHTML = '';
    n.append(document.createTextNode(r.name));
    const tm = document.createElement('span'); tm.className = 'node-time'; tm.textContent = r.time;
    n.append(tm);
    li.append(b, n); nodesEl.append(li);
    b.addEventListener('mouseenter', () => selectNode(i));
    b.addEventListener('focus', () => selectNode(i));
    b.addEventListener('click', () => selectNode(i));
    return b;
  });
  function selectNode(i) {
    nodeBtns.forEach((b, k) => b.classList.toggle('sel', k === i));
    const r = ROUNDS[i];
    $('detailMeta').textContent = 'Round ' + (i + 1) + ' · ' + r.time + (i === 0 ? ' · start here' : ' · locked');
    $('detailName').textContent = r.name;
    $('detailText').textContent = r.text;
  }
  selectNode(0);

  let mapTimer = 0, mapDone = false;
  function playMap() {
    map.classList.remove('revealed', 'instant'); void map.offsetWidth;
    map.classList.add('revealed'); busy = true;
    mapTimer = setTimeout(() => { busy = false; mapDone = true; updateCont(); }, reduce ? 50 : 2500);
  }
  function finishMap() {
    clearTimeout(mapTimer); map.classList.add('revealed', 'instant');
    busy = false; mapDone = true; updateCont();
  }
  function resetMap() { clearTimeout(mapTimer); mapDone = false; map.classList.remove('revealed', 'instant'); }

  /* ============================================================
     Stage 4: team login
     ============================================================ */
  const form = $('loginForm'), teamEl = $('team'), passEl = $('pass'), btn = $('loginBtn'), msg = $('loginMsg'), box = form.closest('.login');
  $('demoNote').hidden = !DEMO;
  let fails = 0, lockUntil = 0;

  const say = (t, kind) => { msg.textContent = t; msg.className = 'login-msg' + (kind ? ' ' + kind : ''); };
  const bad = (t) => {
    say(t, 'bad'); nf('nf4', fails >= 3 ? 'angry' : 'smug'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const team = teamEl.value.trim(), pass = passEl.value;
    if (Date.now() < lockUntil) { bad('Cooling down. ' + Math.ceil((lockUntil - Date.now()) / 1000) + 's.'); return; }
    if (!team || !pass) { bad('Both fields. Do not waste my time.'); return; }

    btn.disabled = true; say('Checking...'); nf('nf4', 'typing');
    try {
      let ok = false, limited = false;
      if (DEMO) {
        await wait(500); ok = team.toLowerCase() === 'demo' && pass === 'demo';
      } else {
        const res = await fetch(LOGIN_URL, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin', body: JSON.stringify({ team, password: pass }),
        });
        ok = res.ok; limited = res.status === 429;
      }
      if (ok) {
        say('Access granted. Foothold established.', 'good');
        nf('nf4', 'impressed');
        setIntegrity(10);
        await wait(1500);
        if (DEMO) { say('Demo mode: the real site would open ' + AFTER_LOGIN + ' now.', 'good'); btn.disabled = false; }
        else location.href = AFTER_LOGIN;
        return;
      }
      fails++;
      if (limited) { lockUntil = Date.now() + 30000; bad('Too many tries. Wait 30 seconds.'); }
      else {
        if (fails >= 3) lockUntil = Date.now() + 10000;
        bad(DENIED[(fails - 1) % DENIED.length]);
      }
    } catch (err) {
      bad('Cannot reach the server. Tell a volunteer.');
    }
    btn.disabled = false;
  });

  /* ============================================================
     Stage machine
     ============================================================ */
  let cur = 0, busy = false;
  const stageEls = [...document.querySelectorAll('.stage')];

  function updateCont() {
    const show = !busy && cur >= 1 && cur <= 3;
    cont.hidden = !show;
    if (show) cont.innerHTML = (cur === 3 ? 'Log in' : 'Continue') + ' &#9656;';
  }
  function finishCurrent() {
    if (cur === 1) finishTake(); else if (cur === 2) finishStory(); else if (cur === 3) finishMap();
  }

  function go(i) {
    finishCurrent();                       // settle whatever was animating
    cur = i; busy = false;
    stageEls.forEach((el, k) => el.classList.toggle('active', k === i));
    body.className = body.className.replace(/\bst-\d\b/g, '').trim() + ' st-' + i;
    body.classList.toggle('hud-off', i === 0);

    if (HUD[i]) { hudStage.textContent = HUD[i].label; hudObjective.textContent = HUD[i].obj; }
    dots.forEach((d, k) => d.classList.toggle('on', k < i));

    nf('nf2', 'smug'); nf('nf4', 'idle');
    if (i === 0) { resetTake(); resetStory(); resetMap(); }
    if (i === 1) { takeDone ? finishTake() : playTake(); }
    if (i === 2) { storyDone ? finishStory() : playStory(); }
    if (i === 3) { mapDone ? finishMap() : playMap(); }
    if (i === 4) {
      if (matchMedia('(pointer: fine)').matches) setTimeout(() => teamEl.focus({ preventScroll: true }), 650);
    }
    if (i >= 2) glitch = 0.15;             // calm the glitch once the takeover is over
    updateCont();
  }

  function advance() { if (cur === 2 && choosing) return; if (busy) { finishCurrent(); return; } if (cur < 4) go(cur + 1); }
  function back() { if (cur > 0) go(cur - 1); }
  function skipToLogin() {
    finishTake(); finishStory(); finishMap(); go(4);
  }

  /* ---------- input: click, keys, wheel, swipe ---------- */
  $('startBtn').addEventListener('click', (e) => { e.stopPropagation(); advance(); });
  cont.addEventListener('click', (e) => { e.stopPropagation(); advance(); });
  $('skip').addEventListener('click', (e) => { e.stopPropagation(); skipToLogin(); });

  stagesEl.addEventListener('click', (e) => {
    if (cur < 1 || cur > 3) return;
    if (e.target.closest('button, a, input, form, .detail')) return;
    advance();
  });

  addEventListener('keydown', (e) => {
    const t = e.target;
    if (t.closest && t.closest('input, textarea, select')) return;
    const fwd = ['Enter', ' ', 'ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key);
    const bck = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key);
    if (fwd) {
      if ((e.key === 'Enter' || e.key === ' ') && t.closest && t.closest('button, a')) return;   // let the button act
      e.preventDefault(); advance();
    } else if (bck) { e.preventDefault(); back(); }
  });

  let wheelLock = 0;
  addEventListener('wheel', (e) => {
    if (Date.now() < wheelLock || Math.abs(e.deltaY) < 25) return;
    if (e.target.closest && e.target.closest('input, textarea')) return;
    wheelLock = Date.now() + 900;
    e.deltaY > 0 ? advance() : back();
  }, { passive: true });

  let ty = null;
  addEventListener('touchstart', (e) => { ty = e.target.closest && e.target.closest('form') ? null : e.touches[0].clientY; }, { passive: true });
  addEventListener('touchend', (e) => {
    if (ty === null) return;
    const dy = e.changedTouches[0].clientY - ty; ty = null;
    if (dy < -50) advance(); else if (dy > 50) back();
  }, { passive: true });

  /* ---------- boot ---------- */
  setTheme(0); setIntegrity(100);
})();
