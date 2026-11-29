'use strict';
// Decides whether one recruiter email may be sent automatically. Pure function: no network, no sending.
// Sending itself is done by Claude through a connected email tool, and only after this gate returns ok,
// then the send is recorded with recordSent(). Every rule here comes from CLAUDE.md and config/rules.json.

const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[a-z]{2,}$/i;
const NO_REPLY = /^(no-?reply|do-?not-?reply|noreply|mailer-daemon|postmaster)@/i;
const PLACEHOLDER = /\[[^\]\n]{1,60}\]/; // "[Recruiter name]", "[Fill in yourself ...]"
const DAY = 86400000;
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * @param {object} p
 * @param {object} p.rules          config/rules.json
 * @param {object} p.job            data/jobs/<id>.json (description, recruiters)
 * @param {object} p.pkg            { exists, blocked, faithfulnessPassed } for output/applications/<id>/
 * @param {object} p.email          { to, subject, body, kind: 'initial' | 'followup' }
 * @param {Array}  p.log            entries of data/sent-log.json: { at, to, jobId, kind, subject }
 * @param {number} [p.now]          epoch ms
 * @returns {{ ok: boolean, reasons: string[] }}
 */
function canSendEmail({ rules, job, pkg, email, log = [], now = Date.now() }) {
  const reasons = [];
  const to = String(email.to || '').trim().toLowerCase();
  const kind = email.kind || 'initial';

  if (rules.safety && rules.safety.killSwitch) reasons.push('kill switch is on (config/rules.json safety.killSwitch)');
  if (!(rules.sending && rules.sending.autoSendEmails === true)) reasons.push('automatic sending is off (config/rules.json sending.autoSendEmails); leave it as a draft');

  if (!pkg || !pkg.exists) reasons.push('no application package: run /tailor first');
  else {
    if (pkg.blocked) reasons.push('package is BLOCKED by the faithfulness check');
    if (!pkg.faithfulnessPassed) reasons.push('package report does not show a passed faithfulness check');
  }

  if (!EMAIL_RE.test(to)) reasons.push(`"${email.to}" is not a valid email address`);
  if (NO_REPLY.test(to)) reasons.push('recipient is a no-reply address');

  // The address must be published: in the job post itself, or on a public page recorded for the recruiter.
  const recruiter = (job.recruiters || []).find((r) => String(r.email || '').toLowerCase() === to);
  const inPost = String(job.description || '').toLowerCase().includes(to);
  const sourced = recruiter && /^https?:\/\//i.test(String(recruiter.emailSource || ''));
  if (!inPost && !sourced) reasons.push('address is not published in the job post and has no emailSource page (guessed addresses are never used)');

  if (!email.subject || !email.body) reasons.push('email has no subject or body');
  if (PLACEHOLDER.test(`${email.subject}\n${email.body}`)) reasons.push('email still contains a [placeholder]');

  const limit = rules.autoApply && rules.autoApply.maxEmailsPerDay;
  const today = log.filter((e) => utcDay(Date.parse(e.at)) === utcDay(now)).length;
  if (limit && today >= limit) reasons.push(`daily email limit reached (${today}/${limit} today, UTC)`);

  const mine = log.filter((e) => String(e.to).toLowerCase() === to && e.jobId === job.id);
  const initial = mine.find((e) => e.kind === 'initial');
  if (kind === 'initial') {
    if (initial) reasons.push(`already emailed ${to} about this job on ${initial.at}`);
  } else if (kind === 'followup') {
    const f = rules.followUp || {};
    const followUps = mine.filter((e) => e.kind === 'followup').length;
    if (!initial) reasons.push('no first email was sent, so there is nothing to follow up');
    else if (now - Date.parse(initial.at) < (f.afterDays || 7) * DAY) reasons.push(`follow-up is allowed only ${f.afterDays || 7} days after the first email`);
    if (followUps >= (f.maxFollowUps ?? 1)) reasons.push(`follow-up limit reached (${followUps}/${f.maxFollowUps ?? 1})`);
  } else {
    reasons.push(`unknown email kind "${kind}"`);
  }

  return { ok: reasons.length === 0, reasons };
}

/** Parses an emails/<address>.md draft written by run-tailor ("To:", "Subject:", blank line, body). */
function parseDraft(text) {
  const [head, ...rest] = String(text).replace(/\r\n/g, '\n').split('\n\n');
  const field = (name) => ((head.match(new RegExp(`^${name}:\\s*(.*)$`, 'mi')) || [])[1] || '').trim();
  return { to: field('To'), subject: field('Subject'), body: rest.join('\n\n').trim() };
}

function recordSent(log, { to, jobId, kind = 'initial', subject, now = Date.now(), messageId = '' }) {
  return [...log, { at: new Date(now).toISOString(), to: String(to).toLowerCase(), jobId, kind, subject, messageId }];
}

module.exports = { canSendEmail, parseDraft, recordSent };
