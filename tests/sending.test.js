'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { canSendEmail, parseDraft, recordSent } = require('../src/sending/gate');
const { linkedinColdMessage, recruiterEmail } = require('../src/drafts/drafts');
const { loadProfile } = require('../src/config/load');
const { scoreJob } = require('../src/scoring/score');

const NOW = Date.parse('2026-11-29T08:00:00Z');
const rules = { safety: { killSwitch: false }, sending: { autoSendEmails: true }, autoApply: { maxEmailsPerDay: 2 }, followUp: { afterDays: 7, maxFollowUps: 1 } };
const job = {
  id: 'acme-qa', title: 'QA Engineer', company: 'Acme',
  description: 'Send your CV to jobs@acme.com',
  recruiters: [{ name: 'Priya Nair', email: 'priya@acme.com', emailSource: 'https://acme.com/team' }, { name: 'Guess', email: 'guess@acme.com' }],
};
const pkg = { exists: true, blocked: false, faithfulnessPassed: true };
const email = (to, extra = {}) => ({ to, subject: 'Application: QA Engineer', body: 'Dear Priya,\nHello.', kind: 'initial', ...extra });
const gate = (over = {}) => canSendEmail({ rules, job, pkg, email: email('jobs@acme.com'), log: [], now: NOW, ...over });

test('gate: a published address with a clean package may be sent', () => {
  assert.deepEqual(gate(), { ok: true, reasons: [] });
  assert.equal(gate({ email: email('priya@acme.com') }).ok, true); // published on the page in emailSource
});

test('gate: guessed addresses are refused', () => {
  const r = gate({ email: email('guess@acme.com') });
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /not published/);
});

test('gate: kill switch and the auto-send setting both stop sending', () => {
  assert.match(gate({ rules: { ...rules, safety: { killSwitch: true } } }).reasons.join(), /kill switch/);
  assert.match(gate({ rules: { ...rules, sending: {} } }).reasons.join(), /automatic sending is off/);
});

test('gate: blocked or unchecked packages and placeholders are refused', () => {
  assert.match(gate({ pkg: { exists: true, blocked: true, faithfulnessPassed: false } }).reasons.join(), /BLOCKED/);
  assert.match(gate({ pkg: { exists: false } }).reasons.join(), /run \/tailor/);
  assert.match(gate({ email: email('jobs@acme.com', { body: 'Dear [Recruiter name],' }) }).reasons.join(), /placeholder/);
  assert.match(gate({ email: email('noreply@acme.com') }).reasons.join(), /no-reply/);
});

test('gate: daily limit, duplicates and follow-up timing', () => {
  const sent = (to, kind, at) => ({ at, to, jobId: 'acme-qa', kind });
  const today = [sent('a@x.com', 'initial', '2026-11-29T01:00:00Z'), { ...sent('b@x.com', 'initial', '2026-11-29T02:00:00Z'), jobId: 'other' }];
  assert.match(gate({ log: today }).reasons.join(), /daily email limit/);
  assert.match(gate({ log: [sent('jobs@acme.com', 'initial', '2026-11-20T00:00:00Z')] }).reasons.join(), /already emailed/);

  const followup = email('jobs@acme.com', { kind: 'followup' });
  assert.match(gate({ email: followup }).reasons.join(), /nothing to follow up/);
  assert.match(gate({ email: followup, log: [sent('jobs@acme.com', 'initial', '2026-11-26T00:00:00Z')] }).reasons.join(), /7 days after/);
  assert.equal(gate({ email: followup, log: [sent('jobs@acme.com', 'initial', '2026-11-20T00:00:00Z')] }).ok, true);
  const twice = [sent('jobs@acme.com', 'initial', '2026-11-10T00:00:00Z'), sent('jobs@acme.com', 'followup', '2026-11-18T00:00:00Z')];
  assert.match(gate({ email: followup, log: twice }).reasons.join(), /follow-up limit/);
});

test('gate: parseDraft and recordSent round-trip', () => {
  const d = parseDraft('To: jobs@acme.com\nSubject: Hi there\n\nDear Priya,\n\nBody line');
  assert.deepEqual(d, { to: 'jobs@acme.com', subject: 'Hi there', body: 'Dear Priya,\n\nBody line' });
  const log = recordSent([], { to: 'Jobs@Acme.com', jobId: 'acme-qa', subject: 'Hi', now: NOW });
  assert.equal(log[0].to, 'jobs@acme.com');
  assert.equal(log[0].at, '2026-11-29T08:00:00.000Z');
});

test('drafts: cold LinkedIn message is personal, mentions the UAE and stays under 300 characters', () => {
  const profile = loadProfile();
  const m = linkedinColdMessage(profile, job, { name: 'Priya Nair' });
  assert.match(m, /^Hi Priya,/);
  assert.match(m, /UAE/);
  assert.ok(m.length <= 300);
  const long = linkedinColdMessage(profile, { title: 'Senior Software Development Engineer in Test, Payments Platform Reliability', company: 'A Very Long Company Name Holdings International' }, { name: 'Sam' });
  assert.ok(long.length <= 300, `length ${long.length}`);
  assert.match(linkedinColdMessage(profile, job), /^Hi \[Name\]/);
});

test('drafts: recruiter email greets the recruiter by first name when known', () => {
  const profile = loadProfile();
  const result = scoreJob({ description: 'Playwright and API testing' }, profile);
  assert.match(recruiterEmail(profile, job, result, { name: 'Priya Nair' }).body, /^Dear Priya,/);
  assert.match(recruiterEmail(profile, job, result).body, /^Dear \[Recruiter name\],/);
});
