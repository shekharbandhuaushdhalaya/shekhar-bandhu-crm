#!/usr/bin/env node
/**
 * Brings up everything the flows need and runs them, in the order CI does it.
 *
 *   node e2e/scripts/run-local.cjs            # seed, API, export server, playwright
 *   node e2e/scripts/run-local.cjs --no-seed  # reuse the database as it is
 *
 * It expects a mongod on loopback (it does not start one: the data directory and the port are
 * the developer's choice) and a built export at `admin-crm/dist`. Everything it starts is
 * killed when the run ends, including on a failure.
 *
 * The mongod must be a replica set, even single-node. Finalizing a challan posts stock and the
 * ledger in one transaction, and a standalone refuses transaction numbers with a 500 — the
 * draft-then-finalize half of the flow, which is the half that matters, never runs.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const API_PORT = Number(process.env.E2E_API_PORT || 5000);
const WEB_PORT = Number(process.env.E2E_WEB_PORT || 12001);
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sb_crm_e2e';
const seed = !process.argv.includes('--no-seed');

const children = [];
const stopAll = () => {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
};
process.on('exit', stopAll);
process.on('SIGINT', () => { stopAll(); process.exit(130); });

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

async function waitFor(check, label, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${label} did not come up within ${Math.round(timeoutMs / 1000)}s`);
}

/** A standalone answers `hello` without a `setName`; every transaction path then fails. */
async function isReplicaSet() {
  const { MongoClient } = require(path.join(ROOT, 'server/node_modules/mongodb'));
  const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const hello = await client.db('admin').command({ hello: 1 });
    return Boolean(hello.setName);
  } catch {
    return false;
  } finally {
    await client.close().catch(() => {});
  }
}

function run(command, args, options) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) {
    stopAll();
    process.exit(result.status ?? 1);
  }
}

(async () => {
  if (!(await portOpen(27017))) {
    console.error('No mongod on 127.0.0.1:27017. Start one first; see e2e/README.md.');
    process.exit(1);
  }
  if (!(await isReplicaSet())) {
    console.error(
      'The mongod on 127.0.0.1:27017 is standalone. Finalize posts stock and the ledger in one\n' +
      'transaction, so it needs a replica set. Restart it with --replSet rs0 and run\n' +
      '  rs.initiate({_id: "rs0", members: [{_id: 0, host: "127.0.0.1:27017"}]})\n' +
      'once (see e2e/README.md).',
    );
    process.exit(1);
  }
  if (!fs.existsSync(path.join(ROOT, 'admin-crm/dist/index.html'))) {
    console.error('No export at admin-crm/dist. Run "npm --prefix admin-crm run build" first.');
    process.exit(1);
  }
  // The browser lives in a cache outside the repository, so a fresh container or a reaped cache
  // makes every flow fail on "Executable doesn't exist" with the stack pointing at the test.
  // Launching is the only honest check: `chromium.executablePath()` names the headed build even
  // when only the headless shell is installed, which is the common case.
  try {
    const browser = await require('playwright').chromium.launch();
    await browser.close();
  } catch (error) {
    console.error(
      `Playwright cannot start chromium (${error.message.split('\n')[0]}).\n` +
      'Run: cd e2e && npx playwright install --with-deps chromium',
    );
    process.exit(1);
  }
  if (await portOpen(API_PORT)) {
    console.error(`Port ${API_PORT} is already in use; stop that server so the run owns the API.`);
    process.exit(1);
  }
  if (await portOpen(WEB_PORT)) {
    console.error(`Port ${WEB_PORT} is already in use; stop that server so the run owns the export.`);
    process.exit(1);
  }

  const env = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(API_PORT),
    MONGODB_URI,
    ALLOWED_ORIGINS: `http://127.0.0.1:${WEB_PORT},http://localhost:${WEB_PORT}`,
    JWT_SECRET: process.env.JWT_SECRET || 'e2e-local-only-secret-at-least-32-chars-long',
    TZ: 'Asia/Kolkata',
  };

  if (seed) {
    console.log(`Seeding ${MONGODB_URI}`);
    run(process.execPath, ['scripts/seed-e2e.js', '--force'], { cwd: path.join(ROOT, 'server'), env });
  }

  console.log(`Starting the API on ${API_PORT}`);
  const api = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'server'), env, stdio: 'ignore' });
  children.push(api);
  await waitFor(() => portOpen(API_PORT), 'the API');

  console.log(`Serving the export on ${WEB_PORT}`);
  const web = spawn(process.execPath, ['e2e/scripts/serve-export.cjs', String(WEB_PORT)], { cwd: ROOT, env, stdio: 'ignore' });
  children.push(web);
  await waitFor(() => portOpen(WEB_PORT), 'the export server');

  run('npx', ['playwright', 'test', ...process.argv.slice(2).filter((a) => a !== '--no-seed')], {
    cwd: path.join(ROOT, 'e2e'),
    env: { ...env, E2E_BASE_URL: `http://127.0.0.1:${WEB_PORT}` },
  });
  stopAll();
})().catch((error) => {
  console.error(error.message);
  stopAll();
  process.exit(1);
});
