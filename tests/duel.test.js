const test = require('node:test');
const assert = require('node:assert/strict');
const ER = require('./load.js');

const D = ER.data;
const DU = ER.duel;

function piece(side, role, hp) {
  const max = D.ROLES[role].hp;
  return { id: side + role, side, role, x: 0, y: 0, hp: hp == null ? max : hp, maxHp: max };
}

// A duel with no pillars, so tests control every shot.
function openDuel(a, b, element) {
  const du = DU.createDuel(a, b, element || 'neutral', { seed: 1 });
  du.pillars = [];
  return du;
}

function steps(du, n, inputs) {
  for (let i = 0; i < n; i++) DU.stepDuel(du, inputs || [{}, {}], 1 / 60);
}

test('Ember fighter always starts on the left, whoever attacks', () => {
  const du1 = DU.createDuel(piece('ember', 'scout'), piece('rime', 'scout'), 'neutral');
  const du2 = DU.createDuel(piece('rime', 'scout'), piece('ember', 'scout'), 'neutral');
  for (const du of [du1, du2]) {
    assert.equal(du.fighters[0].side, 'ember');
    assert.ok(du.fighters[0].x < du.fighters[1].x);
  }
  assert.equal(du1.attackerIndex, 0);
  assert.equal(du2.attackerIndex, 1);
});

test('fighter carries its board wounds into the arena', () => {
  const du = DU.createDuel(piece('ember', 'brute', 40), piece('rime', 'scout'), 'neutral');
  assert.equal(du.fighters[0].hp, 40);
  assert.equal(du.fighters[0].maxHp, 150);
});

test('standing still and striking sends a bolt straight at the foe', () => {
  const du = openDuel(piece('ember', 'scout'), piece('rime', 'brute'));
  du.fighters[0].cd = 0;
  DU.stepDuel(du, [{ fire: true }, {}], 1 / 60);
  assert.equal(du.shots.length, 1);
  const s = du.shots[0];
  assert.ok(s.vx > 0);
  assert.ok(Math.abs(s.vy) < 1e-6);
});

test('bolt that reaches the foe deals its damage once', () => {
  const du = openDuel(piece('ember', 'scout'), piece('rime', 'brute'));
  du.fighters[0].cd = 0;
  DU.stepDuel(du, [{ fire: true }, {}], 1 / 60);
  steps(du, 120);
  assert.equal(du.shots.length, 0);
  assert.equal(du.fighters[1].hp, 150 - D.ROLES.scout.attack.damage);
});

test('home ground makes bolts hit harder and enemy ground softer', () => {
  const hit = (element) => {
    const du = openDuel(piece('ember', 'scout'), piece('rime', 'brute'), element);
    du.fighters[0].cd = 0;
    DU.stepDuel(du, [{ fire: true }, {}], 1 / 60);
    steps(du, 120);
    return 150 - du.fighters[1].hp;
  };
  const base = D.ROLES.scout.attack.damage;
  assert.ok(Math.abs(hit('warm') - base * D.RULES.ownElementBoost) < 1e-9);
  assert.ok(Math.abs(hit('cold') - base * D.RULES.otherElementCut) < 1e-9);
  assert.ok(Math.abs(hit('neutral') - base) < 1e-9);
});

test('holding strike fires only as fast as the cooldown allows', () => {
  const du = openDuel(piece('ember', 'scout'), piece('rime', 'brute'));
  du.fighters[0].cd = 0;
  let shots = 0;
  for (let i = 0; i < 60; i++) {
    DU.stepDuel(du, [{ fire: true }, {}], 1 / 60);
    shots += du.events.filter((e) => e.type === 'shot').length;
  }
  // One second of holding with a 0.42 s cooldown: 3 shots.
  assert.equal(shots, Math.floor(1 / D.ROLES.scout.attack.cooldown) + 1);
});

test('pillar between the fighters blocks the shot', () => {
  const du = DU.createDuel(piece('ember', 'scout'), piece('rime', 'brute'), 'neutral', { seed: 1 });
  du.pillars = [{ x: 320, y: 200, r: 30 }];
  assert.equal(DU.lineClear(du, du.fighters[0].x, 200, du.fighters[1].x, 200), false);
  du.fighters[0].cd = 0;
  DU.stepDuel(du, [{ fire: true }, {}], 1 / 60);
  steps(du, 120);
  assert.equal(du.fighters[1].hp, 150);
});

test('knight sweep lunges in and hits a foe just out of plain reach', () => {
  const du = openDuel(piece('ember', 'knight'), piece('rime', 'scout'));
  const k = du.fighters[0];
  const s = du.fighters[1];
  k.x = 200;
  s.x = 200 + k.radius + s.radius + D.ROLES.knight.attack.reach + 30;
  k.cd = 0;
  DU.stepDuel(du, [{ fire: true }, {}], 1 / 60);
  assert.equal(s.hp, 60 - D.ROLES.knight.attack.damage);
});

test('knight sweep misses a foe that is far away', () => {
  const du = openDuel(piece('ember', 'knight'), piece('rime', 'scout'));
  du.fighters[0].cd = 0;
  DU.stepDuel(du, [{ fire: true }, {}], 1 / 60);
  assert.equal(du.fighters[1].hp, 60);
  assert.ok(du.events.some((e) => e.type === 'swing'));
});

test('knight shield soaks half of a shot from the front but none from behind', () => {
  const front = openDuel(piece('ember', 'brute'), piece('rime', 'knight'));
  front.fighters[0].cd = 0;
  DU.stepDuel(front, [{ fire: true }, {}], 1 / 60);
  steps(front, 200);
  const g = D.ROLES.knight.attack.guard.cut;
  assert.ok(Math.abs(115 - front.fighters[1].hp - D.ROLES.brute.attack.damage * (1 - g)) < 1e-9);

  const back = openDuel(piece('ember', 'brute'), piece('rime', 'knight'));
  back.fighters[0].cd = 0;
  DU.stepDuel(back, [{ fire: true }, { aimX: 1, aimY: 0 }], 1 / 60);
  for (let i = 0; i < 200; i++) DU.stepDuel(back, [{}, { aimX: 1, aimY: 0 }], 1 / 60);
  assert.equal(back.fighters[1].hp, 115 - D.ROLES.brute.attack.damage);
});

test('fighters stay inside the arena and out of pillars', () => {
  const du = DU.createDuel(piece('ember', 'brute'), piece('rime', 'brute'), 'neutral', { seed: 3, layout: 2 });
  for (let i = 0; i < 400; i++) {
    DU.stepDuel(du, [{ mx: -1, my: -1 }, { mx: -1, my: 0.3 }], 1 / 60);
  }
  for (const f of du.fighters) {
    assert.ok(f.x >= f.radius - 1e-9 && f.x <= DU.W - f.radius + 1e-9);
    assert.ok(f.y >= f.radius - 1e-9 && f.y <= DU.H - f.radius + 1e-9);
    for (const p of du.pillars) assert.ok(Math.hypot(f.x - p.x, f.y - p.y) >= p.r + f.radius - 0.5);
  }
});

test('duel with nobody fighting ends when time runs out', () => {
  const du = openDuel(piece('ember', 'scout'), piece('rime', 'scout'));
  du.timeLimit = 2;
  steps(du, 200);
  assert.equal(du.over, true);
  assert.equal(du.timeout, true);
  const o = DU.duelOutcome(du);
  assert.equal(o.attackerHp, 60);
  assert.equal(o.defenderHp, 60);
});

test('outcome reports attacker and defender health even when the defender is on the left', () => {
  const du = openDuel(piece('rime', 'scout', 33), piece('ember', 'brute', 99));
  assert.equal(du.attackerIndex, 1);
  du.fighters[0].hp = 0;
  steps(du, 1);
  const o = DU.duelOutcome(du);
  assert.equal(o.defenderHp, 0);
  assert.equal(o.attackerHp, 33);
});

test('arena layouts are mirror images so neither side gets better cover', () => {
  for (const layout of DU.LAYOUTS) {
    for (const p of layout) {
      assert.ok(layout.some((q) => Math.abs(q.x - (DU.W - p.x)) < 1e-9 && q.y === p.y && q.r === p.r));
    }
  }
});

test('computer duels always finish within the time limit and repeat with the same seed', () => {
  const roles = Object.keys(D.ROLES);
  for (const a of roles) {
    for (const b of roles) {
      const o1 = DU.simulate(piece('ember', a), piece('rime', b), 'neutral', { seed: 5 });
      const o2 = DU.simulate(piece('ember', a), piece('rime', b), 'neutral', { seed: 5 });
      assert.deepEqual(o1, o2);
      assert.ok(o1.attackerHp >= 0 && o1.defenderHp >= 0);
    }
  }
});

test('stronger computer fighter wins more often than a weaker one', () => {
  let hardWins = 0;
  let easyWins = 0;
  for (let s = 1; s <= 30; s++) {
    // Hard on the left half of the games, easy on the left for the other half.
    const left = s % 2 ? 'hard' : 'easy';
    const right = left === 'hard' ? 'easy' : 'hard';
    const o = DU.simulate(piece('ember', 'flyer'), piece('rime', 'flyer'), 'neutral', { seed: s, levels: [left, right] });
    const leftWon = o.defenderHp <= 0 && o.attackerHp > 0;
    const rightWon = o.attackerHp <= 0 && o.defenderHp > 0;
    if ((leftWon && left === 'hard') || (rightWon && right === 'hard')) hardWins++;
    if ((leftWon && left === 'easy') || (rightWon && right === 'easy')) easyWins++;
  }
  assert.ok(hardWins > easyWins, 'hard ' + hardWins + ' vs easy ' + easyWins);
});

test('no single piece kind wins every matchup against every other kind', () => {
  const roles = Object.keys(D.ROLES);
  for (const a of roles) {
    let losses = 0;
    for (const b of roles) {
      if (a === b) continue;
      for (let s = 1; s <= 6; s++) {
        const o = DU.simulate(piece('ember', a), piece('rime', b), 'neutral', { seed: s });
        if (o.attackerHp <= 0) losses++;
      }
    }
    assert.ok(losses > 0, a + ' never lost');
  }
});
