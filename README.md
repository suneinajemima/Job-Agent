# job-agent: first run (VS Code)

1. Install Node.js (LTS, 20 or newer): https://nodejs.org   and VS Code: https://code.visualstudio.com
2. Unzip, then in VS Code: File > Open Folder > choose the folder that contains package.json
3. Open the terminal: Terminal > New Terminal
4. Check:       npm test              (all tests should pass)
5. Fetch:       npm run discover      (or press F5)  - at most once a day
6. Re-filter:   npm run reevaluate    (no internet, no limits; uses the saved output/raw-<date>.json)

This only reads public job lists. It sends no emails and applies to nothing.

## Tailor a CV and drafts for one job
1. Run once:  npm install      (installs the "docx" package used to build the Word CV)
2. Save the job as data/jobs/<name>.json (copy data/jobs/concilio-qa-apac.json and change the text)
3. Run:       npm run tailor data/jobs/<name>.json
4. Open output/applications/<name>/  (CV .docx/.pdf, cover letter, recruiter email, LinkedIn note, report.md)
If the faithfulness check finds a problem it writes BLOCKED.md and creates no CV or drafts.

## Using this folder with Claude Code
1. Install Claude Code (https://code.claude.com/docs/en/setup) and sign in with the same Claude account.
2. Open a terminal in this folder and run:  claude
3. Run /mcp to check that the Indeed connector is listed. If your claude.ai connectors do not appear, connect Indeed there first.
4. Commands: /discover, /tailor <job link or pasted description>, /review-package <job-id>
5. Claude Code asks permission before anything not pre-approved in .claude/settings.json. It never sends or applies; you do.
