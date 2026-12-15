require('dotenv').config();
const config = require('./src/config');

const express = require('express');
const mongoose = require('mongoose');
// Registered before any model file is required, so every schema inherits it.
mongoose.plugin(require('./utils/queryBounds').defaultLimitPlugin);
const path = require('path');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const compression = require('compression');
const morgan = require('morgan');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createHealthHandlers } = require('./utils/healthChecks');
const requestId = require('./middleware/requestId');
const { authenticateJWT } = require('./middleware/authenticateJWT');
const { publicTenant } = require('./middleware/publicTenant');
const { getFirmId } = require('./utils/tenantContext');
const UserFirm = require('./models/UserFirm');

// ─── Route imports (grouped by domain) ───
const { router: authRoutes } = require('./routes/auth/auth');
const mfaRoutes = require('./routes/auth/mfa');
const systemRoutes = require('./routes/system/system');
const idempotencyReconciliationRoutes = require('./routes/system/idempotencyReconciliation');
const rbacRoutes = require('./routes/system/rbac');
const traceRoutes = require('./routes/system/trace');
const queryRoutes = require('./routes/system/queries');
const publicQueryRoutes = require('./routes/public/queries');

const contactRoutes = require('./routes/crm/contacts');
const doctorRoutes = require('./routes/crm/doctors');
const taskRoutes = require('./routes/crm/tasks');
const medicalRepRoutes = require('./routes/crm/medicalReps');
const mrGovernanceRoutes = require('./routes/crm/mrGovernance');
const mrFieldIntelligenceRoutes = require('./routes/crm/mrFieldIntelligence');

const campaignRoutes = require('./routes/marketing/campaigns');
const socialRoutes = require('./routes/marketing/social');

const customerRoutes = require('./routes/sales/customers');
const customerPricingRoutes = require('./routes/sales/customerPricing');
const vendorRoutes = require('./routes/sales/vendors');
const quotationRoutes = require('./routes/sales/quotations');
const invoiceRoutes = require('./routes/sales/invoices');
const salesReturnRoutes = require('./routes/sales/salesReturns');
const challanRoutes = require('./routes/sales/challans');
const orderRoutes = require('./routes/sales/orders');
const salesFlexRoutes = require('./routes/sales/salesFlex');
const salesIntelligenceRoutes = require('./routes/sales/salesIntelligence');
const salesTargetRoutes = require('./routes/sales/salesTargets');
const partiesRoutes = require('./routes/sales/parties');

const productRoutes = require('./routes/inventory/products');
const inventoryRoutes = require('./routes/inventory/inventories');
const warehouseRoutes = require('./routes/inventory/warehouses');
const inventoryEntryRoutes = require('./routes/inventory/inventory-entries');
const complianceRoutes = require('./routes/inventory/compliance');
const inventoryReconciliationRoutes = require('./routes/inventory/reconciliation');
const stockTransferRoutes = require('./routes/inventory/transfers');
const notificationRoutes = require('./routes/system/notifications');

const rawMaterialRoutes = require('./routes/manufacturing/rawMaterials');
const bomRoutes = require('./routes/manufacturing/bom');
const batchProductionRoutes = require('./routes/manufacturing/batchProductions');
const packSerialisationRoutes = require('./routes/manufacturing/packSerialisation');
const materialDispensingRoutes = require('./routes/manufacturing/materialDispensing');
const manufacturingUnitRoutes = require('./routes/manufacturing/manufacturingUnits');

const paymentRoutes = require('./routes/finance/payments');
const paymentGatewayRoutes = require('./routes/finance/paymentGateway');
const creditNoteRoutes = require('./routes/finance/creditNotes');
const gstReturnRoutes = require('./routes/finance/gstReturns');
const tallyRoutes = require('./routes/finance/tally');

const dispatchRoutes = require('./routes/operations/dispatches');
const complaintRoutes = require('./routes/operations/complaints');
const sampleRoutes = require('./routes/operations/samples');
const stockMovementRoutes = require('./routes/operations/stockMovements');

const analyticsRoutes = require('./routes/analytics/analytics');
const dashboardRoutes = require('./routes/analytics/dashboard');

const publicProductRoutes = require('./routes/public/products');
const publicOrderRoutes = require('./routes/public/orders');
const publicBatchVerificationRoutes = require('./routes/public/batchVerification');
const publicPackVerificationRoutes = require('./routes/public/packVerification');

const http = require('http');
const { execFile } = require('child_process');
const { Server } = require('socket.io');

const app = express();
app.set('trust proxy', config.trustProxy ? 1 : false);
app.disable('x-powered-by');
const server = http.createServer(app);
// Keep HTTP connection handling explicit for predictable reverse-proxy behaviour.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
server.requestTimeout = 120_000;

const corsOptions = {
  origin: (origin, callback) => {
    if (config.isOriginAllowed(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  credentials: true,
  optionsSuccessStatus: 204,
};

const io = new Server(server, { cors: corsOptions });

const PORT = config.port;
const MONGODB_URI = config.mongoUri;
const JWT_SECRET = config.jwtSecret;
if (!JWT_SECRET) {
  console.error('❌ JWT_SECRET is not set. Please set it in .env');
  process.exit(1);
}

// Socket.io staff authentication + firm isolation.
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Unauthorized: No authentication token provided'));
    const user = jwt.verify(token, JWT_SECRET);
    // Customer portal tokens use the same signing secret but must never enter staff realtime channels.
    if (user.scope === 'customer-portal' || !user.id || !user.firmId) {
      return next(new Error('Unauthorized: Staff token required'));
    }
    const membership = await UserFirm.findOne({ userId: user.id, firmId: user.firmId, active: true }).lean();
    if (!membership) return next(new Error('Unauthorized: Firm membership not found'));
    socket.user = { ...user, firmRole: membership.role };
    socket.firmId = String(user.firmId);
    return next();
  } catch {
    return next(new Error('Unauthorized: Invalid or expired token'));
  }
});

// Expose a request-scoped emitter. Existing req.io.emit(...) calls are automatically
// restricted to the active tenant instead of broadcasting to every connected firm.
app.use((req, res, next) => {
  req.io = {
    emit(event, payload) {
      const firmId = getFirmId() || req.publicFirmId || req.portalFirmId;
      if (!firmId) return false;
      io.to(`firm:${String(firmId)}`).emit(event, payload);
      return true;
    },
    toFirm(firmId, event, payload) {
      if (!firmId) return false;
      io.to(`firm:${String(firmId)}`).emit(event, payload);
      return true;
    },
    toUser(userId, event, payload) {
      if (!userId) return false;
      io.to(`user:${String(userId)}`).emit(event, payload);
      return true;
    },
  };
  next();
});

io.on('connection', (socket) => {
  socket.join(`firm:${socket.firmId}`);
  // User rooms allow private notifications without exposing recipient content to the whole firm.
  socket.join(`user:${String(socket.user.id)}`);
  if (config.isDevelopment) {
    console.log('⚡ Authenticated client connected via WebSocket:', socket.id, `(Firm: ${socket.firmId})`);
    socket.on('disconnect', () => console.log('🔌 Client disconnected:', socket.id));
  }
});

// Middleware
app.use(requestId);
app.use(compression());
app.use(cors(corsOptions));
app.options('/{*splat}', cors(corsOptions));
// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    reportOnly: true,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'", 'https:', 'wss:'],
    },
  },
}));

// Apply the edge limiter before body parsing and route work. CORS preflight
// requests are handled above and do not consume the API request budget.
app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: config.apiRateLimitPerMinute,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
}));
// CSP reports are unauthenticated browser telemetry: mounted before the 2 MB JSON
// parser so a report cannot spend that budget, and capped at 16 kB of its own.
const { router: cspReportRoutes } = require('./routes/security/cspReport');
app.use('/api/csp-report', express.json({
  limit: '16kb',
  type: ['application/json', 'application/csp-report', 'application/reports+json'],
}), cspReportRoutes);

app.use(express.json({
  limit: '2mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

const { formatRequestLog, registerRequestLogTokens } = require('./utils/requestLogger');
// Register query-free path and request-id tokens used by the structured request log.
registerRequestLogTokens(morgan);
// Emit structured request logs and paths only; raw URLs can contain credentials or codes.
app.use(morgan((tokens, req, res) => formatRequestLog(tokens, req, res), {
  stream: { write: message => process.stdout.write(message) }
}));


const { healthHandler, readinessHandler } = createHealthHandlers(mongoose);
app.get('/api/health', healthHandler);
app.get('/api/ready', readinessHandler);

// ─── Public routes (no auth) ───
app.use('/api/public/products', publicTenant, publicProductRoutes);
app.use('/api/public/queries', publicTenant, publicQueryRoutes);
app.use('/api/public/orders', publicTenant, publicOrderRoutes);
app.use('/api/orders/public', publicTenant, publicOrderRoutes); // compatibility alias; never intercepts internal /api/orders

// Rate limiter for auth routes (stricter: 20 req/min)
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many auth attempts, please try again later.' },
});

// ─── Try MongoDB connection & start server ───

// Register all routes synchronously
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/auth/mfa', authLimiter, mfaRoutes);
app.use('/api/system', systemRoutes);
const workspaceSummaryRoutes = require('./routes/system/workspaceSummary');
app.use('/api/workspace', authenticateJWT, workspaceSummaryRoutes);
const reminderDeliveryRoutes = require('./routes/system/reminderDeliveries');
app.use('/api/workspace/reminder-deliveries', authenticateJWT, reminderDeliveryRoutes);
app.use('/api/system/idempotency-reconciliation', authenticateJWT, idempotencyReconciliationRoutes);

app.use('/api/contacts', authenticateJWT, contactRoutes);
app.use('/api/doctors', authenticateJWT, doctorRoutes);
app.use('/api/tasks', authenticateJWT, taskRoutes);
app.use('/api/dashboard', authenticateJWT, dashboardRoutes);
app.use('/api/customers', authenticateJWT, customerRoutes);
app.use('/api/customer-pricing', authenticateJWT, customerPricingRoutes);
app.use('/api/vendors', authenticateJWT, vendorRoutes);
app.use('/api/products', authenticateJWT, productRoutes);
app.use('/api/challans', authenticateJWT, challanRoutes);
app.use('/api/inventories', authenticateJWT, inventoryRoutes);
app.use('/api/invoices', authenticateJWT, invoiceRoutes);
app.use('/api/sales-returns', authenticateJWT, salesReturnRoutes);
app.use('/api/quotations', authenticateJWT, quotationRoutes);
app.use('/api/warehouses', authenticateJWT, warehouseRoutes);
app.use('/api/inventory-entries', authenticateJWT, inventoryEntryRoutes);
app.use('/api/inventory/compliance', authenticateJWT, complianceRoutes);
app.use('/api/inventory/reconciliation', authenticateJWT, inventoryReconciliationRoutes);
app.use('/api/inventory/transfers', authenticateJWT, stockTransferRoutes);
app.use('/api/notifications', authenticateJWT, notificationRoutes);
app.use('/api/payments', authenticateJWT, paymentRoutes);
app.use('/api/analytics', authenticateJWT, analyticsRoutes);
app.use('/api/queries', authenticateJWT, queryRoutes);
app.use('/api/orders', authenticateJWT, orderRoutes);
app.use('/api/sales-workflow', authenticateJWT, salesFlexRoutes);
app.use('/api/sales-intelligence', authenticateJWT, salesIntelligenceRoutes);
app.use('/api/raw-materials', authenticateJWT, rawMaterialRoutes);
app.use('/api/bom', authenticateJWT, bomRoutes);
app.use('/api/batch-productions', authenticateJWT, batchProductionRoutes);
app.use('/api/batch-productions', authenticateJWT, packSerialisationRoutes);
app.use('/api/batch-productions', authenticateJWT, materialDispensingRoutes);
app.use('/api/manufacturing-units', authenticateJWT, manufacturingUnitRoutes);
app.use('/api/complaints', authenticateJWT, complaintRoutes);
app.use('/api/samples', authenticateJWT, sampleRoutes);
app.use('/api/stock-movements', authenticateJWT, stockMovementRoutes);
app.use('/api/sales-targets', authenticateJWT, salesTargetRoutes);
app.use('/api/dispatches', authenticateJWT, dispatchRoutes);
app.use('/api/parties', authenticateJWT, partiesRoutes);
app.use('/api/trace', authenticateJWT, traceRoutes);
app.use('/api/payments/gateway', (req, res, next) => {
  if (req.path === '/webhook') return next();
  return authenticateJWT(req, res, next);
}, paymentGatewayRoutes);
app.use('/api/rbac', authenticateJWT, rbacRoutes);
app.use('/api/medical-reps', authenticateJWT, medicalRepRoutes);
app.use('/api/mr-governance', authenticateJWT, mrGovernanceRoutes);
app.use('/api/mr-field', authenticateJWT, mrFieldIntelligenceRoutes);
app.use('/api/campaigns', authenticateJWT, campaignRoutes);
app.use('/api/social', (req, res, next) => {
  if (req.path === '/callback') {
    return next();
  }
  return authenticateJWT(req, res, next);
}, socialRoutes);
const purchaseOrderRoutes = require('./routes/procurement/purchaseOrders');
app.use('/api/purchase-orders', authenticateJWT, purchaseOrderRoutes);
const purchaseRequisitionRoutes = require('./routes/procurement/purchaseRequisitions');
app.use('/api/purchase-requisitions', authenticateJWT, purchaseRequisitionRoutes);
const equipmentRoutes = require('./routes/manufacturing/equipment');
const trainingRecordRoutes = require('./routes/manufacturing/trainingRecords');
const deviationRoutes = require('./routes/manufacturing/deviations');
const retentionSampleRoutes = require('./routes/manufacturing/retentionSamples');
const stabilityStudyRoutes = require('./routes/manufacturing/stabilityStudies');
const qualityAuditRoutes = require('./routes/manufacturing/qualityAudits');
const lineClearanceRoutes = require('./routes/manufacturing/lineClearances');
const pharmacopoeiaRoutes = require('./routes/manufacturing/pharmacopoeia');
app.use('/api/manufacturing/equipment', authenticateJWT, equipmentRoutes);
app.use('/api/manufacturing/training-records', authenticateJWT, trainingRecordRoutes);
app.use('/api/manufacturing/deviations', authenticateJWT, deviationRoutes);
app.use('/api/retention-samples', authenticateJWT, retentionSampleRoutes);
app.use('/api/stability-studies', authenticateJWT, stabilityStudyRoutes);
app.use('/api/manufacturing/quality-audits', authenticateJWT, qualityAuditRoutes);
app.use('/api/manufacturing/line-clearances', authenticateJWT, lineClearanceRoutes);
app.use('/api/pharmacopoeia', authenticateJWT, pharmacopoeiaRoutes);
const batchTraceRoutes = require('./routes/manufacturing/batchTrace');
app.use('/api/manufacturing/batch-trace', authenticateJWT, batchTraceRoutes);
const qualitySpecificationRoutes = require('./routes/manufacturing/qualitySpecifications');
const rawMaterialQualitySpecificationRoutes = require('./routes/manufacturing/rawMaterialQualitySpecifications');
const coaRoutes = require('./routes/manufacturing/coa');
const quarantineRoutes = require('./routes/manufacturing/quarantine');
app.use('/api/manufacturing/quality-specifications', authenticateJWT, qualitySpecificationRoutes);
app.use('/api/manufacturing/raw-material-quality-specifications', authenticateJWT, rawMaterialQualitySpecificationRoutes);
app.use('/api/manufacturing/coa', authenticateJWT, coaRoutes);
app.use('/api/manufacturing/quarantine', authenticateJWT, quarantineRoutes);
const debitNoteRoutes = require('./routes/finance/debitNotes');
const recurringInvoiceRoutes = require('./routes/sales/recurringInvoices');
const recallRoutes = require('./routes/manufacturing/recalls');
const stocktakeRoutes = require('./routes/inventory/stocktakes');
const leadRoutes = require('./routes/crm/leads');
const vendorQualificationRoutes = require('./routes/manufacturing/vendorQualifications');
const productionPlanRoutes = require('./routes/manufacturing/productionPlans');
const generalExpenseRoutes = require('./routes/finance/generalExpenses');
const mrIncentiveRoutes = require('./routes/crm/mrIncentives');
const financialReportRoutes = require('./routes/finance/financialReports');
const drugLicenseRoutes = require('./routes/manufacturing/drugLicenses');
const bankReconciliationRoutes = require('./routes/finance/bankReconciliations');
const demandForecastingRoutes = require('./routes/analytics/demandForecasting');
const materialRequirementsPlanRoutes = require('./routes/analytics/materialRequirementsPlan');
const dripCampaignRoutes = require('./routes/marketing/dripCampaigns');
const reportDigestRoutes = require('./routes/analytics/reportDigests');
const sampleConversionRoutes = require('./routes/crm/sampleConversions');
const loyaltySchemeRoutes = require('./routes/sales/loyaltySchemes');
const customReportRoutes = require('./routes/analytics/customReports');
const swaggerDocRoutes = require('./routes/system/swaggerDoc');
const whatsappCampaignRoutes = require('./routes/marketing/whatsappCampaigns');
const courierTrackingRoutes = require('./routes/operations/courierTracking');
const ewayBillRoutes = require('./routes/finance/ewayBills');
const tallySyncRoutes = require('./routes/finance/tallySync');
app.use('/api/credit-notes', authenticateJWT, creditNoteRoutes);
app.use('/api/debit-notes', authenticateJWT, debitNoteRoutes);
app.use('/api/recurring-invoices', authenticateJWT, recurringInvoiceRoutes);
app.use('/api/recalls', authenticateJWT, recallRoutes);
app.use('/api/stocktakes', authenticateJWT, stocktakeRoutes);
app.use('/api/leads', authenticateJWT, leadRoutes);
app.use('/api/vendor-qualifications', authenticateJWT, vendorQualificationRoutes);
app.use('/api/production-plans', authenticateJWT, productionPlanRoutes);
app.use('/api/general-expenses', authenticateJWT, generalExpenseRoutes);
app.use('/api/mr-incentives', authenticateJWT, mrIncentiveRoutes);
app.use('/api/finance/reports', authenticateJWT, financialReportRoutes);
app.use('/api/drug-licenses', authenticateJWT, drugLicenseRoutes);
app.use('/api/bank-reconciliations', authenticateJWT, bankReconciliationRoutes);
app.use('/api/analytics/demand-forecasting', authenticateJWT, demandForecastingRoutes);
app.use('/api/analytics/material-requirements-plan', authenticateJWT, materialRequirementsPlanRoutes);
app.use('/api/drip-campaigns', authenticateJWT, dripCampaignRoutes);
app.use('/api/analytics/digests', authenticateJWT, reportDigestRoutes);
app.use('/api/sample-conversions', authenticateJWT, sampleConversionRoutes);
app.use('/api/loyalty-schemes', authenticateJWT, loyaltySchemeRoutes);
app.use('/api/analytics/custom-reports', authenticateJWT, customReportRoutes);
app.use('/api/whatsapp-campaigns', authenticateJWT, whatsappCampaignRoutes);
app.use('/api/logistics', courierTrackingRoutes);
app.use('/api/eway-bills', authenticateJWT, ewayBillRoutes);
app.use('/api/tally', authenticateJWT, tallySyncRoutes);
app.use('/api/docs', config.isProduction ? authenticateJWT : (req, res, next) => next(), swaggerDocRoutes);
app.use('/api/gst', authenticateJWT, gstReturnRoutes);
const tdsTcsRoutes = require('./routes/finance/tdsTcs');
app.use('/api/finance', authenticateJWT, tdsTcsRoutes);
app.use('/api/finance/export/tally', authenticateJWT, tallyRoutes);

const portalAuthRoutes = require('./routes/public/portalAuth');
const portalRoutes = require('./routes/portal/portal');
app.use('/api/portal/auth', publicTenant, portalAuthRoutes);
app.use('/api/public/batch-verification', publicTenant, publicBatchVerificationRoutes);
app.use('/api/public/pack-verification', publicTenant, publicPackVerificationRoutes);
app.use('/api/portal', portalRoutes);

// Keep API responses consistent for unknown routes.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found', requestId: req.requestId });
});

// Global error handler (must be after all routes)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error(JSON.stringify({ level: 'error', requestId: req.requestId, path: req.path, method: req.method, error: err.message, stack: config.isProduction ? undefined : err.stack }));
  const status = err.status || 500;
  res.status(status).json({ error: status >= 500 && config.isProduction ? 'Internal server error' : (err.message || 'Internal server error'), requestId: req.requestId });
});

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
