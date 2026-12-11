'use strict';
// Is this job really a SOFTWARE TESTING role? The title filter lets through anything with "QA",
// "quality" or "test" in it, which also catches manufacturing quality engineers, call-centre QA,
// penetration testers and data annotators. This check reads the job description itself.
//
// Result: 'pass' | 'reject'. Short descriptions (alert snippets, title-only listings) cannot be judged
// and pass; Claude reads the full page and can still mark the job with roleCheck.testing = false.

// Titles that contain "test"/"quality" but are not software testing.
const NON_SOFTWARE_TITLE = [
  /\bpenetration\b/, /\bpen[\s-]?test/, /\bethical hack/, /\bred team/, /\ba\s*\/\s*b test/,
  /\b(drug|lab|laboratory|clinical|medical|food|water|soil|material|materials|hardware|pcb|electrical|mechanical|ndt|vehicle|flight|road|driving) (test|tester|testing|quality)\b/,
  /\btest (driver|pilot|technician)\b/, /\bquality (inspector|control inspector|technician|auditor)\b/,
  /\bsupplier quality\b/, /\bmanufacturing quality\b/, /\bcall (quality|centre|center)\b/,
  /\bdata (annotat|label)/, /\b(ai|llm) (trainer|tutor|annotator)\b/,
];

// Software testing evidence in the description. Each pattern counts once.
const SOFTWARE_TESTING = [
  /\btest (cases?|plans?|scripts?|scenarios?|suites?|automation|strateg(y|ies)|coverage|execution|frameworks?|data|results)\b/,
  /\b(automation|automated) (tests?|testing|frameworks?|scripts?|suites?)\b/,
  /\b(selenium|playwright|cypress|appium|webdriver|webdriverio|testng|junit|pytest|jest|mocha|postman|rest ?assured|jmeter|k6|gatling|cucumber|tosca|soap ?ui|ready ?api|testrail|zephyr|xray|browserstack|deepeval)\b/,
  /\b(regression|smoke|sanity|functional|integration|end[\s-]to[\s-]end|e2e|exploratory|manual|api|ui|performance|load|usability|compatibility|accessibility|mobile|uat|acceptance) (testing|tests)\b/,
  /\b(bugs?|defects?) (tracking|reports?|reporting|triage|life ?cycle|management)\b|\b(report|log|reproduce|file) (bugs|defects|issues)\b/,
  /\bsdet\b/, /\bsoftware (testing|quality|test)\b/, /\bqa (engineers?|team|process(es)?|automation|testing|analyst)\b/,
  /\b(ci\s*\/\s*cd|continuous (integration|testing))\b/,
  /\b(web|mobile|saas|software) (applications?|apps?|products?|platforms?)\b/,
  /\b(llm|model|ai|genai) (evaluation|evals?|outputs?|testing|quality)\b|\bevaluation (pipelines?|frameworks?|metrics)\b/,
  /\b(sdlc|stlc|jira|agile|scrum)\b/,
];

// Evidence of a non-software quality or testing job.
const NON_SOFTWARE = [
  /\bmanufactur(ing|er)\b/, /\bproduction line\b/, /\bshop floor\b/, /\bsupplier quality\b/,
  /\biso\s?(9001|13485|17025|14001)\b/, /\biatf\s?16949\b/, /\bgmp\b|\bgood manufacturing practice/, /\bcapa\b/,
  /\b21 cfr\b/, /\bhaccp\b/, /\bfood safety\b/, /\bppap\b/, /\bapqp\b/, /\bcmm\b/, /\bmetrology\b/,
  /\bnon[\s-]?destructive testing\b|\bndt\b/, /\bweld(ing|s)?\b/, /\bmachin(ing|ed parts)\b/, /\bcalibration\b/,
  /\bconstruction site\b/, /\bcivil engineering\b/, /\bpharmaceutical\b/, /\blaboratory testing\b/,
  /\bincoming inspection\b/, /\bquality inspection\b/, /\bblueprints?\b/, /\bgd&t\b/,
  /\bcall (monitoring|recordings?|quality)\b/, /\bcustomer (calls|interactions) (for|to) quality\b/, /\bcontact cent(er|re)\b/,
  /\bpenetration testing\b|\bpen ?test(ing)?\b/, /\bvulnerability assessments?\b/,
  /\bdata (annotation|labell?ing)\b/, /\b(annotate|label) (data|images|text)\b/,
  /\b(rf|radio frequency|antennas?|p25|lmr)\b/, /\bcoverage test(ing|s)?\b/, /\bdrive tests?\b/,
  /\bcurriculum\b/, /\binstructional design\b/, /\blearning assets\b/, /\bcourse (development|content|exercises)\b/,
];

const MIN_JUDGED_LENGTH = 400;

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const count = (patterns, text) => patterns.filter((p) => p.test(text)).length;

/** Decides whether the job is a software testing / QA role. Adds a reason when it is not. */
function checkTestingRole(job, reasons) {
  if (job.roleCheck && job.roleCheck.testing === false) {
    reasons.push(`reject: not a software testing role (${job.roleCheck.reason || 'checked by reading the job description'})`);
    return 'reject';
  }
  const title = norm(job.title);
  if (NON_SOFTWARE_TITLE.some((p) => p.test(title))) {
    reasons.push('reject: not a software testing role (title is security, hardware, lab, call-centre or data-labelling work)');
    return 'reject';
  }
  const desc = norm(job.description);
  if (desc.length < MIN_JUDGED_LENGTH) return 'pass';
  const soft = count(SOFTWARE_TESTING, desc);
  const other = count(NON_SOFTWARE, desc);
  if (other >= 2 && other > soft) {
    reasons.push('reject: not a software testing role (the description is about manufacturing, lab, call-centre or other non-software quality work)');
    return 'reject';
  }
  if (soft === 0) {
    reasons.push('reject: not a software testing role (the description never mentions software testing work)');
    return 'reject';
  }
  return 'pass';
}

module.exports = { checkTestingRole, MIN_JUDGED_LENGTH };
