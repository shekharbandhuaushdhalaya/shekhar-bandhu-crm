const mongoose = require('mongoose');
const { defaultLimitPlugin, maxRows, resetWarnings, DEFAULT_MAX_ROWS } = require('../utils/queryBounds');

function captureHook() {
  let hook;
  defaultLimitPlugin({ pre: (name, fn) => { hook = { name, fn }; } });
  return hook;
}

function fakeQuery(options = {}, modelName = 'Probe') {
  return {
    getOptions: () => options,
    limit: jest.fn(),
    model: { modelName },
  };
}

describe('default find limit', () => {
  beforeEach(() => resetWarnings());

  test('registers on find only, so findOne and the update hooks are untouched', () => {
    expect(captureHook().name).toBe('find');
  });

  test('caps a query that never set a limit', () => {
    const { fn } = captureHook();
    const query = fakeQuery({});
    fn.call(query);
    expect(query.limit).toHaveBeenCalledWith(DEFAULT_MAX_ROWS);
  });

  test('leaves an explicit limit alone, including one smaller than the cap', () => {
    const { fn } = captureHook();
    const query = fakeQuery({ limit: 25 });
    fn.call(query);
    expect(query.limit).not.toHaveBeenCalled();
  });

  test('honours MAX_QUERY_ROWS', () => {
    const original = process.env.MAX_QUERY_ROWS;
    process.env.MAX_QUERY_ROWS = '250';
    try {
      const { fn } = captureHook();
      const query = fakeQuery({});
      fn.call(query);
      expect(query.limit).toHaveBeenCalledWith(250);
    } finally {
      if (original === undefined) delete process.env.MAX_QUERY_ROWS;
      else process.env.MAX_QUERY_ROWS = original;
    }
  });

  test('ignores a malformed MAX_QUERY_ROWS rather than removing the cap', () => {
    expect(maxRows({ MAX_QUERY_ROWS: 'lots' })).toBe(DEFAULT_MAX_ROWS);
    expect(maxRows({ MAX_QUERY_ROWS: '0' })).toBe(DEFAULT_MAX_ROWS);
    expect(maxRows({ MAX_QUERY_ROWS: '-5' })).toBe(DEFAULT_MAX_ROWS);
    expect(maxRows({})).toBe(DEFAULT_MAX_ROWS);
  });

  test('applies through a real schema, which is where the plugin actually runs', async () => {
    const schema = new mongoose.Schema({ name: String });
    schema.plugin(defaultLimitPlugin);
    const Model = mongoose.model('QueryBoundsProbe', schema);

    const capped = Model.find({});
    await Model.hooks.execPre('find', capped);
    expect(capped.getOptions().limit).toBe(DEFAULT_MAX_ROWS);

    const explicit = Model.find({}).limit(7);
    await Model.hooks.execPre('find', explicit);
    expect(explicit.getOptions().limit).toBe(7);

    mongoose.deleteModel('QueryBoundsProbe');
  });
});
