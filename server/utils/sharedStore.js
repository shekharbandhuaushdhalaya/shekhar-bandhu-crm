/**
 * The one piece of state that must live outside the process: a Redis connection, or an honest
 * in-memory stand-in for the single-instance deployment and for tests.
 *
 * This is a small RESP client rather than a Redis library: the whole surface the server needs is
 * INCR, PEXPIRE, PTTL, SET NX PX, GET, PUBLISH, SUBSCRIBE and PING, and a dependency whose every
 * other command is unused is a dependency to keep patched for no reason. It speaks RESP2.
 */
const net = require('node:net');
const tls = require('node:tls');

function encodeCommand(args) {
  const parts = [`*${args.length}\r\n`];
  for (const arg of args) {
    const value = String(arg);
    parts.push(`$${Buffer.byteLength(value)}\r\n${value}\r\n`);
  }
  return Buffer.from(parts.join(''), 'utf8');
}

/** Parses one reply per call, returning `{ value, rest }` so a partial buffer can be retried. */
function parseReply(buffer) {
  if (buffer.length === 0) return null;
  const type = String.fromCharCode(buffer[0]);
  const lineEnd = buffer.indexOf('\r\n');
  if (lineEnd === -1) return null;
  const line = buffer.subarray(1, lineEnd).toString('utf8');
  const rest = buffer.subarray(lineEnd + 2);

  if (type === '+') return { value: line, rest };
  if (type === '-') return { value: Object.assign(new Error(line), { redisError: true }), rest };
  if (type === ':') return { value: Number.parseInt(line, 10), rest };
  if (type === '$') {
    const length = Number.parseInt(line, 10);
    if (length === -1) return { value: null, rest };
    if (rest.length < length + 2) return null;
    return { value: rest.subarray(0, length).toString('utf8'), rest: rest.subarray(length + 2) };
  }
  if (type === '*') {
    const count = Number.parseInt(line, 10);
    if (count === -1) return { value: null, rest };
    const items = [];
    let cursor = rest;
    for (let i = 0; i < count; i += 1) {
      const parsed = parseReply(cursor);
      if (!parsed) return null;
      items.push(parsed.value);
      cursor = parsed.rest;
    }
    return { value: items, rest: cursor };
  }
  return { value: line, rest };
}

function connect({ url, logger = console, connectTimeoutMs = 5000 }) {
  const target = new URL(url);
  const secure = target.protocol === 'rediss:';
  const options = { host: target.hostname, port: Number(target.port || 6379) };
  if (secure) options.servername = target.hostname;
  const socket = secure ? tls.connect(options) : net.connect(options);
  socket.setNoDelay(true);

  let pending = Buffer.alloc(0);
  const queue = [];
  const listeners = [];

  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    for (;;) {
      const parsed = parseReply(pending);
      if (!parsed) return;
      pending = parsed.rest;
      const waiter = queue.shift();
      if (waiter) waiter(parsed.value);
      else for (const listener of listeners) listener(parsed.value);
    }
  });
  socket.on('error', (error) => logger.warn?.('redis connection error:', error.message));

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`redis connect timed out after ${connectTimeoutMs}ms`)), connectTimeoutMs);
    socket.once('connect', () => { clearTimeout(timer); resolve(); });
    socket.once('error', (error) => { clearTimeout(timer); reject(error); });
  });

  async function authenticate() {
    if (target.password) {
      const reply = await command(['AUTH', decodeURIComponent(target.password)]);
      if (reply instanceof Error) throw reply;
    }
    if (target.pathname && target.pathname.length > 1) {
      const reply = await command(['SELECT', target.pathname.slice(1)]);
      if (reply instanceof Error) throw reply;
    }
  }

  function command(args) {
    return new Promise((resolve) => {
      queue.push(resolve);
      socket.write(encodeCommand(args));
    });
  }

  return {
    ready,
    authenticate,
    command,
    subscribe(channel, listener) {
      listeners.push(listener);
      return command(['SUBSCRIBE', channel]);
    },
    close: () => socket.end(),
  };
}

function createMemoryStore({ now = () => Date.now() } = {}) {
  const values = new Map();
  const listeners = new Map();
  const read = (key) => {
    const entry = values.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= now()) {
      values.delete(key);
      return null;
    }
    return entry;
  };
  return {
    kind: 'memory',
    async ping() { return 'PONG'; },
    async incrWithTtl(key, ttlMs) {
      const current = read(key);
      const hits = (current ? Number(current.value) : 0) + 1;
      const expiresAt = current ? current.expiresAt : now() + ttlMs;
      values.set(key, { value: hits, expiresAt });
      return { hits, ttlMs: Math.max(0, expiresAt - now()) };
    },
    async setIfAbsent(key, value, ttlMs) {
      if (read(key)) return false;
      values.set(key, { value: String(value), expiresAt: ttlMs ? now() + ttlMs : null });
      return true;
    },
    async get(key) {
      const entry = read(key);
      return entry ? String(entry.value) : null;
    },
    async decrement(key) {
      const entry = read(key);
      if (!entry) return 0;
      const next = Math.max(0, Number(entry.value) - 1);
      values.set(key, { value: next, expiresAt: entry.expiresAt });
      return next;
    },
    async delete(key) {
      values.delete(key);
    },
    async publish(channel, message) {
      for (const listener of listeners.get(channel) || []) listener(message);
      return 0;
    },
    async subscribe(channel, listener) {
      const list = listeners.get(channel) || [];
      list.push(listener);
      listeners.set(channel, list);
    },
    async close() {},
    snapshot: () => values,
  };
}

/** One EVAL: the increment and the window both land, or neither does. */
const INCR_WITH_TTL = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return {hits, ttl}
`;

function createRedisStore({ url, logger }) {
  const client = connect({ url, logger });
  const subscribers = new Map();

  const authenticated = client.ready
    .then(() => client.authenticate())
    .catch((error) => { logger.warn?.(`redis store unavailable: ${error.message}`); });

  async function run(args) {
    const reply = await client.command(args);
    if (reply instanceof Error) throw reply;
    return reply;
  }

  return {
    kind: 'redis',
    ping: () => run(['PING']),
    async incrWithTtl(key, ttlMs) {
      const [hits, ttl] = await run(['EVAL', INCR_WITH_TTL, '1', key, String(ttlMs)]);
      return { hits: Number(hits), ttlMs: Math.max(0, Number(ttl)) };
    },
    async setIfAbsent(key, value, ttlMs) {
      const args = ['SET', key, String(value), 'NX'];
      if (ttlMs) args.push('PX', String(ttlMs));
      return (await run(args)) === 'OK';
    },
    get: (key) => run(['GET', key]),
    async decrement(key) {
      const value = await run(['DECR', key]);
      return Math.max(0, Number(value));
    },
    delete: (key) => run(['DEL', key]),
    publish: (channel, message) => run(['PUBLISH', channel, message]),
    async subscribe(channel, listener) {
      const existing = subscribers.get(channel);
      if (existing) { existing.push(listener); return; }
      subscribers.set(channel, [listener]);
      await authenticated;
      try {
        await client.subscribe(channel, (reply) => {
          if (!Array.isArray(reply) || reply[0] !== 'message') return;
          for (const each of subscribers.get(reply[1]) || []) each(reply[2]);
        });
      } catch (error) {
        logger.warn?.(`redis subscribe failed: ${error.message}`);
      }
    },
    close: () => client.close(),
  };
}

function createSharedStore(env = process.env, { logger = console } = {}) {
  return env.REDIS_URL ? createRedisStore({ url: env.REDIS_URL, logger }) : createMemoryStore();
}

/**
 * One connection for the whole process: the limiter, the realtime fan-out and alert de-duplication
 * all use the same store, and three connections would be three things to close at shutdown.
 */
let singleton = null;
function sharedStore(env = process.env, options) {
  if (!singleton) singleton = createSharedStore(env, options);
  return singleton;
}
function resetSharedStore() {
  const current = singleton;
  singleton = null;
  if (current && typeof current.close === 'function') current.close();
}

module.exports = {
  createMemoryStore,
  createRedisStore,
  createSharedStore,
  encodeCommand,
  parseReply,
  resetSharedStore,
  sharedStore,
};
