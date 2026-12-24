const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const cv = require(path.join(root, 'cv/cv-content.json'));
const b = (r, start) => cv.experience[r].bullets.find((x) => x.startsWith(start));
const R = (role, start, text) => ({ role, from: b(role, start), text });
const P = (coveredBy, list) => list.map((point) => ({ point, coveredBy }));
function save(id, extra) {
  const f = path.join(root, 'data/jobs', id + '.json');
  const j = JSON.parse(fs.readFileSync(f));
  Object.assign(j, extra);
  fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}

save('jobgether-software-engineer-test', { roleCheck: { testing: true }, cvRewrite: {
  summary: 'Automation-focused QA Engineer with 4+ years of experience in test framework development, designing scalable testing frameworks and automated testing solutions for e-commerce and Salesforce applications. Strong expertise in Playwright, TypeScript/JavaScript, Selenium, API automation, REST Assured, SQL, and CI/CD, with maintainable frameworks using POM and fixtures. Experienced in integrating Generative AI, LLMs, AI Agents, and MCP into Playwright-based testing workflows, with hands-on LLM evaluation using DeepEval.',
  bullets: [
    R(2, 'Executed UI', 'Executed UI and regression testing across web applications using Selenium, ensuring cross-browser compatibility and responsive behavior while contributing to 30% increase in regression test coverage across 80+ workflows.'),
    R(1, 'Implemented Page', 'Implemented Page Object Model (POM) design pattern in automated test scripts, improving code reusability and reducing test maintenance effort by 30%.'),
    R(2, 'Logged and tracked', 'Logged and tracked 200+ defects in Jira with attention to detail (reproduction steps, logs, screenshots/videos), while collaborating with software engineers, Product and QA teams to improve defect resolution efficiency by 20%.'),
  ],
  keySkills: ['test plans', 'exploratory', 'edge cases', 'release process', 'JavaScript', 'Java', 'CI/CD practices', 'TestNG', 'Selenium', 'Rest Assured', 'integration', 'functional testing', 'communication skills'],
  jdPoints: [
    ...P('summary', ['automated testing solutions', 'scalable testing frameworks', 'test framework development']),
    ...P('Infosys SQE: regression bullet', ['regression test coverage']),
    ...P('Infosys SQA: POM bullet', ['automated test scripts']),
    ...P('Infosys SQE: Jira bullet', ['collaborating with software engineers', 'attention to detail']),
    ...P('keySkills (profile skills and bullets)', ['communication skills', 'test plans', 'exploratory', 'edge cases', 'release process', 'JavaScript', 'Java', 'CI/CD practices', 'TestNG', 'Selenium', 'Rest Assured', 'integration', 'functional testing']),
    ...P(null, ['risk-based test plans', 'scenario-based', 'test coverage gaps', 'Python', 'AWS', 'GCP', 'Cypress', 'Cucumber', 'Jest', 'test-driven development']),
  ],
} });

save('jobgether-research-development-engineer-qa', { roleCheck: { testing: true }, cvRewrite: {
  summary: 'Automation-focused QA Engineer with 4+ years of experience in test automation using Playwright, Selenium and Java, with API testing, SQL queries and CI/CD. Experienced with generative AI tools, LLMs, AI Agents and MCP in testing workflows, and in validating AI-generated outputs using DeepEval.',
  bullets: [
    R(1, 'Using AI coding', 'Using generative AI tools such as GitHub Copilot and Claude to accelerate test automation development, automation scripting, debugging, test design, and code optimization'),
    R(1, 'Working with Playwright', 'Working with Playwright and AI-assisted testing workflows to create test cases, analyze them, and maintain automated test cases.'),
    R(2, 'Reviewed user', 'Reviewed user stories and acceptance criteria to identify requirement gaps and improve testability before development, reducing requirement-related rework and defects by 15% across 25+ sprints.'),
    R(2, 'Logged and tracked', 'Logged and tracked 200+ defects in JIRA with attention to detail (reproduction steps, logs, screenshots/videos), while collaborating with product, development, and quality assurance teams to improve defect resolution efficiency by 20%.'),
  ],
  keySkills: ['test plans', 'regression testing', 'test execution', 'DevOps', 'Continuous Integration (CI)', 'microservices', 'prompt-engineering skills', 'technical guidance', 'problem-solving', 'communication skills', 'collaborative mindset'],
  jdPoints: [
    ...P('summary', ['test automation', 'SQL queries', 'generative AI tools', 'Selenium', 'Java', 'validating AI-generated outputs']),
    ...P('Infosys SQA: AI assistant bullet', ['GitHub Copilot', 'Claude', 'automation scripting']),
    ...P('Infosys SQA: Playwright workflow bullet', ['create test cases']),
    ...P('Infosys SQE: user stories bullet', ['user stories', 'acceptance criteria']),
    ...P('Infosys SQE: Jira bullet', ['JIRA', 'attention to detail', 'quality assurance teams']),
    ...P('keySkills (profile bullets and achievements)', ['test plans', 'regression testing', 'test execution', 'DevOps', 'Continuous Integration (CI)', 'microservices', 'prompt-engineering skills', 'technical guidance', 'problem-solving', 'communication skills', 'collaborative mindset']),
    ...P(null, ['manual testing', 'Scaled Agile Framework (SAFe)', 'Kubernetes', 'AWS', 'OpenShift', 'Python', 'Linux fundamentals', 'impact analysis', 'log analysis', 'defect triage', 'data privacy', 'lab configuration', 'ChatGPT']),
  ],
} });

save('highlevel-director-sdet', { roleCheck: { testing: true } });
