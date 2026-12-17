// Ember & Rime: static game data (pieces, board layout, seasons).
// Every source file adds to one shared namespace, globalThis.ER, so the
// game runs from a plain file:// page and the same files load in Node tests.
(function () {
  'use strict';
  const ER = (globalThis.ER = globalThis.ER || {});

  const COLS = 9;
  const ROWS = 7;

  const SIDES = ['ember', 'rime'];

  const FACTIONS = {
    ember: {
      id: 'ember',
      name: 'Ember Court',
      short: 'Ember',
      element: 'warm',
      color: '#ff8a3d',
      dark: '#7a2a10',
      light: '#ffd08a',
    },
    rime: {
      id: 'rime',
      name: 'Rime Kin',
      short: 'Rime',
      element: 'cold',
      color: '#7cc8ff',
      dark: '#163c66',
      light: '#e6f6ff',
    },
  };

  // Roles share stats across both factions so neither side is stronger.
  // move: how far a piece goes on the board. fly: flyers hop over pieces.
  // Duel stats are in arena units (the arena is 640 x 400).
  const ROLES = {
    scout: {
      id: 'scout',
      value: 1,
      move: 3,
      fly: false,
      hp: 60,
      speed: 165,
      radius: 13,
      attack: { kind: 'bolt', damage: 9, cooldown: 0.42, shotSpeed: 430, shotRadius: 5, life: 1.1 },
    },
    knight: {
      id: 'knight',
      value: 2.5,
      move: 2,
      fly: false,
      hp: 115,
      speed: 140,
      radius: 17,
      attack: {
        kind: 'sweep',
        damage: 24,
        cooldown: 0.65,
        reach: 46,
        arc: 1.9,
        lunge: 44,
        guard: { arc: 2.1, cut: 0.5 },
      },
    },
    flyer: {
      id: 'flyer',
      value: 2.5,
      move: 4,
      fly: true,
      hp: 75,
      speed: 195,
      radius: 15,
      attack: { kind: 'bolt', damage: 13, cooldown: 0.75, shotSpeed: 340, shotRadius: 7, life: 1.4 },
    },
    brute: {
      id: 'brute',
      value: 3.5,
      move: 2,
      fly: false,
      hp: 150,
      speed: 98,
      radius: 22,
      attack: { kind: 'bolt', damage: 26, cooldown: 1.35, shotSpeed: 240, shotRadius: 13, life: 2.2 },
    },
    sage: {
      id: 'sage',
      value: 5,
      move: 3,
      fly: true,
      hp: 100,
      speed: 145,
      radius: 16,
      attack: { kind: 'bolt', damage: 14, cooldown: 0.95, shotSpeed: 320, shotRadius: 8, life: 1.6, seek: 1.0 },
    },
  };

  const NAMES = {
    ember: {
      scout: 'Kindler',
      knight: 'Forgeguard',
      flyer: 'Ashwing',
      brute: 'Lavaback',
      sage: 'Cinder Sage',
    },
    rime: {
      scout: 'Frostling',
      knight: 'Glacier Knight',
      flyer: 'Snowhawk',
      brute: 'Tundra Bear',
      sage: 'Rime Matron',
    },
  };

  const BLURBS = {
    scout: 'Quick on its feet. Fires small fast bolts.',
    knight: 'Sturdy. Hits hard up close with a wide sweep.',
    flyer: 'Flies over pieces. Fires medium bolts.',
    brute: 'Slow and tough. Throws big heavy shots.',
    sage: 'Leader. Flies, fires seeking bolts, and knows two spells.',
  };

  // Starting columns: Ember on the left, Rime on the right.
  const BACK_ROW = ['knight', 'flyer', 'brute', 'sage', 'brute', 'flyer', 'knight'];
  const FRONT_ROWS = [0, 2, 4, 6]; // rows with a scout in the front column

  // Four beacons: two just in front of each side. Holding all four means
  // taking two deep in enemy ground and keeping them for a full turn.
  const BEACONS = [
    { x: 2, y: 1 },
    { x: 2, y: 5 },
    { x: 6, y: 1 },
    { x: 6, y: 5 },
  ];

  // The season wheel has 8 stages. Shifting squares read the wheel.
  // Phase A squares are warm in Blaze, cold in Frost; phase B is the reverse.
  const SEASONS = ['Blaze', 'Blaze', 'Thaw', 'Thaw', 'Frost', 'Frost', 'Thaw', 'Thaw'];

  // Square kinds: 'W' always warm, 'C' always cold, 'N' neutral,
  // 'A' shifting (phase A), 'B' shifting (phase B), '*' beacon (neutral).
  // The board is a mirror image: column x matches column 8 - x with warm and
  // cold swapped (and phase A swapped with phase B), so neither side is favored.
  const LAYOUT = [
    'WWNANBNCC',
    'WWBNNNACC',
    'WWNBNANCC',
    'WWANNNBCC',
    'WWNBNANCC',
    'WWBNNNACC',
    'WWNANBNCC',
  ];

  // Mark beacons on the layout.
  const KINDS = LAYOUT.map((row) => row.split(''));
  for (const b of BEACONS) KINDS[b.y][b.x] = '*';

  const RULES = {
    healPerTurn: 0.05, // share of max hp each piece regains at the start of its side's turn
    beaconHeal: 0.15, // extra share regained when standing on a beacon
    ownElementBoost: 1.25, // damage multiplier on your own element's square
    otherElementCut: 0.8, // damage multiplier on the other element's square
    duelTimeLimit: 45, // seconds; on time out the attacker goes back
    quietTurnLimit: 80, // turns in a row with no piece falling before the game is a draw
    turnLimit: 300, // after this many turns the side with more strength left wins
  };

  ER.data = {
    COLS,
    ROWS,
    SIDES,
    FACTIONS,
    ROLES,
    NAMES,
    BLURBS,
    BACK_ROW,
    FRONT_ROWS,
    BEACONS,
    SEASONS,
    KINDS,
    RULES,
  };
})();
