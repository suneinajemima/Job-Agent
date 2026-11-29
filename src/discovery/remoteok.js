'use strict';
const { htmlToText } = require('./text');

// Terms read on 2026-11-28 (legal notice inside the feed, and remoteok.com/legal): link back to the job
// URL on Remote OK with a normal (followed) link and name Remote OK as the source; do not use its logo.
// The first element of the feed is a legal notice, not a job.
const ENDPOINT = 'https://remoteok.com/api';

function cleanUrl(value) {
  try {
    const u = new URL(value);
    u.hostname = u.hostname.toLowerCase(); // the feed sometimes returns "remoteOK.com"
    return u.toString();
  } catch {
    return value;
  }
}

function postedAt(raw) {
  if (raw.date) {
    const d = new Date(raw.date);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (raw.epoch) return new Date(Number(raw.epoch) * 1000).toISOString();
  return null;
}

function salaryText(raw) {
  const min = Number(raw.salary_min) || 0;
  const max = Number(raw.salary_max) || 0;
  if (!min && !max) return '';
  // The feed does not state currency or period, so we do not invent them.
  return `${min || '?'}-${max || '?'} (currency and period not stated by source)`;
}

function normalise(raw) {
  const url = cleanUrl(raw.url || `https://remoteok.com/remote-jobs/${raw.slug || raw.id}`);
  return {
    id: `remoteok:${raw.id}`,
    source: 'remoteok',
    sourceName: 'Remote OK',
    url,
    title: raw.position || raw.title,
    company: raw.company || '',
    description: htmlToText(raw.description),
    location: raw.location || '',
    remoteBoard: true,
    postedAt: postedAt(raw),
    salaryText: salaryText(raw),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    applyUrl: raw.apply_url || '',
    attribution: `Source: Remote OK (${url})`,
  };
}

async function fetchRemoteOk(_query, { fetchJson }) {
  const data = await fetchJson(ENDPOINT);
  if (!Array.isArray(data)) throw new Error('Remote OK: unexpected response (not an array)');
  return data.filter((j) => j && j.id && (j.position || j.title)).map(normalise);
}

module.exports = { fetchRemoteOk, normalise, cleanUrl };
