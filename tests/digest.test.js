'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildDigest, toMarkdown, toHtml, run, attachmentRef, attachmentName } = require('../src/digest');

const discovery = {
  pass: [
    { title: 'QA Engineer', company: 'Acme', url: 'https://a/1', location: 'Worldwide', sourceName: 'Jobicy', reasons: [] },
    { title: 'SDET', company: 'Globex', url: 'https://g/2', location: 'India', sourceName: 'Himalayas', reasons: ['note: limited to India, which you chose to try.'] },
  ],
  uncertain: [{ title: 'Test Engineer', company: 'Initech', url: 'https://i/3', location: 'EMEA', reasons: ['uncertain: broad region (EMEA, APAC, timezone)'] }],
};
const extra = [
  { title: 'QA Automation', company: 'Crossover', url: 'https://c/4', where: 'Any country', verdict: 'apply', reason: 'Open to any country', source: 'web search' },
  { title: 'QA Lead', company: 'Nope', url: 'https://n/5', verdict: 'reject' },
];

test('digest: sorts jobs into apply, India-remote, check and found; drops rejects', () => {
  const d = buildDigest({ discovery, extra, date: '2026-11-30' });
  assert.equal(d.sections.apply.length, 1);
  assert.equal(d.sections.india[0].verdict, 'India-remote');
  assert.equal(d.sections.check[0].reason, 'broad region (EMEA, APAC, timezone)');
  assert.equal(d.sections.found.length, 1);
  assert.equal(d.total, 4);
});

test('digest: jobs already sent are left out', () => {
  const d = buildDigest({ discovery, extra, seen: ['https://a/1', 'https://c/4'], date: '2026-11-30' });
  assert.equal(d.sections.apply.length, 0);
  assert.equal(d.sections.found.length, 0);
  assert.equal(d.total, 2);
  assert.match(toMarkdown(buildDigest({ discovery: { pass: [], uncertain: [] }, date: 'x' })), /No new matching jobs today/);
});

test('digest: markdown and HTML link each job, credit the sources and escape HTML', () => {
  const d = buildDigest({ discovery: { pass: [{ ...discovery.pass[0], title: 'QA <script>' }], uncertain: [] }, date: '2026-11-30' });
  assert.match(toMarkdown(d), /\[QA <script>\]\(https:\/\/a\/1\)/);
  const html = toHtml(d);
  assert.match(html, /<a href="https:\/\/a\/1">QA &lt;script&gt;<\/a>/);
  assert.match(html, /Remotive/);
  assert.ok(!html.includes('<script>'));
});

test('digest: run() writes files and remembers what was sent', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'digest-'));
  fs.mkdirSync(path.join(root, 'output')); fs.mkdirSync(path.join(root, 'data'));
  fs.writeFileSync(path.join(root, 'output', 'discovery-2026-11-30.json'), JSON.stringify(discovery));
  const first = run('2026-11-30', root);
  assert.equal(first.total, 3);
  assert.ok(fs.existsSync(path.join(root, 'output', 'digest-2026-11-30.html')));
  assert.equal(run('2026-11-30', root).total, 3); // not sent yet: still listed
  run('2026-11-30', root, { markSent: true });
  assert.equal(run('2026-11-30', root).total, 0); // after sending: nothing new
});

test('digest: attachmentRef gives a sha256 file reference with forward slashes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'digest-att-'));
  const file = path.join(dir, 'cv.pdf');
  fs.writeFileSync(file, 'abc');
  const ref = attachmentRef(file);
  assert.equal(ref, 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad:' + path.resolve(file).replace(/\\/g, '/'));
  assert.ok(!ref.includes('\\'));
});

test('digest: attachment names are unique per package and say CV or cover letter', () => {
  const dir = path.join('out', 'applications', 'jobgether-senior-qa');
  assert.equal(attachmentName(path.join(dir, 'Suneina-Jemima-Cheeran-CV-Jobgether.pdf')), 'jobgether-senior-qa-CV.pdf');
  assert.equal(attachmentName(path.join(dir, 'Suneina-Jemima-Cheeran-Cover-Letter-Jobgether.pdf')), 'jobgether-senior-qa-Cover-Letter.pdf');
});

test('digest: run() attaches the cover letter PDF next to the CV', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'digest-cl-'));
  fs.mkdirSync(path.join(root, 'output')); fs.mkdirSync(path.join(root, 'data'));
  fs.writeFileSync(path.join(root, 'output', 'prepared-2026-11-30.json'), JSON.stringify([{
    jobId: 'acme-qa', title: 'QA', company: 'Acme', url: 'https://a', score: 80, gaps: [], notes: [], recruiters: [],
    cvPdf: 'output/applications/acme-qa/CV.pdf', coverLetterPdf: 'output/applications/acme-qa/Cover-Letter.pdf',
  }]));
  const d = run('2026-11-30', root);
  assert.deepEqual(d.attachments.map((p) => path.basename(p)), ['CV.pdf', 'Cover-Letter.pdf']);
  assert.match(fs.readFileSync(path.join(root, 'output', 'digest-2026-11-30.md'), 'utf8'), /Cover letter: output\/applications\/acme-qa\/Cover-Letter\.pdf/);
});

test('digest: a job sent before is recognised by a clean link or by company + title', () => {
  const { normUrl, jobKeys } = require('../src/digest');
  assert.equal(normUrl('http://www.Naukri.com/job/123/?utm_source=alert&src=email#top'), 'https://naukri.com/job/123');
  // a query parameter that identifies the job is kept, so different Indeed jobs stay different
  assert.notEqual(normUrl('https://in.indeed.com/viewjob?jk=aaa&from=serp'), normUrl('https://in.indeed.com/viewjob?jk=bbb'));
  assert.equal(normUrl('https://in.indeed.com/viewjob?from=serp&jk=aaa'), 'https://in.indeed.com/viewjob?jk=aaa');
  // an old seen entry (raw link with tracking) still matches the clean link
  const d = buildDigest({
    discovery: { pass: [
      { title: 'QA Engineer', company: 'Acme', url: 'https://a.com/jobs/1?utm_medium=feed', reasons: [] },
      { title: 'Senior SDET', company: 'Globex Inc.', url: 'https://other-board.com/x/99', reasons: [] },
    ], uncertain: [] },
    seen: ['https://www.a.com/jobs/1/?utm_source=old', ...jobKeys({ company: 'Globex Inc', title: 'Senior SDET' })],
    date: '2026-12-01',
  });
  assert.equal(d.total, 0);
});

test('digest: the same job from two sources is listed once in one report', () => {
  const d = buildDigest({
    discovery: { pass: [{ title: 'QA Engineer', company: 'Acme', url: 'https://jobicy.com/1', reasons: [] }], uncertain: [] },
    extra: [{ title: 'QA Engineer', company: 'ACME', url: 'https://www.linkedin.com/jobs/view/5', verdict: 'apply' }],
    date: '2026-12-01',
  });
  assert.equal(d.total, 1);
});

test('digest: tailored packages already sent are left out, and sending marks them too', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'digest-apps-'));
  fs.mkdirSync(path.join(root, 'output')); fs.mkdirSync(path.join(root, 'data'));
  fs.writeFileSync(path.join(root, 'output', 'discovery-2026-11-30.json'), JSON.stringify({ pass: [], uncertain: [] }));
  const app = (jobId, company, url) => ({ jobId, title: 'QA Analyst', company, url, blocked: false, score: 70, gaps: [], notes: [], recruiters: [] });
  fs.writeFileSync(path.join(root, 'output', 'prepared-2026-11-30.json'), JSON.stringify([app('labcorp-qa', 'Labcorp', 'https://himalayas.app/labcorp/qa')]));
  assert.equal(run('2026-11-30', root).applications.length, 1);
  run('2026-11-30', root, { markSent: true });
  // next day the same package is prepared again (and one new one): only the new one is reported
  fs.writeFileSync(path.join(root, 'output', 'prepared-2026-12-01.json'), JSON.stringify([
    app('labcorp-qa', 'Labcorp', 'https://himalayas.app/labcorp/qa?utm_source=x'), app('acme-qa', 'Acme', 'https://acme/qa'),
  ]));
  const next = run('2026-12-01', root);
  assert.deepEqual(next.applications.map((a) => a.jobId), ['acme-qa']);
  assert.equal(next.attachments.length, 0);
});

test('prepare: jobs already sent in an earlier report are not tailored again', () => {
  const { selectJobs } = require('../src/prepare');
  const { jobKeys } = require('../src/digest');
  const profile = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'candidate-profile.json'), 'utf8'));
  const job = (id, company) => ({ id, title: 'QA Automation Engineer', company, url: `https://x/${id}`, description: 'Playwright TypeScript API testing' });
  const picked = selectJobs([job('a', 'Acme'), job('b', 'Globex')], { profile, alreadySent: new Set(jobKeys({ company: 'Acme', title: 'QA Automation Engineer' })) });
  assert.deepEqual(picked.map((p) => p.job.id), ['b']);
});

test('digest: a CV whose job description could not be read is listed as NOT tailored, never as tailored', () => {
  const app = (jobId, jdStatus, extra = {}) => ({ jobId, title: 'QA Engineer', company: jobId, url: `https://x/${jobId}`, blocked: false, score: 60, gaps: [], notes: [], recruiters: [], jdStatus, ...extra });
  const d = buildDigest({
    discovery: { pass: [], uncertain: [] }, date: '2026-12-13',
    applications: [app('ciklum', 'rewritten', { exactWording: { present: 17, total: 17 } }), app('jove', 'jd-not-read'), app('acme', 'no-rewrite')],
  });
  assert.deepEqual(d.tailored.map((a) => a.jobId), ['ciklum']);
  assert.deepEqual(d.untailored.map((a) => a.jobId), ['jove', 'acme']);
  const md = toMarkdown(d);
  assert.match(md, /1 CV\(s\) tailored to the job description\. 2 CV\(s\) NOT tailored/);
  assert.match(md, /## Tailored to the job description \(1\)[\s\S]*ciklum[\s\S]*Exact JD wording: 17 of 17/);
  assert.match(md, /## CV NOT tailored to the job description \(2\)[\s\S]*NOT tailored: full JD not readable[\s\S]*Job id: jove/);
  assert.match(md, /NOT tailored: full JD read, but no rewrite was written/);
  const html = toHtml(d);
  assert.match(html, /CV NOT tailored to the job description \(2\)/);
  assert.match(html, /<b>NOT tailored:<\/b> full JD not readable/);
});
