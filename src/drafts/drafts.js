'use strict';

// Every sentence below restates something in the candidate's resume, in the resume's own terms and numbers.
// The faithfulness check still verifies the finished text before anything is shown or sent.
const FACTS = {
  playwright: 'I designed end-to-end Playwright automation frameworks for UI, API and functional testing across browsers, which cut execution time by 40%, and I used the Page Object Model to cut test maintenance effort by 30%.',
  selenium: 'Earlier at Infosys I ran UI and regression testing with Selenium and Java across web applications, contributing to a 30% increase in regression automation coverage across 80+ workflows.',
  api: 'I tested 50+ APIs with Postman, validating payloads, status codes and data integrity, and used API chaining to check end-to-end microservice workflows. I also work with RestAssured.',
  sql: 'I used SQL to run 100+ database validation scenarios that check UI-to-database data integrity.',
  cicd: 'I use Git and GitHub Actions for automated regression pipelines.',
  agile: 'I work in Agile (Scrum and Kanban) teams and review user stories and acceptance criteria before development, which reduced requirement-related rework and defects by 15% across 25+ sprints.',
  jira: 'I logged and tracked 200+ defects in Jira with reproduction steps, logs and screenshots or videos.',
  exploratory: 'I led structured exploratory testing that uncovered 50+ defects across 30+ releases.',
  ai: 'At Qburst I built a GenAI-integrated Playwright system with LLMs and Playwright Planner, Generator and Healer agents, which reduced repetitive QA activities by 60%.',
};
const FACT_ORDER = ['playwright', 'selenium', 'api', 'sql', 'cicd', 'agile', 'jira', 'exploratory', 'ai'];

function pickFacts(matched, max = 4) {
  const ids = new Set(matched.map((m) => m.id));
  return FACT_ORDER.filter((id) => ids.has(id)).slice(0, max).map((id) => FACTS[id]);
}

const phones = (p) => `on WhatsApp at ${p.contact.whatsappIndia} or by phone at ${p.contact.phoneUAE}`;
const statements = (job) => (job.confirmedStatements || []).join(' ');

function coverLetter(profile, job, result) {
  const facts = pickFacts(result.matched, 4).map((f) => `- ${f}`).join('\n');
  return [
    'Dear Hiring Team,',
    '',
    `I am applying for the ${job.title} role at ${job.company}. I am an automation QA engineer with 4+ years of experience building test automation across e-commerce and Salesforce applications, working mainly in Playwright with TypeScript/JavaScript.`,
    '',
    'A few things from my experience that match what you are looking for:',
    facts,
    '',
    `I am based in the UAE and available to join immediately. ${statements(job)}`.trim(),
    `You can reach me ${phones(profile)}.`,
    '',
    'Thank you for your time and consideration.',
    '',
    'Kind regards,',
    profile.identity.fullName,
  ].join('\n');
}

const firstName = (name) => String(name).trim().split(/\s+/)[0];

/** recruiter (optional): { name } personalises the greeting. */
function recruiterEmail(profile, job, result, recruiter = null) {
  const facts = pickFacts(result.matched, 3).map((f) => `- ${f}`).join('\n');
  return {
    subject: `Application: ${job.title} (remote) - ${profile.identity.fullName}, UAE-based`,
    body: [
      recruiter && recruiter.name ? `Dear ${firstName(recruiter.name)},` : 'Dear [Recruiter name],',
      '',
      `I am applying for the ${job.title} role at ${job.company}. I am a QA automation engineer with 4+ years of experience, currently based in the UAE and available to join immediately.`,
      '',
      'Relevant highlights:',
      facts,
      '',
      statements(job),
      `My tailored CV is attached. You can reach me ${phones(profile)}.`,
      '',
      'Kind regards,',
      profile.identity.fullName,
      profile.identity.linkedin,
    ].filter((l) => l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n'),
  };
}

/** LinkedIn connection notes are limited to 300 characters. */
function linkedinNote(profile, job) {
  return `Hi [Name], I have applied for the ${job.title} role at ${job.company}. I am a QA automation engineer (Playwright, Selenium, API testing, 4+ years), based in the UAE and available immediately. Happy to share my CV. Thanks, Suneina`;
}

/**
 * Cold LinkedIn message to a recruiter or hiring manager (the user sends it). Stays under LinkedIn's
 * 300-character connection-note limit by dropping optional parts when the job title is long.
 */
function linkedinColdMessage(profile, job, recruiter = null) {
  const hi = recruiter && recruiter.name ? `Hi ${firstName(recruiter.name)}` : 'Hi [Name]';
  const sign = `Thanks, ${firstName(profile.identity.fullName)}`;
  const variants = [
    `${hi}, I saw the ${job.title} role at ${job.company}. I am a QA automation engineer (Playwright, Selenium, API testing, 4+ years), based in the UAE and available immediately. Could I share my CV with you? ${sign}`,
    `${hi}, I saw the ${job.title} role at ${job.company}. I am a QA automation engineer (Playwright, Selenium, API testing, 4+ years), UAE-based. Could I share my CV? ${sign}`,
    `${hi}, I am interested in the ${job.title} role at ${job.company}. QA automation engineer, Playwright, 4+ years, UAE-based. Could I share my CV? ${sign}`,
  ];
  return variants.find((v) => v.length <= 300) || variants[variants.length - 1];
}

/** Polite follow-up for a recruiter email that got no reply (sent at most once, 7+ days later). */
function followUpEmail(profile, job, recruiter = null) {
  return {
    subject: `Following up: ${job.title} (remote) - ${profile.identity.fullName}`,
    body: [
      recruiter && recruiter.name ? `Dear ${firstName(recruiter.name)},` : 'Dear [Recruiter name],',
      '',
      `I wanted to follow up on my application for the ${job.title} role at ${job.company}. I am still very interested and would be glad to share more about my Playwright and API test automation work.`,
      '',
      `I am based in the UAE and available to join immediately. You can reach me ${phones(profile)}.`,
      '',
      'Kind regards,',
      profile.identity.fullName,
      profile.identity.linkedin,
    ].filter((l) => l !== undefined).join('\n'),
  };
}

module.exports = { coverLetter, recruiterEmail, followUpEmail, linkedinNote, linkedinColdMessage, FACTS, pickFacts };
