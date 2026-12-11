const mongoose = require('mongoose');
const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const Challan = require('../models/Challan');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const RawMaterialLedger = require('../models/RawMaterialLedger');
const { getFirmId } = require('./tenantContext');

function toOptionalObjectId(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^[a-fA-F0-9]{24}$/.test(value)) {
    const error = new TypeError(`Invalid ${fieldName}`);
    error.status = 400;
    throw error;
  }
  return mongoose.Types.ObjectId.createFromHexString(value);
}

function slotExpression() {
  return {
    warehouseId: '$warehouseId',
    productId: '$productId',
    vendorId: { $ifNull: ['$vendorId', ''] },
    // Preserve the legacy stock-slot normalization: zero/unknown packing is 1.
    packing: { $cond: [{ $gt: [{ $ifNull: ['$packing', 0] }, 0] }, '$packing', 1] },
    batchNo: { $ifNull: ['$batchNo', ''] }
  };
}

function rawSlotExpression() {
  return {
    rawMaterialId: '$rawMaterialId',
    warehouseId: '$warehouseId',
    batchNo: { $ifNull: ['$batchNo', ''] }
  };
}

function discrepancyFacet(limit) {
  const isDiscrepant = {
    $gt: [{ $abs: { $subtract: ['$storedQty', '$ledgerQty'] } }, 0.0001]
  };
  return {
    $facet: {
      discrepancies: [
        { $match: { $expr: isDiscrepant } },
        { $sort: { _id: 1 } },
        { $limit: limit + 1 },
        {
          $project: {
            _id: 0,
            warehouseId: '$_id.warehouseId',
            productId: '$_id.productId',
            vendorId: '$_id.vendorId',
            packing: '$_id.packing',
            batchNo: '$_id.batchNo',
            storedQty: 1,
            ledgerQty: 1,
            difference: { $round: [{ $subtract: ['$storedQty', '$ledgerQty'] }, 4] }
          }
        }
      ],
      discrepancyCount: [
        { $match: { $expr: isDiscrepant } },
        { $count: 'count' }
      ],
      slotCount: [{ $count: 'count' }]
    }
  };
}

function rawDiscrepancyFacet(limit) {
  const isDiscrepant = {
    $gt: [{ $abs: { $subtract: ['$storedQty', '$ledgerQty'] } }, 0.0001]
  };
  return {
    $facet: {
      discrepancies: [
        { $match: { $expr: isDiscrepant } },
        { $sort: { _id: 1 } },
        { $limit: limit + 1 },
        {
          $project: {
            _id: 0,
            rawMaterialId: '$_id.rawMaterialId',
            warehouseId: '$_id.warehouseId',
            batchNo: '$_id.batchNo',
            storedQty: 1,
            ledgerQty: 1,
            difference: { $round: [{ $subtract: ['$storedQty', '$ledgerQty'] }, 4] }
          }
        }
      ],
      discrepancyCount: [
        { $match: { $expr: isDiscrepant } },
        { $count: 'count' }
      ],
      slotCount: [{ $count: 'count' }]
    }
  };
}

function finishedGoodsPipeline({ firmId, warehouseId, productId, limit }) {
  const entryFilter = {};
  const ledgerFilter = { firmId };
  if (warehouseId) {
    entryFilter.warehouseId = warehouseId;
    ledgerFilter.warehouseId = warehouseId;
  }
  if (productId) {
    entryFilter.productId = productId;
    ledgerFilter.productId = productId;
  }

  return [
    { $match: entryFilter },
    { $project: { slot: slotExpression(), storedQty: { $ifNull: ['$qtyBoxes', 0] }, ledgerQty: { $literal: 0 } } },
    {
      $unionWith: {
        coll: StockLedger.collection.name,
        pipeline: [
          { $match: ledgerFilter },
          { $group: { _id: slotExpression(), qty: { $sum: { $ifNull: ['$qtyBoxes', 0] } } } },
          { $project: { slot: '$_id', storedQty: { $literal: 0 }, ledgerQty: '$qty' } }
        ]
      }
    },
    { $group: { _id: '$slot', storedQty: { $sum: '$storedQty' }, ledgerQty: { $sum: '$ledgerQty' } } },
    discrepancyFacet(limit)
  ];
}

function rawMaterialPipeline({ firmId, warehouseId, limit }) {
  const entryFilter = {};
  const ledgerFilter = { firmId };
  if (warehouseId) {
    entryFilter.warehouseId = warehouseId;
    ledgerFilter.warehouseId = warehouseId;
  }

  return [
    { $match: entryFilter },
    { $project: { slot: rawSlotExpression(), storedQty: { $ifNull: ['$qty', 0] }, ledgerQty: { $literal: 0 } } },
    {
      $unionWith: {
        coll: RawMaterialLedger.collection.name,
        pipeline: [
          { $match: ledgerFilter },
          { $group: { _id: rawSlotExpression(), qty: { $sum: { $ifNull: ['$qty', 0] } } } },
          { $project: { slot: '$_id', storedQty: { $literal: 0 }, ledgerQty: '$qty' } }
        ]
      }
    },
    { $group: { _id: '$slot', storedQty: { $sum: '$storedQty' }, ledgerQty: { $sum: '$ledgerQty' } } },
    rawDiscrepancyFacet(limit)
  ];
}

function facetSummary(result, limit) {
  const facet = result?.[0] || {};
  const count = facet.discrepancyCount?.[0]?.count || 0;
  const slots = facet.slotCount?.[0]?.count || 0;
  const rows = facet.discrepancies || [];
  return {
    discrepancies: rows.slice(0, limit),
    discrepancyCount: count,
    slotCount: slots,
    truncated: count > limit
  };
}

/**
 * Compares stored balances with append-only ledgers without materializing every
 * stock slot in Node.js memory. Both sides of the union are explicitly tenant
 * scoped. The database performs grouping and returns only the requested number
 * of discrepancy details plus complete counts.
 */
async function reconcileInventory({ warehouseId, productId, limit = 500 } = {}) {
  // Validate caller-controlled filters before checking tenant context so malformed
  // input is consistently rejected without any database access.
  const safeWarehouseId = toOptionalObjectId(warehouseId, 'warehouseId');
  const safeProductId = toOptionalObjectId(productId, 'productId');
  const firmId = getFirmId();
  if (!firmId) {
    const error = new Error('An active firm context is required for inventory reconciliation');
    error.status = 403;
    throw error;
  }

  const tenantId = firmId instanceof mongoose.Types.ObjectId
    ? firmId
    : new mongoose.Types.ObjectId(String(firmId));
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 5000) : 500;

  const [inventoryResult, rawResult, checkedLedgerRows, checkedRawMaterialLedgerRows] = await Promise.all([
    InventoryEntry.aggregate(finishedGoodsPipeline({
      firmId: tenantId, warehouseId: safeWarehouseId, productId: safeProductId, limit: safeLimit
    })).option({ allowDiskUse: true }).exec(),
    RawMaterialEntry.aggregate(rawMaterialPipeline({
      firmId: tenantId, warehouseId: safeWarehouseId, limit: safeLimit
    })).option({ allowDiskUse: true }).exec(),
    StockLedger.countDocuments({
      ...(safeWarehouseId ? { warehouseId: safeWarehouseId } : {}),
      ...(safeProductId ? { productId: safeProductId } : {})
    }),
    RawMaterialLedger.countDocuments(safeWarehouseId ? { warehouseId: safeWarehouseId } : {})
  ]);

  const finished = facetSummary(inventoryResult, safeLimit);
  const raw = facetSummary(rawResult, safeLimit);

  const challanFilter = {
    status: 'finalized',
    ...(safeWarehouseId ? { warehouseId: safeWarehouseId } : {})
  };
  const [checkedFinalizedChallans, finalized] = await Promise.all([
    Challan.countDocuments(challanFilter),
    Challan.find(challanFilter)
      .select('challanNo inventoryPostedAt')
      .sort({ _id: 1 })
      .limit(safeLimit + 1)
      .lean()
  ]);
  const references = finalized.length
    ? await StockLedger.distinct('reference', {
      ...(safeWarehouseId ? { warehouseId: safeWarehouseId } : {}),
      ...(safeProductId ? { productId: safeProductId } : {}),
      reference: { $in: finalized.map((challan) => challan.challanNo) }
    })
    : [];
  const referenceSet = new Set(references);
  const orphanPostedChallans = finalized
    .filter((challan) => !referenceSet.has(challan.challanNo))
    .slice(0, safeLimit);

  const challansTruncated = checkedFinalizedChallans > safeLimit;
  const truncated = finished.truncated || raw.truncated || challansTruncated;
  const complete = !truncated;
  const hasDiscrepancies = finished.discrepancyCount > 0 ||
    raw.discrepancyCount > 0 || orphanPostedChallans.length > 0;

  return {
    ok: complete && !hasDiscrepancies,
    complete,
    truncated,
    discrepancies: finished.discrepancies,
    rawMaterialDiscrepancies: raw.discrepancies,
    orphanPostedChallans,
    checkedInventorySlots: finished.slotCount,
    checkedLedgerRows,
    checkedRawMaterialLedgerRows,
    checkedRawMaterialLots: raw.slotCount,
    checkedFinalizedChallans,
    discrepancyCounts: {
      inventory: finished.discrepancyCount,
      rawMaterials: raw.discrepancyCount,
      orphanPostedChallans: challansTruncated ? null : orphanPostedChallans.length
    }
  };
}

module.exports = {
  reconcileInventory,
  finishedGoodsPipeline,
  rawMaterialPipeline,
  facetSummary,
  toOptionalObjectId
};
