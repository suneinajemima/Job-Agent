'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkJobFile } = require('../src/check-job');

const write = (obj) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'job-')), 'job.json');
  fs.writeFileSync(f, JSON.stringify(obj));
  return f;
};
const base = { id: 'x', title: 'QA Automation Engineer', company: 'Acme', url: 'https://acme.com/jobs/1' };

test('check-job: a pasted remote worldwide job passes', () => {
  assert.equal(checkJobFile(write({ ...base, location: 'Remote', description: 'Fully remote, hiring worldwide.' }), {}).result, 'pass');
});

test('check-job: a job from a general page must say it is remote', () => {
  assert.equal(checkJobFile(write({ ...base, location: 'Dubai', description: 'Join our Dubai office.' }), {}).result, 'reject');
});

test('check-job: missing fields are reported, not guessed', () => {
  const r = checkJobFile(write({ id: 'x', title: 'QA' }), {});
  assert.equal(r.result, 'invalid');
  assert.match(r.reasons[0], /company, url, description/);
});
