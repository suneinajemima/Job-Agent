'use strict';
const { htmlToText } = require('./text');

// Terms read on 2026-11-29 (jobicy.com/jobs-rss-feed, github.com/Jobicy/remote-jobs-api): credit Jobicy as the
// original source and keep the canonical Jobicy URL; storing and caching is allowed; start an automated pass
// no more than once per hour; scraping outside the API is prohibited. Only jobs from the last 7 days are returned.
const BASE = 'https://jobicy.com/api/jobs';
const PARAMS = ['count', 'tag', 'geo', 'industry'];

function buildUrl(query = {}) {
  const u = new URL(BASE);
  u.searchParams.set('count', String(query.count || 100));
  PARAMS.filter((k) => k !== 'count').forEach((k) => {
    if (query[k] !== undefined && query[k] !== '') u.searchParams.set(k, String(query[k]));
  });
  return u.toString();
}

function salaryText(raw) {
  if (!raw.salaryMin && !raw.salaryMax) return '';
  return `${raw.salaryMin || '?'}-${raw.salaryMax || '?'} ${raw.salaryCurrency || ''} ${raw.salaryPeriod || ''}`.replace(/\s+/g, ' ').trim();
}

function normalise(raw) {
  const date = raw.pubDate ? new Date(raw.pubDate) : null;
  return {
    id: `jobicy:${raw.id}`,
    source: 'jobicy',
    sourceName: 'Jobicy',
    url: raw.url,
    title: raw.jobTitle,
    company: raw.companyName || '',
    description: htmlToText(raw.jobDescription || raw.jobExcerpt),
    location: String(raw.jobGeo || '').replace(/\s*,\s*/g, ', '),
    remoteBoard: true,
    postedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    salaryText: salaryText(raw),
    jobType: Array.isArray(raw.jobType) ? raw.jobType.join(', ') : raw.jobType || '',
    attribution: `Source: Jobicy (${raw.url})`,
  };
}

async function fetchJobicy(query, { fetchJson }) {
  const data = await fetchJson(buildUrl(query));
  if (!data || !Array.isArray(data.jobs)) throw new Error('Jobicy: unexpected response (no "jobs" array)');
  return data.jobs.filter((j) => j && j.id && j.jobTitle && j.url).map(normalise);
}

module.exports = { fetchJobicy, normalise, buildUrl };
