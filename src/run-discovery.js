'use strict';
// Usage: node src/run-discovery.js
// Fetches jobs from the enabled sources, filters them for eligibility, and writes
//   output/raw-<date>.json        every job fetched (lets you re-filter later without new requests)
//   output/discovery-<date>.json  the filtered results
const fs = require('node:fs');
const path = require('node:path');
const { loadProfile, loadRules, isPaused } = require('./config/load');
const { discover } = require('./discovery');
const { RateLimiter, realClock } = require('./discovery/rate-limit');
const { makeFetchJson, makeFetchText } = require('./discovery/http');
const { evaluateAll, printSummary } = require('./report');

async function main() {
  const root = path.resolve(__dirname, '..');
  const rules = loadRules();
  if (isPaused(rules)) {
    console.log('Kill switch is on (config/rules.json safety.killSwitch). Nothing was fetched.');
    return;
  }
  loadProfile(); // validates the profile before anything runs
  const sourcesConfig = JSON.parse(fs.readFileSync(path.join(root, 'config', 'sources.json'), 'utf8'));
  // Company career boards are listed in their own file so the user can add companies easily.
  for (const cfg of Object.values(sourcesConfig.sources)) {
    if (cfg.enabled && cfg.boardsFile) {
      cfg.queries = JSON.parse(fs.readFileSync(path.join(root, cfg.boardsFile), 'utf8')).companies.filter((c) => c.enabled !== false);
    }
  }
  fs.mkdirSync(path.join(root, 'output'), { recursive: true });

  const limiter = new RateLimiter({ file: path.join(root, 'data', 'rate-state.json'), clock: realClock });
  const ua = 'job-agent/0.1 (personal job-search tool)';
  const { jobs, skipped, errors } = await discover({
    sourcesConfig, fetchJson: makeFetchJson(ua), fetchText: makeFetchText(ua), limiter, clock: realClock,
  });

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  fs.writeFileSync(path.join(root, 'output', `raw-${day}.json`), JSON.stringify(jobs, null, 2));

  const { buckets, summary } = evaluateAll(jobs, rules, now);
  const counts = { fetched: jobs.length, pass: buckets.pass.length, uncertain: buckets.uncertain.length, reject: buckets.reject.length };
  const slim = ({ job, reasons }) => ({ ...job, description: job.description.slice(0, 800), reasons });
  const out = {
    generatedAt: now.toISOString(),
    counts,
    summary,
    sourceCredit: 'Jobs from Remotive (https://remotive.com), Remote OK (https://remoteok.com), Jobicy (https://jobicy.com), Himalayas (https://himalayas.app), We Work Remotely (https://weworkremotely.com) and company careers pages. Each job links back to its source URL; apply there.',
    pass: buckets.pass.map(slim),
    uncertain: buckets.uncertain.map(slim),
    rejected: buckets.reject.map(({ job, reasons }) => ({ id: job.id, title: job.title, company: job.company, location: job.location, url: job.url, reasons })),
    skipped,
    errors,
  };
  const file = path.join(root, 'output', `discovery-${day}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 2));

  printSummary(counts, summary);
  if (skipped.length) skipped.forEach((s) => console.log(`Skipped ${s.source}${s.query === 'all' ? '' : ` ${JSON.stringify(s.query)}`}: ${s.reason}`));
  if (errors.length) console.log(`Errors: ${errors.map((e) => `${e.source}: ${e.error}`).join('; ')}`);
  console.log(`Wrote ${file}`);
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
