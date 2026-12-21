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

  const S = 'spade', H = 'heart', D = 'diamond', C = 'club';
  const SUITS = [S, H, D, C];

  // Always listed in this order.
  const PLAYERS = [
    { name: 'Dad', rank: 'K', suit: S },
    { name: 'Mom', rank: 'Q', suit: H },
    { name: 'Cole', rank: 'J', suit: C },
    { name: 'Cece', rank: 'A', suit: D },
  ];

  // The seven hands: what each player has to lay down.
  const HANDS = [
    { title: 'Two Sets', short: '2 Sets', parts: [[2, 'Sets']] },
    { title: 'One Set and One Run', short: '1 Set, 1 Run', parts: [[1, 'Set'], [1, 'Run']] },
    { title: 'Two Runs', short: '2 Runs', parts: [[2, 'Runs']] },
    { title: 'Three Sets', short: '3 Sets', parts: [[3, 'Sets']] },
    { title: 'Two Sets and One Run', short: '2 Sets, 1 Run', parts: [[2, 'Sets'], [1, 'Run']] },
    { title: 'Two Runs and One Set', short: '2 Runs, 1 Set', parts: [[2, 'Runs'], [1, 'Set']] },
    { title: 'Three Runs', short: '3 Runs', parts: [[3, 'Runs']] },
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
  }

  /* ---------- 2 · Game ---------- */

  const MAX_HAND_PX = 230;

  function showGame() {
    const n = state.scores.length;
    const hand = HANDS[n];

    $('hand-eyebrow').textContent = `Hand ${n + 1} of ${HANDS.length}`;
    $('next-hand-label').textContent = n === HANDS.length - 1 ? 'Finish Game' : 'Next Hand';

    const pips = $('pips');
    pips.setAttribute('aria-label', `Hand ${n + 1} of ${HANDS.length}`);
    pips.innerHTML = HANDS.map((h, i) =>
      `<li class="${i < n ? 'done' : i === n ? 'current' : 'todo'}" title="Hand ${i + 1}: ${h.short}">${i + 1}</li>`
    ).join('');

    // The hand is the picture: "2 SETS + 1 RUN", nothing else.
    const el = $('hand');
    el.setAttribute('aria-label', hand.title);
    el.innerHTML = hand.parts.map(([count, word], i) =>
      (i ? '<span class="plus" aria-hidden="true">+</span>' : '') +
      `<span class="part" style="--n:${i}" aria-hidden="true"><b>${count}</b>${word}</span>`
    ).join('');
    fitHand();
    renderTiles();

    // Replay the label's entrance.
    const head = $('hand-head');
    head.classList.remove('in');
    void head.offsetWidth;
    head.classList.add('in');

    show('game');
  }

  // Size the words to fill the space: on one line across a wide table, on
  // two lines on a tall one, whichever makes them bigger.
  function fitHand() {
    const hand = $('hand');
    const box = $('stage').getBoundingClientRect();
    if (!hand.firstChild || !box.width || !box.height) return;
    const sizeFor = stacked => {
      hand.classList.toggle('stacked', stacked);
      hand.style.fontSize = '100px';
      return 100 * Math.min(box.width * .94 / hand.offsetWidth, box.height * .88 / hand.offsetHeight);
    };
    const row = sizeFor(false);
    const stack = hand.children.length > 1 ? sizeFor(true) : 0;
    const stacked = stack > row * 1.1;
    hand.classList.toggle('stacked', stacked);
    hand.style.fontSize = `${Math.min(stacked ? stack : row, MAX_HAND_PX).toFixed(1)}px`;
  }

  function renderTiles() {
    const n = state.scores.length;
    const totals = totalsAfter(n);
    const places = placesOf(totals);
    const last = state.scores[n - 1];
    const allLevel = places.every(p => p === 1);

    $('players').innerHTML = PLAYERS.map((p, i) => {
      const leader = n > 0 && !allLevel && places[i] === 1;
      const meta = n === 0 ? 'Ready' : `<span>${allLevel ? 'Level' : ordinal(places[i])}</span><span>+${last[i]}</span>`;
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

  // Headlines play on the names. take: moving into the lead; hold: staying
  // there; win: the final result; last: alone at the back.
  const QUIPS = {
    Dad: {
      take: ["Who's your daddy?", 'Father knows best', 'Dad grabs the wheel'],
      hold: ['Daddy cool stays in front', "Dad won't budge", 'Dad holds the fort'],
      win: ["Who's your daddy? Dad wins!", 'Father knows best. Dad wins!', 'Dad brings it home!'],
      last: ["Dad's in the doghouse", 'Dad needs a nap', 'Dad jokes are not helping'],
    },
    Mom: {
      take: ["Mom's the bomb", 'Mamma mia, Mom leads!', 'Mother knows best'],
      hold: ["Don't mess with Mom", 'Mom means business', "Mom's still the boss"],
      win: ['Mamma mia! Mom wins!', "Mom's the bomb. Mom wins!", 'Mother knows best. Mom wins!'],
      last: ["Mom's the word at the back", 'Mom is plotting a comeback', 'Mom is just being polite'],
    },
    Cole: {
      take: ['Cole on a roll', 'King Cole takes over', 'Cole is heating up'],
      hold: ['Cool hand Cole', 'Old King Cole holds court', 'Cole stays red hot'],
      win: ['All hail King Cole!', 'Cole on a roll. Cole wins!', 'Cool hand Cole wins!'],
      last: ["Cole's in the hole", 'Cole is out in the cold', 'Cole gets a lump of coal'],
    },
    Cece: {
      take: ['Cece says see ya', 'Easy peasy, Cece', 'Cece sees the top'],
      hold: ['Cece la vie', "Can't catch Cece", 'Cece you at the finish'],
      win: ['Cece la vie! Cece wins!', 'See ya! Cece wins!', 'Easy peasy. Cece wins!'],
      last: ['Cece sees trouble', 'Cece needs a miracle', 'Cece is saving the best for last'],
    },
  };

  // The same scores always give the same line, so a reload doesn't reshuffle it.
  const quip = (player, kind, seed, fallback) => {
    const lines = (QUIPS[PLAYERS[player].name] || {})[kind];
    return lines ? lines[seed % lines.length] : fallback;
  };

  function headline(n, now, before) {
    const final = n >= HANDS.length;
    const places = placesOf(now);
    const leaders = leadersOf(now);
    const seed = n + now.reduce((a, b) => a + b, 0);
    if (leaders.length === PLAYERS.length) {
      return final
        ? { title: 'A four-way tie!', sub: 'Nothing for it but a rematch' }
        : { title: 'All square', sub: 'Nothing between the four of you' };
    }
    const chasers = places.map((p, i) => (p === leaders.length + 1 ? i : -1)).filter(i => i >= 0);
    const gap = Math.abs(now[chasers[0]] - now[leaders[0]]);
    const names = nameList(leaders);
    const solo = leaders.length === 1;
    const held = n > 1 && leadersOf(before).join() === leaders.join();

    let title;
    if (solo) {
      const kind = final ? 'win' : held ? 'hold' : 'take';
      const plain = final ? `${names} wins!` : held ? `${names} stays in front` : `${names} takes the lead!`;
      title = quip(leaders[0], kind, seed, plain);
    } else if (final) {
      title = `${names} share the win!`;
    } else {
      title = [`${names} are neck and neck`, `${names} share the lead`, `Nothing between ${names}`][seed % 3];
    }

    const facts = `${names} ${final ? (solo ? 'wins' : 'win') : (solo ? 'leads' : 'lead')} by ${gap} over ${nameList(chasers)}`;
    const back = places.map((p, i) => (p === PLAYERS.length ? i : -1)).filter(i => i >= 0);
    const tail = back.length === 1 ? quip(back[0], 'last', seed, '') : '';
    return { title, sub: tail ? `${facts} · ${tail}` : facts };
  }

  // Chart depth: a round number of points at or below the lowest card.
  function chartScale(totals) {
    const deepest = Math.max(60, ...totals);
    const step = [10, 20, 25, 50, 100].find(s => deepest / s <= 5) || 100;
    return { scale: Math.ceil(deepest / step) * step, step };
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
    const { scale, step } = chartScale(now);
    const { title, sub } = headline(n, now, before);
    const screen = $('standings');
    const play = animate && !reduceMotion;

    $('st-eyebrow').textContent = final
      ? 'Final Standings'
      : `After Hand ${n} · ${plural(HANDS.length - n, 'hand')} to play`;
    $('st-title').textContent = title;
    $('st-sub').textContent = sub;
    $('st-next').textContent = final ? 'New Game' : `Deal Hand ${n + 1}`;

    // A word on the hand just played: who went out, who took the worst of it.
    const worst = gained.reduce((a, b) => (beats(a, b) ? b : a));
    const tagFor = i => {
      if (LOW_SCORE_WINS && gained[i] === 0) return '<em class="tag good">Went out</em>';
      if (gained[i] === worst && gained.filter(g => g === worst).length === 1) return '<em class="tag bad">Ouch</em>';
      return '<em class="tag none">&nbsp;</em>';
    };

    let ticks = '';
    for (let v = 0; v <= scale; v += step) {
      ticks += `<div class="tick${v ? '' : ' zero'}" style="--p:${v / scale}"><span>${v}</span></div>`;
    }

    $('race').innerHTML = `<div class="grid">${ticks}</div>` + PLAYERS.map((p, i) => {
      const moved = placesBefore ? placesBefore[i] - places[i] : 0;
      const arrow = moved > 0 ? '<span class="move up">▲</span>' : moved < 0 ? '<span class="move down">▼</span>' : '';
      return `<div class="lane" style="--c:${i + 2};--i:${i};--p:${(play ? before[i] : now[i]) / scale}">` +
        `<div class="lane-name"><span>${p.name}</span>${tagFor(i)}</div>` +
        `<div class="shaft"><div class="faller"><div class="token">${crownSvg}${pcardHTML(p)}` +
        `<div class="lane-score"><span class="total">${play ? before[i] : now[i]}</span>` +
        `<span class="slot"><span class="delta">+${gained[i]}</span>` +
        `<span class="ord">${ordinal(places[i])}${arrow}</span></span></div>` +
        `</div></div></div></div>`;
    }).join('');

    const lanes = [...$('race').querySelectorAll('.lane')];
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

    // 2. Points fold into the totals and pull each card down its column.
    later(1150, () => lanes.forEach((lane, i) => {
      lane.classList.add('take-delta');
      if (now[i] !== before[i]) lane.classList.add('moving');
      lane.style.setProperty('--p', now[i] / scale);
      countTo(lane.querySelector('.total'), before[i], now[i], 1000);
    }));

    // 3. Places, the crown and the headline.
    later(2750, () => {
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
      PLAYERS.map((p, i) => `<th scope="col"><i class="lkey s${i}"></i>${p.name}</th>`).join('') + `<th></th></tr></thead>`;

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
    drawChart();
  }

  // Running totals, hand by hand, one line per player. Zero is at the top
  // and points pull a line down, the same way round as the standings.
  let chart = null;

  function drawChart() {
    const box = $('sheet-chart');
    const w = box.clientWidth, h = box.clientHeight;
    if (!state || w < 120 || h < 90) return;

    const n = state.scores.length;
    const pad = { l: 34, r: 14, t: 8, b: 24 };
    const lines = PLAYERS.map((_, p) => {
      let sum = 0;
      return [0, ...state.scores.map(row => (sum += row[p]))];
    });
    const { scale, step } = chartScale(lines.map(line => line[n]));
    const x = i => pad.l + (w - pad.l - pad.r) * i / HANDS.length;
    const y = v => pad.t + (h - pad.t - pad.b) * v / scale;
    const at = (i, v) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`;

    let svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" ` +
      `aria-label="Running totals after each hand; the table beside it has the same numbers">`;
    for (let v = 0; v <= scale; v += step) {
      svg += `<line class="g${v ? '' : ' zero'}" x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}"/>` +
        `<text x="${pad.l - 8}" y="${y(v)}" dy=".35em" text-anchor="end">${v}</text>`;
    }
    svg += `<text x="${pad.l - 8}" y="${h - 5}" text-anchor="end">hand</text>`;
    HANDS.forEach((_, i) => {
      svg += `<text${i < n ? '' : ' class="todo"'} x="${x(i + 1)}" y="${h - 5}" text-anchor="middle">${i + 1}</text>`;
    });

    if (!n) {
      svg += `<text class="empty" x="${x(HANDS.length / 2)}" y="${y(scale / 2)}" text-anchor="middle">The first hand draws here</text>`;
    } else {
      lines.forEach((line, p) => {
        svg += `<polyline class="ln s${p}" pathLength="1" points="${line.map((v, i) => at(i, v)).join(' ')}"/>`;
      });
      // Markers last, so a line never crosses another player's latest total.
      // Players level on points sit side by side instead of hiding each other.
      lines.forEach((line, p) => {
        const level = lines.map((other, q) => (other[n] === line[n] ? q : -1)).filter(q => q >= 0);
        const nudge = (level.indexOf(p) - (level.length - 1) / 2) * 8;
        svg += `<circle class="dot s${p}" cx="${x(n) + nudge}" cy="${y(line[n])}" r="4.5"/>`;
      });
      svg += `<g class="hover"><line y1="${pad.t}" y2="${h - pad.b}"/>` +
        lines.map((_, p) => `<circle class="dot s${p}" r="4.5"/>`).join('') + `</g>`;
    }
    box.innerHTML = `${svg}</svg><div class="tip" hidden></div>`;
    chart = n ? { n, lines, x, y, w } : null;
  }

  // Touch or hover a hand to read every player's total after it.
  function chartHover(e) {
    if (!chart) return;
    const box = $('sheet-chart');
    const px = e.clientX - box.getBoundingClientRect().left;
    const span = chart.x(1) - chart.x(0);
    const i = Math.max(0, Math.min(chart.n, Math.round((px - chart.x(0)) / span)));
    const group = box.querySelector('.hover');
    group.classList.add('on');
    const rule = group.querySelector('line');
    rule.setAttribute('x1', chart.x(i));
    rule.setAttribute('x2', chart.x(i));
    group.querySelectorAll('circle').forEach((dot, p) => {
      dot.setAttribute('cx', chart.x(i));
      dot.setAttribute('cy', chart.y(chart.lines[p][i]));
    });

    const tip = box.querySelector('.tip');
    tip.textContent = '';
    const head = document.createElement('div');
    head.className = 'tip-head';
    head.textContent = i ? `After hand ${i}` : 'Start';
    tip.append(head);
    PLAYERS.forEach((player, p) => {
      const row = document.createElement('div');
      row.className = 'tip-row';
      const key = document.createElement('i');
      key.className = `lkey s${p}`;
      const name = document.createElement('span');
      name.textContent = player.name;
      const value = document.createElement('b');
      value.textContent = chart.lines[p][i];
      row.append(key, name, value);
      tip.append(row);
    });
    tip.hidden = false;
    const left = chart.x(i) + 12;
    tip.style.left = `${left + tip.offsetWidth > chart.w ? chart.x(i) - 12 - tip.offsetWidth : left}px`;
  }

  function chartLeave() {
    const box = $('sheet-chart');
    const group = box.querySelector('.hover');
    if (group) group.classList.remove('on');
    const tip = box.querySelector('.tip');
    if (tip) tip.hidden = true;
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

  /* ---------- Keep the screen awake while the site is open ---------- */

  // First way: the Screen Wake Lock. The browser drops it whenever the page
  // is hidden, and some refuse it until the page has been touched, so it is
  // asked for again on every return to the page and on every touch until it
  // holds.
  let wakeLock = null;
  let asking = false;

  async function keepAwake() {
    if (wakeLock || asking || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    asking = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      wakeLock = lock;
      lock.addEventListener('release', () => {
        if (wakeLock === lock) wakeLock = null;
        showAwake();
      });
    } catch {
      // Low Power Mode and some browsers refuse; the next touch tries again.
    }
    asking = false;
    showAwake();
  }

  // Second way, for iPhones and iPads (where the lock did not keep Cole's
  // iPad awake) and for browsers without it: Safari keeps the display on
  // while a video with a sound track plays, provided it is not muted and
  // does not use the loop attribute. awake.mp4 is 12 seconds of black and
  // silence; it plays out of sight and is wound back before it ends. It has
  // to be started by a touch.
  const usesClip = ('standalone' in navigator && navigator.maxTouchPoints > 1) || !('wakeLock' in navigator);
  let clip = null;

  function playClip() {
    if (!usesClip || document.visibilityState !== 'visible') return;
    if (!clip) {
      // "ambient" lets it play alongside another app's music instead of stopping it.
      try {
        if (navigator.audioSession) navigator.audioSession.type = 'ambient';
      } catch {
        // Older Safari: no audio session to set.
      }
      clip = document.createElement('video');
      clip.className = 'awake-clip';
      clip.src = 'awake.mp4';
      clip.setAttribute('playsinline', '');
      clip.setAttribute('title', 'Ons');
      clip.disableRemotePlayback = true;
      clip.addEventListener('timeupdate', () => {
        if (clip.currentTime > 8) clip.currentTime = .2;
      });
      clip.addEventListener('ended', () => {
        clip.currentTime = 0;
        clip.play().catch(() => {});
      });
      clip.addEventListener('playing', showAwake);
      clip.addEventListener('pause', showAwake);
      document.body.append(clip);
    }
    if (clip.paused) clip.play().catch(() => {});
  }

  // The dots beside the logo and under the landing page turn green.
  function showAwake() {
    const on = Boolean(wakeLock) || Boolean(clip && !clip.paused);
    document.documentElement.dataset.awake = on ? 'on' : 'off';
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      keepAwake();
      playClip();
    } else if (clip) {
      clip.pause();
    }
  });
  window.addEventListener('pageshow', keepAwake);
  document.addEventListener('pointerdown', keepAwake);
  document.addEventListener('click', playClip);
  document.addEventListener('touchend', playClip);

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

  $('sheet-chart').addEventListener('pointermove', chartHover);
  $('sheet-chart').addEventListener('pointerdown', chartHover);
  $('sheet-chart').addEventListener('pointerleave', chartLeave);
  new ResizeObserver(drawChart).observe($('sheet-chart'));
  new ResizeObserver(fitHand).observe($('stage'));
  if (document.fonts) document.fonts.ready.then(fitHand);

  /* ---------- Start ---------- */

  if (!state) showLanding();
  else if (isOver()) showStandings(false);
  else showGame();
  keepAwake();
})();
