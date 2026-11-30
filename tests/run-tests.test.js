'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('npm test lists test files itself, so it works on Node 20 (GitHub Actions) as well as 21+', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.test, 'node scripts/run-tests.js');
  assert.doesNotMatch(pkg.scripts.test, /\*/, 'no glob: Node 20 does not expand it');
  const src = fs.readFileSync(path.join(root, 'scripts', 'run-tests.js'), 'utf8');
  assert.match(src, /readdirSync/);
  assert.match(src, /\.test\.js/);
});
