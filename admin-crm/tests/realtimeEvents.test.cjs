const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// The twenty events the server was sending into silence, found by the connectivity audit.
const AUDIT_EVENTS = [
  'deviation_updated', 'equipment_updated', 'line_clearance_updated',
  'mfg_batch_updated', 'mfg_batch_released', 'mfg_batch_qr_revoked',
  'mfg_pack_serials_generated', 'mfg_pack_serial_revoked',
  'recall_initiated', 'quality_alert', 'retention_sample_updated',
  'po_updated', 'purchase_requisition_updated', 'supplier_quotation_updated',
  'supplier_return_updated', 'grn_updated', 'vendor_qualification_updated',
  'payment_run_updated', 'lead_updated', 'whatsapp_broadcast',
];

const registryNames = () => {
  const block = read('utils/appEventNames.ts').match(/export const SOCKET_EVENTS = \[([\s\S]*?)\] as const;/)[1];
  return [...block.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
};

const cachePatterns = () => {
  const block = read('app/_layout.tsx').match(/socketEventCachePatterns: Record<string, string> = \{([\s\S]*?)\n    \};/)[1];
  return Object.fromEntries([...block.matchAll(/^\s+([a-z0-9_]+): '([^']+)',$/gm)].map((m) => [m[1], m[2]]));
};

const withoutDataset = () => {
  const block = read('utils/appEventNames.ts').match(/export const EVENTS_WITHOUT_DATASET[\s\S]*?\n\};/)[0];
  return [...block.matchAll(/^\s{2}([a-z0-9_]+): '/gm)].map((m) => m[1]);
};

test('all twenty audit events are registered', () => {
  const names = registryNames();
  for (const event of AUDIT_EVENTS) assert.ok(names.includes(event), `${event} must be registered`);
});

test('the one registered event the server never sends is excused, and the excuse names it', () => {
  const source = read('utils/appEventNames.ts');
  const block = source.match(/export const NEVER_EMITTED_OK[\s\S]*?\n\];/);
  assert.ok(block, 'NEVER_EMITTED_OK must exist so the gap has a name');
  const excuses = [...block[0].matchAll(/name: '([a-z0-9_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(excuses, ['new_web_order']);
  assert.match(block[0], /reason: '[^']{40,}'/);
  assert.ok(registryNames().includes('new_web_order'));
});

test('an event without a cached dataset is named, with a reason, instead of silently dropped', () => {
  const skip = withoutDataset();
  assert.deepEqual(skip.sort(), ['retention_sample_updated', 'whatsapp_broadcast']);
  const source = read('utils/appEventNames.ts');
  for (const event of skip) {
    assert.match(source, new RegExp(`${event}: '[^']{20,}'`), `${event} needs a reason`);
  }
});

test('every registered event refreshes one dataset, and every pattern names a registered event', () => {
  const names = registryNames();
  const patterns = cachePatterns();
  const skip = withoutDataset();

  const unhandled = names.filter((name) => !patterns[name] && !skip.includes(name));
  assert.deepEqual(unhandled, [], 'each event either drops a cache entry or is listed as having no dataset');

  for (const key of Object.keys(patterns)) {
    assert.ok(names.includes(key), `${key} has a pattern but is not a registered event`);
  }
});

test('each pattern added for an audit event is a path the api layer actually requests', () => {
  const apiDir = path.join(__dirname, '..', 'utils', 'api');
  const sources = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts')) sources.push(fs.readFileSync(full, 'utf8'));
    }
  };
  walk(apiDir);
  const haystack = sources.join('\n');
  const patterns = cachePatterns();
  // The older entries are cache-key substrings chosen before this audit; the twenty added
  // here are derived from a request path, so each one has to be one.
  for (const event of AUDIT_EVENTS) {
    const pattern = patterns[event];
    if (!pattern) continue;
    assert.ok(
      haystack.includes(`/${pattern}`),
      `${event} maps to "${pattern}", which no api call requests`,
    );
  }
});

test('the banner asks for the same right the route registry guards the page with', () => {
  const alerts = read('utils/realtimeAlerts.ts');
  const routes = read('constants/routes.ts');
  const wanted = [...alerts.matchAll(/path: '([^']+)',[\s\S]{0,400}?permission: '([a-z:*]+)'/g)]
    .map((m) => ({ path: m[1], permission: m[2] }));
  assert.ok(wanted.length >= 3, 'each alert declares a destination and a right');

  for (const entry of wanted) {
    const route = routes.match(new RegExp(`\\{ path: '${entry.path.replace(/\//g, '\\/')}'[^\\n]*`));
    assert.ok(route, `${entry.path} must be a registered route`);
    assert.ok(
      route[0].includes(`permission: '${entry.permission}'`),
      `${entry.path} is guarded by another right than ${entry.permission}`,
    );
  }
});

test('a banner shows a document reference and nothing else from the payload', () => {
  const alerts = read('utils/realtimeAlerts.ts');
  for (const field of ['reason', 'productName', 'customer', 'notes', 'message', 'phone', 'email']) {
    assert.doesNotMatch(alerts, new RegExp(`field\\(payload, '${field}'\\)`), `${field} must not reach a banner`);
  }
  assert.match(alerts, /const REFERENCE = \/\^\[A-Za-z0-9\]/, 'references are whitelisted, not escaped');
});

test('the host never blocks the page and never shows what the reader cannot open', () => {
  const host = read('components/RealtimeAlertHost.tsx');
  assert.match(host, /pointerEvents="box-none"/);
  assert.match(host, /perm\.can\(alert\.permission\)/);
  assert.match(host, /accessibilityRole="alert"/);
  assert.match(host, /accessibilityLabel=\{`Dismiss \$\{alert\.title\}`\}/);
  assert.doesNotMatch(host, /<Modal\b/, 'a banner is not a modal');
  assert.doesNotMatch(host, /Shadows\./, 'the shell has no room for a second floating shadow');
  assert.match(host, /\.slice\(-MAX_VISIBLE\)/, 'the list is bounded');
});

test('the host listens to the same events the alert module turns into banners', () => {
  const host = read('components/RealtimeAlertHost.tsx');
  assert.match(host, /ALERT_EVENTS\.map\(\(event\) => appEvents\.on\(socketEventKey\(event\)/);
  const alerts = read('utils/realtimeAlerts.ts');
  assert.match(alerts, /export const ALERT_EVENTS = \['recall_initiated', 'quality_alert', 'mfg_batch_released'\] as const;/);
});

test('the host is mounted once, in the shell', () => {
  const layout = read('app/_layout.tsx');
  const mounts = layout.match(/<RealtimeAlertHost \/>/g) || [];
  assert.equal(mounts.length, 1);
  assert.match(layout, /import \{ RealtimeAlertHost \} from '\.\.\/components\/RealtimeAlertHost';/);
});

test('an event with no pattern no longer empties every cached list', () => {
  const layout = read('app/_layout.tsx');
  assert.doesNotMatch(layout, /'__all__'/, 'the old fallback dropped the whole cache for one event');
  assert.match(layout, /const pattern = socketEventCachePatterns\[eventName\];\n\s+if \(pattern\) \{/);
});
