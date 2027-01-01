const fs = require('fs');
const path = require('path');

/**
 * The conventions this repository is willing to be held to, and the ones it is still drifting on.
 *
 * Three rules are absolute because the whole tree already satisfies them: a permission is named
 * `resource:action`, and it is written the same way everywhere. The rest are ratchets: the tree
 * does not satisfy them yet, so what exists today is recorded in apiConventionsBaseline.json and the
 * test fails when a new deviation appears. A ratchet can only turn one way without someone editing
 * the baseline on purpose, which is the point.
 *
 * Run `UPDATE_API_CONVENTIONS=1 npx jest apiConventions` to re-record the baseline after a
 * deliberate change. See docs/API_CONVENTIONS.md and docs/STATUS_VOCABULARY.md.
 */

const SERVER_DIR = path.join(__dirname, '..');
const BASELINE_PATH = path.join(__dirname, 'apiConventionsBaseline.json');
const PERMISSION_PATTERN = /^[a-z][a-z0-9]*:[a-zA-Z][a-zA-Z0-9]*$/;

const ACTION_WORDS = ['approve', 'reject', 'cancel', 'reverse', 'release', 'finalize'];
// The verb each action should use. Recorded as proposed until the owner settles decision D-E; the
// baseline carries the verbs in use today so a fourth spelling cannot appear meanwhile.
const PROPOSED_VERB = {
  approve: 'patch',
  reject: 'patch',
  cancel: 'patch',
  finalize: 'patch',
  release: 'patch',
  reverse: 'post',
};

const BARE_ENVELOPE_PATTERN = /res\.json\((items|rows|results|list)\)/g;

function walk(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap(entry =>
      entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]
    );
}

const relative = file => path.relative(SERVER_DIR, file).split(path.sep).join('/');

function routeFiles() {
  return walk(path.join(SERVER_DIR, 'routes')).filter(file => file.endsWith('.js'));
}

function modelFiles() {
  return walk(path.join(SERVER_DIR, 'models')).filter(file => file.endsWith('.js'));
}

/**
 * { action: { verb: count } } for every /approve, /reverse, ... route in the tree.
 *
 * Counted rather than listed, so a route that copies an existing deviation is still a new
 * deviation and still fails; only a change to the baseline lets the number go up.
 */
function actionVerbs() {
  const found = {};
  for (const file of routeFiles()) {
    const source = fs.readFileSync(file, 'utf8');
    const routePattern = /router\.(patch|post|put)\(\s*['"`]([^'"`]+)['"`]/g;
    let match;
    while ((match = routePattern.exec(source))) {
      const [, verb, routePath] = match;
      const action = ACTION_WORDS.find(word =>
        new RegExp(`(^|[/_-])${word}($|[/_-])`).test(routePath)
      );
      if (!action) continue;
      found[action] = found[action] || {};
      found[action][verb] = (found[action][verb] || 0) + 1;
    }
  }
  return found;
}

/** The routes that use a verb other than the one proposed for their action. */
function deviations(verbs) {
  const off = {};
  for (const [action, byVerb] of Object.entries(verbs)) {
    for (const [verb, count] of Object.entries(byVerb)) {
      if (verb === PROPOSED_VERB[action]) continue;
      off[action] = off[action] || {};
      off[action][verb] = count;
    }
  }
  return off;
}

/** Bare list responses per file; the canonical envelope is the target, these are the debt. */
function bareEnvelopes() {
  const counts = {};
  for (const file of routeFiles()) {
    const source = fs.readFileSync(file, 'utf8');
    const found = [...source.matchAll(BARE_ENVELOPE_PATTERN)].length;
    if (found) counts[relative(file)] = found;
  }
  return counts;
}

/** The status words a model's enumerations allow. */
function statusVocabulary() {
  const words = new Set();
  const fields = {};
  for (const file of modelFiles()) {
    const source = fs.readFileSync(file, 'utf8');
    const enumPattern = /status\s*:\s*\{[^}]*enum\s*:\s*\[([^\]]*)\]/gs;
    let match;
    while ((match = enumPattern.exec(source))) {
      for (const quoted of match[1].matchAll(/'([^']+)'/g)) words.add(quoted[1]);
      fields[relative(file)] = (fields[relative(file)] || 0) + 1;
    }
  }
  return { words: [...words].sort(), fields };
}

function permissions() {
  const names = new Set();
  for (const file of routeFiles()) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/authorize\(\s*['"]([^'"]+)['"]/g)) names.add(match[1]);
  }
  return [...names].sort();
}

function measure() {
  return {
    generated: new Date().toISOString().slice(0, 10),
    permissionPattern: PERMISSION_PATTERN.source,
    actionVerbs: actionVerbs(),
    deviations: deviations(actionVerbs()),
    bareEnvelopes: bareEnvelopes(),
    statusVocabulary: statusVocabulary().words,
  };
}

const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
const current = measure();

describe('permissions are named the same way everywhere', () => {
  const all = permissions();

  test('there are permissions to check', () => {
    expect(all.length).toBeGreaterThan(100);
  });

  test('every permission is resource:action, both halves camelCase-safe', () => {
    const malformed = all.filter(name => !PERMISSION_PATTERN.test(name));
    expect(malformed).toEqual([]);
  });
});

describe('an action keeps the verbs it already uses', () => {
  const verbs = actionVerbs();
  const off = deviations(verbs);

  test('no action grows a deviating route', () => {
    const grown = [];
    for (const [action, byVerb] of Object.entries(off)) {
      for (const [verb, count] of Object.entries(byVerb)) {
        const recorded = baseline.deviations[action]?.[verb] || 0;
        if (count > recorded) grown.push(`${action} ${verb}: ${count} (baseline ${recorded})`);
      }
    }
    expect(grown).toEqual([]);
  });

  test('a deviation that disappears is re-recorded on purpose', () => {
    const cleaned = [];
    for (const [action, byVerb] of Object.entries(baseline.deviations)) {
      for (const [verb, count] of Object.entries(byVerb)) {
        if ((off[action]?.[verb] || 0) < count) cleaned.push(`${action} ${verb}`);
      }
    }
    expect(cleaned).toEqual([]);
  });

  test('every action is still routed somewhere', () => {
    const vanished = ACTION_WORDS.filter(action => !verbs[action]);
    expect(vanished).toEqual([]);
  });

  test('the proposed verbs are recorded, even where they are not yet obeyed', () => {
    for (const [action, verb] of Object.entries(PROPOSED_VERB)) {
      expect(baseline.proposedVerbs[action]).toBe(verb);
    }
  });
});

describe('list responses', () => {
  const bare = bareEnvelopes();

  test('no file adds a bare list response', () => {
    const grown = Object.entries(bare)
      .filter(([file, count]) => count > (baseline.bareEnvelopes[file] || 0))
      .map(([file, count]) => `${file}: ${count} (baseline ${baseline.bareEnvelopes[file] || 0})`);
    expect(grown).toEqual([]);
  });

  test('the debt only shrinks: files that cleaned up are re-recorded on purpose', () => {
    const cleaned = Object.entries(baseline.bareEnvelopes)
      .filter(([file, count]) => (bare[file] || 0) < count)
      .map(([file]) => file);
    expect(cleaned).toEqual([]);
  });
});

describe('status vocabulary', () => {
  const { words } = statusVocabulary();

  test('no model invents a status word outside the recorded vocabulary', () => {
    const invented = words.filter(word => !baseline.statusVocabulary.includes(word));
    expect(invented).toEqual([]);
  });

  test('a word that leaves the vocabulary is a deliberate change', () => {
    const dropped = baseline.statusVocabulary.filter(word => !words.includes(word));
    expect(dropped).toEqual([]);
  });

  test('every status word is snake_case', () => {
    const malformed = words.filter(word => !/^[a-z][a-z0-9_]*$/.test(word));
    expect(malformed).toEqual([]);
  });
});

describe('the conventions note quotes what the scanner measured', () => {
  // docs/API_CONVENTIONS.md states these counts in prose. Nothing read that page, so its two
  // "measured across" numbers had drifted (28 -> 31 responses opening with `{ items`, and 15
  // against its own table's 13 bare lists). `verify` printed a claim that the prose and the
  // baseline cannot disagree; this is that claim, made true.
  const note = fs.readFileSync(path.join(SERVER_DIR, '..', 'docs', 'API_CONVENTIONS.md'), 'utf8');
  const stated = (pattern, what, group = 1) => {
    const match = note.match(pattern);
    if (!match) throw new Error(`docs/API_CONVENTIONS.md no longer states ${what}`);
    return Number(match[group]);
  };
  const sum = byVerb => Object.values(byVerb).reduce((total, verbs) =>
    total + Object.values(verbs).reduce((inner, count) => inner + count, 0), 0);
  const totalOf = counts => Object.values(counts).reduce((total, count) => total + count, 0);

  test('the route-file and envelope counts in the section 2 sentence are current', () => {
    const files = routeFiles();
    const envelopeOpens = files.reduce((total, file) =>
      total + [...fs.readFileSync(file, 'utf8').matchAll(/res\.json\(\{\s*items\b/g)].length, 0);
    expect(stated(/Measured across the (\d+) route files/, 'the route-file count')).toBe(files.length);
    expect(stated(/(\d+) responses open with `\{ items`/, 'the `{ items` response count')).toBe(envelopeOpens);
    expect(stated(/(\d+) return a bare\s+`items`/, 'the bare-array count')).toBe(totalOf(bareEnvelopes()));
  });

  test('the three ratchet numbers in the table are the baseline', () => {
    expect(stated(/(\d+) routes off the proposed verb/, 'the verb debt')).toBe(sum(baseline.deviations));
    expect(stated(/(\d+) bare list responses in (\d+) files/, 'the bare-response files')).toBe(
      Object.keys(baseline.bareEnvelopes).length);
    expect(stated(/(\d+) words across (\d+) enumerations/, 'the vocabulary size')).toBe(
      baseline.statusVocabulary.length);
    const enumerations = Object.values(statusVocabulary().fields).reduce((total, count) => total + count, 0);
    expect(stated(/(\d+) words across (\d+) enumerations/, 'the enumeration count', 2)).toBe(enumerations);
  });
});

if (process.env.UPDATE_API_CONVENTIONS === '1') {
  const next = {
    ...current,
    proposedVerbs: PROPOSED_VERB,
    actionVerbs: current.actionVerbs,
    deviations: current.deviations,
    bareEnvelopes: current.bareEnvelopes,
    statusVocabulary: current.statusVocabulary,
  };
  fs.writeFileSync(BASELINE_PATH, `${JSON.stringify(next, null, 2)}\n`);
}
