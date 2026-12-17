const test = require('node:test');
const assert = require('node:assert/strict');
const ER = require('./load.js');

const D = ER.data;
const R = ER.rules;
const AI = ER.ai;

function board(pieces, extra) {
  const st = R.newGame();
  st.pieces = pieces.map((p, i) => {
    const hp = p.hp != null ? p.hp : D.ROLES[p.role].hp;
    return { id: 't' + i, side: p.side, role: p.role, x: p.x, y: p.y, hp, maxHp: D.ROLES[p.role].hp };
  });
  return Object.assign(st, extra || {});
}

function sameAction(a, b) {
  return a.type === b.type && a.pieceId === b.pieceId && a.x === b.x && a.y === b.y && a.targetId === b.targetId;
}

test('opening position scores the same for both sides', () => {
  const st = R.newGame();
  assert.ok(Math.abs(AI.evaluate(st, 'ember') - AI.evaluate(st, 'rime')) < 1e-9);
});

test('finished game scores as a big win or loss', () => {
  const st = R.newGame();
  st.winner = 'rime';
  assert.equal(AI.evaluate(st, 'rime'), 1000);
  assert.equal(AI.evaluate(st, 'ember'), -1000);
});

test('every difficulty picks an allowed action from the opening', () => {
  for (const level of Object.keys(AI.LEVELS)) {
    const st = R.newGame();
    const act = AI.chooseAction(st, level, ER.util.makeRng(9));
    assert.ok(R.allActions(st, 'ember').some((a) => sameAction(a, act)), level);
  }
});

test('computer attacks a badly wounded enemy it can reach', () => {
  const st = board([
    { side: 'ember', role: 'brute', x: 3, y: 3 },
    { side: 'ember', role: 'scout', x: 0, y: 3 },
    { side: 'rime', role: 'flyer', x: 4, y: 3, hp: 4 },
    { side: 'rime', role: 'knight', x: 8, y: 6 },
  ]);
  const act = AI.chooseAction(st, 'normal', ER.util.makeRng(1));
  assert.equal(act.type, 'move');
  assert.equal(act.attack, true);
  assert.deepEqual([act.x, act.y], [4, 3]);
});

test('computer breaks the enemy beacon hold when that is the only way not to lose', () => {
  const [b1, b2, b3, b4] = D.BEACONS;
  const st = board([
    { side: 'ember', role: 'scout', x: b1.x, y: b1.y, hp: 10 },
    { side: 'ember', role: 'scout', x: b2.x, y: b2.y, hp: 10 },
    { side: 'ember', role: 'scout', x: b3.x, y: b3.y, hp: 10 },
    { side: 'ember', role: 'scout', x: b4.x, y: b4.y, hp: 10 },
    { side: 'rime', role: 'brute', x: b4.x + 1, y: b4.y },
    { side: 'rime', role: 'scout', x: 8, y: 0 },
  ]);
  st.turn = 'rime';
  const act = AI.chooseAction(st, 'normal', ER.util.makeRng(2));
  assert.equal(act.attack, true);
  assert.ok(D.BEACONS.some((b) => b.x === act.x && b.y === act.y));
});

test('computer mends a nearly dead brute when no better move is on offer', () => {
  // The leader already sits on a beacon and the other near beacon is held.
  const st = board([
    { side: 'ember', role: 'sage', x: 2, y: 1 },
    { side: 'ember', role: 'brute', x: 0, y: 3, hp: 5 },
    { side: 'ember', role: 'knight', x: 2, y: 5 },
    { side: 'rime', role: 'scout', x: 8, y: 6 },
  ]);
  const act = AI.chooseAction(st, 'hard', ER.util.makeRng(3));
  assert.equal(act.type, 'mend');
  assert.equal(act.targetId, 't1');
});

test('computer against computer plays a whole game to an end', () => {
  let st = R.newGame();
  const rng = ER.util.makeRng(42);
  const odds = { ember: AI.makeOdds('easy', 1), rime: AI.makeOdds('easy', 2) };
  let seed = 1;
  let guard = 0;
  while (!st.winner && guard++ < 1000) {
    const act = AI.chooseAction(st, 'easy', rng, odds[st.turn]);
    const r = R.applyAction(st, act);
    if (r.duel) {
      const a = R.pieceById(r.state, r.duel.attackerId);
      const d = R.pieceById(r.state, r.duel.defenderId);
      st = R.resolveDuel(r.state, r.duel, ER.duel.simulate(a, d, r.duel.element, { seed: seed++ }));
    } else st = r.state;
  }
  assert.ok(st.winner, 'game ended');
  assert.ok(st.turnCount <= D.RULES.turnLimit);
});
