const express = require('express');
const Contact = require('../../models/Contact');
const Task = require('../../models/Task');
const Activity = require('../../models/Activity');
const Order = require('../../models/Order');
const ProductQuery = require('../../models/ProductQuery');
const Product = require('../../models/Product');
const Customer = require('../../models/Customer');
const Vendor = require('../../models/Vendor');
const Challan = require('../../models/Challan');
const { authorize, getRolePermissions } = require('../../middleware/authorize');
const { readInt } = require('../../utils/queryInput');
const { hasPermission } = require('../../utils/permissions');
const { sendInternalError } = require('../../utils/sendInternalError');
const { lowStockProducts } = require('../../services/productStockService');
const { dashboardFinancials, RANGES } = require('../../services/dashboardFinancialsService');

const router = express.Router();

// Both ledgers keep a running balance per party, so the sum is a numeric aggregate over
// two fields rather than a scan of every movement. Rounded to paise so the answer matches
// the client's sequential `sumPartyBalances` for display.
async function sumPartyBalances(Model) {
  const [row] = await Model.aggregate([
    {
      $group: {
        _id: null,
        total: {
          $sum: {
            $add: [{ $ifNull: ['$regularBalance', 0] }, { $ifNull: ['$cashBalance', 0] }],
          },
        },
      },
    },
  ]);
  return Math.round((row?.total ?? 0) * 100) / 100;
}

// GET /api/dashboard/financials — period revenue, the monthly series and the stock-value
// estimate, answered from the invoice book instead of shipping it to the browser.
router.get('/financials', authorize('invoice:view'), async (req, res) => {
  try {
    const range = req.query.range === undefined ? 'thisMonth' : req.query.range;
    if (typeof range !== 'string' || !RANGES.includes(range)) {
      return res.status(400).json({ error: `Unsupported dashboard period: ${range}`, code: 'INVALID_DASHBOARD_RANGE' });
    }
    const requestedFy = req.query.fy;
    if (requestedFy !== undefined && !/^\d{4}$/.test(String(requestedFy))) {
      return res.status(400).json({ error: 'fy must be a four-digit financial-year start', code: 'INVALID_DASHBOARD_FY' });
    }

    res.json(await dashboardFinancials({
      range,
      fy: readInt(req.query, ['fy'], { min: 1900, max: 2199 }),
    }));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/dashboard/stats — aggregate pipeline metrics & e-commerce stats
router.get('/stats', authorize('analytics:query'), async (req, res) => {
  try {
    const [
      contactStats,
      pendingTasksCount,
      orderSalesAgg,
      activeWebOrdersCount,
      completedWebOrdersCount,
      webQueriesCount
    ] = await Promise.all([
      Contact.aggregate([
        {
          $group: {
            _id: '$stage',
            totalValue: { $sum: { $ifNull: ['$dealValue', 0] } },
            count: { $sum: 1 }
          }
        }
      ]),
      Task.countDocuments({ completed: { $ne: true } }),
      Order.aggregate([
        {
          $match: {
            orderChannel: 'website',
            status: { $nin: ['draft', 'cancelled'] }
          }
        },
        {
          $group: {
            _id: null,
            totalSales: { $sum: { $ifNull: ['$totalAmount', 0] } }
          }
        }
      ]),
      Order.countDocuments({ orderChannel: 'website', status: { $in: ['pending', 'processing', 'partially_fulfilled'] } }),
      Order.countDocuments({ orderChannel: 'website', status: 'delivered' }),
      ProductQuery.countDocuments()
    ]);

    let totalPipeline = 0;
    let closedWon = 0;
    let activeLeadsCount = 0;

    for (const stat of contactStats) {
      const stage = stat._id;
      if (stage === 'won') {
        closedWon += stat.totalValue;
      } else if (stage !== 'lost') {
        totalPipeline += stat.totalValue;
      }
      if (['lead', 'contacted'].includes(stage)) {
        activeLeadsCount += stat.count;
      }
    }

    const totalWebSales = orderSalesAgg.length > 0 ? (orderSalesAgg[0].totalSales || 0) : 0;

    res.json({ 
      totalPipeline, 
      closedWon, 
      activeLeadsCount, 
      pendingTasksCount,
      totalWebSales,
      activeWebOrdersCount,
      completedWebOrdersCount,
      webQueriesCount
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

/*
 * The screen used to read the whole contact, product, customer, vendor and challan
 * collections to render six numbers and a short low-stock list. Each block below is
 * answered only for a caller who holds the permission the screen gates it with; a field
 * the caller may not see is null, not zero, so "hidden" is never read as "none".
 */
// GET /api/dashboard/summary — the counts, party balances and low-stock rows behind the landing screen's tiles
router.get('/summary', authorize(), async (req, res) => {
  try {
    const permissions = await getRolePermissions(req.user.firmRole || req.user.role, req.user.firmId);
    const can = permission => hasPermission(permissions, permission);

    const [contactCount, productCount, customerCount, vendorCount, challanCount, lowStock, receivables, payables] =
      await Promise.all([
        can('contact:view') ? Contact.countDocuments() : null,
        can('product:view') ? Product.countDocuments() : null,
        can('customer:view') ? Customer.countDocuments() : null,
        can('vendor:view') ? Vendor.countDocuments() : null,
        can('challan:view') ? Challan.countDocuments() : null,
        // The one low-stock definition (`services/productStockService`): approved, market-released
        // lots in pieces. This panel read the `Product.stockLevel` cache instead and reported
        // "0 in stock" for a product holding 45 boxes, while the reorder rule said otherwise.
        can('product:view') ? lowStockProducts() : null,
        can('customer:view') ? sumPartyBalances(Customer) : null,
        can('vendor:view') ? sumPartyBalances(Vendor) : null,
      ]);

    res.json({
      counts: { contacts: contactCount, products: productCount, customers: customerCount, vendors: vendorCount, challans: challanCount },
      lowStock: lowStock
        ? lowStock
            .sort((a, b) => a.stockLevel - b.stockLevel)
            .slice(0, 20)
            .map(product => ({
              id: String(product._id),
              name: product.name,
              sku: product.sku ?? '',
              stockLevel: product.stockLevel ?? 0,
              minReorder: product.minReorder,
            }))
        : null,
      receivables,
      payables,
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/dashboard/activities — recent activities
router.get('/activities', authorize('analytics:query'), async (req, res) => {
  try {
    const activities = await Activity.find().sort({ createdAt: -1 }).limit(20).lean();
    res.json(activities.map(a => ({
      _id: a._id,
      type: a.type,
      text: a.text,
      date: a.createdAt,
    })));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
