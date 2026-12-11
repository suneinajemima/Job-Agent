'use strict';
// A "concept" is a skill or requirement we can detect in a job description (jd) and look for
// evidence of in the candidate's profile (have). Conservative on purpose: evidence must be explicit.
const C = (id, label, jd, have) => ({ id, label, jd, have });

const CONCEPTS = [
  C('playwright', 'Playwright', /\bplaywright\b/i, /\bplaywright\b/i),
  C('selenium', 'Selenium', /\bselenium\b/i, /\bselenium\b/i),
  C('cypress', 'Cypress', /\bcypress\b/i, /\bcypress\b/i),
  C('cucumber', 'Cucumber / BDD', /\bcucumber\b|\bbdd\b/i, /\bcucumber\b|\bbdd\b/i),
  C('unit_fw', 'TestNG / JUnit / PyTest', /\btestng\b|\bjunit\b|\bpytest\b/i, /\btestng\b|\bjunit\b/i),
  C('javascript', 'JavaScript / TypeScript', /\bjavascript\b|\btypescript\b/i, /\bjavascript\b|\btypescript\b/i),
  C('java', 'Java', /\bjava\b/i, /\bjava\b/i),
  C('python', 'Python', /\bpython\b/i, /\bpython\b/i),
  C('api', 'API testing (REST)', /\brest(ful)?\b|\bapi testing\b|\bapis?\b|\bpostman\b|\brest ?assured\b/i, /\bapi testing\b|\bpostman\b|\brest ?assured\b/i),
  C('soap', 'SOAP', /\bsoap\b/i, /\bsoap\b/i),
  C('soapui', 'SoapUI / ReadyAPI', /\bsoap ?ui\b|\bready ?api\b/i, /\bsoap ?ui\b|\bready ?api\b/i),
  C('tosca', 'Tricentis Tosca', /\btosca\b/i, /\btosca\b/i),
  C('sql', 'SQL / database testing', /\bsql\b|\bdatabase testing\b/i, /\bsql\b|\bmysql\b/i),
  C('git', 'Git / version control', /\bgit(lab|hub)?\b|\bversion control\b/i, /\bgit\b/i),
  C('jira', 'Jira', /\bjira\b/i, /\bjira\b/i),
  C('cicd', 'CI/CD', /\bci\s*\/\s*cd\b|\bcontinuous (testing|delivery|integration)\b/i, /\bci\s*\/\s*cd\b|\bgithub actions\b|\bregression pipelines\b/i),
  C('jenkins', 'Jenkins', /\bjenkins\b/i, /\bjenkins\b/i),
  C('docker', 'Docker', /\bdocker\b/i, /\bdocker\b/i),
  C('cloud', 'AWS / Azure / cloud', /\baws\b|\bazure\b|\bgcp\b|\bcloud[- ]based\b/i, /\baws\b|\bazure\b|\bgcp\b/i),
  C('linux', 'Linux / Unix', /\blinux\b|\bunix\b/i, /\blinux\b|\bunix\b/i),
  C('agile', 'Agile / Scrum', /\bagile\b|\bscrum\b/i, /\bagile\b|\bscrum\b/i),
  C('mobile', 'Mobile test automation', /\bmobile (applications?|automation|testing)\b|\bappium\b/i, /\bmobile\b|\bappium\b/i),
  C('performance', 'Performance / load testing', /\bload (and|&) performance\b|\bload testing\b|\bperformance (testing|and stress)\b|\bstress testing\b|\bjmeter\b/i, /\bload testing\b|\bperformance testing\b|\bjmeter\b/i),
  C('security', 'Security testing', /\bsecurity testing\b/i, /\bsecurity testing\b/i),
  C('regression', 'Regression / functional testing', /\bregression\b|\bfunctional (testing|requirements)\b/i, /\bregression\b|\bfunctional testing\b/i),
  C('framework', 'Automation framework design', /\bautomation (frameworks?|scripts?)\b|\btest harness(es)?\b/i, /\bautomation framework\b|\bframework design\b|\bframeworks\b/i),
  C('exploratory', 'Exploratory / manual testing', /\bmanual testing\b|\bexploratory\b/i, /\bexploratory\b/i),
  C('distributed', 'Testing distributed systems', /\bdistributed systems\b/i, /\bdistributed systems\b/i),
  C('ai', 'AI / LLM testing', /\bllms?\b|\bgenerative ai\b|\bai[- ](assisted|powered|driven)\b/i, /\bllms?\b|\bai[- ]assisted\b/i),
  C('mcp', 'MCP', /\bmcp\b|model context protocol/i, /\bmcp\b/i),
];

// Technology names the drafts must never claim unless the profile contains them.
const TECH_TERMS = [
  'Playwright', 'Selenium', 'Cypress', 'Cucumber', 'Appium', 'TestNG', 'JUnit', 'PyTest', 'JavaScript', 'TypeScript',
  'Java', 'Python', 'Postman', 'RestAssured', 'REST Assured', 'SOAP', 'SQL', 'MySQL', 'Git', 'GitLab', 'GitHub Actions',
  'Jira', 'Jenkins', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP', 'Linux', 'Unix', 'JMeter', 'Gatling', 'k6',
  'Maven', 'Gradle', 'DeepEval', 'MCP', 'Ruby', 'Kotlin', 'Swift', 'Terraform', 'Ansible', 'Robot Framework',
  'Tosca', 'SoapUI', 'SOAP UI', 'ReadyAPI', 'Ready API',
  // Added 2026-12-11 for JD-language rewrites: more tools a job may name, so a rewrite cannot slip one in.
  'WebdriverIO', 'Puppeteer', 'Jest', 'Mocha', 'Chai', 'Vitest', 'Karate', 'Pact', 'Allure', 'TestRail', 'Zephyr',
  'qTest', 'BrowserStack', 'Sauce Labs', 'LambdaTest', 'Espresso', 'XCUITest', 'Detox', 'LoadRunner', 'Locust',
  'Burp Suite', 'OWASP ZAP', 'CircleCI', 'Travis CI', 'Azure DevOps', 'Bitbucket', 'Bamboo', 'TeamCity', 'Helm',
  'OpenShift', 'Kafka', 'RabbitMQ', 'GraphQL', 'gRPC', 'MongoDB', 'PostgreSQL', 'Oracle', 'Redis', 'Elasticsearch',
  'Snowflake', 'ReactJS', 'React.js', 'Angular', 'Vue.js', 'Node.js', 'C#', '.NET', 'Golang', 'PHP', 'Scala',
  'Splunk', 'Datadog', 'Grafana', 'Prometheus', 'New Relic', 'Kibana', 'LangChain', 'LangSmith', 'Ragas',
  'Promptfoo', 'TensorFlow', 'PyTorch', 'Hugging Face',
];

module.exports = { CONCEPTS, TECH_TERMS };
