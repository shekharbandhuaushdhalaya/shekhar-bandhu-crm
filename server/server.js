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
const logger = require('./utils/logger');

const { assertProcessMode } = require('./src/processMode');
const sharedMode = assertProcessMode(process.env);
if (sharedMode.invalid) {
  logger.warn(`⚠️ WEB_CONCURRENCY="${sharedMode.declared}" is not a positive integer; assuming 1`);
}
if (sharedMode.concurrency > 1) {
  logger.info(`ℹ️ ${sharedMode.concurrency} workers with REDIS_URL: rate limits, realtime and alert de-duplication are shared`);
}

const PORT = config.port;
const MONGODB_URI = config.mongoUri;
if (!config.jwtSecret) {
  logger.error('❌ JWT_SECRET is not set. Please set it in .env');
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
require('./services/automationJobs');
require('./services/reconciliationJob');
let serverStarted = false;
function startApplication() {
  if (serverStarted) return;
  serverStarted = true;
  server.listen(PORT, '0.0.0.0', () => {
    logger.info(`🚀 Shekhar Bandhu CRM Server running on port ${PORT} with WebSockets enabled`);
    const { describeSingleInstanceRisks } = require('./utils/singleInstanceAudit');
    for (const warning of describeSingleInstanceRisks().warnings) logger.warn(`⚠️ ${warning}`);
    if (config.isDevelopment) {
      execFile(process.execPath, [path.join(__dirname, 'scripts/verify-indexes.js')], {
        timeout: 30000,
        maxBuffer: 1024 * 1024,
      }, (error, stdout, stderr) => {
        if (error) {
          logger.warn('⚠️ Development index verification reported missing or mismatched indexes:', (stdout || stderr || error.message).trim());
          return;
        }
        logger.info('ℹ️ Development index verification:', stdout.trim() || 'completed');
      });
    }
    const { startOverdueTaskChecker } = require('./utils/taskOverdueChecker');
    startOverdueTaskChecker(io);
    const { startDecisionEscalation } = require('./utils/decisionEscalation');
    startDecisionEscalation(io);
    startWorker();
  });
}

// Define startup migrations helper
async function runStartupMigrations() {
  // Drop old unique products index if it exists before seeding duplicate specs
  try {
    const Product = require('./models/Product');
    await Product.collection.dropIndex('productType_1_size_1_colour_1_shape_1_weight_1');
    logger.info('✅ Dropped unique product characteristics index');
  } catch {
    // intentionally ignored — index may not exist
  }

  // await seedDatabase();
  await require('./models/RolePermission').seedDefaults();
  logger.info('✅ Role permissions seeded');

  try {
    const InventoryEntry = require('./models/InventoryEntry');
    await InventoryEntry.collection.dropIndex('warehouseId_1_productId_1_packing_1');
    logger.info('✅ Dropped old inventory index — new vendorId-aware index will be created');
  } catch {
    // intentionally ignored — index may not exist
  }
  try {
    const InventoryEntry = require('./models/InventoryEntry');
    await InventoryEntry.collection.dropIndex('warehouseId_1_productId_1_vendorId_1_packing_1');
    logger.info('✅ Dropped 4-field inventory index — new batchNo-aware index will be created');
  } catch {
    // intentionally ignored — index may not exist
  }
  try {
    const Payment = require('./models/Payment');
    await Payment.collection.dropIndex('paymentNo_1');
    logger.info('✅ Dropped old paymentNo index from payments collection');
  } catch {
    // intentionally ignored — index may not exist
  }
  await require('./models/InventoryEntry').syncIndexes();
  logger.info('✅ Using MongoDB for data');

  try {
    const pharmacopoeiaRoutes = require('./routes/manufacturing/pharmacopoeia');
    if (pharmacopoeiaRoutes.ensureSeedSynced) {
      await pharmacopoeiaRoutes.ensureSeedSynced();
      logger.info('✅ Pharmacopoeia seed dataset verified and synced');
    }
    if (pharmacopoeiaRoutes.checkDuplicatePharmacopoeiaEntries) {
      await pharmacopoeiaRoutes.checkDuplicatePharmacopoeiaEntries();
    }
  } catch (pharmErr) {
    logger.error('❌ Error during pharmacopoeia startup sync:', pharmErr.message);
  }
}

// Connect to MongoDB asynchronously
mongoose
  .connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
  .then(async () => {
    logger.info('🔌 Connected to MongoDB');
    // Never auto-seed production. Default/demo credentials and sample records must
    // never be created merely because a collection is empty.
    if (!config.isProduction || process.env.ALLOW_PRODUCTION_SEED === 'true') {
      const { seedDatabase } = require('./utils/seed');
      try {
        await seedDatabase();
      } catch (seedErr) {
        logger.error('❌ Database seed error:', seedErr.message);
        if (config.isProduction) throw seedErr;
      }
    }
    const { checkExpiriesAndReorders } = require('./utils/expiryAlertChecker');
    const { withSchedulerLock } = require('./utils/schedulerLock');
    const runExpiryAlerts = () => withSchedulerLock('expiry-alerts', 30 * 60 * 1000, () => checkExpiriesAndReorders())
      .catch(err => logger.error('❌ Expiry alert scheduler failed:', err.message));
    runExpiryAlerts();
    setInterval(runExpiryAlerts, 6 * 60 * 60 * 1000);

    const cron = require('node-cron');
    const { sendDailyDigest, sendDoctorGreetings } = require('./utils/digestScheduler');
    const digestSendHour = process.env.DIGEST_SEND_HOUR || 8;
    cron.schedule(`0 ${digestSendHour} * * *`, () => {
      withSchedulerLock('daily-digest', 30 * 60 * 1000, async () => {
        // Failures stay attributed to the job that failed, and one failing job
        // must not stop the other from running.
        await sendDailyDigest().catch(err => logger.error('❌ Daily Executive Digest Cron Error:', err.message));
        await sendDoctorGreetings().catch(err => logger.error('❌ Daily Doctor Greetings Cron Error:', err.message));
      }).catch(err => logger.error('❌ Daily Digest Cron Error:', err.message));
    });
    // Rules automation: one daily pass per firm, each enabled rule enqueued so a slow rule
    // cannot hold the scheduler and a failing one is retried by the queue.
    cron.schedule('30 2 * * *', () => {
      withSchedulerLock('automation-daily', 30 * 60 * 1000, async () => {
        const Firm = require('./models/Firm');
        const AutomationRule = require('./models/AutomationRule');
        const { enqueue } = require('./services/jobQueue');
        const { runWithTenant } = require('./utils/tenantContext');
        const firms = await Firm.find({}).select('_id').limit(500).lean();
        for (const firm of firms) {
          await runWithTenant({ firmId: firm._id }, async () => {
            const rules = await AutomationRule.find({ enabled: true }).limit(50).lean();
            for (const rule of rules) {
              await enqueue('automation.run', { type: rule.type }, { firmId: firm._id });
            }
          });
        }
      }).catch(err => logger.error('❌ Automation rule scheduler failed:', err.message));
    });
    // Stock drift check. Read-only, per firm, and recorded, so a discrepancy has a date.
    cron.schedule('15 3 * * *', () => {
      withSchedulerLock('inventory-reconcile-daily', 60 * 60 * 1000, async () => {
        const Firm = require('./models/Firm');
        const { enqueue } = require('./services/jobQueue');
        const firms = await Firm.find({}).select('_id').limit(500).lean();
        for (const firm of firms) {
          await enqueue('inventory.reconcile', {}, { firmId: firm._id });
        }
      }).catch(err => logger.error('❌ Inventory reconciliation scheduler failed:', err.message));
    });
    if (process.env.RUN_STARTUP_MIGRATIONS === 'true') {
      if (config.isProduction) {
        throw new Error('RUN_STARTUP_MIGRATIONS must not be enabled in production server startup; run migrations as a controlled release step.');
      }
      runStartupMigrations().catch(err => logger.error('❌ Startup migration failed:', err.message));
    }
    startApplication();
  })
  .catch(err => {
    logger.error('❌ Error: MongoDB connection failed!', err.message);
    if (config.isProduction) process.exit(1);
  });

// ─── Process-level error handling ───
let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}; shutting down gracefully`);
  stopWorker();

  const forceExit = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10000);
  forceExit.unref();

  try {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.connection.close(false);
    clearTimeout(forceExit);
    process.exit(0);
  } catch (err) {
    logger.error('Graceful shutdown failed:', err.message);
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
