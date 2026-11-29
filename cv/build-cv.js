// Usage: node build-cv.js [content.json] [output.docx]
// Builds the CV in the layout of the original PDF (Roboto, Letter, 0.5in side margins).
// Tailoring = swap text in the content JSON. This script never changes the layout.
const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, ExternalHyperlink, TabStopType,
  BorderStyle, AlignmentType, LevelFormat, HeadingLevel,
} = require('docx');

const contentPath = process.argv[2] || 'cv-content.json';
const outPath = process.argv[3] || 'cv-master.docx';
const c = JSON.parse(fs.readFileSync(contentPath, 'utf8'));

const FONT = 'Roboto';
const TEXT_W = 10800;     // 12240 page width - 2 x 720 margins
const INDENT = 220;       // content indent used under each section heading
const run = (text, o = {}) => new TextRun({ text, font: FONT, color: '000000', ...o });

const heading = (text) => new Paragraph({
  heading: HeadingLevel.HEADING_1,
  border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000', space: 1 } },
  children: [run(text, { bold: true, smallCaps: true, size: 28 })],
});

const bullet = (text) => new Paragraph({
  numbering: { reference: 'bul', level: 0 },
  spacing: { after: 40 },
  children: [run(text, { size: 18 })],
});

const leftRight = (left, right, opts) => new Paragraph({
  tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W }],
  indent: { left: INDENT },
  spacing: { before: opts.before || 0, after: opts.after || 0 },
  keepNext: true,
  children: [
    run(left, { size: 20, bold: opts.leftBold, italics: opts.leftItalic }),
    run('\t'),
    run(right, { size: opts.rightSize || 20, italics: opts.rightItalic }),
  ],
});

const children = [];

// Header
children.push(new Paragraph({
  alignment: AlignmentType.CENTER, spacing: { after: 0 },
  children: [run(c.name, { bold: true, size: 50 })],
}));
children.push(new Paragraph({
  alignment: AlignmentType.CENTER, spacing: { after: 60 },
  children: [run(c.headline, { bold: true, size: 20 })],
}));
const contactRuns = [];
c.contact.forEach((item, i) => {
  if (i > 0) contactRuns.push(run(' | ', { size: 17 }));
  if (item.url) {
    contactRuns.push(new ExternalHyperlink({ link: item.url, children: [run(item.text, { size: 17 })] }));
  } else {
    contactRuns.push(run(item.text, { size: 17 }));
  }
});
children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: contactRuns }));

// Summary
children.push(heading('Summary'));
children.push(new Paragraph({ spacing: { after: 40 }, children: [run(c.summary, { size: 20 })] }));

// Technical skills
children.push(heading('Technical Skills'));
c.skills.forEach((s) => children.push(new Paragraph({
  indent: { left: INDENT }, spacing: { after: 70 },
  children: [run(s.label, { bold: true, size: 18 }), run(s.text, { size: 18 })],
})));

// Work experience
children.push(heading('Work Experience'));
c.experience.forEach((job, i) => {
  children.push(leftRight(job.title, job.dates, { leftBold: true, before: i === 0 ? 40 : 160 }));
  children.push(leftRight(job.company, job.tech, { leftItalic: true, rightItalic: true, after: 40 }));
  job.bullets.forEach((b) => children.push(bullet(b)));
});

// Education
children.push(heading('Education'));
c.education.forEach((e, i) => {
  children.push(leftRight(e.institution, e.location, { leftBold: true, before: i === 0 ? 60 : 100 }));
  children.push(leftRight(e.degree, e.years, { leftItalic: true, rightItalic: true, after: 20 }));
});

// Certifications
children.push(heading('Certifications'));
c.certifications.forEach((t) => children.push(bullet(t)));

// Publications
children.push(heading('Publications'));
c.publications.forEach((p) => {
  const runs = [];
  p.lines.forEach((line, i) => {
    runs.push(run(line, { size: 18, break: i > 0 ? 1 : 0 }));
  });
  children.push(new Paragraph({
    numbering: { reference: 'bul', level: 0 }, spacing: { after: 40 }, children: runs,
  }));
});

// Achievements (heading kept in capitals exactly as in the original)
children.push(heading('ACHIEVEMENTS'));
c.achievements.forEach((t) => children.push(bullet(t)));

const doc = new Document({
  creator: c.name,
  title: `${c.name} - Resume`,
  styles: {
    default: { document: { run: { font: FONT, size: 18, color: '000000' } } },
    paragraphStyles: [{
      id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
      run: { font: FONT, size: 28, bold: true, smallCaps: true, color: '000000' },
      paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 0 },
    }],
  },
  numbering: {
    config: [{
      reference: 'bul',
      levels: [{
        level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 400, hanging: 160 } }, run: { font: FONT, size: 18 } },
      }],
    }],
  },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 560, bottom: 560, left: 720, right: 720 } } },
    children,
  }],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(outPath, buf);
  console.log('Wrote', outPath);
});
