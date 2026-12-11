'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkTestingRole } = require('../src/filters/role');
const { evaluateJob } = require('../src/filters/eligibility');

const pad = (s) => `${s} ${'We are a friendly, fast-growing remote company with a great culture and good benefits. '.repeat(5)}`;
const job = (over) => ({ title: 'QA Engineer', company: 'Acme', remoteBoard: true, location: 'Worldwide', description: '', ...over });
const role = (j) => { const reasons = []; return { result: checkTestingRole(j, reasons), reasons }; };

test('role: a software QA job description passes', () => {
  const r = role(job({ description: pad('Write test cases and automated tests with Playwright. Log defects in Jira. Regression testing of our web application.') }));
  assert.equal(r.result, 'pass');
});

test('role: a manufacturing quality engineer is rejected even with a QA title', () => {
  const r = role(job({ title: 'Quality Engineer', description: pad('Own CAPA and supplier audits on the production line. ISO 9001 and GMP compliance. Read blueprints and run CMM inspections.') }));
  assert.equal(r.result, 'reject');
  assert.match(r.reasons[0], /not a software testing role/);
});

test('role: penetration tester, supplier quality and data annotation titles are rejected', () => {
  ['Penetration Tester', 'Supplier Quality Engineer', 'Data Annotation QA Specialist', 'Clinical Quality Assurance Reviewer']
    .forEach((title) => assert.equal(role(job({ title })).result, 'reject', title));
});

test('role: a long description with no software testing work is rejected', () => {
  const r = role(job({ title: 'Testing and Evaluation Subject Matter Expert', description: pad('Lead the development of course exercises and learning assets for our curriculum. Review training materials.') }));
  assert.equal(r.result, 'reject');
});

test('role: a short alert snippet cannot be judged and passes', () => {
  assert.equal(role(job({ description: 'Quality Engineer at Muvi. Remote, 2 to 6 years.' })).result, 'pass');
});

test('role: Claude can mark a job as not software testing after reading the full page', () => {
  const r = evaluateJob(job({ description: 'Remote, worldwide.', roleCheck: { testing: false, reason: 'call-centre quality monitoring' } }));
  assert.equal(r.result, 'reject');
  assert.ok(r.reasons.some((x) => /call-centre quality monitoring/.test(x)));
});

test('role: AI evaluation QA roles still pass', () => {
  const r = role(job({ title: 'AI QA & Evaluation Engineer', description: pad('Build evaluation pipelines for LLM outputs, write automated tests and integrate them into CI/CD.') }));
  assert.equal(r.result, 'pass');
});

test('role: prepare-apps skips a queued job Claude marked as not software testing', () => {
  const { selectJobs } = require('../src/prepare');
  const profile = require('../src/config/load').loadProfile();
  const desc = 'Remote worldwide. Playwright test automation for our web application.';
  const picked = selectJobs([
    { id: 'a', title: 'QA Engineer', company: 'A', description: desc },
    { id: 'b', title: 'QA Analyst', company: 'B', description: desc, roleCheck: { testing: false, reason: 'call-centre QA' } },
  ], { profile });
  assert.deepEqual(picked.map((p) => p.job.id), ['a']);
});
