'use strict';
// Usage: node src/check-job.js data/jobs/<job>.json
// Runs the eligibility filter (remote only, UAE-eligible, QA title, not an internship) on one job that came
// from web search, a pasted description or a page the user opened. Offline: no requests are made.
const fs = require('node:fs');
const path = require('node:path');
const { loadRules } = require('./config/load');
const { evaluateJob } = require('./filters/eligibility');

function checkJobFile(file, rules = loadRules(), now = new Date()) {
  const job = JSON.parse(fs.readFileSync(file, 'utf8'));
  const missing = ['id', 'title', 'company', 'url', 'description'].filter((k) => !job[k]);
  if (missing.length) return { job, result: 'invalid', reasons: [`missing field(s): ${missing.join(', ')}`] };
  const { result, reasons } = evaluateJob({ remoteBoard: false, location: '', ...job }, rules, now);
  return { job, result, reasons };
}

if (require.main === module) {
  if (!process.argv[2]) { console.error('Usage: node src/check-job.js data/jobs/<job>.json'); process.exit(1); }
  const { job, result, reasons } = checkJobFile(path.resolve(process.argv[2]));
  console.log(`${job.title || '?'} at ${job.company || '?'}: ${result.toUpperCase()}`);
  reasons.forEach((r) => console.log(`  - ${r}`));
  if (result === 'reject' || result === 'invalid') process.exitCode = 2;
}

module.exports = { checkJobFile };
