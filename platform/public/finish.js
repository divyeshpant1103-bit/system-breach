// Finish screen. The game page calls FinishScreen.update(state). NULL is only "defeated" if Round 4 was cleared.
(function () {
  const box = document.getElementById('finish');
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  let drawn = false;

  function update(state) {
    const done = state.status === 'finished';
    box.hidden = !done;
    document.getElementById('status').hidden = done;
    if (!done || drawn) return;
    drawn = true;

    const won = state.rounds[state.rounds.length - 1].state === 'cleared';
    const face = el('div');
    face.style.cssText = 'width:180px;margin:0 auto 16px';
    box.style.cssText = 'text-align:center;padding:24px 0';
    box.replaceChildren(
      face,
      el('h2', '', won ? 'NULL is defeated' : 'Time is up'),
      el('p', 'code', won ? 'NULL: Impossible… my system… is yours again.' : 'NULL: Too slow. I am still here.'),
      el('p', 'help', 'Thank you for playing Hack & Seek. Wait for the organisers to announce the results.'),
    );
    if (window.NullFace) window.NullFace.mount(face, won ? 'defeated' : 'smug');
  }

  window.FinishScreen = { update };
})();
