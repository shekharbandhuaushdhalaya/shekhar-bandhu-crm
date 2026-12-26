/**
 * The server and the client must agree on the list of realtime events.
 *
 * Plain Node, no database: this is a contract between two text files, and a mismatch is
 * either an event that dies at the socket (the server sends it, nobody listens) or a
 * listener that can never fire. Both are silent in production, which is why the check is
 * a test rather than a convention.
 */
const fs = require('node:fs');
const path = require('node:path');

const SERVER_ROOT = path.resolve(__dirname, '..');
const REGISTRY = path.resolve(SERVER_ROOT, '..', 'admin-crm', 'utils', 'appEventNames.ts');
const SKIP_DIRS = new Set(['node_modules', '__tests__', 'coverage', '.git']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function emittedEvents() {
  const names = new Set();
  for (const file of walk(SERVER_ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\.emit\(\s*'([a-z0-9_]+)'/g)) names.add(match[1]);
    // The request-scoped emitter in app.js sends through toFirm/toUser, whose second argument is
    // the event name; a scan that only knew `.emit('name'` stopped seeing those the day they moved.
    for (const match of text.matchAll(/\.(?:toFirm|toUser)\(\s*[^,]+,\s*'([a-z0-9_]+)'/g)) names.add(match[1]);
  }
  return names;
}

function listBlock(source, name) {
  const match = source.match(new RegExp(`export const ${name}[^=]*= \\[([\\s\\S]*?)\\] as const;`));
  if (!match) throw new Error(`${name} is not in the client registry`);
  return [...match[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
}

function clientRegistry() {
  const source = fs.readFileSync(REGISTRY, 'utf8');
  const never = source.match(/export const NEVER_EMITTED_OK[\s\S]*?\n\];/);
  const withoutDataset = source.match(/export const EVENTS_WITHOUT_DATASET[\s\S]*?\n\};/);
  const excuses = never
    ? [...never[0].matchAll(/\{([\s\S]*?)\}/g)]
      .map((block) => ({
        name: (block[1].match(/name: '([a-z0-9_]+)'/) || [])[1],
        reason: (block[1].match(/reason: '([^']+)'/) || [])[1] || '',
      }))
      .filter((entry) => entry.name)
    : [];
  return {
    events: listBlock(source, 'SOCKET_EVENTS'),
    neverEmitted: excuses,
    withoutDataset: withoutDataset
      ? [...withoutDataset[0].matchAll(/^\s{2}([a-z0-9_]+): '/gm)].map((m) => m[1])
      : [],
  };
}

describe('socket event parity', () => {
  const emitted = emittedEvents();
  const client = clientRegistry();

  test('the registry is a list of distinct lowercase names', () => {
    expect(client.events.length).toBe(new Set(client.events).size);
    for (const name of client.events) expect(name).toMatch(/^[a-z0-9_]+$/);
  });

  test('every event the server sends is registered on the client', () => {
    const missing = [...emitted].filter((name) => !client.events.includes(name)).sort();
    expect(missing).toEqual([]);
  });

  test('every registered event is either sent by the server or excused with a reason', () => {
    const excused = client.neverEmitted.map((entry) => entry.name);
    const unexplained = client.events
      .filter((name) => !emitted.has(name) && !excused.includes(name))
      .sort();
    expect(unexplained).toEqual([]);
  });

  test('each excuse says why, and stops being needed the day the server sends the event', () => {
    expect(client.neverEmitted.length).toBeGreaterThan(0);
    for (const entry of client.neverEmitted) {
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(client.events).toContain(entry.name);
      expect(emitted.has(entry.name)).toBe(false);
    }
  });

  test('an event with no dataset is still a registered event', () => {
    for (const name of client.withoutDataset) expect(client.events).toContain(name);
  });
});
