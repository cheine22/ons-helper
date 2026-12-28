/* Onze — family score keeper.
   The game in play and the record of finished family games are kept in this
   browser's localStorage. Served by server.py, the record is also saved
   there, for every device that has the family passcode. No dependencies. */
(() => {
  'use strict';

  /* ---------- Rules and roster ---------- */

  // As in other contract rummies, points are what is left in your hand, so
  // the lowest total is ahead. Set to false if the highest total should win.
  const LOW_SCORE_WINS = true;

  const GAME_KEY = 'onze.game';
  const OLD_GAME_KEY = 'ons.game.v1'; // before the name was spelled right
  const RECORD_KEY = 'onze.record';
  const GROUP_KEY = 'onze.group';
  const MAX_DIGITS = 3;

  const S = 'spade', H = 'heart', D = 'diamond', C = 'club';
  const SUITS = [S, H, D, C];

  // Every game starts with the family, always in this order. Other players
  // can be named instead, and up to two more added; those games are played
  // the same way but stay out of the record.
  const FAMILY = ['Dad', 'Mom', 'Cole', 'Cece'];
  const MAX_PLAYERS = 6;
  const MAX_NAME = 10;
  const FAMILY_CARDS = { Dad: ['K', S], Mom: ['Q', H], Cole: ['2', C], Cece: ['7', D] };
  const NUMBERS = ['2', '3', '4', '5', '6', '7', '8', '9', '10'];

  const seat = (names, cards) => names.map((name, i) => ({ name, rank: cards[i][0], suit: cards[i][1] }));
  const isFamily = names => names.join('\n') === FAMILY.join('\n');

  // A card for each name. The family keep theirs; anyone else gets a random
  // number card, never a face card and never one already on the table.
  // `held` is the cards already given out, kept where they still fit.
  function dealCards(names, held = []) {
    const used = new Set(Object.values(FAMILY_CARDS).map(String));
    const mine = new Set();
    return names.map((name, i) => {
      if (Object.hasOwn(FAMILY_CARDS, name) && !mine.has(name)) {
        mine.add(name);
        return FAMILY_CARDS[name];
      }
      const free = NUMBERS.flatMap(rank => SUITS.map(suit => [rank, suit])).filter(card => !used.has(String(card)));
      const card = free.find(c => String(c) === String(held[i])) || free[Math.floor(Math.random() * free.length)];
      used.add(String(card));
      return card;
    });
  }

  // The players of the game in hand.
  let players = seat(FAMILY, dealCards(FAMILY));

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
  const ordinal = n => ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1];
  const count = n => ['zero', 'one', 'two', 'three', 'four', 'five', 'six'][n];

  // Names are typed in, so they are escaped wherever they go into markup.
  const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  const suitSvg = (suit, cls = '') =>
    `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 100 100" aria-hidden="true"><use href="#s-${suit}"/></svg>`;

  const crownSvg = '<svg class="crown" viewBox="0 0 100 72" aria-hidden="true"><use href="#crown"/></svg>';

  // Where the pips sit on the number cards the landing page draws.
  const PIPS = { 2: [[50, 20], [50, 80]], 7: [[33, 20], [67, 20], [50, 35], [33, 50], [67, 50], [33, 80], [67, 80]] };

  function cardHTML(rank, suit, style) {
    const idx = `<b${rank === '10' ? ' class="ten"' : ''}>${rank}</b>${suitSvg(suit)}`;
    const middle = PIPS[rank]
      ? PIPS[rank].map(([x, y]) => `<span class="spot${y > 50 ? ' down' : ''}" style="left:${x}%;top:${y}%">${suitSvg(suit)}</span>`).join('')
      : `<span class="face"><b>${rank}</b>${suitSvg(suit)}</span>`;
    return `<div class="card${isRed(suit) ? ' red' : ''}" style="${style}">` +
      `<span class="idx">${idx}</span>${middle}<span class="idx btm">${idx}</span></div>`;
  }

  const pcardHTML = p =>
    `<span class="pcard${isRed(p.suit) ? ' red' : ''}"><b>${p.rank}</b>${suitSvg(p.suit)}</span>`;

  function nameList(indexes) {
    const names = indexes.map(i => players[i].name);
    if (names.length < 2) return names[0] || '';
    return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
  }

  /* ---------- Saved game ---------- */

  // state: { startedAt, players: [name, ...], cards: [[rank, suit], ...], scores: [[points, ...], ...] }
  // The hand in play is scores.length; seven rows means the game is over.
  const isPoints = n => Number.isInteger(n) && n >= 0 && n < 10000;
  let state = loadState();
  setPlayers(state ? state.players : FAMILY, state ? state.cards : []);

  function isRows(rows, width) {
    return Array.isArray(rows) && rows.length <= HANDS.length &&
      rows.every(row => Array.isArray(row) && row.length === width && row.every(isPoints));
  }

  function read(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  }

  function write(key, value) {
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
    } catch {
      // Private browsing or a full disk: the game still works, it just won't survive a reload.
    }
  }

  function loadState() {
    const saved = read(GAME_KEY) || read(OLD_GAME_KEY);
    if (!saved) return null;
    const names = saved.players || FAMILY; // games from before names could change
    const ok = Array.isArray(names) && names.length >= FAMILY.length && names.length <= MAX_PLAYERS &&
      names.every(name => typeof name === 'string' && name) && isRows(saved.scores, names.length);
    return ok ? { ...saved, players: names, cards: dealCards(names, saved.cards || []) } : null;
  }

  function saveState() {
    write(GAME_KEY, state);
    write(OLD_GAME_KEY, null);
  }

  // Seats the players, and tells the styles how many there are and whether
  // any name is long.
  function setPlayers(names, cards) {
    players = seat(names, dealCards(names, cards));
    const root = document.documentElement;
    root.style.setProperty('--np', names.length);
    root.dataset.many = names.length > FAMILY.length ? 'on' : 'off';
    root.dataset.long = names.some(name => name.length > 5) ? 'on' : 'off';
    buildFields();
  }

  /* ---------- Scoring ---------- */

  const isOver = () => state.scores.length >= HANDS.length;

  // Totals after the first `count` hands, optionally leaving one hand out.
  function totalsAfter(count, skip = -1) {
    return players.map((_, p) =>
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
    $('hero-fan').innerHTML = seat(FAMILY, dealCards(FAMILY))
      .map((p, i) => cardHTML(p.rank, p.suit, `--rot:${(i - 1.5) * 14}deg;--n:${i}`))
      .join('');
    show('landing');
  }

  function startGame(names, held = []) {
    const cards = dealCards(names, held);
    setPlayers(names, cards);
    state = { startedAt: Date.now(), players: names, cards, scores: [] };
    saveState();
    showGame();
  }

  /* ---------- Other players ---------- */

  // The names being typed; blank ones become "Player 5" and so on.
  let group = [];
  let groupCards = [];

  function openPlayers() {
    group = [...FAMILY];
    groupCards = dealCards(Array(MAX_PLAYERS).fill(''));
    renderPlayers();
    const last = lastGroup();
    $('players-last').hidden = !last;
    if (last) $('players-last').textContent = `Use ${last[0]}, ${last[1]}…`;
    openDialog($('roster'));
  }

  function lastGroup() {
    const names = read(GROUP_KEY);
    const ok = Array.isArray(names) && names.length >= FAMILY.length && names.length <= MAX_PLAYERS &&
      names.every(name => typeof name === 'string' && name);
    return ok ? names : null;
  }

  const trimmed = () => group.map(name => name.trim().slice(0, MAX_NAME));
  const groupSeats = () => seat(group, dealCards(trimmed(), groupCards));

  function renderPlayers() {
    const seats = groupSeats();
    $('names').innerHTML = group.map((name, i) =>
      `<label class="name">${pcardHTML(seats[i])}` +
      `<input type="text" data-name="${i}" value="${esc(name)}" maxlength="${MAX_NAME}" placeholder="Player ${i + 1}" ` +
      `aria-label="Player ${i + 1}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="next">` +
      (i >= FAMILY.length ? `<button class="drop" type="button" data-drop="${i}" aria-label="Remove player ${i + 1}">×</button>` : '') +
      '</label>').join('');
    $('players-add').disabled = group.length >= MAX_PLAYERS;
  }

  function startWithGroup() {
    const names = trimmed().map((name, i) => name || `Player ${i + 1}`);
    if (!isFamily(names)) write(GROUP_KEY, names);
    closeDialog($('roster'));
    startGame(names, groupCards);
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
    el.innerHTML = hand.parts.map(([number, word], i) =>
      (i ? '<span class="plus" aria-hidden="true">+</span>' : '') +
      `<span class="part" style="--n:${i}" aria-hidden="true"><b>${number}</b>${word}</span>`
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

    $('players').innerHTML = players.map((p, i) => {
      const leader = n > 0 && !allLevel && places[i] === 1;
      const meta = n === 0 ? 'Ready' : `<span>${allLevel ? 'Level' : ordinal(places[i])}</span><span>+${last[i]}</span>`;
      return `<li class="ptile${leader ? ' leader' : ''}">${crownSvg}${pcardHTML(p)}` +
        `<span class="pwho"><span class="pname">${esc(p.name)}</span><span class="pmeta">${meta}</span></span>` +
        `<span class="ptotal">${totals[i]}</span></li>`;
    }).join('');
  }

  /* ---------- Score entry ---------- */

  const entry = { hand: 0, values: [], active: 0, fresh: true, base: [] };

  function buildFields() {
    $('fields').innerHTML = players.map((p, i) =>
      `<button class="field" type="button" data-field="${i}">${pcardHTML(p)}` +
      `<span class="fname">${esc(p.name)}</span><span class="fsum"></span><span class="fval"></span></button>`
    ).join('');
  }

  function openEntry(handIndex) {
    const existing = state.scores[handIndex];
    entry.hand = handIndex;
    entry.values = existing ? existing.map(String) : players.map(() => '');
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
      field.setAttribute('aria-label', `${players[i].name}: ${value === '' ? 'no score yet' : value}`);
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
    $('key-next').textContent = complete && entry.active === players.length - 1 ? 'Done' : 'Next';
  }

  function setActiveField(i) {
    entry.active = (i + players.length) % players.length;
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
    const last = players.length - 1;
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
    if (isOver()) recordGame();
    saveState();
    closeDialog($('entry'));

    if (isNewHand) return showStandings(true);

    // A correction: refresh whatever is on screen underneath.
    if ($('sheet').open) renderSheet(currentGame());
    if (current === 'standings') showStandings(false);
    else renderTiles();
  }

  /* ---------- 3 · Standings ---------- */

  // Headlines play on the names. Mid-game or at the end:
  //   take, hold   moving into the lead, staying there
  //   win          the final result
  //   coup         going out while every other player is caught with more than 50
  //   ouch         the hand's biggest score, 60 or more
  //   last         alone at the back, whatever the gap
  // and at the back with hands still to play, by points behind the leader:
  //   chase        under 100: unlikely, but in reach
  //   miracle      100 to 174: needs a miracle
  //   gone         175 or more: out of reach. Nothing short of this says so.
  // ANYONE's lines are for every player, write-in names included. {name},
  // {gap} (behind the leader) and {points} (this hand) are filled in.
  // After the first hand the loser is left alone, unless caught with 50 or more.
  const COUP_OVER = 50;
  const FIRST_HAND_FROM = 50;
  const OUCH_FROM = 60;
  const MIRACLE_FROM = 100;
  const GONE_FROM = 175;

  const QUIPS = {
    Dad: {
      take: [
        "Who's your daddy?",
        'Father knows best',
        'Dad grabs the wheel',
        "Daddy's home",
        'Big Daddy takes the wheel',
        'Dad bod, god-tier cards',
      ],
      hold: [
        'Daddy cool stays in front',
        "Dad won't budge",
        'Dad holds the fort',
        "Dad's driving and he will not ask for directions",
        'Dad controls the thermostat and the table',
      ],
      win: [
        "Who's your daddy? Dad wins!",
        'Father knows best. Dad wins!',
        'Dad brings it home!',
        "Daddy's home! Dad wins!",
        "Dad wins! He's going to be insufferable!",
      ],
      last: [
        "Dad's in the doghouse",
        'Dad needs a nap',
        'Dad jokes are not helping',
        "Dad can't find his iPad, or a set",
        'Dad nearly threw out his back carrying all those points',
      ],
      ouch: [
        'Dad got caught with his pants down',
        'Dad is not mad. Dad is fine. Dad is in the garage',
        'Dad just made his getting-off-the-couch noise',
      ],
      coup: ["Coup de Dad! Everyone's grounded!", "Because Dad said so! It's a coup!"],
      chase: ["Dad's just letting you kids feel good"],
    },
    Mom: {
      take: [
        "Mom's the bomb",
        'Mamma mia, Mom leads!',
        'Mother knows best',
        "Mom's on top, right where she likes it",
        'Hot mama coming through',
        "Mom said it's her turn",
      ],
      hold: [
        "Don't mess with Mom",
        'Mom means business',
        "Mom's still the boss",
        'Mom has eyes in the back of her head, and on your cards',
        'Mom runs this house and this game',
      ],
      win: [
        'Mamma mia! Mom wins!',
        "Mom's the bomb. Mom wins!",
        'Mother knows best. Mom wins!',
        'Mom wins! Now clean your rooms!',
        'Bow down, peasants. Mom wins!',
      ],
      last: [
        "Mom's the word at the back",
        'Mom is just being polite',
        "Mom's not mad, just disappointed",
        'Mom would like to speak to the manager',
        "Mom didn't raise you to gloat",
      ],
      chase: ['Mom is plotting a comeback'],
      ouch: [
        "Mom just said a word we can't print",
        'Nobody talk to Mom right now',
        "Mom's using full names after that one",
      ],
      coup: [
        'Off with their heads! Mom stages a coup!',
        'Mom brought you into this world, and she just took you out!',
      ],
    },
    Cole: {
      take: [
        'Cole on a roll',
        'King Cole takes over',
        'Cole is heating up',
        'Holy Cole',
        'Somebody stop Cole',
        'Cole is already insufferable',
      ],
      hold: [
        'Cool hand Cole',
        'Old King Cole holds court',
        'Cole stays red hot',
        'Stone Cole killer',
        'Cole shows no mercy, not even to his mother',
      ],
      win: [
        'All hail King Cole!',
        'Cole on a roll. Cole wins!',
        'Cool hand Cole wins!',
        'Stone Cole winner!',
        'Cole wins! Kiss the ring!',
      ],
      last: [
        "Cole's in the hole",
        'Cole is out in the cold',
        'Cole gets a lump of coal',
        'Cole needs a cold shower',
        'Cole slaw: shredded',
      ],
      ouch: [
        'Code blue on Cole',
        'Cole just got his ass handed to him',
        'Cole is rethinking his life choices',
      ],
      coup: ['A Cole-blooded coup!', "Cole takes no prisoners! It's a coup!"],
      chase: ['Cole has you right where he wants you, allegedly'],
    },
    Cece: {
      take: [
        'Cece says see ya',
        'Easy peasy, Cece',
        'Cece sees the top',
        "Lucky number seven: Cece's up",
        'Read it and weep, love Cece',
        'Cece woke up and chose violence',
      ],
      hold: [
        'Cece la vie',
        "Can't catch Cece",
        'Cece you at the finish',
        "Cece's kicking ass and taking names",
        'Still Cece. Stay mad',
      ],
      win: [
        'Cece la vie! Cece wins!',
        'See ya! Cece wins!',
        'Easy peasy. Cece wins!',
        "Cece kicked everyone's ass!",
        'Cece wins! Cry about it!',
      ],
      last: [
        'Cece sees trouble',
        "Cece is up the creek, and the paddle's gone",
        'Cece you at the bottom',
        'Cece says this game is rigged',
        'Cece is fine. Stop asking',
      ],
      chase: ['Cece is saving the best for last'],
      ouch: ['Holy Cece, that hurt', 'Cece demands a recount', 'Cece did not see that coming'],
      coup: ["Viva la Cece! It's a coup!", "Cece robbed you all blind! It's a coup!"],
    },
  };

  const ANYONE = {
    coup: [
      "Coup d'état by {name}!",
      "Coup d'état! {name} beheads the whole table!",
      '{name} caught everyone with their pants down!',
      'Let them eat cake: a coup by {name}!',
    ],
    chase: [
      "So you're saying there's a chance, {name}",
      '{name} could still pull it off, with cards or with cheating',
      '{name} is {gap} back and still talking trash',
    ],
    miracle: [
      '{name} needs a miracle',
      'Light a candle for {name}',
      '{name} is {gap} back and has started praying',
      'Paging Jesus: {name} is {gap} back',
    ],
    gone: [
      'Stick a fork in {name}',
      '{name} is just here for the snacks now',
      "{gap} back. Someone tell {name}'s next of kin",
      '{name} is mathematically screwed',
    ],
    ouch: [
      '{name} just ate {points} points. Napkin?',
      '{points} points! Was {name} even looking?',
      '{name} got spanked for {points}',
    ],
  };

  // The same scores always give the same line, so a reload doesn't reshuffle it.
  function quip(player, kinds, seed, facts = {}) {
    const { name } = players[player];
    const own = Object.hasOwn(QUIPS, name) ? QUIPS[name] : {};
    const lines = kinds.flatMap(kind => [...(own[kind] || []), ...(ANYONE[kind] || [])]);
    if (!lines.length) return '';
    return lines[seed % lines.length].replace(/\{(\w+)\}/g, (_, key) => ({ name, ...facts })[key]);
  }

  const drewBlood = (hand, points) => hand > 1 || points >= FIRST_HAND_FROM;

  // Going out while catching everyone else with more than 50: who, or -1.
  function coupBy(row) {
    const out = row.indexOf(0);
    return LOW_SCORE_WINS && out >= 0 && row.every((points, i) => i === out || points > COUP_OVER) ? out : -1;
  }

  function headline(n, now, before, gained) {
    const final = n >= HANDS.length;
    const places = placesOf(now);
    const leaders = leadersOf(now);
    const seed = n + now.reduce((a, b) => a + b, 0);
    const coup = coupBy(gained);
    const coupLine = coup < 0 ? '' : quip(coup, ['coup'], seed);
    if (leaders.length === players.length) {
      return final
        ? { title: `A ${count(players.length)}-way tie!`, sub: 'Nothing for it but a rematch' }
        : { title: 'All square', sub: `Nothing between the ${count(players.length)} of you` };
    }
    const names = nameList(leaders);
    const solo = leaders.length === 1;
    const held = n > 1 && leadersOf(before).join() === leaders.join();

    let title;
    if (coupLine && !final) {
      title = coupLine;
    } else if (solo) {
      const kind = final ? 'win' : held ? 'hold' : 'take';
      title = quip(leaders[0], [kind], seed) ||
        (final ? `${names} wins!` : held ? `${names} stays in front` : `${names} takes the lead!`);
    } else if (final) {
      title = `${names} share the win!`;
    } else {
      title = [`${names} are neck and neck`, `${names} share the lead`, `Nothing between ${names}`][seed % 3];
    }

    const asides = [];
    if (coupLine && final) asides.push(coupLine);
    const back = places.indexOf(players.length);
    if (back >= 0 && drewBlood(n, gained[back])) {
      const gap = Math.abs(now[back] - now[leaders[0]]);
      const reach = gap < MIRACLE_FROM ? 'chase' : gap < GONE_FROM ? 'miracle' : 'gone';
      asides.push(quip(back, final ? ['last'] : [reach, 'last'], seed, { gap }));
    }
    const worst = Math.max(...gained);
    const hurt = gained.indexOf(worst);
    if (worst >= OUCH_FROM && hurt === gained.lastIndexOf(worst) && hurt !== back) {
      asides.push(quip(hurt, ['ouch'], seed, { points: worst }));
    }
    const chasers = places.map((p, i) => (p === leaders.length + 1 ? i : -1)).filter(i => i >= 0);
    const lead = Math.abs(now[chasers[0]] - now[leaders[0]]);
    return { title, sub: asides.filter(Boolean).join(' · ') || `${names} ${solo ? 'leads' : 'lead'} by ${lead} over ${nameList(chasers)}` };
  }

  // The order and the gaps, leader first: Dad –15– Mom –––180––– Cole. The
  // rules between the names are as long as the gaps are wide.
  function ladderHTML(totals) {
    const order = totals.map((_, i) => i).sort((a, b) => (beats(totals[a], totals[b]) ? -1 : beats(totals[b], totals[a]) ? 1 : a - b));
    const spread = Math.abs(totals[order[order.length - 1]] - totals[order[0]]) || 1;
    return order.map((p, at) => {
      const gap = at ? Math.abs(totals[p] - totals[order[at - 1]]) : 0;
      const rule = at
        ? `<span class="gap${gap ? '' : ' level'}" style="flex-grow:${(gap / spread).toFixed(3)};--n:${at}"><b>${gap || 'tied'}</b></span>`
        : '';
      return `${rule}<span class="rung s${p}">${esc(players[p].name)}</span>`;
    }).join('');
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
    const { title, sub } = headline(n, now, before, gained);
    const screen = $('standings');
    const play = animate && !reduceMotion;

    $('st-eyebrow').textContent = final
      ? 'Final Standings'
      : `After Hand ${n} · ${plural(HANDS.length - n, 'hand')} to play`;
    $('st-title').textContent = title;
    $('st-sub').textContent = sub;
    $('ladder').innerHTML = ladderHTML(now);
    $('st-next').textContent = final ? 'New Game' : `Deal Hand ${n + 1}`;
    $('st-record').hidden = !recordMode || !final || !isFamily(state.players);

    // A word on the hand just played: who went out, who took the worst of it.
    const worst = gained.reduce((a, b) => (beats(a, b) ? b : a));
    const coup = coupBy(gained);
    const tagFor = i => {
      if (i === coup) return '<em class="tag coup">Coup</em>';
      if (LOW_SCORE_WINS && gained[i] === 0) return '<em class="tag good">Went out</em>';
      if (drewBlood(n, worst) && gained[i] === worst && gained.filter(g => g === worst).length === 1) return '<em class="tag bad">Ouch</em>';
      return '<em class="tag none">&nbsp;</em>';
    };

    let ticks = '';
    for (let v = 0; v <= scale; v += step) {
      ticks += `<div class="tick${v ? '' : ' zero'}" style="--p:${v / scale}"><span>${v}</span></div>`;
    }

    // The leader's level, drawn across every column: what is below it is the gap.
    const par = leaders.length ? now[leaders[0]] / scale : 0;
    if (leaders.length) ticks += `<div class="par" style="--p:${par}"></div>`;

    $('race').innerHTML = `<div class="grid">${ticks}</div>` + players.map((p, i) => {
      const moved = placesBefore ? placesBefore[i] - places[i] : 0;
      const arrow = moved > 0 ? '<span class="move up">▲</span>' : moved < 0 ? '<span class="move down">▼</span>' : '';
      const back = leaders.length ? Math.abs(now[i] - now[leaders[0]]) : 0;
      return `<div class="lane s${i}" style="--c:${i + 2};--i:${i};--p:${(play ? before[i] : now[i]) / scale}">` +
        `<div class="lane-name"><span>${esc(p.name)}</span>${tagFor(i)}</div>` +
        `<div class="shaft"><i class="ribbon"></i>${back ? `<i class="behind" style="--from:${par};--by:${back / scale}"></i>` : ''}<div class="faller"><div class="token">${crownSvg}${pcardHTML(p)}` +
        `<div class="lane-score"><span class="total">${play ? before[i] : now[i]}</span>` +
        `<span class="slot"><span class="delta">+${gained[i]}</span>` +
        `<span class="ord">${ordinal(places[i])}${arrow}${back ? `<span class="back">${back} back</span>` : ''}</span></span></div>` +
        `</div></div></div></div>`;
    }).join('');

    const lanes = [...$('race').querySelectorAll('.lane')];
    const reveal = () => {
      lanes.forEach((lane, i) => {
        lane.classList.remove('moving');
        lane.classList.add('show-ord');
        lane.classList.toggle('leader', leaders.includes(i));
        lane.classList.toggle('toppled', coup >= 0 && i !== coup);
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
      if (coup >= 0 && !leaders.includes(coup)) {
        const box = lanes[coup].querySelector('.pcard').getBoundingClientRect();
        burst(box.left + box.width / 2, box.top + box.height / 2, 26);
      }
      if ((final && leaders.length) || coup >= 0) rain(final ? 54 : 24);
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

  // What the sheet is showing: { players, scores, totals, live, label, id }.
  // scores is null for a game whose hands were not kept.
  let sheet = null;

  const currentGame = () => ({
    players,
    scores: state.scores,
    totals: totalsAfter(state.scores.length),
    live: true,
    label: isOver() ? 'Final' : `Hand ${state.scores.length + 1} of ${HANDS.length} in play`,
  });

  const recordedGame = game => ({
    players: seat(game.players, dealCards(game.players)),
    scores: game.hands,
    totals: game.totals,
    live: false,
    label: whenPlayed(game.at),
    id: game.id,
  });

  function renderSheet(view) {
    sheet = view;
    const { players, totals, live } = view;
    const scores = view.scores || [];
    const n = scores.length;
    const known = n || !live;
    const leaders = known && !placesOf(totals).every(p => p === 1) ? leadersOf(totals) : [];

    $('sheet').classList.toggle('many', players.length > FAMILY.length);
    $('sheet-eyebrow').textContent = view.label;
    $('sheet-delete').hidden = live;

    const head = `<thead><tr><th scope="col">Hand</th>` +
      players.map((p, i) => `<th scope="col"><i class="lkey s${i}"></i><span class="col-name">${esc(p.name)}</span></th>`).join('') + `<th></th></tr></thead>`;

    const rows = HANDS.map((hand, h) => {
      const label = `<th scope="row"><span class="hn">${h + 1}</span>${hand.short}`;
      const row = scores[h];
      if (!row) {
        const now = live && h === n;
        return `<tr class="${now ? 'now' : 'todo'}">${label}${now ? '<span class="tag">In play</span>' : ''}</th>` +
          players.map(() => '<td>–</td>').join('') + '<td class="act"></td></tr>';
      }
      const best = row.reduce((a, b) => (beats(b, a) ? b : a));
      return `<tr>${label}</th>` +
        row.map(score => `<td${score === best ? ' class="best"' : ''}>${score}</td>`).join('') +
        `<td class="act">${live ? `<button class="edit" type="button" data-edit="${h}" aria-label="Edit hand ${h + 1}">Edit</button>` : ''}</td></tr>`;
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
    if (!sheet || w < 120 || h < 90) return;

    const { players } = sheet;
    const scores = sheet.scores || [];
    const n = scores.length;
    const pad = { l: 34, r: 14, t: 8, b: 24 };
    const lines = players.map((_, p) => {
      let sum = 0;
      return [0, ...scores.map(row => (sum += row[p]))];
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
      svg += `<text class="empty" x="${x(HANDS.length / 2)}" y="${y(scale / 2)}" text-anchor="middle">${sheet.live ? 'The first hand draws here' : 'Only the final scores were kept'}</text>`;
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
    sheet.players.forEach((player, p) => {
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

  function openSheet(view) {
    renderSheet(view);
    openDialog($('sheet'));
  }

  /* ---------- The family's game record ---------- */

  // games: { id, at, players, hands, totals }, hands null when only the final
  // scores are known. sent: ids the server has as they are here. gone: ids
  // deleted here that the server still has to be told about.
  // Until the site is served by server.py the record has no buttons, but
  // finished family games are kept here all the same, ready to be moved over.
  const recordMode = document.documentElement.dataset.record;
  const onServer = recordMode === 'server';
  let record = loadRecord();
  let server = onServer ? 'asking' : 'none'; // none, asking, signed-out, ready, away

  function loadRecord() {
    const saved = read(RECORD_KEY) || {};
    const ids = list => (Array.isArray(list) ? list.filter(id => typeof id === 'string') : []);
    return { games: cleanGames(saved.games), sent: ids(saved.sent), gone: ids(saved.gone) };
  }

  // Keeps what is a well-formed family game and drops anything else.
  function cleanGames(list) {
    if (!Array.isArray(list)) return [];
    return list.map(game => {
      if (!game || typeof game.id !== 'string' || !/^[\w-]{1,40}$/.test(game.id) || !Number.isFinite(game.at)) return null;
      if (!Array.isArray(game.players) || !isFamily(game.players)) return null;
      const whole = isRows(game.hands, FAMILY.length) && game.hands.length === HANDS.length;
      const totals = whole ? FAMILY.map((_, p) => game.hands.reduce((sum, row) => sum + row[p], 0)) : game.totals;
      if (!Array.isArray(totals) || totals.length !== FAMILY.length || !totals.every(isPoints)) return null;
      return { id: game.id, at: game.at, players: [...FAMILY], hands: whole ? game.hands : null, totals };
    }).filter(Boolean);
  }

  // One game written down twice, say from a screenshot and by the site.
  const sameGame = (a, b) => a.id === b.id ||
    (a.totals.join() === b.totals.join() && Math.abs(a.at - b.at) < 36 * 3600e3);

  // Adds a game, or replaces the copy already there. A copy without its
  // hands never replaces one that has them.
  function putGame(game) {
    const old = record.games.find(g => sameGame(g, game));
    if (old && old.id !== game.id && (old.hands || !game.hands)) return false;
    if (old && old.id !== game.id) dropGame(old.id);
    record.games = record.games.filter(g => g.id !== game.id).concat(game).sort((a, b) => b.at - a.at);
    record.sent = record.sent.filter(id => id !== game.id);
    record.gone = record.gone.filter(id => id !== game.id);
    return !old;
  }

  function dropGame(id) {
    record.games = record.games.filter(g => g.id !== id);
    if (onServer) record.gone = [...record.gone.filter(g => g !== id), id];
  }

  // Called when the last hand is saved, and again when a final score is corrected.
  function recordGame() {
    if (!isFamily(state.players)) return;
    if (!state.endedAt) state.endedAt = Date.now();
    putGame({
      id: String(state.startedAt),
      at: state.endedAt,
      players: [...FAMILY],
      hands: state.scores.map(row => [...row]),
      totals: totalsAfter(HANDS.length),
    });
    write(RECORD_KEY, record);
    sync();
  }

  /* With server.py behind the page: send what it lacks, then take its list. */

  let syncing = null;

  function sync() {
    if (!onServer) return Promise.resolve();
    syncing = (syncing || Promise.resolve()).then(syncNow).catch(() => { server = 'away'; }).then(() => {
      if ($('record').open) renderRecord();
    });
    return syncing;
  }

  async function ask(path, method, body) {
    const answer = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    if (answer.status === 401) server = 'signed-out';
    else if (!answer.ok) throw new Error(`${method} ${path}: ${answer.status}`);
    return answer;
  }

  async function syncNow() {
    if ((await ask('api/games', 'GET')).status === 401) return;
    for (const id of [...record.gone]) {
      if ((await ask(`api/games/${id}`, 'DELETE')).status === 401) return;
      record.gone = record.gone.filter(g => g !== id);
    }
    for (const game of record.games.filter(g => !record.sent.includes(g.id))) {
      const sentAs = JSON.stringify(game);
      if ((await ask(`api/games/${game.id}`, 'PUT', game)).status === 401) return;
      // Corrected while it was on its way: leave it to be sent again.
      const now = record.games.find(g => g.id === game.id);
      if (now && JSON.stringify(now) === sentAs) record.sent.push(game.id);
    }
    const answer = await ask('api/games', 'GET');
    if (answer.status === 401) return;
    const theirs = cleanGames((await answer.json()).games).filter(g => !record.gone.includes(g.id));
    const waiting = record.games.filter(g => !record.sent.includes(g.id));
    record.games = theirs.filter(g => !waiting.some(w => w.id === g.id)).concat(waiting).sort((a, b) => b.at - a.at);
    record.sent = theirs.map(g => g.id).filter(id => !waiting.some(w => w.id === id));
    server = 'ready';
    write(RECORD_KEY, record);
  }

  async function signIn() {
    const input = $('passcode');
    if (!input.value) return;
    let note = '';
    try {
      const answer = await fetch('api/signin', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: input.value }),
      });
      if (answer.ok) await sync();
      else note = answer.status === 429 ? 'Too many tries. Wait a few minutes.' : "That's not it.";
    } catch {
      note = "Can't reach the server.";
    }
    input.value = '';
    renderRecord(note);
  }

  /* The record on screen */

  function whenPlayed(at) {
    const date = new Date(at);
    return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ` +
      date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function renderRecord(note = '') {
    const games = record.games;
    const wins = FAMILY.map((_, p) => games.filter(g => leadersOf(g.totals).includes(p)).length);
    const most = Math.max(...wins);

    $('record-eyebrow').textContent = FAMILY.join(', ').replace(/, (?=[^,]*$)/, ' & ');
    $('record-title').textContent = games.length ? plural(games.length, 'Game') : 'Game Record';

    $('tally').innerHTML = seat(FAMILY, dealCards(FAMILY)).map((p, i) => {
      const totals = games.map(g => g.totals[i]);
      const best = totals.reduce((a, b) => (beats(b, a) ? b : a), totals[0]);
      const average = Math.round(totals.reduce((a, b) => a + b, 0) / totals.length);
      const meta = games.length ? `<span>avg ${average}</span><span>best ${best}</span>` : 'No games yet';
      return `<li class="ptile${most && wins[i] === most ? ' leader' : ''}">${crownSvg}${pcardHTML(p)}` +
        `<span class="pwho"><span class="pname">${p.name}</span><span class="pmeta">${meta}</span></span>` +
        `<span class="wins"><b>${wins[i]}</b>${wins[i] === 1 ? 'win' : 'wins'}</span></li>`;
    }).join('');

    const whole = games.filter(g => g.hands).length;
    $('facts').innerHTML = recordFacts().map(f => `<li><span>${f.label}</span><b>${f.value}</b><em>${f.detail}</em></li>`).join('');
    $('facts-note').hidden = !games.length || whole === games.length;
    $('facts-note').textContent = `Single-hand stats use the ${plural(whole, 'game')} with every hand kept.`;

    $('record-table').innerHTML = games.length
      ? `<thead><tr><th scope="col">Played</th>${FAMILY.map(name => `<th scope="col">${name}</th>`).join('')}<th></th></tr></thead><tbody>` +
        games.map(game => {
          const leaders = leadersOf(game.totals);
          return `<tr><th scope="row">${whenPlayed(game.at)}</th>` +
            game.totals.map((t, i) => `<td${leaders.includes(i) ? ' class="lead"' : ''}>${t}</td>`).join('') +
            `<td class="act"><button class="edit" type="button" data-game="${game.id}" aria-label="Open the game of ${whenPlayed(game.at)}">Open</button></td></tr>`;
        }).join('') + '</tbody>'
      : '<tbody><tr><td class="none">Finished games with Dad, Mom, Cole and Cece land here.</td></tr></tbody>';

    const waiting = games.filter(g => !record.sent.includes(g.id)).length + record.gone.length;
    $('record-note').textContent = note || {
      none: 'Kept on this device only. Copy the games now and then as a backup.',
      asking: 'Checking the family record…',
      'signed-out': 'Kept on this device. Enter the family passcode to share the record.',
      ready: waiting ? 'Some changes are still to be saved.' : 'Saved to the family record.',
      away: "Can't reach the family record. Changes are kept here and sent later.",
    }[server];
    $('signin').hidden = server !== 'signed-out';
    $('record-copy').disabled = !games.length;
  }

  // Bests, worsts and curiosities across every game. Those about single hands
  // use the games whose hands were kept.
  function recordFacts() {
    const games = record.games;
    if (!games.length) return [];
    const each = games.flatMap(g => g.totals.map((points, p) => ({ g, p, points })));
    const played = games.filter(g => g.hands);
    const hands = played.flatMap(g => g.hands.map((row, h) => ({ g, h, row })));
    const cells = hands.flatMap(({ g, h, row }) => row.map((points, p) => ({ g, h, p, points })));
    const day = g => new Date(g.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const top = (list, value) => list.reduce((a, b) => (value(b) > value(a) ? b : a));
    const tallyOf = test => FAMILY.map((_, p) => test(p));
    const who = (counts, target) => FAMILY.filter((_, p) => counts[p] === target).join(' & ');
    const sums = tallyOf(p => games.reduce((sum, g) => sum + g.totals[p], 0));
    const facts = [];
    const add = (label, value, detail) => facts.push({ label, value, detail });

    const low = top(each, e => -e.points), high = top(each, e => e.points);
    add('Lowest game', low.points, `${FAMILY[low.p]}, ${day(low.g)}`);
    add('Highest game', high.points, `${FAMILY[high.p]}, ${day(high.g)}`);
    if (cells.length) {
      const worst = top(cells, c => c.points);
      add('Worst single hand', worst.points, `${FAMILY[worst.p]}, ${HANDS[worst.h].short}, ${day(worst.g)}`);
    }
    add('Most points ever', Math.max(...sums), who(sums, Math.max(...sums)));
    add('Fewest points ever', Math.min(...sums), who(sums, Math.min(...sums)));
    const margins = games.map(g => {
      const [first, second] = [...g.totals].sort((a, b) => (beats(a, b) ? -1 : 1));
      return { g, by: Math.abs(second - first) };
    });
    const winner = g => leadersOf(g.totals).map(p => FAMILY[p]).join(' & ');
    const close = top(margins, m => -m.by), rout = top(margins, m => m.by);
    add('Closest finish', close.by, `${winner(close.g)}, ${day(close.g)}`);
    add('Biggest blowout', rout.by, `${winner(rout.g)}, ${day(rout.g)}`);
    if (hands.length) {
      const outs = tallyOf(p => cells.filter(c => c.p === p && c.points === 0).length);
      add('Went out most', `${Math.max(...outs)}×`, who(outs, Math.max(...outs)));
      const coups = tallyOf(p => hands.filter(({ row }) => coupBy(row) === p).length);
      const most = Math.max(...coups);
      add("Coups d'état", coups.reduce((a, b) => a + b, 0), most ? `${who(coups, most)}${most > 1 ? ` with ${most}` : ''}` : 'None yet');
      const cost = HANDS.map((_, h) => hands.filter(x => x.h === h).reduce((sum, x) => sum + x.row.reduce((a, b) => a + b, 0), 0) / (played.length * FAMILY.length));
      const cruel = cost.indexOf(Math.max(...cost));
      add('Cruelest hand', HANDS[cruel].short, `${Math.round(cost[cruel])} points each on average`);
    }
    return facts;
  }

  function openRecord() {
    renderRecord();
    openDialog($('record'));
    sync();
  }

  // Copying and pasting carries games between devices and web addresses.
  async function copyGames() {
    const text = JSON.stringify({ games: record.games });
    try {
      await navigator.clipboard.writeText(text);
      renderRecord(`Copied ${plural(record.games.length, 'game')}. Paste into Notes to keep a backup, or into Add Games on another device.`);
    } catch {
      openPaste(text, 'Select and copy this text.');
    }
  }

  function openPaste(text = '', note = 'Paste games copied from another device.') {
    $('paste-text').value = text;
    $('paste-note').textContent = note;
    openDialog($('paste'));
    $('paste-text').focus();
    if (text) $('paste-text').select();
  }

  function addPasted() {
    let found = [];
    try {
      const data = JSON.parse($('paste-text').value);
      found = cleanGames(Array.isArray(data) ? data : data.games);
    } catch {
      // Not the text Copy Games makes: found stays empty.
    }
    if (!found.length) {
      $('paste-note').textContent = 'No games found in that text.';
      return;
    }
    const added = found.filter(putGame).length;
    write(RECORD_KEY, record);
    closeDialog($('paste'));
    renderRecord(added ? `Added ${plural(added, 'game')}.` : 'Those games are already here.');
    sync();
  }

  function deleteOpenGame() {
    const { id, label } = sheet;
    confirmThen({
      title: 'Delete this game?',
      text: `The game of ${label} will be removed from the record for good.`,
      yes: 'Delete Game',
      no: 'Keep It',
      run() {
        dropGame(id);
        record.sent = record.sent.filter(s => s !== id);
        write(RECORD_KEY, record);
        closeDialog($('sheet'));
        renderRecord();
        sync();
      },
    });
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

  let confirmed = null;

  function confirmThen({ title, text, yes, no, run }) {
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yes;
    $('confirm-no').textContent = no;
    confirmed = run;
    openDialog($('confirm'));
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
      clip.setAttribute('title', 'Onze');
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

  $('start-game').addEventListener('click', () => startGame([...FAMILY]));

  $('open-players').addEventListener('click', openPlayers);
  $('players-cancel').addEventListener('click', () => closeDialog($('roster')));
  $('players-start').addEventListener('click', startWithGroup);
  $('players-last').addEventListener('click', () => {
    group = lastGroup() || group;
    renderPlayers();
  });
  $('players-add').addEventListener('click', () => {
    group.push('');
    renderPlayers();
    $('names').querySelector('.name:last-child input').focus();
  });
  $('names').addEventListener('click', e => {
    const drop = e.target.closest('[data-drop]');
    if (!drop) return;
    e.preventDefault();
    group.splice(Number(drop.dataset.drop), 1);
    groupCards.push(...groupCards.splice(Number(drop.dataset.drop), 1));
    renderPlayers();
  });
  $('names').addEventListener('input', e => {
    group[Number(e.target.dataset.name)] = e.target.value;
    // A family name brings its own card; any other name gets a random one.
    const seats = groupSeats();
    $('names').querySelectorAll('.pcard').forEach((card, i) => { card.outerHTML = pcardHTML(seats[i]); });
  });
  $('names').addEventListener('focusin', e => {
    if (e.target.matches('input')) e.target.select();
  });
  $('names').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('input')) return;
    e.preventDefault();
    const next = $('names').querySelector(`[data-name="${Number(e.target.dataset.name) + 1}"]`);
    if (next) next.focus();
    else e.target.blur();
  });

  $('open-record').hidden = !recordMode;
  $('roster-note').hidden = !recordMode;
  $('open-record').addEventListener('click', openRecord);
  $('st-record').addEventListener('click', openRecord);
  $('record-close').addEventListener('click', () => closeDialog($('record')));
  $('record-copy').addEventListener('click', copyGames);
  $('record-add').addEventListener('click', () => openPaste());
  $('record-table').addEventListener('click', e => {
    const button = e.target.closest('[data-game]');
    const game = button && record.games.find(g => g.id === button.dataset.game);
    if (game) openSheet(recordedGame(game));
  });
  $('signin').addEventListener('submit', e => {
    e.preventDefault();
    signIn();
  });
  $('paste-cancel').addEventListener('click', () => closeDialog($('paste')));
  $('paste-add').addEventListener('click', addPasted);
  $('sheet-delete').addEventListener('click', deleteOpenGame);

  $('next-hand').addEventListener('click', () => openEntry(state.scores.length));
  $('open-sheet').addEventListener('click', () => openSheet(currentGame()));
  $('st-sheet').addEventListener('click', () => openSheet(currentGame()));
  $('st-next').addEventListener('click', leaveStandings);
  $('sheet-close').addEventListener('click', () => closeDialog($('sheet')));

  $('sheet-table').addEventListener('click', e => {
    const button = e.target.closest('[data-edit]');
    if (button) openEntry(Number(button.dataset.edit));
  });

  $('end-game').addEventListener('click', () => confirmThen({
    title: 'End this game?',
    text: 'The scores so far will be cleared.',
    yes: 'End Game',
    no: 'Keep Playing',
    run() {
      state = null;
      saveState();
      showLanding();
    },
  }));
  $('confirm-no').addEventListener('click', () => closeDialog($('confirm')));
  $('confirm-yes').addEventListener('click', () => {
    closeDialog($('confirm'));
    if (confirmed) confirmed();
    confirmed = null;
  });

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

  // A game finished before the record existed is still on the final screen: keep it.
  if (state && isOver() && !state.endedAt && isFamily(state.players)) {
    state.endedAt = state.startedAt || Date.now();
    recordGame();
    saveState();
  } else {
    sync();
  }

  if (!state) showLanding();
  else if (isOver()) showStandings(false);
  else showGame();
  keepAwake();
})();
