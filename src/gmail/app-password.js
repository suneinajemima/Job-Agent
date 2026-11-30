'use strict';
// Gmail over IMAP (read alerts) and SMTP (send the digest) with a Google App Password, for the GitHub
// Actions run. No OAuth app or consent screen needed. Built-in tls only, no packages.
// Env: GMAIL_APP_PASSWORD (16 letters from myaccount.google.com/apppasswords). The account is the
// candidate's own address (contact.email). Sending is limited to that same address by the caller.
const tls = require('node:tls');

const connectTls = (host, port) => tls.connect({ host, port, servername: host });

// ---------- MIME parsing (for reading alert emails) ----------

function decodeQP(s) {
  const bytes = [];
  const str = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(str.slice(i + 1, i + 3))) { bytes.push(parseInt(str.slice(i + 1, i + 3), 16)); i += 2; }
    else bytes.push(...Buffer.from(str[i], 'utf8'));
  }
  return Buffer.from(bytes);
}

/** "=?UTF-8?B?...?=" and "=?utf-8?Q?...?=" header words to text. */
function decodeWords(s) {
  return String(s || '').replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=(\s+(?==\?))?/g, (m, cs, enc, data) => {
    const buf = /b/i.test(enc) ? Buffer.from(data, 'base64') : decodeQP(data.replace(/_/g, ' '));
    return buf.toString(/utf-?8/i.test(cs) ? 'utf8' : 'latin1');
  });
}

function splitHeaders(raw) {
  const i = raw.search(/\r?\n\r?\n/);
  const head = i < 0 ? raw : raw.slice(0, i);
  const body = i < 0 ? '' : raw.slice(i).replace(/^\r?\n\r?\n/, '');
  const headers = {};
  head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach((line) => {
    const c = line.indexOf(':');
    if (c > 0) { const k = line.slice(0, c).trim().toLowerCase(); if (!(k in headers)) headers[k] = line.slice(c + 1).trim(); }
  });
  return { headers, body };
}

const param = (h, name) => { const m = new RegExp(`${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, 'i').exec(h || ''); return m ? (m[2] !== undefined ? m[2] : m[1]) : ''; };

/** Flattens a raw RFC 822 message (as a latin1 string of bytes) into { headers, parts: [{ mimeType, text }] }. */
function parseMime(raw) {
  const top = splitHeaders(raw);
  const parts = [];
  const walk = ({ headers, body }) => {
    const ct = headers['content-type'] || 'text/plain';
    const type = ct.split(';')[0].trim().toLowerCase();
    if (type.startsWith('multipart/')) {
      const b = param(ct, 'boundary');
      if (!b) return;
      body.split(`--${b}`).slice(1).forEach((chunk) => {
        if (chunk.startsWith('--')) return;
        walk(splitHeaders(chunk.replace(/^\r?\n/, '')));
      });
      return;
    }
    if (!type.startsWith('text/')) return;
    const enc = (headers['content-transfer-encoding'] || '').toLowerCase();
    let buf;
    if (enc === 'base64') buf = Buffer.from(body.replace(/\s+/g, ''), 'base64');
    else if (enc === 'quoted-printable') buf = decodeQP(body);
    else buf = Buffer.from(body, 'latin1');
    const cs = param(ct, 'charset');
    parts.push({ mimeType: type, text: buf.toString(!cs || /utf-?8/i.test(cs) ? 'utf8' : 'latin1') });
  };
  walk(top);
  return { headers: top.headers, parts };
}

// ---------- IMAP ----------

const quote = (s) => `"${String(s).replace(/[\\"]/g, (c) => `\\${c}`)}"`;

/**
 * Splits an IMAP response buffer into lines and literals, and says whether the tagged reply has arrived.
 * Returns { done, ok, lines: [string], literals: [string] } (literals as latin1 strings of bytes).
 */
function parseImap(buf, tag) {
  const lines = [];
  const literals = [];
  let i = 0;
  while (i < buf.length) {
    const nl = buf.indexOf('\r\n', i, 'latin1');
    if (nl < 0) return { done: false, lines, literals };
    const line = buf.toString('latin1', i, nl);
    i = nl + 2;
    lines.push(line);
    const lit = /\{(\d+)\}$/.exec(line);
    if (lit) {
      const n = Number(lit[1]);
      if (i + n > buf.length) return { done: false, lines, literals };
      literals.push(buf.toString('latin1', i, i + n));
      i += n;
      continue;
    }
    if (line.startsWith(`${tag} `)) return { done: true, ok: line.startsWith(`${tag} OK`), lines, literals, status: line };
  }
  return { done: false, lines, literals };
}

class Imap {
  constructor(socket) {
    this.s = socket; this.buf = Buffer.alloc(0); this.n = 0; this.waiters = [];
    socket.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.pump(); });
    // One error listener for the whole session (not one per command), failing whatever is waiting.
    socket.on('error', (e) => { this.waiters.splice(0).forEach((w) => w.fail(e)); });
  }

  pump() { const w = this.waiters[0]; if (w && w.check()) this.waiters.shift(); }

  waitFor(check) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('IMAP timeout')), 60000);
      const fail = (e) => { clearTimeout(timer); reject(e); };
      this.waiters.push({ fail, check: () => { const r = check(); if (r) { clearTimeout(timer); resolve(r); return true; } return false; } });
      this.pump();
    });
  }

  greeting() {
    return this.waitFor(() => { const nl = this.buf.indexOf('\r\n'); if (nl < 0) return null; const l = this.buf.toString('latin1', 0, nl); this.buf = this.buf.subarray(nl + 2); return l; });
  }

  async cmd(text) {
    const tag = `a${(this.n += 1)}`;
    this.s.write(`${tag} ${text}\r\n`);
    const r = await this.waitFor(() => { const p = parseImap(this.buf, tag); if (!p.done) return null; this.buf = Buffer.alloc(0); return p; });
    if (!r.ok) throw new Error(`IMAP ${text.split(' ')[0]} failed: ${r.status.replace(/^\S+\s+/, '')}`);
    return r;
  }
}

async function withImap(user, pass, fn, connect = () => connectTls('imap.gmail.com', 993)) {
  const s = connect();
  const imap = new Imap(s);
  try {
    await imap.greeting();
    await imap.cmd(`LOGIN ${quote(user)} ${quote(pass)}`);
    await imap.cmd('SELECT "[Gmail]/All Mail"');
    return await fn(imap);
  } finally {
    try { s.write('z LOGOUT\r\n'); } catch { /* ignore */ }
    s.end();
  }
}

/** Gmail search syntax works through the X-GM-RAW extension. Newest first. */
async function search(user, pass, query, max = 20, connect) {
  return withImap(user, pass, async (imap) => {
    const r = await imap.cmd(`UID SEARCH X-GM-RAW ${quote(query)}`);
    const line = r.lines.find((l) => l.startsWith('* SEARCH')) || '';
    const uids = line.replace('* SEARCH', '').trim().split(/\s+/).filter(Boolean).map(Number).sort((a, b) => b - a).slice(0, Math.min(Number(max) || 20, 50));
    const out = [];
    for (const uid of uids) {
      const f = await imap.cmd(`UID FETCH ${uid} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])`);
      const { headers } = splitHeaders(f.literals[0] || '');
      out.push({ id: String(uid), from: decodeWords(headers.from), subject: decodeWords(headers.subject), date: headers.date || '', snippet: '' });
    }
    return out;
  }, connect);
}

async function readMessage(user, pass, id, connect) {
  if (!/^\d+$/.test(String(id))) throw new Error('message id must be a number from "search"');
  return withImap(user, pass, async (imap) => {
    const f = await imap.cmd(`UID FETCH ${id} (BODY.PEEK[])`);
    if (!f.literals[0]) throw new Error(`message ${id} not found`);
    const { headers, parts } = parseMime(f.literals[0]);
    return { id: String(id), from: decodeWords(headers.from), subject: decodeWords(headers.subject), date: headers.date || '', parts };
  }, connect);
}

// ---------- SMTP ----------

/** Lines starting with "." get an extra "." (RFC 5321 dot-stuffing); always ends with CRLF. */
const dotStuff = (mime) => `${mime.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')}${mime.endsWith('\r\n') ? '' : '\r\n'}`;

async function sendMail(user, pass, to, mime, connect = () => connectTls('smtp.gmail.com', 465)) {
  const s = connect();
  let buf = '';
  const waiters = [];
  const pump = () => {
    const m = /(?:^|\r\n)(\d{3}) [^\r\n]*\r\n$/.exec(buf);
    if (m && waiters.length) { const text = buf; buf = ''; waiters.shift()({ code: Number(m[1]), text }); }
  };
  s.on('data', (d) => { buf += d.toString('utf8'); pump(); });
  const reply = () => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('SMTP timeout')), 60000);
    s.once('error', reject);
    waiters.push((r) => { clearTimeout(t); resolve(r); });
    pump();
  });
  const step = async (line, want) => {
    if (line !== null) s.write(`${line}\r\n`);
    const r = await reply();
    if (r.code !== want) throw new Error(`SMTP ${line ? line.split(' ')[0] : 'greeting'} failed: ${r.text.trim().split('\r\n').pop()}`);
    return r;
  };
  try {
    await step(null, 220);
    await step('EHLO job-agent', 250);
    await step(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`).toString('base64')}`, 235);
    await step(`MAIL FROM:<${user}>`, 250);
    await step(`RCPT TO:<${to}>`, 250);
    await step('DATA', 354);
    s.write(dotStuff(mime));
    await step('.', 250);
    s.write('QUIT\r\n');
    return { sent: true };
  } finally { s.end(); }
}

module.exports = { parseMime, decodeWords, decodeQP, parseImap, quote, dotStuff, search, readMessage, sendMail };
