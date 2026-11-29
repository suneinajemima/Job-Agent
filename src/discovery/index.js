'use strict';
const { fetchRemotive } = require('./remotive');
const { fetchRemoteOk } = require('./remoteok');
const { fetchJobicy } = require('./jobicy');
const { fetchHimalayas } = require('./himalayas');
const { fetchWeWorkRemotely } = require('./weworkremotely');
const { fetchCompanyBoard } = require('./ats');

const ADAPTERS = {
  remotive: fetchRemotive,
  remoteok: fetchRemoteOk,
  jobicy: fetchJobicy,
  himalayas: fetchHimalayas,
  weworkremotely: fetchWeWorkRemotely,
  companies: fetchCompanyBoard,
};

const dupKey = (j) => `${String(j.company).toLowerCase().trim()}|${String(j.title).toLowerCase().trim()}`;

function dedupe(jobs) {
  const seenIds = new Set();
  const seenKeys = new Set();
  return jobs.filter((j) => {
    if (seenIds.has(j.id) || seenKeys.has(dupKey(j))) return false;
    seenIds.add(j.id);
    seenKeys.add(dupKey(j));
    return true;
  });
}

/**
 * Runs every enabled source, one request per configured query, respecting each source's limits.
 * Never throws for a single failing source: failures are returned in `errors`.
 */
async function discover({ sourcesConfig, fetchJson, fetchText, limiter, clock }) {
  const jobs = [];
  const skipped = [];
  const errors = [];

  for (const [name, cfg] of Object.entries(sourcesConfig.sources)) {
    if (!cfg.enabled) continue;
    const adapter = ADAPTERS[name];
    if (!adapter) { errors.push({ source: name, error: 'no adapter for this source' }); continue; }

    const queries = cfg.queries && cfg.queries.length ? cfg.queries : [{}];
    const run = limiter.checkRun(name, cfg);
    if (!run.ok) { skipped.push({ source: name, query: 'all', reason: run.reason }); continue; }
    let ran = false;
    for (const query of queries) {
      let gate = limiter.check(name, cfg);
      if (!gate.ok && gate.waitMs > 0 && gate.waitMs <= (cfg.minIntervalMs || 0)) {
        await clock.sleep(gate.waitMs);
        gate = limiter.check(name, cfg);
      }
      if (!gate.ok) { skipped.push({ source: name, query, reason: gate.reason }); continue; }

      limiter.record(name); // count the attempt even if it fails
      if (!ran) { limiter.recordRun(name); ran = true; }
      try {
        jobs.push(...(await adapter(query, { fetchJson, fetchText })));
      } catch (err) {
        errors.push({ source: name, query, error: err.message });
      }
    }
  }
  limiter.save();
  return { jobs: dedupe(jobs), skipped, errors };
}

module.exports = { discover, dedupe };
