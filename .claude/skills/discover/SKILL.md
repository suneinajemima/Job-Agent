---
name: discover
description: Find new remote QA jobs open to candidates working from anywhere, using the job feeds, company career boards, the Indeed connector and web search, then shortlist them. Run as /discover or /discover <keywords>.
disable-model-invocation: true
argument-hint: [optional extra keywords]
allowed-tools: Bash(npm run discover) Bash(npm run reevaluate) Bash(npm run check-job *)
---

Find and shortlist remote QA jobs. Follow CLAUDE.md rules (remote only, anywhere-eligible, no UAE in queries, never apply).

1. Run `npm run discover`. It reads Remotive, Remote OK, Jobicy, Himalayas, We Work Remotely (RSS) and the company boards in `config/companies.json`, within each source's limits. If it prints "Skipped" (daily cap or once-per-hour pass), do not retry or work around it; say so. Read the printed summary and `output/discovery-<today>.json` (pass and uncertain lists).
2. If Indeed tools are available, search remote roles with location "remote" for country codes US, GB, CA and AU, using "QA automation engineer", "SDET", "test automation engineer", "Playwright QA engineer"$ARGUMENTS. Call get_job_details for every promising result. Do not use the Indeed resume tool.
   If ZipRecruiter tools are available, also run search_jobs with location_types ["REMOTE"] for "QA automation engineer", "SDET", "AI QA engineer" and "AI tester". It lists US and Canada jobs only and gives no description: reject results tied to a city or needing US work status, and mark "Location not specified" as uncertain. Do not connect the user's ZipRecruiter account.
3. Web search (if WebSearch is available). Use search results only and do not crawl LinkedIn, Indeed, Naukri or Glassdoor pages. Run a few searches such as:
   - `"QA automation" remote "worldwide" OR "work from anywhere"` and `Playwright SDET remote anywhere`
   - `site:linkedin.com/posts hiring "QA automation" remote` (hiring posts) and `site:linkedin.com/jobs "QA automation" remote worldwide`
   - `site:wellfound.com`, `site:jobgether.com`, `site:naukrigulf.com`, `site:instahyre.com`, `site:bayt.com`, `site:gulftalent.com`, `site:dice.com` with "QA automation" remote
   - company career pages: `"careers" "QA automation engineer" "remote" "anywhere"` and `site:boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com "QA" remote worldwide`
   For a promising result on a site that may be read (company careers pages, Greenhouse, Lever, Ashby, Wellfound, Jobgether), read the page and save it as `data/jobs/<slug>.json`, then run `npm run check-job data/jobs/<slug>.json`. For LinkedIn, Naukri Gulf, Instahyre, Indeed and Glassdoor results, list the link and the snippet only, and ask the user to open or paste the post. If a company with a remote QA role uses Greenhouse, Lever or Ashby, suggest adding it to `config/companies.json`.
4. Judge each job with the CLAUDE.md job rules: reject country-only, hybrid, on-site, entry-level or internship roles; mark "uncertain" when the location is unclear (for example time-zone only).
5. Show one table: job (linked), company, source, where it can be worked from, verdict (apply / maybe / reject) with a one-line reason, years asked versus the profile's 4.5, and the main skill gaps. Credit each feed (Remotive, Remote OK, Jobicy, Himalayas, We Work Remotely) and keep its link.
6. Save the table to `output/shortlist-<today>.md`. Do not tailor anything. Ask which jobs to run `/tailor` on.
