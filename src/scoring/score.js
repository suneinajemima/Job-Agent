'use strict';
const { CONCEPTS } = require('./concepts');

const OPTIONAL = /\b(plus|preferred|nice to have|advantage|advantageous|desirable|bonus)\b/i;
const EXAMPLES = /\b(one or more|e\.g\.|i\.e\.|such as|for example|etc\.)/i;

/** One searchable string with everything the profile claims. */
function profileText(profile) {
  return JSON.stringify([profile.summary, profile.skills, profile.experience, profile.certifications, profile.achievements]);
}

/** Months of experience covered by the profile's roles (earliest start to latest end). */
function profileYears(profile) {
  const ym = (s) => { const [y, m] = s.split('-').map(Number); return y * 12 + m; };
  const starts = profile.experience.map((e) => ym(e.start));
  const ends = profile.experience.map((e) => ym(e.end));
  return (Math.max(...ends) - Math.min(...starts)) / 12;
}

/** Which concepts the job mentions, with a weight (1 required, 0.5 optional or given only as examples). */
function jobConcepts(description) {
  const found = new Map();
  String(description).split(/\n+/).forEach((line) => {
    CONCEPTS.forEach((c) => {
      if (!c.jd.test(line)) return;
      const w = OPTIONAL.test(line) || EXAMPLES.test(line) ? 0.5 : 1;
      found.set(c.id, Math.max(found.get(c.id) || 0, w));
    });
  });
  return found;
}

function requiredYears(description) {
  const nums = [...String(description).matchAll(/(\d+)\+?\s*years?/gi)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : 0;
}

function scoreJob(job, profile) {
  const text = profileText(profile);
  const wanted = jobConcepts(job.description);
  const matched = [];
  const missing = [];
  let have = 0;
  let total = 0;
  CONCEPTS.forEach((c) => {
    if (!wanted.has(c.id)) return;
    const weight = wanted.get(c.id);
    total += weight;
    if (c.have.test(text)) { have += weight; matched.push({ id: c.id, label: c.label, weight }); }
    else missing.push({ id: c.id, label: c.label, weight });
  });
  const coverage = total ? have / total : 0;
  const years = profileYears(profile);
  const need = requiredYears(job.description);
  const yearsFit = need ? Math.min(1, years / need) : 1;
  const score = Math.round(100 * (0.85 * coverage + 0.15 * yearsFit));
  return { score, matched, missing, years: { have: years, need }, wanted };
}

module.exports = { scoreJob, jobConcepts, profileText, profileYears, requiredYears };
