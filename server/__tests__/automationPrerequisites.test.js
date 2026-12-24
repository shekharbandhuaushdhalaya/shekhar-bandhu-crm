/**
 * C4: a rule says what it needs before it is switched on.
 *
 * The audit found all five rules seeded off. C4 adds no default and no enforcement; it adds
 * the copy the console shows so a person switching one on knows what it reads and what it
 * assumes. These tests pin the shape, the wording rules, and that enabling is unchanged.
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const AutomationRule = require('../models/AutomationRule');
const automationRules = require('../services/automationRules');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await AutomationRule.deleteMany({});
});

describe('every rule explains itself', () => {
  test.each(automationRules.TYPES)('%s has a queue entry, a nightly sentence and prerequisites', (type) => {
    const entry = automationRules.REGISTRY[type];
    expect(typeof entry.raises).toBe('string');
    expect(entry.raises).toMatch(/^an? /);
    expect(typeof entry.whenItRuns).toBe('string');
    expect(entry.whenItRuns.split(/\s+/).length).toBeGreaterThan(8);
    expect(Array.isArray(entry.prerequisites)).toBe(true);
    expect(entry.prerequisites.length).toBeGreaterThan(0);
    for (const prerequisite of entry.prerequisites) {
      expect(prerequisite).toEqual({
        need: expect.any(String),
        because: expect.any(String),
      });
      expect(prerequisite.need.length).toBeGreaterThan(10);
      expect(prerequisite.because.length).toBeGreaterThan(10);
    }
  });

  test('the copy avoids the queue vocabulary a shop owner would not know', () => {
    for (const type of automationRules.TYPES) {
      const entry = automationRules.REGISTRY[type];
      const prose = [entry.raises, entry.whenItRuns, ...entry.prerequisites.flatMap(p => [p.need, p.because])].join(' ');
      expect(prose).not.toMatch(/subjectType|Decision\b|payload|endpoint|schema/i);
    }
  });

  test('a rule that raises a decision says which policy approves it', () => {
    for (const type of automationRules.TYPES) {
      const entry = automationRules.REGISTRY[type];
      // Licence renewal raises a task, not a request, so it has no policy to name.
      if (type === 'licence_renewal') continue;
      expect(entry.prerequisites.map(p => p.need).join(' ')).toMatch(/policy/i);
    }
  });
});

describe('the console gets the copy from the registry', () => {
  test('listRules returns raises, whenItRuns and prerequisites for every rule', async () => {
    const rules = await automationRules.listRules();
    expect(rules).toHaveLength(automationRules.TYPES.length);
    for (const rule of rules) {
      expect(rule.raises).toBe(automationRules.REGISTRY[rule.type].raises);
      expect(rule.whenItRuns).toBe(automationRules.REGISTRY[rule.type].whenItRuns);
      expect(rule.prerequisites).toEqual(automationRules.REGISTRY[rule.type].prerequisites);
    }
  });

  test('updateRule returns the same copy, so a save does not blank the card', async () => {
    const saved = await automationRules.updateRule('reorder', { enabled: false });
    expect(saved.raises).toBe('a purchase request');
    expect(saved.prerequisites.length).toBeGreaterThan(0);
  });
});

describe('nothing is enforced or switched on by C4', () => {
  test('a rule is created disabled on first read', async () => {
    const rules = await automationRules.listRules();
    expect(rules.every(rule => rule.enabled === false)).toBe(true);
  });

  test('enabling still only sets the flag with the given config', async () => {
    const saved = await automationRules.updateRule('dunning', { enabled: true, config: { graceDays: 21, minAmount: 500 } });
    expect(saved.enabled).toBe(true);
    expect(saved.config).toMatchObject({ graceDays: 21, minAmount: 500 });
    const stored = await AutomationRule.findOne({ type: 'dunning' }).lean();
    expect(stored.enabled).toBe(true);
  });

  test('a bad config is still refused', async () => {
    await expect(automationRules.updateRule('dunning', { config: { graceDays: -1 } }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
