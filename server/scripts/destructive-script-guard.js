function assertDestructiveScriptAllowed(env = process.env, scriptName = 'Destructive data script') {
  if (env.NODE_ENV === 'production') {
    throw new Error(`${scriptName} is disabled in production.`);
  }
  if (env.ALLOW_DESTRUCTIVE_DATA_SCRIPT !== 'YES') {
    throw new Error(`${scriptName} requires ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES.`);
  }
}

module.exports = { assertDestructiveScriptAllowed };

/**
 * For jobs that are routine in production — a retention purge, an erasure request — refusing
 * outright would only push the work to a shell on the database host. They run, but only when
 * the deployment says so on purpose.
 */
function requireApplyConsent(env = process.env, scriptName = 'This job') {
  if (env.NODE_ENV === 'production' && env.ALLOW_DESTRUCTIVE_DATA_SCRIPT !== 'YES') {
    throw new Error(`${scriptName} needs ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES in production.`);
  }
}

module.exports = { assertDestructiveScriptAllowed, requireApplyConsent };
