'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadProfile, loadRules, isPaused } = require('../src/config/load');

const tmp = (name, content) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ja-')), name);
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
};

test('the shipped profile loads and is remote-only', () => {
  const p = loadProfile();
  assert.equal(p.identity.fullName, 'Suneina Jemima Cheeran');
  assert.equal(p.jobPreferences.remoteOnly, true);
  assert.ok(p.skills.programmingLanguages.includes('TypeScript'));
});

test('the shipped rules load with the accepted defaults', () => {
  const r = loadRules();
  assert.equal(r.autoApply.minMatchScore, 80);
  assert.equal(r.autoApply.maxEmailsPerDay, 10);
  assert.equal(r.autoApply.maxApplicationsPerDay, 15);
  assert.equal(isPaused(r), false);
});

test('profile missing a required field fails with a clear message', () => {
  const file = tmp('p.json', { identity: { fullName: 'X' } });
  assert.throws(() => loadProfile(file), /missing required field "contact.email"/);
});

test('profile that is not remote-only is refused', () => {
  const p = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'candidate-profile.json'), 'utf8'));
  p.jobPreferences.remoteOnly = false;
  assert.throws(() => loadProfile(tmp('p.json', p)), /remoteOnly must be true/);
});

test('invalid JSON is reported with the file name', () => {
  assert.throws(() => loadProfile(tmp('broken.json', '{not json')), /Invalid JSON in .*broken\.json/);
});

test('out-of-range match score is refused', () => {
  const file = tmp('r.json', { autoApply: { minMatchScore: 150, maxEmailsPerDay: 1, maxApplicationsPerDay: 1 } });
  assert.throws(() => loadRules(file), /between 0 and 100/);
});

test('kill switch is detected', () => {
  assert.equal(isPaused({ safety: { killSwitch: true } }), true);
});
