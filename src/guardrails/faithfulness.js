'use strict';
const { TECH_TERMS } = require('../scoring/concepts');
const { profileText, profileYears } = require('../scoring/score');

const sorted = (arr) => [...arr].sort();
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A tailored CV may only be a reordering of the master CV, with three job-targeting exceptions when
 * { job, profile } is given: the job's vetted cvRewrite (src/tailoring/rewrite.js) rewords the summary and bullets, the headline may lead with the job's title, and one "Key Skills" line may
 * repeat phrases from the job description whose technologies are all in the profile.
 * Returns a list of violations.
 */
function checkCv(original, tailored, { job = null, profile = null } = {}) {
  // The job's vetted rewrite (summary and bullets in the job's language) is the baseline; anything else
  // that differs from the master CV is a violation.
  const { cv: master, vetted } = require('../tailoring/rewrite').rewrittenMaster(original, job, profile);
  const { KEY_SKILLS_LABEL, HEADLINE_SEP } = require('../tailoring/tailor');
  const { cleanTitle, safePhrase, word, jobKeywords } = require('../tailoring/keywords');
  const v = [];
  ['name', 'summary'].forEach((f) => { if (master[f] !== tailored[f]) v.push(`"${f}" was changed`); });
  if (master.headline !== tailored.headline) {
    const want = master.headline.split(HEADLINE_SEP).slice(1);
    const got = tailored.headline.split(HEADLINE_SEP);
    const titleOk = job && got[0] === cleanTitle(job.title);
    if (!titleOk || !same(want, got.slice(1))) v.push('"headline" was changed (only the job title may lead it, keywords may only be reordered)');
  }
  const key = tailored.skills.find((s) => s.label === KEY_SKILLS_LABEL && !master.skills.some((m) => m.label === KEY_SKILLS_LABEL));
  if (key) {
    const corpus = profile ? profileText(profile) : '';
    const desc = job ? String(job.description || '') : '';
    const backed = new Set([...jobKeywords(desc, corpus).supported, ...vetted.accepted.keySkills].map((k) => k.toLowerCase()));
    key.text.replace(/^:\s*/, '').split(/,\s*/).filter(Boolean).forEach((p) => {
      if (!job || !profile) v.push(`"${KEY_SKILLS_LABEL}" line is only allowed when tailoring for a job`);
      else if (!word(p).test(desc)) v.push(`"${KEY_SKILLS_LABEL}": "${p}" is not wording from the job description`);
      else if (!safePhrase(p, corpus)) v.push(`"${KEY_SKILLS_LABEL}": "${p}" names a technology that is not in the profile`);
      else if (!backed.has(p.toLowerCase())) v.push(`"${KEY_SKILLS_LABEL}": "${p}" is not backed by evidence in the profile`);
      else if (/\d/.test(p)) v.push(`"${KEY_SKILLS_LABEL}": "${p}" contains a number`);
    });
    tailored = { ...tailored, skills: tailored.skills.filter((s) => s !== key) };
  }
  if (JSON.stringify(master.contact) !== JSON.stringify(tailored.contact)) v.push('contact details were changed');
  ['education', 'certifications', 'publications', 'achievements'].forEach((f) => {
    if (JSON.stringify(master[f]) !== JSON.stringify(tailored[f])) v.push(`"${f}" was changed`);
  });
  if (master.skills.length !== tailored.skills.length) v.push('skill lines were added or removed');
  master.skills.forEach((s) => {
    const t = tailored.skills.find((x) => x.label === s.label);
    if (!t) { v.push(`skill line "${s.label}" is missing`); return; }
    const items = (str) => str.replace(/^:\s*/, '').split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
    if (!same(items(s.text), items(t.text))) v.push(`skills in "${s.label}" were added, removed or reworded`);
  });
  if (master.experience.length !== tailored.experience.length) v.push('roles were added or removed');
  master.experience.forEach((job, i) => {
    const t = tailored.experience[i];
    if (!t) return;
    ['title', 'dates', 'company', 'tech'].forEach((f) => { if (job[f] !== t[f]) v.push(`${job.company} "${f}" was changed`); });
    if (!same(job.bullets, t.bullets)) v.push(`bullets for ${job.title} at ${job.company} were added, removed or reworded`);
  });
  return v;
}

/** Checks free text (cover letter, email, message) against the profile. Returns a list of violations. */
function checkText(text, profile) {
  const v = [];
  const corpus = profileText(profile);

  TECH_TERMS.forEach((term) => {
    if (new RegExp(`(?<![A-Za-z0-9])${esc(term)}(?![A-Za-z0-9])`, 'i').test(text)
      && !new RegExp(`(?<![A-Za-z0-9])${esc(term)}(?![A-Za-z0-9])`, 'i').test(corpus)) {
      v.push(`mentions "${term}", which is not in the profile`);
    }
  });

  [...text.matchAll(/\b\d+(?:\.\d+)?\s?%|\b\d+\+/g)].forEach((m) => {
    const token = m[0].replace(/\s/g, '');
    if (!corpus.includes(token) && !corpus.includes(m[0])) v.push(`number "${m[0]}" is not in the profile`);
  });

  const maxYears = Math.floor(profileYears(profile));
  [...text.matchAll(/\b(\d+)\+?\s*years?\b/gi)].forEach((m) => {
    if (Number(m[1]) > maxYears) v.push(`claims ${m[1]} years, but the profile supports ${maxYears}`);
  });
  return v;
}

module.exports = { checkCv, checkText };
