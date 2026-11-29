'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const jobicy = require('../src/discovery/jobicy');
const himalayas = require('../src/discovery/himalayas');
const wwr = require('../src/discovery/weworkremotely');
const ats = require('../src/discovery/ats');
const { escapedHtmlToText } = require('../src/discovery/text');
const { RateLimiter } = require('../src/discovery/rate-limit');
const { discover } = require('../src/discovery');
const { evaluateJob, isQaTitle } = require('../src/filters/eligibility');

const clockAt = (iso) => ({ t: Date.parse(iso), now() { return this.t; }, async sleep(ms) { this.t += ms; } });

test('text: escaped HTML (Greenhouse, WWR) becomes plain text', () => {
  assert.equal(escapedHtmlToText('&lt;p&gt;Playwright &amp;amp; API&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Remote&lt;/li&gt;&lt;/ul&gt;'), 'Playwright & API\nRemote');
});

test('eligibility: isQaTitle keeps QA roles and drops internships', () => {
  assert.ok(isQaTitle('Senior SDET'));
  assert.ok(isQaTitle('Quality Assurance Engineer'));
  assert.ok(!isQaTitle('QA Intern'));
  assert.ok(!isQaTitle('Senior React Developer'));
});

test('eligibility: "Home based - Worldwide" counts as remote and worldwide', () => {
  assert.equal(evaluateJob({ title: 'QA Engineer', location: 'Home based - Worldwide', description: '' }).result, 'pass');
});

test('eligibility: an allowed-country list decides the region', () => {
  const base = { title: 'QA Engineer', remoteBoard: true, description: 'Fully remote.' };
  assert.equal(evaluateJob({ ...base, location: 'Albania, Andorra', allowedCountries: ['Albania', 'Andorra'] }).result, 'reject');
  assert.equal(evaluateJob({ ...base, location: 'India, United Arab Emirates', allowedCountries: ['India', 'United Arab Emirates'] }).result, 'pass');
});

test('jobicy: builds the URL and normalises a job', async () => {
  assert.equal(jobicy.buildUrl({ tag: 'test automation' }), 'https://jobicy.com/api/jobs?count=100&tag=test+automation');
  const raw = { id: 5, url: 'https://jobicy.com/jobs/5-qa', jobTitle: 'QA Automation Engineer', companyName: 'Acme', jobGeo: 'Anywhere',
    jobDescription: '<p>Playwright</p>', pubDate: '2026-11-27T10:00:00+00:00', salaryMin: 40000, salaryMax: 60000, salaryCurrency: 'USD', salaryPeriod: 'yearly' };
  const jobs = await jobicy.fetchJobicy({}, { fetchJson: async () => ({ jobs: [raw, { id: 6 }] }) });
  assert.equal(jobs.length, 1);
  const j = jobs[0];
  assert.equal(j.id, 'jobicy:5');
  assert.equal(j.location, 'Anywhere');
  assert.equal(j.salaryText, '40000-60000 USD yearly');
  assert.match(j.attribution, /Jobicy/);
  assert.equal(evaluateJob(j).result, 'pass');
  await assert.rejects(jobicy.fetchJobicy({}, { fetchJson: async () => ({}) }), /unexpected/);
});

test('himalayas: empty restriction list means worldwide; a list without the UAE is rejected', async () => {
  const mk = (countries) => ({ title: 'QA Engineer', companyName: 'Acme', companySlug: 'acme', guid: `https://himalayas.app/companies/acme/jobs/qa-${countries.length}`,
    applicationLink: 'https://himalayas.app/companies/acme/jobs/qa?utm_source=api', locationRestrictions: countries, description: '<p>Remote QA</p>', pubDate: 1794317072 });
  const jobs = await himalayas.fetchHimalayas({ q: 'qa' }, { fetchJson: async (url) => { assert.match(url, /q=qa&sort=recent/); return { jobs: [mk([]), mk(['Germany', 'Albania'])] }; } });
  assert.equal(jobs[0].location, 'Worldwide');
  assert.equal(evaluateJob(jobs[0]).result, 'pass');
  assert.equal(evaluateJob(jobs[1]).result, 'reject');
  assert.match(jobs[0].attribution, /Himalayas/);
  assert.equal(jobs[0].applyUrl, 'https://himalayas.app/companies/acme/jobs/qa?utm_source=api');
});

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Acme: Senior QA Automation Engineer</title><region>Anywhere in the World</region><country></country>
<category>All Other Remote</category><type>Full-Time</type><description>&lt;p&gt;Playwright &amp;amp; Cypress&lt;/p&gt;</description>
<pubDate>Fri, 27 Nov 2026 10:00:00 +0000</pubDate><guid>https://weworkremotely.com/remote-jobs/acme-qa</guid><link>https://weworkremotely.com/remote-jobs/acme-qa</link></item>
<item><title>Globex: Senior Backend Developer</title><region>Anywhere in the World</region><link>https://weworkremotely.com/remote-jobs/globex-be</link></item>
</channel></rss>`;

test('we work remotely: parses RSS, splits company and title, keeps QA titles only', async () => {
  const jobs = await wwr.fetchWeWorkRemotely({}, { fetchText: async () => RSS });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].company, 'Acme');
  assert.equal(jobs[0].title, 'Senior QA Automation Engineer');
  assert.equal(jobs[0].description, 'Playwright & Cypress');
  assert.equal(jobs[0].postedAt, '2026-11-27T10:00:00.000Z');
  assert.match(jobs[0].attribution, /We Work Remotely/);
  assert.equal(evaluateJob(jobs[0]).result, 'pass');
  await assert.rejects(wwr.fetchWeWorkRemotely({}, { fetchText: async () => '<html>blocked</html>' }), /not RSS/);
});

test('company boards: greenhouse, lever and ashby jobs normalise and filter to QA titles', async () => {
  const gh = { jobs: [
    { id: 1, title: 'QA Engineer', absolute_url: 'https://boards.greenhouse.io/acme/jobs/1', location: { name: 'Home based - Worldwide' }, content: '&lt;p&gt;Test things&lt;/p&gt;', first_published: '2026-11-20T00:00:00Z' },
    { id: 2, title: 'Account Executive', absolute_url: 'https://x/2', location: { name: 'Remote' }, content: '' },
  ] };
  const g = await ats.fetchCompanyBoard({ ats: 'greenhouse', board: 'acme', name: 'Acme' }, { fetchJson: async (u) => { assert.match(u, /boards-api\.greenhouse\.io\/v1\/boards\/acme\/jobs\?content=true/); return gh; } });
  assert.equal(g.length, 1);
  assert.equal(g[0].description, 'Test things');
  assert.equal(g[0].remoteBoard, false);
  assert.equal(evaluateJob(g[0]).result, 'pass');

  const lv = [
    { id: 'a', text: '​ QA Automation Engineer', hostedUrl: 'https://jobs.lever.co/acme/a', workplaceType: 'remote', categories: { location: 'Brazil', allLocations: ['Brazil'] }, descriptionPlain: 'Playwright', lists: [], createdAt: 1795000000000 },
    { id: 'b', text: 'SDET', hostedUrl: 'https://jobs.lever.co/acme/b', workplaceType: 'hybrid', categories: { location: 'Worldwide' }, descriptionPlain: '' },
  ];
  const l = await ats.fetchCompanyBoard({ ats: 'lever', board: 'acme' }, { fetchJson: async () => lv });
  assert.equal(l[0].title, 'QA Automation Engineer');
  assert.equal(l[0].location, 'Remote; Brazil');
  assert.equal(evaluateJob(l[0]).result, 'reject'); // Brazil only
  assert.equal(evaluateJob(l[1]).result, 'reject'); // hybrid

  const ab = { jobs: [
    { id: 'x', title: 'Senior QA Engineer', jobUrl: 'https://jobs.ashbyhq.com/acme/x', isRemote: true, location: 'Remote (Worldwide)', secondaryLocations: [], descriptionPlain: 'API testing', publishedAt: '2026-11-25T00:00:00Z', isListed: true },
    { id: 'y', title: 'QA Lead', jobUrl: 'https://jobs.ashbyhq.com/acme/y', isListed: false },
  ] };
  const a = await ats.fetchCompanyBoard({ ats: 'ashby', board: 'acme', name: 'Acme' }, { fetchJson: async () => ab });
  assert.equal(a.length, 1);
  assert.equal(evaluateJob(a[0]).result, 'pass');

  await assert.rejects(ats.fetchCompanyBoard({ ats: 'workday', board: 'x' }, { fetchJson: async () => [] }), /unknown ATS/);
});

test('rate limit: a source with minRunIntervalMs is skipped when run again within the hour', async () => {
  const clock = clockAt('2026-11-29T08:00:00Z');
  const limiter = new RateLimiter({ clock });
  let calls = 0;
  const sourcesConfig = { sources: { jobicy: { enabled: true, maxCallsPerDay: 9, minRunIntervalMs: 3600000, queries: [{ tag: 'a' }, { tag: 'b' }] } } };
  const fetchJson = async () => { calls += 1; return { jobs: [] }; };
  const first = await discover({ sourcesConfig, fetchJson, limiter, clock });
  assert.equal(calls, 2);
  assert.equal(first.skipped.length, 0);
  clock.t += 30 * 60000;
  const second = await discover({ sourcesConfig, fetchJson, limiter, clock });
  assert.equal(calls, 2);
  assert.match(second.skipped[0].reason, /one pass per period/);
  clock.t += 31 * 60000;
  await discover({ sourcesConfig, fetchJson, limiter, clock });
  assert.equal(calls, 4);
});

test('discover: passes fetchText through to RSS sources', async () => {
  const clock = clockAt('2026-11-29T08:00:00Z');
  const r = await discover({ sourcesConfig: { sources: { weworkremotely: { enabled: true, maxCallsPerDay: 2 } } },
    fetchJson: async () => { throw new Error('should not be used'); }, fetchText: async () => RSS, limiter: new RateLimiter({ clock }), clock });
  assert.equal(r.errors.length, 0);
  assert.equal(r.jobs.length, 1);
});

test('company boards: the structured location decides eligibility', () => {
  const j = (location) => evaluateJob({ title: 'SDET', location, locationIsList: true, remoteBoard: false, description: 'We are a remote-first company hiring worldwide.' });
  assert.equal(j('Noida, Delhi NCR').result, 'reject'); // office only, even though the text says worldwide
  assert.equal(j('Remote; Hungary').result, 'reject');
  assert.equal(j('Remote; Boston, MA').result, 'reject');
  assert.equal(j('Home based - Worldwide').result, 'pass');
  assert.equal(j('Remote; Dubai').result, 'pass');
  assert.equal(j('Global').result, 'pass');
  assert.equal(j('Global Payments HQ, London').result, 'reject');
  assert.equal(j('Home based - EMEA').result, 'uncertain');
  assert.equal(j('Remote; Hong Kong; Asia').result, 'uncertain');
});

test('eligibility: a "select countries" list without the UAE rejects, even when the location says Global', () => {
  const description = 'Location: This job ad is open to candidates in select countries who are comfortable working in a fully remote setup. Countries we are considering consist of Argentina, Brazil, India, the United Kingdom, or the United States.';
  assert.equal(evaluateJob({ title: 'QA Analyst', location: 'Global', locationIsList: true, description }).result, 'reject');
  assert.equal(evaluateJob({ title: 'QA Analyst', location: 'Worldwide', remoteBoard: true, description }).result, 'reject');
  assert.equal(evaluateJob({ title: 'QA Analyst', location: 'Global', locationIsList: true, description: description.replace('India,', 'India, the UAE,') }).result, 'pass');
});

test('eligibility: extra regions from rules (India) pass with a note; others stay rejected', () => {
  const rules = { eligibility: { regionPass: ['worldwide', 'anywhere', 'UAE', 'MENA', 'India'] } };
  const ev = (job) => evaluateJob({ title: 'QA Automation Engineer', remoteBoard: true, ...job }, rules);
  const india = ev({ location: 'India', description: 'Remote role.' });
  assert.equal(india.result, 'pass');
  assert.match(india.reasons[0], /^note: limited to India/);
  assert.equal(ev({ location: '', description: 'Fully remote. Candidates must be based in India.' }).result, 'pass');
  assert.equal(ev({ location: 'India', allowedCountries: ['India'], description: '' }).result, 'pass');
  assert.equal(ev({ location: 'Remote; India', locationIsList: true, remoteBoard: false, description: '' }).result, 'pass');
  // not India: still rejected
  assert.equal(ev({ location: 'USA', description: 'Remote. Must be located in the US. We also have offices in India.' }).result, 'reject');
  assert.equal(ev({ location: 'Remote; Boston, MA', locationIsList: true, remoteBoard: false, description: '' }).result, 'reject');
  // an Indian office job is still not remote
  assert.equal(ev({ location: 'Noida, Delhi NCR', locationIsList: true, remoteBoard: false, description: 'Office in India.' }).result, 'reject');
  // without the India rule, India-only stays rejected
  assert.equal(evaluateJob({ title: 'QA Engineer', remoteBoard: true, location: 'India', description: '' }, {}).result, 'reject');
});
