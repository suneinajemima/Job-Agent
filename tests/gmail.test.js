'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const gmail = require('../src/gmail/gmail');
const { tailoredIds } = require('../src/prepare');

const b64url = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

test('gmail: missing credentials are reported, never guessed', () => {
  assert.throws(() => gmail.credentials({}), /GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN/);
});

test('gmail: alert HTML becomes text with the job links kept', () => {
  const msg = { payload: { mimeType: 'multipart/alternative', parts: [
    { mimeType: 'text/plain', body: { data: b64url('view in browser') } },
    { mimeType: 'text/html', body: { data: b64url('<style>x{}</style><a href="https://www.naukri.com/jd/job-listings-qa?x=1&amp;y=2">QA Engineer</a><br>Remote &amp; full time') } },
  ] } };
  const t = gmail.messageText(msg);
  assert.match(t, /QA Engineer \[https:\/\/www\.naukri\.com\/jd\/job-listings-qa\?x=1&y=2\]/);
  assert.match(t, /Remote & full time/);
  assert.doesNotMatch(t, /x\{\}/);
});

test('gmail: digest email goes only to contact.email, with PDFs attached and no header injection', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-'));
  fs.mkdirSync(path.join(root, 'output', 'applications', 'acme-qa'), { recursive: true });
  fs.writeFileSync(path.join(root, 'output', 'digest-2026-12-01.html'), '<p>Report</p>');
  fs.writeFileSync(path.join(root, 'output', 'digest-2026-12-01.md'), 'Report');
  const pdf = path.join(root, 'output', 'applications', 'acme-qa', 'CV.pdf');
  fs.writeFileSync(pdf, '%PDF-1.4 test');
  const digestRun = () => ({ date: '2026-12-01', total: 3, applications: [{}], attachments: [pdf] });
  const mail = gmail.digestEmail(root, '2026-12-01', { digestRun, attachmentName: () => 'acme-qa-CV.pdf', profile: { contact: { email: 'me@example.com' } } });
  assert.equal(mail.to, 'me@example.com');
  assert.equal(mail.subject, 'QA job report 2026-12-01: 3 new jobs, 1 tailored CVs');
  const split = gmail.digestEmail(root, '2026-12-01', { digestRun: () => ({ date: '2026-12-01', total: 4, applications: [{}, {}], tailored: [{}], untailored: [{}], attachments: [] }), attachmentName: () => 'x.pdf', profile: { contact: { email: 'me@example.com' } } });
  assert.equal(split.subject, 'QA job report 2026-12-01: 4 new jobs, 1 tailored CVs, 1 not tailored (JD not read)');
  const mime = gmail.buildMime(mail);
  assert.match(mime, /^To: me@example\.com\r\n/);
  assert.match(mime, /filename="acme-qa-CV\.pdf"/);
  assert.throws(() => gmail.buildMime({ ...mail, subject: 'x\r\nBcc: evil@example.com' }), /header injection/);
  assert.throws(() => gmail.digestEmail(root, '2026-12-01', { digestRun, attachmentName: () => 'a', profile: { contact: {} } }), /contact\.email/);
});

test('gmail: attachments over the size budget are skipped, not sent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-'));
  const a = path.join(dir, 'a.pdf'); fs.writeFileSync(a, Buffer.alloc(600));
  const b = path.join(dir, 'b.pdf'); fs.writeFileSync(b, Buffer.alloc(600));
  const r = gmail.pickAttachments([a, b, path.join(dir, 'missing.pdf')], (f) => path.basename(f), 1000);
  assert.deepEqual(r.attached.map((x) => x.filename), ['a.pdf']);
  assert.deepEqual(r.skipped, [b]);
});

test('prepare: tailored-on.txt decides "already tailored" (a git checkout resets file times)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-'));
  const mk = (id, on) => {
    const d = path.join(root, 'output', 'applications', id);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'report.md'), 'x');
    if (on) fs.writeFileSync(path.join(d, 'tailored-on.txt'), `${on}\n`);
  };
  mk('old-job', '2026-11-20');
  mk('todays-job', '2026-12-01');
  const ids = tailoredIds(root, '2026-12-01');
  assert.ok(ids.has('old-job'));
  assert.ok(!ids.has('todays-job'));
});
