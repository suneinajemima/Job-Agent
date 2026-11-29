'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateAll } = require('../src/report');

const mk = (over) => ({ id: 'x', source: 'remotive', sourceName: 'Remotive', title: 'QA Engineer', company: 'A', description: '', location: 'Worldwide', remoteBoard: true, ...over });

test('evaluateAll buckets jobs and counts reasons by plain-English label', () => {
  const jobs = [
    mk({ id: '1' }),
    mk({ id: '2', title: 'Chef' }),
    mk({ id: '3', title: 'SDET', location: 'USA Only' }),
    mk({ id: '4', title: 'Test Engineer', location: '' }),
  ];
  const { buckets, summary } = evaluateAll(jobs, {});
  assert.equal(buckets.pass.length, 1);
  assert.equal(buckets.reject.length, 2);
  assert.equal(buckets.uncertain.length, 1);
  assert.equal(summary.reasonCounts['Title is not a QA / testing role'], 1);
  assert.equal(summary.reasonCounts['Restricted to regions that exclude the UAE'], 1);
  assert.equal(summary.bySource.Remotive, 4);
});

test('QA-style titles that were rejected are listed separately', () => {
  const { summary } = evaluateAll([mk({ id: '3', title: 'SDET', location: 'USA Only' }), mk({ id: '2', title: 'Chef' })], {});
  assert.equal(summary.titleOkRejected.length, 1);
  assert.equal(summary.titleOkRejected[0].title, 'SDET');
});
