'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildDigest, dueFollowUps, toMarkdown, toHtml } = require('../src/digest');
const { selectJobs, jobFileFrom, slugify, prepare } = require('../src/prepare');
const { followUpEmail } = require('../src/drafts/drafts');
const { checkText } = require('../src/guardrails/faithfulness');
const { isQaTitle, evaluateJob } = require('../src/filters/eligibility');
const { loadProfile } = require('../src/config/load');

const profile = loadProfile();
const DAY = 86400000;

test('titles: AI-era QA roles are searched and matched', () => {
  ['AI QA Engineer', 'AI Tester', 'GenAI QA Engineer', 'LLM Evaluation Engineer', 'AI Evaluation Specialist', 'Quality Automation Lead', 'AI Quality Engineer']
    .forEach((t) => assert.ok(isQaTitle(t), t));
  assert.ok(!isQaTitle('AI Engineer'));
  assert.ok(!isQaTitle('Machine Learning Researcher'));
  const sources = require('../config/sources.json').sources;
  assert.ok(sources.remotive.queries.length <= sources.remotive.maxCallsPerDay, 'Remotive queries fit the daily cap');
  assert.ok(sources.himalayas.queries.some((q) => /ai qa/.test(q.q)));
});

test('drafts: follow-up email is faithful, UAE-based and offers both numbers', () => {
  const f = followUpEmail(profile, { title: 'QA Engineer', company: 'Acme' }, { name: 'Priya Nair' });
  assert.match(f.subject, /^Following up: QA Engineer/);
  assert.match(f.body, /^Dear Priya,/);
  assert.match(f.body, /UAE/);
  assert.match(f.body, /WhatsApp at \+91/);
  assert.deepEqual(checkText(`${f.subject}\n${f.body}`, profile), []);
});

test('follow-ups: due only after 7 days and only once', () => {
  const now = Date.parse('2026-12-10T05:00:00Z');
  const log = [
    { at: new Date(now - 8 * DAY).toISOString(), to: 'a@x.com', jobId: 'j1', kind: 'initial' },
    { at: new Date(now - 3 * DAY).toISOString(), to: 'b@x.com', jobId: 'j2', kind: 'initial' },
    { at: new Date(now - 20 * DAY).toISOString(), to: 'c@x.com', jobId: 'j3', kind: 'initial' },
    { at: new Date(now - 10 * DAY).toISOString(), to: 'c@x.com', jobId: 'j3', kind: 'followup' },
  ];
  const due = dueFollowUps({ log, rules: { followUp: { afterDays: 7, maxFollowUps: 1 } }, now, readDraft: () => ({ subject: 'Following up' }) });
  assert.deepEqual(due.map((d) => d.to), ['a@x.com']);
  assert.equal(due[0].draft.subject, 'Following up');
});

test('prepare: slugs, job files and selection by score without duplicates', () => {
  assert.equal(slugify('McGraw Hill', 'QA Automation Test Analyst'), 'mcgraw-hill-qa-automation-test-analyst');
  const jf = jobFileFrom({ title: 'SDET', company: 'Acme', url: 'u', description: 'Playwright', reasons: ['note: limited to India'], source: 'himalayas' }, '2026-11-30');
  assert.equal(jf.queuedOn, '2026-11-30');
  assert.deepEqual(jf.confirmedStatements, []); // nothing is assumed about availability
  assert.deepEqual(jf.eligibilityNotes, ['note: limited to India']);
  const jobs = [
    { id: 'a', company: 'A', title: 'QA', description: 'Python, AWS, Linux, Cucumber and manual testing' },
    { id: 'b', company: 'B', title: 'SDET', description: 'Playwright TypeScript API testing Postman SQL Jira Agile GitHub Actions' },
    { id: 'b2', company: 'B', title: 'SDET', description: 'duplicate' },
    { id: 'c', company: 'C', title: 'QA', description: '' },
    { id: 'd', company: 'D', title: 'QA', description: 'Selenium Java' },
  ];
  const picked = selectJobs(jobs, { profile, alreadyTailored: new Set(['d']), limit: 2 });
  assert.deepEqual(picked.map((p) => p.job.id), ['b', 'a']);
});

test('prepare: tailors queued jobs and records CV, gaps and recruiters', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prep-'));
  fs.mkdirSync(path.join(root, 'output'));
  fs.mkdirSync(path.join(root, 'data', 'jobs'), { recursive: true });
  const date = '2026-11-30';
  fs.writeFileSync(path.join(root, 'output', 'discovery-2026-11-30.json'), JSON.stringify({ pass: [{ id: 'jobicy:1', title: 'QA Automation Engineer', company: 'Acme', url: 'https://a', location: 'Worldwide', description: 'short', reasons: [] }] }));
  fs.writeFileSync(path.join(root, 'output', 'raw-2026-11-30.json'), JSON.stringify([{ id: 'jobicy:1', source: 'jobicy', title: 'QA Automation Engineer', company: 'Acme', url: 'https://a', location: 'Worldwide', remoteBoard: true, description: 'Full text: Playwright and API testing' }]));
  const calls = [];
  const fakeTailor = (file) => {
    const job = JSON.parse(fs.readFileSync(file, 'utf8'));
    calls.push(job);
    const dir = path.join(root, 'output', 'applications', job.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'A-Cover-Letter-Acme.pdf'), 'pdf'); // sorts before CV.pdf
    fs.writeFileSync(path.join(dir, 'CV.pdf'), 'pdf');
    return { blocked: false, result: { score: 70, missing: [{ label: 'Python' }] }, recruiters: [{ name: 'Sam Lee', coldMessage: 'Hi Sam', emailDraft: null, followUpDraft: null }] };
  };
  const created = prepare({ root, date, createOnly: true });
  assert.equal(created.created.length, 1);
  const r = prepare({ root, date, tailor: fakeTailor });
  assert.equal(calls[0].description, 'Full text: Playwright and API testing'); // full description, not the 800-char excerpt
  assert.equal(r.results[0].score, 70);
  assert.match(r.results[0].cvPdf, /CV\.pdf$/);
  assert.match(r.results[0].coverLetterPdf, /Cover-Letter-Acme\.pdf$/);
  assert.deepEqual(r.results[0].gaps, ['Python']);
  assert.ok(fs.existsSync(path.join(root, 'output', `prepared-${date}.json`)));
});

test('report: lists applications with recruiters, DMs, emails and follow-ups, portals and due follow-ups', () => {
  const applications = [{
    jobId: 'acme-qa', title: 'QA Engineer', company: 'Acme', url: 'https://a', location: 'Worldwide', source: 'Jobicy',
    score: 72, cvPdf: 'output/applications/acme-qa/CV.pdf', gaps: ['Python'], notes: [], blocked: false,
    recruiters: [{ name: 'Priya Nair', title: 'Recruiter', profileUrl: 'https://linkedin.com/in/priya', email: 'priya@acme.com', emailSource: 'https://acme.com/team',
      coldMessage: 'Hi Priya, ...', emailDraft: { subject: 'Application: QA Engineer', body: 'Dear Priya,' }, followUpDraft: { subject: 'Following up: QA Engineer', body: 'Dear Priya, following up' } }],
  }, { jobId: 'bad', title: 'Bad', company: 'X', blocked: true, recruiters: [] }];
  const d = buildDigest({
    discovery: { pass: [], uncertain: [] }, date: '2026-11-30', applications,
    followUps: [{ to: 'a@x.com', jobId: 'j1', firstSentAt: '2026-11-20T00:00:00Z', draft: { subject: 'Following up' } }],
    portals: [{ name: 'LinkedIn', method: 'alerts', status: 'alerts + web', detail: 'never fetched' }],
    sentLog: [{ jobId: 'acme-qa', to: 'priya@acme.com', kind: 'initial', at: '2026-11-29T00:00:00Z' }],
  });
  assert.equal(d.applications.length, 1);
  assert.equal(d.applications[0].recruiters[0].emailStatus, 'sent');
  const md = toMarkdown(d);
  ['Tailored to the job description (1)', 'Priya Nair', 'LinkedIn DM', 'Following up: QA Engineer', 'Follow-ups due (1)', 'Portals tracked (1)', 'Blocked by the faithfulness check', 'Gaps (not claimed): Python']
    .forEach((s) => assert.ok(md.includes(s), s));
  const html = toHtml(d);
  assert.match(html, /<a href="https:\/\/linkedin.com\/in\/priya">profile<\/a>/);
  assert.match(html, /Portals tracked \(1\)/);
});

test('portals: every tracked portal has a method, status and detail', () => {
  const { portals } = require('../config/portals.json');
  ['LinkedIn', 'Naukri', 'Instahyre', 'Bayt', 'GulfTalent', 'Upwork', 'Crossover', 'AgileEngine', 'We Work Remotely', 'Indeed', 'ZipRecruiter'].forEach((n) => assert.ok(portals.some((p) => p.name === n), n));
  portals.forEach((p) => assert.ok(p.method && p.status && p.detail, p.name));
});

test('eligibility: an India-remote AI QA role passes with a note', () => {
  const rules = { eligibility: { regionPass: ['worldwide', 'anywhere', 'UAE', 'MENA', 'India'] } };
  const r = evaluateJob({ title: 'AI QA Engineer', location: 'India', remoteBoard: true, description: 'Remote' }, rules);
  assert.equal(r.result, 'pass');
});

test('tailor: CV file names have no stray dashes', () => {
  const { cvFileName } = require('../src/run-tailor');
  assert.equal(cvFileName('Jobgether (partner companies)'), 'Suneina-Jemima-Cheeran-CV-Jobgether-partner-companies.docx');
  assert.equal(cvFileName('McGraw Hill'), 'Suneina-Jemima-Cheeran-CV-McGraw-Hill.docx');
});
