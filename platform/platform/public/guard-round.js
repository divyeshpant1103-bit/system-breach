// Round 4 screen: the locks, a chat with NULL, then the flag. The game page calls GuardRound.update(state).
(function () {
  const box = document.getElementById('guard');
  const $ = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  let ui = null, loading = false, onSolved = () => {};

  const face = mood => window.NullFace && window.NullFace.mount(ui.face, mood);
  const say = (el, text, kind) => { el.textContent = text; el.className = 'note ' + (kind || ''); };

  async function send(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json() };
  }

  function row(placeholder, label) {
    const form = $('form', 'flag');
    const input = $('input'); input.placeholder = placeholder; input.maxLength = 200; input.autocomplete = 'off';
    input.setAttribute('aria-label', placeholder);
    const button = $('button', '', label); button.type = 'submit';
    form.append(input, button);
    return { form, input, button };
  }

  function lockCard(lock) {
    const card = $('div', 'lock');
    const title = $('h3', '', lock.title);
    const note = $('p', 'note');
    const hint = $('p', 'help');
    card.append(title, $('p', 'help', lock.lesson));
    card.append(hint);

    const reply = $('p', 'code');
    let tools, skip = null;
    const attempt = async (answer, extra) => {
      try {
        const { ok, data } = await send('/api/defuse', { lock: lock.id, answer, ...extra });
        if (!ok) return say(note, data.error, 'bad');
        if (data.reply) reply.textContent = 'NULL: ' + data.reply;
        if (data.correct) face('shocked');
        else { face('smug'); say(note, data.reply ? 'NULL did not say it.' : 'Wrong. NULL keeps deleting.', 'bad'); }
        show(data);
      } catch (err) {
        say(note, 'Cannot reach the server. Tell a volunteer.', 'bad');
      }
    };
    const r = lock.ai ? row('Message to NULL', 'Send') : row('Your answer', 'Unlock');
    r.input.maxLength = 100; // the server's limit for a lock
    r.form.onsubmit = (e) => { e.preventDefault(); if (r.input.value.trim()) attempt(r.input.value.trim()); };
    tools = r.form;
    card.append(tools, reply, note);
    if (lock.ai) {
      skip = $('button', 'skip', 'Skip this lock'); skip.type = 'button'; skip.hidden = true;
      skip.onclick = () => attempt('skip', { bypass: true });
      card.append(skip);
    }
    ui.locks[lock.id] = { card, title, note, hint, tools, skip };
    return card;
  }

  // Redraw only what changes, so typing is never interrupted.
  function show(data) {
    ui.bar.value = data.deleted;
    ui.percent.textContent = 'System deleted: ' + data.deleted + '%';
    for (const lock of data.locks) {
      const el = ui.locks[lock.id];
      el.hint.textContent = lock.hint ? 'Hint: ' + lock.hint : '';
      el.card.classList.toggle('open', lock.open);
      el.tools.hidden = lock.open;
      if (el.skip) el.skip.hidden = !data.bypass || lock.open;
      if (lock.open) say(el.note, 'Unlocked \u2713', 'good');
    }
    if (data.flag) {
      ui.final.hidden = false;
      ui.flagText.textContent = 'Shutdown defused. Your flag: ' + data.flag;
      face('defeated');
    }
  }

  function chatBox(history) {
    const wrap = $('div');
    const log = $('div', 'log'); log.setAttribute('aria-live', 'polite');
    const add = (role, text) => { log.append($('p', 'msg ' + role, text)); log.scrollTop = log.scrollHeight; };
    const chat = row('Talk to NULL', 'Send');
    const left = $('p', 'help', history.left + ' messages left');
    const note = $('p', 'note');
    chat.form.onsubmit = async (e) => {
      e.preventDefault();
      const message = chat.input.value.trim();
      if (!message) return;
      chat.button.disabled = true;
      try {
        const { ok, data } = await send('/api/chat', { message });
        if (ok) {
          add('user', message); add('bot', data.reply);
          chat.input.value = '';
          left.textContent = data.left + ' messages left';
          say(note, '');
        } else say(note, data.error, 'bad');
      } catch (err) {
        say(note, 'Cannot reach the server. Tell a volunteer.', 'bad');
      }
      chat.button.disabled = false;
    };
    wrap.append(log, chat.form, left, note);
    setTimeout(() => { for (const m of history.messages) add(m.role, m.text); });
    return wrap;
  }

  function draw(data, history) {
    ui = { face: $('div'), bar: $('progress'), percent: $('p', 'help'), locks: {}, final: $('div'), flagText: $('p', 'code puzzle') };
    ui.face.id = 'guardNull';
    ui.bar.max = 100;
    const grid = $('div', 'locks');
    for (const lock of data.locks) grid.append(lockCard(lock));

    const flag = row('FLAG{...}', 'Submit flag');
    const note = $('p', 'note');
    flag.form.onsubmit = async (e) => {
      e.preventDefault();
      const value = flag.input.value.trim();
      if (!value) return;
      try {
        const { ok, data: r } = await send('/api/submit', { challenge: data.challenge, flag: value });
        if (r.correct) say(note, 'Correct! You took the system back.', 'good');
        else say(note, ok ? 'Wrong flag.' : r.error, 'bad');
        onSolved();
      } catch (err) {
        say(note, 'Cannot reach the server. Tell a volunteer.', 'bad');
      }
    };
    ui.final.hidden = true;
    ui.final.append(ui.flagText, flag.form, note);

    box.replaceChildren(ui.face, ui.percent, ui.bar, ui.final, grid, chatBox(history));
    face('angry');
  }

  async function update(state, refresh) {
    onSolved = refresh;
    const open = state.status === 'running' && state.current_round === 4;
    box.hidden = !open;
    if (!open || loading) return;
    loading = true;
    try {
      const res = await fetch('/api/defuse');
      if (res.ok) {
        const data = await res.json();
        if (!ui) draw(data, await (await fetch('/api/chat')).json());
        show(data);
      }
    } catch (err) { /* the page asks again in 10 seconds */ }
    loading = false;
  }

  window.GuardRound = { update };
})();
