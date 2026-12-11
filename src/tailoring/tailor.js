'use strict';
const { CONCEPTS } = require('../scoring/concepts');

/** Relevance of a piece of CV text to the job: sum of weights of job concepts the text gives evidence for. */
function relevance(text, wanted) {
  // Lines about MCP servers mention Jira, GitHub and APIs only in passing; ignore them unless the job asks for MCP.
  if (/\bmcp\b/i.test(text) && !wanted.has('mcp')) return 0;
  let r = 0;
  CONCEPTS.forEach((c) => { if (wanted.has(c.id) && c.have.test(text)) r += wanted.get(c.id); });
  return r;
}

const stableSortDesc = (items, key) =>
  items.map((v, i) => ({ v, i, k: key(v) })).sort((a, b) => b.k - a.k || a.i - b.i).map((x) => x.v);

/** Splits "a, b (c, d), e" on top-level commas only. */
function splitItems(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const KEY_SKILLS_LABEL = 'Key Skills';
const HEADLINE_SEP = ' — ';

/**
 * Reorders skill lines, items inside each line, and bullets inside each role, most relevant first.
 * With a job that carries a vetted cvRewrite, the summary and bullets use the job's language first
 * (src/tailoring/rewrite.js); numbers, technologies per role, dates and layout are untouched.
 * With { job, profile } it also targets the job for ATS screening:
 *   - headline: the job's exact title, then the master headline keywords (reordered);
 *   - a "Key Skills" line first, with the job's own wording for skills the profile already proves
 *     and the CV does not yet say word for word.
 * Past job titles, employers, dates and numbers are never changed.
 */
function tailorCv(master, wanted, { job = null, profile = null } = {}) {
  // JD-aligned rewording (job.cvRewrite), vetted bullet by bullet; rejected rewrites keep the original wording.
  const { rewrittenMaster } = require('./rewrite');
  const { cv: base, vetted } = rewrittenMaster(master, job, profile);
  const cv = tailorOrder(base, wanted);
  if (!job) return cv;
  const { jobKeywords, cvText, cleanTitle, word } = require('./keywords');
  const { profileText } = require('../scoring/score');

  const title = cleanTitle(job.title);
  if (title) {
    const tokens = master.headline.split(HEADLINE_SEP).slice(1);
    const sorted = stableSortDesc(tokens, (t) => relevance(t, wanted));
    cv.headline = [title, ...sorted].join(HEADLINE_SEP);
  }
  if (profile) {
    const already = cvText(cv);
    // Job wording the CV does not say yet: detected keywords, then Claude's vetted exact JD phrases (cvRewrite.keySkills).
    const add = [];
    [...jobKeywords(job.description, profileText(profile)).supported, ...vetted.accepted.keySkills].forEach((k) => {
      if (!word(k).test(already) && !add.some((a) => a.toLowerCase() === k.toLowerCase())) add.push(k);
    });
    if (add.length) cv.skills.unshift({ label: KEY_SKILLS_LABEL, text: `: ${add.join(', ')}` });
  }
  return cv;
}

function tailorOrder(master, wanted) {
  const cv = JSON.parse(JSON.stringify(master));

  cv.skills = cv.skills.map((s) => {
    const prefix = s.text.startsWith(': ') ? ': ' : ':';
    const items = splitItems(s.text.slice(prefix.length));
    const sorted = stableSortDesc(items, (it) => relevance(it, wanted));
    return { label: s.label, text: prefix + sorted.join(', ') };
  });
  cv.skills = stableSortDesc(cv.skills, (s) => relevance(s.label + s.text, wanted));

  cv.experience = cv.experience.map((job) => ({
    ...job,
    bullets: stableSortDesc(job.bullets, (b) => relevance(b, wanted)),
  }));
  return cv;
}

module.exports = { tailorCv, relevance, splitItems, KEY_SKILLS_LABEL, HEADLINE_SEP };
