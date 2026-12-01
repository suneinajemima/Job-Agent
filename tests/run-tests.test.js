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

test('daily-digest workflow: backup runs, skipped once today\'s report was sent', () => {
  const wf = fs.readFileSync(path.join(root, '.github', 'workflows', 'daily-digest.yml'), 'utf8');
  assert.equal((wf.match(/- cron: '/g) || []).length, 3);
  assert.match(wf, /cron: '30 3 \* \* \*'/); // 9:00 AM India time
  assert.match(wf, /report-sent-\$\(date -u \+%F\)\.txt/);
  assert.match(wf, /github\.event_name \}\}" = "schedule"/); // "Run workflow" by hand always runs
  assert.match(wf, /needs: check\n\s+if: needs\.check\.outputs\.run == 'true'/);
  // file-permission rules must be Edit(...): Claude Code ignores Write(path) rules
  assert.doesNotMatch(wf, /Write\(/);
});
