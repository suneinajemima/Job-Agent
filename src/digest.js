'use strict';
// Usage: node src/digest.js [YYYY-MM-DD]
// Builds the daily report: new matching jobs (newest output/discovery-*.json plus output/extra-<date>.json
// from Indeed, web search and alert emails), today's tailored applications with their recruiters, LinkedIn
// DMs, emails and follow-ups (output/prepared-<date>.json), follow-ups now due (data/sent-log.json) and the
// portals being tracked (config/portals.json). Only jobs and tailored packages not sent in an earlier report are listed
// (data/digest-seen.json, matched by clean link or company + title). Writes output/digest-<date>.md and .html. Sends nothing.
// After the email has really been sent: node src/digest.js --sent [YYYY-MM-DD] marks those jobs as sent.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isCoverLetterFile } = require('./tailoring/cover-letter');
const { parseDraft } = require('./sending/gate');
const { currentResults } = require('./current-results');

const DAY = 86400000;
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Query parameters that only track the click. Others (Indeed's ?jk=, a job id) identify the job and are kept.
const TRACKING = /^(utm_.*|ref|refid|referrer|src|source|trk|trackingid|tracking_id|gclid|fbclid|mc_[a-z]+|lipi|origin|from|campaign|cmp|sid|alertid|alert_id)$/i;
/** A link without tracking: https, lower-case host without www, no tracking parameters, hash or trailing slash. */
function normUrl(u) {
  try {
    const x = new URL(String(u).trim());
    const q = [...x.searchParams].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const qs = q.length ? `?${new URLSearchParams(q)}` : '';
    return `https://${x.host.toLowerCase().replace(/^www\./, '')}${x.pathname.replace(/\/+$/, '')}${qs}`;
  } catch { return ''; }
}
const normText = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Every key a job is remembered by: its clean link and "company|title", so the same job reached
 * through a different link (alert tracking, another site) still counts as already sent. */
function jobKeys(j) {
  const k = [];
  const u = j.url && normUrl(j.url);
  if (u) k.push(u);
  if (normText(j.company) && normText(j.title)) k.push(`${normText(j.company)}|${normText(j.title)}`);
  return k;
}
/** Seen list as a Set, older raw-link entries normalised too. */
const seenSetOf = (seen) => new Set((seen || []).flatMap((x) => [x, /^https?:/i.test(x) ? normUrl(x) : x]).filter(Boolean));

/** Follow-ups that are due: a first email older than afterDays with no follow-up yet. Pure. */
function dueFollowUps({ log = [], rules = {}, now = Date.now(), readDraft = () => null }) {
  const f = rules.followUp || {};
  const afterDays = f.afterDays || 7;
  const max = f.maxFollowUps ?? 1;
  return log.filter((e) => e.kind === 'initial')
    .filter((e) => now - Date.parse(e.at) >= afterDays * DAY)
    .filter((e) => log.filter((x) => x.kind === 'followup' && x.to === e.to && x.jobId === e.jobId).length < max)
    .map((e) => ({ to: e.to, jobId: e.jobId, firstSentAt: e.at, draft: readDraft(e.jobId, e.to) }));
}

/** A package counts as tailored only when its CV was rewritten in the job description's words (prepare.js
 * jdStatus). Entries prepared before jdStatus existed carry none and keep the old label. */
const isTailored = (a) => !a.jdStatus || a.jdStatus === 'rewritten';
const UNTAILORED_WHY = {
  'jd-not-read': 'full JD not readable (the job page was blocked or only the alert snippet was available)',
  'no-rewrite': 'full JD read, but no rewrite was written in this run',
};
const untailoredWhy = (a) => UNTAILORED_WHY[a.jdStatus] || 'not rewritten in the job\'s words';

/** Turns all inputs into report sections. Pure: no file access. */
function buildDigest({ discovery, extra = [], seen = [], date, applications = [], followUps = [], portals = [], sentLog = [] }) {
  const seenSet = seenSetOf(seen);
  // Not sent in an earlier report, and not already listed higher up in this one.
  const listed = new Set();
  const fresh = (j) => {
    const k = jobKeys(j);
    if (k.some((x) => seenSet.has(x) || listed.has(x))) return false;
    k.forEach((x) => listed.add(x));
    return true;
  };
  const note = (j) => (j.reasons || []).find((r) => r.startsWith('note:'));
  const row = (j, verdict, reason) => ({
    title: j.title, company: j.company, url: j.url, where: j.location || j.where || 'not stated',
    source: j.sourceName || j.source || '', verdict, reason,
  });
  const pass = (discovery && discovery.pass) || [];
  const uncertain = (discovery && discovery.uncertain) || [];
  const sections = {
    apply: pass.filter((j) => !note(j)).filter(fresh).map((j) => row(j, 'apply', 'Remote and open to the UAE')),
    india: pass.filter(note).filter(fresh).map((j) => row(j, 'India-remote', 'Limited to India; check they accept UAE-based candidates')),
    check: uncertain.filter(fresh).map((j) => row(j, 'check', (j.reasons || [])[0] ? j.reasons[0].replace(/^uncertain:\s*/, '') : 'location unclear')),
    found: extra.filter((j) => j.verdict !== 'reject').filter(fresh).map((j) => row(j, j.verdict || 'check', j.reason || '')),
  };
  const all = Object.values(sections).flat();
  const sent = (jobId, to) => sentLog.some((e) => e.jobId === jobId && e.to === String(to).toLowerCase() && e.kind === 'initial');
  // Tailored packages are new only if the job was never sent before (a job may appear in a table and as a package today).
  const appFresh = (a) => !jobKeys(a).some((x) => seenSet.has(x));
  const apps = applications.filter((a) => !a.blocked).filter(appFresh).map((a) => ({
    ...a,
    recruiters: (a.recruiters || []).map((r) => ({ ...r, emailStatus: r.email ? (sent(a.jobId, r.email) ? 'sent' : 'ready (sent only after send-check passes)') : 'no published email' })),
  }));
  return {
    date, sections, total: all.length, newKeys: [...new Set([...all, ...apps].flatMap(jobKeys))],
    applications: apps, tailored: apps.filter(isTailored), untailored: apps.filter((a) => !isTailored(a)),
    blocked: applications.filter((a) => a.blocked), followUps, portals,
  };
}

const TITLES = {
  apply: 'Apply: remote, open to the UAE',
  india: 'India-remote (you chose to try these)',
  check: 'Check first: location unclear',
  found: 'Found via Indeed, web search and alert emails',
};
const CREDIT = 'Jobs from Remotive (remotive.com), Remote OK (remoteok.com), Jobicy (jobicy.com), Himalayas (himalayas.app), We Work Remotely (weworkremotely.com), Indeed and company careers pages. Each title links to the original posting; apply there.';
const TAILORED_INTRO = 'Each CV is rewritten in the job description\'s own words for the skills you have (same facts and numbers), with the job title as headline and a Key Skills line in the job wording. The PDFs are attached when the email tool allows it, otherwise they are in the folders named below. You apply on the portal yourself.';
const UNTAILORED_INTRO = 'These CVs are your master CV with only the job title as headline and a reorder: nothing was matched to the job description word for word (the reason is under each job). Before applying, open the link, paste the full description in Claude Code and run /tailor <job id>.';
const summary = (d) => [
  d.total ? `${d.total} new job(s) since the last report.` : 'No new matching jobs today.',
  `${d.tailored.length} CV(s) tailored to the job description.`,
  d.untailored.length ? `${d.untailored.length} CV(s) NOT tailored (full JD not readable or not rewritten yet).` : '',
  d.followUps.length ? `${d.followUps.length} follow-up(s) due.` : '',
].filter(Boolean).join(' ');

function toMarkdown(d) {
  const L = [`# QA job report, ${d.date}`, '', summary(d), ''];
  for (const [k, rows] of Object.entries(d.sections)) {
    if (!rows.length) continue;
    L.push(`## ${TITLES[k]} (${rows.length})`, '', '| Job | Company | Where | Source | Why |', '|---|---|---|---|---|');
    rows.forEach((r) => L.push(`| [${r.title}](${r.url}) | ${r.company} | ${r.where} | ${r.source} | ${r.reason} |`));
    L.push('');
  }
  const appGroups = [
    [d.tailored, `Tailored to the job description (${d.tailored.length})`, TAILORED_INTRO],
    [d.untailored, `CV NOT tailored to the job description (${d.untailored.length})`, UNTAILORED_INTRO],
  ];
  for (const [apps, heading, intro] of appGroups) {
    if (!apps.length) continue;
    L.push(`## ${heading}`, '', intro, '');
    apps.forEach((a) => {
      L.push(`### [${a.title}](${a.url}) at ${a.company}`, '',
        ...(isTailored(a) ? [] : [`- NOT tailored: ${untailoredWhy(a)}. Job id: ${a.jobId}`]),
        ...(a.exactWording ? [`- Exact JD wording: ${a.exactWording.present} of ${a.exactWording.total} skills word for word`] : []),
        `- Match score: ${a.score}/100. Where: ${a.location || 'not stated'}. Source: ${a.source || ''}`,
        `- CV: ${a.cvPdf || 'PDF not built (Word file only)'}`,
        `- Cover letter: ${a.coverLetterPdf || 'PDF not built (text in cover-letter.md)'}`,
        `- Gaps (not claimed): ${a.gaps.length ? a.gaps.join(', ') : 'none'}`);
      (a.notes || []).forEach((n) => L.push(`- ${n.replace(/^note:\s*/, 'Note: ')}`));
      if (!a.recruiters.length) L.push('- Recruiters: none found yet');
      a.recruiters.forEach((r) => {
        L.push('', `#### ${r.name}${r.title ? `, ${r.title}` : ''}`,
          `- Profile: ${r.profileUrl || 'not found'}`,
          `- Email: ${r.email ? `${r.email} (published at ${r.emailSource || 'the job post'}), ${r.emailStatus}` : 'none published'}`,
          '', 'LinkedIn DM (you send):', '', '```', r.coldMessage, '```');
        if (r.emailDraft) L.push('', `Email, subject "${r.emailDraft.subject}":`, '', '```', r.emailDraft.body, '```');
        if (r.followUpDraft) L.push('', `Follow-up (only if no reply after 7 days), subject "${r.followUpDraft.subject}":`, '', '```', r.followUpDraft.body, '```');
      });
      L.push('');
    });
  }
  if (d.blocked.length) L.push(`Blocked by the faithfulness check (not sent): ${d.blocked.map((b) => `${b.title} at ${b.company}`).join('; ')}`, '');
  if (d.followUps.length) {
    L.push(`## Follow-ups due (${d.followUps.length})`, '');
    d.followUps.forEach((f) => L.push(`- ${f.to} about ${f.jobId}, first email ${f.firstSentAt.slice(0, 10)}${f.draft ? `: "${f.draft.subject}"` : ''}`));
    L.push('');
  }
  if (d.portals.length) {
    L.push(`## Portals tracked (${d.portals.length})`, '', '| Portal | How | Status | Detail |', '|---|---|---|---|');
    d.portals.forEach((p) => L.push(`| ${p.name} | ${p.method} | ${p.status} | ${p.detail} |`));
    L.push('');
  }
  L.push('Reply in Claude Code with the jobs you applied to, and the tracker will be updated.', '', `_${CREDIT}_`, '');
  return L.join('\n');
}

function toHtml(d) {
  const th = 'style="text-align:left;padding:6px 8px;border-bottom:2px solid #ccc;font-size:13px"';
  const td = 'style="padding:6px 8px;border-bottom:1px solid #eee;font-size:13px;vertical-align:top"';
  const pre = 'style="white-space:pre-wrap;background:#f6f6f6;border:1px solid #e3e3e3;border-radius:4px;padding:8px;font-family:Arial,sans-serif;font-size:13px"';
  const table = (heads, rows) => [`<table style="border-collapse:collapse;width:100%"><tr>${heads.map((h) => `<th ${th}>${esc(h)}</th>`).join('')}</tr>`,
    ...rows.map((cells) => `<tr>${cells.map((c) => `<td ${td}>${c}</td>`).join('')}</tr>`), '</table>'];
  const P = [`<div style="font-family:Arial,sans-serif;color:#222;max-width:900px">`,
    `<h2 style="margin:0 0 8px">QA job report, ${esc(d.date)}</h2>`, `<p>${esc(summary(d))}</p>`];
  for (const [k, rows] of Object.entries(d.sections)) {
    if (!rows.length) continue;
    P.push(`<h3 style="margin:18px 0 6px">${esc(TITLES[k])} (${rows.length})</h3>`,
      ...table(['Job', 'Company', 'Where', 'Source', 'Why'], rows.map((r) => [`<a href="${esc(r.url)}">${esc(r.title)}</a>`, esc(r.company), esc(r.where), esc(r.source), esc(r.reason)])));
  }
  const appGroups = [
    [d.tailored, `Tailored to the job description (${d.tailored.length})`, TAILORED_INTRO],
    [d.untailored, `CV NOT tailored to the job description (${d.untailored.length})`, UNTAILORED_INTRO],
  ];
  for (const [apps, heading, intro] of appGroups) {
    if (!apps.length) continue;
    P.push(`<h3 style="margin:22px 0 6px">${esc(heading)}</h3>`, `<p>${esc(intro)}</p>`);
    apps.forEach((a) => {
      P.push(`<h4 style="margin:16px 0 4px"><a href="${esc(a.url)}">${esc(a.title)}</a> at ${esc(a.company)}</h4>`,
        ...(isTailored(a) ? [] : [`<p style="margin:2px 0;color:#a00"><b>NOT tailored:</b> ${esc(untailoredWhy(a))}. Job id: ${esc(a.jobId)}</p>`]),
        ...(a.exactWording ? [`<p style="margin:2px 0">Exact JD wording: ${esc(a.exactWording.present)} of ${esc(a.exactWording.total)} skills word for word</p>`] : []),
        `<p style="margin:2px 0">Match score: <b>${esc(a.score)}/100</b>. Where: ${esc(a.location || 'not stated')}. Source: ${esc(a.source || '')}</p>`,
        `<p style="margin:2px 0">CV: ${esc(a.cvPdf || 'PDF not built (Word file only)')}</p>`,
        `<p style="margin:2px 0">Cover letter: ${esc(a.coverLetterPdf || 'PDF not built (text in cover-letter.md)')}</p>`,
        `<p style="margin:2px 0">Gaps (not claimed): ${esc(a.gaps.length ? a.gaps.join(', ') : 'none')}</p>`,
        ...(a.notes || []).map((n) => `<p style="margin:2px 0;color:#8a5a00">${esc(n.replace(/^note:\s*/, 'Note: '))}</p>`));
      if (!a.recruiters.length) P.push('<p style="margin:2px 0">Recruiters: none found yet</p>');
      a.recruiters.forEach((r) => {
        P.push(`<p style="margin:10px 0 2px"><b>${esc(r.name)}</b>${r.title ? `, ${esc(r.title)}` : ''}${r.profileUrl ? ` · <a href="${esc(r.profileUrl)}">profile</a>` : ''}</p>`,
          `<p style="margin:2px 0">Email: ${r.email ? `${esc(r.email)} (published at ${esc(r.emailSource || 'the job post')}), ${esc(r.emailStatus)}` : 'none published'}</p>`,
          '<p style="margin:6px 0 2px">LinkedIn DM (you send):</p>', `<div ${pre}>${esc(r.coldMessage)}</div>`);
        if (r.emailDraft) P.push(`<p style="margin:6px 0 2px">Email, subject "${esc(r.emailDraft.subject)}":</p>`, `<div ${pre}>${esc(r.emailDraft.body)}</div>`);
        if (r.followUpDraft) P.push(`<p style="margin:6px 0 2px">Follow-up (only if no reply after 7 days), subject "${esc(r.followUpDraft.subject)}":</p>`, `<div ${pre}>${esc(r.followUpDraft.body)}</div>`);
      });
    });
  }
  if (d.blocked.length) P.push(`<p style="color:#a00">Blocked by the faithfulness check (not sent): ${esc(d.blocked.map((b) => `${b.title} at ${b.company}`).join('; '))}</p>`);
  if (d.followUps.length) {
    P.push(`<h3 style="margin:22px 0 6px">Follow-ups due (${d.followUps.length})</h3>`,
      ...table(['To', 'Job', 'First email', 'Subject'], d.followUps.map((f) => [esc(f.to), esc(f.jobId), esc(f.firstSentAt.slice(0, 10)), esc(f.draft ? f.draft.subject : '')])));
  }
  if (d.portals.length) {
    P.push(`<h3 style="margin:22px 0 6px">Portals tracked (${d.portals.length})</h3>`,
      ...table(['Portal', 'How', 'Status', 'Detail'], d.portals.map((p) => [esc(p.name), esc(p.method), esc(p.status), esc(p.detail)])));
  }
  P.push('<p>Reply in Claude Code with the jobs you applied to, and the tracker will be updated.</p>', `<p style="color:#777;font-size:11px">${esc(CREDIT)}</p>`, '</div>');
  return P.join('\n');
}

function latest(dir, re) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)).sort() : [];
  return files.length ? path.join(dir, files[files.length - 1]) : null;
}

function run(date = new Date().toISOString().slice(0, 10), root = path.resolve(__dirname, '..'), { markSent = false, now = Date.now() } = {}) {
  const out = path.join(root, 'output');
  const read = (f, fallback) => (f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback);
  const seenFile = path.join(root, 'data', 'digest-seen.json');
  const seen = read(seenFile, []);
  const sentLog = read(path.join(root, 'data', 'sent-log.json'), []);
  const readDraft = (jobId, to) => {
    const f = path.join(out, 'applications', jobId, 'emails', `${String(to).toLowerCase().replace(/[^a-z0-9@._-]/g, '_')}.followup.md`);
    return fs.existsSync(f) ? parseDraft(fs.readFileSync(f, 'utf8')) : null;
  };
  const d = buildDigest({
    discovery: currentResults(root),
    extra: read(path.join(out, `extra-${date}.json`), []),
    applications: read(path.join(out, `prepared-${date}.json`), []),
    followUps: dueFollowUps({ log: sentLog, rules: read(path.join(root, 'config', 'rules.json'), {}), now, readDraft }),
    portals: (read(path.join(root, 'config', 'portals.json'), { portals: [] }).portals || []),
    sentLog, seen, date,
  });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `digest-${date}.md`), toMarkdown(d));
  fs.writeFileSync(path.join(out, `digest-${date}.html`), toHtml(d));
  if (markSent) {
    fs.writeFileSync(seenFile, JSON.stringify([...new Set([...seen, ...d.newKeys])], null, 2));
    // Marker that today's report really went out; the backup GitHub runs skip when it exists.
    fs.writeFileSync(path.join(out, `report-sent-${date}.txt`), `${new Date(now).toISOString()}
`);
  }
  const attachments = d.applications.flatMap((a) => [a.cvPdf, a.coverLetterPdf]).filter(Boolean).map((p) => path.join(root, p));
  return { ...d, attachments, files: [path.join(out, `digest-${date}.md`), path.join(out, `digest-${date}.html`)] };
}

// Gmail connector file reference for an attachment: sha256:<hex>:<absolute path with forward slashes>.
function attachmentRef(file) {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  return `sha256:${hash}:${path.resolve(file).replace(/\\/g, '/')}`;
}

// Unique attachment name per package: "<job id>-CV.pdf" or "<job id>-Cover-Letter.pdf".
const attachmentName = (file) => `${path.basename(path.dirname(file))}-${isCoverLetterFile(path.basename(file)) ? 'Cover-Letter' : 'CV'}.pdf`;

if (require.main === module) {
  const args = process.argv.slice(2);
  const markSent = args.includes('--sent');
  const d = run(args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)), undefined, { markSent });
  if (markSent) console.log(`Marked ${d.total} job(s) from the ${d.date} report as sent.`);
  else {
    console.log(`Report ${d.date}: ${d.total} new job(s), ${d.applications.length} tailored application(s), ${d.followUps.length} follow-up(s) due. Wrote ${d.files.join(' and ')}`);
    if (d.attachments.length) {
      console.log('Attach these CVs and cover letters (filename, then the Gmail attachment content reference):');
      for (const p of d.attachments) {
        const name = attachmentName(p);
        console.log(`  ${name}\n    ${fs.existsSync(p) ? attachmentRef(p) : `MISSING: ${p}`}`);
      }
    }
  }
}

module.exports = { jobKeys, normUrl, seenSetOf, buildDigest, dueFollowUps, toMarkdown, toHtml, run, attachmentRef, attachmentName };
