'use strict';
const { evaluateJob } = require('./filters/eligibility');

const LABELS = [
  [/title does not match/, 'Title is not a QA / testing role'],
  [/internship or trainee/, 'Internship or trainee'],
  [/hybrid or on-site/, 'Hybrid or on-site wording'],
  [/no sign that the job is remote/, 'No sign the job is remote'],
  [/restricted to regions/, 'Restricted to regions that exclude the UAE'],
  [/both a worldwide/, 'Mixed signals (worldwide plus a restriction)'],
  [/broad region/, 'Broad region only (EMEA, APAC, timezone)'],
  [/no location or eligibility/, 'No location statement'],
  [/posted \d+ days ago/, 'Too old'],
];

const labelFor = (reason) => (LABELS.find(([re]) => re.test(reason)) || [null, reason])[1];

/** Runs the eligibility filter over every job and builds the buckets plus a human summary. */
function evaluateAll(jobs, rules, now = new Date()) {
  const buckets = { pass: [], uncertain: [], reject: [] };
  const bySource = {};
  const reasonCounts = {};
  const titleOkRejected = [];

  for (const job of jobs) {
    const { result, reasons } = evaluateJob(job, rules, now);
    buckets[result].push({ job, reasons });
    bySource[job.sourceName || job.source] = (bySource[job.sourceName || job.source] || 0) + 1;
    if (result === 'reject') {
      reasons.forEach((r) => { const l = labelFor(r); reasonCounts[l] = (reasonCounts[l] || 0) + 1; });
      if (!reasons.some((r) => /title does not match|internship/.test(r))) {
        titleOkRejected.push({ title: job.title, company: job.company, location: job.location, reasons });
      }
    }
  }
  return { buckets, summary: { bySource, reasonCounts, titleOkRejected } };
}

function printSummary(counts, summary) {
  console.log(`Fetched ${counts.fetched} | pass ${counts.pass} | uncertain ${counts.uncertain} | rejected ${counts.reject}`);
  console.log('By source: ' + (Object.entries(summary.bySource).map(([s, n]) => `${s} ${n}`).join(', ') || 'none'));
  const reasons = Object.entries(summary.reasonCounts).sort((a, b) => b[1] - a[1]);
  if (reasons.length) {
    console.log('Rejected because (a job can have more than one reason):');
    reasons.forEach(([label, n]) => console.log(`  ${String(n).padStart(4)}  ${label}`));
  }
  if (summary.titleOkRejected.length) {
    console.log(`QA-style titles that were still rejected (${summary.titleOkRejected.length}), first 10:`);
    summary.titleOkRejected.slice(0, 10).forEach((j) => console.log(`  - ${j.title} | ${j.company} | location "${j.location}" | ${j.reasons.join('; ')}`));
  }
}

module.exports = { evaluateAll, printSummary };
