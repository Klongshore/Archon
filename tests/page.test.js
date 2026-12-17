const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');

test('page loads every game file, with the data file first and the game file last', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  const files = fs.readdirSync(path.join(root, 'src')).map((f) => 'src/' + f);
  assert.deepEqual([...scripts].sort(), [...files].sort());
  assert.equal(scripts[0], 'src/data.js');
  assert.equal(scripts[scripts.length - 1], 'src/game.js');
});

test('single-file build inlines the stylesheet and every script', () => {
  execFileSync(process.execPath, [path.join(root, 'tools', 'build-single.js')], { cwd: root });
  const out = fs.readFileSync(path.join(root, 'dist', 'ember-and-rime.html'), 'utf8');
  assert.ok(!/<script src=/.test(out));
  assert.ok(!/<link rel="stylesheet"/.test(out));
  assert.ok(out.includes('ER.game = G'));
  assert.ok(out.includes('#panel'));
});
