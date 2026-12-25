const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const screen = read('screens/integrated/RouteScreen_feedback.tsx');
const domain = read('utils/api/domains/feedback.ts');
const routes = read('constants/routes.ts');

test('the screen reports the route the user was on, not a blank they must fill', () => {
  assert.match(screen, /usePathname/, 'the screen reads the current route');
  assert.match(screen, /useState\(pathname/, 'the route prefills the screen field');
});

test('a report too short to act on cannot be sent', () => {
  const threshold = Number((screen.match(/MIN_MESSAGE\s*=\s*(\d+)/) || [])[1]);
  assert.equal(threshold, 10, 'the screen states its own minimum');
  assert.match(screen, /tooShort/, 'the send control is gated on the minimum');
  assert.match(screen, /disabled=\{tooShort \|\| sending\}/, 'the button is disabled, not merely warned');
});

test('the screen minimum matches the schema the server enforces', (t) => {
  const serverSchema = path.join(root, '..', 'server', 'validation', 'schemas.js');
  if (!fs.existsSync(serverSchema)) {
    t.skip('server tree not checked out beside the client');
    return;
  }
  const source = fs.readFileSync(serverSchema, 'utf8');
  const block = source.slice(source.indexOf('feedbackCreateSchema'), source.indexOf('feedbackUpdateSchema'));
  const message = (block.match(/message: z\.string\(\)[\s\S]*?\.min\((\d+)/) || [])[1];
  assert.equal(Number(message), 10, 'the server refuses what the screen already refuses');
});

test('the report carries the three things a triage needs', () => {
  assert.match(domain, /category: FeedbackCategory/, 'kind');
  assert.match(domain, /severity\?: FeedbackSeverity/, 'cost');
  assert.match(domain, /message: string/, 'what happened');
});

test('feedback is reachable from the sidebar, under Settings', () => {
  assert.match(routes, /\{ path: '\/feedback'[^}]*navigationGroup: 'settings'/, 'registered route');
  const settings = routes.slice(routes.indexOf("key: 'settings'"));
  assert.match(settings.slice(0, 400), /'\/feedback'/, 'listed in the settings group');
});
