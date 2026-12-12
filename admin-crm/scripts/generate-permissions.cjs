#!/usr/bin/env node
/**
 * Regenerates admin-crm/utils/permissionKeys.ts from the server's permission
 * catalogue, so the client union and the server's authorize() strings cannot
 * drift apart. Run after changing server/utils/permissions.js.
 */
const fs = require('fs');
const path = require('path');

const cataloguePath = path.join(__dirname, '../../server/utils/permissions.js');
const outputPath = path.join(__dirname, '../utils/permissionKeys.ts');

function build() {
  const { getAllPermissions } = require(cataloguePath);
  const keys = getAllPermissions().sort();
  const lines = keys.map(key => `  '${key}',`).join('\n');
  return `// Generated from server/utils/permissions.js by scripts/generate-permissions.cjs.
// Do not edit by hand; run \`node scripts/generate-permissions.cjs\` instead.
export const PERMISSION_KEYS = [
${lines}
] as const;

export type Permission = (typeof PERMISSION_KEYS)[number];
`;
}

const source = build();
if (process.argv.includes('--check')) {
  const current = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';
  if (current !== source) {
    console.error('utils/permissionKeys.ts is out of date. Run: node scripts/generate-permissions.cjs');
    process.exit(1);
  }
  process.exit(0);
}

fs.writeFileSync(outputPath, source);
console.log(`Wrote ${outputPath}`);
