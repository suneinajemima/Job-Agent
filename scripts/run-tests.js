'use strict';
// `npm test`: runs every tests/*.test.js with Node's built-in runner. The files are listed here because
// Node 20 (used on GitHub Actions) does not expand "tests/*.test.js" itself; Node 21+ does.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const dir = path.join(__dirname, '..', 'tests');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.js')).sort().map((f) => path.join('tests', f));
if (!files.length) { console.error('No tests found in tests/'); process.exit(1); }
const r = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], { stdio: 'inherit', cwd: path.join(__dirname, '..') });
process.exit(r.status === null ? 1 : r.status);
