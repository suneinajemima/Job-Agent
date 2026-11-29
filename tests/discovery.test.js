'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { htmlToText } = require('../src/discovery/text');
const remotive = require('../src/discovery/remotive');
const remoteok = require('../src/discovery/remoteok');
const { RateLimiter } = require('../src/discovery/rate-limit');
const { discover, dedupe } = require('../src/discovery');
const { evaluateJob } = require('../src/filters/eligibility');

const remotiveFixture = {
  '0-legal-notice': 'Remotive API Legal Notice',
  'job-count': 3,
  jobs: [
    { id: 1, url: 'https://remotive.com/remote-jobs/qa/qa-automation-engineer-1', title: 'QA Automation Engineer', company_name: 'Acme',
      category: 'QA', job_type: 'full_time', publication_date: '2026-11-20T10:00:00', candidate_required_location: 'Worldwide',
      salary: '$40,000 - $50,000', description: '<p>Playwright &amp; API testing.</p><ul><li>Fully remote</li></ul>' },
    { id: 2, url: 'https://remotive.com/remote-jobs/qa/sdet-2', title: 'SDET', company_name: 'Globex',
      publication_date: '2026-11-21T09:30:00', candidate_required_location: 'USA Only', description: '<p>Test frameworks.</p>' },
    { id: 3, title: 'Broken entry without url', company_name: 'Nope' },
  ],
};

const remoteOkFixture = [
  { legal: 'API Terms of Service: link back to Remote OK and name it as the source.' },
  { id: '777', slug: 'qa-engineer-777', position: 'QA Engineer', company: 'Initech', location: 'Worldwide', date: '2026-11-25T08:00:00+00:00',
    url: 'https://remoteOK.com/remote-jobs/qa-engineer-777', salary_min: 60000, salary_max: 90000, tags: ['qa', 'automation'],
    description: '<p>Remote testing role.</p>', apply_url: 'https://remoteOK.com/l/777' },
];

const fakeClock = () => ({
  t: Date.parse('2026-11-28T08:00:00Z'), sleeps: [],
  now() { return this.t; },
  async sleep(ms) { this.sleeps.push(ms); this.t += ms; },
});

test('htmlToText strips tags and decodes entities', () => {
  assert.equal(htmlToText('<p>Playwright &amp; API&nbsp;testing</p><ul><li>One</li><li>Two</li></ul>'), 'Playwright & API testing\nOne\nTwo');
  assert.equal(htmlToText(''), '');
  assert.equal(htmlToText('<script>alert(1)</script>Safe'), 'Safe');
});

test('Remotive: URL building keeps only known parameters', () => {
  assert.equal(remotive.buildUrl({ category: 'qa' }), 'https://remotive.com/api/remote-jobs?category=qa');
  assert.equal(remotive.buildUrl({ search: 'test automation', evil: 'x' }), 'https://remotive.com/api/remote-jobs?search=test+automation');
});

test('Remotive: normalises a job and keeps attribution', async () => {
  const jobs = await remotive.fetchRemotive({}, { fetchJson: async () => remotiveFixture });
  assert.equal(jobs.length, 2); // entry without a url is dropped
  const j = jobs[0];
  assert.equal(j.id, 'remotive:1');
  assert.equal(j.remoteBoard, true);
  assert.equal(j.postedAt, '2026-11-20T10:00:00.000Z');
  assert.equal(j.description, 'Playwright & API testing.\nFully remote');
  assert.match(j.attribution, /Remotive \(https:\/\/remotive\.com\/remote-jobs\/qa\//);
});

test('Remotive: an unexpected response shape is an error, not an empty result', async () => {
  await assert.rejects(remotive.fetchRemotive({}, { fetchJson: async () => ({ nope: true }) }), /no "jobs" array/);
});

test('Remote OK: skips the legal notice, lowercases the host, never invents a currency', async () => {
  const jobs = await remoteok.fetchRemoteOk({}, { fetchJson: async () => remoteOkFixture });
  assert.equal(jobs.length, 1);
  const j = jobs[0];
  assert.equal(j.url, 'https://remoteok.com/remote-jobs/qa-engineer-777');
  assert.equal(j.postedAt, '2026-11-25T08:00:00.000Z');
  assert.match(j.salaryText, /currency and period not stated/);
  assert.match(j.attribution, /Remote OK/);
});

test('discovered jobs flow through the eligibility filter as expected', async () => {
  const jobs = await remotive.fetchRemotive({}, { fetchJson: async () => remotiveFixture });
  assert.equal(evaluateJob(jobs[0]).result, 'pass');   // worldwide QA role
  assert.equal(evaluateJob(jobs[1]).result, 'reject'); // "USA Only"
});

test('rate limiter: daily cap, minimum interval and UTC day rollover', () => {
  const clock = fakeClock();
  const limiter = new RateLimiter({ clock });
  const cfg = { maxCallsPerDay: 2, minIntervalMs: 60000 };
  assert.equal(limiter.check('s', cfg).ok, true);
  limiter.record('s');
  const gap = limiter.check('s', cfg);
  assert.equal(gap.ok, false);
  assert.equal(gap.waitMs, 60000);
  clock.t += 60000; limiter.record('s');
  clock.t += 60000;
  assert.match(limiter.check('s', cfg).reason, /daily cap reached \(2\/2/);
  clock.t = Date.parse('2026-11-29T00:00:01Z');
  assert.equal(limiter.check('s', cfg).ok, true);
});

test('discover: one request per query, waits between calls, dedupes', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter({ clock });
  const urls = [];
  const fetchJson = async (url) => { urls.push(url); return remotiveFixture; };
  const config = { sources: { remotive: { enabled: true, maxCallsPerDay: 4, minIntervalMs: 60000, queries: [{ category: 'qa' }, { search: 'sdet' }, { search: 'test automation' }] } } };
  const { jobs, skipped, errors } = await discover({ sourcesConfig: config, fetchJson, limiter, clock });
  assert.equal(urls.length, 3);
  assert.deepEqual(clock.sleeps, [60000, 60000]);
  assert.equal(jobs.length, 2); // same two jobs came back three times
  assert.equal(skipped.length, 0);
  assert.equal(errors.length, 0);
});

test('discover: daily cap skips requests and says why', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter({ clock });
  ['remotive', 'remotive'].forEach(() => limiter.record('remotive'));
  clock.t += 60000;
  const fetchJson = async () => remotiveFixture;
  const config = { sources: { remotive: { enabled: true, maxCallsPerDay: 2, minIntervalMs: 60000, queries: [{ category: 'qa' }] } } };
  const { jobs, skipped } = await discover({ sourcesConfig: config, fetchJson, limiter, clock });
  assert.equal(jobs.length, 0);
  assert.match(skipped[0].reason, /daily cap reached/);
});

test('discover: one failing source does not stop the others', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter({ clock });
  const fetchJson = async (url) => {
    if (url.includes('remotive.com')) throw new Error('HTTP 500 from remotive.com');
    return remoteOkFixture;
  };
  const config = { sources: {
    remotive: { enabled: true, maxCallsPerDay: 4, minIntervalMs: 0, queries: [{}] },
    remoteok: { enabled: true, maxCallsPerDay: 4, minIntervalMs: 0, queries: [{}] },
  } };
  const { jobs, errors } = await discover({ sourcesConfig: config, fetchJson, limiter, clock });
  assert.equal(jobs.length, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0].error, /HTTP 500/);
});

test('discover: disabled sources (We Work Remotely) are never called', async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter({ clock });
  let calls = 0;
  const config = { sources: { weworkremotely: { enabled: false } } };
  await discover({ sourcesConfig: config, fetchJson: async () => { calls += 1; return []; }, limiter, clock });
  assert.equal(calls, 0);
});

test('dedupe removes the same company and title posted twice', () => {
  const a = { id: 'a:1', company: 'Acme', title: 'QA Engineer' };
  const b = { id: 'b:9', company: 'ACME ', title: 'qa engineer' };
  assert.equal(dedupe([a, b]).length, 1);
});
