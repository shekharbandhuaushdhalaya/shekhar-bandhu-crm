#!/usr/bin/env node
/**
 * Fails a branch that touches a path its task does not allow.
 *
 *   node scripts/check-task-scope.js T1
 *
 * The allow-lists live in docs/task-scopes.json. A file passes when it matches the task's
 * own list or the `always` list; it fails when it matches nothing, or when it matches the
 * `forbidden` list - the ratchets, baselines, standards and ledger services that no task may
 * change, whatever its own list says. A task's optional `exceptions` list names the paths its
 * own brief grants against that rule, and only that task is released from them.
 *
 * Exit codes: 0 in scope, 1 out of scope, 2 the check could not run (bad arguments, no such
 * task, git failure). A check that cannot run must never look like a pass.
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCOPE_FILE = path.join(ROOT, 'docs', 'task-scopes.json');

const ESCAPE = /[.+^${}()|[\]\\]/;

function globToRegExp(glob) {
  let source = '^';
  for (let index = 0; index < glob.length; index += 1) {
    const character = glob[index];
    if (character === '*') {
      if (glob[index + 1] === '*' && glob[index + 2] === '/') {
        source += '(?:.*/)?';
        index += 2;
      } else if (glob[index + 1] === '*') {
        source += '.*';
        index += 1;
      } else {
        source += '[^/]*';
      }
    } else if (character === '?') {
      source += '[^/]';
    } else {
      source += ESCAPE.test(character) ? `\\${character}` : character;
    }
  }
  return new RegExp(`${source}$`);
}

function matchGlob(glob, file) {
  return globToRegExp(glob).test(file);
}

function loadScopes(file = SCOPE_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function changedFiles(base) {
  const output = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return output.split('\n').map(line => line.trim()).filter(Boolean);
}

// Pure: takes the file list so the tests do not need a branch to check the rules.
function evaluate({ taskId, files, scopes }) {
  const task = scopes.tasks[taskId];
  if (!task) return { taskId, unknown: true, ok: false };

  const allowed = [...task.allowed, ...scopes.always];
  const exceptions = task.exceptions || [];
  const outside = files.filter(file => !allowed.some(glob => matchGlob(glob, file)));
  const forbidden = files.filter(file => scopes.forbidden.some(glob => matchGlob(glob, file))
    && !exceptions.some(glob => matchGlob(glob, file)));
  return { taskId, unknown: false, files: files.length, outside, forbidden, ok: outside.length === 0 && forbidden.length === 0 };
}

function report(result) {
  if (result.unknown) {
    return `unknown task "${result.taskId}"; known tasks are listed in docs/task-scopes.json`;
  }
  const lines = [];
  for (const file of result.forbidden) lines.push(`forbidden for every task: ${file}`);
  for (const file of result.outside) lines.push(`outside ${result.taskId}: ${file}`);
  if (result.ok) return `scope ok: ${result.taskId} - ${result.files} changed file(s), all within its allow-list`;
  return [
    ...lines,
    `scope FAILED: ${result.outside.length} file(s) outside ${result.taskId}, ${result.forbidden.length} forbidden file(s)`,
  ].join('\n');
}

function main(argv) {
  const taskId = argv[0];
  if (!taskId) {
    console.error('usage: node scripts/check-task-scope.js <task-id>   (for example T0)');
    return 2;
  }
  let scopes;
  try {
    scopes = loadScopes();
  } catch (error) {
    console.error(`cannot read docs/task-scopes.json: ${error.message}`);
    return 2;
  }
  if (!scopes.tasks[taskId]) {
    console.error(report({ taskId, unknown: true }));
    return 2;
  }
  let files;
  try {
    files = changedFiles(scopes.base || 'origin/main');
  } catch (error) {
    console.error(`cannot read the branch diff against ${scopes.base || 'origin/main'}: ${error.message}`);
    return 2;
  }
  const result = evaluate({ taskId, files, scopes });
  const text = report(result);
  if (result.ok) console.log(text);
  else console.error(text);
  return result.ok ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { globToRegExp, matchGlob, loadScopes, changedFiles, evaluate, report, main };
