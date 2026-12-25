const logger = require('./logger');
const { fingerprintOf } = require('./errorFingerprint');

const WINDOW_MS = 60_000;
const MAX_EVENTS_PER_WINDOW = 20;
const DELIVERY_TIMEOUT_MS = 2_000;

let delivered = 0;
let windowStartedAt = 0;

function takeBudget(now) {
  if (now - windowStartedAt > WINDOW_MS) {
    windowStartedAt = now;
    delivered = 0;
  }
  if (delivered >= MAX_EVENTS_PER_WINDOW) return false;
  delivered += 1;
  return true;
}

function buildEvent(err, req) {
  return {
    timestamp: new Date().toISOString(),
    level: 'error',
    release: process.env.APP_VERSION || process.env.RENDER_GIT_COMMIT || 'unknown',
    environment: process.env.NODE_ENV || 'development',
    // The screen's own signature wins: it is the same string across sessions, so a crash
    // groups even when its stack differs by a minified frame.
    fingerprint: req?.signature ? String(req.signature).slice(0, 200) : fingerprintOf(err),
    name: err?.name || 'Error',
    message: err?.message || String(err),
    stack: String(err?.stack || '').split('\n').slice(1, 11).join('\n'),
    requestId: req?.requestId,
    method: req?.method,
    path: req?.path,
    userId: req?.user?.id || req?.user?._id,
    // Present only on a report that came from a screen, so the event stays the same shape
    // for the server-side errors that are the bulk of the traffic.
    ...(req?.componentStack ? { componentStack: String(req.componentStack).slice(0, 4000) } : {}),
    ...(req?.platform ? { platform: String(req.platform).slice(0, 40) } : {}),
    ...(req?.appVersion ? { appVersion: String(req.appVersion).slice(0, 60) } : {}),
  };
}

/**
 * Ships one error event to ERROR_TRACKING_WEBHOOK, if one is configured. The
 * payload is plain JSON so the endpoint can be a vendor intake, a relay, or a
 * collector of our own; nothing here depends on a vendor SDK.
 *
 * A 500 storm must not become a webhook storm, so the sender is capped at 20
 * events a minute and every failure is swallowed: tracking never fails a
 * request.
 */
async function reportError(err, req) {
  const url = process.env.ERROR_TRACKING_WEBHOOK;
  if (!url) return;
  if (!takeBudget(Date.now())) {
    logger.warn('[error-tracking] event budget exhausted for this minute; dropping');
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
  timer.unref?.();
  try {
    await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(process.env.ERROR_TRACKING_TOKEN ? { authorization: `Bearer ${process.env.ERROR_TRACKING_TOKEN}` } : {}),
      },
      body: JSON.stringify(buildEvent(err, req)),
      signal: controller.signal,
    });
  } catch (deliveryError) {
    logger.warn('[error-tracking] delivery failed', deliveryError?.message);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { reportError, buildEvent };
