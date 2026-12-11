'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { decide } = require('../.claude/hooks/guard-browser');

const nav = (url) => ({ tool_name: 'mcp__playwright__browser_navigate', tool_input: { url } });

test('browser guard: company careers pages and job boards with feeds may be opened', () => {
  ['https://boards.greenhouse.io/acme/jobs/123', 'https://jobs.lever.co/acme/abc', 'https://remotive.com/remote/jobs/qa/1', 'https://careers.acme.com/qa']
    .forEach((u) => assert.equal(decide(nav(u)).block, false, u));
});

test('browser guard: LinkedIn, Indeed, Naukri, Naukri Gulf and Glassdoor are never opened', () => {
  ['https://www.linkedin.com/jobs/view/1', 'https://in.indeed.com/viewjob?jk=1', 'https://www.naukri.com/job-listings-x',
    'https://www.naukrigulf.com/x', 'https://www.glassdoor.co.in/job/x', 'https://lnkd.in/abc']
    .forEach((u) => assert.equal(decide(nav(u)).block, true, u));
});

test('browser guard: read-only, so typing, forms, uploads and scripts are blocked', () => {
  ['browser_type', 'browser_fill_form', 'browser_file_upload', 'browser_press_key', 'browser_evaluate', 'browser_run_code', 'browser_select_option']
    .forEach((t) => assert.equal(decide({ tool_name: `mcp__playwright__${t}`, tool_input: {} }).block, true, t));
  assert.equal(decide({ tool_name: 'mcp__playwright__browser_snapshot', tool_input: {} }).block, false);
  assert.equal(decide(nav('file:///C:/Users/x/secret.txt')).block, true);
  assert.equal(decide({ tool_name: 'Read', tool_input: {} }).block, false); // other tools are not this hook's business
});

test('browser guard: the hook script exits 2 on a blocked page', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', '.claude', 'hooks', 'guard-browser.js')], { input: JSON.stringify(nav('https://www.linkedin.com/jobs/view/1')) });
  assert.equal(r.status, 2);
  assert.match(String(r.stderr), /LinkedIn/);
});
