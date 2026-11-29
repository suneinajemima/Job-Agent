'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { letterBlocks, coverLetterFileName, isCoverLetterFile, packagePdfs } = require('../src/tailoring/cover-letter');

test('cover letter: splits paragraphs, bullets and sign-off lines without changing wording', () => {
  const text = 'Dear Hiring Team,\n\nI am applying.\nSecond line.\n\nHighlights:\n- One thing.\n- Two things.\n\nKind regards,\nSuneina Jemima Cheeran\n';
  assert.deepEqual(letterBlocks(text), [
    { type: 'para', lines: ['Dear Hiring Team,'] },
    { type: 'para', lines: ['I am applying.', 'Second line.'] },
    { type: 'para', lines: ['Highlights:'] },
    { type: 'bullet', text: 'One thing.' },
    { type: 'bullet', text: 'Two things.' },
    { type: 'para', lines: ['Kind regards,', 'Suneina Jemima Cheeran'] },
  ]);
  const words = (s) => s.replace(/^- /gm, '').split(/\s+/).filter(Boolean);
  const back = letterBlocks(text).flatMap((b) => (b.type === 'bullet' ? [b.text] : b.lines)).join(' ');
  assert.deepEqual(words(back), words(text));
});

test('cover letter: file name per company, and package PDFs are told apart', () => {
  assert.equal(coverLetterFileName('Acme Corp (partners)'), 'Suneina-Jemima-Cheeran-Cover-Letter-Acme-Corp-partners.docx');
  assert.ok(isCoverLetterFile('Suneina-Jemima-Cheeran-Cover-Letter-Acme.pdf'));
  assert.ok(!isCoverLetterFile('Suneina-Jemima-Cheeran-CV-Acme.pdf'));
  // Cover letter listed first must not be taken for the CV.
  assert.deepEqual(packagePdfs(['Suneina-Jemima-Cheeran-Cover-Letter-Acme.pdf', 'Suneina-Jemima-Cheeran-CV-Acme.pdf', 'x.docx']), {
    cv: 'Suneina-Jemima-Cheeran-CV-Acme.pdf', coverLetter: 'Suneina-Jemima-Cheeran-Cover-Letter-Acme.pdf',
  });
  assert.deepEqual(packagePdfs(['CV.pdf']), { cv: 'CV.pdf', coverLetter: null });
});
