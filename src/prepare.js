'use strict';
// Usage:
//   npm run prepare-apps -- --create-only [--limit N]   write data/jobs/<slug>.json for every eligible new job (best first)
//   npm run prepare-apps [-- --limit N]                 tailor every job queued today (CV .docx + .pdf, letters, DMs)
// Jobs come from the newest discovery results (passes, including India-remote) and from job files Claude
// wrote today with "queuedOn": "<date>" (Indeed, web search, alert emails). Results: output/prepared-<date>.json.
// Tailoring reorders the master CV, leads the headline with the job title and adds job wording the profile supports; the faithfulness check runs on every package.
const fs = require('node:fs');
const path = require('node:path');
const { jdStatus } = require('./tailoring/rewrite');
const { loadProfile } = require('./config/load');
const { scoreJob } = require('./scoring/score');
const { currentResults } = require('./current-results');
const { packagePdfs } = require('./tailoring/cover-letter');
const { jobKeys, seenSetOf } = require('./digest');
const { checkTestingRole } = require('./filters/role');

const ROOT = path.resolve(__dirname, '..');
const today = () => new Date().toISOString().slice(0, 10);

const slugify = (company, title) => `${company}-${title}`.toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');

/** Job file in the shape run-tailor expects, built from a discovered job (no answers invented). */
function jobFileFrom(job, date) {
  return {
    id: slugify(job.company || 'company', job.title),
    source: job.source,
    sourceName: job.sourceName || job.source,
    title: job.title,
    company: job.company,
    url: job.url,
    location: job.location || '',
    postedAt: job.postedAt || null,
    description: job.description || '',
    attribution: job.attribution || '',
    eligibilityNotes: (job.reasons || []).filter((r) => r.startsWith('note:')),
    confirmedStatements: [],
    applicationAnswers: {},
    recruiters: [],
    queuedOn: date,
  };
}

/** Picks the best not-yet-tailored jobs. Pure apart from scoring. */
function selectJobs(candidates, { profile, alreadyTailored = new Set(), alreadySent = new Set(), limit = Infinity }) {
  const seen = new Set();
  return candidates
    .filter((j) => j && j.id && j.description && !alreadyTailored.has(j.id))
    .filter((j) => checkTestingRole(j, []) === 'pass') // not a software testing job (description, or Claude's roleCheck)
    .filter((j) => !jobKeys(j).some((k) => alreadySent.has(k))) // already in an earlier report email
    .filter((j) => { const k = `${j.company}|${j.title}`.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((j) => ({ job: j, score: scoreJob(j, profile).score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function readCandidates(root, date) {
  const jobsDir = path.join(root, 'data', 'jobs');
  // Saved jobs re-filtered with today's rules (from raw-*.json, so descriptions are complete).
  const fromFeeds = (currentResults(root).pass || []).map((j) => jobFileFrom(j, date));
  const queued = fs.existsSync(jobsDir)
    ? fs.readdirSync(jobsDir).filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(path.join(jobsDir, f), 'utf8'))).filter((j) => j.queuedOn === date)
    : [];
  // A queued file (possibly with recruiters added) wins over a fresh copy of the same job.
  const byId = new Map(fromFeeds.map((j) => [j.id, j]));
  queued.forEach((j) => byId.set(j.id, j));
  return [...byId.values()];
}

/** Jobs already sent in an earlier report (data/digest-seen.json). */
function sentKeys(root) {
  const f = path.join(root, 'data', 'digest-seen.json');
  return seenSetOf(fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []);
}

function tailoredIds(root, date) {
  const dir = path.join(root, 'output', 'applications');
  if (!fs.existsSync(dir)) return new Set();
  return new Set(fs.readdirSync(dir).filter((id) => {
    const report = path.join(dir, id, 'report.md');
    if (!fs.existsSync(report)) return false;
    // jobs tailored on an earlier day are skipped; today's can be re-tailored after recruiters were added.
    // The date is read from tailored-on.txt (a git checkout resets file times), else from the file time.
    const stamp = path.join(dir, id, 'tailored-on.txt');
    const on = fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8').trim() : fs.statSync(report).mtime.toISOString().slice(0, 10);
    return on !== date;
  }));
}

function prepare({ root = ROOT, date = today(), limit = Infinity, createOnly = false, tailor = null } = {}) {
  const profile = loadProfile();
  const picked = selectJobs(readCandidates(root, date), { profile, alreadyTailored: tailoredIds(root, date), alreadySent: sentKeys(root), limit });
  const jobsDir = path.join(root, 'data', 'jobs');
  fs.mkdirSync(jobsDir, { recursive: true });
  const files = picked.map(({ job }) => {
    const file = path.join(jobsDir, `${job.id}.json`);
    if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(job, null, 2));
    return file;
  });
  if (createOnly) return { date, created: picked.map(({ job, score }) => ({ id: job.id, title: job.title, company: job.company, score, file: path.join('data', 'jobs', `${job.id}.json`) })) };

  const runTailor = tailor || require('./run-tailor').run;
  const results = files.map((file) => {
    const job = JSON.parse(fs.readFileSync(file, 'utf8'));
    const r = runTailor(file) || {};
    const dir = path.join(root, 'output', 'applications', job.id);
    const pdfs = packagePdfs(fs.existsSync(dir) ? fs.readdirSync(dir) : []);
    const pdf = pdfs.cv;
    return {
      jobId: job.id, title: job.title, company: job.company, url: job.url, location: job.location,
      source: job.sourceName || job.source, notes: job.eligibilityNotes || [],
      blocked: Boolean(r.blocked), score: r.result ? r.result.score : null,
      jdStatus: jdStatus(job),
      exactWording: r.exact && r.exact.total ? { present: r.exact.present.length, total: r.exact.total } : null,
      gaps: r.result ? r.result.missing.map((m) => m.label) : [],
      cvPdf: pdf ? path.join('output', 'applications', job.id, pdf) : null,
      coverLetterPdf: pdfs.coverLetter ? path.join('output', 'applications', job.id, pdfs.coverLetter) : null,
      recruiters: (r.recruiters || []).map((x) => ({
        name: x.name, title: x.title || '', profileUrl: x.profileUrl || '', email: x.email || '', emailSource: x.emailSource || '',
        coldMessage: x.coldMessage, emailDraft: x.emailDraft, followUpDraft: x.followUpDraft,
      })),
    };
  });
  fs.writeFileSync(path.join(root, 'output', `prepared-${date}.json`), JSON.stringify(results, null, 2));
  return { date, results };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const limitArg = args.indexOf('--limit');
  const limit = limitArg >= 0 ? Number(args[limitArg + 1]) || Infinity : Infinity;
  const r = prepare({ limit, createOnly: args.includes('--create-only') });
  if (r.created) {
    console.log(`Queued ${r.created.length} job(s) for ${r.date}:`);
    r.created.forEach((c) => console.log(`  ${c.score}/100  ${c.title} | ${c.company} | ${c.file}`));
  } else {
    console.log(`Prepared ${r.results.length} application(s) for ${r.date} (output/prepared-${r.date}.json):`);
    r.results.forEach((x) => console.log(`  ${x.blocked ? 'BLOCKED' : `${x.score}/100`}  ${x.title} | ${x.company} | CV: ${x.cvPdf || 'no PDF'} | recruiters: ${x.recruiters.length}`));
  }
}

module.exports = { prepare, selectJobs, jobFileFrom, slugify, tailoredIds };
