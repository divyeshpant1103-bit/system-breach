// NULL's line and a "What to do" box for the running round. The game page calls RoundIntro.update(state).
(function () {
  const INTROS = {
    1: { line: 'Sixteen doors. Fifteen lead nowhere. Good luck.', steps: [
      'Solve the riddle below to find the right room.',
      'Tap that room and scan its QR code with your phone.',
      'Type the flag it gives you and press Submit flag.'] },
    2: { line: 'My machines wrote these emails. Can you spot the human?', steps: [
      'Read the emails carefully.',
      'Find the one written by a human.',
      'Note what it gives away. You will need it.'] },
    3: { line: 'My admin account is locked. You will never guess the key.', steps: [
      'Study the made-up profile.',
      'Use its clues to guess the password.',
      'Open the admin account and remember the secret word inside.'] },
    4: { line: 'Three locks stand between you and your system.', steps: [
      'Open all three locks, in any order.',
      'Two locks: trick NULL into saying the word. The chat box never opens a lock.',
      'Admin lock: type the secret word. Then submit the flag that appears.'] },
  };

  const style = document.createElement('style');
  style.textContent = '#intro { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px 18px; margin-bottom: 14px; }'
    + ' #intro .say { font-family: var(--mono); color: var(--accent); margin-bottom: 8px; }'
    + ' #intro ol { padding-left: 20px; margin-top: 4px; }';
  document.head.append(style);

  const box = document.getElementById('intro');
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  let shown = null;

  function update(state) {
    const intro = state.status === 'running' ? INTROS[state.current_round] : null;
    box.hidden = !intro;
    if (!intro || shown === state.current_round) return;
    shown = state.current_round;
    const list = el('ol');
    list.append(...intro.steps.map(step => el('li', '', step)));
    box.replaceChildren(el('p', 'say', 'NULL: ' + intro.line), el('p', 'label', 'What to do'), list);
  }

  window.RoundIntro = { update };
})();
