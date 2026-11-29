# Runs the job-agent daily digest headless. Started by Windows Task Scheduler at 9:00 AM
# (task "job-agent daily digest"). Output is appended to logs\daily-digest.log.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force (Join-Path $root 'logs') | Out-Null
$log = Join-Path $root 'logs\daily-digest.log'
$claude = Join-Path $env:USERPROFILE '.local\bin\claude.exe'

# Only these tools are allowed in the unattended run. Gmail (connected 2026-11-29): read/search
# for job alerts, and send/draft for the report to the candidate's own address only (SKILL.md
# step 11). No reply/forward/label/trash tools.
$GMAIL_TOOLS = @(
  'mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Gmail__get_thread',
  'mcp__claude_ai_Gmail__send_message', 'mcp__claude_ai_Gmail__create_draft'
)
$allowed = @(
  'ToolSearch', 'Read', 'Write(output/**)', 'Write(data/jobs/**)', 'Edit(data/jobs/**)', 'Glob', 'Grep',
  'Bash(npm run discover)', 'Bash(npm run digest)', 'Bash(npm run digest *)', 'Bash(npm run check-job *)',
  'Bash(npm run prepare-apps)', 'Bash(npm run prepare-apps *)',
  'WebSearch',
  'mcp__claude_ai_Indeed__search_jobs', 'mcp__claude_ai_Indeed__get_job_details',
  'mcp__claude_ai_ZipRecruiter__search_jobs'
) + $GMAIL_TOOLS

"===== $(Get-Date -Format 'yyyy-MM-dd HH:mm') start =====" | Out-File -Append -Encoding utf8 $log
& $claude -p '/daily-digest' --allowedTools ($allowed -join ',') 2>&1 | Out-File -Append -Encoding utf8 $log
"===== $(Get-Date -Format 'yyyy-MM-dd HH:mm') end (exit $LASTEXITCODE) =====" | Out-File -Append -Encoding utf8 $log
