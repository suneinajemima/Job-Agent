'use strict';
// Starts the Playwright MCP server (used by Claude to read job description pages).
// A Node launcher so the same .mcp.json works on Windows (npx is npx.cmd there) and on GitHub Actions.
// Headless, isolated (no saved logins or cookies), and uses the installed Google Chrome.
// .claude/hooks/guard-browser.js keeps it read-only and away from LinkedIn, Indeed, Naukri and Glassdoor.
const { spawn } = require('node:child_process');

const VERSION = '0.0.86';
const args = ['-y', `@playwright/mcp@${VERSION}`, '--headless', '--isolated', ...process.argv.slice(2)];
// On Windows npx is a .cmd file, which needs a shell; the arguments are fixed strings, so one command line is safe.
const child = process.platform === 'win32'
  ? spawn(['npx', ...args].join(' '), { stdio: 'inherit', shell: true })
  : spawn('npx', args, { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code === null ? 1 : code));
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => child.kill(s)));
