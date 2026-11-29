'use strict';
// ATS keyword alignment. ATS search and ranking (Greenhouse, Lever, Workday, Naukri RMS...) favour the
// job description's exact wording, so the tailored CV repeats the job's own phrases in a "Key Skills" line.
// A phrase is only used when the profile already proves that skill (the `have` evidence); it is never a new claim.
const { CONCEPTS, TECH_TERMS } = require('../scoring/concepts');

const K = (jd, have) => ({ jd, have });

// Common JD phrasings beyond the scoring concepts. `have` must match the profile for the phrase to be used.
const EXTRA = [
  K(/\bend[- ]to[- ]end (testing|tests|automation)\b|\be2e (testing|tests)\b/gi, /\bplaywright\b/i),
  K(/\b(ui|web|browser|front[- ]end) (test )?automation\b/gi, /\bplaywright\b|\bselenium\b/i),
  K(/\bcross[- ]browser testing\b/gi, /\bcross[- ]browser\b/i),
  K(/\bweb (application|app) testing\b|\bweb services testing\b/gi, /\bplaywright\b|\bselenium\b/i),
  K(/\bsoftware testing\b/gi, /\bfunctional testing\b|\bregression testing\b/i),
  K(/\btest automation\b/gi, /\btest automation\b/i),
  K(/\bautomation testing\b/gi, /\bautomation testing\b/i),
  K(/\bqa automation\b/gi, /\bautomation\b/i),
  K(/\bpage object (model|pattern)\b|\bpom\b/gi, /\bpage object\b|\bpom\b/i),
  K(/\btest (cases?|scenarios?|scripts?|plans?|strategy|strategies|execution|coverage)\b/gi, /\btest (planning|execution|cases?)\b/i),
  K(/\b(defect|bug) (tracking|reporting|management|life ?cycle)\b/gi, /\bdefect\b/i),
  K(/\bsmoke (testing|tests)\b|\bsanity (testing|tests)\b/gi, /\bsmoke\b|\bsanity\b/i),
  K(/\bintegration testing\b/gi, /\bintegration testing\b/i),
  K(/\buat\b|\buser acceptance testing\b/gi, /\buat\b/i),
  K(/\bdatabase testing\b|\bdata (validation|verification)\b/gi, /\bdatabase testing\b|\bsql\b/i),
  K(/\brest(ful)? apis?\b|\bapi automation\b|\bweb services\b/gi, /\brest ?assured\b|\bpostman\b/i),
  K(/\bsdlc\b|\bstlc\b/gi, /\bsdlc\b|\bstlc\b/i),
  K(/\bkanban\b/gi, /\bkanban\b/i),
  K(/\bmaven\b/gi, /\bmaven\b/i),
  K(/\bgithub\b/gi, /\bgithub\b/i),
  K(/\bprompt engineering\b/gi, /\bprompt engineering\b/i),
  K(/\bagentic ai\b|\bai agents?\b/gi, /\bagentic ai\b|\bai agents?\b/i),
  K(/\bgen(erative)? ?ai\b/gi, /\bgenai\b|\bgenerative ai\b/i),
  K(/\bllm evaluation\b|\bdeepeval\b/gi, /\bllm evaluation\b|\bdeepeval\b/i),
  K(/\bsalesforce\b/gi, /\bsalesforce\b/i),
  K(/\be-?commerce\b/gi, /\be-?commerce\b/i),
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (term) => new RegExp(`(?<![A-Za-z0-9])${esc(term)}(?![A-Za-z0-9])`, 'i');
const global = (re) => new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);

/** Tidy a matched phrase: single spaces, trimmed. Case is kept as the job wrote it. */
const tidy = (s) => s.replace(/\s+/g, ' ').trim();

/** A phrase is safe when every technology name in it is also in the profile. */
function safePhrase(phrase, profileCorpus) {
  return TECH_TERMS.every((t) => !word(t).test(phrase) || word(t).test(profileCorpus));
}

/**
 * Job keywords (in the job's own wording) that the profile supports.
 * Returns { supported: [phrase], unsupported: [phrase] } with duplicates removed (case-insensitive).
 */
function jobKeywords(description, profileCorpus) {
  const text = String(description || '');
  const supported = new Map();
  const unsupported = new Map();
  const rules = [...CONCEPTS.map((c) => K(c.jd, c.have)), ...EXTRA];
  rules.forEach(({ jd, have }) => {
    const hasIt = have.test(profileCorpus);
    for (const m of text.matchAll(global(jd))) {
      const p = tidy(m[0]);
      const key = p.toLowerCase();
      if (hasIt && safePhrase(p, profileCorpus)) { if (!supported.has(key)) supported.set(key, p); }
      else if (!supported.has(key) && !unsupported.has(key)) unsupported.set(key, p);
    }
  });
  [...supported.keys()].forEach((k) => unsupported.delete(k));
  NOT_SKILLS.forEach((k) => { supported.delete(k); unsupported.delete(k); });
  // "RESTful" adds nothing when "RESTful APIs" is also there: keep the longer phrase only.
  const keep = (m) => [...m.entries()].filter(([k]) => ![...m.keys()].some((o) => o !== k && o.includes(k))).map(([, p]) => p);
  return { supported: keep(supported).map(capitalise), unsupported: keep(unsupported) };
}

// Matched by a scoring concept but not something to list as a skill.
const NOT_SKILLS = ['functional requirements', 'apis', 'api', 'rest', 'restful', 'cloud-based', 'cloud based'];

/** "test case" -> "Test case"; "iOS", "REST APIs" and other mixed-case words stay as written. */
const capitalise = (p) => (/^[a-z]/.test(p) && !/^[a-z]+[A-Z]/.test(p) ? p[0].toUpperCase() + p.slice(1) : p);

/** All visible text of a CV content object, for "does the CV already say this?" checks. */
function cvText(cv) {
  return JSON.stringify([cv.headline, cv.summary, cv.skills, cv.experience, cv.certifications, cv.achievements]);
}

/** Share of the job's supported keywords that appear word-for-word in the CV. */
function keywordCoverage(cv, keywords) {
  const text = cvText(cv);
  const present = keywords.filter((k) => word(k).test(text));
  return { present, missing: keywords.filter((k) => !present.includes(k)), total: keywords.length };
}

/** "Senior QA Engineer (Remote)" -> "Senior QA Engineer". Location and work-mode tails are dropped, nothing else. */
function cleanTitle(title) {
  return tidy(String(title || '')
    .replace(/\s*[([]\s*(remote|hybrid|on-?site|wfh|work from home|contract|full[- ]time)[^)\]]*[)\]]\s*$/i, '')
    .replace(/\s*[-–|(]\s*(multiple|several|\d+)\s+(positions?|postions?|openings?|roles?|vacanc(y|ies))\)?\s*$/i, '')
    .replace(/\s+[-–|]\s*(remote|hybrid|on-?site|wfh|work from home)\b.*$/i, ''));
}

module.exports = { jobKeywords, keywordCoverage, cvText, cleanTitle, safePhrase, word, EXTRA };
