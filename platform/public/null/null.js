// NULL, the rogue AI mascot. One source of truth for every expression.
//
// In the browser:   NullFace.svg('smug')            -> SVG markup (string)
//                   NullFace.mount(element, 'angry') -> puts NULL inside element
//                   NullFace.moods                   -> list of mood names
// In Node:          require('./null.js').svg('idle')   (scripts/build-null-assets.js uses this)
//
// All drawing is plain SVG, so it scales to any size and needs no image files.
(function (root) {
  'use strict';

  var OUTLINE = '#0d0a14';

  // Glow colour of the screen face for each mood.
  var COLOR = {
    idle: '#b57bff',
    smug: '#e08bff',
    angry: '#ff4d6d',
    shocked: '#ffe08a',
    glitch: '#5ef2ff',
    defeated: '#8a80a3',
    impressed: '#7be0a5',
    typing: '#b57bff',
  };

  var LABEL = {
    idle: 'Watching you',
    smug: 'Wrong again',
    angry: 'Not the guard',
    shocked: 'Impossible',
    glitch: 'Signal lost',
    defeated: 'System restored',
    impressed: 'Fine. You win this one',
    typing: 'Typing...',
  };

  var SCREEN = '#0f0b18';

  // The part of the face drawn inside the screen (eyes, brows, mouth). Screen area is x 44-156, y 52-118.
  function face(mood, c) {
    var st = function (w) { return 'stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" fill="none"'; };
    var stroke = st(4);
    var eyes = function (extra) {
      return '<g filter="url(#nglow)" fill="' + c + '">' +
        '<rect class="n-eye" x="63" y="68" width="24" height="28" rx="12"/>' +
        '<rect class="n-eye" x="113" y="68" width="24" height="28" rx="12"/></g>' + (extra || '');
    };
    var shine = '<g fill="#fff" opacity=".9"><circle cx="70" cy="76" r="3.5"/><circle cx="120" cy="76" r="3.5"/></g>';

    switch (mood) {
      case 'idle':
        return eyes(shine) + '<path filter="url(#nglow)" d="M89 106 Q100 111 111 106" ' + stroke + '/>';

      case 'smug': // half-closed eyes and a smirk
        return eyes() +
          '<rect x="58" y="62" width="34" height="19" fill="' + SCREEN + '"/><rect x="108" y="62" width="34" height="19" fill="' + SCREEN + '"/>' +
          '<g filter="url(#nglow)"><path d="M62 81 H88 M112 81 H138" ' + stroke + '/>' +
          '<path d="M86 105 Q104 114 120 100" ' + stroke + '/></g>';

      case 'angry': // slanted brows, small eyes, frown
        return '<g filter="url(#nglow)" fill="' + c + '"><rect x="64" y="74" width="22" height="20" rx="10"/><rect x="114" y="74" width="22" height="20" rx="10"/></g>' +
          '<polygon points="58,62 92,62 92,82" fill="' + SCREEN + '"/><polygon points="142,62 108,62 108,82" fill="' + SCREEN + '"/>' +
          '<g filter="url(#nglow)"><path d="M60 66 L90 80 M140 66 L110 80" ' + st(5) + '/>' +
          '<path d="M86 111 Q100 101 114 111" ' + stroke + '/></g>';

      case 'shocked': // ring eyes, small open mouth
        return '<g filter="url(#nglow)"><circle cx="75" cy="82" r="13" ' + st(5) + '/><circle cx="125" cy="82" r="13" ' + st(5) + '/>' +
          '<circle cx="75" cy="82" r="3.5" fill="' + c + '"/><circle cx="125" cy="82" r="3.5" fill="' + c + '"/>' +
          '<ellipse cx="100" cy="106" rx="7" ry="6" ' + stroke + '/></g>';

      case 'glitch': // doubled, offset eyes, slice bars, zigzag mouth
        return '<g class="n-jit">' +
          '<g fill="#ff4dd8" opacity=".85"><rect x="68" y="66" width="24" height="28" rx="12"/><rect x="118" y="66" width="24" height="28" rx="12"/></g>' +
          '<g filter="url(#nglow)" fill="' + c + '"><rect x="63" y="68" width="24" height="28" rx="12"/><rect x="113" y="68" width="24" height="28" rx="12"/></g>' +
          '<g fill="#fff" opacity=".22"><rect x="44" y="76" width="112" height="4"/><rect x="44" y="96" width="112" height="6"/></g>' +
          '<g fill="' + c + '"><rect x="132" y="58" width="10" height="5"/><rect x="50" y="108" width="14" height="5"/></g>' +
          '<path filter="url(#nglow)" d="M82 107 l6 -6 l6 8 l6 -8 l6 8 l6 -8 l6 6" ' + st(3.5) + '/></g>';

      case 'defeated': // X eyes, wavy mouth
        return '<g filter="url(#nglow)"><path d="M65 72 L85 92 M85 72 L65 92 M115 72 L135 92 M135 72 L115 92" ' + st(5) + '/>' +
          '<path d="M82 108 q4 -6 8 0 t8 0 t8 0 t8 0" ' + st(3.5) + '/></g>';

      case 'impressed': // happy arcs and a small smile
        return '<g filter="url(#nglow)"><path d="M63 92 Q75 68 87 92 M113 92 Q125 68 137 92" ' + st(6) + '/>' +
          '<path d="M86 103 Q100 116 114 103" ' + stroke + '/></g>';

      case 'typing': // three bouncing dots
        return '<g filter="url(#nglow)" fill="' + c + '"><circle class="n-dot" cx="76" cy="88" r="7"/><circle class="n-dot n-d2" cx="100" cy="88" r="7"/><circle class="n-dot n-d3" cx="124" cy="88" r="7"/></g>';
    }
    return '';
  }

  var CSS =
    '.n-float{animation:nfloat 3s ease-in-out infinite alternate}' +
    '@keyframes nfloat{from{transform:translateY(0)}to{transform:translateY(-4px)}}' +
    '.n-eye,.n-dot{transform-box:fill-box;transform-origin:center}' +
    '.n-eye{animation:nblink 5s infinite}' +
    '@keyframes nblink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.08)}}' +
    '.n-pulse{animation:npulse 1.6s ease-in-out infinite}' +
    '@keyframes npulse{0%,100%{opacity:1}50%{opacity:.45}}' +
    '.n-jit{animation:njit .35s steps(2) infinite}' +
    '@keyframes njit{0%{transform:translate(0,0)}50%{transform:translate(2px,-1px)}100%{transform:translate(-2px,1px)}}' +
    '.n-dot{animation:ndot 1s ease-in-out infinite}.n-d2{animation-delay:.15s}.n-d3{animation-delay:.3s}' +
    '@keyframes ndot{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-8px)}}' +
    '@media (prefers-reduced-motion:reduce){.n-float,.n-eye,.n-pulse,.n-jit,.n-dot{animation:none}}';

  // Returns NULL as an SVG string. opts: { animate: true|false, size: pixels (optional) }
  function svg(mood, opts) {
    opts = opts || {};
    if (!COLOR[mood]) mood = 'idle';
    var c = COLOR[mood];
    var animate = opts.animate !== false;
    var size = opts.size ? ' width="' + opts.size + '" height="' + opts.size + '"' : '';
    var down = mood === 'defeated';
    var stroke5 = 'stroke="' + OUTLINE + '" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"';

    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"' + size + ' role="img" aria-label="NULL, ' + mood + '">' +
      '<title>NULL: ' + LABEL[mood] + '</title>' +
      (animate ? '<style>' + CSS + '</style>' : '') +
      '<defs>' +
        '<linearGradient id="nhead" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a4690"/><stop offset="1" stop-color="#2d2250"/></linearGradient>' +
        '<linearGradient id="nbody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f2452"/><stop offset="1" stop-color="#1c1532"/></linearGradient>' +
        '<pattern id="nscan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.4" fill="#fff" opacity=".05"/></pattern>' +
        '<filter id="nglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>' +
      '<ellipse cx="100" cy="190" rx="46" ry="6" fill="#000" opacity=".35"/>' +
      '<g' + (animate ? ' class="n-float"' : '') + '>' +
        // arms
        '<rect x="38" y="138" width="20" height="34" rx="10" fill="#3a2d63" ' + stroke5 + '/>' +
        '<rect x="142" y="138" width="20" height="34" rx="10" fill="#3a2d63" ' + stroke5 + '/>' +
        // body with the null symbol on the chest
        '<path d="M68 128 L132 128 Q144 128 144 142 L140 176 Q139 188 126 188 L74 188 Q61 188 60 176 L56 142 Q56 128 68 128 Z" fill="url(#nbody)" ' + stroke5 + '/>' +
        '<g filter="url(#nglow)" fill="none" stroke="' + c + '" stroke-width="3.5" stroke-linecap="round"><circle cx="100" cy="158" r="10"/><path d="M93 166 L107 150"/></g>' +
        // antenna
        (down
          ? '<path d="M100 42 Q100 28 114 26" ' + stroke5 + ' fill="none"/><circle cx="118" cy="28" r="8" fill="' + c + '" ' + stroke5 + '/>'
          : '<path d="M100 42 L100 24" ' + stroke5 + ' fill="none"/><circle class="' + (animate ? 'n-pulse' : '') + '" cx="100" cy="17" r="8.5" fill="' + c + '" ' + stroke5 + ' filter="url(#nglow)"/>') +
        // side pods
        '<rect x="14" y="68" width="18" height="38" rx="8" fill="#3a2d63" ' + stroke5 + '/>' +
        '<rect x="168" y="68" width="18" height="38" rx="8" fill="#3a2d63" ' + stroke5 + '/>' +
        // head
        '<rect x="28" y="40" width="144" height="94" rx="28" fill="url(#nhead)" ' + stroke5 + '/>' +
        '<path d="M42 62 Q42 50 56 49 L92 49" fill="none" stroke="#9a86d6" stroke-width="3" stroke-linecap="round" opacity=".65"/>' +
        // screen
        '<rect x="44" y="52" width="112" height="66" rx="18" fill="' + SCREEN + '" ' + stroke5 + '/>' +
        '<rect x="46" y="54" width="108" height="62" rx="16" fill="none" stroke="' + c + '" stroke-width="1.5" opacity=".35"/>' +
        '<g>' + face(mood, c) + '</g>' +
        '<rect x="44" y="52" width="112" height="66" rx="18" fill="url(#nscan)"/>' + // scanlines over everything, so eyelids blend in
        // screws
        '<g fill="#1a1230" stroke="' + OUTLINE + '" stroke-width="2"><circle cx="38" cy="124" r="3.2"/><circle cx="162" cy="124" r="3.2"/></g>' +
      '</g></svg>';
  }

  function mount(el, mood, opts) { el.innerHTML = svg(mood, opts); } // safe: svg() only uses our own constants

  var api = { svg: svg, mount: mount, moods: Object.keys(COLOR), labels: LABEL, colors: COLOR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NullFace = api;
})(typeof window !== 'undefined' ? window : this);
