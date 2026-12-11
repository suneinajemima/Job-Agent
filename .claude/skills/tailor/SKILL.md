---
name: tailor
description: Build a tailored CV, cover letter, recruiter email and LinkedIn note for one job. Run as /tailor followed by a job link, a job-id from the shortlist, or the pasted job description.
disable-model-invocation: true
argument-hint: [job link, job id, or pasted description]
allowed-tools: Bash(npm run tailor *) Bash(npm test) Bash(npm run send-check *) mcp__playwright__browser_navigate mcp__playwright__browser_snapshot mcp__playwright__browser_click mcp__playwright__browser_wait_for mcp__playwright__browser_close
---

Create one application package for: $ARGUMENTS

1. Get the full job text. Use what the user pasted, the Indeed get_job_details tool, or read the job page with the Playwright browser as described in `.claude/skills/tailor/jd-rewrite.md` step 1 (never LinkedIn, Indeed, Naukri or Glassdoor pages). Do not summarise it.
2. Write `data/jobs/<slug>.json` in the same shape as `data/jobs/concilio-qa-apac.json`: id, source, title, company, url, location, postedAt, description (full text, one requirement per line), confirmedStatements, applicationAnswers.
   - `confirmedStatements` may contain only statements the user has confirmed in this chat. If the job asks about working hours, relocation, notice period or similar, ask the user first.
   - Put "[Fill in yourself]" for any salary question. Never invent an answer.
3. Find recruiters (if WebSearch is available). Search for the recruiter, talent partner or QA/engineering hiring manager at the company, for example `site:linkedin.com/in "<Company>" (recruiter OR "talent acquisition")` and `"<Company>" QA hiring manager`. Use search results only and do not open LinkedIn pages. Add up to 3 people to `recruiters` in the job file: `{ "name", "title", "profileUrl", "foundVia": "<search query>" }`. Add `"email"` only if the address is published in the job post or on a public page, and put that page in `"emailSource"`. Never guess an address. If the job post names a recruiter (with or without an email), include them.
4. Follow `.claude/skills/tailor/jd-rewrite.md` steps 2 and 3: set `roleCheck` (stop and tell the user if it is not a software testing job) and write `cvRewrite` so every job point the CV can prove is in the job's own words.
4a. Run `npm run tailor data/jobs/<slug>.json`, then do jd-rewrite.md step 4.
5. If it writes `BLOCKED.md`, show the violations and stop. Do not edit the guardrail, the profile or the master CV to get past it.
6. Read `output/applications/<slug>/report.md` and `recruiters.md`, then tell the user: match score, what the resume covers, which bullets were reworded and how many job points the CV now answers, the gaps, the application questions, the recruiters found (profile links and the cold LinkedIn message for each), and where the files are. Upload the PDF CV.
7. The user submits applications on job sites (LinkedIn, Indeed, Naukri and the others) and sends LinkedIn messages themselves. For emails, run `npm run send-check <slug> <address>` for each file in `emails/`. Send only if it prints SEND OK and the CLAUDE.md safety rules allow sending; otherwise the email stays a draft for the user. Offer `/review-package <slug>`.
8. When the user says they applied, add a row to `output/job-applications-tracker.xlsx`.
