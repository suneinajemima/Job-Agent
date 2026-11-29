'use strict';
const fs = require('node:fs');

const realClock = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10); // UTC day

/**
 * Per-source politeness limits: a daily call cap and a minimum gap between calls.
 * State is kept in a small JSON file so limits survive restarts (file = null keeps it in memory).
 */
class RateLimiter {
  constructor({ file = null, clock = realClock } = {}) {
    this.file = file;
    this.clock = clock;
    this.state = {};
    if (file && fs.existsSync(file)) {
      try { this.state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.state = {}; }
    }
  }

  _entry(source) {
    const today = dayOf(this.clock.now());
    const e = this.state[source];
    if (!e || e.day !== today) this.state[source] = { day: today, calls: 0, lastCallAt: e ? e.lastCallAt : 0, lastRunAt: e ? e.lastRunAt || 0 : 0 };
    return this.state[source];
  }

  /** { ok, reason, waitMs } for the next call to `source`, given its config. */
  check(source, cfg) {
    const e = this._entry(source);
    if (cfg.maxCallsPerDay && e.calls >= cfg.maxCallsPerDay) {
      return { ok: false, reason: `daily cap reached (${e.calls}/${cfg.maxCallsPerDay} calls today, UTC)`, waitMs: 0 };
    }
    const wait = (e.lastCallAt || 0) + (cfg.minIntervalMs || 0) - this.clock.now();
    if (wait > 0) return { ok: false, reason: 'minimum interval between calls not yet elapsed', waitMs: wait };
    return { ok: true, reason: '', waitMs: 0 };
  }

  /** Some sources ask for at most one automated pass per period (cfg.minRunIntervalMs). */
  checkRun(source, cfg) {
    const e = this._entry(source);
    const wait = (e.lastRunAt || 0) + (cfg.minRunIntervalMs || 0) - this.clock.now();
    if (cfg.minRunIntervalMs && wait > 0) {
      return { ok: false, reason: `last pass was less than ${Math.round(cfg.minRunIntervalMs / 60000)} minutes ago (source asks for at most one pass per period)`, waitMs: wait };
    }
    return { ok: true, reason: '', waitMs: 0 };
  }

  recordRun(source) {
    this._entry(source).lastRunAt = this.clock.now();
  }

  record(source) {
    const e = this._entry(source);
    e.calls += 1;
    e.lastCallAt = this.clock.now();
  }

  save() {
    if (this.file) fs.writeFileSync(this.file, JSON.stringify(this.state, null, 2));
  }
}

module.exports = { RateLimiter, realClock };
