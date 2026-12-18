const fs = require('fs');
process.chdir('/home/runner/work/Job-Agent/Job-Agent');
const jobs = [
  ['Senior Quality Analyst', 'Sikich', 'senior-quality-analyst-sikich-india-5-to-10-years-211026013475', '5-10 years'],
  ['SDET (Quality Engineer)', 'Itexico', 'sdet-quality-engineer-itexico-remote-2-to-6-years-161226503480', '2-6 years'],
  ['Senior QA Engineer', 'Itester', 'senior-qa-engineer-itester-remote-5-to-8-years-161226503385', '5-8 years'],
  ['QA Automation Testing Engineer', 'Lumine Software Solutions', 'qa-automation-testing-engineer-lumine-software-solutions-remote-6-to-12-years-171226028404', '6-12 years'],
  ['Automation Tester', 'Tribolatech India', 'automation-tester-tribolatech-india-remote-6-to-11-years-161226503753', '6-11 years'],
  ['QA Engineer', 'DreamzTech', 'qa-engineer-dreamztech-kolkata-6-to-10-years-151226034816', '6-10 years'],
  ['Quality Engineer (Test Automation & Salesforce)', 'Veradigm (Allscripts India)', 'quality-engineer-test-automation-salesforce-veradigm-pune-3-to-4-years-171226028405', '3-4 years'],
  ['Functional Tester - Remote (Airline)', 'Kiash Solution', 'functional-tester-remote-airline-kiash-solution-bengaluru-5-to-10-years-161226026783', '5-10 years'],
];
const extra = [];
for (const [title, company, slug, exp] of jobs) {
  const id = (company + '-' + title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const url = 'https://www.naukri.com/jd/job-listings-' + slug;
  const j = {
    id, source: 'naukri', title, company, url,
    location: 'Remote (India, per Naukri alert)',
    postedAt: '2026-12-18', queuedOn: '2026-12-18',
    description: title + '\n' + company + '\nRemote\nExperience: ' + exp + '\nSeen in a Naukri job-alert email on 2026-12-18. The full description was not read (Naukri pages are not fetched).',
    confirmedStatements: [], applicationAnswers: {},
  };
  fs.writeFileSync('data/jobs/' + id + '.json', JSON.stringify(j, null, 2));
  extra.push({ title, company, url, where: 'Remote, listed on Naukri (India)', source: 'Naukri alert', verdict: 'India-remote', reason: 'Alert shows Remote, ' + exp + '; full description not read, check whether they accept candidates outside India.' });
}
fs.writeFileSync('output/extra-2026-12-18.json', JSON.stringify(extra, null, 2));
