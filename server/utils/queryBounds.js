const logger = require('./logger');

// A memory backstop, not a pagination policy. There are 540 `find()` calls in
// routes and services and only a fraction set a limit; deciding which of the rest
// are legitimately unbounded needs a reading of each query's semantics, and a
// wrong hand edit produces a silently wrong number rather than a slow page. So the
// cap sits high enough that no current read should reach it — it fires on a
// collection that has grown pathologically, which is the case that used to become
// an OOM. The log line names the model, once per process, so the call site can be
// paginated properly or MAX_QUERY_ROWS raised deliberately.
const DEFAULT_MAX_ROWS = 25000;

function maxRows(env = process.env) {
  const configured = Number.parseInt(env.MAX_QUERY_ROWS || '', 10);
  return Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_MAX_ROWS;
}

const warned = new Set();

function defaultLimitPlugin(schema) {
  schema.pre('find', function applyDefaultLimit() {
    const options = this.getOptions() || {};
    if (options.limit !== undefined && options.limit !== null) return;
    const cap = maxRows();
    this.limit(cap);
    // Once per model per process: the first occurrence is the signal, the rest
    // are noise that would bury it.
    const model = this.model?.modelName || 'unknown';
    if (!warned.has(model)) {
      warned.add(model);
      logger.warn(`[query-bounds] ${model}.find() ran without a limit and was capped at ${cap} rows`);
    }
  });
}

function resetWarnings() {
  warned.clear();
}

module.exports = { defaultLimitPlugin, maxRows, resetWarnings, DEFAULT_MAX_ROWS };
