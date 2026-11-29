'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');

function readJson(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`Cannot read ${file}: ${err.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in ${file}: ${err.message}`);
  }
}

function requireField(obj, dotted, file) {
  const value = dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
    throw new Error(`${path.basename(file)}: missing required field "${dotted}"`);
  }
  return value;
}

/** Loads and validates the approved candidate profile (single source of truth). */
function loadProfile(file = path.join(ROOT, 'data', 'candidate-profile.json')) {
  const profile = readJson(file);
  [
    'identity.fullName',
    'contact.email',
    'contact.phoneUAE',
    'contact.whatsappIndia',
    'jobPreferences.targetTitles',
    'experience',
    'skills',
  ].forEach((f) => requireField(profile, f, file));
  if (profile.jobPreferences.remoteOnly !== true) {
    throw new Error(`${path.basename(file)}: jobPreferences.remoteOnly must be true`);
  }
  return profile;
}

/** Loads and validates automation rules. */
function loadRules(file = path.join(ROOT, 'config', 'rules.json')) {
  const rules = readJson(file);
  const { autoApply } = rules;
  requireField(rules, 'autoApply.minMatchScore', file);
  requireField(rules, 'autoApply.maxEmailsPerDay', file);
  requireField(rules, 'autoApply.maxApplicationsPerDay', file);
  if (autoApply.minMatchScore < 0 || autoApply.minMatchScore > 100) {
    throw new Error('rules.json: autoApply.minMatchScore must be between 0 and 100');
  }
  if (rules.safety && rules.safety.killSwitch === true) {
    // Not an error: callers must check isPaused() before sending anything.
  }
  return rules;
}

/** True when the kill switch is on; every sender must check this first. */
function isPaused(rules) {
  return Boolean(rules.safety && rules.safety.killSwitch);
}

module.exports = { loadProfile, loadRules, isPaused };
