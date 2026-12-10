// Dev utility: lift a `{activeStep === 'stepN' && (...)}` JSX block out of a form into its own component.
// Usage: node scripts/extract-step.cjs <screen> <stepKey> <ComponentName> <dest>
const fs = require('node:fs');
const path = require('node:path');

const [, , screenFile, stepKey, componentName, destFile] = process.argv;
const lines = fs.readFileSync(screenFile, 'utf8').split('\n');

const open = `          {activeStep === '${stepKey}' && (`;
const start = lines.indexOf(open);
if (start < 0) throw new Error(`step ${stepKey} not found`);
const end = lines.indexOf('          )}', start);
if (end < 0) throw new Error(`closing brace for ${stepKey} not found`);

const inner = lines.slice(start + 1, end).map(l => (l.startsWith('          ') ? l.slice(10) : l));
const component = `import React from 'react';

interface Props {}

export default function ${componentName}({ }: Props) {
  return (
${inner.join('\n')}
  );
}
`;

fs.mkdirSync(path.dirname(destFile), { recursive: true });
fs.writeFileSync(destFile, component);

lines.splice(start, end - start + 1, `          {activeStep === '${stepKey}' && (`, `            <${componentName} />`, '          )}');
fs.writeFileSync(screenFile, lines.join('\n'));
console.log(`extracted ${stepKey} -> ${destFile} (${inner.length} lines)`);
