---
name: review-package
description: Independent fact-check of an application package before the user sends it. Run as /review-package followed by the job id (the folder name under output/applications).
disable-model-invocation: true
argument-hint: [job id]
---

Use the faithfulness-reviewer subagent to review `output/applications/$ARGUMENTS/` against `data/candidate-profile.json` and `cv/cv-content.json`.

Pass it the folder path and nothing else it did not ask for. When it returns, give the user its verdict and every flagged problem verbatim. If it reports FAIL, do not fix the package yourself; tell the user which draft needs changing and why.
