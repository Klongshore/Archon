# Ember & Rime

A two-sided strategy game for the browser. The Ember Court (fire) and the Rime Kin (ice) face off on a
9 × 7 board. Moving a piece onto an enemy starts a short real-time battle in an arena, and the winner keeps
the square. The ground shifts between warm and cold as the seasons turn, and fighting on your own element's
ground makes your hits stronger.

It's plain HTML, CSS and JavaScript with no build step and no downloads.

## Play

Open `index.html` in any modern browser. That's it: it works straight from the file.

To build a single self-contained page (handy for sharing or hosting as one file):

```
npm run build
```

This writes `dist/ember-and-rime.html`.

You can also publish the game with GitHub Pages (Settings → Pages → deploy from the `main` branch, root
folder). It isn't turned on yet.

## How to win

- Defeat every enemy piece, or
- hold all four glowing beacons through one full enemy turn.

Beacons also heal the piece standing on them. If 80 turns pass with no piece falling the game is a draw,
and at 300 turns the side with more strength left wins.

## The pieces

Both sides have the same five kinds of piece with the same strength, so neither side is favored. Each side
has 11 pieces: 4 scouts, 2 knights, 2 flyers, 2 brutes and 1 leader.

| Kind   | Ember       | Rime           | Board move     | In the arena                                       |
| ------ | ----------- | -------------- | -------------- | -------------------------------------------------- |
| Scout  | Kindler     | Frostling      | 3, walks       | Quick, small fast bolts                            |
| Knight | Forgeguard  | Glacier Knight | 2, walks       | Lunging wide sweep; shield soaks half of front hits |
| Flyer  | Ashwing     | Snowhawk       | 4, flies       | Fast, medium bolts                                 |
| Brute  | Lavaback    | Tundra Bear    | 2, walks       | Slow and tough, big heavy shots                    |
| Leader | Cinder Sage | Rime Matron    | 3, flies       | Seeking bolts, plus two spells                     |

Walkers move in straight steps and can't pass other pieces. Flyers hop over anything.

**Leader spells** (each once per game, and only while the leader lives; casting one uses your turn):

- **Mend**: fully heal one of your pieces.
- **Turn the wheel**: jump the seasons half way round.

## Seasons

The season wheel turns every turn: Blaze, Blaze, Thaw, Thaw, Frost, Frost, Thaw, Thaw. Squares marked with a
swirl change between warm and cold with it (some are warm in Blaze, others in Frost, and all are neutral in
Thaw). The two outer columns on each side never change. On your own element's ground your hits are 25%
stronger; on the other side's ground they are 20% weaker.

Wounds carry over between battles, and every piece heals 5% at the start of its side's turn (20% on a
beacon). If an arena battle runs out its 45 seconds, the attacker falls back to where it came from.

## Controls

**Board:** click a piece, then a lit square (red squares are attacks). Or use the arrow keys to move the
cursor, Enter to pick and Esc to let go.

**Arena, one player:** WASD or arrow keys to move, Space, Enter or F to strike. You can also hold the mouse
button to fire toward the pointer. On touch screens there's a stick and a Strike button.

**Arena, two players:** Ember uses WASD and Space (or F); Rime uses the arrow keys and Enter.

Bolts fly the way you're moving, or straight at your foe when you stand still.

**Anytime:** P pauses, M turns sound on or off.

## Options

- Play against the computer (Easy, Normal or Hard), as either side, or two players on one device.
- Your win and loss record against the computer is kept in the browser.

## Code layout

| File            | What it does                                                    |
| --------------- | --------------------------------------------------------------- |
| `src/data.js`   | Pieces, board layout, beacons, seasons and rule numbers         |
| `src/util.js`   | Seeded random numbers and small helpers                         |
| `src/rules.js`  | Board rules: moves, battles, healing, spells, winning           |
| `src/duel.js`   | The arena battle simulation and the computer fighter            |
| `src/ai.js`     | The computer player on the board                                |
| `src/draw.js`   | All the art, drawn with canvas shapes                           |
| `src/audio.js`  | Sound effects made with Web Audio                               |
| `src/game.js`   | Screens, input and game flow in the browser                     |

The rules, arena and computer player are pure functions with no screen code, so they run in Node for tests.

## Tests

Needs Node 18 or newer. No packages to install.

```
npm test
```
