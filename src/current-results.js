'use strict';
// Re-filters the newest saved jobs (output/raw-*.json) with the current rules, so a report or a tailoring
// run never relies on an older filter's verdicts. Falls back to output/discovery-*.json if no raw file exists.
const fs = require('node:fs');
const path = require('node:path');
const { loadRules } = require('./config/load');
const { evaluateAll } = require('./report');

function latest(dir, re) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)).sort() : [];
  return files.length ? path.join(dir, files[files.length - 1]) : null;
}

/** { pass: [job + reasons], uncertain: [...] } using today's rules. */
function currentResults(root, { rules, now = new Date() } = {}) {
  const out = path.join(root, 'output');
  const raw = latest(out, /^raw-.*\.json$/);
  if (raw) {
    const { buckets } = evaluateAll(JSON.parse(fs.readFileSync(raw, 'utf8')), rules || (fs.existsSync(path.join(root, 'config', 'rules.json')) ? loadRules(path.join(root, 'config', 'rules.json')) : {}), now);
    const flat = ({ job, reasons }) => ({ ...job, reasons });
    return { pass: buckets.pass.map(flat), uncertain: buckets.uncertain.map(flat) };
  }
  const disc = latest(out, /^discovery-.*\.json$/);
  return disc ? JSON.parse(fs.readFileSync(disc, 'utf8')) : { pass: [], uncertain: [] };
}

module.exports = { currentResults };
