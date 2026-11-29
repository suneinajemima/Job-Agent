'use strict';

/** Plain GET returning parsed JSON. Uses the built-in fetch of Node 20+. */
async function fetchJson(url, { userAgent, timeoutMs = 20000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Plain GET returning text (used for RSS feeds). */
async function fetchText(url, { userAgent, timeoutMs = 20000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

const makeFetchJson = (userAgent) => (url) => fetchJson(url, { userAgent });
const makeFetchText = (userAgent) => (url) => fetchText(url, { userAgent });

module.exports = { fetchJson, fetchText, makeFetchJson, makeFetchText };
