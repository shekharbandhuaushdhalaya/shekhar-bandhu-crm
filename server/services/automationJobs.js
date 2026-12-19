const { registerJobHandler } = require('./jobQueue');
const automationRules = require('./automationRules');

// A scheduler enqueues this once a day per firm; the handler keeps the work off the request
// path and retried by the queue if it fails.
registerJobHandler('automation.run', async ({ type }) => {
  if (!type) throw new Error('automation.run needs a rule type');
  return automationRules.runRule(type);
});
