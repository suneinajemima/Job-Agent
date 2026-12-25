const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const cv = require(path.join(root, 'cv/cv-content.json'));
const edit = (id, fn) => {
  const file = path.join(root, 'data/jobs', `${id}.json`);
  const job = JSON.parse(fs.readFileSync(file));
  fn(job);
  fs.writeFileSync(file, JSON.stringify(job, null, 2) + '\n');
};
for (const id of ['usk-consultants-senior-test-engineer-permanent-remote', 'digitechserve-automation-test-engineer', 'norima-consulting-guidewire-qa-engineer', 'revvity-sr-qa-automation-engineer']) {
  edit(id, (j) => { j.roleCheck = { testing: true }; });
}
const b = (role, i, text) => ({ role, from: cv.experience[role].bullets[i], text });
const P = (point, coveredBy) => ({ point, coveredBy });

edit('bitfinex-qa-automation-engineer', (j) => {
  j.description = [
    'QA Automation Engineer - (100% remote Worldwide - UTC+7/+9)',
    "You'll own Cypress E2E test coverage for the Bitfinex web platform. Most of your time goes into building and maintaining automated test suites. The rest covers manual testing on releases and contributing to REST API automation alongside the team.",
    'Write, maintain, and expand Cypress tests across the web platform',
    'Investigate and debug test failures — reproduce issues manually when needed to understand root cause',
    'Execute manual regression testing on releases',
    'Contribute to REST API test automation using Mocha and Chai',
    'Work with the team to increase overall coverage methodically over time',
    'Support the gradual improvement of CI/CD pipeline integration (TeamCity)',
    'At least 2-5 years of experience in relevant positions like QA Automation Engineer, SDET, QA Engineer',
    'Solid JavaScript/TypeScript skills — you write clean, readable test code',
    'Experience with Cypress; familiarity with Cucumber/BDD is a plus',
    'Comfortable with REST API concepts and test automation (Mocha, Chai, or similar)',
    'GitHub proficiency — branching, PRs, code review',
    'A bias toward understanding why a test fails, not just making it green',
    'You can work independently and communicate blockers clearly',
    'TeamCity or similar CI/CD experience',
    'REST/WebSocket API testing at a financial or crypto platform',
    'Familiarity with trading concepts — margin, funding, order types, regional restrictions',
    'Exposure to mobile test automation',
  ].join('\n');
  j.descriptionSource = 'https://joinsaarthi.com/jobs/bitfinex/qa-automation-engineer-100-remote-worldwide-utc79-london/307b49b7-2811-479e-ae8f-f311951d1b51 (read 2026-12-25)';
  j.roleCheck = { testing: true };
  j.cvRewrite = {
    summary: 'QA Automation Engineer with 4+ years of experience in test automation and REST API test automation across e-commerce and Salesforce applications. Strong JavaScript/TypeScript, Playwright, Selenium, REST Assured, SQL and CI/CD skills, building maintainable frameworks using POM and fixtures. Experienced in integrating Generative AI, LLMs, AI Agents and Model Context Protocol (MCP) into Playwright-based testing workflows, with hands-on LLM evaluation using DeepEval.',
    bullets: [
      b(2, 0, 'Executed UI and regression testing across web applications using Selenium, ensuring cross-browser compatibility and responsive behavior and contributing to a 30% increase in regression automation coverage across 80+ workflows.'),
      b(2, 5, 'Logged and tracked 200+ defects in Jira with detailed steps to reproduce issues, logs, and screenshots/videos, while collaborating with Product, Development, and QA teams to improve defect resolution efficiency by 20%.'),
    ],
    keySkills: ['test coverage', 'automated test suites', 'REST API automation', 'REST API concepts', 'debug test failures', 'root cause', 'increase overall coverage', 'CI/CD pipeline integration', 'web platform', 'GitHub'],
    jdPoints: [
      P('test coverage', 'Infosys SQE: regression automation coverage'),
      P('web platform', 'Infosys SQE: web applications'),
      P('automated test suites', 'Infosys Analyst: automation frameworks'),
      P('REST API automation', 'Infosys Analyst: API testing; RestAssured'),
      P('REST API test automation', 'summary'),
      P('REST API concepts', 'Infosys SQE: API testing'),
      P('debug test failures', 'Infosys Analyst: debugging'),
      P('reproduce issues', 'Infosys SQE: Jira defects bullet'),
      P('root cause', 'Qburst: failure analysis'),
      P('increase overall coverage', 'Infosys SQE: coverage bullet'),
      P('CI/CD pipeline integration', 'skills: GitHub Actions pipelines'),
      P('JavaScript/TypeScript', 'summary'),
      P('test automation', 'summary'),
      P('GitHub', 'skills'),
      P('Cypress', null), P('Mocha', null), P('Chai', null), P('TeamCity', null), P('Cucumber/BDD', null),
      P('manual regression testing', null), P('WebSocket', null), P('code review', null), P('mobile test automation', null),
    ],
  };
});

edit('lorven-tech-qa-automation-playwright-typescript', (j) => {
  j.roleCheck = { testing: true };
  j.cvRewrite = {
    summary: 'QA Automation Engineer with 4+ years of experience in Playwright and TypeScript/JavaScript, covering UI & API Testing, AI-Augmented Testing and LLM Metrics. Experienced in integrating Generative AI, LLMs, AI Agents and Model Context Protocol (MCP) into Playwright-based testing workflows, building maintainable frameworks using POM and fixtures, with hands-on LLM evaluation using DeepEval.',
    bullets: [
      b(1, 0, 'Designed end-to-end automation frameworks in Playwright for UI, API, and functional testing, including cross-browser UI tests, cutting execution time by 40%.'),
      b(2, 5, 'Logged and tracked 200+ defects in Jira with detailed reproduction steps, logs, and screenshots/videos, while working closely with developers, product managers and testers in Product, Development, and QA teams to improve defect resolution efficiency by 20%.'),
    ],
    keySkills: ['Playwright', 'TypeScript', 'Claude', 'AI-Augmented Testing', 'UI & API Testing', 'LLM Metrics', 'fixtures', 'software testing life cycle'],
    jdPoints: [
      P('Playwright', 'summary'), P('TypeScript', 'summary'),
      P('Claude', 'Infosys Analyst: AI coding assistants bullet'),
      P('AI-Augmented Testing', 'Infosys Analyst: AI-assisted testing workflows'),
      P('UI & API Testing', 'Infosys Analyst: frameworks bullet'),
      P('LLM Metrics', 'Qburst: DeepEval metrics bullet'),
      P('cross-browser UI tests', 'Infosys Analyst: frameworks bullet'),
      P('fixtures', 'summary'),
      P('working closely with developers', 'Infosys SQE: Jira defects bullet'),
      P('software testing life cycle', 'skills: STLC'),
      P('auto-waits', null), P('parallel runs', null), P('Cypress', null),
    ],
  };
});
