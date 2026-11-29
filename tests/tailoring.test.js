'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadProfile } = require('../src/config/load');
const { scoreJob } = require('../src/scoring/score');
const { tailorCv, splitItems } = require('../src/tailoring/tailor');
const { checkCv, checkText } = require('../src/guardrails/faithfulness');
const { coverLetter, recruiterEmail, linkedinNote } = require('../src/drafts/drafts');

const root = path.resolve(__dirname, '..');
const profile = loadProfile();
const master = JSON.parse(fs.readFileSync(path.join(root, 'cv', 'cv-content.json'), 'utf8'));
const job = JSON.parse(fs.readFileSync(path.join(root, 'data', 'jobs', 'concilio-qa-apac.json'), 'utf8'));
const result = scoreJob(job, profile);
const ids = (arr) => arr.map((m) => m.id);

test('scoring: covers what the resume supports and reports real gaps', () => {
  ['playwright', 'selenium', 'api', 'sql', 'git', 'jira', 'agile', 'cicd'].forEach((id) => assert.ok(ids(result.matched).includes(id), `matched ${id}`));
  ['cucumber', 'cloud', 'linux', 'soap', 'distributed'].forEach((id) => assert.ok(ids(result.missing).includes(id), `missing ${id}`));
  assert.ok(result.score >= 50 && result.score <= 90, `score ${result.score}`);
  assert.equal(result.years.need, 4);
  assert.ok(result.years.have >= 4.4 && result.years.have <= 4.6);
});

test('scoring: a Python-only contractor job scores lower and flags Python', () => {
  const other = { description: 'Strong proficiency in Python required.\nExperience with Docker and containerized environments.\n2+ years of SDET experience.' };
  const r = scoreJob(other, profile);
  assert.ok(ids(r.missing).includes('python') && ids(r.missing).includes('docker'));
  assert.ok(r.score < 40);
});

test('splitItems only splits on top-level commas', () => {
  assert.deepEqual(splitItems('Agile (Scrum, Kanban), Waterfall'), ['Agile (Scrum, Kanban)', 'Waterfall']);
});

test('tailoring only reorders: the faithfulness check passes on a real tailored CV', () => {
  const tailored = tailorCv(master, result.wanted);
  assert.deepEqual(checkCv(master, tailored), []);
  assert.notDeepEqual(tailored.skills.map((s) => s.label), master.skills.map((s) => s.label)); // something actually moved
});

test('faithfulness: catches an added skill, a reworded bullet and a changed date', () => {
  const t1 = JSON.parse(JSON.stringify(master));
  t1.skills[0].text += ', Cucumber';
  assert.ok(checkCv(master, t1).some((m) => /added, removed or reworded/.test(m)));
  const t2 = JSON.parse(JSON.stringify(master));
  const i60 = t2.experience[0].bullets.findIndex((b) => b.includes('60%'));
  assert.ok(i60 >= 0);
  t2.experience[0].bullets[i60] = t2.experience[0].bullets[i60].replace('60%', '90%');
  assert.ok(checkCv(master, t2).length > 0);
  const t3 = JSON.parse(JSON.stringify(master));
  t3.experience[1].dates = 'June 2020 – May 2026';
  assert.ok(checkCv(master, t3).some((m) => /"dates" was changed/.test(m)));
});

test('faithfulness: text check flags tech, numbers and years the profile does not support', () => {
  assert.ok(checkText('I have used Cucumber and AWS.', profile).length >= 2);
  assert.ok(checkText('We improved speed by 99%.', profile).some((m) => /99%/.test(m)));
  assert.ok(checkText('I have 8 years of experience.', profile).some((m) => /8 years/.test(m)));
  assert.deepEqual(checkText('I cut execution time by 40% using Playwright and Postman, with 4+ years of experience.', profile), []);
  assert.ok(!checkText('Java is fine but JavaScript too', profile).some((m) => /Python/.test(m)));
});

test('drafts pass the faithfulness check, mention the UAE and both contact numbers', () => {
  const letter = coverLetter(profile, job, result);
  const email = recruiterEmail(profile, job, result);
  const note = linkedinNote(profile, job);
  assert.deepEqual(checkText(letter, profile), []);
  assert.deepEqual(checkText(email.subject + '\n' + email.body, profile), []);
  assert.deepEqual(checkText(note, profile), []);
  [letter, email.body].forEach((t) => {
    assert.match(t, /UAE/);
    assert.match(t, /\+91 8921504456/);
    assert.match(t, /\+971 502342771/);
  });
  assert.ok(note.length <= 300, `note is ${note.length}`);
});

test('drafts never claim the gaps (Cucumber, AWS, Linux, SOAP, Python)', () => {
  const all = coverLetter(profile, job, result) + recruiterEmail(profile, job, result).body + linkedinNote(profile, job);
  ['Cucumber', 'AWS', 'Linux', 'SOAP', 'Python'].forEach((t) => assert.ok(!new RegExp(`\\b${t}\\b`, 'i').test(all), t));
});

test('tailoring: MCP lines do not outrank real matches when the job does not ask for MCP', () => {
  const tailored = tailorCv(master, result.wanted);
  const labels = tailored.skills.map((s) => s.label);
  assert.ok(labels.indexOf('MCP') > labels.indexOf('API Testing'));
  const qburst = tailored.experience[0].bullets;
  assert.ok(!qburst[0].startsWith('Integrated Model Context Protocol'));
});

test('drafts read naturally: "on WhatsApp at ... or by phone at ..."', () => {
  assert.match(coverLetter(profile, job, result), /reach me on WhatsApp at \+91 8921504456 or by phone at \+971 502342771/);
});

// ATS targeting: exact job title in the headline, job wording for skills the profile proves, nothing else.
const { jobKeywords, cleanTitle } = require('../src/tailoring/keywords');
const { profileText: corpusOf } = require('../src/scoring/score');
const atsJob = {
  title: 'Senior SDET (Remote)',
  description: 'Build end-to-end testing with Playwright and TypeScript.\nTest REST APIs and do data validation in SQL.\nExperience with GitLab CI, PyTest and AWS.\nContinuous integration pipelines.',
};

test('ATS: headline leads with the exact job title and keeps the master keywords', () => {
  const t = tailorCv(master, scoreJob(atsJob, profile).wanted, { job: atsJob, profile });
  assert.ok(t.headline.startsWith('Senior SDET — '), t.headline);
  assert.deepEqual(t.headline.split(' — ').slice(1).sort(), master.headline.split(' — ').slice(1).sort());
  assert.deepEqual(t.experience.map((e) => e.title), master.experience.map((e) => e.title)); // past titles untouched
  assert.equal(cleanTitle('QA Engineer - Remote'), 'QA Engineer');
  assert.equal(cleanTitle('QA Tester - Multiple Positions'), 'QA Tester');
  assert.equal(cleanTitle('QA Automation Engineer - Playwright AI Testing'), 'QA Automation Engineer - Playwright AI Testing');
});

test('ATS: Key Skills line uses job wording the profile supports and never the gaps', () => {
  const t = tailorCv(master, scoreJob(atsJob, profile).wanted, { job: atsJob, profile });
  const key = t.skills[0];
  assert.equal(key.label, 'Key Skills');
  assert.match(key.text, /End-to-end testing/);
  assert.ok(!/(^|, )(RESTful|APIs?|functional requirements)(,|$)/i.test(key.text.slice(2)), key.text);
  assert.match(key.text, /REST APIs/);
  ['GitLab', 'PyTest', 'AWS'].forEach((g) => assert.ok(!new RegExp(`\b${g}\b`, 'i').test(key.text), g));
  const kw = jobKeywords(atsJob.description, corpusOf(profile));
  ['GitLab', 'PyTest', 'AWS'].forEach((g) => assert.ok(kw.unsupported.some((u) => u.toLowerCase() === g.toLowerCase()), `unsupported ${g}`));
  assert.deepEqual(checkCv(master, t, { job: atsJob, profile }), []);
});

test('ATS faithfulness: blocks a wrong headline title and an invented Key Skills phrase', () => {
  const t = tailorCv(master, scoreJob(atsJob, profile).wanted, { job: atsJob, profile });
  const bad1 = { ...t, headline: t.headline.replace('Senior SDET', 'QA Director') };
  assert.ok(checkCv(master, bad1, { job: atsJob, profile }).some((m) => /headline/.test(m)));
  const bad2 = JSON.parse(JSON.stringify(t));
  bad2.skills[0].text += ', GitLab';
  assert.ok(checkCv(master, bad2, { job: atsJob, profile }).some((m) => /GitLab/.test(m)));
  const bad3 = JSON.parse(JSON.stringify(t));
  bad3.skills[0].text += ', Kubernetes';
  assert.ok(checkCv(master, bad3, { job: atsJob, profile }).some((m) => /Kubernetes/.test(m)));
  assert.ok(checkCv(master, t).length > 0); // without the job, a changed headline is not allowed
});

test('ATS: Tosca, SoapUI and ReadyAPI are gaps; web application testing is backed by Playwright/Selenium', () => {
  const j = { title: 'QA Tester', description: 'API Testing using Tosca, SOAP UI, Postman and Ready API.\nWeb Services Testing, Web Application Testing, Software Testing.' };
  const kw = jobKeywords(j.description, corpusOf(profile));
  ['Tosca', 'SOAP UI', 'Ready API'].forEach((g) => assert.ok(kw.unsupported.some((u) => u.toLowerCase() === g.toLowerCase()), `gap ${g}`));
  ['Web Application Testing', 'Web Services Testing', 'Software Testing'].forEach((k) => assert.ok(kw.supported.includes(k), `has ${k}`));
  const t = tailorCv(master, scoreJob(j, profile).wanted, { job: j, profile });
  assert.ok(!/tosca|soap ?ui|ready ?api/i.test(t.skills[0].text), t.skills[0].text);
  assert.deepEqual(checkCv(master, t, { job: j, profile }), []);
  assert.ok(scoreJob(j, profile).missing.some((m) => m.id === 'tosca'));
});
