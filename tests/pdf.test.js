'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { convertToPdf, converters, wordScript } = require('../src/tailoring/pdf');

const dir = path.join('C:', 'out', "O'Brien");
const docx = path.join(dir, 'CV-Acme.docx');
const fail = (code) => () => { const e = new Error('fail'); e.code = code; throw e; };

test('pdf: Windows tries LibreOffice, then Microsoft Word', () => {
  const { pdf, list } = converters(docx, dir, 'win32');
  assert.equal(pdf, path.join(dir, 'CV-Acme.pdf'));
  assert.deepEqual(list.map((c) => c.name), ['LibreOffice', 'LibreOffice', 'Microsoft Word']);
  assert.equal(list[2].cmd, 'powershell.exe');
});

test('pdf: other platforms only try LibreOffice', () => {
  assert.deepEqual(converters(docx, dir, 'linux').list.map((c) => c.name), ['LibreOffice']);
});

test('pdf: falls back to Word when LibreOffice is missing', () => {
  const calls = [];
  const exec = (cmd) => { calls.push(cmd); if (cmd !== 'powershell.exe') fail('ENOENT')(); };
  const r = convertToPdf(docx, dir, { exec, exists: () => calls.includes('powershell.exe'), platform: 'win32' });
  assert.equal(r.ok, true);
  assert.equal(r.via, 'Microsoft Word');
  assert.equal(r.errors.length, 2);
});

test('pdf: reports failure instead of hiding it', () => {
  const r = convertToPdf(docx, dir, { exec: fail('ENOENT'), exists: () => false, platform: 'win32' });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
});

test('pdf: a converter that exits cleanly but writes nothing does not count', () => {
  const r = convertToPdf(docx, dir, { exec: () => {}, exists: () => false, platform: 'linux' });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /no PDF/);
});

test('pdf: Word script quotes paths safely and opens read-only', () => {
  const s = wordScript(docx, path.join(dir, 'CV-Acme.pdf'));
  assert.ok(s.includes("O''Brien"));
  assert.match(s, /Documents\.Open\(.+, \$false, \$true\)/);
  assert.match(s, /ExportAsFixedFormat\(.+, 17\)/);
  assert.match(s, /\$w\.Quit\(\)/);
});
