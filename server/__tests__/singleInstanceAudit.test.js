const { describeSingleInstanceRisks, RISKS } = require('../utils/singleInstanceAudit');

describe('single-instance audit', () => {
  test('says nothing when the operator has not declared a count', () => {
    expect(describeSingleInstanceRisks({})).toEqual({ instances: 1, shared: false, warnings: [] });
  });

  test('names every in-process assumption once the count is above one', () => {
    const { instances, warnings } = describeSingleInstanceRisks({ INSTANCE_COUNT: '3' });
    expect(instances).toBe(3);
    expect(warnings).toHaveLength(RISKS.length);
    expect(warnings.join(' ')).toMatch(/rate-limit|express-rate-limit/);
    expect(warnings.join(' ')).toMatch(/Socket\.IO/);
  });

  test('does not pretend an unparseable count is safe to ignore', () => {
    const { instances, warnings } = describeSingleInstanceRisks({ INSTANCE_COUNT: 'two' });
    expect(instances).toBe(1);
    expect(warnings[0]).toMatch(/not a positive integer/);
  });

  test('with a shared store the same count is not a warning at all', () => {
    expect(describeSingleInstanceRisks({ INSTANCE_COUNT: '3', REDIS_URL: 'redis://cache:6379' }))
      .toEqual({ instances: 3, shared: true, warnings: [] });
  });

  test('treats one explicit instance as quiet', () => {
    expect(describeSingleInstanceRisks({ INSTANCE_COUNT: '1' }).warnings).toEqual([]);
  });
});
