'use strict';
const { htmlToText } = require('./text');

// Terms read on 2026-11-28 (github.com/remotive-com/remote-jobs-api): link back to the Remotive URL and
// name Remotive as the source; do not submit Remotive jobs to third-party job sites; jobs are delayed
// 24 hours; poll at most ~4 times a day (more than 2 requests a minute is blocked).
const BASE = 'https://remotive.com/api/remote-jobs';
const PARAMS = ['category', 'company_name', 'search', 'limit'];

function buildUrl(query = {}) {
  const u = new URL(BASE);
  PARAMS.forEach((k) => {
    if (query[k] !== undefined && query[k] !== '') u.searchParams.set(k, String(query[k]));
  });
  return u.toString();
}

/** Remotive dates carry no timezone; treat them as UTC. */
function toIso(value) {
  if (!value) return null;
  const s = String(value);
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(s);
  const d = new Date(hasZone ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function normalise(raw) {
  return {
    id: `remotive:${raw.id}`,
    source: 'remotive',
    sourceName: 'Remotive',
    url: raw.url,
    title: raw.title,
    company: raw.company_name || '',
    description: htmlToText(raw.description),
    location: raw.candidate_required_location || '',
    remoteBoard: true,
    postedAt: toIso(raw.publication_date),
    salaryText: raw.salary || '',
    jobType: raw.job_type || '',
    category: raw.category || '',
    attribution: `Source: Remotive (${raw.url})`,
  };
}

async function fetchRemotive(query, { fetchJson }) {
  const data = await fetchJson(buildUrl(query));
  if (!data || !Array.isArray(data.jobs)) throw new Error('Remotive: unexpected response (no "jobs" array)');
  return data.jobs.filter((j) => j && j.id && j.title && j.url).map(normalise);
}

module.exports = { fetchRemotive, normalise, buildUrl, toIso };
