'use strict';
const { htmlToText, escapedHtmlToText } = require('./text');
const { isQaTitle } = require('../filters/eligibility');

// Company career pages through the applicant-tracking systems' official public job-board APIs
// (the same endpoints those companies use to show jobs on their own careers sites). No login, no scraping.
// Each query is one company: { ats: 'greenhouse' | 'lever' | 'ashby', board: '<board id>', name: '<Company>' }.
// Only QA / testing titles are kept, so we do not store whole boards.
const ENDPOINTS = {
  greenhouse: (b) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b)}/jobs?content=true`,
  lever: (b) => `https://api.lever.co/v0/postings/${encodeURIComponent(b)}?mode=json`,
  ashby: (b) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b)}`,
};

const WORKPLACE = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site', 'on-site': 'On-site' };
const workplaceWord = (v) => WORKPLACE[String(v || '').toLowerCase().replace(/\s+/g, '')] || '';
const iso = (v) => { const d = new Date(v); return v && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };
const joinLoc = (...parts) => parts.flat().filter(Boolean).join('; ');

function greenhouse(raw, q) {
  return {
    id: `greenhouse:${q.board}:${raw.id}`,
    url: raw.absolute_url,
    title: raw.title,
    company: raw.company_name || q.name || q.board,
    description: escapedHtmlToText(raw.content),
    location: (raw.location && raw.location.name) || '',
    postedAt: iso(raw.first_published || raw.updated_at),
  };
}

function lever(raw, q) {
  const c = raw.categories || {};
  const lists = (raw.lists || []).map((l) => `${l.text}\n${htmlToText(l.content)}`).join('\n');
  return {
    id: `lever:${q.board}:${raw.id}`,
    url: raw.hostedUrl,
    title: String(raw.text || '').replace(/^[\s​]+/, ''),
    company: q.name || q.board,
    description: [raw.descriptionPlain, lists, raw.additionalPlain].filter(Boolean).join('\n'),
    location: joinLoc(workplaceWord(raw.workplaceType), (c.allLocations && c.allLocations.length ? c.allLocations : [c.location])),
    postedAt: raw.createdAt ? new Date(Number(raw.createdAt)).toISOString() : null,
    applyUrl: raw.applyUrl || '',
  };
}

function ashby(raw, q) {
  const secondary = (raw.secondaryLocations || []).map((s) => s.location || s);
  return {
    id: `ashby:${q.board}:${raw.id}`,
    url: raw.jobUrl,
    title: raw.title,
    company: q.name || q.board,
    description: raw.descriptionPlain || htmlToText(raw.descriptionHtml),
    location: joinLoc(raw.isRemote ? 'Remote' : workplaceWord(raw.workplaceType), raw.location, secondary),
    postedAt: iso(raw.publishedAt),
    applyUrl: raw.applyUrl || '',
  };
}

const NORMALISERS = { greenhouse, lever, ashby };
const LIST = { greenhouse: (d) => d && d.jobs, lever: (d) => d, ashby: (d) => d && d.jobs };

function normalise(ats, raw, q) {
  const base = NORMALISERS[ats](raw, q);
  return {
    source: 'companies',
    sourceName: `${q.name || q.board} careers (${ats})`,
    remoteBoard: false, // a company board lists office jobs too, so the posting must say it is remote
    locationIsList: true, // the location field is a structured list of places, so it decides eligibility
    salaryText: '',
    attribution: `Source: ${q.name || q.board} careers page (${base.url})`,
    ...base,
  };
}

async function fetchCompanyBoard(query, { fetchJson }) {
  const ats = String(query.ats || '').toLowerCase();
  if (!ENDPOINTS[ats]) throw new Error(`unknown ATS "${query.ats}" for ${query.name || query.board}`);
  if (!query.board) throw new Error('company board entry has no "board" id');
  const list = LIST[ats](await fetchJson(ENDPOINTS[ats](query.board)));
  if (!Array.isArray(list)) throw new Error(`${query.name || query.board}: unexpected ${ats} response`);
  return list
    .filter((raw) => raw && (raw.title || raw.text) && isQaTitle(raw.title || raw.text))
    .filter((raw) => ats !== 'ashby' || raw.isListed !== false)
    .map((raw) => normalise(ats, raw, query))
    .filter((j) => j.url);
}

module.exports = { fetchCompanyBoard, normalise, ENDPOINTS };
