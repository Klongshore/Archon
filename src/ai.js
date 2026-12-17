// Ember & Rime: the computer player for the board.
(function () {
  'use strict';
  const ER = (globalThis.ER = globalThis.ER || {});
  const D = ER.data;
  const R = ER.rules;
  const U = ER.util;

  const LEVELS = {
    easy: { sims: 2, threat: 0, noise: 1.6, randomPick: 0.3, aggression: 0.4, duel: 'easy' },
    normal: { sims: 3, threat: 0.4, noise: 0.25, randomPick: 0, aggression: 0.3, duel: 'normal' },
    hard: { sims: 6, threat: 0.35, noise: 0.05, randomPick: 0, aggression: 0.35, duel: 'hard' },
  };

  function pieceWorth(p) {
    return D.ROLES[p.role].value * (0.45 + 0.55 * (p.hp / p.maxHp));
  }

  // How good a position is for `side`. Positive is good.
  function evaluate(state, side) {
    if (state.winner) {
      if (state.winner === side) return 1000;
      if (state.winner === 'draw') return 0;
      return -1000;
    }
    const foe = R.other(side);
    let score = 0;
    for (const p of state.pieces) {
      let v = pieceWorth(p);
      const el = R.squareElement(state, p.x, p.y);
      if (el === D.FACTIONS[p.side].element) v += 0.08 * D.ROLES[p.role].value;
      // A little pull toward the beacons for everyone but the leader.
      if (p.role !== 'sage') {
        let best = 99;
        for (const b of D.BEACONS) best = Math.min(best, Math.abs(b.x - p.x) + Math.abs(b.y - p.y));
        v += 0.12 / (1 + best);
      }
      score += p.side === side ? v : -v;
    }
    const mine = R.beaconsHeld(state, side);
    const theirs = R.beaconsHeld(state, foe);
    score += mine * 1.6 - theirs * 1.6;
    const all = D.BEACONS.length;
    if (mine === all - 1) score += 1;
    if (theirs === all - 1) score -= 1;
    // Holding every beacon: one more turn and it's over.
    if (mine === all) score += 6;
    if (theirs === all) score -= 6;
    // When well ahead, close in so the game doesn't stall into a draw.
    let lead = 0;
    for (const p of state.pieces) lead += (p.side === side ? 1 : -1) * pieceWorth(p);
    // Pull toward the enemy, more when ahead and the longer nobody has fallen.
    const press = (lead > 2 ? 0.08 : 0.04) + 0.003 * state.quietTurns;
    for (const p of state.pieces) {
      if (p.side !== side) continue;
      let near = 99;
      for (const q of state.pieces) {
        if (q.side === side) continue;
        near = Math.min(near, Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)));
      }
      score -= press * Math.min(near, 9);
    }
    // Spells still in hand are worth a bit.
    const sp = state.spells;
    score += (sp[side].mend ? 0.6 : 0) + (sp[side].wheel ? 0.3 : 0);
    score -= (sp[foe].mend ? 0.6 : 0) + (sp[foe].wheel ? 0.3 : 0);
    return score;
  }

  // Win chance for an attack, from a few short simulated duels. Results are
  // kept so the same question is answered once per game.
  function makeOdds(level, seedBase) {
    const L = LEVELS[level] || LEVELS.normal;
    const memo = new Map();
    return function odds(attacker, defender, element) {
      const bucket = (p) => Math.ceil((p.hp / p.maxHp) * 6);
      const key = [attacker.side, attacker.role, bucket(attacker), defender.role, bucket(defender), element].join('|');
      if (memo.has(key)) return memo.get(key);
      const res = { win: 0, lose: 0, both: 0, stall: 0, aHp: 0, dHp: 0 };
      for (let i = 0; i < L.sims; i++) {
        const o = ER.duel.simulate(attacker, defender, element, {
          seed: seedBase + i * 31 + key.length,
          levels: [L.duel, L.duel],
        });
        if (o.attackerHp <= 0 && o.defenderHp <= 0) res.both++;
        else if (o.defenderHp <= 0) res.win++;
        else if (o.attackerHp <= 0) res.lose++;
        else res.stall++;
        res.aHp += o.attackerHp;
        res.dHp += o.defenderHp;
      }
      for (const k of ['win', 'lose', 'both', 'stall', 'aHp', 'dHp']) res[k] /= L.sims;
      memo.set(key, res);
      return res;
    };
  }

  function attackValue(state, action, side, odds) {
    const r = R.applyAction(state, action, true);
    const a = R.pieceById(r.state, r.duel.attackerId);
    const d = R.pieceById(r.state, r.duel.defenderId);
    const o = odds(a, d, r.duel.element);
    // Average the board after the likely kinds of result.
    const keepA = Math.max(1, o.aHp);
    const keepD = Math.max(1, o.dHp);
    let total = 0;
    if (o.win) total += o.win * evaluate(R.resolveDuel(r.state, r.duel, { attackerHp: keepA, defenderHp: 0 }), side);
    if (o.lose) total += o.lose * evaluate(R.resolveDuel(r.state, r.duel, { attackerHp: 0, defenderHp: keepD }), side);
    if (o.both) total += o.both * evaluate(R.resolveDuel(r.state, r.duel, { attackerHp: 0, defenderHp: 0 }), side);
    if (o.stall) total += o.stall * evaluate(R.resolveDuel(r.state, r.duel, { attackerHp: keepA, defenderHp: keepD }), side);
    return total;
  }

  // The worst the other side can do next turn, as a loss in score.
  function threatAfter(state, side, odds) {
    if (state.winner || state.turn === side) return 0;
    const foe = state.turn;
    let worst = 0;
    for (const act of R.allActions(state, foe)) {
      if (act.type !== 'move') continue;
      if (act.attack) {
        const a = R.pieceById(state, act.pieceId);
        const d = R.pieceAt(state, act.x, act.y);
        const el = R.squareElement(state, act.x, act.y);
        const o = odds(a, d, el);
        let loss = (o.win + o.both) * pieceWorth(d) - (o.lose + o.both) * pieceWorth(a);
        if (R.isBeacon(act.x, act.y) && R.beaconsHeld(state, foe) === D.BEACONS.length - 1) loss += o.win * 4;
        worst = Math.max(worst, loss);
      } else if (R.isBeacon(act.x, act.y) && R.beaconsHeld(state, foe) === D.BEACONS.length - 1 && !R.pieceAt(state, act.x, act.y)) {
        worst = Math.max(worst, 4); // they would hold every beacon
      }
    }
    return worst;
  }

  // Pick an action for the side to move. rng is optional (for tests).
  function chooseAction(state, level, rng, oddsFn) {
    const L = LEVELS[level] || LEVELS.normal;
    rng = rng || Math.random;
    const side = state.turn;
    const odds = oddsFn || makeOdds(level, 101);
    const acts = R.allActions(state, side);
    if (!acts.length) return null;
    const scored = [];
    for (const act of acts) {
      let s;
      if (act.type === 'move' && act.attack) {
        // A small push to fight, growing the longer nobody has fallen.
        s = attackValue(state, act, side, odds) + L.aggression + 0.02 * state.quietTurns;
      } else {
        const r = R.applyAction(state, act, true);
        s = evaluate(r.state, side);
        if (L.threat) s -= L.threat * threatAfter(r.state, side, odds);
      }
      s += (rng() * 2 - 1) * L.noise;
      scored.push({ act, s });
    }
    scored.sort((a, b) => b.s - a.s);
    if (L.randomPick && rng() < L.randomPick) {
      const top = scored.slice(0, Math.min(5, scored.length));
      return top[Math.floor(rng() * top.length)].act;
    }
    return scored[0].act;
  }

  ER.ai = { LEVELS, evaluate, makeOdds, chooseAction, pieceWorth, threatAfter };
})();
