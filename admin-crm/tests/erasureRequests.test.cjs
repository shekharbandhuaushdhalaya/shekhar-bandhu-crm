const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { actionsFor, dueLabel, isOverdue, partyLine, summarise, daysUntilDue } = require('../.test-dist/features/privacy/erasureQueue.js');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const screen = read('screens/integrated/RouteScreen_erasureRequests.tsx');
const routes = read('constants/routes.ts');

const now = new Date('2026-12-10T00:00:00Z');
const inDays = (days) => new Date(now.getTime() + days * 86400000).toISOString();

test('a deadline is a word the operator can act on, not a timestamp', () => {
  assert.equal(dueLabel({ status: 'pending', dueAt: inDays(12) }, now), 'Due in 12 days');
  assert.equal(dueLabel({ status: 'pending', dueAt: inDays(1) }, now), 'Due in 1 day');
  assert.equal(dueLabel({ status: 'pending', dueAt: inDays(-3) }, now), 'Overdue by 3 days');
  assert.equal(dueLabel({ status: 'pending', dueAt: inDays(-1) }, now), 'Overdue by 1 day');
});

test('a decided request stops counting against the clock', () => {
  assert.equal(isOverdue({ status: 'pending', dueAt: inDays(-1) }, now), true);
  assert.equal(isOverdue({ status: 'approved', dueAt: inDays(-1) }, now), false);
  assert.equal(isOverdue({ status: 'rejected', dueAt: inDays(-1) }, now), false);
  assert.equal(dueLabel({ status: 'executed', dueAt: inDays(-40) }, now), 'Closed');
  assert.equal(daysUntilDue({ dueAt: inDays(30) }, now), 30);
});

test('a request offers only the actions its status allows', () => {
  assert.deepEqual(actionsFor('pending'), ['approve', 'reject']);
  assert.deepEqual(actionsFor('approved'), ['execute']);
  assert.deepEqual(actionsFor('executed'), []);
  assert.deepEqual(actionsFor('rejected'), []);
});

test('the erasure cannot be offered before somebody approved it', () => {
  assert.equal(actionsFor('pending').includes('execute'), false);
});

test('the summary counts what is late as well as what is waiting', () => {
  const rows = [
    { status: 'pending', dueAt: inDays(-2) },
    { status: 'pending', dueAt: inDays(5) },
    { status: 'approved', dueAt: inDays(-1) },
    { status: 'executed', dueAt: inDays(-30) },
    { status: 'rejected', dueAt: inDays(-30) },
  ];
  assert.deepEqual(summarise(rows, now), { pending: 2, approved: 1, executed: 1, rejected: 1, overdue: 1 });
});

test('the row keeps the name the request arrived with, because the erasure removes it from the record', () => {
  assert.equal(partyLine({ partyType: 'customer', partyLabel: 'Meera Sharma' }), 'Meera Sharma — customer');
  assert.equal(partyLine({ partyType: 'medicalRepresentative', partyLabel: 'Ravi' }), 'Ravi — medical representative');
  assert.equal(partyLine({ partyType: 'contact', partyLabel: '' }), 'Unnamed record — contact');
});

test('the queue is reachable, and reading it needs privacy:view', () => {
  assert.match(routes, /\{ path: '\/privacy\/erasure-requests'[^}]*permission: 'privacy:view'/, 'registered route with its own permission');
  assert.match(routes, /navigationGroup: 'settings'/, 'grouped where an owner looks');
  assert.match(routes, /routePaths: \[[^\]]*'\/privacy\/erasure-requests'/, 'the settings group owns the path');
});

test('deciding and erasing are gated on privacy:manage, and the erasure asks first', () => {
  assert.match(screen, /can\('privacy:manage'\)/, 'the buttons are gated');
  assert.match(screen, /manage && actions\.length > 0/, 'gated in the render, not only in the handler');
  assert.match(screen, /title="Erase this record now\?"/, 'the erasure has its own confirmation');
  assert.match(screen, /destructive/, 'it is shown as destructive');
  assert.match(screen, /await api\.executeErasureRequest\(executing\._id\)/, 'the confirmation is what performs it');
});

test('the screen says what the erasure keeps', () => {
  assert.match(screen, /Balances, invoices and payments stay/);
  assert.match(screen, /this request stays too|This request stays too/i);
  assert.match(screen, /evidence that the erasure was asked for/);
});

test('the screen names the thirty-day promise when one is late', () => {
  assert.match(screen, /past the thirty-day promise/);
});
