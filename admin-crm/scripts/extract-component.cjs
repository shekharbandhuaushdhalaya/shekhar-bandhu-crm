// Dev utility: move a top-level declaration out of a screen into its own module.
// Usage: node scripts/extract-component.cjs <source> <name> <dest> [--default]
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const [, , sourceFile, name, destFile, flag] = process.argv;
const asDefault = flag === '--default';

function parse(file) {
  const text = fs.readFileSync(file, 'utf8');
  return { text, sf: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) };
}

function statementName(st) {
  if (ts.isFunctionDeclaration(st) && st.name) return st.name.text;
  if (ts.isVariableStatement(st)) {
    const decl = st.declarationList.declarations[0];
    if (decl && ts.isIdentifier(decl.name)) return decl.name.text;
  }
  if (ts.isClassDeclaration(st) && st.name) return st.name.text;
  return null;
}

const { text, sf } = parse(sourceFile);
const imports = sf.statements.filter(ts.isImportDeclaration);
const target = sf.statements.find(st => statementName(st) === name);
if (!target) {
  console.error(`No top-level declaration named ${name} in ${sourceFile}`);
  process.exit(1);
}

const sourceDir = path.dirname(sourceFile);
const destDir = path.dirname(destFile);
const depthDelta = destDir.split(path.sep).length - sourceDir.split(path.sep).length;
const prefix = '../'.repeat(Math.max(0, depthDelta));

const rewriteImport = node => {
  const spec = node.moduleSpecifier.text;
  if (!spec.startsWith('.')) return node.getText(sf);
  const rebased = path.posix.normalize(prefix + spec);
  return node.getText(sf).replace(/(['"])(\.\.?\/[^'"]*)\1/, (_, q) => `${q}${rebased}${q}`);
};

const header = imports.map(rewriteImport).join('\n');
const body = text.slice(target.getStart(sf), target.getEnd());
const isArrowConst = /^(?:export\s+)?const\s/.test(body);
const exported = asDefault && isArrowConst
  ? `${body}\n\nexport default ${name};`
  : asDefault
    ? body.replace(/^(?:export\s+)?(function|class)\s+/, match => `export default ${match.replace(/^export\s+/, '').trimEnd()} `)
    : body.replace(/^(?:export\s+)?/, 'export ');

fs.mkdirSync(destDir, { recursive: true });
fs.writeFileSync(destFile, `${header}\n\n${exported}\n`);

const removed = text.slice(0, target.getFullStart()) + text.slice(target.getEnd());
fs.writeFileSync(sourceFile, removed.replace(/\n{3,}/g, '\n\n'));
console.log(`Moved ${name} -> ${destFile}`);
