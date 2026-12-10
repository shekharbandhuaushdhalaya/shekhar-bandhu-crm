// Dev utility: fill in a split-out component's props from the identifiers it is missing.
// Reads tsc diagnostics for the component, decides for each missing name whether it is an
// import or a prop of the parent screen, then rewrites the interface, the destructuring and
// the call site.
// Usage: node scripts/wire-props.cjs <screen.tsx> <component.tsx> <ComponentName>
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const ts = require('typescript');

const [, , screenFile, componentFile, componentName] = process.argv;
const screenText = fs.readFileSync(screenFile, 'utf8');
const screenSf = ts.createSourceFile(screenFile, screenText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const importSpecifiers = new Map();
for (const st of screenSf.statements) {
  if (!ts.isImportDeclaration(st) || !st.importClause) continue;
  const clause = st.importClause;
  if (clause.name) importSpecifiers.set(clause.name.text, { kind: 'default', line: st.getText(screenSf) });
  if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
    for (const el of clause.namedBindings.elements) {
      importSpecifiers.set(el.name.text, { kind: 'named', line: st.getText(screenSf) });
    }
  }
}

const inferLiteralType = node => {
  if (!node) return 'any';
  if (ts.isStringLiteralLike(node)) return 'string';
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) return 'boolean';
  if (ts.isNumericLiteral(node)) return 'number';
  if (ts.isArrayLiteralExpression(node)) return 'any[]';
  if (node.kind === ts.SyntaxKind.NullKeyword) return 'any';
  if (ts.isObjectLiteralExpression(node)) return 'any';
  if (ts.isCallExpression(node)) return 'any';
  return 'any';
};

const declarations = new Map();
const walkScreen = node => {
  if (ts.isFunctionDeclaration(node) && node.name) {
    declarations.set(node.name.text, { type: '(...args: any[]) => any' });
  }
  if (ts.isVariableDeclaration(node) && ts.isArrayBindingPattern(node.name)) {
    const init = node.initializer;
    const isState = init && ts.isCallExpression(init) && ts.isIdentifier(init.expression) && init.expression.text === 'useState';
    if (isState) {
      const type = init.typeArguments && init.typeArguments[0] ? init.typeArguments[0].getText(screenSf) : inferLiteralType(init.arguments[0]);
      const [value, setter] = node.name.elements;
      if (value && ts.isBindingElement(value) && ts.isIdentifier(value.name)) declarations.set(value.name.text, { type });
      if (setter && ts.isBindingElement(setter) && ts.isIdentifier(setter.name)) declarations.set(setter.name.text, { type: `(value: ${type}) => void` });
    }
  }
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
    const name = node.name.text;
    const init = node.initializer;
    const isState = init && ts.isCallExpression(init) && ts.isIdentifier(init.expression) && init.expression.text === 'useState';
    if (isState) {
      const generic = init.typeArguments && init.typeArguments[0] ? init.typeArguments[0].getText(screenSf) : inferLiteralType(init.arguments[0]);
      declarations.set(name, { type: generic, state: true });
    } else if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
      const params = init.parameters.map(p => `${p.name.getText(screenSf)}: ${p.type ? p.type.getText(screenSf) : 'any'}`).join(', ');
      const declared = init.type ? init.type.getText(screenSf) : null;
      const isAsync = init.modifiers && init.modifiers.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
      declarations.set(name, { type: declared ? `(${params}) => ${declared}` : (isAsync ? `(${params}) => Promise<any>` : '(...args: any[]) => any') });
    } else if (init && ts.isArrayLiteralExpression(init)) {
      declarations.set(name, { type: 'any[]' });
    } else if (init && ts.isStringLiteralLike(init)) {
      declarations.set(name, { type: 'string' });
    } else {
      declarations.set(name, { type: 'any' });
    }
  }
  ts.forEachChild(node, walkScreen);
};
walkScreen(screenSf);

const runTsc = () => {
  try {
    execSync('npx tsc --noEmit', { cwd: path.join(__dirname, '..'), stdio: 'pipe', encoding: 'utf8' });
    return [];
  } catch (error) {
    return (error.stdout || '').split('\n');
  }
};

const componentRel = path.relative(path.join(__dirname, '..'), path.resolve(componentFile)).split(path.sep).join('/');
const missing = new Set();
for (const line of runTsc()) {
  if (!line.startsWith(componentRel)) continue;
  const match = line.match(/Cannot find name '([A-Za-z_$][\w$]*)'/);
  if (match) missing.add(match[1]);
}

if (!missing.size) {
  console.log('nothing missing');
  process.exit(0);
}

const prefix = '../'.repeat(path.dirname(componentFile).split(path.sep).length - path.dirname(screenFile).split(path.sep).length);
const newImports = [];
const props = [];
for (const name of [...missing].sort()) {
  const imported = importSpecifiers.get(name);
  if (imported) {
    const rebased = imported.line.replace(/(['"])(\.\.?\/[^'"]*)\1/, (_, q, p) => `${q}${path.posix.normalize(prefix + p)}${q}`);
    newImports.push(rebased);
  } else {
    const decl = declarations.get(name);
    props.push({ name, type: decl ? decl.type : 'any' });
  }
}

let component = fs.readFileSync(componentFile, 'utf8');
// merge each needed binding into an existing import from the same module, or append a new line
for (const line of newImports) {
  const parsed = line.match(/^import\s+(.+?)\s+from\s+(['"][^'"]+['"]);$/);
  if (!parsed) continue;
  const [, clause, mod] = parsed;
  const namedMatch = clause.match(/\{([^}]*)\}/);
  const named = namedMatch ? namedMatch[1].split(',').map(n => n.trim()).filter(Boolean) : [];
  const defaultName = clause.replace(namedMatch ? namedMatch[0] : '', '').trim().replace(/,$/, '').trim();
  const existing = new RegExp(`^import\\s+(.+?)\\s+from\\s+${mod.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')};$`, 'm');
  const match = component.match(existing);
  if (!match) {
    component = component.replace(/(import[^\n]*\n)(?!import)/, `$1${line}\n`);
    continue;
  }
  const existingNamedMatch = match[1].match(/\{([^}]*)\}/);
  const existingNamed = existingNamedMatch ? existingNamedMatch[1].split(',').map(n => n.trim()).filter(Boolean) : [];
  const merged = [...new Set([...existingNamed, ...named])];
  const existingDefault = match[1].replace(existingNamedMatch ? existingNamedMatch[0] : '', '').trim().replace(/,$/, '').trim() || defaultName;
  const rebuilt = `import ${[existingDefault, merged.length ? `{ ${merged.join(', ')} }` : ''].filter(Boolean).join(', ')} from ${mod};`;
  component = component.replace(match[0], rebuilt);
}

const ifaceStart = component.indexOf('interface Props {');
const ifaceEnd = component.indexOf('\n}\n\nexport default function', ifaceStart) >= 0 ? component.indexOf('\n}\n\nexport default function', ifaceStart) : component.indexOf('}\n\nexport default function', ifaceStart);
const existingBody = ifaceStart >= 0 && ifaceEnd > ifaceStart ? component.slice(ifaceStart + 'interface Props {'.length, ifaceEnd) : '';
const existingNames = new Set([...existingBody.matchAll(/^\s{2}([A-Za-z_$][\w$]*):/gm)].map(m => m[1]));
const interfaceBody = props.filter(p => !existingNames.has(p.name)).map(p => `  ${p.name}: ${p.type};`).join('\n');
component = component.slice(0, ifaceEnd) + '\n' + interfaceBody + component.slice(ifaceEnd);
component = component.replace(/export default function \w+\([^)]*\)/, `export default function ${componentName}({\n${props.map(p => p.name).join(', ')}\n}: Props)`);
fs.writeFileSync(componentFile, component);

let screen = fs.readFileSync(screenFile, 'utf8');
const componentTag = '<' + componentName;
const componentTagStart = screen.indexOf(componentTag);
if (componentTagStart >= 0) {
  const componentTagEnd = screen.indexOf('/>', componentTagStart);
  if (componentTagEnd >= 0) {
    const attributesStart = componentTagStart + componentTag.length;
    const attributes = screen.slice(attributesStart, componentTagEnd).trim();
    const attributeTokens = attributes ? attributes.split(/\s+/) : [];
    const hasCanEdit = attributeTokens.includes('canEdit={canEdit}');
    if (attributeTokens.every(attribute => attribute === 'canEdit={canEdit}')) {
      const propLines = props.map(p => '        ' + p.name + '={' + p.name + '}').join('\n');
      const canEditLine = hasCanEdit ? '        canEdit={canEdit}\n' : '';
      const updatedTag = '<' + componentName + '\n' + canEditLine + propLines + '\n      />';
      screen = screen.slice(0, componentTagStart) + updatedTag + screen.slice(componentTagEnd + 2);
    }
  }
}
fs.writeFileSync(screenFile, screen);

console.log(`imports: ${newImports.length}, props: ${props.length}`);
console.log(props.map(p => `${p.name}: ${p.type}`).join('\n'));
