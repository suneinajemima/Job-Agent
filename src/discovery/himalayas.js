'use strict';
const { htmlToText } = require('./text');

// Terms read on 2026-11-29 (himalayas.app/docs/remote-jobs-api, himalayas.app/terms): show a visible link to the
// job on Himalayas as the source and keep applicationLink unchanged; do not pass jobs on to other job boards,
// aggregators, Google Jobs or LinkedIn; a personal agent acting for one person may use the API but must not
// collect or republish data in bulk; search results may be cached for up to 1 hour. We only run a few small
// searches (20 results each) and never republish anything.
const BASE = 'https://himalayas.app/jobs/api/search';

function buildUrl(query = {}) {
  const u = new URL(BASE);
  ['q', 'seniority', 'employment_type', 'sort', 'page'].forEach((k) => {
    if (query[k] !== undefined && query[k] !== '') u.searchParams.set(k, String(query[k]));
  });
  if (!u.searchParams.has('sort')) u.searchParams.set('sort', 'recent');
  return u.toString();
}

function salaryText(raw) {
  if (!raw.minSalary && !raw.maxSalary) return '';
  return `${raw.minSalary || '?'}-${raw.maxSalary || '?'} ${raw.currency || ''} ${raw.salaryPeriod || ''}`.replace(/\s+/g, ' ').trim();
}

function normalise(raw) {
  const countries = Array.isArray(raw.locationRestrictions) ? raw.locationRestrictions.filter(Boolean) : [];
  const url = raw.guid || raw.applicationLink;
  return {
    id: `himalayas:${raw.guid || `${raw.companySlug}:${raw.title}`}`,
    source: 'himalayas',
    sourceName: 'Himalayas',
    url,
    title: raw.title,
    company: raw.companyName || '',
    description: htmlToText(raw.description || raw.excerpt),
    // An empty restriction list means the job is open worldwide (Himalayas docs).
    location: countries.length ? countries.join(', ') : 'Worldwide',
    allowedCountries: countries,
    remoteBoard: true,
    postedAt: raw.pubDate ? new Date(Number(raw.pubDate) * 1000).toISOString() : null,
    salaryText: salaryText(raw),
    seniority: Array.isArray(raw.seniority) ? raw.seniority.join(', ') : '',
    applyUrl: raw.applicationLink || '',
    attribution: `Source: Himalayas (${url})`,
  };
}

async function fetchHimalayas(query, { fetchJson }) {
  const data = await fetchJson(buildUrl(query));
  if (!data || !Array.isArray(data.jobs)) throw new Error('Himalayas: unexpected response (no "jobs" array)');
  return data.jobs.filter((j) => j && j.title && (j.guid || j.applicationLink)).map(normalise);
}

module.exports = { fetchHimalayas, normalise, buildUrl };
