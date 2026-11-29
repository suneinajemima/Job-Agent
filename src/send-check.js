'use strict';
// Usage:
//   node src/send-check.js check  <job-id> <email-address> [initial|followup]
//   node src/send-check.js record <job-id> <email-address> [initial|followup] [message-id]
// "check" prints SEND OK or NOT ALLOWED with reasons (exit code 2 when not allowed). It never sends.
// "record" appends the email to data/sent-log.json; run it only after the email was really sent.
const fs = require('node:fs');
const path = require('node:path');
const { loadRules } = require('./config/load');
const { canSendEmail, parseDraft, recordSent } = require('./sending/gate');

const root = path.resolve(__dirname, '..');
const logFile = path.join(root, 'data', 'sent-log.json');
const readLog = () => (fs.existsSync(logFile) ? JSON.parse(fs.readFileSync(logFile, 'utf8')) : []);
const draftName = (address) => `${String(address).toLowerCase().replace(/[^a-z0-9@._-]/g, '_')}.md`;

function packageState(dir) {
  const report = path.join(dir, 'report.md');
  return {
    exists: fs.existsSync(dir),
    blocked: fs.existsSync(path.join(dir, 'BLOCKED.md')),
    faithfulnessPassed: fs.existsSync(report) && /Faithfulness check: passed/.test(fs.readFileSync(report, 'utf8')),
  };
}

function check(jobId, address, kind = 'initial') {
  const job = JSON.parse(fs.readFileSync(path.join(root, 'data', 'jobs', `${jobId}.json`), 'utf8'));
  const dir = path.join(root, 'output', 'applications', jobId);
  const name = kind === 'followup' ? draftName(address).replace(/\.md$/, '.followup.md') : draftName(address);
  const draftFile = path.join(dir, 'emails', name);
  const draft = fs.existsSync(draftFile) ? parseDraft(fs.readFileSync(draftFile, 'utf8')) : { to: address, subject: '', body: '' };
  const verdict = canSendEmail({ rules: loadRules(), job, pkg: packageState(dir), email: { ...draft, to: address, kind }, log: readLog() });
  return { ...verdict, draftFile, draft };
}

if (require.main === module) {
  const [cmd, jobId, address, kind = 'initial', messageId = ''] = process.argv.slice(2);
  if (!['check', 'record'].includes(cmd) || !jobId || !address) {
    console.error('Usage: node src/send-check.js check|record <job-id> <email-address> [initial|followup] [message-id]');
    process.exit(1);
  }
  const verdict = check(jobId, address, kind);
  if (cmd === 'check') {
    console.log(verdict.ok ? `SEND OK: ${address} (${kind}) using ${verdict.draftFile}` : `NOT ALLOWED: ${address} (${kind})`);
    verdict.reasons.forEach((r) => console.log(`  - ${r}`));
    if (!verdict.ok) process.exitCode = 2;
  } else {
    fs.writeFileSync(logFile, JSON.stringify(recordSent(readLog(), { to: address, jobId, kind, subject: verdict.draft.subject, messageId }), null, 2));
    console.log(`Recorded ${kind} email to ${address} for ${jobId} in data/sent-log.json`);
  }
}

module.exports = { check, packageState };
