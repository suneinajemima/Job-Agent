'use strict';
// Usage: node src/reevaluate.js [path-to-raw-file]
// Re-applies the eligibility filter to jobs already fetched (no internet, no site requests).
const fs = require('node:fs');
const path = require('node:path');
const { loadRules } = require('./config/load');
const { evaluateAll, printSummary } = require('./report');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'output');
const arg = process.argv[2];
const latestRaw = () => {
  const files = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => /^raw-.*\.json$/.test(f)).sort() : [];
  return files.length ? path.join(outDir, files[files.length - 1]) : null;
};
const rawFile = arg || latestRaw();
if (!rawFile || !fs.existsSync(rawFile)) {
  console.error('No raw file found. Run "npm run discover" first (it saves output/raw-<date>.json).');
  process.exit(1);
}
const jobs = JSON.parse(fs.readFileSync(rawFile, 'utf8'));
const { buckets, summary } = evaluateAll(jobs, loadRules(), new Date());
const counts = { fetched: jobs.length, pass: buckets.pass.length, uncertain: buckets.uncertain.length, reject: buckets.reject.length };
printSummary(counts, summary);
const file = path.join(outDir, 'reevaluated.json');
const slim = ({ job, reasons }) => ({ id: job.id, title: job.title, company: job.company, location: job.location, url: job.url, reasons });
fs.writeFileSync(file, JSON.stringify({ counts, summary, pass: buckets.pass.map(slim), uncertain: buckets.uncertain.map(slim), rejected: buckets.reject.map(slim) }, null, 2));
console.log(`Read ${rawFile}\nWrote ${file}`);
