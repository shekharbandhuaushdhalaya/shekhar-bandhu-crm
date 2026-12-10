// Moves a component's state declarations into a hook that returns them as one object,
// then destructures the bindings the component still references.
// usage: node scripts/extract-state-hook.cjs <screen> <HookName> <outFile>
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const [screenFile, hookName, outFile] = process.argv.slice(2);
const screenSrc = fs.readFileSync(screenFile, 'utf8');
const sf = ts.createSourceFile(screenFile, screenSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const STATE_HOOKS = /(^|\.)(useState|useRef|useToast|useConfirm|useTheme|useStyles|useLocalSearchParams|useWindowDimensions|useRouter)$/;

let componentBody = null;
(function visit(node) {
  if (ts.isFunctionDeclaration(node) && node.body && node.name && /^[A-Z]/.test(node.name.text)) componentBody = node.body;
  ts.forEachChild(node, visit);
})(sf);
if (!componentBody) throw new Error('component body not found');

const statements = [];
const names = new Set();
for (const stmt of componentBody.statements) {
  if (!ts.isVariableStatement(stmt)) continue;
  const allHookState = stmt.declarationList.declarations.every(d => {
    const init = d.initializer;
    return init && ts.isCallExpression(init) && STATE_HOOKS.test(init.expression.getText(sf));
  });
  if (!allHookState) continue;
  for (const d of stmt.declarationList.declarations) {
    if (ts.isArrayBindingPattern(d.name) || ts.isObjectBindingPattern(d.name)) {
      d.name.elements.forEach(el => {
        if (ts.isBindingElement(el)) names.add(el.name.getText(sf));
      });
    } else {
      names.add(d.name.getText(sf));
    }
  }
  statements.push(stmt);
}

const screenDir = path.dirname(path.resolve(screenFile));
const outDir = path.dirname(path.resolve(outFile));
const depth = path.relative(screenDir, outDir).split(path.sep).filter(Boolean).length;
const rebase = (spec) => (spec.startsWith('.') ? path.posix.normalize('../'.repeat(depth) + spec) : spec);
const imports = [];
for (const stmt of sf.statements) {
  if (!ts.isImportDeclaration(stmt)) continue;
  const spec = stmt.moduleSpecifier.text;
  // keep every import; unused ones are harmless
  const clause = stmt.importClause ? stmt.importClause.getText(sf) : '';
  imports.push(`import ${clause} from '${rebase(spec)}';`.replace(/\s+/g, ' '));
}

const hook = `${imports.join('\n')}

export function ${hookName}() {
${statements.map(s => s.getText(sf)).join('\n')}
  return { ${[...names].join(', ')} };
}
`;
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, hook);

let out = screenSrc;
for (const stmt of [...statements].reverse()) {
  out = out.slice(0, stmt.getStart(sf)) + out.slice(stmt.getEnd());
}
const firstStart = statements[0].getStart(sf);
const outputSourceFile = ts.createSourceFile(
  screenFile,
  out,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX
);
const outputIdentifiers = new Set();
const collectOutputIdentifiers = node => {
  if (ts.isIdentifier(node)) outputIdentifiers.add(node.text);
  ts.forEachChild(node, collectOutputIdentifiers);
};
collectOutputIdentifiers(outputSourceFile);
const used = [...names].filter(name => outputIdentifiers.has(name));
const destructure = `const state = ${hookName}();\n  const { ${used.join(', ')} } = state;`;
out = out.slice(0, firstStart) + destructure + out.slice(firstStart);
fs.writeFileSync(screenFile, out);
console.log(`moved ${statements.length} statements / ${names.size} bindings (${used.length} still used) -> ${outFile}`);
