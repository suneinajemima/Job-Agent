'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { decide } = require('../.claude/hooks/guard-source-of-truth');

const root = path.resolve(__dirname, '..');
const call = (file) => ({ tool_name: 'Edit', tool_input: { file_path: file } });

test('guard blocks edits to the profile and master CV, relative or absolute', () => {
  assert.equal(decide(call('data/candidate-profile.json'), root, false).block, true);
  assert.equal(decide(call(path.join(root, 'cv', 'cv-content.json')), root, false).block, true);
  assert.equal(decide(call('DATA/Candidate-Profile.json'), root, false).block, true);
});

test('guard allows other files and the unlock switch', () => {
  assert.equal(decide(call('src/filters/eligibility.js'), root, false).block, false);
  assert.equal(decide(call('data/jobs/new-job.json'), root, false).block, false);
  assert.equal(decide(call('data/candidate-profile.json'), root, true).block, false);
  assert.equal(decide({}, root, false).block, false);
});

test('guard script exits 2 with a message when run as a hook, and 0 otherwise', () => {
  const run = (payload) => spawnSync('node', [path.join(root, '.claude', 'hooks', 'guard-source-of-truth.js')],
    { input: JSON.stringify(payload), cwd: root, env: { ...process.env, CLAUDE_PROJECT_DIR: root }, encoding: 'utf8' });
  const blocked = run(call('data/candidate-profile.json'));
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /source of truth/);
  assert.equal(run(call('src/report.js')).status, 0);
  assert.equal(spawnSync('node', [path.join(root, '.claude', 'hooks', 'guard-source-of-truth.js')], { input: 'not json', cwd: root, encoding: 'utf8' }).status, 0);
});

test('Claude Code project files exist and parse', () => {
  const fs = require('node:fs');
  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.json'), 'utf8'));
  assert.equal(settings.hooks.PreToolUse[0].matcher, 'Write|Edit');
  ['discover', 'tailor', 'review-package'].forEach((s) => {
    const body = fs.readFileSync(path.join(root, '.claude', 'skills', s, 'SKILL.md'), 'utf8');
    assert.ok(body.startsWith('---\n'), `${s} frontmatter first`);
    assert.match(body, /disable-model-invocation: true/);
  });
  const agent = fs.readFileSync(path.join(root, '.claude', 'agents', 'faithfulness-reviewer.md'), 'utf8');
  assert.match(agent, /^---\nname: faithfulness-reviewer\ndescription: /);
});
