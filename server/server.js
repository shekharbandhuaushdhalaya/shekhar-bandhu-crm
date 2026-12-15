require('dotenv').config();
const config = require('./src/config');
const mongoose = require('mongoose');
// Registered before any model file is required, so every schema inherits it.
mongoose.plugin(require('./utils/queryBounds').defaultLimitPlugin);

const http = require('http');
const path = require('path');
const { execFile } = require('child_process');
const { app, setIo, corsOptions } = require('./src/app');
const { createSocket } = require('./src/socket');

const PORT = config.port;
const MONGODB_URI = config.mongoUri;
if (!config.jwtSecret) {
  console.error('❌ JWT_SECRET is not set. Please set it in .env');
  process.exit(1);
}

const server = http.createServer(app);
// Keep HTTP connection handling explicit for predictable reverse-proxy behaviour.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
server.requestTimeout = 120_000;

const io = createSocket(server, { corsOptions });
setIo(io);

// Start workers/server only after MongoDB is ready. This prevents accepting production
// traffic while the database is unavailable and makes readiness meaningful.
const { startWorker, stopWorker } = require('./services/jobQueue');
require('./services/notificationJobs');
let serverStarted = false;
function startApplication() {
  if (serverStarted) return;
  serverStarted = true;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Shekhar Bandhu CRM Server running on port ${PORT} with WebSockets enabled`);
    const { describeSingleInstanceRisks } = require('./utils/singleInstanceAudit');
    for (const warning of describeSingleInstanceRisks().warnings) console.warn(`⚠️ ${warning}`);
    if (config.isDevelopment) {
      execFile(process.execPath, [path.join(__dirname, 'scripts/verify-indexes.js')], {
        timeout: 30000,
        maxBuffer: 1024 * 1024,
      }, (error, stdout, stderr) => {
        if (error) {
          console.warn('⚠️ Development index verification reported missing or mismatched indexes:', (stdout || stderr || error.message).trim());
          return;
        }
        console.info('ℹ️ Development index verification:', stdout.trim() || 'completed');
      });
    }
    const { startOverdueTaskChecker } = require('./utils/taskOverdueChecker');
    startOverdueTaskChecker(io);
    startWorker();
  });
}

// Define startup migrations helper
async function runStartupMigrations() {
  // Drop old unique products index if it exists before seeding duplicate specs
  try {
    const Product = require('./models/Product');
    await Product.collection.dropIndex('productType_1_size_1_colour_1_shape_1_weight_1');
    console.log('✅ Dropped unique product characteristics index');
  } catch {
    // intentionally ignored — index may not exist
  }

  // await seedDatabase();
  await require('./models/RolePermission').seedDefaults();
  console.log('✅ Role permissions seeded');

  try {
    const InventoryEntry = require('./models/InventoryEntry');
    await InventoryEntry.collection.dropIndex('warehouseId_1_productId_1_packing_1');
    console.log('✅ Dropped old inventory index — new vendorId-aware index will be created');
  } catch {
    // intentionally ignored — index may not exist
  }
  try {
    const InventoryEntry = require('./models/InventoryEntry');
    await InventoryEntry.collection.dropIndex('warehouseId_1_productId_1_vendorId_1_packing_1');
    console.log('✅ Dropped 4-field inventory index — new batchNo-aware index will be created');
  } catch {
    // intentionally ignored — index may not exist
  }
  try {
    const Payment = require('./models/Payment');
    await Payment.collection.dropIndex('paymentNo_1');
    console.log('✅ Dropped old paymentNo index from payments collection');
  } catch {
    // intentionally ignored — index may not exist
  }
  await require('./models/InventoryEntry').syncIndexes();
  console.log('✅ Using MongoDB for data');

  try {
    const pharmacopoeiaRoutes = require('./routes/manufacturing/pharmacopoeia');
    if (pharmacopoeiaRoutes.ensureSeedSynced) {
      await pharmacopoeiaRoutes.ensureSeedSynced();
      console.log('✅ Pharmacopoeia seed dataset verified and synced');
    }
    if (pharmacopoeiaRoutes.checkDuplicatePharmacopoeiaEntries) {
      await pharmacopoeiaRoutes.checkDuplicatePharmacopoeiaEntries();
    }
  } catch (pharmErr) {
    console.error('❌ Error during pharmacopoeia startup sync:', pharmErr.message);
  }
}

// Connect to MongoDB asynchronously
mongoose
  .connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
  .then(async () => {
    console.log('🔌 Connected to MongoDB');
    // Never auto-seed production. Default/demo credentials and sample records must
    // never be created merely because a collection is empty.
    if (!config.isProduction || process.env.ALLOW_PRODUCTION_SEED === 'true') {
      const { seedDatabase } = require('./utils/seed');
      try {
        await seedDatabase();
      } catch (seedErr) {
        console.error('❌ Database seed error:', seedErr.message);
        if (config.isProduction) throw seedErr;
      }
    }
    const { checkExpiriesAndReorders } = require('./utils/expiryAlertChecker');
    const { withSchedulerLock } = require('./utils/schedulerLock');
    const runExpiryAlerts = () => withSchedulerLock('expiry-alerts', 30 * 60 * 1000, () => checkExpiriesAndReorders())
      .catch(err => console.error('❌ Expiry alert scheduler failed:', err.message));
    runExpiryAlerts();
    setInterval(runExpiryAlerts, 6 * 60 * 60 * 1000);

    const cron = require('node-cron');
    const { sendDailyDigest, sendDoctorGreetings } = require('./utils/digestScheduler');
    const digestSendHour = process.env.DIGEST_SEND_HOUR || 8;
    cron.schedule(`0 ${digestSendHour} * * *`, () => {
      withSchedulerLock('daily-digest', 30 * 60 * 1000, async () => {
        // Failures stay attributed to the job that failed, and one failing job
        // must not stop the other from running.
        await sendDailyDigest().catch(err => console.error('❌ Daily Executive Digest Cron Error:', err.message));
        await sendDoctorGreetings().catch(err => console.error('❌ Daily Doctor Greetings Cron Error:', err.message));
      }).catch(err => console.error('❌ Daily Digest Cron Error:', err.message));
    });
    if (process.env.RUN_STARTUP_MIGRATIONS === 'true') {
      if (config.isProduction) {
        throw new Error('RUN_STARTUP_MIGRATIONS must not be enabled in production server startup; run migrations as a controlled release step.');
      }
      runStartupMigrations().catch(err => console.error('❌ Startup migration failed:', err.message));
    }
    startApplication();
  })
  .catch(err => {
    console.error('❌ Error: MongoDB connection failed!', err.message);
    if (config.isProduction) process.exit(1);
  });

// ─── Process-level error handling ───
let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down gracefully`);
  stopWorker();

  const forceExit = setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10000);
  forceExit.unref();

  try {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.connection.close(false);
    clearTimeout(forceExit);
    process.exit(0);
  } catch (err) {
    console.error('Graceful shutdown failed:', err.message);
    clearTimeout(forceExit);
    process.exit(1);
  }
}
const { createProcessErrorHandlers } = require('./utils/processErrorHandlers');
const { reportError } = require('./utils/errorTracking');
const processErrorHandlers = createProcessErrorHandlers(process, gracefulShutdown, console, reportError);
process.on('unhandledRejection', processErrorHandlers.onUnhandledRejection);
process.on('uncaughtException', processErrorHandlers.onUncaughtException);
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
