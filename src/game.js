// Ember & Rime: the screens, input and game flow in the browser.
(function () {
  'use strict';
  const ER = globalThis.ER;
  const D = ER.data;
  const R = ER.rules;
  const DU = ER.duel;
  const DR = ER.draw;
  const AU = ER.audio;

  const $ = (id) => document.getElementById(id);
  const canvas = $('view');
  const ctx = canvas.getContext('2d');
  const wheelCtx = $('wheel').getContext('2d');

  // Board placement on the 720 x 540 canvas.
  const SQ = 72;
  const BX = (720 - D.COLS * SQ) / 2;
  const BY = (540 - D.ROWS * SQ) / 2;
  // Arena placement.
  const AX = (720 - DU.W) / 2;
  const AY = 110;

  const STEP = 1 / 60;
  const RECORD_KEY = 'ember-rime-record';
  const SETTINGS_KEY = 'ember-rime-settings';

  const G = {
    scene: 'menu', // menu | board | duel-intro | duel | duel-end | over
    settings: { mode: 'cpu', human: 'ember', level: 'normal' },
    state: null,
    sel: null,
    moves: [],
    hover: null,
    cursor: { x: 0, y: 3 },
    showCursor: false,
    anim: null,
    after: null,
    pending: null,
    duel: null,
    sceneT: 0,
    aiT: 0,
    paused: false,
    t: 0,
    lastMove: null,
    odds: {},
    keys: new Set(),
    mouse: { down: false, ax: 0, ay: 0 },
    touch: { used: false, mx: 0, my: 0, fire: false, stickId: null },
    flash: null,
  };

  // ---------- Settings and record ----------

  function loadJSON(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v && typeof v === 'object' ? v : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function saveJSON(key, v) {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch (e) {
      /* storage may be off */
    }
  }

  const saved = loadJSON(SETTINGS_KEY, {});
  if (saved.mode === 'cpu' || saved.mode === 'pvp') G.settings.mode = saved.mode;
  if (saved.human === 'ember' || saved.human === 'rime') G.settings.human = saved.human;
  if (ER.ai.LEVELS[saved.level]) G.settings.level = saved.level;

  function recordText() {
    const rec = loadJSON(RECORD_KEY, {});
    const parts = [];
    for (const lv of ['easy', 'normal', 'hard']) {
      const r = rec[lv];
      if (r) parts.push(lv[0].toUpperCase() + lv.slice(1) + ': ' + r.w + ' won, ' + r.l + ' lost' + (r.d ? ', ' + r.d + ' drawn' : ''));
    }
    return parts.length ? 'Your record against the computer. ' + parts.join('. ') + '.' : '';
  }

  function addRecord(result) {
    const rec = loadJSON(RECORD_KEY, {});
    const lv = G.settings.level;
    rec[lv] = rec[lv] || { w: 0, l: 0, d: 0 };
    rec[lv][result]++;
    saveJSON(RECORD_KEY, rec);
  }

  // ---------- Menu ----------

  function refreshMenu() {
    for (const group of document.querySelectorAll('[data-group]')) {
      const key = group.dataset.group;
      for (const b of group.querySelectorAll('button')) {
        b.classList.toggle('on', b.dataset.value === G.settings[key]);
      }
    }
    for (const row of document.querySelectorAll('[data-only]')) {
      row.hidden = row.dataset.only !== G.settings.mode;
    }
    $('record').textContent = recordText();
  }

  for (const group of document.querySelectorAll('[data-group]')) {
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      G.settings[group.dataset.group] = b.dataset.value;
      saveJSON(SETTINGS_KEY, G.settings);
      AU.play('select');
      refreshMenu();
    });
  }

  function showOverlay(id, on) {
    $(id).hidden = !on;
  }

  function openMenu() {
    G.scene = 'menu';
    showOverlay('overOv', false);
    showOverlay('menu', true);
    refreshMenu();
  }

  function startGame() {
    AU.unlock();
    $('backBtn').hidden = true;
    $('pauseBtn').textContent = 'Pause';
    showOverlay('menu', false);
    showOverlay('overOv', false);
    G.state = R.newGame();
    G.sel = null;
    G.moves = [];
    G.anim = null;
    G.pending = null;
    G.duel = null;
    G.lastMove = null;
    G.aiT = 0;
    G.paused = false;
    G.odds = {};
    G.cursor = { x: G.settings.human === 'rime' && G.settings.mode === 'cpu' ? D.COLS - 1 : 0, y: 3 };
    $('log').innerHTML = '';
    addLog('A new battle begins. ' + D.FACTIONS.ember.name + ' moves first.');
    G.scene = 'board';
    updatePanel();
  }

  // ---------- Helpers ----------

  function isCpu(side) {
    return G.settings.mode === 'cpu' && side !== G.settings.human;
  }

  function nameOf(p) {
    return D.NAMES[p.side][p.role];
  }

  function addLog(text) {
    const li = document.createElement('li');
    li.textContent = text;
    const log = $('log');
    log.appendChild(li);
    while (log.children.length > 60) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
  }

  function flushStateLog(before, after) {
    const n = after.log.length;
    // The rules keep the last 30 lines; print only the new ones.
    const lastBefore = before.log[before.log.length - 1];
    let start = 0;
    if (lastBefore !== undefined) {
      const i = after.log.lastIndexOf(lastBefore);
      start = i >= 0 ? i + 1 : Math.max(0, n - 1);
    }
    for (let i = start; i < n; i++) addLog(after.log[i]);
  }

  function elementWord(el) {
    return el === 'warm' ? 'warm ground' : el === 'cold' ? 'cold ground' : 'neutral ground';
  }

  function cellFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 720;
    const y = ((e.clientY - r.top) / r.height) * 540;
    return { px: x, py: y, cx: Math.floor((x - BX) / SQ), cy: Math.floor((y - BY) / SQ) };
  }

  function humanTurn() {
    return G.scene === 'board' && G.state && !G.state.winner && !isCpu(G.state.turn) && !G.anim && !G.paused;
  }

  // ---------- Actions ----------

  function doAction(act) {
    const before = G.state;
    const r = R.applyAction(before, act);
    G.sel = null;
    G.moves = [];
    if (act.type === 'mend' || act.type === 'wheel') {
      AU.play('spell');
      G.flash = { t: 0.6, side: before.turn };
      G.state = r.state;
      flushStateLog(before, r.state);
      afterTurn();
      return;
    }
    const p = R.pieceById(before, act.pieceId);
    G.lastMove = { fx: p.x, fy: p.y, tx: act.x, ty: act.y };
    G.anim = { id: p.id, fx: p.x, fy: p.y, tx: act.x, ty: act.y, t: 0, dur: r.duel ? 0.3 : 0.22, attack: !!r.duel };
    AU.play('move');
    if (r.duel) {
      G.pending = r;
      G.after = () => startDuel();
    } else {
      G.after = () => {
        G.state = r.state;
        flushStateLog(before, r.state);
        afterTurn();
      };
    }
  }

  function afterTurn() {
    G.aiT = 0;
    updatePanel();
    if (G.state.winner) endGame();
  }

  function startDuel() {
    const r = G.pending;
    const a = R.pieceById(r.state, r.duel.attackerId);
    const d = R.pieceById(r.state, r.duel.defenderId);
    G.duel = DU.createDuel(a, d, r.duel.element, { seed: 1 + Math.floor(Math.random() * 1e6) });
    G.duelNames = { a: nameOf(a), d: nameOf(d), aSide: a.side };
    G.scene = 'duel-intro';
    G.sceneT = 0;
    G.mouse.down = false;
    G.touch.fire = false;
    AU.play('duel');
    updatePanel();
  }

  function finishDuel() {
    const r = G.pending;
    const out = DU.duelOutcome(G.duel);
    const before = r.state;
    G.state = R.resolveDuel(r.state, r.duel, out);
    flushStateLog(before, G.state);
    G.pending = null;
    G.duel = null;
    G.scene = 'board';
    $('touch').hidden = true;
    afterTurn();
  }

  function endGame() {
    G.scene = 'over';
    const w = G.state.winner;
    let title;
    if (w === 'draw') title = 'A draw';
    else if (G.settings.mode === 'cpu') title = w === G.settings.human ? 'You win!' : 'The computer wins';
    else title = D.FACTIONS[w].name + ' wins!';
    if (G.settings.mode === 'cpu') addRecord(w === 'draw' ? 'd' : w === G.settings.human ? 'w' : 'l');
    AU.play(w !== 'draw' && (G.settings.mode === 'pvp' || w === G.settings.human) ? 'win' : 'lose');
    $('overTitle').textContent = title;
    $('overText').textContent = G.state.winReason + ' It took ' + G.state.turnCount + ' turns.';
    addLog(G.state.winReason);
    showOverlay('overOv', true);
    updatePanel();
  }

  function oddsFor(side) {
    const key = side + G.settings.level;
    if (!G.odds[key]) G.odds[key] = ER.ai.makeOdds(G.settings.level, 101 + (side === 'ember' ? 0 : 50));
    return G.odds[key];
  }

  function cpuMove() {
    const side = G.state.turn;
    const act = ER.ai.chooseAction(G.state, G.settings.level, Math.random, oddsFor(side));
    if (act) doAction(act);
  }

  // ---------- Board input ----------

  function selectCell(x, y) {
    if (!humanTurn() || !R.inBounds(x, y)) return;
    const st = G.state;
    const here = R.pieceAt(st, x, y);
    if (G.mendMode) {
      G.mendMode = false;
      if (here && here.side === st.turn && here.hp < here.maxHp) {
        doAction({ type: 'mend', targetId: here.id });
      } else {
        AU.play('cancel');
        updatePanel();
      }
      return;
    }
    if (here && here.side === st.turn) {
      if (G.sel === here.id) {
        G.sel = null;
        G.moves = [];
        AU.play('cancel');
      } else {
        G.sel = here.id;
        G.moves = R.legalMoves(st, here);
        AU.play('select');
      }
      updatePanel();
      return;
    }
    if (G.sel) {
      const m = G.moves.find((mv) => mv.x === x && mv.y === y);
      if (m) {
        doAction({ type: 'move', pieceId: G.sel, x, y, attack: m.attack });
        return;
      }
    }
    G.sel = null;
    G.moves = [];
    updatePanel();
  }

  canvas.addEventListener('pointerdown', (e) => {
    AU.unlock();
    if (e.pointerType === 'touch') G.touch.used = true;
    if (G.scene === 'board') {
      const c = cellFromEvent(e);
      G.showCursor = false;
      selectCell(c.cx, c.cy);
    } else if (G.scene === 'duel' && e.pointerType === 'mouse') {
      G.mouse.down = true;
      setMouseAim(e);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (G.scene === 'board') {
      const c = cellFromEvent(e);
      const h = R.inBounds(c.cx, c.cy) ? { x: c.cx, y: c.cy } : null;
      if (!h !== !G.hover || (h && (h.x !== G.hover.x || h.y !== G.hover.y))) {
        G.hover = h;
        updateInfo();
      }
    } else if (G.scene === 'duel') {
      setMouseAim(e);
    }
  });
  window.addEventListener('pointerup', () => {
    G.mouse.down = false;
  });
  canvas.addEventListener('pointerleave', () => {
    if (G.hover) {
      G.hover = null;
      updateInfo();
    }
  });

  function setMouseAim(e) {
    const c = cellFromEvent(e);
    G.mouse.ax = c.px - AX;
    G.mouse.ay = c.py - AY;
  }

  // ---------- Touch controls (duel) ----------

  const stick = $('stick');
  const knob = $('knob');
  function stickMove(e) {
    const r = stick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2;
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    G.touch.mx = dx / max;
    G.touch.my = dy / max;
    knob.style.transform = 'translate(' + dx * (40 / max) + 'px,' + dy * (40 / max) + 'px)';
  }
  function stickEnd() {
    G.touch.stickId = null;
    G.touch.mx = 0;
    G.touch.my = 0;
    knob.style.transform = '';
  }
  stick.addEventListener('pointerdown', (e) => {
    G.touch.used = true;
    G.touch.stickId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    stickMove(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === G.touch.stickId) stickMove(e);
  });
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);
  const fireBtn = $('fireBtn');
  fireBtn.addEventListener('pointerdown', (e) => {
    G.touch.fire = true;
    fireBtn.setPointerCapture(e.pointerId);
  });
  fireBtn.addEventListener('pointerup', () => (G.touch.fire = false));
  fireBtn.addEventListener('pointercancel', () => (G.touch.fire = false));

  // ---------- Keyboard ----------

  const GAME_KEYS = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space',
    'Enter',
    'NumpadEnter',
  ]);

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const code = e.code;
    if (code === 'KeyP' && !e.repeat) {
      togglePause();
      return;
    }
    if (code === 'KeyM' && !e.repeat) {
      toggleMute();
      return;
    }
    if (G.scene === 'duel' || G.scene === 'duel-intro') {
      G.keys.add(code);
      if (GAME_KEYS.has(code)) e.preventDefault();
      return;
    }
    if (G.scene === 'board') {
      // Let buttons keep their own Enter and Space.
      const onButton = e.target && e.target.tagName === 'BUTTON';
      const moves = {
        ArrowUp: [0, -1],
        KeyW: [0, -1],
        ArrowDown: [0, 1],
        KeyS: [0, 1],
        ArrowLeft: [-1, 0],
        KeyA: [-1, 0],
        ArrowRight: [1, 0],
        KeyD: [1, 0],
      };
      if (moves[code]) {
        e.preventDefault();
        G.showCursor = true;
        G.cursor.x = Math.max(0, Math.min(D.COLS - 1, G.cursor.x + moves[code][0]));
        G.cursor.y = Math.max(0, Math.min(D.ROWS - 1, G.cursor.y + moves[code][1]));
        G.hover = { x: G.cursor.x, y: G.cursor.y };
        updateInfo();
      } else if ((code === 'Enter' || code === 'Space' || code === 'NumpadEnter') && !onButton) {
        e.preventDefault();
        G.showCursor = true;
        selectCell(G.cursor.x, G.cursor.y);
      } else if (code === 'Escape') {
        G.sel = null;
        G.moves = [];
        G.mendMode = false;
        updatePanel();
      }
    }
  });
  window.addEventListener('keyup', (e) => G.keys.delete(e.code));
  window.addEventListener('blur', () => {
    G.keys.clear();
    G.mouse.down = false;
  });

  function keyVec(up, down, left, right) {
    const k = G.keys;
    let x = 0;
    let y = 0;
    for (const c of up) if (k.has(c)) y -= 1;
    for (const c of down) if (k.has(c)) y += 1;
    for (const c of left) if (k.has(c)) x -= 1;
    for (const c of right) if (k.has(c)) x += 1;
    return { x: Math.sign(x), y: Math.sign(y) };
  }

  function anyKey(codes) {
    return codes.some((c) => G.keys.has(c));
  }

  function humanInput(idx, humans) {
    if (humans === 2) {
      if (idx === 0) {
        const v = keyVec(['KeyW'], ['KeyS'], ['KeyA'], ['KeyD']);
        return { mx: v.x, my: v.y, fire: anyKey(['Space', 'KeyF']) };
      }
      const v = keyVec(['ArrowUp'], ['ArrowDown'], ['ArrowLeft'], ['ArrowRight']);
      return { mx: v.x, my: v.y, fire: anyKey(['Enter', 'NumpadEnter', 'Numpad0']) };
    }
    const v = keyVec(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown'], ['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
    const inp = { mx: v.x + G.touch.mx, my: v.y + G.touch.my, fire: anyKey(['Space', 'Enter', 'KeyF', 'NumpadEnter']) || G.touch.fire };
    if (G.mouse.down) {
      const f = G.duel.fighters[idx];
      inp.fire = true;
      inp.aimX = G.mouse.ax - f.x;
      inp.aimY = G.mouse.ay - f.y;
    }
    return inp;
  }

  // ---------- Buttons ----------

  $('startBtn').addEventListener('click', startGame);
  $('againBtn').addEventListener('click', startGame);
  $('toMenuBtn').addEventListener('click', openMenu);
  // New game opens the menu over a paused game, with a way back to it.
  $('newBtn').addEventListener('click', () => {
    if (G.scene === 'menu') return;
    const live = G.state && !G.state.winner && G.scene !== 'over';
    showOverlay('pauseOv', false);
    showOverlay('overOv', false);
    if (live) {
      G.resumeScene = G.scene;
      G.paused = true;
      $('pauseBtn').textContent = 'Go on';
    }
    $('backBtn').hidden = !live;
    G.scene = 'menu';
    showOverlay('menu', true);
    refreshMenu();
  });
  $('backBtn').addEventListener('click', () => {
    showOverlay('menu', false);
    G.scene = G.resumeScene || 'board';
    G.paused = false;
    $('pauseBtn').textContent = 'Pause';
    G.keys.clear();
  });
  function openHelp() {
    showOverlay('help', true);
  }
  $('helpBtn').addEventListener('click', openHelp);
  $('menuHelpBtn').addEventListener('click', openHelp);
  $('helpClose').addEventListener('click', () => showOverlay('help', false));
  $('pauseBtn').addEventListener('click', togglePause);
  $('resumeBtn').addEventListener('click', togglePause);
  $('muteBtn').addEventListener('click', toggleMute);
  $('mendBtn').addEventListener('click', () => {
    if (!humanTurn()) return;
    G.mendMode = !G.mendMode;
    G.sel = null;
    G.moves = [];
    AU.play(G.mendMode ? 'select' : 'cancel');
    updatePanel();
  });
  $('wheelBtn').addEventListener('click', () => {
    if (!humanTurn()) return;
    doAction({ type: 'wheel' });
  });

  function togglePause() {
    if (G.scene === 'menu' || G.scene === 'over') return;
    G.paused = !G.paused;
    G.keys.clear();
    showOverlay('pauseOv', G.paused);
    $('pauseBtn').textContent = G.paused ? 'Go on' : 'Pause';
  }

  function toggleMute() {
    AU.setMuted(!AU.isMuted());
    $('muteBtn').textContent = AU.isMuted() ? 'Sound off' : 'Sound on';
  }

  // ---------- Side panel ----------

  function updatePanel() {
    const st = G.state;
    const tb = $('turnBox');
    if (!st) {
      tb.textContent = '';
      return;
    }
    const f = D.FACTIONS[st.turn];
    let who = f.name;
    if (G.settings.mode === 'cpu') who = isCpu(st.turn) ? 'Computer (' + f.short + ')' : 'You (' + f.short + ')';
    if (st.winner) tb.textContent = 'Game over';
    else if (G.scene.startsWith('duel')) tb.textContent = 'Battle!';
    else tb.innerHTML = '<span class="' + st.turn + '">' + who + '</span> to move' + (isCpu(st.turn) ? '…' : '');
    $('seasonText').textContent = 'Season: ' + R.seasonName(st.stage);
    $('beaconText').textContent =
      'Beacons: Ember ' + R.beaconsHeld(st, 'ember') + ', Rime ' + R.beaconsHeld(st, 'rime') + ' of ' + D.BEACONS.length + '. Turn ' + (st.turnCount + 1) + '.';
    // Spells
    const side = st.turn;
    const can = humanTurn() && !!R.sageOf(st, side);
    const sp = st.spells[side];
    const wounded = st.pieces.some((p) => p.side === side && p.hp < p.maxHp);
    $('mendBtn').disabled = !(can && sp.mend && wounded);
    $('wheelBtn').disabled = !(can && sp.wheel);
    $('mendBtn').classList.toggle('on', !!G.mendMode);
    let hint = '';
    if (G.mendMode) hint = 'Click a wounded piece of yours to heal it fully.';
    else if (!R.sageOf(st, side)) hint = 'Your leader has fallen, so no spells.';
    else hint = (sp.mend ? 'Mend ready. ' : 'Mend used. ') + (sp.wheel ? 'Wheel ready.' : 'Wheel used.');
    $('spellHint').textContent = hint;
    updateInfo();
    drawWheel();
  }

  function updateInfo() {
    const st = G.state;
    const el = $('info');
    if (!st) {
      el.textContent = '';
      return;
    }
    let p = null;
    if (G.hover) p = R.pieceAt(st, G.hover.x, G.hover.y);
    if (!p && G.sel) p = R.pieceById(st, G.sel);
    const cell = G.hover || (p ? { x: p.x, y: p.y } : null);
    let html = '';
    if (p) {
      const role = D.ROLES[p.role];
      html +=
        '<b class="' + p.side + '">' + nameOf(p) + '</b> (' + D.FACTIONS[p.side].short + ')<br>' +
        'Health ' + Math.round(p.hp) + ' of ' + p.maxHp + '. Moves ' + role.move + (role.fly ? ', flies' : '') + '.<br>' +
        D.BLURBS[p.role] + '<br>';
    } else if (!G.hover) {
      html += 'Point at a square or piece to learn about it.<br>';
    }
    if (cell) {
      const e = R.squareElement(st, cell.x, cell.y);
      const k = D.KINDS[cell.y][cell.x];
      let kind = k === '*' ? 'Beacon, ' : k === 'A' || k === 'B' ? 'Shifting square, ' : '';
      html += kind + elementWord(e) + ' now.';
      if (e !== 'neutral') html += ' ' + (e === 'warm' ? 'Ember' : 'Rime') + ' hits harder here.';
    }
    el.innerHTML = html;
  }

  function drawWheel() {
    const c = wheelCtx;
    c.clearRect(0, 0, 84, 84);
    if (G.state) DR.drawSeasonWheel(c, 42, 42, 38, G.state.stage);
  }

  // ---------- Drawing ----------

  function drawBoard() {
    const st = G.state;
    ctx.fillStyle = '#16131f';
    ctx.fillRect(0, 0, 720, 540);
    for (let y = 0; y < D.ROWS; y++) {
      for (let x = 0; x < D.COLS; x++) {
        const px = BX + x * SQ;
        const py = BY + y * SQ;
        const el = R.squareElement(st, x, y);
        ctx.fillStyle = DR.SQUARE[el];
        ctx.fillRect(px, py, SQ, SQ);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, SQ - 1, SQ - 1);
        const k = D.KINDS[y][x];
        if (k === 'A' || k === 'B') {
          // A swirl marks squares that change with the seasons.
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px + 12, py + 12, 6, 0, Math.PI * 1.4);
          ctx.stroke();
        }
        if (k === '*') {
          const owner = R.pieceAt(st, x, y);
          DR.drawBeacon(ctx, px + SQ / 2, py + SQ / 2, SQ, G.t, owner ? owner.side : null);
        }
      }
    }
    if (G.lastMove) {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(BX + G.lastMove.fx * SQ + 3, BY + G.lastMove.fy * SQ + 3, SQ - 6, SQ - 6);
      ctx.setLineDash([]);
    }
    // Legal moves
    for (const m of G.moves) {
      const px = BX + m.x * SQ;
      const py = BY + m.y * SQ;
      ctx.fillStyle = m.attack ? 'rgba(255,70,70,0.3)' : 'rgba(150,255,150,0.18)';
      ctx.fillRect(px + 2, py + 2, SQ - 4, SQ - 4);
      if (!m.attack) {
        ctx.fillStyle = 'rgba(190,255,190,0.6)';
        ctx.beginPath();
        ctx.arc(px + SQ / 2, py + SQ / 2, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,110,110,0.9)';
        ctx.lineWidth = 3;
        ctx.strokeRect(px + 3, py + 3, SQ - 6, SQ - 6);
      }
    }
    if (G.mendMode) {
      for (const p of st.pieces) {
        if (p.side !== st.turn || p.hp >= p.maxHp) continue;
        ctx.strokeStyle = 'rgba(140,255,170,0.9)';
        ctx.lineWidth = 3;
        ctx.strokeRect(BX + p.x * SQ + 3, BY + p.y * SQ + 3, SQ - 6, SQ - 6);
      }
    }
    // Pieces
    for (const p of st.pieces) {
      let x = p.x;
      let y = p.y;
      if (G.anim && G.anim.id === p.id) {
        let k = Math.min(1, G.anim.t / G.anim.dur);
        k = k * k * (3 - 2 * k);
        if (G.anim.attack) k *= 0.6;
        x = G.anim.fx + (G.anim.tx - G.anim.fx) * k;
        y = G.anim.fy + (G.anim.ty - G.anim.fy) * k;
      }
      const cx = BX + x * SQ + SQ / 2;
      const cy = BY + y * SQ + SQ / 2;
      if (G.sel === p.id) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.strokeRect(BX + p.x * SQ + 2, BY + p.y * SQ + 2, SQ - 4, SQ - 4);
      }
      DR.drawPiece(ctx, p.side, p.role, cx, cy, SQ, G.t);
      if (p.hp < p.maxHp) DR.hpBar(ctx, cx - 22, cy + SQ * 0.36, 44, 6, p.hp / p.maxHp);
    }
    if (G.showCursor && humanTurn()) {
      ctx.strokeStyle = '#ffe680';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 5]);
      ctx.strokeRect(BX + G.cursor.x * SQ + 4, BY + G.cursor.y * SQ + 4, SQ - 8, SQ - 8);
      ctx.setLineDash([]);
    }
    if (G.flash) {
      ctx.fillStyle = DR.PAL[G.flash.side].glow;
      ctx.globalAlpha = Math.max(0, G.flash.t) * 0.4;
      ctx.fillRect(0, 0, 720, 540);
      ctx.globalAlpha = 1;
    }
    if (st && !st.winner && isCpu(st.turn) && G.scene === 'board') {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(250, 4, 220, 22);
      ctx.fillStyle = '#fff';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('The computer is thinking…', 360, 19);
    }
  }

  function drawDuel() {
    const du = G.duel;
    ctx.fillStyle = '#100e18';
    ctx.fillRect(0, 0, 720, 540);
    // Arena floor tinted by the ground's element.
    const floor = { warm: '#4a2414', cold: '#173450', neutral: '#2a2638' }[du.element];
    ctx.fillStyle = floor;
    ctx.fillRect(AX, AY, DU.W, DU.H);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = 40; x < DU.W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(AX + x, AY);
      ctx.lineTo(AX + x, AY + DU.H);
      ctx.stroke();
    }
    for (let y = 40; y < DU.H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(AX, AY + y);
      ctx.lineTo(AX + DU.W, AY + y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#4a4460';
    ctx.lineWidth = 3;
    ctx.strokeRect(AX, AY, DU.W, DU.H);
    for (const p of du.pillars) {
      const g = ctx.createRadialGradient(AX + p.x - p.r * 0.3, AY + p.y - p.r * 0.3, 2, AX + p.x, AY + p.y, p.r);
      g.addColorStop(0, '#8c84a3');
      g.addColorStop(1, '#3d3850');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(AX + p.x, AY + p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fighters
    du.fighters.forEach((f, i) => {
      const x = AX + f.x;
      const y = AY + f.y;
      if (f.swingT > 0) {
        const a = f.attack;
        ctx.fillStyle = DR.PAL[f.side].glow;
        ctx.globalAlpha = f.swingT * 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, f.radius + a.reach, f.aim - a.arc / 2, f.aim + a.arc / 2);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (f.hp > 0) {
        // Aim marker
        ctx.strokeStyle = DR.PAL[f.side].glow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(f.aim) * (f.radius + 4), y + Math.sin(f.aim) * (f.radius + 4));
        ctx.lineTo(x + Math.cos(f.aim) * (f.radius + 12), y + Math.sin(f.aim) * (f.radius + 12));
        ctx.stroke();
        if (f.attack.guard) {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, f.radius + 6, f.aim - f.attack.guard.arc / 2, f.aim + f.attack.guard.arc / 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = f.hp > 0 ? 1 : 0.3;
      DR.drawPiece(ctx, f.side, f.role, x, y, f.radius * 3.4, G.t + i);
      ctx.globalAlpha = 1;
      if (f.hurtT > 0) {
        ctx.fillStyle = 'rgba(255,255,255,' + f.hurtT * 3 + ')';
        ctx.beginPath();
        ctx.arc(x, y, f.radius + 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    for (const s of du.shots) {
      const P = DR.PAL[s.side];
      ctx.fillStyle = P.main;
      ctx.shadowColor = P.main;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(AX + s.x, AY + s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = P.glow;
      ctx.beginPath();
      ctx.arc(AX + s.x, AY + s.y, s.r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Top bar: names, health and time.
    ctx.textAlign = 'left';
    ctx.font = 'bold 16px system-ui, sans-serif';
    const fl = du.fighters[0];
    const fr = du.fighters[1];
    const nl = D.NAMES[fl.side][fl.role];
    const nr = D.NAMES[fr.side][fr.role];
    ctx.fillStyle = DR.PAL[fl.side].main;
    ctx.fillText(nl + (du.attackerIndex === 0 ? ' (attacking)' : ''), AX, 34);
    DR.hpBar(ctx, AX, 44, 260, 16, Math.max(0, fl.hp) / fl.maxHp, fl.side);
    ctx.textAlign = 'right';
    ctx.fillStyle = DR.PAL[fr.side].main;
    ctx.fillText((du.attackerIndex === 1 ? '(attacking) ' : '') + nr, AX + DU.W, 34);
    DR.hpBar(ctx, AX + DU.W - 260, 44, 260, 16, Math.max(0, fr.hp) / fr.maxHp, fr.side);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(String(Math.max(0, Math.ceil(du.timeLimit - du.time))), 360, 40);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#bdb6d3';
    let groundNote = 'Neutral ground: no one hits harder.';
    if (du.element !== 'neutral') {
      groundNote = (du.element === 'warm' ? 'Warm ground: Ember hits harder.' : 'Cold ground: Rime hits harder.');
    }
    ctx.fillText(groundNote, 360, 84);
    ctx.fillText(controlsNote(), 360, AY + DU.H + 22);

    if (G.scene === 'duel-intro') {
      banner('Battle!', G.duelNames.a + ' attacks ' + G.duelNames.d);
    } else if (G.scene === 'duel-end') {
      let msg;
      const o = DU.duelOutcome(du);
      if (o.timeout) msg = 'Time is up. The attacker falls back.';
      else if (o.attackerHp <= 0 && o.defenderHp <= 0) msg = 'Both fall.';
      else if (o.defenderHp <= 0) msg = G.duelNames.a + ' wins.';
      else msg = G.duelNames.d + ' holds.';
      banner(msg, '');
    }
  }

  function controlsNote() {
    const humans = G.duel.fighters.filter((f) => !isCpu(f.side)).length;
    if (humans === 2) return 'Ember: WASD + Space.   Rime: arrow keys + Enter.';
    if (humans === 0) return '';
    if (G.touch.used) return 'Move with the stick, tap Strike to attack.';
    return 'Move: WASD or arrows. Strike: Space. Or hold the mouse to fire at the pointer.';
  }

  function banner(big, small) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 230, 720, 90);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 32px system-ui, sans-serif';
    ctx.fillText(big, 360, 270);
    if (small) {
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(small, 360, 300);
    }
  }

  // ---------- Main loop ----------

  let acc = 0;
  let last = performance.now();

  function duelStep() {
    const du = G.duel;
    const humans = du.fighters.filter((f) => !isCpu(f.side)).length;
    const inputs = du.fighters.map((f, i) =>
      isCpu(f.side) ? DU.duelAI(du, i, ER.ai.LEVELS[G.settings.level].duel) : humanInput(i, humans),
    );
    DU.stepDuel(du, inputs, STEP);
    for (const ev of du.events) {
      if (ev.type === 'shot') AU.play(du.fighters[ev.idx].side === 'ember' ? 'shotEmber' : 'shotRime');
      else if (ev.type === 'swing') AU.play('swing');
      else if (ev.type === 'hit') AU.play('hit');
      else if (ev.type === 'guard') AU.play('guard');
      else if (ev.type === 'fall') AU.play('fall');
    }
    if (du.over) {
      G.scene = 'duel-end';
      G.sceneT = 0;
    }
  }

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (!G.paused) {
      G.t += dt;
      if (G.flash) {
        G.flash.t -= dt;
        if (G.flash.t <= 0) G.flash = null;
      }
      if (G.anim) {
        G.anim.t += dt;
        if (G.anim.t >= G.anim.dur) {
          G.anim = null;
          const f = G.after;
          G.after = null;
          if (f) f();
        }
      } else if (G.scene === 'board' && G.state && !G.state.winner && isCpu(G.state.turn)) {
        G.aiT += dt;
        if (G.aiT > 0.6) {
          G.aiT = -999;
          cpuMove();
        }
      }
      if (G.scene === 'duel-intro') {
        G.sceneT += dt;
        if (G.sceneT > 1.4) {
          G.scene = 'duel';
          const humans = G.duel.fighters.filter((f) => !isCpu(f.side)).length;
          $('touch').hidden = !(G.touch.used && humans === 1);
        }
      } else if (G.scene === 'duel') {
        acc += dt;
        while (acc >= STEP && G.scene === 'duel') {
          duelStep();
          acc -= STEP;
        }
      } else if (G.scene === 'duel-end') {
        G.sceneT += dt;
        if (G.sceneT > 1.5) finishDuel();
      }
    }
    const showing = G.scene === 'menu' ? G.resumeScene || '' : G.scene;
    if (G.duel && showing.startsWith('duel')) drawDuel();
    else if (G.state && (G.scene !== 'menu' || !$('backBtn').hidden)) drawBoard();
    else drawTitle();
    requestAnimationFrame(frame);
  }

  function drawTitle() {
    ctx.fillStyle = '#16131f';
    ctx.fillRect(0, 0, 720, 540);
    const roles = ['scout', 'knight', 'flyer', 'brute', 'sage'];
    roles.forEach((r, i) => {
      DR.drawPiece(ctx, 'ember', r, 110 + i * 125, 90, 80, G.t);
      DR.drawPiece(ctx, 'rime', r, 110 + i * 125, 460, 80, G.t + 1);
    });
  }

  // Keep the board through a page reload when the page is updated.
  const hot = globalThis.claude && globalThis.claude.hot;
  if (hot && hot.snapshot) {
    hot.snapshot(() => ({
      settings: G.settings,
      state: G.state && !G.state.winner && G.scene !== 'menu' ? G.state : null,
    }));
  }
  function boot(data) {
    data = data || {};
    if (data.settings && data.settings.mode) Object.assign(G.settings, data.settings);
    refreshMenu();
    if (data.state && data.state.pieces) {
      startGame();
      G.state = data.state;
      $('log').innerHTML = '';
      addLog('Picked up where you left off.');
      updatePanel();
    }
  }
  if (hot && hot.ready) hot.ready(boot);
  else boot({});
  requestAnimationFrame(frame);

  // Exposed for debugging in the browser console.
  ER.game = G;
})();
