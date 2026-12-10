// Moves a contiguous run of screen-level handlers into a hook that receives the
// screen state it reads and returns the handlers it defines.
// usage: node scripts/extract-hook.cjs <screen> <HookName> <startMarker> <endMarker> <outFile>
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const [screenFile, hookName, startMarker, endMarker, outFile] = process.argv.slice(2);
if (!screenFile || !hookName || !startMarker || !endMarker || !outFile) {
  console.error('usage: node scripts/extract-hook.cjs <screen> <HookName> <startMarker> <endMarker> <outFile>');
  process.exit(1);
}

const screenSrc = fs.readFileSync(screenFile, 'utf8');
const sf = ts.createSourceFile(screenFile, screenSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function inferType(node) {
  if (!node) return 'any';
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return 'string';
  if (ts.isNumericLiteral(node)) return 'number';
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) return 'boolean';
  if (ts.isArrayLiteralExpression(node)) {
    const kinds = new Set(node.elements.map(el => inferType(el)));
    return kinds.size === 1 ? `${[...kinds][0]}[]` : 'any[]';
  }
  if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) return node.type.getText(sf);
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText(sf);
    if (callee.endsWith('.useState')) {
      const t = node.typeArguments && node.typeArguments[0];
      return `Dispatch<SetStateAction<${t ? t.getText(sf) : (node.arguments[0] ? inferType(node.arguments[0]) : 'any')}>>`;
    }
    if (callee.endsWith('.useRef')) return `MutableRefObject<${node.typeArguments ? node.typeArguments[0].getText(sf) : 'any'}>`;
    if (callee === 'useLocalSearchParams') return 'Record<string, string | undefined>';
    return 'any';
  }
  if (ts.isIdentifier(node)) return /^[A-Z]/.test(node.text) ? node.text : 'any';
  return 'any';
}

const startIdx = screenSrc.indexOf(startMarker);
const endIdx = screenSrc.indexOf(endMarker, startIdx);
if (startIdx < 0 || endIdx < 0) {
  console.error('markers not found');
  process.exit(1);
}

// only statement-level bindings of the component body count as screen state;
// anything declared inside a handler stays with the moved code
const declarations = new Map();
function componentBodyContaining(pos) {
  let found = null;
  (function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.body && node.getStart(sf) <= pos && pos < node.end) found = node.body;
    ts.forEachChild(node, visit);
  })(sf);
  return found;
}
const body = componentBodyContaining(startIdx);
if (!body) {
  console.error('component body not found');
  process.exit(1);
}
for (const stmt of body.statements) {
  if (!ts.isVariableStatement(stmt)) continue;
  for (const decl of stmt.declarationList.declarations) {
    const init = decl.initializer;
    const pos = decl.getStart(sf);
    if (ts.isArrayBindingPattern(decl.name)) {
      const names = decl.name.elements.filter(el => ts.isBindingElement(el)).map(el => el.name.getText(sf));
      if (init && ts.isCallExpression(init) && /(^|\.)useState$/.test(init.expression.getText(sf))) {
        const t = init.typeArguments && init.typeArguments[0];
        const valueType = t ? t.getText(sf) : (init.arguments[0] ? inferType(init.arguments[0]) : 'any');
        if (names[0]) declarations.set(names[0], { type: valueType, pos });
        if (names[1]) declarations.set(names[1], { type: `Dispatch<SetStateAction<${valueType}>>`, pos });
      } else if (init && ts.isCallExpression(init) && /(^|\.)useRef$/.test(init.expression.getText(sf))) {
        const t = init.typeArguments && init.typeArguments[0];
        if (names[0]) declarations.set(names[0], { type: `MutableRefObject<${t ? t.getText(sf) : 'any'}>`, pos });
      } else if (names[0]) {
        declarations.set(names[0], { type: 'any', pos });
      }
      continue;
    }
    if (ts.isObjectBindingPattern(decl.name)) {
      for (const el of decl.name.elements) {
        if (ts.isBindingElement(el)) declarations.set(el.name.getText(sf), { type: 'any', pos });
      }
      continue;
    }
    if (!ts.isIdentifier(decl.name)) continue;
    const name = decl.name.text;
    let type = decl.type ? decl.type.getText(sf) : null;
    if (!type && init) {
      if (ts.isCallExpression(init) && /(^|\.)useState$/.test(init.expression.getText(sf))) {
        const t = init.typeArguments && init.typeArguments[0];
        type = `Dispatch<SetStateAction<${t ? t.getText(sf) : inferType(init.arguments[0])}>>`;
      } else if (ts.isCallExpression(init) && /(^|\.)useRef$/.test(init.expression.getText(sf))) {
        type = `MutableRefObject<${init.typeArguments ? init.typeArguments[0].getText(sf) : 'any'}>`;
      } else if (ts.isArrowFunction(init)) {
        const params = init.parameters.map(p => `${p.name.getText(sf)}: ${p.type ? p.type.getText(sf) : 'any'}`).join(', ');
        const declared = init.type ? init.type.getText(sf) : null;
        const isAsync = init.modifiers && init.modifiers.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
        type = declared ? `(${params}) => ${declared}` : (isAsync ? `(${params}) => Promise<any>` : '(...args: any[]) => any');
      } else {
        type = inferType(init);
      }
    }
    declarations.set(name, { type: type || 'any', pos });
  }
}

const block = screenSrc.slice(startIdx, endIdx);

// bindings introduced anywhere inside the moved code, at any nesting depth
const local = new Set();
const wrapped = ts.createSourceFile('block.tsx', `function __wrap() {\n${block}\n}`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
(function collect(node) {
  if (ts.isVariableDeclaration(node)) {
    (node.name.getText(wrapped).match(/[A-Za-z_$][\w$]*/g) || []).forEach(n => local.add(n));
  }
  if (ts.isParameter(node)) {
    (node.name.getText(wrapped).match(/[A-Za-z_$][\w$]*/g) || []).forEach(n => local.add(n));
  }
  if (ts.isCatchClause(node) && node.variableDeclaration) {
    (node.variableDeclaration.name.getText(wrapped).match(/[A-Za-z_$][\w$]*/g) || []).forEach(n => local.add(n));
  }
  if (ts.isFunctionDeclaration(node) && node.name) local.add(node.name.text);
  ts.forEachChild(node, collect);
})(wrapped);

const exported = [...block.matchAll(/^  const ([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);

// a name is a dependency only when its declaration sits outside the moved range
const used = new Set();
for (const id of (block.match(/[A-Za-z_$][\w$]*/g) || [])) {
  const decl = declarations.get(id);
  if (!decl) continue;
  if (decl.pos >= startIdx && decl.pos < endIdx) continue;
  used.add(id);
}

const screenDir = path.dirname(path.resolve(screenFile));
const outDir = path.dirname(path.resolve(outFile));
const depth = path.relative(screenDir, outDir).split(path.sep).filter(Boolean).length;
const rebase = (spec) => (spec.startsWith('.') ? path.posix.normalize('../'.repeat(depth) + spec) : spec);
const importLines = [];
for (const stmt of sf.statements) {
  if (!ts.isImportDeclaration(stmt)) continue;
  const moduleSpec = stmt.moduleSpecifier.text;
  if (moduleSpec.startsWith('./manufacturing/')) continue;
  const clause = stmt.importClause ? stmt.importClause.getText(sf) : '';
  importLines.push(`import ${clause} from '${rebase(moduleSpec)}';`.replace(/\s+/g, ' '));
}
let header = importLines.join('\n');

const deps = [...used].sort();
if (deps.some(d => (declarations.get(d).type || '').includes('Dispatch<SetStateAction'))) {
  header = `import type { Dispatch, SetStateAction } from 'react';\n` + header;
}
if (deps.some(d => (declarations.get(d).type || '').includes('MutableRefObject'))) {
  header = `import type { MutableRefObject } from 'react';\n` + header;
}

const hook = `${header}

interface Deps {
${deps.map(d => `  ${d}: ${declarations.get(d).type};`).join('\n')}
}

export function ${hookName}({ ${deps.join(', ')} }: Deps) {
${block.replace(/\s+$/, '\n')}  return { ${exported.join(', ')} };
}
`;

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, hook);

const call = `  const { ${exported.join(', ')} } = ${hookName}({\n${deps.map(d => `    ${d}`).join(',\n')}\n  });\n`;
fs.writeFileSync(screenFile, screenSrc.slice(0, startIdx) + call + screenSrc.slice(endIdx));
console.log(`moved ${exported.length} handlers, ${deps.length} deps -> ${outFile}`);
