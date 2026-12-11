'use strict';
// PreToolUse hook for the Playwright MCP browser (mcp__playwright__*). Exit code 2 blocks the call.
// The browser is used only to READ job descriptions (CLAUDE.md):
//   - never open LinkedIn, Indeed, Naukri (incl. Naukri Gulf) or Glassdoor pages: their terms forbid automated access;
//   - read-only: no typing, form filling, uploads, key presses or page scripts, so nothing can be submitted.
const BLOCKED_SITES = /(^|\.)(linkedin\.com|lnkd\.in|indeed\.[a-z.]+|naukri\.com|naukrigulf\.com|glassdoor\.[a-z.]+)$/i;

// Tools that only look at or move between pages.
const READ_ONLY = new Set([
  'browser_navigate', 'browser_navigate_back', 'browser_snapshot', 'browser_click', 'browser_hover',
  'browser_wait_for', 'browser_close', 'browser_tabs', 'browser_take_screenshot', 'browser_resize',
  'browser_handle_dialog', 'browser_install',
]);

function hostOf(url) {
  try { return new URL(String(url)).hostname; } catch { return ''; }
}

function decide(input) {
  const name = String((input && input.tool_name) || '');
  const m = name.match(/^mcp__playwright__(.+)$/);
  if (!m) return { block: false };
  const tool = m[1];
  if (!READ_ONLY.has(tool)) {
    return { block: true, message: `Blocked: ${tool} is not allowed. The browser is read-only (job descriptions only); it never types, fills forms, uploads files or submits applications.` };
  }
  const url = input.tool_input && input.tool_input.url;
  if (url) {
    const host = hostOf(url);
    if (!/^https?:$/i.test((() => { try { return new URL(String(url)).protocol; } catch { return ''; } })())) {
      return { block: true, message: `Blocked: only http(s) job pages may be opened (${url}).` };
    }
    if (BLOCKED_SITES.test(host)) {
      return { block: true, message: `Blocked: ${host} is not opened with automation (CLAUDE.md: no bots on LinkedIn, Indeed, Naukri or Glassdoor). Search the web for the same job on the company's own careers page and open that instead, or give the user the link.` };
    }
  }
  return { block: false };
}

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let input = {};
    try { input = JSON.parse(raw || '{}'); } catch { process.exit(0); }
    const r = decide(input);
    if (r.block) { console.error(r.message); process.exit(2); }
    process.exit(0);
  });
}
module.exports = { decide, BLOCKED_SITES };
