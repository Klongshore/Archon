// Ember & Rime: the real-time arena duel. The simulation is pure: it reads
// inputs and a time step and updates a plain object, so tests can run whole
// duels without a screen.
(function () {
  'use strict';
  const ER = (globalThis.ER = globalThis.ER || {});
  const D = ER.data;
  const U = ER.util;

  const W = 640;
  const H = 400;

  // Pillar layouts. Each is mirrored left to right so no side is favored.
  const LAYOUTS = [
    [
      { x: 320, y: 120, r: 30 },
      { x: 320, y: 280, r: 30 },
    ],
    [
      { x: 220, y: 200, r: 26 },
      { x: 420, y: 200, r: 26 },
      { x: 320, y: 70, r: 22 },
      { x: 320, y: 330, r: 22 },
    ],
    [
      { x: 320, y: 200, r: 40 },
      { x: 180, y: 90, r: 20 },
      { x: 460, y: 90, r: 20 },
      { x: 180, y: 310, r: 20 },
      { x: 460, y: 310, r: 20 },
    ],
    [
      { x: 260, y: 140, r: 24 },
      { x: 380, y: 260, r: 24 },
      { x: 380, y: 140, r: 24 },
      { x: 260, y: 260, r: 24 },
    ],
  ];

  function makeFighter(piece, x, element) {
    const role = D.ROLES[piece.role];
    const aim = x < W / 2 ? 0 : Math.PI;
    return {
      side: piece.side,
      role: piece.role,
      x,
      y: H / 2,
      vx: 0,
      vy: 0,
      hp: piece.hp,
      maxHp: piece.maxHp,
      radius: role.radius,
      speed: role.speed,
      attack: role.attack,
      mult: ER.rules.damageMultiplier(piece.side, element),
      cd: 0.4,
      aim,
      swingT: 0,
      hurtT: 0,
    };
  }

  // attacker and defender are board pieces. Ember always starts on the left.
  function createDuel(attacker, defender, element, opts) {
    opts = opts || {};
    const seed = opts.seed || 1;
    const layoutIndex = opts.layout != null ? opts.layout : seed % LAYOUTS.length;
    const left = attacker.side === 'ember' ? attacker : defender;
    const right = left === attacker ? defender : attacker;
    const fl = makeFighter(left, 70, element);
    const fr = makeFighter(right, W - 70, element);
    const fighters = [fl, fr];
    return {
      w: W,
      h: H,
      element,
      pillars: LAYOUTS[layoutIndex % LAYOUTS.length],
      fighters,
      attackerIndex: left === attacker ? 0 : 1,
      shots: [],
      nextShotId: 1,
      time: 0,
      timeLimit: opts.timeLimit || D.RULES.duelTimeLimit,
      over: false,
      timeout: false,
      events: [],
      rng: U.makeRng(seed * 7919 + 13),
      ai: [null, null],
    };
  }

  function pushOutOfPillars(f, pillars) {
    for (const p of pillars) {
      const dx = f.x - p.x;
      const dy = f.y - p.y;
      const d = Math.hypot(dx, dy);
      const min = p.r + f.radius;
      if (d < min) {
        const nx = d > 0.001 ? dx / d : 1;
        const ny = d > 0.001 ? dy / d : 0;
        f.x = p.x + nx * min;
        f.y = p.y + ny * min;
      }
    }
  }

  function keepInArena(f) {
    f.x = U.clamp(f.x, f.radius, W - f.radius);
    f.y = U.clamp(f.y, f.radius, H - f.radius);
  }

  // Does the straight line from (ax, ay) to (bx, by) pass clear of every pillar?
  function lineClear(duel, ax, ay, bx, by, pad) {
    pad = pad || 0;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    for (const p of duel.pillars) {
      let t = ((p.x - ax) * dx + (p.y - ay) * dy) / len2;
      t = U.clamp(t, 0, 1);
      const cx = ax + dx * t;
      const cy = ay + dy * t;
      if (Math.hypot(p.x - cx, p.y - cy) < p.r + pad) return false;
    }
    return true;
  }

  function damage(duel, idx, amount) {
    const f = duel.fighters[idx];
    f.hp -= amount;
    f.hurtT = 0.18;
    duel.events.push({ type: 'hit', idx, amount });
  }

  function fire(duel, idx) {
    const f = duel.fighters[idx];
    const foe = duel.fighters[1 - idx];
    const a = f.attack;
    f.cd = a.cooldown;
    if (a.kind === 'sweep') {
      f.swingT = 0.2;
      duel.events.push({ type: 'swing', idx });
      // A sweep lunges forward first, which closes the gap on quicker foes.
      if (a.lunge) {
        const gap = Math.hypot(foe.x - f.x, foe.y - f.y) - f.radius - foe.radius - 4;
        const step = U.clamp(gap, 0, a.lunge);
        f.x += Math.cos(f.aim) * step;
        f.y += Math.sin(f.aim) * step;
        keepInArena(f);
        pushOutOfPillars(f, duel.pillars);
        keepInArena(f);
      }
      const d = Math.hypot(foe.x - f.x, foe.y - f.y);
      const ang = Math.atan2(foe.y - f.y, foe.x - f.x);
      if (
        d <= a.reach + f.radius + foe.radius &&
        Math.abs(U.angleDiff(ang, f.aim)) <= a.arc / 2 &&
        lineClear(duel, f.x, f.y, foe.x, foe.y, 0)
      ) {
        damage(duel, 1 - idx, a.damage * f.mult);
      }
      return;
    }
    const cx = Math.cos(f.aim);
    const cy = Math.sin(f.aim);
    duel.shots.push({
      id: duel.nextShotId++,
      owner: idx,
      x: f.x + cx * (f.radius + a.shotRadius + 2),
      y: f.y + cy * (f.radius + a.shotRadius + 2),
      vx: cx * a.shotSpeed,
      vy: cy * a.shotSpeed,
      r: a.shotRadius,
      dmg: a.damage * f.mult,
      life: a.life,
      seek: a.seek || 0,
      side: f.side,
    });
    duel.events.push({ type: 'shot', idx });
  }

  // inputs: [in0, in1]; each { mx, my, fire, aimX, aimY } (all optional).
  function stepDuel(duel, inputs, dt) {
    if (duel.over) return duel;
    duel.events = [];
    duel.time += dt;
    const fs = duel.fighters;
    for (let i = 0; i < 2; i++) {
      const f = fs[i];
      const foe = fs[1 - i];
      const inp = (inputs && inputs[i]) || {};
      let mx = inp.mx || 0;
      let my = inp.my || 0;
      const ml = Math.hypot(mx, my);
      if (ml > 1) {
        mx /= ml;
        my /= ml;
      }
      f.vx = mx * f.speed;
      f.vy = my * f.speed;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      keepInArena(f);
      pushOutOfPillars(f, duel.pillars);
      keepInArena(f);
      // Aim: an explicit aim wins; else the way you move; else at the foe.
      if (inp.aimX || inp.aimY) f.aim = Math.atan2(inp.aimY, inp.aimX);
      else if (ml > 0.2) f.aim = Math.atan2(my, mx);
      else f.aim = Math.atan2(foe.y - f.y, foe.x - f.x);
      f.cd = Math.max(0, f.cd - dt);
      f.swingT = Math.max(0, f.swingT - dt);
      f.hurtT = Math.max(0, f.hurtT - dt);
    }
    // Fighters can't stand inside each other.
    const a = fs[0];
    const b = fs[1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = a.radius + b.radius;
    if (d < min) {
      const nx = d > 0.001 ? dx / d : 1;
      const ny = d > 0.001 ? dy / d : 0;
      const push = (min - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      keepInArena(a);
      keepInArena(b);
    }
    for (let i = 0; i < 2; i++) {
      const inp = (inputs && inputs[i]) || {};
      if (inp.fire && fs[i].cd <= 0) fire(duel, i);
    }
    // Shots fly, seek, and hit.
    const keep = [];
    for (const s of duel.shots) {
      const target = fs[1 - s.owner];
      if (s.seek) {
        const want = Math.atan2(target.y - s.y, target.x - s.x);
        const cur = Math.atan2(s.vy, s.vx);
        const turn = U.clamp(U.angleDiff(want, cur), -s.seek * dt, s.seek * dt);
        const sp = Math.hypot(s.vx, s.vy);
        s.vx = Math.cos(cur + turn) * sp;
        s.vy = Math.sin(cur + turn) * sp;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0 || s.x < -20 || s.y < -20 || s.x > W + 20 || s.y > H + 20) continue;
      let blocked = false;
      for (const p of duel.pillars) {
        if (Math.hypot(s.x - p.x, s.y - p.y) < p.r + s.r) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        duel.events.push({ type: 'block', x: s.x, y: s.y });
        continue;
      }
      if (Math.hypot(s.x - target.x, s.y - target.y) < s.r + target.radius) {
        let dmg = s.dmg;
        // A guard soaks part of any shot that comes from the front.
        const g = target.attack.guard;
        if (g) {
          const from = Math.atan2(s.y - target.y, s.x - target.x);
          if (Math.abs(U.angleDiff(from, target.aim)) <= g.arc / 2) {
            dmg *= 1 - g.cut;
            duel.events.push({ type: 'guard', idx: 1 - s.owner });
          }
        }
        damage(duel, 1 - s.owner, dmg);
        continue;
      }
      keep.push(s);
    }
    duel.shots = keep;
    if (fs[0].hp <= 0 || fs[1].hp <= 0) {
      duel.over = true;
      for (let i = 0; i < 2; i++) if (fs[i].hp <= 0) duel.events.push({ type: 'fall', idx: i });
    } else if (duel.time >= duel.timeLimit) {
      duel.over = true;
      duel.timeout = true;
      duel.events.push({ type: 'timeout' });
    }
    return duel;
  }

  // The result in board terms.
  function duelOutcome(duel) {
    const ai = duel.attackerIndex;
    return {
      attackerHp: Math.max(0, duel.fighters[ai].hp),
      defenderHp: Math.max(0, duel.fighters[1 - ai].hp),
      timeout: duel.timeout,
    };
  }

  // ---- Computer fighter ----

  const AI_LEVELS = {
    easy: { aimError: 0.32, dodge: 0.2, reaction: 0.45, lead: 0, fireChance: 0.12 },
    normal: { aimError: 0.16, dodge: 0.5, reaction: 0.25, lead: 0.5, fireChance: 0.25 },
    hard: { aimError: 0.06, dodge: 0.65, reaction: 0.12, lead: 0.9, fireChance: 1 },
  };

  function duelAI(duel, idx, level) {
    const L = AI_LEVELS[level] || AI_LEVELS.normal;
    const rng = duel.rng;
    const me = duel.fighters[idx];
    const foe = duel.fighters[1 - idx];
    let st = duel.ai[idx];
    if (!st) {
      st = duel.ai[idx] = {
        think: 0,
        strafe: rng() < 0.5 ? 1 : -1,
        strafeT: 1 + rng(),
        mx: 0,
        my: 0,
        aimNoise: 0,
        dodged: {},
      };
    }
    st.think -= 1 / 60;
    st.strafeT -= 1 / 60;
    if (st.strafeT <= 0) {
      st.strafe = -st.strafe;
      st.strafeT = 0.8 + rng() * 1.6;
    }
    const dx = foe.x - me.x;
    const dy = foe.y - me.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const melee = me.attack.kind === 'sweep';
    const foeMelee = foe.attack.kind === 'sweep';
    const clear = lineClear(duel, me.x, me.y, foe.x, foe.y, 4);

    if (st.think <= 0) {
      st.think = L.reaction * (0.7 + rng() * 0.6);
      let want;
      if (melee) want = me.attack.reach * 0.6 + me.radius + foe.radius;
      else want = foeMelee ? 270 : 210;
      let mx = 0;
      let my = 0;
      const gap = dist - want;
      if (Math.abs(gap) > 20) {
        const k = U.clamp(gap / 80, -1, 1);
        mx += ux * k;
        my += uy * k;
      }
      // Circle the foe, and harder when a pillar is in the way.
      const strafeK = clear ? 0.6 : 1;
      mx += -uy * st.strafe * strafeK;
      my += ux * st.strafe * strafeK;
      // Stay off the walls.
      const edge = 50;
      if (me.x < edge) mx += 1;
      if (me.x > duel.w - edge) mx -= 1;
      if (me.y < edge) my += 1;
      if (me.y > duel.h - edge) my -= 1;
      // Dodge shots that will pass close by.
      for (const s of duel.shots) {
        if (s.owner === idx) continue;
        const rx = me.x - s.x;
        const ry = me.y - s.y;
        const sp2 = s.vx * s.vx + s.vy * s.vy || 1;
        const t = (rx * s.vx + ry * s.vy) / sp2;
        if (t < 0 || t > 0.7) continue;
        const px = s.x + s.vx * t - me.x;
        const py = s.y + s.vy * t - me.y;
        if (Math.hypot(px, py) > me.radius + s.r + 10) continue;
        if (st.dodged[s.id] === undefined) st.dodged[s.id] = rng() < L.dodge;
        if (!st.dodged[s.id]) continue;
        const sp = Math.sqrt(sp2);
        let nx = -s.vy / sp;
        let ny = s.vx / sp;
        if (nx * -px + ny * -py < 0) {
          nx = -nx;
          ny = -ny;
        }
        mx += nx * 2.2;
        my += ny * 2.2;
      }
      st.mx = mx;
      st.my = my;
      st.aimNoise = (rng() * 2 - 1) * L.aimError;
    }

    // Aim, leading a moving target by some amount.
    let tx = foe.x;
    let ty = foe.y;
    if (!melee) {
      const t = dist / me.attack.shotSpeed;
      tx += foe.vx * t * L.lead;
      ty += foe.vy * t * L.lead;
    }
    const aimAng = Math.atan2(ty - me.y, tx - me.x) + st.aimNoise;
    let fireNow = false;
    if (me.cd <= 0 && clear) {
      if (melee) fireNow = dist <= me.attack.reach + me.radius + foe.radius - 4;
      else fireNow = rng() < L.fireChance; // chance per frame once ready
    }
    return { mx: st.mx, my: st.my, fire: fireNow, aimX: Math.cos(aimAng), aimY: Math.sin(aimAng) };
  }

  // Run a whole duel with two computer fighters. Used by the board AI to
  // judge an attack, and by tests.
  function simulate(attacker, defender, element, opts) {
    opts = opts || {};
    const duel = createDuel(attacker, defender, element, opts);
    const dt = 1 / 60;
    const la = opts.levels ? opts.levels[0] : 'normal';
    const lb = opts.levels ? opts.levels[1] : 'normal';
    let guard = 0;
    while (!duel.over && guard++ < 60 * 120) {
      stepDuel(duel, [duelAI(duel, 0, la), duelAI(duel, 1, lb)], dt);
    }
    return duelOutcome(duel);
  }

  ER.duel = {
    W,
    H,
    LAYOUTS,
    AI_LEVELS,
    createDuel,
    stepDuel,
    duelOutcome,
    duelAI,
    lineClear,
    simulate,
  };
})();
