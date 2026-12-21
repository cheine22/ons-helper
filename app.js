/* Ons — family score keeper.
   One game at a time, kept in this browser's localStorage so a reload picks
   up where the table left off. No server, no dependencies. */
(() => {
  'use strict';

  /* ---------- Rules and roster ---------- */

  // As in other contract rummies, points are what is left in your hand, so
  // the lowest total is ahead. Set to false if the highest total should win.
  const LOW_SCORE_WINS = true;

  const STORAGE_KEY = 'ons.game.v1';
  const MAX_DIGITS = 3;
  // Lane length in the standings stands for at least this many points, so a
  // close game looks close.
  const MIN_SPREAD = 50;

  const S = 'spade', H = 'heart', D = 'diamond', C = 'club';
  const SUITS = [S, H, D, C];

  // Always listed in this order.
  const PLAYERS = [
    { name: 'Dad', rank: 'K', suit: S },
    { name: 'Mom', rank: 'Q', suit: H },
    { name: 'Cole', rank: 'J', suit: C },
    { name: 'Cece', rank: 'A', suit: D },
  ];

  const set = (rank, suits) => ({ kind: 'set', cards: suits.map(s => [rank, s]) });
  const run = (ranks, suit) => ({ kind: 'run', cards: ranks.map(r => [r, suit]) });

  // The seven hands, with example cards for the picture.
  const HANDS = [
    { title: 'Two Sets', short: '2 Sets',
      groups: [set('9', [S, H, C]), set('Q', [D, S, H])] },
    { title: 'One Set & One Run', short: '1 Set, 1 Run',
      groups: [set('5', [H, C, D]), run(['8', '9', '10', 'J'], S)] },
    { title: 'Two Runs', short: '2 Runs',
      groups: [run(['3', '4', '5', '6'], D), run(['10', 'J', 'Q', 'K'], C)] },
    { title: 'Three Sets', short: '3 Sets',
      groups: [set('A', [S, H, D]), set('7', [C, H, S]), set('J', [D, C, H])] },
    { title: 'Two Sets & One Run', short: '2 Sets, 1 Run',
      groups: [set('4', [S, D, C]), set('K', [H, C, D]), run(['6', '7', '8', '9'], H)] },
    { title: 'Two Runs & One Set', short: '2 Runs, 1 Set',
      groups: [run(['2', '3', '4', '5'], C), run(['9', '10', 'J', 'Q'], D), set('8', [S, H, D])] },
    { title: 'Three Runs', short: '3 Runs',
      groups: [run(['4', '5', '6', '7'], H), run(['8', '9', '10', 'J'], S), run(['J', 'Q', 'K', 'A'], D)] },
  ];

  /* ---------- Small helpers ---------- */

  const $ = id => document.getElementById(id);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isRed = suit => suit === H || suit === D;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const ordinal = n => ['1st', '2nd', '3rd', '4th'][n - 1];

  const suitSvg = (suit, cls = '') =>
    `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 100 100" aria-hidden="true"><use href="#s-${suit}"/></svg>`;

  const crownSvg = '<svg class="crown" viewBox="0 0 100 72" aria-hidden="true"><use href="#crown"/></svg>';

  function cardHTML(rank, suit, style) {
    const idx = `<b${rank === '10' ? ' class="ten"' : ''}>${rank}</b>${suitSvg(suit)}`;
    const middle = 'JQK'.includes(rank)
      ? `<span class="face"><b>${rank}</b>${suitSvg(suit)}</span>`
      : suitSvg(suit, rank === 'A' ? 'pip ace' : 'pip');
    return `<div class="card${isRed(suit) ? ' red' : ''}" style="${style}">` +
      `<span class="idx">${idx}</span>${middle}<span class="idx btm">${idx}</span></div>`;
  }

  const pcardHTML = p =>
    `<span class="pcard${isRed(p.suit) ? ' red' : ''}"><b>${p.rank}</b>${suitSvg(p.suit)}</span>`;

  function nameList(indexes) {
    const names = indexes.map(i => PLAYERS[i].name);
    if (names.length < 2) return names[0] || '';
    return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
  }

  /* ---------- Saved game ---------- */

  // state: { v: 1, startedAt, scores: [[dad, mom, cole, cece], ...] }
  // The hand in play is scores.length; seven rows means the game is over.
  let state = loadState();

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const ok = saved && saved.v === 1 && Array.isArray(saved.scores) &&
        saved.scores.length <= HANDS.length &&
        saved.scores.every(row => Array.isArray(row) && row.length === PLAYERS.length &&
          row.every(n => Number.isInteger(n) && n >= 0));
      return ok ? saved : null;
    } catch {
      return null;
    }
  }

  function saveState() {
    try {
      if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Private browsing or a full disk: the game still works, it just won't survive a reload.
    }
  }

  /* ---------- Scoring ---------- */

  const isOver = () => state.scores.length >= HANDS.length;

  // Totals after the first `count` hands, optionally leaving one hand out.
  function totalsAfter(count, skip = -1) {
    return PLAYERS.map((_, p) =>
      state.scores.slice(0, count).reduce((sum, row, h) => sum + (h === skip ? 0 : row[p]), 0));
  }

  const beats = (a, b) => (LOW_SCORE_WINS ? a < b : a > b);

  // 1 is ahead; tied players share a place.
  const placesOf = totals => totals.map(t => 1 + totals.filter(o => beats(o, t)).length);

  const leadersOf = totals => {
    const places = placesOf(totals);
    return places.map((p, i) => (p === 1 ? i : -1)).filter(i => i >= 0);
  };

  // How far along its lane each player sits: the leader at 1, the others
  // behind in proportion to the points they trail by.
  function lanePositions(totals, handsPlayed) {
    if (!handsPlayed) return totals.map(() => 0);
    const best = totals.reduce((a, b) => (beats(b, a) ? b : a));
    const gaps = totals.map(t => Math.abs(t - best));
    const spread = Math.max(MIN_SPREAD, ...gaps);
    return gaps.map(g => 1 - g / spread);
  }

  /* ---------- Screens ---------- */

  const SCREENS = ['landing', 'game', 'standings'];
  let current = null;
  let standingsRun = 0;

  function show(name) {
    current = name;
    standingsRun++; // cancels any standings animation still queued
    if (name !== 'standings') clearFx();
    for (const id of SCREENS) $(id).classList.toggle('active', id === name);
  }

  /* ---------- 1 · Landing ---------- */

  function showLanding() {
    $('hero-fan').innerHTML = PLAYERS
      .map((p, i) => cardHTML(p.rank, p.suit, `--rot:${(i - 1.5) * 14}deg;--n:${i}`))
      .join('');
    show('landing');
  }

  function startGame() {
    state = { v: 1, startedAt: Date.now(), scores: [] };
    saveState();
    showGame();
    keepAwake();
  }

  /* ---------- 2 · Game ---------- */

  const GROUP_W = { set: 11, run: 14 }; // ems, matching styles.css
  const GROUP_H = 9.6;
  const ROW_GAP = 1.4;
  const STACK_GAP = 0.6;
  const MAX_CARD_EM = 36;
  let handBox = null;

  function showGame() {
    const n = state.scores.length;
    const hand = HANDS[n];

    $('hand-eyebrow').textContent = `Hand ${n + 1} of ${HANDS.length}`;
    $('hand-title').textContent = hand.title;
    $('next-hand-label').textContent = n === HANDS.length - 1 ? 'Finish Game' : 'Next Hand';

    const pips = $('pips');
    pips.setAttribute('aria-label', `Hand ${n + 1} of ${HANDS.length}`);
    pips.innerHTML = HANDS.map((h, i) =>
      `<li class="${i < n ? 'done' : i === n ? 'current' : 'todo'}" title="Hand ${i + 1}: ${h.short}">${i + 1}</li>`
    ).join('');

    renderHand(hand);
    renderTiles();

    // Replay the title's entrance.
    const head = $('hand-head');
    head.classList.remove('in');
    void head.offsetWidth;
    head.classList.add('in');

    show('game');
  }

  function renderHand(hand) {
    let n = 0;
    $('hand').innerHTML = hand.groups.map(group => {
      const mid = (group.cards.length - 1) / 2;
      const cards = group.cards
        .map(([rank, suit], i) => cardHTML(rank, suit, `--rot:${(i - mid) * 10}deg;--n:${n++}`))
        .join('');
      return `<div class="group fan ${group.kind}">${cards}` +
        `<span class="group-label" style="--n:${n}"><span>${group.kind}</span></span></div>`;
    }).join('');

    const widths = hand.groups.map(g => GROUP_W[g.kind]);
    const count = widths.length;
    handBox = {
      rowW: widths.reduce((a, b) => a + b, 0) + ROW_GAP * (count - 1),
      rowH: GROUP_H,
      stackW: Math.max(...widths),
      stackH: GROUP_H * count + STACK_GAP * (count - 1),
    };
    fitHand();
  }

  // Size the cards to fill the space: side by side on a wide table, stacked
  // on a tall one, whichever makes them bigger.
  function fitHand() {
    if (!handBox) return;
    const box = $('stage').getBoundingClientRect();
    if (!box.width || !box.height) return;
    const row = Math.min(box.width / handBox.rowW, box.height / handBox.rowH);
    const stack = Math.min(box.width / handBox.stackW, box.height / handBox.stackH);
    const stacked = stack > row * 1.08;
    const hand = $('hand');
    hand.classList.toggle('stacked', stacked);
    hand.style.fontSize = `${Math.min(stacked ? stack : row, MAX_CARD_EM).toFixed(2)}px`;
  }

  function renderTiles() {
    const n = state.scores.length;
    const totals = totalsAfter(n);
    const places = placesOf(totals);
    const last = state.scores[n - 1];
    const allLevel = places.every(p => p === 1);

    $('players').innerHTML = PLAYERS.map((p, i) => {
      const leader = n > 0 && !allLevel && places[i] === 1;
      const meta = n === 0 ? 'Ready' : `${allLevel ? 'Level' : ordinal(places[i])} · +${last[i]}`;
      return `<li class="ptile${leader ? ' leader' : ''}">${crownSvg}${pcardHTML(p)}` +
        `<span class="pwho"><span class="pname">${p.name}</span><span class="pmeta">${meta}</span></span>` +
        `<span class="ptotal">${totals[i]}</span></li>`;
    }).join('');
  }

  /* ---------- Score entry ---------- */

  const entry = { hand: 0, values: ['', '', '', ''], active: 0, fresh: true, base: [0, 0, 0, 0] };

  function buildFields() {
    $('fields').innerHTML = PLAYERS.map((p, i) =>
      `<button class="field" type="button" data-field="${i}">${pcardHTML(p)}` +
      `<span class="fname">${p.name}</span><span class="fsum"></span><span class="fval"></span></button>`
    ).join('');
  }

  function openEntry(handIndex) {
    const existing = state.scores[handIndex];
    entry.hand = handIndex;
    entry.values = existing ? existing.map(String) : PLAYERS.map(() => '');
    entry.base = totalsAfter(state.scores.length, handIndex);
    entry.active = 0;
    entry.fresh = true;
    $('entry-eyebrow').textContent = `Hand ${handIndex + 1} · ${HANDS[handIndex].title}`;
    $('entry-title').textContent = existing ? 'Correct the scores' : 'Enter the scores';
    renderEntry();
    openDialog($('entry'));
    document.querySelector('#fields .field').focus({ preventScroll: true });
  }

  const entryComplete = () => entry.values.every(v => v !== '');

  function renderEntry(bumped = -1) {
    const complete = entryComplete();
    document.querySelectorAll('#fields .field').forEach((field, i) => {
      const value = entry.values[i];
      field.classList.toggle('active', i === entry.active);
      field.setAttribute('aria-label', `${PLAYERS[i].name}: ${value === '' ? 'no score yet' : value}`);
      field.querySelector('.fsum').textContent = `Total ${entry.base[i] + (Number(value) || 0)}`;
      const val = field.querySelector('.fval');
      val.textContent = value === '' ? '–' : value;
      val.classList.toggle('empty', value === '');
      if (i === bumped) {
        val.classList.remove('bump');
        void val.offsetWidth;
        val.classList.add('bump');
      }
    });
    const save = $('entry-save');
    save.disabled = !complete;
    save.classList.toggle('ready', complete);
    $('key-next').textContent = complete && entry.active === PLAYERS.length - 1 ? 'Done' : 'Next';
  }

  function setActiveField(i) {
    entry.active = (i + PLAYERS.length) % PLAYERS.length;
    entry.fresh = true;
    renderEntry();
  }

  function pressKey(key) {
    const i = entry.active;
    if (key === 'next') return advanceField();
    if (key === 'back') {
      entry.values[i] = entry.fresh ? '' : entry.values[i].slice(0, -1);
    } else {
      // The first digit typed into a field replaces what was there.
      const before = entry.fresh || entry.values[i] === '0' ? '' : entry.values[i];
      if (before.length >= MAX_DIGITS) return;
      entry.values[i] = before + key;
    }
    entry.fresh = false;
    renderEntry(i);
  }

  function advanceField() {
    const last = PLAYERS.length - 1;
    if (entry.active === last) {
      if (entryComplete()) return commitEntry();
      return setActiveField(entry.values.findIndex(v => v === ''));
    }
    setActiveField(entry.active + 1);
  }

  function commitEntry() {
    if (!entryComplete()) return;
    const row = entry.values.map(Number);
    const isNewHand = entry.hand >= state.scores.length;
    state.scores[entry.hand] = row;
    saveState();
    closeDialog($('entry'));

    if (isNewHand) return showStandings(true);

    // A correction: refresh whatever is on screen underneath.
    if ($('sheet').open) renderSheet();
    if (current === 'standings') showStandings(false);
    else renderTiles();
  }

  /* ---------- 3 · Standings ---------- */

  function headline(n, now, before) {
    const final = n >= HANDS.length;
    const places = placesOf(now);
    const leaders = leadersOf(now);
    if (leaders.length === PLAYERS.length) {
      return final
        ? { title: 'A four-way tie!', sub: 'Nothing for it but a rematch' }
        : { title: 'All square', sub: 'Nothing between the four of you' };
    }
    const chasers = places.map((p, i) => (p === leaders.length + 1 ? i : -1)).filter(i => i >= 0);
    const gap = Math.abs(now[chasers[0]] - now[leaders[0]]);
    const names = nameList(leaders);
    const solo = leaders.length === 1;
    const margin = `${plural(gap, 'point')} ahead of ${nameList(chasers)}`;

    if (final) {
      return { title: solo ? `${names} wins!` : `${names} share the win!`, sub: margin };
    }
    const held = n > 1 && leadersOf(before).join() === leaders.join();
    let title;
    if (!solo) title = `${names} share the lead`;
    else if (n === 1) title = `${names} takes the early lead`;
    else if (held) title = `${names} stays in front`;
    else title = `${names} takes the lead!`;
    return { title, sub: margin };
  }

  function showStandings(animate) {
    const n = state.scores.length;
    const final = isOver();
    const before = totalsAfter(n - 1);
    const now = totalsAfter(n);
    const gained = state.scores[n - 1];
    const places = placesOf(now);
    const placesBefore = n > 1 ? placesOf(before) : null;
    const leaders = places.every(p => p === 1) ? [] : leadersOf(now);
    const posBefore = lanePositions(before, n - 1);
    const posNow = lanePositions(now, n);
    const { title, sub } = headline(n, now, before);
    const screen = $('standings');
    const play = animate && !reduceMotion;

    $('st-eyebrow').textContent = final
      ? 'Final Standings'
      : `After Hand ${n} · ${plural(HANDS.length - n, 'hand')} to play`;
    $('st-title').textContent = title;
    $('st-sub').textContent = sub;
    $('st-next').textContent = final ? 'New Game' : `Deal Hand ${n + 1}`;

    $('race').innerHTML = PLAYERS.map((p, i) => {
      const moved = placesBefore ? placesBefore[i] - places[i] : 0;
      const arrow = moved > 0 ? '<span class="move up">▲</span>' : moved < 0 ? '<span class="move down">▼</span>' : '';
      return `<div class="lane" style="--p:${play ? posBefore[i] : posNow[i]}">` +
        `<div class="lane-name">${p.name}</div>` +
        `<div class="track"><div class="runner"><div class="token">${crownSvg}${pcardHTML(p)}</div></div></div>` +
        `<div class="lane-score"><span class="total">${play ? before[i] : now[i]}</span>` +
        `<span class="slot"><span class="delta">+${gained[i]}</span>` +
        `<span class="ord">${ordinal(places[i])}${arrow}</span></span></div></div>`;
    }).join('');

    const lanes = [...$('race').children];
    const reveal = () => {
      lanes.forEach((lane, i) => {
        lane.classList.remove('moving');
        lane.classList.add('show-ord');
        lane.classList.toggle('leader', leaders.includes(i));
      });
      screen.classList.add('revealed');
    };

    screen.classList.toggle('instant', !play);
    screen.classList.remove('revealed');
    show('standings');
    const run = standingsRun;
    const later = (ms, fn) => setTimeout(() => { if (run === standingsRun) fn(); }, ms);

    if (!play) return reveal();

    // 1. What each player picked up this hand.
    lanes.forEach((lane, i) => later(350 + i * 110, () => lane.classList.add('show-delta')));

    // 2. Points fold into the totals while the cards move along their lanes.
    later(1150, () => lanes.forEach((lane, i) => {
      lane.classList.add('moving', 'take-delta');
      lane.style.setProperty('--p', posNow[i]);
      countTo(lane.querySelector('.total'), before[i], now[i], 900);
    }));

    // 3. Places, the crown and the headline.
    later(2500, () => {
      reveal();
      leaders.forEach(i => {
        const box = lanes[i].querySelector('.pcard').getBoundingClientRect();
        burst(box.left + box.width / 2, box.top + box.height / 2, final ? 26 : 16);
      });
      if (final && leaders.length) rain(54);
    });
  }

  function leaveStandings() {
    if (isOver()) {
      state = null;
      saveState();
      showLanding();
    } else {
      showGame();
    }
  }

  function countTo(el, from, to, ms) {
    if (from === to) return;
    const start = performance.now();
    const tick = now => {
      const k = Math.min(1, (now - start) / ms);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1 && el.isConnected) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- Confetti ---------- */

  const BIT_COLORS = ['#7c6af7', '#c084fc', '#3fb950', '#f5c518', '#ff5a4e', '#3d7ab5'];
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function addBit(cls, style) {
    const size = rand(10, 20).toFixed(0);
    $('fx').insertAdjacentHTML('beforeend',
      `<svg class="${cls}" viewBox="0 0 100 100" width="${size}" height="${size}" ` +
      `style="color:${pick(BIT_COLORS)};${style}"><use href="#s-${pick(SUITS)}"/></svg>`);
  }

  // Suits thrown outward from a point.
  function burst(x, y, count) {
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const reach = rand(50, 170);
      addBit('bit-burst', `left:${x}px;top:${y}px;` +
        `--dx:${(Math.cos(angle) * reach).toFixed(0)}px;` +
        `--dy:${(Math.sin(angle) * reach - 30).toFixed(0)}px;--r:${rand(-260, 260).toFixed(0)}deg`);
    }
  }

  // Suits falling the height of the screen, for the end of the game.
  function rain(count) {
    for (let i = 0; i < count; i++) {
      addBit('bit-fall', `left:${rand(0, 100).toFixed(1)}%;--dx:${rand(-70, 70).toFixed(0)}px;` +
        `--r:${rand(-540, 540).toFixed(0)}deg;--t:${rand(2.4, 4.4).toFixed(2)}s;--d:${rand(0, 1.9).toFixed(2)}s`);
    }
  }

  function clearFx() {
    $('fx').textContent = '';
  }

  $('fx').addEventListener('animationend', e => e.target.remove());

  /* ---------- Score sheet ---------- */

  function renderSheet() {
    const n = state.scores.length;
    const totals = totalsAfter(n);
    const leaders = n && !placesOf(totals).every(p => p === 1) ? leadersOf(totals) : [];

    $('sheet-eyebrow').textContent = isOver() ? 'Final' : `Hand ${n + 1} of ${HANDS.length} in play`;

    const head = `<thead><tr><th scope="col">Hand</th>` +
      PLAYERS.map(p => `<th scope="col">${p.name}</th>`).join('') + `<th></th></tr></thead>`;

    const rows = HANDS.map((hand, h) => {
      const label = `<th scope="row"><span class="hn">${h + 1}</span>${hand.short}`;
      const row = state.scores[h];
      if (!row) {
        const now = h === n;
        return `<tr class="${now ? 'now' : 'todo'}">${label}${now ? '<span class="tag">In play</span>' : ''}</th>` +
          PLAYERS.map(() => '<td>–</td>').join('') + '<td class="act"></td></tr>';
      }
      const best = row.reduce((a, b) => (beats(b, a) ? b : a));
      return `<tr>${label}</th>` +
        row.map(score => `<td${score === best ? ' class="best"' : ''}>${score}</td>`).join('') +
        `<td class="act"><button class="edit" type="button" data-edit="${h}" aria-label="Edit hand ${h + 1}">Edit</button></td></tr>`;
    }).join('');

    const foot = `<tfoot><tr><th scope="row">Total</th>` +
      totals.map((t, i) => `<td${leaders.includes(i) ? ' class="lead"' : ''}>${t}</td>`).join('') +
      `<td></td></tr></tfoot>`;

    $('sheet-table').innerHTML = `${head}<tbody>${rows}</tbody>${foot}`;
  }

  function openSheet() {
    renderSheet();
    openDialog($('sheet'));
  }

  /* ---------- Dialogs ---------- */

  function openDialog(dialog) {
    dialog.classList.remove('closing');
    if (!dialog.open) dialog.showModal();
  }

  function closeDialog(dialog) {
    if (!dialog.open || dialog.classList.contains('closing')) return;
    dialog.classList.add('closing');
    setTimeout(() => {
      dialog.classList.remove('closing');
      dialog.close();
    }, reduceMotion ? 0 : 180);
  }

  document.querySelectorAll('dialog.modal').forEach(dialog => {
    // Escape and a tap on the dimmed backdrop both close, with the same exit.
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      closeDialog(dialog);
    });
    dialog.addEventListener('click', e => {
      if (e.target === dialog) closeDialog(dialog);
    });
  });

  /* ---------- Keep the screen awake during a game ---------- */

  let wakeLock = null;

  async function keepAwake() {
    if (!state || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // Low Power Mode and some browsers refuse; nothing to do.
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') keepAwake();
  });

  /* ---------- Wiring ---------- */

  $('start-game').addEventListener('click', startGame);
  $('next-hand').addEventListener('click', () => openEntry(state.scores.length));
  $('open-sheet').addEventListener('click', openSheet);
  $('st-sheet').addEventListener('click', openSheet);
  $('st-next').addEventListener('click', leaveStandings);
  $('sheet-close').addEventListener('click', () => closeDialog($('sheet')));

  $('sheet-table').addEventListener('click', e => {
    const button = e.target.closest('[data-edit]');
    if (button) openEntry(Number(button.dataset.edit));
  });

  $('end-game').addEventListener('click', () => openDialog($('confirm')));
  $('confirm-no').addEventListener('click', () => closeDialog($('confirm')));
  $('confirm-yes').addEventListener('click', () => {
    closeDialog($('confirm'));
    state = null;
    saveState();
    if (wakeLock) wakeLock.release().catch(() => {});
    showLanding();
  });

  buildFields();
  $('fields').addEventListener('click', e => {
    const field = e.target.closest('[data-field]');
    if (field) setActiveField(Number(field.dataset.field));
  });
  $('keypad').addEventListener('click', e => {
    const key = e.target.closest('[data-key]');
    if (key) pressKey(key.dataset.key);
  });
  $('entry-cancel').addEventListener('click', () => closeDialog($('entry')));
  $('entry-save').addEventListener('click', commitEntry);

  // A real keyboard works too: digits, Backspace, Enter or Tab to move on.
  $('entry').addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[0-9]$/.test(e.key)) pressKey(e.key);
    else if (e.key === 'Backspace' || e.key === 'Delete') pressKey('back');
    else if (e.key === 'Enter') advanceField();
    else if (e.key === 'Tab') setActiveField(entry.active + (e.shiftKey ? -1 : 1));
    else if (e.key === 'ArrowDown') setActiveField(entry.active + 1);
    else if (e.key === 'ArrowUp') setActiveField(entry.active - 1);
    else return;
    e.preventDefault();
  });

  new ResizeObserver(fitHand).observe($('stage'));

  /* ---------- Start ---------- */

  if (!state) showLanding();
  else if (isOver()) showStandings(false);
  else showGame();
  keepAwake();
})();
