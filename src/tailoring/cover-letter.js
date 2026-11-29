'use strict';
// Helpers for the cover letter Word/PDF file. The letter text itself comes from drafts.coverLetter
// (and is checked by the faithfulness guardrail); this only lays it out, it never changes wording.

/**
 * Splits the letter into blocks for the Word file: { type: 'para', lines } or { type: 'bullet', text }.
 * Blank lines separate paragraphs, "- " lines are bullets, other consecutive lines stay together
 * as separate lines of one paragraph (for example "Kind regards," + name).
 */
function letterBlocks(text) {
  const blocks = [];
  let para = null;
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { para = null; continue; }
    if (/^- /.test(line)) { blocks.push({ type: 'bullet', text: line.slice(2) }); para = null; continue; }
    if (para) para.lines.push(line);
    else { para = { type: 'para', lines: [line] }; blocks.push(para); }
  }
  return blocks;
}

/** "Acme Corp (partners)" -> "Suneina-Jemima-Cheeran-Cover-Letter-Acme-Corp-partners.docx" */
const coverLetterFileName = (company) =>
  `Suneina-Jemima-Cheeran-Cover-Letter-${String(company || 'Company').replace(/\W+/g, '-').replace(/^-+|-+$/g, '')}.docx`;

const isCoverLetterFile = (name) => /Cover-Letter/i.test(String(name));

/** Picks the CV PDF and the cover letter PDF from a package folder's file list. */
function packagePdfs(files) {
  const pdfs = (files || []).filter((f) => /\.pdf$/i.test(f));
  return {
    cv: pdfs.find((f) => !isCoverLetterFile(f)) || null,
    coverLetter: pdfs.find((f) => isCoverLetterFile(f)) || null,
  };
}

module.exports = { letterBlocks, coverLetterFileName, isCoverLetterFile, packagePdfs };
