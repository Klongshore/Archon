const test = require('node:test');
const assert = require('node:assert/strict');
const ER = require('./load.js');

const D = ER.data;
const R = ER.rules;

// An empty board with just the pieces given, Ember to move.
function board(pieces, extra) {
  const st = R.newGame();
  st.pieces = pieces.map((p, i) => {
    const hp = p.hp != null ? p.hp : D.ROLES[p.role].hp;
    return { id: 't' + i, side: p.side, role: p.role, x: p.x, y: p.y, hp, maxHp: D.ROLES[p.role].hp };
  });
  return Object.assign(st, extra || {});
}

test('new game puts eleven pieces on each side, Ember on the left and moving first', () => {
  const st = R.newGame();
  assert.equal(R.countSide(st, 'ember'), 11);
  assert.equal(R.countSide(st, 'rime'), 11);
  for (const p of st.pieces) {
    if (p.side === 'ember') assert.ok(p.x <= 1);
    else assert.ok(p.x >= D.COLS - 2);
  }
  assert.equal(st.turn, 'ember');
  assert.equal(st.winner, null);
});

test('new game gives each side one leader and full health', () => {
  const st = R.newGame();
  for (const side of D.SIDES) {
    assert.equal(st.pieces.filter((p) => p.side === side && p.role === 'sage').length, 1);
  }
  for (const p of st.pieces) assert.equal(p.hp, p.maxHp);
});

test('board layout is a mirror image with warm and cold swapped', () => {
  const swap = { W: 'C', C: 'W', A: 'B', B: 'A', N: 'N', '*': '*' };
  for (let y = 0; y < D.ROWS; y++) {
    for (let x = 0; x < D.COLS; x++) {
      assert.equal(D.KINDS[y][D.COLS - 1 - x], swap[D.KINDS[y][x]], 'square ' + x + ',' + y);
    }
  }
});

test('starting position is fair: each beacon has a mirror twin', () => {
  for (const b of D.BEACONS) {
    assert.ok(D.BEACONS.some((o) => o.x === D.COLS - 1 - b.x && o.y === b.y));
  }
});

test('shifting squares are warm or cold by season and neutral in Thaw', () => {
  const st = R.newGame();
  const a = { x: 3, y: 0 }; // phase A
  const b = { x: 5, y: 0 }; // phase B
  assert.equal(D.KINDS[a.y][a.x], 'A');
  assert.equal(D.KINDS[b.y][b.x], 'B');
  st.stage = 0; // Blaze
  assert.equal(R.squareElement(st, a.x, a.y), 'warm');
  assert.equal(R.squareElement(st, b.x, b.y), 'cold');
  st.stage = 4; // Frost
  assert.equal(R.squareElement(st, a.x, a.y), 'cold');
  assert.equal(R.squareElement(st, b.x, b.y), 'warm');
  st.stage = 2; // Thaw
  assert.equal(R.squareElement(st, a.x, a.y), 'neutral');
  // Fixed squares never change.
  for (let s = 0; s < 8; s++) {
    st.stage = s;
    assert.equal(R.squareElement(st, 0, 0), 'warm');
    assert.equal(R.squareElement(st, 8, 0), 'cold');
    for (const bc of D.BEACONS) assert.equal(R.squareElement(st, bc.x, bc.y), 'neutral');
  }
});

test('element bonus makes hits stronger on home ground and weaker on enemy ground', () => {
  assert.equal(R.damageMultiplier('ember', 'warm'), D.RULES.ownElementBoost);
  assert.equal(R.damageMultiplier('ember', 'cold'), D.RULES.otherElementCut);
  assert.equal(R.damageMultiplier('rime', 'cold'), D.RULES.ownElementBoost);
  assert.equal(R.damageMultiplier('rime', 'neutral'), 1);
});

test('walker on open ground reaches squares in straight steps up to its move', () => {
  const st = board([{ side: 'ember', role: 'scout', x: 4, y: 3 }, { side: 'rime', role: 'scout', x: 8, y: 6 }]);
  const moves = R.legalMoves(st, st.pieces[0]);
  // A move of 3 with no diagonals covers a diamond of 24 squares.
  assert.equal(moves.length, 24);
  for (const m of moves) assert.ok(Math.abs(m.x - 4) + Math.abs(m.y - 3) <= 3);
});

test('walker cannot pass through a piece but may attack an enemy in the way', () => {
  const st = board([
    { side: 'ember', role: 'knight', x: 0, y: 3 },
    { side: 'ember', role: 'scout', x: 0, y: 2 },
    { side: 'rime', role: 'scout', x: 1, y: 3 },
    { side: 'ember', role: 'scout', x: 0, y: 4 },
  ]);
  const moves = R.legalMoves(st, st.pieces[0]);
  assert.deepEqual(moves, [{ x: 1, y: 3, attack: true }]);
});

test('flyer hops over pieces and never lands on a friend', () => {
  const st = board([
    { side: 'ember', role: 'flyer', x: 0, y: 3 },
    { side: 'ember', role: 'scout', x: 1, y: 3 },
    { side: 'rime', role: 'scout', x: 4, y: 3 },
  ]);
  const moves = R.legalMoves(st, st.pieces[0]);
  assert.ok(moves.some((m) => m.x === 2 && m.y === 3 && !m.attack));
  assert.ok(moves.some((m) => m.x === 4 && m.y === 3 && m.attack));
  assert.ok(!moves.some((m) => m.x === 1 && m.y === 3));
  assert.ok(!moves.some((m) => m.x === 5));
});

test('applying a move that is not allowed throws', () => {
  const st = R.newGame();
  assert.throws(() => R.applyAction(st, { type: 'move', pieceId: 'p0', x: 5, y: 5 }));
  const rimePiece = st.pieces.find((p) => p.side === 'rime');
  assert.throws(() => R.applyAction(st, { type: 'move', pieceId: rimePiece.id, x: 6, y: 0 }));
});

test('plain move ends the turn and turns the season wheel', () => {
  const st = R.newGame();
  const scout = st.pieces.find((p) => p.side === 'ember' && p.role === 'scout');
  const r = R.applyAction(st, { type: 'move', pieceId: scout.id, x: 2, y: scout.y });
  assert.equal(r.duel, null);
  assert.equal(r.state.turn, 'rime');
  assert.equal(r.state.stage, (st.stage + 1) % 8);
  assert.equal(R.pieceById(r.state, scout.id).x, 2);
  // The original state is untouched.
  assert.equal(R.pieceById(st, scout.id).x, 1);
});

test('moving onto an enemy starts a duel on that square and waits for the result', () => {
  const st = board([{ side: 'ember', role: 'scout', x: 3, y: 3 }, { side: 'rime', role: 'scout', x: 4, y: 3 }]);
  const r = R.applyAction(st, { type: 'move', pieceId: 't0', x: 4, y: 3, attack: true });
  assert.ok(r.duel);
  assert.equal(r.duel.attackerId, 't0');
  assert.equal(r.duel.defenderId, 't1');
  assert.equal(r.duel.element, R.squareElement(st, 4, 3));
  assert.equal(r.state.turn, 'ember');
});

function duelFrom(attack) {
  const st = board([
    { side: 'ember', role: 'scout', x: 3, y: 3 },
    { side: 'rime', role: 'scout', x: 4, y: 3 },
    { side: 'ember', role: 'knight', x: 0, y: 0 },
    { side: 'rime', role: 'knight', x: 8, y: 0 },
  ]);
  return R.applyAction(st, { type: 'move', pieceId: 't0', x: 4, y: 3, attack });
}

test('attacker that wins a duel takes the square and keeps its wounds', () => {
  const r = duelFrom(true);
  const st = R.resolveDuel(r.state, r.duel, { attackerHp: 20, defenderHp: 0 });
  const a = R.pieceById(st, 't0');
  assert.deepEqual([a.x, a.y], [4, 3]);
  assert.equal(R.pieceById(st, 't1'), null);
  // 20 hp, plus nothing healed yet because it is now Rime's turn.
  assert.equal(a.hp, 20);
  assert.equal(st.turn, 'rime');
});

test('defender that wins a duel stays put and the attacker is gone', () => {
  const r = duelFrom(true);
  const st = R.resolveDuel(r.state, r.duel, { attackerHp: 0, defenderHp: 30 });
  assert.equal(R.pieceById(st, 't0'), null);
  const d = R.pieceById(st, 't1');
  assert.deepEqual([d.x, d.y], [4, 3]);
});

test('duel that runs out of time sends the attacker back and keeps both alive', () => {
  const r = duelFrom(true);
  const st = R.resolveDuel(r.state, r.duel, { attackerHp: 40, defenderHp: 25, timeout: true });
  const a = R.pieceById(st, 't0');
  assert.deepEqual([a.x, a.y], [3, 3]);
  assert.ok(R.pieceById(st, 't1'));
});

test('both fighters falling removes both pieces', () => {
  const r = duelFrom(true);
  const st = R.resolveDuel(r.state, r.duel, { attackerHp: 0, defenderHp: 0 });
  assert.equal(R.pieceById(st, 't0'), null);
  assert.equal(R.pieceById(st, 't1'), null);
});

test('defeating the last enemy piece wins the game', () => {
  const st = board([{ side: 'ember', role: 'scout', x: 3, y: 3 }, { side: 'rime', role: 'scout', x: 4, y: 3 }]);
  const r = R.applyAction(st, { type: 'move', pieceId: 't0', x: 4, y: 3, attack: true });
  const done = R.resolveDuel(r.state, r.duel, { attackerHp: 10, defenderHp: 0 });
  assert.equal(done.winner, 'ember');
  assert.throws(() => R.applyAction(done, { type: 'move', pieceId: 't0', x: 4, y: 2 }));
});

test('taking the last beacon does not win at once, but holding them through the enemy turn does', () => {
  const [b1, b2, b3, b4] = D.BEACONS;
  const st = board([
    { side: 'ember', role: 'scout', x: b1.x, y: b1.y },
    { side: 'ember', role: 'scout', x: b2.x, y: b2.y },
    { side: 'ember', role: 'scout', x: b3.x, y: b3.y },
    { side: 'ember', role: 'scout', x: b4.x - 1, y: b4.y },
    { side: 'rime', role: 'scout', x: 8, y: 3 },
  ]);
  let r = R.applyAction(st, { type: 'move', pieceId: 't3', x: b4.x, y: b4.y });
  assert.equal(r.state.winner, null);
  assert.equal(R.beaconsHeld(r.state, 'ember'), 4);
  // Rime moves somewhere harmless; Ember still holds all four.
  r = R.applyAction(r.state, { type: 'move', pieceId: 't4', x: 8, y: 2 });
  assert.equal(r.state.winner, 'ember');
  assert.match(r.state.winReason, /beacons/);
});

test('breaking a beacon in the enemy turn stops the beacon win', () => {
  const [b1, b2, b3, b4] = D.BEACONS;
  const st = board([
    { side: 'ember', role: 'scout', x: b1.x, y: b1.y },
    { side: 'ember', role: 'scout', x: b2.x, y: b2.y },
    { side: 'ember', role: 'scout', x: b3.x, y: b3.y },
    { side: 'ember', role: 'scout', x: b4.x, y: b4.y },
    { side: 'rime', role: 'knight', x: b4.x + 1, y: b4.y },
  ]);
  st.turn = 'rime';
  const r = R.applyAction(st, { type: 'move', pieceId: 't4', x: b4.x, y: b4.y, attack: true });
  const after = R.resolveDuel(r.state, r.duel, { attackerHp: 50, defenderHp: 0 });
  assert.equal(after.winner, null);
  assert.equal(R.beaconsHeld(after, 'ember'), 3);
});

test('pieces heal a little at the start of their turn and more on a beacon', () => {
  const b = D.BEACONS[0];
  const st = board([
    { side: 'ember', role: 'scout', x: 8, y: 6, hp: 10 },
    { side: 'rime', role: 'knight', x: b.x, y: b.y, hp: 10 },
    { side: 'rime', role: 'scout', x: 8, y: 0, hp: 10 },
    { side: 'rime', role: 'brute', x: 7, y: 0 },
  ]);
  const r = R.applyAction(st, { type: 'move', pieceId: 't0', x: 8, y: 5 });
  const knight = R.pieceById(r.state, 't1');
  const scout = R.pieceById(r.state, 't2');
  const brute = R.pieceById(r.state, 't3');
  assert.equal(scout.hp, 10 + Math.round(60 * D.RULES.healPerTurn));
  assert.equal(knight.hp, 10 + Math.round(knight.maxHp * (D.RULES.healPerTurn + D.RULES.beaconHeal)));
  assert.equal(brute.hp, brute.maxHp);
  // Ember's own piece did not heal on Rime's turn start.
  assert.equal(R.pieceById(r.state, 't0').hp, 10);
});

test('mend fully heals one piece and can be cast only once', () => {
  const st = board([
    { side: 'ember', role: 'sage', x: 0, y: 3 },
    { side: 'ember', role: 'brute', x: 0, y: 2, hp: 20 },
    { side: 'ember', role: 'scout', x: 1, y: 2, hp: 5 },
    { side: 'rime', role: 'scout', x: 8, y: 3 },
  ]);
  const acts = R.allActions(st, 'ember');
  assert.ok(acts.some((a) => a.type === 'mend' && a.targetId === 't1'));
  assert.ok(!acts.some((a) => a.type === 'mend' && a.targetId === 't0'));
  let r = R.applyAction(st, { type: 'mend', targetId: 't1' });
  assert.equal(R.pieceById(r.state, 't1').hp, 150);
  assert.equal(r.state.spells.ember.mend, false);
  r = R.applyAction(r.state, { type: 'move', pieceId: 't3', x: 8, y: 4 });
  assert.ok(!R.allActions(r.state, 'ember').some((a) => a.type === 'mend'));
});

test('turning the wheel jumps the seasons half way round, then the turn ends', () => {
  const st = R.newGame();
  st.stage = 0;
  const r = R.applyAction(st, { type: 'wheel' });
  assert.equal(r.state.stage, 5);
  assert.equal(r.state.spells.ember.wheel, false);
  assert.equal(r.state.turn, 'rime');
});

test('spells are gone once the leader falls', () => {
  const st = board([
    { side: 'ember', role: 'brute', x: 0, y: 2, hp: 20 },
    { side: 'rime', role: 'scout', x: 8, y: 3 },
  ]);
  assert.ok(!R.allActions(st, 'ember').some((a) => a.type === 'mend' || a.type === 'wheel'));
});

test('long stretch with no piece falling ends in a draw', () => {
  const st = board([{ side: 'ember', role: 'scout', x: 0, y: 0 }, { side: 'rime', role: 'scout', x: 8, y: 6 }]);
  st.quietTurns = D.RULES.quietTurnLimit - 1;
  const r = R.applyAction(st, { type: 'move', pieceId: 't0', x: 0, y: 1 });
  assert.equal(r.state.winner, 'draw');
});

test('reaching the turn limit gives the win to the side with more strength left', () => {
  const st = board([
    { side: 'ember', role: 'brute', x: 0, y: 0 },
    { side: 'rime', role: 'scout', x: 8, y: 6 },
  ]);
  st.turnCount = D.RULES.turnLimit - 1;
  const r = R.applyAction(st, { type: 'move', pieceId: 't0', x: 0, y: 1 });
  assert.equal(r.state.winner, 'ember');
});
