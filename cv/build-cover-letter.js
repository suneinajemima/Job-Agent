// Usage: node build-cover-letter.js <cover-letter.md> <cv-content.json> <output.docx>
// Lays out the drafted cover letter as a Word file (Roboto, Letter, 1in margins) with the CV's name and
// contact line as the header. The wording is copied from cover-letter.md exactly; nothing is added.
const fs = require('fs');
const { Document, Packer, Paragraph, TextRun, ExternalHyperlink, LevelFormat, AlignmentType } = require('docx');
const { letterBlocks } = require('../src/tailoring/cover-letter');

const [letterPath, contentPath, outPath] = process.argv.slice(2);
if (!letterPath || !contentPath || !outPath) {
  console.error('Usage: node build-cover-letter.js <cover-letter.md> <cv-content.json> <output.docx>');
  process.exit(1);
}
const letter = fs.readFileSync(letterPath, 'utf8');
const c = JSON.parse(fs.readFileSync(contentPath, 'utf8'));

const FONT = 'Roboto';
const run = (text, o = {}) => new TextRun({ text, font: FONT, color: '000000', size: 21, ...o });

const contact = [];
(c.contact || []).forEach((x, i) => {
  if (i) contact.push(run('  |  ', { size: 17 }));
  contact.push(x.url ? new ExternalHyperlink({ link: x.url, children: [run(x.text, { size: 17 })] }) : run(x.text, { size: 17 }));
});

const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const children = [
  new Paragraph({ alignment: AlignmentType.CENTER, children: [run(String(c.name || ''), { bold: true, size: 32 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, children: contact }),
  new Paragraph({ spacing: { after: 240 }, children: [run(date)] }),
];
for (const b of letterBlocks(letter)) {
  if (b.type === 'bullet') {
    children.push(new Paragraph({ numbering: { reference: 'bul', level: 0 }, spacing: { after: 80 }, children: [run(b.text)] }));
  } else {
    const runs = b.lines.flatMap((l, i) => (i ? [run(l, { break: 1 })] : [run(l)]));
    children.push(new Paragraph({ spacing: { before: 120, after: 120 }, children: runs }));
  }
}

const doc = new Document({
  numbering: {
    config: [{
      reference: 'bul',
      levels: [{
        level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 400, hanging: 200 } }, run: { font: FONT, size: 21 } },
      }],
    }],
  },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1440, right: 1440 } } },
    children,
  }],
});

Packer.toBuffer(doc).then((buf) => fs.writeFileSync(outPath, buf));
