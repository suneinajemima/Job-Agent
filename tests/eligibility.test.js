'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateJob } = require('../src/filters/eligibility');

const base = {
  id: 't', source: 'fixture', url: 'https://example.test/job',
  title: 'QA Automation Engineer', company: 'Acme', description: '', location: '', remoteBoard: false,
};
const job = (over) => ({ ...base, ...over });

test('remote board, worldwide, matching title -> pass', () => {
  const r = evaluateJob(job({ remoteBoard: true, location: 'Worldwide', description: 'Playwright and API testing.' }));
  assert.equal(r.result, 'pass');
});

test('"Remote - UAE or MENA" -> pass', () => {
  const r = evaluateJob(job({ description: 'Fully remote role. Candidates in UAE or MENA welcome.' }));
  assert.equal(r.result, 'pass');
});

test('Dubai-based remote role -> pass', () => {
  const r = evaluateJob(job({ title: 'Senior SDET', description: 'Remote position, team members across Dubai and beyond.' }));
  assert.equal(r.result, 'pass');
});

test('"US only" -> reject', () => {
  const r = evaluateJob(job({ remoteBoard: true, description: 'Remote, US only.' }));
  assert.equal(r.result, 'reject');
});

test('"must be located in the UK" -> reject', () => {
  const r = evaluateJob(job({ remoteBoard: true, description: 'You must be located in the UK to apply.' }));
  assert.equal(r.result, 'reject');
});

test('"anywhere in the US" is regional, not worldwide -> reject', () => {
  const r = evaluateJob(job({ description: 'Work from anywhere in the US. Remote.' }));
  assert.equal(r.result, 'reject');
});

test('location "Remote (US)" -> reject', () => {
  const r = evaluateJob(job({ remoteBoard: true, location: 'Remote (US)' }));
  assert.equal(r.result, 'reject');
});

test('location "Europe" on a remote board -> reject', () => {
  const r = evaluateJob(job({ remoteBoard: true, location: 'Europe' }));
  assert.equal(r.result, 'reject');
});

test('"global company" marketing text does not hide a US-only restriction -> reject', () => {
  const r = evaluateJob(job({ remoteBoard: true, description: 'Acme is a global company. US only.' }));
  assert.equal(r.result, 'reject');
});

test('hybrid -> reject', () => {
  const r = evaluateJob(job({ description: 'Hybrid role, 3 days a week in the office.' }));
  assert.equal(r.result, 'reject');
});

test('negated on-site wording does not cause a rejection', () => {
  const r = evaluateJob(job({ description: 'Fully remote, no on-site requirement. Work from anywhere worldwide.' }));
  assert.equal(r.result, 'pass');
});

test('no sign of remote work on a normal job board -> reject', () => {
  const r = evaluateJob(job({ description: 'Join our Berlin QA team.' }));
  assert.equal(r.result, 'reject');
});

test('title mismatch -> reject', () => {
  const r = evaluateJob(job({ title: 'Marketing Manager', remoteBoard: true, location: 'Worldwide' }));
  assert.equal(r.result, 'reject');
});

test('internship -> reject', () => {
  const r = evaluateJob(job({ title: 'QA Intern', remoteBoard: true, location: 'Worldwide' }));
  assert.equal(r.result, 'reject');
});

test('EMEA only, no UAE or worldwide statement -> uncertain', () => {
  const r = evaluateJob(job({ remoteBoard: true, description: 'Remote within EMEA.' }));
  assert.equal(r.result, 'uncertain');
});

test('remote board with no location statement -> uncertain', () => {
  const r = evaluateJob(job({ remoteBoard: true, description: 'Great team, modern stack.' }));
  assert.equal(r.result, 'uncertain');
});

test('worldwide term plus a region restriction -> uncertain', () => {
  const r = evaluateJob(job({ remoteBoard: true, description: 'Worldwide remote team. Candidates must be located in the US for payroll.' }));
  assert.equal(r.result, 'uncertain');
});

test('old posting beyond maxAgeDays -> reject', () => {
  const now = new Date('2026-11-28T00:00:00Z');
  const r = evaluateJob(
    job({ remoteBoard: true, location: 'Worldwide', postedAt: '2026-09-01T00:00:00Z' }),
    { eligibility: { maxAgeDays: 30 } }, now,
  );
  assert.equal(r.result, 'reject');
});

test('missing salary never rejects', () => {
  const r = evaluateJob(job({ remoteBoard: true, location: 'Worldwide', salaryText: '' }));
  assert.equal(r.result, 'pass');
});

test('reasons are provided for every non-pass result', () => {
  const r = evaluateJob(job({ remoteBoard: true, description: 'Remote, US only.' }));
  assert.ok(r.reasons.length > 0);
});
