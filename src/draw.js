// Ember & Rime: all the art, drawn with canvas shapes (no image files).
(function () {
  'use strict';
  const ER = (globalThis.ER = globalThis.ER || {});
  const D = ER.data;

  const PAL = {
    ember: { main: '#ff8a3d', deep: '#b8401a', glow: '#ffd08a', eye: '#2a0e05' },
    rime: { main: '#8fd3ff', deep: '#2f6fa8', glow: '#f2fbff', eye: '#0b2238' },
  };

  const SQUARE = {
    warm: '#5b2c17',
    cold: '#1b3a57',
    neutral: '#2b2838',
  };

  function eyes(ctx, x, y, gap, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x - gap, y, r, 0, Math.PI * 2);
    ctx.arc(x + gap, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw one piece centered at (x, y). s is the size of a board square.
  function drawPiece(ctx, side, role, x, y, s, t) {
    const P = PAL[side];
    t = t || 0;
    const bob = Math.sin(t * 3 + x * 0.05) * s * 0.02;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.5, s * 0.03);
    ctx.strokeStyle = P.deep;
    // Soft shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.32 - bob, s * 0.26, s * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();

    if (role === 'scout') {
      ctx.fillStyle = P.main;
      ctx.beginPath();
      if (side === 'ember') {
        // A little flame
        ctx.moveTo(0, -s * 0.3);
        ctx.quadraticCurveTo(s * 0.24, -s * 0.02, s * 0.15, s * 0.2);
        ctx.quadraticCurveTo(0, s * 0.3, -s * 0.15, s * 0.2);
        ctx.quadraticCurveTo(-s * 0.24, -s * 0.02, 0, -s * 0.3);
      } else {
        // A little ice shard
        ctx.moveTo(0, -s * 0.3);
        ctx.lineTo(s * 0.17, 0);
        ctx.lineTo(0, s * 0.26);
        ctx.lineTo(-s * 0.17, 0);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = P.glow;
      ctx.beginPath();
      ctx.arc(0, s * 0.06, s * 0.07, 0, Math.PI * 2);
      ctx.fill();
      eyes(ctx, 0, s * 0.02, s * 0.05, s * 0.025, P.eye);
    } else if (role === 'knight') {
      // A shield-bodied guard with a visor
      ctx.fillStyle = P.main;
      ctx.beginPath();
      ctx.moveTo(-s * 0.22, -s * 0.2);
      ctx.lineTo(s * 0.22, -s * 0.2);
      ctx.lineTo(s * 0.22, s * 0.05);
      ctx.quadraticCurveTo(s * 0.18, s * 0.25, 0, s * 0.3);
      ctx.quadraticCurveTo(-s * 0.18, s * 0.25, -s * 0.22, s * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = P.deep;
      ctx.fillRect(-s * 0.15, -s * 0.11, s * 0.3, s * 0.07);
      ctx.fillStyle = P.glow;
      ctx.fillRect(-s * 0.11, -s * 0.095, s * 0.22, s * 0.035);
      // Crest
      ctx.fillStyle = side === 'ember' ? '#ffcf4a' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-s * 0.06, -s * 0.2);
      ctx.lineTo(0, -s * 0.34);
      ctx.lineTo(s * 0.06, -s * 0.2);
      ctx.fill();
    } else if (role === 'flyer') {
      const flap = Math.sin(t * 9) * 0.35;
      ctx.fillStyle = P.glow;
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.scale(dir, 1);
        ctx.rotate(-flap);
        ctx.beginPath();
        ctx.moveTo(s * 0.05, -s * 0.02);
        ctx.lineTo(s * 0.36, -s * 0.2);
        ctx.lineTo(s * 0.3, s * 0.02);
        ctx.lineTo(s * 0.12, s * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = P.main;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.12, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Beak
      ctx.fillStyle = side === 'ember' ? '#ffcf4a' : '#ffb24a';
      ctx.beginPath();
      ctx.moveTo(-s * 0.04, -s * 0.06);
      ctx.lineTo(0, s * 0.02);
      ctx.lineTo(s * 0.04, -s * 0.06);
      ctx.fill();
      eyes(ctx, 0, -s * 0.09, s * 0.045, s * 0.022, P.eye);
    } else if (role === 'brute') {
      ctx.fillStyle = P.main;
      ctx.beginPath();
      ctx.ellipse(0, s * 0.03, s * 0.3, s * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (side === 'ember') {
        // Glowing cracks
        ctx.strokeStyle = '#ffe07a';
        ctx.beginPath();
        ctx.moveTo(-s * 0.18, s * 0.12);
        ctx.lineTo(-s * 0.08, s * 0.04);
        ctx.lineTo(-s * 0.12, -s * 0.05);
        ctx.moveTo(s * 0.2, s * 0.1);
        ctx.lineTo(s * 0.1, 0);
        ctx.lineTo(s * 0.16, -s * 0.08);
        ctx.stroke();
      } else {
        // Fur tufts
        ctx.fillStyle = P.glow;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.arc(i * s * 0.1, -s * 0.2 + Math.abs(i) * s * 0.03, s * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Horns or ears
      ctx.fillStyle = P.deep;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * s * 0.14, -s * 0.19);
        ctx.lineTo(dir * s * 0.26, -s * 0.33);
        ctx.lineTo(dir * s * 0.24, -s * 0.15);
        ctx.fill();
      }
      eyes(ctx, 0, -s * 0.03, s * 0.09, s * 0.035, P.eye);
      ctx.fillStyle = P.eye;
      ctx.fillRect(-s * 0.08, s * 0.08, s * 0.16, s * 0.03);
    } else if (role === 'sage') {
      // A robed leader with a floating orb
      ctx.fillStyle = P.deep;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.18);
      ctx.lineTo(s * 0.22, s * 0.28);
      ctx.lineTo(-s * 0.22, s * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = P.main;
      ctx.beginPath();
      ctx.arc(0, -s * 0.16, s * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      eyes(ctx, 0, -s * 0.16, s * 0.04, s * 0.02, P.eye);
      // Crown points
      ctx.fillStyle = side === 'ember' ? '#ffcf4a' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, -s * 0.24);
      ctx.lineTo(-s * 0.06, -s * 0.34);
      ctx.lineTo(0, -s * 0.26);
      ctx.lineTo(s * 0.06, -s * 0.34);
      ctx.lineTo(s * 0.1, -s * 0.24);
      ctx.closePath();
      ctx.fill();
      const ox = Math.cos(t * 2) * s * 0.28;
      const oy = Math.sin(t * 2) * s * 0.08 + s * 0.02;
      ctx.fillStyle = P.glow;
      ctx.shadowColor = P.main;
      ctx.shadowBlur = s * 0.2;
      ctx.beginPath();
      ctx.arc(ox, oy, s * 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function hpBar(ctx, x, y, w, h, frac, side) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = frac > 0.5 ? '#7ee07e' : frac > 0.25 ? '#ffd24a' : '#ff5a4a';
    ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * frac), h - 2);
    if (side) {
      ctx.strokeStyle = PAL[side].main;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  function drawBeacon(ctx, x, y, s, t, owner) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.5);
    ctx.save();
    ctx.translate(x, y);
    const col = owner ? PAL[owner].main : '#e9e2ff';
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.35 + 0.35 * pulse;
    ctx.lineWidth = s * 0.05;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.42);
    ctx.lineTo(s * 0.42, 0);
    ctx.lineTo(0, s * 0.42);
    ctx.lineTo(-s * 0.42, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 0.15 + 0.15 * pulse;
    ctx.fillStyle = col;
    ctx.fill();
    ctx.restore();
  }

  function drawSeasonWheel(ctx, cx, cy, r, stage) {
    const colors = { Blaze: '#ff8a3d', Thaw: '#9c8fb8', Frost: '#8fd3ff' };
    for (let i = 0; i < 8; i++) {
      const a0 = -Math.PI / 2 + (i * Math.PI) / 4;
      const a1 = a0 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0 + 0.03, a1 - 0.03);
      ctx.closePath();
      ctx.fillStyle = colors[D.SEASONS[i]];
      ctx.globalAlpha = i === stage ? 1 : 0.3;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#16131f';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    const a = -Math.PI / 2 + (stage + 0.5) * (Math.PI / 4);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
    ctx.stroke();
  }

  ER.draw = { PAL, SQUARE, drawPiece, hpBar, drawBeacon, drawSeasonWheel };
})();
