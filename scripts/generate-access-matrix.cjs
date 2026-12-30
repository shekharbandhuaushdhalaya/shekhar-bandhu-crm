#!/usr/bin/env node
/**
 * Renders docs/ACCESS_MATRIX.md from server/utils/permissions.js.
 *
 *   node scripts/generate-access-matrix.cjs --write
 *   node scripts/generate-access-matrix.cjs --check
 *
 * The document claimed to be generated from the catalogue and was maintained by hand, so it
 * drifted by two permissions. It is now generated, and `docs:check` fails when the committed
 * copy differs from what the catalogue would render.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const TARGET = path.join(ROOT, 'docs/ACCESS_MATRIX.md');
const { PERMISSIONS, getDefaultPermissionsForRole } = require(path.join(ROOT, 'server/utils/permissions.js'));

const ROLES = ['admin', 'manager', 'agent', 'mr'];

function render() {
  const resources = Object.keys(PERMISSIONS);
  const permissions = resources.flatMap(resource => PERMISSIONS[resource].map(action => `${resource}:${action}`));
  const defaults = new Map(ROLES.map(role => [role, new Set(getDefaultPermissionsForRole(role))]));

  const lines = [
    '# Access matrix: every permission and who has it by default',
    '',
    'Generated from `server/utils/permissions.js` by `node scripts/generate-access-matrix.cjs`, the same',
    'file the server reads. A "yes" is the default for a newly created account of that role;',
    'an administrator can grant or revoke any permission per account through RBAC, and the effective',
    'set is what the API enforces. Editing this file by hand fails `docs:check`; change the catalogue',
    'instead and run `node scripts/generate-access-matrix.cjs --write`.',
    '',
    '- Roles with defaults: `admin` (everything, plus the wildcard), `manager`, `agent`, `mr`.',
    '- Any other role gets no permissions by default, which means no screen and no endpoint.',
    `- Resources: ${resources.length}. Permissions: ${permissions.length}.`,
    '',
    `| Permission | ${ROLES.join(' | ')} |`,
    `|---|${ROLES.map(() => '---').join('|')}|`,
  ];

  for (const permission of permissions) {
    const cells = ROLES.map(role => (defaults.get(role).has(permission) ? 'yes' : ''));
    lines.push(`| \`${permission}\` | ${cells.join(' | ')} |`);
  }

  return `${lines.join('\n')}\n`;
}

function main() {
  const expected = render();
  if (process.argv.includes('--write')) {
    fs.writeFileSync(TARGET, expected);
    console.log(`access-matrix: wrote ${path.relative(ROOT, TARGET)}`);
    return;
  }
  const current = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : '';
  if (current !== expected) {
    console.error('docs/ACCESS_MATRIX.md does not match server/utils/permissions.js.');
    console.error('Run `node scripts/generate-access-matrix.cjs --write`.');
    process.exit(1);
  }
  console.log('access-matrix: docs/ACCESS_MATRIX.md matches the catalogue.');
}

if (require.main === module) main();
module.exports = { render };
