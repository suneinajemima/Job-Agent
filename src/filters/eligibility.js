'use strict';

/**
 * Eligibility filter: decides whether a job is worth considering at all.
 * Result: { result: 'pass' | 'reject' | 'uncertain', reasons: string[] }
 *
 * Job shape (normalised by each discovery adapter):
 *   { id, source, url, title, company, description, location, remoteBoard, postedAt, salaryText }
 *   - remoteBoard: true when the source only lists remote jobs (e.g. a remote job board)
 *   - postedAt: ISO date string, optional
 */

const INCLUDE = [
  /\bworldwide\b/, /\bworld[\s-]?wide\b/, /\bglobal(ly)?[\s-]+remote\b/, /\bremote[\s,\-–(]*global(ly)?\b/,
  /\banywhere\b/, /\bwork from anywhere\b/, /\buae\b/, /\bunited arab emirates\b/, /\bdubai\b/,
  /\babu dhabi\b/, /\bmena\b/, /\bmiddle east\b/, /\bgcc\b/,
];

const UNSURE_REGION = [/\bemea\b/, /\bapac\b/, /\basia\b/, /\bgmt\b/, /\butc\b/, /\btime ?zone/];

const REGION_WORDS = [
  'united states', 'usa', 'u.s.', 'us', 'north america', 'canada', 'uk', 'united kingdom',
  'europe', 'eu', 'germany', 'france', 'spain', 'portugal', 'poland', 'netherlands',
  'ireland', 'italy', 'sweden', 'romania', 'australia', 'new zealand', 'latam',
  'latin america', 'brazil', 'mexico', 'argentina', 'india', 'singapore', 'philippines',
  'pakistan', 'nigeria', 'kenya', 'south africa', 'turkey', 'israel', 'japan',
];
const REGION_ALT = REGION_WORDS.map((w) => w.replace(/\./g, '\\.')).join('|');

const RESTRICTIONS = [
  new RegExp(`\\b(${REGION_ALT})[\\s-]*(only|based only|residents? only|citizens? only)\\b`),
  new RegExp(`\\bmust\\s+(be\\s+)?(located|based|reside|resident|live|living)\\s+(in|within)\\s+(the\\s+)?(${REGION_ALT})\\b`),
  new RegExp(`\\b(authori[sz]ed|eligible|legally entitled)\\s+to\\s+work\\s+(in|within)\\s+(the\\s+)?(${REGION_ALT})\\b`),
  new RegExp(`\\b(${REGION_ALT})\\s+(residents?|citizens?|work authori[sz]ation)\\s+(required|only)\\b`),
  new RegExp(`\\bonly\\s+(considering|accepting|hiring)\\s+(candidates\\s+)?(from|in|based in)\\s+(the\\s+)?(${REGION_ALT})\\b`),
];

// "remote - US", "remote in Europe", "anywhere in the US" are regional, not worldwide.
RESTRICTIONS.push(new RegExp(`\\bremote\\s*[(,\\-–]*\\s*(in|within)?\\s*(the\\s+)?(${REGION_ALT})\\b`));
const ANYWHERE_IN_REGION = new RegExp(`\\banywhere\\s+(in|within)\\s+(the\\s+)?(${REGION_ALT})\\b`, 'g');
RESTRICTIONS.push(new RegExp(`\\banywhere\\s+(in|within)\\s+(the\\s+)?(${REGION_ALT})\\b`));

const ONSITE = [/\bhybrid\b/, /\bon[\s-]?site\b/, /\bin[\s-]?office\b/, /\boffice[\s-]based\b/, /\bdays? (a|per) week in (the )?office\b/];
const NEGATED_ONSITE = /\b(no|not|without|never)\s+(a\s+)?(hybrid|on[\s-]?site|in[\s-]?office|office)\b/g;
const REMOTE_SIGNAL = [/\bremote\b/, /\bwork from home\b/, /\bhome[\s-]based\b/, /\bwfh\b/, /\bfully distributed\b/, /\bdistributed team\b/, /\banywhere\b/];

const { checkTestingRole } = require('./role');

const TITLE_MATCH = [
  /\bqa\b/, /\bq\.a\.\b/, /\bquality (assurance|engineer|analyst|professional|engineering)\b/,
  /\btest(er|ers|ing)?\b/, /\bsdet\b/, /\bautomation (engineer|tester|qa|specialist|developer)\b/,
  // AI-era QA titles that match the profile (GenAI testing, LLM evaluation, DeepEval)
  /\b(llm|ai|genai|gen ai|model|agent)\s+(evaluation|evaluations|evals?|evaluator|quality|reliability engineer)\b/,
  /\bevaluation (engineer|specialist|analyst)\b/, /\bquality (specialist|lead|automation)\b/,
];
const TITLE_EXCLUDE = [/\bintern(ship)?\b/, /\btrainee\b/, /\bapprentice\b/];

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const any = (patterns, text) => patterns.some((p) => p.test(text));

// On a company board a location of just "Global" means open worldwide.
const GLOBAL_ONLY = /^\s*(global|globally|international)\s*$/;

function checkRemote(job, text, reasons) {
  const cleaned = text.replace(NEGATED_ONSITE, ' ');
  if (any(ONSITE, cleaned)) {
    reasons.push('reject: posting mentions hybrid or on-site work');
    return 'reject';
  }
  if ((job.locationIsList || job.source === 'companies') && job.location && !any(REMOTE_SIGNAL, norm(job.location)) && !any(INCLUDE, norm(job.location))
    && !GLOBAL_ONLY.test(norm(job.location))) {
    reasons.push('reject: posting mentions hybrid or on-site work (careers page lists an office location only)');
    return 'reject';
  }
  if (job.remoteBoard || any(REMOTE_SIGNAL, cleaned)) return 'pass';
  reasons.push('reject: no sign that the job is remote');
  return 'reject';
}

const UAE_NAMES = /\b(uae|united arab emirates|dubai|abu dhabi)\b/i;

// Company career boards give a structured list of places ("Remote; Hungary", "Noida, Delhi NCR").
// There the location decides: worldwide / anywhere / UAE passes, a broad region is uncertain, any other
// place means the job is limited to it.
const REMOTE_WORDS = /\b(fully\s+)?(remote|home[\s-]based|work from home|wfh)\b/g;
const BROAD_REGION = /\b(emea|apac|asia|middle east and africa|europe, middle east)\b/;

function checkListedLocation(job, reasons) {
  const parts = String(job.location || '').split(/;|\|/).map((p) => norm(p).replace(REMOTE_WORDS, ' ').replace(/[\s,()\-–]+/g, ' ').trim()).filter(Boolean);
  if (!parts.length) {
    reasons.push('uncertain: no location or eligibility statement found');
    return 'uncertain';
  }
  if (parts.some((p) => any(INCLUDE, p) || GLOBAL_ONLY.test(p))) return 'pass';
  if (parts.some((p) => BROAD_REGION.test(p))) {
    reasons.push('uncertain: broad region (EMEA, APAC, timezone) without a clear UAE or worldwide statement');
    return 'uncertain';
  }
  reasons.push(`reject: hiring appears restricted to regions that exclude the UAE (listed locations: ${job.location})`);
  return 'reject';
}

// "open to candidates in select countries ... Argentina, Brazil, ..." limits the job even when the
// location field says Global or Worldwide.
const COUNTRY_LIST = /\b(select|selected|following|specific|certain|these|eligible|approved)\s+countries\b|\bcountries\s+(we are|we're)\s+(considering|hiring in|hiring from)\b/;

function checkRegion(job, text, reasons) {
  if (COUNTRY_LIST.test(text) && !UAE_NAMES.test(text)) {
    reasons.push('reject: hiring appears restricted to regions that exclude the UAE (the posting lists eligible countries without the UAE)');
    return 'reject';
  }
  // Sources such as Himalayas give an exact list of allowed countries; trust it over free text.
  if (Array.isArray(job.allowedCountries) && job.allowedCountries.length) {
    if (job.allowedCountries.some((c) => UAE_NAMES.test(String(c)))) return 'pass';
    reasons.push('reject: hiring appears restricted to regions that exclude the UAE (allowed-country list has no UAE)');
    return 'reject';
  }
  if (job.locationIsList || job.source === 'companies') return checkListedLocation(job, reasons);
  const location = norm(job.location);
  const includeText = text.replace(ANYWHERE_IN_REGION, ' ');
  const included = any(INCLUDE, includeText);
  const restricted = any(RESTRICTIONS, text);
  const locationRestricted = location !== '' && !any(INCLUDE, location)
    && new RegExp(`\\b(${REGION_ALT})\\b`).test(location);

  if (restricted && included) {
    reasons.push('uncertain: posting mentions both a worldwide/UAE-friendly term and a region restriction');
    return 'uncertain';
  }
  if (restricted || (locationRestricted && !included)) {
    reasons.push('reject: hiring appears restricted to regions that exclude the UAE');
    return 'reject';
  }
  if (included) return 'pass';
  if (any(UNSURE_REGION, text)) {
    reasons.push('uncertain: broad region (EMEA, APAC, timezone) without a clear UAE or worldwide statement');
    return 'uncertain';
  }
  reasons.push('uncertain: no location or eligibility statement found');
  return 'uncertain';
}

// Extra regions the user chose to try even though they exclude the UAE (config/rules.json
// eligibility.regionPass, e.g. "India"). The defaults there are already handled by INCLUDE.
const DEFAULT_PASS = new Set(['worldwide', 'anywhere', 'uae', 'mena']);
const extraRegions = (rules) => ((rules && rules.eligibility && rules.eligibility.regionPass) || [])
  .map(norm).filter((r) => r && !DEFAULT_PASS.has(r));

function acceptedExtraRegion(job, text, rules) {
  const location = norm(job.location);
  const countries = (job.allowedCountries || []).map(norm);
  return extraRegions(rules).find((r) => {
    const word = new RegExp(`\\b${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    if (word.test(location) || countries.some((c) => word.test(c))) return true;
    // "India only", "based in India", "authorized to work in India", "countries ... India"
    return new RegExp([
      `\\b${r}[\\s-]*(only|based|residents?|citizens?)\\b`,
      `\\b(based|located|locate|reside|residing|resident|residents|live|living|candidates|applicants|hiring|work)\\s+(in|within|from)\\s+(the\\s+)?${r}\\b`,
      `\\bremote\\s*[(,\\-–]*\\s*(in\\s+)?${r}\\b`,
      `\\bcountries\\b[^.]{0,200}\\b${r}\\b`,
    ].join('|')).test(text);
  }) || null;
}

/** Region check, then the user's extra regions: a job limited to one of them passes with a note. */
function checkRegionWithExtras(job, text, reasons, rules) {
  const own = [];
  const outcome = checkRegion(job, text, own);
  if (outcome === 'reject' || outcome === 'uncertain') {
    const region = acceptedExtraRegion(job, text, rules);
    if (region && own.every((r) => /restricted to regions|broad region|no location|both a worldwide/.test(r))) {
      reasons.push(`note: limited to ${region.replace(/\b\w/g, (c) => c.toUpperCase())}, which you chose to try. You are UAE-based, so check whether they accept candidates outside ${region.replace(/\b\w/g, (c) => c.toUpperCase())}.`);
      return 'pass';
    }
  }
  reasons.push(...own);
  return outcome;
}

/** True when a title looks like a QA / testing / automation role (and is not an internship). */
function isQaTitle(title) {
  const t = norm(title);
  return !any(TITLE_EXCLUDE, t) && any(TITLE_MATCH, t);
}

function checkTitle(job, reasons) {
  const title = norm(job.title);
  if (any(TITLE_EXCLUDE, title)) {
    reasons.push('reject: internship or trainee role');
    return 'reject';
  }
  if (any(TITLE_MATCH, title)) return 'pass';
  reasons.push('reject: title does not match QA, testing or automation roles');
  return 'reject';
}

function checkFreshness(job, rules, now, reasons) {
  const maxAge = rules && rules.eligibility && rules.eligibility.maxAgeDays;
  if (!maxAge || !job.postedAt) return 'pass';
  const posted = new Date(job.postedAt).getTime();
  if (Number.isNaN(posted)) return 'pass';
  const ageDays = (now.getTime() - posted) / 86400000;
  if (ageDays > maxAge) {
    reasons.push(`reject: posted ${Math.floor(ageDays)} days ago (limit ${maxAge})`);
    return 'reject';
  }
  return 'pass';
}

/**
 * Salary is deliberately NOT used to reject in this version: most postings omit pay and the
 * candidate's floor is in LPA (INR). A conversion rule is needed before it can be applied.
 */
function evaluateJob(job, rules = {}, now = new Date()) {
  const reasons = [];
  const text = norm(`${job.title} ${job.location} ${job.description}`);
  const outcomes = [
    checkTitle(job, reasons),
    checkTestingRole(job, reasons),
    checkRemote(job, text, reasons),
    checkRegionWithExtras(job, text, reasons, rules),
    checkFreshness(job, rules, now, reasons),
  ];
  let result = 'pass';
  if (outcomes.includes('reject')) result = 'reject';
  else if (outcomes.includes('uncertain')) result = 'uncertain';
  return { result, reasons };
}

module.exports = { evaluateJob, isQaTitle };
