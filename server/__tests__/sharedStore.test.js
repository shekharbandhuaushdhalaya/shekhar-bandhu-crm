const net = require('node:net');

const {
  createMemoryStore,
  createRedisStore,
  encodeCommand,
  parseReply,
} = require('../utils/sharedStore');

describe('RESP encoding', () => {
  test('a command is a length-prefixed array of bulk strings', () => {
    expect(encodeCommand(['SET', 'k', 'v']).toString()).toBe('*3\r\n$3\r\nSET\r\n$1\r\nk\r\n$1\r\nv\r\n');
  });

  test('multi-byte values are counted in bytes, not characters', () => {
    expect(encodeCommand(['SET', 'k', '₹']).toString()).toContain('$3\r\n₹\r\n');
  });
});

describe('RESP replies', () => {
  test('simple string, integer, error and bulk string', () => {
    expect(parseReply(Buffer.from('+OK\r\n')).value).toBe('OK');
    expect(parseReply(Buffer.from(':42\r\n')).value).toBe(42);
    const error = parseReply(Buffer.from('-ERR nope\r\n')).value;
    expect(error).toBeInstanceOf(Error);
    expect(error.redisError).toBe(true);
    expect(parseReply(Buffer.from('$3\r\nabc\r\n')).value).toBe('abc');
    expect(parseReply(Buffer.from('$-1\r\n')).value).toBeNull();
  });

  test('an array, and the rest of the buffer after it', () => {
    const parsed = parseReply(Buffer.from('*2\r\n:1\r\n$2\r\nok\r\n:9\r\n'));
    expect(parsed.value).toEqual([1, 'ok']);
    expect(parsed.rest.toString()).toBe(':9\r\n');
  });

  test('an incomplete reply is reported as incomplete rather than half-parsed', () => {
    expect(parseReply(Buffer.from('$5\r\nab'))).toBeNull();
    expect(parseReply(Buffer.from('*2\r\n:1\r\n'))).toBeNull();
    expect(parseReply(Buffer.from('+OK'))).toBeNull();
  });
});

describe('the in-memory store', () => {
  test('a counter keeps its first window and then resets', async () => {
    let clock = 1_000;
    const store = createMemoryStore({ now: () => clock });
    expect((await store.incrWithTtl('k', 60_000)).hits).toBe(1);
    clock += 30_000;
    const second = await store.incrWithTtl('k', 60_000);
    expect(second.hits).toBe(2);
    expect(second.ttlMs).toBe(30_000);
    clock += 31_000;
    expect((await store.incrWithTtl('k', 60_000)).hits).toBe(1);
  });

  test('setIfAbsent refuses while the key lives and allows once it expires', async () => {
    let clock = 0;
    const store = createMemoryStore({ now: () => clock });
    expect(await store.setIfAbsent('a', 1, 1_000)).toBe(true);
    expect(await store.setIfAbsent('a', 1, 1_000)).toBe(false);
    clock += 1_001;
    expect(await store.setIfAbsent('a', 1, 1_000)).toBe(true);
  });

  test('decrement stops at zero and delete removes the key', async () => {
    const store = createMemoryStore();
    await store.incrWithTtl('k', 1_000);
    await store.incrWithTtl('k', 1_000);
    expect(await store.decrement('k')).toBe(1);
    expect(await store.decrement('k')).toBe(0);
    expect(await store.decrement('k')).toBe(0);
    await store.delete('k');
    expect(await store.get('k')).toBeNull();
  });

  test('publish reaches a subscriber of the same channel only', async () => {
    const store = createMemoryStore();
    const seen = [];
    await store.subscribe('room', (message) => seen.push(message));
    await store.publish('other', 'no');
    await store.publish('room', 'yes');
    expect(seen).toEqual(['yes']);
  });
});

describe('the Redis store over a real socket', () => {
  async function withRedis(handler, run) {
    const commands = [];
    const server = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        commands.push(chunk.toString('utf8'));
        const reply = handler(commands.at(-1), socket);
        if (reply) socket.write(reply);
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `redis://127.0.0.1:${server.address().port}`;
    const store = createRedisStore({ url, logger: { warn: () => {} } });
    try {
      await run(store, commands);
    } finally {
      store.close();
      await new Promise((resolve) => server.close(resolve));
    }
  }

  test('a counter is one EVAL, and the reply is read back as hits and ttl', async () => {
    await withRedis((command) => (command.includes('EVAL') ? '*2\r\n:3\r\n:45000\r\n' : null), async (store, commands) => {
      const result = await store.incrWithTtl('ratelimit:127.0.0.1', 60_000);
      expect(result).toEqual({ hits: 3, ttlMs: 45_000 });
      expect(commands[0]).toContain('EVAL');
      expect(commands[0]).toContain('ratelimit:127.0.0.1');
      expect(commands[0]).toContain('60000');
    });
  });

  test('setIfAbsent is SET NX PX and reads OK / nil', async () => {
    const replies = ['+OK\r\n', '$-1\r\n'];
    await withRedis(() => replies.shift() ?? null, async (store, commands) => {
      expect(await store.setIfAbsent('key', 1, 3_600_000)).toBe(true);
      expect(await store.setIfAbsent('key', 1, 3_600_000)).toBe(false);
      expect(commands[0]).toContain('SET');
      expect(commands[0]).toContain('NX');
      expect(commands[0]).toContain('PX');
    });
  });

  test('a Redis error reply rejects instead of resolving to the error object', async () => {
    await withRedis(() => '-WRONGTYPE nope\r\n', async (store) => {
      await expect(store.get('list')).rejects.toThrow('WRONGTYPE nope');
    });
  });

  test('a published message reaches a subscriber, and a subscribe ack is not a message', async () => {
    const seen = [];
    const ack = '*3\r\n$9\r\nsubscribe\r\n$4\r\nroom\r\n:1\r\n';
    const frame = '*3\r\n$7\r\nmessage\r\n$4\r\nroom\r\n$2\r\nhi\r\n';
    const pushed = new Set();
    await withRedis((command, socket) => {
      if (!command.includes('SUBSCRIBE')) return null;
      pushed.add(command);
      // The ack answers the command; the payload arrives as an unsolicited push frame.
      socket.write(ack);
      setTimeout(() => socket.write(frame), 10);
      return null;
    }, async (store) => {
      await store.subscribe('room', (message) => seen.push(message));
      expect(pushed.size).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(seen).toEqual(['hi']);
    });
  });
});
