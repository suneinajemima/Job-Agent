'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadProfile } = require('../src/config/load');
const { scoreJob } = require('../src/scoring/score');
const { tailorCv } = require('../src/tailoring/tailor');
const { vetRewrite } = require('../src/tailoring/rewrite');
const { checkCv } = require('../src/guardrails/faithfulness');

const root = path.resolve(__dirname, '..');
const profile = loadProfile();
const master = JSON.parse(fs.readFileSync(path.join(root, 'cv', 'cv-content.json'), 'utf8'));
const baseJob = JSON.parse(fs.readFileSync(path.join(root, 'data', 'jobs', 'concilio-qa-apac.json'), 'utf8'));

// Software Quality Engineer (Selenium, Java, Postman, SQL, GitHub Actions)
const R = master.experience.findIndex((e) => /Postman/.test(e.tech || ''));
const API = master.experience[R].bullets.find((b) => /Postman/.test(b));
const API_REWORDED = 'Validated RESTful web services with Postman across 50+ APIs, checking request/response payloads, status codes and data integrity, and chained API calls to test end-to-end microservice workflows';

const withRewrite = (cvRewrite) => ({ ...baseJob, cvRewrite });

test('rewrite: a faithful JD-language bullet is used in the tailored CV and passes the faithfulness check', () => {
  const job = withRewrite({ bullets: [{ role: R, from: API, text: API_REWORDED }] });
  const v = vetRewrite(master, job.cvRewrite, profile);
  assert.deepEqual(v.rejected, []);
  const tailored = tailorCv(master, scoreJob(job, profile).wanted, { job, profile });
  assert.ok(tailored.experience[R].bullets.includes(API_REWORDED));
  assert.ok(!tailored.experience[R].bullets.includes(API));
  assert.equal(tailored.experience[R].bullets.length, master.experience[R].bullets.length);
  assert.deepEqual(checkCv(master, tailored, { job, profile }), []);
});

test('rewrite: changed numbers, a tool from another role, a new tool and a management claim are refused', () => {
  const cases = [
    [API_REWORDED.replace('50+', '80+'), /numbers changed/],
    [API_REWORDED.replace('with Postman', 'with Postman and Playwright'), /"Playwright", which this role/],
    [API_REWORDED.replace('with Postman', 'with Postman and Karate'), /"Karate"/],
    [`${API_REWORDED}, and managed a team of testers`, /managed a team/],
    [`${API_REWORDED} ${'and more API coverage '.repeat(10)}`, /characters/],
  ];
  cases.forEach(([text, why]) => {
    const v = vetRewrite(master, { bullets: [{ role: R, from: API, text }] }, profile);
    assert.equal(v.accepted.bullets.length, 0, text);
    assert.match(v.rejected[0].problems.join(' '), why);
  });
});

test('rewrite: a bullet that does not exist, or the same one twice, is refused', () => {
  const v = vetRewrite(master, { bullets: [
    { role: R, from: 'Invented bullet', text: 'Anything' },
    { role: R, from: API, text: API_REWORDED },
    { role: R, from: API, text: API_REWORDED },
  ] }, profile);
  assert.equal(v.accepted.bullets.length, 1);
  assert.equal(v.rejected.length, 2);
});

test('rewrite: refused rewrites keep the original wording and the CV still passes', () => {
  const job = withRewrite({ bullets: [{ role: R, from: API, text: API_REWORDED.replace('50+', '500+') }] });
  const tailored = tailorCv(master, scoreJob(job, profile).wanted, { job, profile });
  assert.ok(tailored.experience[R].bullets.includes(API));
  assert.deepEqual(checkCv(master, tailored, { job, profile }), []);
});

test('rewrite: summary may be reworded but not with new numbers or tools', () => {
  const good = master.summary.replace('Automation-focused QA Engineer', 'QA Automation Engineer');
  assert.equal(vetRewrite(master, { summary: good }, profile).accepted.summary, good);
  assert.ok(vetRewrite(master, { summary: master.summary.replace('4+', '7+') }, profile).rejected.length);
  assert.ok(vetRewrite(master, { summary: `${master.summary} Skilled in Cypress.` }, profile).rejected.length);
});

test('rewrite: a hand-edited bullet that skipped the vetting is still caught by the faithfulness check', () => {
  const job = withRewrite({ bullets: [{ role: R, from: API, text: API_REWORDED }] });
  const tailored = tailorCv(master, scoreJob(job, profile).wanted, { job, profile });
  const i = tailored.experience[R].bullets.indexOf(API_REWORDED);
  tailored.experience[R].bullets[i] = API_REWORDED.replace('50+', '90+');
  assert.ok(checkCv(master, tailored, { job, profile }).some((m) => /reworded/.test(m)));
});

// Exact JD wording (user, 2026-12-12)
const { exactCoverage } = require('../src/tailoring/rewrite');
const jdJob = (cvRewrite) => ({ ...baseJob, description: `${baseJob.description}\nBuild contract tests for the SDK.\nTest RESTful web services.\nExperience with Temporal workflows.`, cvRewrite });

test('exact wording: vetted keySkills phrases from the JD go into the Key Skills line and pass the check', () => {
  const job = jdJob({ keySkills: ['RESTful web services'], jdPoints: [{ point: 'RESTful web services', coveredBy: 'Postman API bullet' }] });
  const tailored = tailorCv(master, scoreJob(job, profile).wanted, { job, profile });
  assert.match(tailored.skills[0].text, /RESTful web services/);
  assert.deepEqual(checkCv(master, tailored, { job, profile }), []);
  const v = require('../src/tailoring/rewrite').rewrittenMaster(master, job, profile).vetted;
  assert.deepEqual(exactCoverage(tailored, v).missing, []);
});

test('exact wording: keySkills that are not JD text, gaps, unknown tools or contain numbers are refused', () => {
  const job = jdJob({
    keySkills: ['REST web services testing', 'Temporal workflows', 'Kafka', '5 years', 'contract tests'],
    jdPoints: [{ point: 'Temporal workflows', coveredBy: null }],
  });
  const v = vetRewrite(master, job.cvRewrite, profile, job.description);
  assert.deepEqual(v.accepted.keySkills, ['contract tests']);
  assert.equal(v.rejected.length, 4);
});

test('exact wording: coverage lists covered points the CV does not say word for word, and points not copied from the JD', () => {
  const job = jdJob({ jdPoints: [
    { point: 'contract tests', coveredBy: 'framework bullet' },
    { point: 'Playwright', coveredBy: 'skills' },
    { point: 'Strong skills in automated web checks', coveredBy: 'skills' },
    { point: 'Temporal workflows', coveredBy: null },
  ] });
  const tailored = tailorCv(master, scoreJob(job, profile).wanted, { job, profile });
  const v = require('../src/tailoring/rewrite').rewrittenMaster(master, job, profile).vetted;
  const c = exactCoverage(tailored, v);
  assert.equal(c.total, 3);
  assert.ok(c.present.includes('Playwright'));
  assert.ok(c.missing.includes('contract tests'));
  assert.deepEqual(c.notExact, ['Strong skills in automated web checks']);
});

test('jdStatus: an alert snippet or blocked page is "jd-not-read"; a full description without a rewrite is "no-rewrite"', () => {
  const { jdStatus } = require('../src/tailoring/rewrite');
  const snippet = 'QA Automation Engineer at JoVE. Remote (fully remote). Found in a JobLeads alert. The full description was not read; open the link.';
  assert.equal(jdStatus({ description: snippet }), 'jd-not-read');
  assert.equal(jdStatus({ description: 'Remote QA role. Playwright.' }), 'jd-not-read');
  assert.equal(jdStatus({}), 'jd-not-read');
  const full = 'We are looking for a QA Automation Engineer to build Playwright tests. '.repeat(15);
  assert.equal(jdStatus({ description: full }), 'no-rewrite');
  assert.equal(jdStatus({ description: snippet, cvRewrite: { bullets: [] } }), 'rewritten');
});
