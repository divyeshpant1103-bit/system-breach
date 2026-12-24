// Round 1 screen: riddle, 16 QR codes, flag box. The game page calls MazeRound.update(state).
(function () {
  const box = document.getElementById('maze');
  const $ = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  let loaded = false, loading = false, onSolved = () => {};
  let calm;

  function face(mood) {
    const el = document.getElementById('mazeNull');
    if (!el || !window.NullFace) return;
    window.NullFace.mount(el, mood);
    el.className = '';
    void el.offsetWidth; // restart the movement
    el.className = 'move-' + mood;
    clearTimeout(calm);
    if (mood === 'smug') calm = setTimeout(() => face('idle'), 3000);
  }

  function draw(maze) {
    const guard = $('div'); guard.id = 'mazeNull';
    const bubble = $('div', 'bubble');
    bubble.append(
      $('p', 'label', 'Start here'),
      $('p', 'riddle', maze.start),
      $('p', 'help', 'Solve the riddle, tap that room, and scan its code with your phone.'),
    );
    const brief = $('div', 'brief'); brief.append(guard, bubble);

    const big = $('button', 'big-qr'); big.type = 'button'; big.hidden = true;
    const bigImg = $('img'); const bigName = $('span');
    big.append(bigImg, bigName);
    big.onclick = () => { big.hidden = true; };

    const grid = $('div', 'rooms');
    for (const room of maze.rooms) {
      const card = $('button', 'room'); card.type = 'button';
      const img = $('img'); img.alt = 'QR code for ' + room.name;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(room.svg);
      card.append(img, $('span', '', room.name));
      card.onclick = () => { card.classList.add('seen'); bigImg.src = img.src; bigName.textContent = room.name + ' (tap to close)'; big.hidden = false; };
      grid.append(card);
    }

    const form = $('form', 'flag');
    const input = $('input'); input.placeholder = 'FLAG{...}'; input.maxLength = 200; input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Flag');
    const send = $('button', '', 'Submit flag'); send.type = 'submit';
    const msg = $('p'); msg.id = 'mazeMsg'; msg.setAttribute('role', 'status');
    const say = (text, kind) => { msg.textContent = text; msg.className = kind || ''; };
    form.append(input, send);

    form.onsubmit = async (e) => {
      e.preventDefault();
      const flag = input.value.trim();
      if (!flag) return;
      send.disabled = true;
      try {
        const res = await fetch('/api/submit', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ challenge: maze.challenge, flag }),
        });
        const data = await res.json();
        if (data.correct) { face('impressed'); say('Correct! The first lock is open.', 'good'); onSolved(); }
        else if (res.ok) {
          face('smug');
          say('Wrong flag. ' + (data.free_attempts_left > 0
            ? data.free_attempts_left + ' free tries left.'
            : data.penalty ? 'You lost ' + data.penalty + ' points.' : 'The next wrong one costs points.'), 'bad');
        onSolved();
        } else say(data.error || 'Could not submit.', 'bad');
      } catch (err) {
        say('Cannot reach the server. Tell a volunteer.', 'bad');
      }
      send.disabled = false;
    };

    box.replaceChildren(brief, form, msg, grid, big);
    face('idle');
  }

  async function update(state, refresh) {
    onSolved = refresh;
    const open = state.status === 'running' && state.current_round === 1;
    box.hidden = !open;
    if (!open || loaded || loading) return;
    loading = true;
    try {
      const res = await fetch('/api/maze');
      if (res.ok) { draw(await res.json()); loaded = true; }
      else box.textContent = (await res.json()).error;
    } catch (err) {
      box.textContent = 'Could not load the maze. Retrying...';
    }
    loading = false;
  }

  window.MazeRound = { update };
})();
