// A Zod schema and the model it validates against drift silently: the schema is a closed
// object, so validate() drops every key it does not name, and the handler then reads undefined.
// Three features shipped broken that way (manual stock receipts, contact stage changes, MR
// expense notes). These two checks read the tree, not a fixture.
const fs = require('fs');
const path = require('path');
const schemas = require('../validation/schemas');

const ROOT = path.join(__dirname, '..');
const ROUTES = path.join(ROOT, 'routes');
const MODELS = path.join(ROOT, 'models');

const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
};

const zodDef = (node) => (node && node._zod && node._zod.def) || null;

const isPassthrough = (node) => {
  const def = zodDef(node);
  return Boolean(def && def.catchall && zodDef(def.catchall) && zodDef(def.catchall).type === 'unknown');
};

const shapeOf = (node) => {
  const def = zodDef(node);
  if (!def || def.type !== 'object') return null;
  return def.shape || {};
};

const enumValuesOf = (node) => {
  let def = zodDef(node);
  while (def && ['optional', 'default', 'nullable', 'readonly'].includes(def.type) && def.innerType) {
    def = zodDef(def.innerType);
  }
  return def && def.type === 'enum' ? def.values : null;
};

describe('a route reads only the body keys its schema names', () => {
  const findings = [];

  for (const file of walk(ROUTES)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/validate\(\s*schemas\.(\w+)\s*(\.partial\(\))?\s*\)/g)) {
      const schema = schemas[match[1]];
      if (!schema || isPassthrough(schema)) continue;
      const shape = shapeOf(schema);
      if (!shape) continue;

      const start = match.index + match[0].length;
      const nextRoute = source.indexOf('\nrouter.', start);
      const handler = source.slice(start, nextRoute === -1 ? source.length : nextRoute);

      const reads = new Set();
      for (const read of handler.matchAll(/req\.body\.(\w+)/g)) reads.add(read[1]);
      for (const destructure of handler.matchAll(/(?:const|let)\s*\{([^}]+)\}\s*=\s*req\.body/g)) {
        for (const part of destructure[1].split(',')) {
          const key = part.split(':')[0].trim();
          if (/^[A-Za-z_$][\w$]*$/.test(key)) reads.add(key);
        }
      }

      const missing = [...reads].filter((key) => !Object.prototype.hasOwnProperty.call(shape, key));
      if (missing.length) {
        const line = source.slice(0, match.index).split('\n').length;
        findings.push(`${path.relative(ROOT, file)}:${line} ${match[1]} drops ${missing.join(', ')}`);
      }
    }
  }

  test('no handler reads a key its closed schema strips', () => {
    expect(findings).toEqual([]);
  });
});

describe('a schema and its model agree on every enum they both declare', () => {
  const drift = [];

  for (const file of walk(MODELS)) {
    const source = fs.readFileSync(file, 'utf8');
    const declared = source.match(/mongoose\.model\(\s*'([^']+)'/);
    if (!declared) continue;

    const modelName = declared[1];
    const schemaName = `${modelName[0].toLowerCase()}${modelName.slice(1)}Schema`;
    const schema = schemas[schemaName];
    if (!schema) continue;
    const shape = shapeOf(schema);
    if (!shape) continue;

    const model = require(path.join(MODELS, path.basename(file)));
    for (const [key, node] of Object.entries(shape)) {
      const modelPath = model.schema.path(key);
      const schemaValues = enumValuesOf(node);
      if (!modelPath || !modelPath.enumValues || !modelPath.enumValues.length || !schemaValues) continue;

      const modelSet = [...modelPath.enumValues].sort();
      const schemaSet = [...schemaValues].sort();
      if (modelSet.join('|') !== schemaSet.join('|')) {
        drift.push(`${modelName}.${key}: model [${modelSet.join(', ')}] vs ${schemaName} [${schemaSet.join(', ')}]`);
      }
    }
  }

  test('no enum disagrees with the model', () => {
    expect(drift).toEqual([]);
  });
});
