'use strict';
const { escapedHtmlToText } = require('./text');
const { isQaTitle } = require('../filters/eligibility');

// Enabled on 2026-11-29 at the user's request, relying on the We Work Remotely RSS page, which says the feed
// may be used with attribution. Its API terms are stricter (no storing), so we use the RSS feed only, credit
// We Work Remotely, link back to each job, and apply on WWR itself. One request returns the whole feed;
// only QA / testing titles are kept.
const FEED = 'https://weworkremotely.com/remote-jobs.rss';

const tag = (item, name) => {
  const m = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
};

function parseRss(xml) {
  return String(xml).split(/<item>/i).slice(1).map((chunk) => chunk.split(/<\/item>/i)[0]);
}

function normalise(item) {
  const fullTitle = escapedHtmlToText(tag(item, 'title'));
  const cut = fullTitle.indexOf(': ');
  const company = cut > 0 ? fullTitle.slice(0, cut) : '';
  const title = cut > 0 ? fullTitle.slice(cut + 2) : fullTitle;
  const url = tag(item, 'link') || tag(item, 'guid');
  const date = new Date(tag(item, 'pubDate'));
  const region = escapedHtmlToText(tag(item, 'region'));
  const country = escapedHtmlToText(tag(item, 'country'));
  return {
    id: `weworkremotely:${tag(item, 'guid') || url}`,
    source: 'weworkremotely',
    sourceName: 'We Work Remotely',
    url,
    title,
    company,
    description: escapedHtmlToText(tag(item, 'description')),
    location: [region, country].filter(Boolean).join(', '),
    remoteBoard: true,
    postedAt: Number.isNaN(date.getTime()) ? null : date.toISOString(),
    salaryText: '',
    category: escapedHtmlToText(tag(item, 'category')),
    jobType: escapedHtmlToText(tag(item, 'type')),
    attribution: `Source: We Work Remotely (${url})`,
  };
}

async function fetchWeWorkRemotely(_query, { fetchText }) {
  if (!fetchText) throw new Error('We Work Remotely: no text fetcher provided');
  const xml = await fetchText(FEED);
  if (!/<rss|<channel/i.test(xml)) throw new Error('We Work Remotely: unexpected response (not RSS)');
  return parseRss(xml).map(normalise).filter((j) => j.title && j.url && isQaTitle(j.title));
}

module.exports = { fetchWeWorkRemotely, parseRss, normalise };
