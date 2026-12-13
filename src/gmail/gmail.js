'use strict';
// Minimal Gmail API client for unattended runs (GitHub Actions), where the claude.ai Gmail connector is
// not available. Node's built-in fetch, no packages. Needs GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and
// GMAIL_REFRESH_TOKEN (scopes gmail.readonly and gmail.send; see scripts/gmail-auth.js).
//
// Safety (CLAUDE.md): the only thing this module can send is the daily digest, and only to the
// candidate's own address (contact.email in data/candidate-profile.json). There is no "to" parameter.
const fs = require('node:fs');
const path = require('node:path');

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_ATTACH_BYTES = 18 * 1024 * 1024; // Gmail limit is 25 MB after base64 (+33%)

function credentials(env = process.env) {
  const c = { clientId: env.GMAIL_CLIENT_ID, clientSecret: env.GMAIL_CLIENT_SECRET, refreshToken: env.GMAIL_REFRESH_TOKEN };
  const missing = Object.entries(c).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Gmail is not configured (missing ${missing.map((k) => ({ clientId: 'GMAIL_CLIENT_ID', clientSecret: 'GMAIL_CLIENT_SECRET', refreshToken: 'GMAIL_REFRESH_TOKEN' })[k]).join(', ')}).`);
  return c;
}

async function accessToken(env = process.env, fetchImpl = fetch) {
  const c = credentials(env);
  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' }),
  });
  const j = await res.json();
  if (!res.ok || !j.access_token) throw new Error(`Gmail token refresh failed: ${j.error || res.status} ${j.error_description || ''}`.trim());
  return j.access_token;
}

async function api(token, url, init = {}, fetchImpl = fetch) {
  const res = await fetchImpl(url.startsWith('http') ? url : `${API}${url}`, {
    ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gmail API ${res.status}: ${(j.error && j.error.message) || 'request failed'}`);
  return j;
}

const b64urlDecode = (s) => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const header = (msg, name) => ((msg.payload && msg.payload.headers) || []).find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

/** HTML to readable text, keeping link targets (alert emails carry the job links in <a href>). */
function htmlToText(html) {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, inner) => `${inner} [${href.replace(/&amp;/g, '&')}]`)
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

/** Plain-text body of a Gmail API message (prefers text/plain, falls back to HTML converted to text). */
function messageText(msg) {
  const parts = [];
  const walk = (p) => { if (!p) return; parts.push(p); (p.parts || []).forEach(walk); };
  walk(msg.payload);
  return bestText(parts.filter((p) => p.body && p.body.data).map((p) => ({ mimeType: p.mimeType, text: b64urlDecode(p.body.data) })));
}

/** From decoded parts [{ mimeType, text }]: the plain text, or the HTML as text when it is much richer. */
function bestText(parts) {
  const plain = parts.find((p) => p.mimeType === 'text/plain');
  const html = parts.find((p) => p.mimeType === 'text/html');
  // Alert emails often have a useless text part ("view in browser"); take HTML when it is much richer.
  if (html && (!plain || html.text.length > 4 * plain.text.length)) return htmlToText(html.text);
  return plain ? plain.text : '';
}

async function search(query, max = 20, env = process.env, fetchImpl = fetch) {
  const token = await accessToken(env, fetchImpl);
  const list = await api(token, `/messages?q=${encodeURIComponent(query)}&maxResults=${Math.min(Number(max) || 20, 50)}`, {}, fetchImpl);
  const out = [];
  for (const m of list.messages || []) {
    const msg = await api(token, `/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`, {}, fetchImpl);
    out.push({ id: m.id, from: header(msg, 'From'), subject: header(msg, 'Subject'), date: header(msg, 'Date'), snippet: msg.snippet || '' });
  }
  return out;
}

async function read(id, env = process.env, fetchImpl = fetch) {
  const token = await accessToken(env, fetchImpl);
  const msg = await api(token, `/messages/${encodeURIComponent(id)}?format=full`, {}, fetchImpl);
  return { id, from: header(msg, 'From'), subject: header(msg, 'Subject'), date: header(msg, 'Date'), text: messageText(msg) };
}

const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const wrap76 = (b64) => b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();

/** RFC 2822 message: HTML body (+ text fallback) and PDF attachments. `to` is decided by the caller. */
function buildMime({ to, from = '', subject, html, text, attachments = [] }) {
  if (/[\r\n]/.test(to + from + subject)) throw new Error('header injection');
  const mixed = `mixed_${Date.now().toString(36)}`;
  const alt = `alt_${Date.now().toString(36)}`;
  const L = [
    ...(from ? [`From: ${from}`] : []), `To: ${to}`, `Subject: ${encodeHeader(subject)}`, 'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${mixed}"`, '',
    `--${mixed}`, `Content-Type: multipart/alternative; boundary="${alt}"`, '',
    `--${alt}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', wrap76(Buffer.from(text || '', 'utf8').toString('base64')),
    `--${alt}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', wrap76(Buffer.from(html || '', 'utf8').toString('base64')),
    `--${alt}--`,
  ];
  attachments.forEach((a) => {
    L.push(`--${mixed}`, `Content-Type: application/pdf; name="${a.filename}"`, `Content-Disposition: attachment; filename="${a.filename}"`,
      'Content-Transfer-Encoding: base64', '', wrap76(a.content.toString('base64')));
  });
  L.push(`--${mixed}--`, '');
  return L.join('\r\n');
}

/** Picks attachments up to the size budget; the rest are listed as skipped (they stay in the repo folders). */
function pickAttachments(files, nameOf, budget = MAX_ATTACH_BYTES) {
  let used = 0;
  const attached = [];
  const skipped = [];
  files.filter((f) => fs.existsSync(f)).forEach((f) => {
    const content = fs.readFileSync(f);
    if (used + content.length > budget) { skipped.push(f); return; }
    used += content.length;
    attached.push({ filename: nameOf(f), content });
  });
  return { attached, skipped };
}

/** Builds today's digest email for the candidate's own address. Pure apart from reading files. */
function digestEmail(root, date, { digestRun, attachmentName, profile }) {
  const to = profile && profile.contact && profile.contact.email;
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error('contact.email in the profile is missing or invalid');
  const d = digestRun(date, root);
  const html = fs.readFileSync(path.join(root, 'output', `digest-${d.date}.html`), 'utf8');
  const text = fs.readFileSync(path.join(root, 'output', `digest-${d.date}.md`), 'utf8');
  const { attached, skipped } = pickAttachments(d.attachments, attachmentName);
  const tailored = (d.tailored || d.applications || []).length;
  const untailored = (d.untailored || []).length;
  const subject = `QA job report ${d.date}: ${d.total} new jobs, ${tailored} tailored CVs${untailored ? `, ${untailored} not tailored (JD not read)` : ''}`;
  return { to, subject, html, text, attachments: attached, skipped, date: d.date };
}

async function sendRaw(mime, env = process.env, fetchImpl = fetch) {
  const token = await accessToken(env, fetchImpl);
  const raw = Buffer.from(mime, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return api(token, '/messages/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ raw }) }, fetchImpl);
}

module.exports = { credentials, accessToken, search, read, messageText, bestText, htmlToText, buildMime, pickAttachments, digestEmail, sendRaw, MAX_ATTACH_BYTES };
