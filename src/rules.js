// Ember & Rime: board rules. Pure functions on plain objects, no drawing.
(function () {
  'use strict';
  const ER = (globalThis.ER = globalThis.ER || {});
  const D = ER.data;

  function other(side) {
    return side === 'ember' ? 'rime' : 'ember';
  }

  function makePiece(id, side, role, x, y) {
    const hp = D.ROLES[role].hp;
    return { id, side, role, x, y, hp, maxHp: hp };
  }

  function newGame() {
    const pieces = [];
    let n = 0;
    for (const side of D.SIDES) {
      const back = side === 'ember' ? 0 : D.COLS - 1;
      const front = side === 'ember' ? 1 : D.COLS - 2;
      D.BACK_ROW.forEach((role, y) => pieces.push(makePiece('p' + n++, side, role, back, y)));
      D.FRONT_ROWS.forEach((y) => pieces.push(makePiece('p' + n++, side, 'scout', front, y)));
    }
    return {
      pieces,
      turn: 'ember',
      turnCount: 0,
      stage: 2,
      quietTurns: 0,
      spells: { ember: { mend: true, wheel: true }, rime: { mend: true, wheel: true } },
      winner: null,
      winReason: '',
      log: [],
    };
  }

  function clone(state) {
    return {
      pieces: state.pieces.map((p) => ({ ...p })),
      turn: state.turn,
      turnCount: state.turnCount,
      stage: state.stage,
      quietTurns: state.quietTurns,
      spells: {
        ember: { ...state.spells.ember },
        rime: { ...state.spells.rime },
      },
      winner: state.winner,
      winReason: state.winReason,
      log: state.log.slice(-30),
    };
  }

  function inBounds(x, y) {
    return x >= 0 && y >= 0 && x < D.COLS && y < D.ROWS;
  }

  function pieceAt(state, x, y) {
    for (const p of state.pieces) if (p.x === x && p.y === y) return p;
    return null;
  }

  function pieceById(state, id) {
    for (const p of state.pieces) if (p.id === id) return p;
    return null;
  }

  function isBeacon(x, y) {
    return D.KINDS[y][x] === '*';
  }

  function seasonName(stage) {
    return D.SEASONS[((stage % 8) + 8) % 8];
  }

  // What element a square has right now: 'warm', 'cold' or 'neutral'.
  function squareElement(state, x, y) {
    const k = D.KINDS[y][x];
    if (k === 'W') return 'warm';
    if (k === 'C') return 'cold';
    if (k === 'A' || k === 'B') {
      const s = seasonName(state.stage);
      if (s === 'Thaw') return 'neutral';
      const warmNow = s === 'Blaze';
      if (k === 'A') return warmNow ? 'warm' : 'cold';
      return warmNow ? 'cold' : 'warm';
    }
    return 'neutral';
  }

  function damageMultiplier(side, element) {
    if (element === 'neutral') return 1;
    return element === D.FACTIONS[side].element ? D.RULES.ownElementBoost : D.RULES.otherElementCut;
  }

  // Squares a piece can reach this turn. attack: true means an enemy is there.
  function legalMoves(state, piece) {
    const role = D.ROLES[piece.role];
    const out = [];
    if (role.fly) {
      for (let y = 0; y < D.ROWS; y++) {
        for (let x = 0; x < D.COLS; x++) {
          const d = Math.max(Math.abs(x - piece.x), Math.abs(y - piece.y));
          if (d === 0 || d > role.move) continue;
          const there = pieceAt(state, x, y);
          if (there && there.side === piece.side) continue;
          out.push({ x, y, attack: !!there });
        }
      }
      return out;
    }
    // Ground pieces walk square by square (no diagonals) and stop at any piece.
    const seen = new Set([piece.x + ',' + piece.y]);
    let frontier = [{ x: piece.x, y: piece.y }];
    for (let step = 0; step < role.move; step++) {
      const next = [];
      for (const c of frontier) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = c.x + dx;
          const y = c.y + dy;
          const key = x + ',' + y;
          if (!inBounds(x, y) || seen.has(key)) continue;
          seen.add(key);
          const there = pieceAt(state, x, y);
          if (there) {
            if (there.side !== piece.side) out.push({ x, y, attack: true });
            continue;
          }
          out.push({ x, y, attack: false });
          next.push({ x, y });
        }
      }
      frontier = next;
    }
    return out;
  }

  function sageOf(state, side) {
    return state.pieces.find((p) => p.side === side && p.role === 'sage') || null;
  }

  // Every action a side can take: moves, attacks and the leader's spells.
  function allActions(state, side) {
    const acts = [];
    for (const p of state.pieces) {
      if (p.side !== side) continue;
      for (const m of legalMoves(state, p)) {
        acts.push({ type: 'move', pieceId: p.id, x: m.x, y: m.y, attack: m.attack });
      }
    }
    if (sageOf(state, side)) {
      const sp = state.spells[side];
      if (sp.mend) {
        for (const p of state.pieces) {
          if (p.side === side && p.hp < p.maxHp) acts.push({ type: 'mend', targetId: p.id });
        }
      }
      if (sp.wheel) acts.push({ type: 'wheel' });
    }
    return acts;
  }

  function beaconsHeld(state, side) {
    let n = 0;
    for (const b of D.BEACONS) {
      const p = pieceAt(state, b.x, b.y);
      if (p && p.side === side) n++;
    }
    return n;
  }

  function countSide(state, side) {
    let n = 0;
    for (const p of state.pieces) if (p.side === side) n++;
    return n;
  }

  // Called when `holder` is about to take its turn: holding all three beacons
  // through the other side's whole turn wins the game.
  function checkWinner(state, holder) {
    if (state.winner) return;
    const e = countSide(state, 'ember');
    const r = countSide(state, 'rime');
    if (e === 0 && r === 0) {
      state.winner = 'draw';
      state.winReason = 'Both sides fell.';
      return;
    }
    if (e === 0 || r === 0) {
      state.winner = e === 0 ? 'rime' : 'ember';
      state.winReason = D.FACTIONS[state.winner].name + ' defeated every enemy piece.';
      return;
    }
    if (holder && beaconsHeld(state, holder) === D.BEACONS.length) {
      state.winner = holder;
      state.winReason = D.FACTIONS[holder].name + ' held all four beacons for a full turn.';
    }
  }

  // Total strength left: each piece's value scaled by its health.
  function strength(state, side) {
    let t = 0;
    for (const p of state.pieces) {
      if (p.side === side) t += D.ROLES[p.role].value * (p.hp / p.maxHp);
    }
    return t;
  }

  function healSide(state, side) {
    for (const p of state.pieces) {
      if (p.side !== side) continue;
      let share = D.RULES.healPerTurn;
      if (isBeacon(p.x, p.y)) share += D.RULES.beaconHeal;
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * share));
    }
  }

  function endTurn(state, hadDuel) {
    const mover = state.turn;
    checkWinner(state, other(mover));
    if (state.winner) return state;
    state.quietTurns = hadDuel ? 0 : state.quietTurns + 1;
    if (state.quietTurns >= D.RULES.quietTurnLimit) {
      state.winner = 'draw';
      state.winReason = 'No piece fell for ' + D.RULES.quietTurnLimit + ' turns.';
      return state;
    }
    if (state.turnCount + 1 >= D.RULES.turnLimit) {
      const e = strength(state, 'ember');
      const r = strength(state, 'rime');
      state.winner = e > r ? 'ember' : r > e ? 'rime' : 'draw';
      state.winReason =
        state.winner === 'draw'
          ? 'The turn limit came with both sides even.'
          : 'The turn limit came and ' + D.FACTIONS[state.winner].name + ' had more strength left.';
      return state;
    }
    state.turnCount++;
    state.stage = (state.stage + 1) % 8;
    state.turn = other(mover);
    healSide(state, state.turn);
    // A side with nothing it can do passes its turn.
    if (allActions(state, state.turn).length === 0) {
      if (allActions(state, mover).length === 0) {
        state.winner = 'draw';
        state.winReason = 'Neither side can move.';
        return state;
      }
      state.log.push(D.FACTIONS[state.turn].name + ' cannot move and passes.');
      state.turnCount++;
      state.stage = (state.stage + 1) % 8;
      state.turn = mover;
      healSide(state, state.turn);
    }
    return state;
  }

  function isLegal(state, action) {
    return allActions(state, state.turn).some(
      (a) =>
        a.type === action.type &&
        a.pieceId === action.pieceId &&
        a.x === action.x &&
        a.y === action.y &&
        a.targetId === action.targetId,
    );
  }

  // Apply an action for the side whose turn it is.
  // Returns { state, duel }. When duel is set, call resolveDuel next.
  // trusted: skip the legality check (the computer player only builds
  // actions from allActions, so it can skip the extra work).
  function applyAction(state0, action, trusted) {
    if (state0.winner) throw new Error('The game is over.');
    if (!trusted && !isLegal(state0, action)) throw new Error('That action is not allowed.');
    const state = clone(state0);
    const side = state.turn;
    const name = D.FACTIONS[side].short;
    if (action.type === 'wheel') {
      state.spells[side].wheel = false;
      state.stage = (state.stage + 4) % 8;
      state.log.push(name + ' turned the season wheel.');
      return { state: endTurn(state, false), duel: null };
    }
    if (action.type === 'mend') {
      const t = pieceById(state, action.targetId);
      state.spells[side].mend = false;
      t.hp = t.maxHp;
      state.log.push(name + ' mended ' + D.NAMES[side][t.role] + '.');
      return { state: endTurn(state, false), duel: null };
    }
    const p = pieceById(state, action.pieceId);
    const target = pieceAt(state, action.x, action.y);
    if (!target) {
      p.x = action.x;
      p.y = action.y;
      return { state: endTurn(state, false), duel: null };
    }
    const element = squareElement(state, action.x, action.y);
    const duel = {
      attackerId: p.id,
      defenderId: target.id,
      x: action.x,
      y: action.y,
      fromX: p.x,
      fromY: p.y,
      element,
    };
    return { state, duel };
  }

  // outcome: { attackerHp, defenderHp, timeout }
  function resolveDuel(state0, duel, outcome) {
    const state = clone(state0);
    const a = pieceById(state, duel.attackerId);
    const d = pieceById(state, duel.defenderId);
    a.hp = Math.max(0, Math.round(outcome.attackerHp));
    d.hp = Math.max(0, Math.round(outcome.defenderHp));
    const an = D.NAMES[a.side][a.role];
    const dn = D.NAMES[d.side][d.role];
    const aDead = a.hp <= 0;
    const dDead = d.hp <= 0;
    state.pieces = state.pieces.filter((p) => p.hp > 0);
    if (aDead && dDead) {
      state.log.push(an + ' and ' + dn + ' fell together.');
    } else if (dDead) {
      a.x = duel.x;
      a.y = duel.y;
      state.log.push(an + ' defeated ' + dn + '.');
    } else if (aDead) {
      state.log.push(dn + ' held off ' + an + '.');
    } else {
      state.log.push('Time ran out. ' + an + ' fell back.');
    }
    return endTurn(state, aDead || dDead);
  }

  ER.rules = {
    other,
    newGame,
    clone,
    inBounds,
    pieceAt,
    pieceById,
    isBeacon,
    seasonName,
    squareElement,
    damageMultiplier,
    legalMoves,
    allActions,
    beaconsHeld,
    countSide,
    checkWinner,
    endTurn,
    isLegal,
    applyAction,
    resolveDuel,
    sageOf,
    strength,
  };
})();
