const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

const configured = String(process.env.LOG_LEVEL || '').toLowerCase();
const threshold = LEVELS[configured] ?? (process.env.NODE_ENV === 'production' ? LEVELS.info : LEVELS.debug);

function write(level, method, args) {
  if (LEVELS[level] > threshold) return;
  console[method](`[${level}]`, ...args);
}

// One seam for route logging. Swapping console for a shipping sink later means
// editing this file, not the twenty-six call sites that used to bypass it.
module.exports = {
  error: (...args) => write('error', 'error', args),
  warn: (...args) => write('warn', 'warn', args),
  info: (...args) => write('info', 'log', args),
  debug: (...args) => write('debug', 'log', args),
};
