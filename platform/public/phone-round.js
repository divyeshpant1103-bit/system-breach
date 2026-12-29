// Round 3 screen: NULL's phone. The game page calls PhoneRound.update(state, refresh).
// Everything is written with textContent. No score or point costs are shown.
(function () {
  const box = document.getElementById('phone');
  const $ = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  document.head.append($('style', '', '#phone .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:8px 0;overflow-wrap:anywhere}'
    + '#phone button,#phone input{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:9px 14px;margin:0 6px 6px 0}'
    + '#phone input{font-family:var(--mono);width:min(100%,20ch)}#phone .row{display:flex;gap:3px;margin:6px 0}'
    + '#phone .row span{flex:1;min-width:0;max-width:36px;text-align:center;padding:6px 0;border-radius:4px;background:var(--line);font-family:var(--mono)}'
    + '#phone .row .g{background:#2f9e66}#phone .row .a{background:#ffb02e;color:#15111d}#phone .null{color:var(--bad);font-family:var(--mono);min-height:1.5em}'));

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let shown = null, loading = false, timer = null;

  function reward(data) {
    const card = $('div', 'card');
    card.append($('p', 'label', 'Recovered from NULL’s account'),
      $('p', '', 'From ' + data.insider + ': “I gave you the keys. The word is ' + data.word + '.”'));
    return card;
  }

  async function hints(holder) {
    const data = await (await fetch('/api/challenges')).json();
    const ch = (data.challenges || []).find(c => c.slug === 'r3-crack');
    if (!ch) return;
    const next = ch.hints.find(h => !h.bought);
    const nodes = ch.hints.filter(h => h.bought).map(h => $('p', 'card', 'Hint ' + h.level + ': ' + h.text));
    if (next) {
      const b = $('button', '', 'Hint ' + next.level); b.type = 'button';
      b.onclick = async () => { await post('/api/hint', { challenge: 'r3-crack', level: next.level }); hints(holder); };
      nodes.push(b);
    }
    holder.replaceChildren(...nodes);
  }

  function draw(data, refresh) {
    const talk = $('p', 'null', 'NULL: That is not yours. Put it down.'); talk.setAttribute('role', 'status');
    const tabs = $('div'), view = $('div', 'card', 'Open an app.'), rows = $('div'), holder = $('div');
    for (const app of data.apps) {
      const b = $('button', '', app.name); b.type = 'button';
      b.onclick = () => view.replaceChildren(...app.items.map(line => $('p', '', line)));
      tabs.append(b);
    }
    const form = $('form'), input = $('input'), go = $('button', '', 'Break in');
    input.maxLength = data.length; input.autocomplete = 'off'; input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off'); input.setAttribute('aria-label', 'Password');
    form.append(input, go);

    function lock(seconds) {
      clearInterval(timer);
      const end = Date.now() + seconds * 1000;
      const tick = () => {
        const left = Math.ceil((end - Date.now()) / 1000);
        go.disabled = left > 0;
        go.textContent = left > 0 ? 'Locked ' + left + 's' : 'Break in';
        if (left <= 0) clearInterval(timer);
      };
      if (seconds) { timer = setInterval(tick, 500); tick(); }
    }

    form.onsubmit = async e => {
      e.preventDefault();
      const guess = input.value.trim();
      if (!guess || go.disabled) return;
      try {
        const res = await post('/api/phone', { guess });
        const r = await res.json();
        if (!res.ok) { talk.textContent = r.error; if (r.wait) lock(r.wait); return; }
        const row = $('div', 'row');
        [...guess].forEach((c, i) => {
          const cell = $('span', r.marks[i], c);
          cell.title = r.marks[i] === 'g' ? 'right spot' : r.marks[i] === 'a' ? 'wrong spot' : 'not there';
          row.append(cell);
        });
        rows.append(row);
        if (r.correct) { refresh(); return; }
        const close = r.marks.filter(m => m === 'g').length / r.marks.length;
        talk.textContent = 'NULL: ' + (close > 0.7 ? 'Stop. You are far too close.' : close > 0.4 ? 'Warm. I do not like warm.' : 'Cold. Humans are adorable.');
        lock(r.wait);
      } catch (err) { talk.textContent = 'Cannot reach the server. Tell a volunteer.'; }
    };

    box.replaceChildren($('p', 'label', 'The phone NULL forgot'), talk, tabs, view,
      $('p', '', 'The password is ' + data.length + ' characters. Capitals matter. Green: right spot. Amber: wrong spot.'), rows, form, holder);
    lock(data.wait);
    hints(holder);
  }

  async function update(state, refresh) {
    const round = state.status === 'running' ? state.current_round : null;
    if (round !== 3 && round !== 4) { box.hidden = true; return; }
    if (shown === round || loading) return;
    loading = true;
    try {
      const res = await fetch('/api/phone');
      if (res.ok) {
        const data = await res.json();
        if (data.solved) box.replaceChildren(reward(data)); else draw(data, refresh);
        box.hidden = false;
      } else box.hidden = true;
      if (res.ok || res.status === 403) shown = round;
    } catch (err) {
      box.hidden = false;
      box.textContent = 'Could not load the phone. Retrying...';
    }
    loading = false;
  }

  window.PhoneRound = { update };
})();
