'use strict';
// JD-aligned rewording (added at the user's request on 2026-12-11). Claude reads the full job description
// and rewrites CV bullets and the summary in the job's own language, so ATS screening and recruiters see
// the job's requirements answered. Claude writes the rewrite into the job file:
//
//   "cvRewrite": {
//     "summary": "<new summary>",                                  (optional)
//     "bullets": [{ "role": 0, "from": "<exact master bullet>", "text": "<reworded bullet>" }],
//     "keySkills": ["<exact JD phrase>", ...],                     (optional, added to the Key Skills line)
//     "jdPoints": [{ "point": "<exact JD phrase>", "coveredBy": "<where the CV shows it>" | null }]
//   }
//
// Exact wording (user, 2026-12-12): every JD skill the candidate has must appear in the CV in the JD's own
// words. Each jdPoint's "point" is copied verbatim from the JD; exactCoverage() reports which covered points
// the tailored CV does not yet say word for word. keySkills phrases are verbatim JD text, name no technology
// outside the profile, and are never a gap.
//
// This module checks every rewrite against the master CV and only uses the ones that pass. A rewrite may
// change wording, never facts:
//   - each bullet replaces exactly one existing bullet of the same role (nothing added, nothing removed);
//   - the numbers are exactly the numbers of the original bullet;
//   - every technology named was used in that role (the original bullet, the role's tech line or title);
//   - no team-leadership or management claim the profile does not make;
//   - no years, percentages or technologies the profile does not support (checkText);
//   - roughly the same length (no keyword stuffing).
// Job titles, employers, dates, skills lines, education and certifications are never rewritten.
const { TECH_TERMS } = require('../scoring/concepts');

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (term) => new RegExp(`(?<![A-Za-z0-9])${esc(term)}(?![A-Za-z0-9])`, 'i');
const numbers = (s) => [...String(s).matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);
const sameSet = (a, b) => JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

// Claims of managing people. Allowed only when the profile itself says so.
const LEADERSHIP = /\b(managed|managing|manage|headed|heading|led|leading|lead)\s+(a\s+|the\s+)?(\d+[\s-]*(person|member)\s+)?(qa\s+)?(team|teams|squad|group|department)\b|\bpeople manag|\bline manag|\bdirect reports?\b|\bhired\b/i;

const MAX_GROWTH = 1.6;
const MAX_EXTRA_CHARS = 120;
const tooLong = (from, text) => text.length > Math.max(from.length * MAX_GROWTH, from.length + MAX_EXTRA_CHARS);

function leadershipProblem(text, profileCorpus) {
  const m = text.match(LEADERSHIP);
  return m && !LEADERSHIP.test(profileCorpus) ? `claims "${m[0]}", which the profile does not say` : null;
}

/** Problems with one rewritten bullet. role is the master experience entry. */
function bulletProblems(role, from, text, profile) {
  const { checkText } = require('../guardrails/faithfulness');
  const { profileText } = require('../scoring/score');
  const p = [];
  if (!text || !String(text).trim()) return ['rewrite is empty'];
  if (!sameSet(numbers(from), numbers(text))) p.push(`numbers changed (original has ${numbers(from).join(', ') || 'none'}, rewrite has ${numbers(text).join(', ') || 'none'})`);
  const roleEvidence = `${from} ${role.tech || ''} ${role.title || ''}`;
  TECH_TERMS.forEach((t) => {
    if (word(t).test(text) && !word(t).test(roleEvidence)) p.push(`names "${t}", which this role (${role.title}, ${role.company}) did not use`);
  });
  const lead = leadershipProblem(text, profileText(profile));
  if (lead) p.push(lead);
  checkText(text, profile).forEach((v) => p.push(v));
  if (tooLong(from, text)) p.push(`rewrite is ${text.length} characters, the original ${from.length} (keep it about the same length)`);
  return [...new Set(p)];
}

function summaryProblems(master, text, profile) {
  const { checkText } = require('../guardrails/faithfulness');
  const { profileText } = require('../scoring/score');
  const { cvText } = require('./keywords');
  const p = [];
  if (!text || !String(text).trim()) return ['summary is empty'];
  const known = new Set(numbers(cvText(master)));
  numbers(text).filter((n) => !known.has(n)).forEach((n) => p.push(`number "${n}" is not in the CV`));
  const lead = leadershipProblem(text, profileText(profile));
  if (lead) p.push(lead);
  checkText(text, profile).forEach((v) => p.push(v));
  if (tooLong(master.summary, text)) p.push(`summary is ${text.length} characters, the original ${master.summary.length}`);
  return [...new Set(p)];
}

/**
 * Splits a job's cvRewrite into the parts that are safe to use and the parts that are not.
 * Returns { accepted: { summary?, bullets: [] }, rejected: [{ what, problems }], jdPoints }.
 */
function vetRewrite(master, rewrite, profile, description = '') {
  const out = { accepted: { bullets: [], keySkills: [] }, rejected: [], jdPoints: [] };
  if (!rewrite || typeof rewrite !== 'object') return out;
  const desc = flat(description);
  out.jdPoints = (Array.isArray(rewrite.jdPoints) ? rewrite.jdPoints : []).filter((x) => x && x.point)
    .map((x) => ({ ...x, point: String(x.point).trim(), exact: desc.includes(flat(x.point)) }));
  out.accepted.keySkills = vetKeySkills(rewrite.keySkills, out, profile, description);

  if (rewrite.summary) {
    const problems = summaryProblems(master, String(rewrite.summary), profile);
    if (problems.length) out.rejected.push({ what: 'summary', problems });
    else out.accepted.summary = String(rewrite.summary).trim();
  }

  const used = new Set();
  (Array.isArray(rewrite.bullets) ? rewrite.bullets : []).forEach((b, i) => {
    const what = `bullet ${i + 1}${b && b.from ? ` ("${String(b.from).slice(0, 60)}...")` : ''}`;
    const role = b && Number.isInteger(b.role) ? master.experience[b.role] : null;
    if (!role) { out.rejected.push({ what, problems: [`role ${b && b.role} does not exist in the CV`] }); return; }
    if (!role.bullets.includes(b.from)) { out.rejected.push({ what, problems: [`"from" is not an exact bullet of ${role.title} at ${role.company}`] }); return; }
    const key = `${b.role}|${b.from}`;
    if (used.has(key)) { out.rejected.push({ what, problems: ['the same original bullet is rewritten twice'] }); return; }
    const text = String(b.text || '').replace(/\s+/g, ' ').trim();
    const problems = bulletProblems(role, b.from, text, profile);
    if (problems.length) { out.rejected.push({ what, problems }); return; }
    used.add(key);
    out.accepted.bullets.push({ role: b.role, from: b.from, text });
  });
  return out;
}

const flat = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Exact JD phrases for the Key Skills line. Refused ones go to out.rejected. */
function vetKeySkills(list, out, profile, description) {
  if (!Array.isArray(list)) return [];
  const { safePhrase, jobKeywords } = require('./keywords');
  const { profileText } = require('../scoring/score');
  const corpus = profileText(profile);
  const desc = flat(description);
  const unsupported = new Set(jobKeywords(description, corpus).unsupported.map(flat));
  const gaps = new Set(out.jdPoints.filter((p) => !p.coveredBy).map((p) => flat(p.point)));
  const seen = new Set();
  return list.map((p) => String(p || '').replace(/\s+/g, ' ').trim()).filter((p) => {
    const problems = [];
    if (!p) return false;
    if (!desc.includes(flat(p))) problems.push('is not word-for-word text from the job description');
    if (/,/.test(p)) problems.push('contains a comma (give one skill per entry)');
    if (/\d/.test(p)) problems.push('contains a number');
    if (p.length > 60) problems.push('is longer than 60 characters (use the short skill phrase)');
    if (!safePhrase(p, corpus)) problems.push('names a technology that is not in the profile');
    if (unsupported.has(flat(p)) || gaps.has(flat(p))) problems.push('is a gap: the profile does not show it');
    if (seen.has(flat(p))) return false;
    if (problems.length) { out.rejected.push({ what: `key skill "${p}"`, problems }); return false; }
    seen.add(flat(p));
    return true;
  });
}

/**
 * Which covered JD points the CV says word for word. Target: all of them.
 * Returns { total, present: [point], missing: [point], notExact: [point] (point is not verbatim JD text) }.
 */
function exactCoverage(cv, vetted) {
  const { cvText } = require('./keywords');
  const text = flat(cvText(cv));
  const covered = (vetted.jdPoints || []).filter((p) => p.coveredBy);
  const present = covered.filter((p) => text.includes(flat(p.point))).map((p) => p.point);
  return {
    total: covered.length,
    present,
    missing: covered.filter((p) => !present.includes(p.point)).map((p) => p.point),
    notExact: covered.filter((p) => !p.exact).map((p) => p.point),
  };
}

/** The master CV with the accepted rewrites applied in place (same roles, same number of bullets). */
function applyRewrite(master, accepted) {
  const cv = JSON.parse(JSON.stringify(master));
  if (!accepted) return cv;
  if (accepted.summary) cv.summary = accepted.summary;
  (accepted.bullets || []).forEach(({ role, from, text }) => {
    const bullets = cv.experience[role].bullets;
    bullets[bullets.indexOf(from)] = text;
  });
  return cv;
}

/** The master CV as the job's vetted rewrite changes it. Used by tailoring and by the faithfulness check alike. */
function rewrittenMaster(master, job, profile) {
  if (!job || !job.cvRewrite || !profile) return { cv: master, vetted: vetRewrite(master, null, profile) };
  const vetted = vetRewrite(master, job.cvRewrite, profile, job.description);
  return { cv: applyRewrite(master, vetted.accepted), vetted };
}

// A description shorter than this, or one that says it was not read, is an alert snippet or title-only listing:
// there is no job wording to match, so the CV cannot be tailored to it (user, 2026-12-13).
const MIN_FULL_DESCRIPTION = 600;
const NOT_READ = /description (?:was )?not read|full description not read/i;

/** Whether the CV was tailored to the job description in its own words.
 * 'rewritten': a cvRewrite exists. 'jd-not-read': only a snippet (blocked page, alert email).
 * 'no-rewrite': the full description is there but no rewrite was written yet. */
function jdStatus(job) {
  if (job && job.cvRewrite) return 'rewritten';
  const d = String((job && job.description) || '');
  if (NOT_READ.test(d) || d.trim().length < MIN_FULL_DESCRIPTION) return 'jd-not-read';
  return 'no-rewrite';
}

module.exports = { vetRewrite, applyRewrite, rewrittenMaster, exactCoverage, bulletProblems, jdStatus, LEADERSHIP };
