// Bulk raw material purchases, which fan out into one stock entry per line. The routes are
// registered in rawMaterials.js.
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../models/RawMaterialLedger');
const { withTransaction } = require('../../utils/withTransaction');
const { logAction } = require('../../utils/auditLogger');
const { getFirmId } = require('../../utils/tenantContext');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { resolveRawMaterialWarehouse } = require('./rawMaterialWarehouse');

async function listPurchases(req, res) {
  try {
    const entries = await RawMaterialEntry.find({ purchaseRef: { $ne: '' } })
      .populate('rawMaterialId', 'name sku unit category')
      .populate('vendorId', 'name company')
      .sort({ createdAt: -1 })
      .lean();

    const groups = {};
    entries.forEach(e => {
      const ref = e.purchaseRef;
      if (!groups[ref]) {
        groups[ref] = { purchaseRef: ref, createdAt: e.createdAt, items: [], vendors: new Set() };
      }
      groups[ref].items.push(e);
      if (e.vendorName) groups[ref].vendors.add(e.vendorName);
    });

    const result = Object.values(groups).map((g) => ({
      ...g,
      vendors: Array.from(g.vendors),
      itemCount: g.items.length,
      totalQty: g.items.reduce((s, i) => s + (i.qty || 0), 0),
      totalCost: g.items.reduce((s, i) => s + ((i.qty || 0) * (i.purchaseRate || 0)), 0),
    }));

    res.json(result);
  } catch (err) {
    sendInternalError(err, req, res);
  }
}

async function createPurchase(req, res) {
  try {
    const { vendorId, vendorName, date, items, warehouseId, manufacturingUnitId } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required' });
    }

    const result = await withTransaction(async session => {
      const warehouse = await resolveRawMaterialWarehouse({ warehouseId, manufacturingUnitId, session });

      // Generate purchase reference atomically for this tenant.
      const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
      const purchaseDate = date ? new Date(date) : new Date();
      const dateStr = purchaseDate.toISOString().slice(0, 10).replace(/-/g, '');
      const purchaseRef = await generateAtomicDocumentNumber(`rawMaterialPurchase_${dateStr}`, `PR-${dateStr}-`, 3, session);

      const created = [];
      for (const item of items) {
        if (!item.rawMaterialId || !item.batchNo || !(Number(item.qty) > 0)) continue;
        const [entry] = await RawMaterialEntry.create([{
          rawMaterialId: item.rawMaterialId,
          batchNo: item.batchNo.trim().toUpperCase(),
          initialQty: Number(item.qty),
          qty: Number(item.qty),
          purchaseRate: Number(item.purchaseRate) || 0,
          vendorId: vendorId || undefined,
          vendorName: vendorName || item.vendorName || '',
          expiryDate: item.expiryDate || undefined,
          receivedDate: purchaseDate,
          purchaseRef,
          warehouseId: warehouse._id,
          warehouseName: warehouse.name,
          qcStatus: 'under_test',
        }], { session });
        await RawMaterialLedger.create([{
          rawMaterialId: item.rawMaterialId,
          warehouseId: warehouse._id,
          warehouseName: warehouse.name,
          type: 'IN',
          qty: Number(item.qty),
          balance: Number(entry.qty || 0),
          batchNo: entry.batchNo,
          reference: purchaseRef,
          note: 'Raw-material purchase receipt',
          movementKey: `${getFirmId() || 'firm'}:raw-purchase:${purchaseRef}:${created.length}`,
          createdBy: req.user?.name || 'System',
        }], { session });
        created.push(entry);
      }
      if (!created.length) throw Object.assign(new Error('At least one valid purchase item is required'), { code: 'PURCHASE_ITEMS_REQUIRED' });
      return { purchaseRef, entries: created };
    });
    await logAction({ action: 'RAW_MATERIAL_PURCHASE_CREATED', description: `Created raw-material purchase ${result.purchaseRef}`, details: { purchaseRef: result.purchaseRef, entryIds: result.entries.map(e => e._id) }, req });
    res.status(201).json(result);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the raw material request' });
  }
}

module.exports = { listPurchases, createPurchase };
