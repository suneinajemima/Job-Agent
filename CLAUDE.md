# job-agent: remote QA job search assistant for Suneina Jemima Cheeran

## Source of truth (never invent, never overwrite)
- `data/candidate-profile.json` is the only source for anything said about the candidate.
- `cv/cv-content.json` is the master CV text. Tailoring reorders it (see `src/tailoring/tailor.js`), with ATS exceptions the user asked for: the headline leads with the job's exact title and a "Key Skills" line repeats the job description's own wording for skills the profile already proves (2026-11-30, `src/tailoring/keywords.js`); and the summary and bullets may be reworded in the job description's language (2026-12-11, `cvRewrite` in the job file, vetted by `src/tailoring/rewrite.js`, procedure in `.claude/skills/tailor/jd-rewrite.md`). A reworded bullet keeps the same facts: same numbers, only tools that role used, no new skill or management claim. Target (user, 2026-12-12): every JD skill the candidate has appears in the CV in the JD's exact words (report.md "Exact JD wording" must read 100%; phrases that fit no bullet go into `cvRewrite.keySkills`). Past job titles, employers, dates and numbers never change.
- A hook blocks edits to these two files. Do not work around it: tell the user and let them edit or unlock.
- Never claim a skill, tool, number, employer or date that is not in the profile (gaps such as Cucumber, AWS, Linux, SOAP, Python stay unclaimed).
- Salary: never fill it in. Leave it for the user.

## Job rules
- Software testing roles only (QA, SDET, test automation, AI/LLM evaluation of software). Read the job description: drop manufacturing/lab/clinical quality, call-centre QA, pen-testing, data annotation and roles where testing is a side duty (`src/filters/role.js`, or `roleCheck` in the job file; user, 2026-12-11).
- Remote only. Open to candidates working from anywhere. Do NOT put the UAE in search queries.
- Reject jobs limited to one country or region that excludes the UAE, hybrid or on-site, internships.
- Exception (user, 2026-11-29): remote jobs limited to India are also tried. They pass with a note (`config/rules.json` eligibility.regionPass). Never claim Indian work authorisation or an Indian address; the profile says UAE-based.
- Recruiter emails must say the candidate is UAE-based and offer WhatsApp (+91 8921504456) or a call (+971 502342771).
- Only state availability facts the user confirmed in chat (for example "comfortable with APAC hours").

## Safety (automation level B)
- Never submit an application or send a LinkedIn message. Prepare drafts; the user submits and sends those.
- Recruiter emails may be sent automatically (enabled by the user on 2026-11-29), but only when `npm run send-check` prints SEND OK. Afterwards run `npm run record-sent`.
- The daily digest (`/daily-digest`, 9:00 AM via Windows Task Scheduler) may email the job list to the candidate's own address (`contact.email` in the profile) and to no one else.
- No bots, scrapers or stealth browsing on LinkedIn, Indeed, Naukri or Glassdoor. No CAPTCHA bypass.
- Use official feeds, the Indeed and ZipRecruiter connectors, web search results, and pages the user pastes or opens.
- Playwright MCP (`.mcp.json`, user, 2026-12-11) may read job description pages on company careers sites, ATS boards and feed sites, read-only. `.claude/hooks/guard-browser.js` blocks LinkedIn, Indeed, Naukri and Glassdoor pages and any typing, form filling or uploads.
- Every feed has limits and terms in `config/sources.json`. Respect them, credit the source and link back. Never retry past a cap.
- We Work Remotely: RSS feed only (enabled by the user on 2026-11-29). Himalayas jobs must never be passed to other job boards.
- Web search (Google-indexed results) may find jobs on any site, including LinkedIn posts, Naukri Gulf, Instahyre, Wellfound, Jobgether, Bayt, GulfTalent, Dice, Glassdoor and FlexJobs. Use the search results only, and do not fetch or crawl LinkedIn, Indeed, Naukri or Glassdoor pages. Give the user the links to open.
- Recruiters: find names and profile links through web search only. Use an email address only if it is published in the job post or on a public page (record that page as `emailSource`). Never guess an address from a name pattern.
- `config/rules.json` holds limits and the kill switch. If `safety.killSwitch` is true, do nothing that fetches or sends.

## Commands
- `npm test` runs all tests (Node 20+, built-in test runner, no packages needed).
- `npm run discover` fetches Remotive, Remote OK, Jobicy, Himalayas, We Work Remotely (RSS) and the company career boards in `config/companies.json` (Greenhouse, Lever, Ashby). `npm run reevaluate` re-filters saved jobs offline.
- `npm run check-job data/jobs/<job>.json` runs the eligibility filter on one job found by web search or pasted in.
- `npm run prepare-apps [-- --create-only]` queues and tailors every eligible new job from all portals (used by /daily-digest); `npm run digest` builds the daily report.
- `npm run tailor data/jobs/<job>.json` writes a package to `output/applications/<job>/`: CV (.docx and .pdf), cover letter (.md, .docx and .pdf), recruiter email, LinkedIn note, `recruiters.md` (profiles and cold messages) and `emails/<address>.md` for each published recruiter address.
- `npm run send-check <job-id> <address> [initial|followup]` says whether an email may be sent (kill switch, `sending.autoSendEmails`, faithfulness check, published address, daily cap, follow-up timing). `npm run record-sent ...` logs a sent email to `data/sent-log.json`.
- `output/job-applications-tracker.xlsx` tracks applications. Add a row when the user applies.
- `npm install` is needed once, only to build the Word CV (the `docx` package).

## Code conventions
- Plain JavaScript (CommonJS), not TypeScript. No new dependencies without asking.
- Every behaviour change needs a test in `tests/`. Run `npm test` before saying a change is done.

## Slash commands (user-invoked)
- `/discover` find and shortlist jobs. `/job-alerts [days]` read portal alert emails in Gmail and shortlist them. `/tailor <job>` build one application package. `/review-package <job-id>` independent claim check.
