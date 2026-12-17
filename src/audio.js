// Ember & Rime: small synthesized sounds (Web Audio, no sound files).
(function () {
  'use strict';
  const ER = (globalThis.ER = globalThis.ER || {});

  let ctx = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    const t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  const SOUNDS = {
    select: () => tone(660, 0.08, 'triangle', 0.08),
    move: () => tone(320, 0.12, 'triangle', 0.1, 420),
    cancel: () => tone(260, 0.08, 'triangle', 0.06),
    duel: () => {
      tone(220, 0.25, 'sawtooth', 0.07, 440);
      tone(330, 0.3, 'square', 0.04, 660, 0.12);
    },
    shotEmber: () => tone(520, 0.09, 'sawtooth', 0.04, 260),
    shotRime: () => tone(900, 0.09, 'triangle', 0.05, 1400),
    swing: () => tone(180, 0.12, 'sawtooth', 0.06, 90),
    hit: () => tone(140, 0.1, 'square', 0.08, 70),
    guard: () => tone(1200, 0.05, 'square', 0.04),
    fall: () => {
      tone(300, 0.5, 'sawtooth', 0.08, 60);
    },
    spell: () => {
      tone(523, 0.15, 'sine', 0.1);
      tone(659, 0.15, 'sine', 0.1, null, 0.1);
      tone(784, 0.25, 'sine', 0.1, null, 0.2);
    },
    win: () => {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.1, null, i * 0.14));
    },
    lose: () => {
      [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.1, null, i * 0.18));
    },
  };

  function play(name) {
    const f = SOUNDS[name];
    if (f) {
      try {
        f();
      } catch (e) {
        /* sound is optional */
      }
    }
  }

  ER.audio = {
    play,
    unlock: ensure,
    isMuted: () => muted,
    setMuted: (m) => {
      muted = !!m;
    },
  };
})();
