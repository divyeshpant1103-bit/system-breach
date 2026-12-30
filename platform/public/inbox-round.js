// Round 2 screen. The game page calls InboxRound.update(state, refresh).
(function () {
  // Display text only. The real deductions are stored in the database.
  const HINT_COSTS = { 1: 10, 2: 15 };
  const WRONG_COST = 5;
  const FREE_TRIES = 3;

  const box = document.getElementById('inbox');
  const $ = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const style = $('style', '', '#inbox .card,#inbox details{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:8px;text-align:left}'
    + '#inbox summary{cursor:pointer}#inbox .body{white-space:pre-line;margin:10px 0}#inbox ul{padding-left:20px}'
    + '#inbox button{background:none;border:1px solid var(--accent);border-radius:10px;padding:8px 14px;margin:0 8px 8px 0}'
    + '#inbox .wrong summary,#inbox .wrong .body{opacity:.45}#inbox .wrong summary{text-decoration:line-through}');
  document.head.append(style);
  let shown = null, loading = false;

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  function crossOut(d) {
    d.classList.add('wrong');
    const pick = d.querySelector('button');
    if (pick) pick.remove();
  }

  function mail(m, challenge, ui, refresh) {
    const d = $('details');
    d.append($('summary', '', 'Mail ' + m.id + ': ' + m.subject + ' (from ' + m.from + ')'), $('p', 'body', m.body));
    if (challenge) {
      const pick = $('button', '', 'This one is human'); pick.type = 'button';
      pick.onclick = async () => {
        if (pick.dataset.sure !== '1') { pick.dataset.sure = '1'; pick.textContent = 'Tap again to confirm mail ' + m.id; return; }
        pick.dataset.sure = ''; pick.textContent = 'This one is human';
        d.append(ui.msg);
        ui.say('Checking...');
        try {
          const res = await post('/api/submit', { challenge, flag: String(m.id) });
          const data = await res.json();
          ui.showTries(data);
          if (data.correct) { ui.say('Correct!'); refresh(); }
          else if (res.ok) {
            crossOut(d);
            ui.say(data.costs_marks
              ? 'Wrong mail. ' + WRONG_COST + ' points have been deducted.'
              : 'Wrong mail. No points were deducted.');
          }
          else ui.say(data.retry_after ? 'Please wait ' + data.retry_after + ' seconds, then try again.' : data.error);
        } catch (err) { ui.say('Cannot reach the server. Tell a volunteer.'); }
      };
      d.append(pick);
    }
    return d;
  }

  async function hints(challenge, holder, ui) {
    const data = await (await fetch('/api/challenges')).json();
    const ch = (data.challenges || []).find(c => c.slug === challenge);
    if (!ch) return;
    ui.showTries(ch);
    holder.replaceChildren(...ch.hints.map(h => {
      if (h.bought) return $('p', 'card', 'Hint ' + h.level + ': ' + h.text);
      const b = $('button', '', 'Hint ' + h.level + ' (costs ' + HINT_COSTS[h.level] + ' points)'); b.type = 'button';
      b.onclick = async () => {
        const res = await post('/api/hint', { challenge, level: h.level });
        if (res.ok) hints(challenge, holder, ui);
        else { holder.after(ui.msg); ui.say((await res.json()).error); }
      };
      return b;
    }));
  }

  function draw(data, refresh) {
    const msg = $('p'); msg.setAttribute('role', 'status');
    const count = $('p');
    const ui = {
      msg,
      say: text => { msg.textContent = text; },
      showTries: info => {
        if (info.wrong_attempts != null)
          count.textContent = 'Wrong tries so far: ' + info.wrong_attempts + ' | Free tries left: ' + info.free_attempts_left;
      }
    };
    const nodes = [];
    if (data.challenge) {
      const notice = $('div', 'card'), list = $('ul');
      list.append(...data.notice.map(line => $('li', '', line)));
      notice.append($('p', 'label', 'Club notice'), list);
      const rule = $('p', '', 'You have ' + FREE_TRIES + ' free tries. After that, each wrong pick costs ' + WRONG_COST + ' points.');
      const holder = $('div');
      nodes.push(notice, rule, count, holder, msg);
      hints(data.challenge, holder, ui);
    } else nodes.push($('p', 'label', 'The human mail from Round 2'));
    const wrong = new Set(data.wrong_picks || []);
    const mails = data.mails.map(m => {
      const d = mail(m, data.challenge, ui, refresh);
      if (wrong.has(String(m.id))) crossOut(d);
      return d;
    });
    box.replaceChildren(...nodes, ...mails);
  }

  async function update(state, refresh) {
    const round = state.status === 'running' ? state.current_round : null;
    const open = round === 2 || round === 3;
    box.hidden = !open;
    if (!open || shown === round || loading) return;
    loading = true;
    try {
      const res = await fetch('/api/inbox');
      if (res.ok) { draw(await res.json(), refresh); shown = round; }
    } catch (err) {
      box.textContent = 'Could not load the mails. Retrying...';
    }
    loading = false;
  }

  window.InboxRound = { update };
})();