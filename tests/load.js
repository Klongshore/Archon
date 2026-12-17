// Loads the game's logic files into globalThis.ER for the tests.
const path = require('node:path');

const FILES = ['data', 'util', 'rules', 'duel', 'ai'];

for (const f of FILES) require(path.join(__dirname, '..', 'src', f + '.js'));

module.exports = globalThis.ER;
