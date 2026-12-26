const express = require('express');
const { lowStockProducts } = require('../../services/productStockService');
const router = express.Router();
const Notification = require('../../models/Notification');
const Customer = require('../../models/Customer');
const Vendor = require('../../models/Vendor');
const InventoryEntry = require('../../models/InventoryEntry');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');

// GET /api/notifications — Retrieve notifications for current user
router.get('/', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    const filter = {
      $or: [
        { userId: userId },
        { userId: null }
      ]
    };
    const notifications = await Notification.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json(notifications.map(n => ({
      ...n,
      isRead: n.userId ? Boolean(n.isRead) : (n.readBy || []).some(id => String(id) === String(userId)),
    })));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/notifications/:id/read — Mark a notification as read
router.patch('/:id/read', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    const notification = await Notification.findOne({ _id: req.params.id, $or: [{ userId }, { userId: null }] });
    if (!notification) return res.status(404).json({ error: 'Notification not found' });
    if (notification.userId) notification.isRead = true;
    else if (userId && !(notification.readBy || []).some(id => String(id) === String(userId))) notification.readBy.push(userId);
    await notification.save();
    // `req.io` is the request-scoped emitter from app.js, which exposes toUser/toFirm/emit and
    // never `to`; the old guard therefore emitted nothing at all.
    if (req.io && userId && typeof req.io.toUser === 'function') {
      req.io.toUser(userId, 'notification_updated', { type: 'read', id: notification._id });
    }
    res.json(notification);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/notifications/read-all — Mark all notifications as read
router.post('/read-all', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    await Notification.updateMany({ userId, isRead: false }, { $set: { isRead: true } });
    if (userId) await Notification.updateMany({ userId: null, readBy: { $ne: userId } }, { $addToSet: { readBy: userId } });
    res.json({ success: true, message: 'All notifications marked as read for this user' });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/notifications/alerts/check — Check and trigger alerts for low stock, expiring licenses, and expiring batches
router.get('/alerts/check', authorize('report:view'), async (req, res) => {
  try {
    const [lowStockRows, expiringCustomers, expiringVendors, expiringBatches] = await Promise.all([
      lowStockProducts(),
      Customer.find({ drugLicenseExpiry: { $ne: null, $lte: licenseThreshold() } }).lean(),
      Vendor.find({ manufacturingLicenseExpiry: { $ne: null, $lte: licenseThreshold() } }).lean(),
      InventoryEntry.find({
        qtyBoxes: { $gt: 0 },
        expiryDate: { $ne: null, $lte: batchThreshold() }
      }).populate('productId', 'name').lean(),
    ]);

    const candidates = [
      ...lowStockRows.map(p => ({
        title: 'Low Stock Warning',
        message: `Product "${p.name}" (${p.sku || 'N/A'}) is running below minimum reorder point. Current: ${p.stockLevel}, Min: ${p.minReorder}`,
        type: 'alert',
        link: '/inventory',
      })),
      ...expiringCustomers.map(c => ({
        title: 'Customer Drug License Expiry',
        message: `Customer "${c.company || c.name}" license (${c.drugLicenseNo || 'N/A'}) is expiring soon on ${new Date(c.drugLicenseExpiry).toLocaleDateString('en-IN')}`,
        type: 'compliance',
        link: '/customers',
      })),
      ...expiringVendors.map(v => ({
        title: 'Vendor License Expiry',
        message: `Vendor "${v.company || v.name}" manufacturing license (${v.manufacturingLicenseNo || 'N/A'}) is expiring soon on ${new Date(v.manufacturingLicenseExpiry).toLocaleDateString('en-IN')}`,
        type: 'compliance',
        link: '/vendors',
      })),
      ...expiringBatches.map(entry => ({
        title: 'Batch Expiry Warning',
        message: `Batch "${entry.batchNo || 'N/A'}" of "${entry.productId ? entry.productId.name : entry.productType}" is expiring soon on ${new Date(entry.expiryDate).toLocaleDateString('en-IN')} (${entry.qtyBoxes} boxes left)`,
        type: 'compliance',
        link: '/inventory',
      })),
    ];

    // One read for every open alert title, then one insert. The previous loop ran
    // a findOne per product, customer, vendor and batch, which is thousands of
    // round trips on a large catalogue.
    const titles = [...new Set(candidates.map(c => c.title))];
    let open = [];
    if (titles.length) {
      // unbounded-ok: four alert titles, unread only; the full set is needed so an alert already open is not re-created.
      open = await Notification.find({ isRead: false, title: { $in: titles } }).select('title message').lean();
    }
    const seen = new Set(open.map(n => `${n.title}\u0000${n.message}`));

    const fresh = [];
    for (const candidate of candidates) {
      const key = `${candidate.title}\u0000${candidate.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      fresh.push(candidate);
    }

    const alertsCreated = fresh.length ? await Notification.insertMany(fresh) : [];

    res.json({
      success: true,
      message: 'Compliance checks completed successfully',
      createdAlertsCount: alertsCreated.length,
      alerts: alertsCreated
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

function licenseThreshold() {
  const threshold = new Date();
  threshold.setDate(threshold.getDate() + 60);
  return threshold;
}

function batchThreshold() {
  const threshold = new Date();
  threshold.setDate(threshold.getDate() + 90);
  return threshold;
}

module.exports = router;
