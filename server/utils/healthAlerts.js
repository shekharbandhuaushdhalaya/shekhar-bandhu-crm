/**
 * One alert per key per hour, and the "was it already raised" answer lives in the shared store.
 * Raising an alert for a *new* crash signature is useful; raising it from every instance and every
 * restart is noise, which is why the record is neither in memory nor in the process.
 */
const logger = require('./logger');
const { sharedStore } = require('./sharedStore');

const ALERT_WINDOW_MS = 60 * 60 * 1000;
const ALERT_TIMEOUT_MS = 2_000;

async function postAlert(payload, { env = process.env } = {}) {
  const url = env.ALERT_WEBHOOK_URL;
  if (!url) {
    logger.error(`[alert] ${payload.key}: ${payload.detail}`);
    return 'logged';
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ALERT_TIMEOUT_MS);
  timer.unref?.();
  try {
    await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(env.ERROR_TRACKING_TOKEN ? { authorization: `Bearer ${env.ERROR_TRACKING_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        type: 'alert',
        environment: env.NODE_ENV || 'development',
        release: env.APP_VERSION || 'unknown',
        ...payload,
      }),
      signal: controller.signal,
    });
    return 'posted';
  } catch (error) {
    logger.warn(`[alert] ${payload.key} could not be delivered: ${error?.message}`);
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns `true` when this call raised the alert, `false` when the window was already open.
 * A store that cannot answer raises the alert: a duplicate is better than a silence.
 */
async function raiseOnceOncePerHour({ key, title, detail, store = sharedStore(), env = process.env, deliver = postAlert }) {
  let first;
  try {
    first = await store.setIfAbsent(`alert:${key}`, Date.now(), ALERT_WINDOW_MS);
  } catch (error) {
    logger.warn(`[alert] de-duplication unavailable for ${key}: ${error?.message}`);
    first = true;
  }
  if (!first) return false;
  await deliver({ key, title, detail, environment: env.NODE_ENV || 'development', release: env.APP_VERSION || 'unknown' }, { env });
  return true;
}

module.exports = { ALERT_WINDOW_MS, postAlert, raiseOnceOncePerHour };
