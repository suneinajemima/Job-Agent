'use strict';
// PreToolUse hook for Write|Edit. Exit code 2 blocks the tool call and shows stderr to Claude.
// Protects the files every draft is checked against. To change them on purpose, edit them yourself,
// or create an empty file named .claude/UNLOCK_PROFILE while you work (delete it afterwards).
const fs = require('node:fs');
const path = require('node:path');

const PROTECTED = ['data/candidate-profile.json', 'cv/cv-content.json'];

function decide(input, cwd, unlocked) {
  const file = input && input.tool_input && (input.tool_input.file_path || input.tool_input.path);
  if (!file) return { block: false };
  const rel = path.relative(cwd, path.resolve(cwd, file)).split(path.sep).join('/').toLowerCase();
  const hit = PROTECTED.find((p) => rel === p);
  if (!hit || unlocked) return { block: false };
  return {
    block: true,
    message: `Blocked: ${hit} is the source of truth for every draft and may not be edited by Claude. ` +
      'Tell the user what change you want and let them edit it, or have them create .claude/UNLOCK_PROFILE to allow it temporarily.',
  };                                      
}

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let input = {};
    try { input = JSON.parse(raw || '{}'); } catch { process.exit(0); }
    const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    const r = decide(input, cwd, fs.existsSync(path.join(cwd, '.claude', 'UNLOCK_PROFILE')));
    if (r.block) { console.error(r.message); process.exit(2); }
    process.exit(0);
  });
}
module.exports = { decide };
