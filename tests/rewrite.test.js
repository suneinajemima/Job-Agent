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
