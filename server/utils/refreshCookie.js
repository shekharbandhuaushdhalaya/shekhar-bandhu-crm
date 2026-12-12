const config = require('../src/config');

// Web browsers keep the refresh token in an httpOnly cookie so a reload can mint
// a new access token without ever exposing the token to page JavaScript.
const REFRESH_COOKIE = 'sb_rt';
const COOKIE_PATH = '/api/auth';

function cookieAttributes() {
  return {
    httpOnly: true,
    secure: Boolean(config.isProduction),
    // Same-site covers localhost dev (ports are not part of the site) and the
    // single-origin production deployment. A cross-site deployment needs
    // sameSite 'none' plus HTTPS.
    sameSite: 'lax',
    path: COOKIE_PATH,
  };
}

function setRefreshCookie(res, token) {
  if (!token || typeof res.cookie !== 'function') return;
  res.cookie(REFRESH_COOKIE, token, {
    ...cookieAttributes(),
    maxAge: config.refreshTokenTtlDays * 86400000,
  });
}

function clearRefreshCookie(res) {
  if (typeof res.clearCookie !== 'function') return;
  res.clearCookie(REFRESH_COOKIE, cookieAttributes());
}

function readRefreshCookie(req) {
  const header = req.headers && req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== REFRESH_COOKIE) continue;
    try {
      const value = decodeURIComponent(part.slice(separator + 1).trim());
      return value || null;
    } catch {
      return null;
    }
  }
  return null;
}

module.exports = { REFRESH_COOKIE, setRefreshCookie, clearRefreshCookie, readRefreshCookie };
