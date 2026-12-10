// Dev utility: drop import specifiers the file never references (AST based).
// Usage: node scripts/prune-imports.cjs <file> [...files]
const fs = require('node:fs');
const ts = require('typescript');

for (const file of process.argv.slice(2)) {
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const usedNames = new Set();
  const visit = node => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node)) usedNames.add(node.text);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);

  let removed = 0;
  const out = text.split('\n');
  const replacements = [];
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause) continue;
    const clause = st.importClause;
    const pieces = [];
    if (clause.name) {
      if (usedNames.has(clause.name.text)) pieces.push(clause.name.text);
      else removed += 1;
    }
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      const keep = [];
      for (const el of clause.namedBindings.elements) {
        if (usedNames.has(el.name.text)) keep.push(el.getText(sf));
        else removed += 1;
      }
      if (keep.length) pieces.push(`{ ${keep.join(', ')} }`);
    }
    if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      pieces.push(`* as ${clause.namedBindings.name.text}`);
    }
    replacements.push({ st, line: pieces.length ? `import ${pieces.join(', ')} from ${st.moduleSpecifier.getText(sf)};` : null });
  }

  const lines = [];
  const text_ = text;
  let cursor = 0;
  for (const { st, line } of replacements) {
    const start = text_.lastIndexOf('\n', st.getStart(sf)) + 1;
    lines.push(text_.slice(cursor, start));
    if (line) lines.push(`${line}\n`);
    cursor = text_.indexOf('\n', st.getEnd()) + 1;
  }
  lines.push(text_.slice(cursor));
  fs.writeFileSync(file, lines.join(''));
  console.log(`${file}: -${removed} specifiers`);
}
