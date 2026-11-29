'use strict';
// Converts the tailored Word CV to PDF. Tries LibreOffice first, then Microsoft Word (Windows only).
// No new dependencies: both are external programs called with execFileSync.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Word's ExportAsFixedFormat with format 17 = PDF. Opened read-only, never shown, always quit.
function wordScript(docx, pdf) {
  return [
    '$ErrorActionPreference = "Stop"',
    '$w = New-Object -ComObject Word.Application',
    '$w.Visible = $false',
    'try {',
    `  $d = $w.Documents.Open(${psQuote(docx)}, $false, $true)`,
    `  $d.ExportAsFixedFormat(${psQuote(pdf)}, 17)`,
    '  $d.Close($false)',
    '} finally { $w.Quit() }',
  ].join('\n');
}

// Returns the converters to try, in order, as { name, cmd, args }.
function converters(docx, outDir, platform = process.platform) {
  const pdf = path.join(outDir, path.basename(docx).replace(/\.docx$/i, '.pdf'));
  const list = [];
  const sofficeArgs = ['--headless', '--convert-to', 'pdf', '--outdir', outDir, docx];
  list.push({ name: 'LibreOffice', cmd: 'soffice', args: sofficeArgs });
  if (platform === 'win32') {
    list.push({ name: 'LibreOffice', cmd: 'C:\\Program Files\\LibreOffice\\program\\soffice.exe', args: sofficeArgs });
    list.push({
      name: 'Microsoft Word',
      cmd: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wordScript(docx, pdf)],
    });
  }
  return { pdf, list };
}

// Tries each converter until the PDF exists. Returns { ok, pdf, via, errors }.
function convertToPdf(docx, outDir, { exec = execFileSync, exists = fs.existsSync, platform = process.platform } = {}) {
  const { pdf, list } = converters(docx, outDir, platform);
  const errors = [];
  for (const c of list) {
    try {
      exec(c.cmd, c.args, { stdio: 'pipe', timeout: 120000 });
      if (exists(pdf)) return { ok: true, pdf, via: c.name, errors };
      errors.push(`${c.name}: finished but no PDF was written`);
    } catch (err) {
      errors.push(`${c.name} (${c.cmd}): ${err.code || err.message.split('\n')[0]}`);
    }
  }
  return { ok: false, pdf, via: null, errors };
}

module.exports = { convertToPdf, converters, wordScript };
