/**
 * C4: the automation card explains what a rule needs before it is switched on.
 *
 * The copy lives in the server registry and arrives with each rule, so this test reads the
 * screen and the typed client rather than duplicating five rules' worth of prose here.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const screen = read('app/automation/index.tsx');
const domain = read('utils/api/domains/automation.ts');

test('the rule carries the copy the registry owns', () => {
  assert.match(domain, /raises:\s*string;/);
  assert.match(domain, /whenItRuns:\s*string;/);
  assert.match(domain, /prerequisites:\s*AutomationPrerequisite\[\];/);
  assert.match(domain, /type AutomationPrerequisite = \{\s*need:\s*string;\s*because:\s*string;/);
});

test('the card shows the prerequisites and says when they apply', () => {
  assert.match(screen, /rule\.prerequisites\?\.length/);
  assert.match(screen, /Before you switch this on/);
  assert.match(screen, /What this rule relies on/);
  assert.match(screen, /prerequisite\.need/);
  assert.match(screen, /prerequisite\.because/);
});

test('the card names what the rule raises instead of an internal type', () => {
  assert.match(screen, /Raises \{rule\.raises\}/);
  assert.ok(!/Raises \{rule\.subjectType\}/.test(screen), 'subjectType must not reach the screen');
  assert.match(screen, /\{rule\.whenItRuns\}/);
});

test('the switch and the manual run are still guarded by the permission', () => {
  assert.match(screen, /disabled=\{!canManage/);
  assert.match(screen, /value=\{rule\.enabled\}/);
  assert.match(screen, /api\.updateAutomationRule\(rule\.type, patch\)/);
  assert.match(screen, /saveRule\(rule, \{ enabled \}\)/);
});
