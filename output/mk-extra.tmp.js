const fs = require('fs');
const today = '2026-12-21';
const J = [
  ['Elastic', 'AI QA & Evaluation Engineer', 'https://remotive.com/remote/jobs/qa/ai-qa-evaluation-engineer-5672717', 'Worldwide', 'web search (Remotive)', 'apply', 'Listed worldwide; AI/ML test strategy, accuracy, bias, regression testing', 'Remote (worldwide). Designing test strategies for AI/ML systems incl. accuracy, bias, robustness and regression testing; LangSmith-type tools. Full description not read (web search snippet only).'],
  ['Scopic', 'AI Evaluation Engineer', 'https://remotive.com/remote/jobs/artificial-intelligence/ai-evaluation-engineer-6254060', 'Worldwide', 'web search (Remotive)', 'check', 'Listed worldwide; contract; confirm it is software testing, not only ML evaluation', 'Remote (worldwide), contract. Build evaluation, testing and observability infrastructure for production AI agents. Full description not read (web search snippet only).'],
  ['IgniteTech (Crossover)', 'AI-First QA Automation Engineer', 'https://crossover.com/jobs/5478/ignitetech/ai-first-qa-automation-engineer', 'Any country', 'web search (Crossover)', 'apply', 'Crossover roles are open to any country; QA automation with AI tools', 'Remote, open to any country. QA automation, Selenium, Python/Java/JavaScript, AI tools for QA, about 2 years experience. Full description not read (web search snippet only).'],
  ['Mitratech India', 'Software Engineer III, In Test', 'https://www.naukri.com/jd/job-listings-software-engineer-iii-in-test-mitratech-india-hyderabad-5-to-10-years-160926031501', 'India (Hyderabad)', 'Naukri alert', 'India-remote', 'Alert says Remote; India-based; 5-10 years; check if non-India candidates are accepted', 'Remote. Hyderabad, India. 5 to 10 years experience. Full description was not read (alert email only).'],
  ['McFadyen Digital', 'Senior QA Analyst | AI-Assisted QA - Remote', 'https://www.naukri.com/jd/job-listings-senior-qa-analyst-ai-assisted-qa-remote-mcfadyen-digital-thiruvananthapuram-6-to-10-years-181226012632', 'India', 'Naukri alert', 'India-remote', 'Remote, India listing; 6-10 years; AI-assisted QA', 'Remote. Thiruvananthapuram, India. 6 to 10 years experience. AI-assisted QA. Full description was not read (alert email only).'],
  ['Azodha', 'QA Lead : AI_Native Care Orchestration Platform', 'https://www.jobleads.com/in/job/qa-lead-ai-native-care-orchestration-platform--pune--e1210ca15a69213231617e0f17cb21564', 'India (Pune)', 'JobLeads alert', 'India-remote', 'Pune | Remote; lead role, check seniority', 'Pune | Remote. Full-time. QA Lead for an AI-native care orchestration platform. Full description was not read (alert email only).'],
];
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const extra = [];
for (const [company, title, url, where, source, verdict, reason, description] of J) {
  extra.push({ title, company, url, where, source, verdict, reason });
  const id = slug(company + '-' + title);
  fs.writeFileSync('data/jobs/' + id + '.json', JSON.stringify({ id, source, title, company, url, location: 'Remote', postedAt: today, queuedOn: today, description, confirmedStatements: [], applicationAnswers: {} }, null, 2));
}
fs.writeFileSync('output/extra-' + today + '.json', JSON.stringify(extra, null, 2));
