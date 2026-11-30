'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const ap = require('../src/gmail/app-password');
const gmail = require('../src/gmail/gmail');
const cli = require('../src/gmail/cli');

/** A fake TLS socket: `respond(line, sock)` answers each written line. Nothing touches the network. */
function fakeSocket(greeting, respond) {
  const s = new EventEmitter();
  s.written = [];
  s.ended = false;
  s.write = (data) => {
    s.written.push(String(data));
    String(data).split('\r\n').filter(Boolean).forEach((line) => {
      const out = respond(line, s);
      if (out) setImmediate(() => s.emit('data', Buffer.from(out, 'latin1')));
    });
    return true;
  };
  s.end = () => { s.ended = true; };
  setImmediate(() => s.emit('data', Buffer.from(greeting, 'latin1')));
  return s;
}

const lit = (str) => `{${Buffer.byteLength(str, 'latin1')}}\r\n${str}`;

function fakeImap(messages, log = []) {
  return () => fakeSocket('* OK Gimap ready\r\n', (line) => {
    log.push(line);
    const [tag, ...rest] = line.split(' ');
    const cmd = rest.join(' ');
    if (tag === 'z') return '';
    if (cmd.startsWith('LOGIN')) return cmd.includes('"good pass"') ? `${tag} OK logged in\r\n` : `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`;
    if (cmd.startsWith('SELECT')) return `* 3 EXISTS\r\n${tag} OK [READ-WRITE] selected\r\n`;
    if (cmd.startsWith('UID SEARCH')) return `* SEARCH ${Object.keys(messages).join(' ')}\r\n${tag} OK SEARCH completed\r\n`;
    const f = /^UID FETCH (\d+) \((.+)\)$/.exec(cmd);
    if (f) {
      const raw = messages[f[1]];
      if (!raw) return `${tag} OK FETCH completed\r\n`;
      const body = f[2].includes('HEADER.FIELDS') ? raw.split('\r\n\r\n')[0] + '\r\n\r\n' : raw;
      return `* 1 FETCH (UID ${f[1]} BODY[] ${lit(body)})\r\n${tag} OK FETCH completed\r\n`;
    }
    return `${tag} BAD unknown\r\n`;
  });
}

const alertMail = [
  'From: =?UTF-8?B?TmF1a3JpIEFsZXJ0cw==?= <alerts@naukri.com>',
  'Subject: =?utf-8?Q?3_new_QA_jobs_=E2=80=93_remote?=',
  'Date: Mon, 30 Nov 2026 08:00:00 +0000',
  'Content-Type: multipart/alternative; boundary="b1"',
  '',
  '--b1',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'view in browser',
  '--b1',
  'Content-Type: text/html; charset=utf-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  '<a href=3D"https://www.naukri.com/jd/qa?x=3D1&amp;y=3D2">QA Engineer</a> Remote &amp; full t=',
  'ime caf=C3=A9',
  '--b1--',
  '',
].join('\r\n');

test('app password: MIME parts and encoded headers are decoded', () => {
  const { headers, parts } = ap.parseMime(alertMail);
  assert.equal(ap.decodeWords(headers.from), 'Naukri Alerts <alerts@naukri.com>');
  assert.equal(ap.decodeWords(headers.subject), '3 new QA jobs – remote');
  assert.deepEqual(parts.map((p) => p.mimeType), ['text/plain', 'text/html']);
  assert.match(parts[1].text, /full time café/);
  const text = gmail.bestText(parts);
  assert.match(text, /QA Engineer \[https:\/\/www\.naukri\.com\/jd\/qa\?x=1&y=2\]/);
});

test('app password: base64 parts and SMTP dot-stuffing', () => {
  const raw = 'Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + Buffer.from('héllo').toString('base64');
  assert.equal(ap.parseMime(raw).parts[0].text, 'héllo');
  assert.equal(ap.dotStuff('a\n.b\r\n..c'), 'a\r\n..b\r\n...c\r\n');
  assert.equal(ap.quote('a"b\\c'), '"a\\"b\\\\c"');
});

test('app password: IMAP parser waits for the whole literal and the tagged reply', () => {
  const full = Buffer.from(`* 1 FETCH (BODY[] ${lit('ab\r\ncd')})\r\na1 OK done\r\n`, 'latin1');
  assert.equal(ap.parseImap(full.subarray(0, 25), 'a1').done, false);
  const r = ap.parseImap(full, 'a1');
  assert.equal(r.done, true);
  assert.equal(r.ok, true);
  assert.deepEqual(r.literals, ['ab\r\ncd']);
});

test('app password: IMAP search returns newest first with decoded headers, read-only', async () => {
  const log = [];
  const res = await ap.search('me@example.com', 'good pass', 'from:naukri newer_than:1d', 10, fakeImap({ 7: alertMail, 9: alertMail }, log));
  assert.deepEqual(res.map((m) => m.id), ['9', '7']);
  assert.equal(res[0].subject, '3 new QA jobs – remote');
  assert.ok(log.some((l) => l.includes('X-GM-RAW "from:naukri newer_than:1d"')));
  assert.ok(log.every((l) => !/STORE|EXPUNGE|COPY|MOVE|APPEND/.test(l)), 'never changes the mailbox');
  assert.ok(log.filter((l) => l.includes('FETCH')).every((l) => l.includes('BODY.PEEK')), 'does not mark as read');
});

test('app password: IMAP read and login failure', async () => {
  const m = await ap.readMessage('me@example.com', 'good pass', '7', fakeImap({ 7: alertMail }));
  assert.equal(m.from, 'Naukri Alerts <alerts@naukri.com>');
  assert.equal(m.parts.length, 2);
  await assert.rejects(ap.readMessage('me@example.com', 'good pass', '7 OR 1', fakeImap({})), /must be a number/);
  await assert.rejects(ap.readMessage('me@example.com', 'good pass', '8', fakeImap({})), /not found/);
  await assert.rejects(ap.search('me@example.com', 'bad', 'x', 5, fakeImap({})), /IMAP LOGIN failed: .*Invalid credentials/);
});

test('app password: a large search keeps one socket error listener, and a socket error fails the call', async () => {
  const msgs = {};
  for (let i = 1; i <= 30; i += 1) msgs[i] = alertMail;
  let sock;
  const connect = fakeImap(msgs);
  const res = await ap.search('me@example.com', 'good pass', 'x', 30, () => (sock = connect()));
  assert.equal(res.length, 30);
  assert.equal(sock.listenerCount('error'), 1);
  const broken = () => { const s = fakeSocket('* OK ready\r\n', () => ''); setTimeout(() => s.emit('error', new Error('ECONNRESET')), 5); return s; };
  await assert.rejects(ap.search('me@example.com', 'good pass', 'x', 5, broken), /ECONNRESET/);
});

function fakeSmtp(log, { authOk = true } = {}) {
  let inData = false;
  return () => fakeSocket('220 smtp.gmail.com ESMTP\r\n', (line) => {
    log.push(line);
    if (inData) { if (line === '.') { inData = false; return '250 2.0.0 OK queued\r\n'; } return ''; }
    if (line.startsWith('EHLO')) return '250-smtp.gmail.com\r\n250-AUTH LOGIN PLAIN\r\n250 SMTPUTF8\r\n';
    if (line.startsWith('AUTH')) return authOk ? '235 2.7.0 Accepted\r\n' : '535-5.7.8 Username and Password not accepted\r\n535 5.7.8 BadCredentials\r\n';
    if (line.startsWith('MAIL') || line.startsWith('RCPT')) return '250 OK\r\n';
    if (line === 'DATA') { inData = true; return '354 Go ahead\r\n'; }
    if (line === 'QUIT') return '221 bye\r\n';
    return '500 what\r\n';
  });
}

test('app password: SMTP sends to the one given address with the App Password', async () => {
  const log = [];
  const mime = gmail.buildMime({ to: 'me@example.com', from: 'me@example.com', subject: 'Report', html: '<p>x</p>', text: '.x' });
  const r = await ap.sendMail('me@example.com', 'good pass', 'me@example.com', mime, fakeSmtp(log));
  assert.deepEqual(r, { sent: true });
  assert.ok(log.includes('RCPT TO:<me@example.com>'));
  assert.equal(log.filter((l) => l.startsWith('RCPT')).length, 1);
  const auth = Buffer.from(log.find((l) => l.startsWith('AUTH PLAIN')).slice(11), 'base64').toString();
  assert.equal(auth, '\0me@example.com\0good pass');
  await assert.rejects(ap.sendMail('me@example.com', 'bad', 'me@example.com', mime, fakeSmtp([], { authOk: false })), /SMTP AUTH failed: 535 5\.7\.8 BadCredentials/);
});

test('gmail cli: App Password is used when set (spaces removed), as contact.email only; else OAuth', async () => {
  const profile = { contact: { email: 'me@example.com' } };
  const orig = ap.sendMail;
  const calls = [];
  ap.sendMail = async (...a) => { calls.push(a); return { sent: true }; };
  try {
    const t = cli.transport({ GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' }, profile);
    await t.send({ to: 'me@example.com', subject: 'R', html: '', text: '', attachments: [] });
  } finally { ap.sendMail = orig; }
  assert.equal(calls[0][0], 'me@example.com');
  assert.equal(calls[0][1], 'abcdefghijklmnop');
  assert.equal(calls[0][2], 'me@example.com');
  assert.match(calls[0][3], /^From: me@example\.com\r\nTo: me@example\.com\r\n/);
  await assert.rejects(cli.transport({}, profile).search('x', 1), /Gmail is not configured/);
});
