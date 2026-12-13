'use strict';
// Usage: node src/run-tailor.js data/jobs/<job>.json
// Scores the job, tailors the CV (vetted job-language rewording from job.cvRewrite, then reorder), drafts the cover letter / email / LinkedIn note,
// runs the faithfulness check, and writes everything to output/applications/<job id>/.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadProfile } = require('./config/load');
const { scoreJob } = require('./scoring/score');
const { tailorCv } = require('./tailoring/tailor');
const { checkCv, checkText } = require('./guardrails/faithfulness');
const { coverLetter, recruiterEmail, followUpEmail, linkedinNote, linkedinColdMessage } = require('./drafts/drafts');
const { convertToPdf } = require('./tailoring/pdf');
const { coverLetterFileName } = require('./tailoring/cover-letter');
const { jobKeywords, keywordCoverage } = require('./tailoring/keywords');
const { profileText } = require('./scoring/score');
const { rewrittenMaster, exactCoverage, jdStatus } = require('./tailoring/rewrite');

/** report.md section: which bullets were reworded for this job, which were refused, and the JD points covered. */
function rewriteSection(job, vetted, exact) {
  if (jdStatus(job) === 'jd-not-read') {
    return ['### CV not tailored: full JD not readable',
      '- Only the alert snippet or title was available (the job page was blocked or not found elsewhere), so the CV keeps the master wording with the job title as headline.',
      `- To tailor it: open ${job.url}, paste the full description in Claude Code and run /tailor ${job.id}.`, ''];
  }
  if (!job.cvRewrite) return ['### CV not tailored yet', '- The full description is in the job file but no rewrite was written yet: the CV uses the master wording (reordered). Run /tailor to rewrite it in the job\'s words.', ''];
  const a = vetted.accepted;
  const covered = vetted.jdPoints.filter((p) => p.coveredBy);
  const gaps = vetted.jdPoints.filter((p) => !p.coveredBy);
  return [
    '### Rewritten for this job',
    `- Summary: ${a.summary ? 'reworded in the language of the job' : 'master wording'}`,
    `- Bullets reworded: ${a.bullets.length}`,
    `- Key Skills phrases copied from the job description: ${a.keySkills.length ? a.keySkills.join(', ') : 'none'}`,
    ...(exact.total ? [
      `- Exact JD wording: ${exact.present.length} of ${exact.total} skills you have appear word for word in the CV (${Math.round((100 * exact.present.length) / exact.total)}%, target 100%)`,
      ...(exact.missing.length ? [`  - Not yet word for word: ${exact.missing.join('; ')}`] : []),
      ...(exact.notExact.length ? [`  - Not copied exactly from the job description (fix the jdPoint): ${exact.notExact.join('; ')}`] : []),
    ] : []),
    ...(vetted.rejected.length
      ? ['- Rewrites refused (original wording kept):', ...vetted.rejected.map((r) => `  - ${r.what}: ${r.problems.join('; ')}`)]
      : ['- Rewrites refused: none']),
    ...(vetted.jdPoints.length ? [
      `- Job description points answered by the CV: ${covered.length} of ${vetted.jdPoints.length}`,
      ...covered.map((p) => `  - ${p.point} -> ${p.coveredBy}`),
      ...(gaps.length ? ['- Job description points the CV cannot claim (left out on purpose):', ...gaps.map((p) => `  - ${p.point}`)] : []),
    ] : []),
    '',
  ];
}

const emailFileName = (address) => `${String(address).toLowerCase().replace(/[^a-z0-9@._-]/g, '_')}.md`;
/** "Acme Corp (partners)" -> "Suneina-Jemima-Cheeran-CV-Acme-Corp-partners.docx" */
const cvFileName = (company) => `Suneina-Jemima-Cheeran-CV-${String(company || 'Company').replace(/\W+/g, '-').replace(/^-+|-+$/g, '')}.docx`;
const followUpFileName = (address) => emailFileName(address).replace(/\.md$/, '.followup.md');

function recruitersMd(job, recruiters) {
  if (!recruiters.length) {
    return `# Recruiters for ${job.title} at ${job.company}\n\nNone found yet. Ask Claude to look for the recruiter or hiring manager (public search results only).\n`;
  }
  return [
    `# Recruiters for ${job.title} at ${job.company}`,
    '',
    'You send LinkedIn messages yourself. Open each profile, check it is the right person, then paste the message.',
    '',
    ...recruiters.flatMap((r) => [
      `## ${r.name}${r.title ? `, ${r.title}` : ''}`,
      r.profileUrl ? `Profile: ${r.profileUrl}` : 'Profile: not found',
      r.email ? `Email: ${r.email} (published at ${r.emailSource || 'the job post'}); draft in emails/${emailFileName(r.email)}` : 'Email: none published (no guessed addresses are used)',
      r.foundVia ? `Found via: ${r.foundVia}` : '',
      '',
      `LinkedIn message (${r.coldMessage.length}/300 characters):`,
      '',
      '```',
      r.coldMessage,
      '```',
      '',
    ]).filter((l, i, a) => l !== '' || a[i - 1] !== ''),
  ].join('\n');
}

function run(jobFile) {
  const root = path.resolve(__dirname, '..');
  const profile = loadProfile();
  const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
  const master = JSON.parse(fs.readFileSync(path.join(root, 'cv', 'cv-content.json'), 'utf8'));

  const result = scoreJob(job, profile);
  const tailored = tailorCv(master, result.wanted, { job, profile });
  const { vetted } = rewrittenMaster(master, job, profile);
  const exact = exactCoverage(tailored, vetted);
  const keywords = jobKeywords(job.description, profileText(profile));
  const coverage = keywordCoverage(tailored, keywords.supported);
  const letter = coverLetter(profile, job, result);
  const email = recruiterEmail(profile, job, result);
  const note = linkedinNote(profile, job);
  // Recruiters found for this job: { name, title, profileUrl, email?, emailSource? }.
  // An email address is only used when it was published (in the job post, or on the page named in emailSource).
  const recruiters = (job.recruiters || []).map((r) => ({
    ...r,
    coldMessage: linkedinColdMessage(profile, job, r),
    emailDraft: r.email ? recruiterEmail(profile, job, result, r) : null,
    followUpDraft: r.email ? followUpEmail(profile, job, r) : null,
  }));

  const problems = {
    cv: checkCv(master, tailored, { job, profile }),
    coverLetter: checkText(letter, profile),
    email: checkText(email.subject + '\n' + email.body, profile),
    linkedinNote: [...checkText(note, profile), ...(note.length > 300 ? [`note is ${note.length} characters (limit 300)`] : [])],
    recruiters: recruiters.flatMap((r) => [
      ...checkText(r.coldMessage, profile).map((p) => `${r.name}: cold message: ${p}`),
      ...(r.coldMessage.length > 300 ? [`${r.name}: cold message is ${r.coldMessage.length} characters (limit 300)`] : []),
      ...(r.emailDraft ? checkText(`${r.emailDraft.subject}\n${r.emailDraft.body}`, profile).map((p) => `${r.name}: email: ${p}`) : []),
      ...(r.followUpDraft ? checkText(`${r.followUpDraft.subject}\n${r.followUpDraft.body}`, profile).map((p) => `${r.name}: follow-up: ${p}`) : []),
    ]),
  };
  const blocked = Object.values(problems).some((p) => p.length);

  const dir = path.join(root, 'output', 'applications', job.id);
  fs.mkdirSync(dir, { recursive: true });
  const w = (name, text) => fs.writeFileSync(path.join(dir, name), text);

  if (blocked) {
    w('BLOCKED.md', `# Blocked by the faithfulness check\n\n${JSON.stringify(problems, null, 2)}\n`);
    console.log('BLOCKED by the faithfulness check:\n' + JSON.stringify(problems, null, 2));
    process.exitCode = 1;
    return { blocked, problems };
  }

  w('tailored-cv-content.json', JSON.stringify(tailored, null, 2));
  w('cover-letter.md', letter + '\n');
  w('recruiter-email.md', `Subject: ${email.subject}\n\n${email.body}\n`);
  w('linkedin-note.md', note + '\n');
  w('recruiters.md', recruitersMd(job, recruiters));
  // One file per published recruiter email, so the send gate can check each one on its own.
  recruiters.filter((r) => r.emailDraft).forEach((r) => {
    fs.mkdirSync(path.join(dir, 'emails'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'emails', emailFileName(r.email)),
      `To: ${r.email}\nSubject: ${r.emailDraft.subject}\n\n${r.emailDraft.body}\n`);
    fs.writeFileSync(path.join(dir, 'emails', followUpFileName(r.email)),
      `To: ${r.email}\nSubject: ${r.followUpDraft.subject}\n\n${r.followUpDraft.body}\n`);
  });

  const list = (arr) => (arr.length ? arr.map((m) => `- ${m.label}${m.weight < 1 ? ' (lower weight: listed as an example or a plus)' : ''}`).join('\n') : '- none');
  w('tailored-on.txt', `${new Date().toISOString().slice(0, 10)}\n`);
  w('report.md', [
    `# ${job.title} at ${job.company}`,
    `Link: ${job.url}`,
    '',
    `## Match score: ${result.score}/100 (auto-apply threshold 80; apply manually on Indeed)`,
    `Experience: ${result.years.have.toFixed(1)} years on the CV vs ${result.years.need || 'no stated'} years asked.`,
    '',
    '### Covered by your resume', list(result.matched), '',
    '### Not on your resume (never claimed in the drafts)', list(result.missing), '',
    '### Application questions',
    ...Object.entries(job.applicationAnswers || {}).map(([q, a]) => `- ${q}\n  - ${a}`), '',
    '### ATS keyword check',
    `- Headline (title line): ${tailored.headline}`,
    coverage.total
      ? `- ${coverage.present.length} of ${coverage.total} job keywords you have appear word for word in the CV${coverage.missing.length ? ` (not found: ${coverage.missing.join(', ')})` : ''}`
      : '- No job description keywords found (title-only listing). Paste the full description into the job file and re-run tailor.',
    `- Job keywords you do not have (never added): ${keywords.unsupported.length ? keywords.unsupported.join(', ') : 'none'}`,
    '- Format: single column, standard headings, contact details in the body, real text in .docx and .pdf (upload the .docx unless the site asks for PDF)',
    '',
    ...rewriteSection(job, vetted, exact),
    '### Faithfulness check: passed',
    `- CV is the master CV ${vetted.accepted.bullets.length || vetted.accepted.summary ? 'with checked job-language rewording (same facts, same numbers, technologies only where that role used them), ' : ''}reordered, with the job title as headline and a Key Skills line of job wording the profile supports (no number, date, employer or past job title changed)`,
    '- Cover letter, email and LinkedIn note mention only technologies and numbers found in the profile', '',
  ].join('\n'));

  // Build the Word file (needs `npm install` for the docx package), then always convert it to PDF
  // (LibreOffice if installed, otherwise Microsoft Word on Windows).
  const docx = path.join(dir, cvFileName(job.company));
  try {
    execFileSync('node', [path.join(root, 'cv', 'build-cv.js'), path.join(dir, 'tailored-cv-content.json'), docx], { stdio: 'pipe' });
  } catch (err) {
    console.log('Could not build the Word CV. Run "npm install" once, then try again.');
  }
  if (fs.existsSync(docx)) {
    const pdf = convertToPdf(docx, dir);
    if (pdf.ok) console.log(`PDF CV written (${pdf.via}): ${pdf.pdf}`);
    else console.log(`WARNING: could not convert the CV to PDF. Install LibreOffice or Microsoft Word.\n  ${pdf.errors.join('\n  ')}`);
  }
  // Cover letter as Word + PDF (same wording as cover-letter.md, which passed the faithfulness check).
  const letterDocx = path.join(dir, coverLetterFileName(job.company));
  try {
    execFileSync('node', [path.join(root, 'cv', 'build-cover-letter.js'), path.join(dir, 'cover-letter.md'), path.join(root, 'cv', 'cv-content.json'), letterDocx], { stdio: 'pipe' });
  } catch (err) {
    console.log('Could not build the Word cover letter. Run "npm install" once, then try again.');
  }
  if (fs.existsSync(letterDocx)) {
    const pdf = convertToPdf(letterDocx, dir);
    if (pdf.ok) console.log(`PDF cover letter written (${pdf.via}): ${pdf.pdf}`);
    else console.log(`WARNING: could not convert the cover letter to PDF.\n  ${pdf.errors.join('\n  ')}`);
  }
  if (exact.total) console.log(`Exact JD wording: ${exact.present.length}/${exact.total}${exact.missing.length ? ` (not yet word for word: ${exact.missing.join('; ')})` : ''}`);
  console.log(`Match score ${result.score}/100. Files written to ${dir}`);
  return { blocked, problems, result, tailored, letter, email, note, dir, recruiters, rewrite: vetted, exact };
}

if (require.main === module) {
  if (!process.argv[2]) { console.error('Usage: node src/run-tailor.js data/jobs/<job>.json'); process.exit(1); }
  run(path.resolve(process.argv[2]));
}
module.exports = { run, cvFileName };
