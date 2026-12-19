const MrSampleBag = require('../models/MrSampleBag');
const Doctor = require('../models/Doctor');
const MrVisit = require('../models/MrVisit');
const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const Warehouse = require('../models/Warehouse');
const StockLedger = require('../models/StockLedger');
const Recall = require('../models/Recall');
const MrSampleReturn = require('../models/MrSampleReturn');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const MrSampleIssuance = require('../models/MrSampleIssuance');
const BatchProduction = require('../models/BatchProduction');
const { withTransaction } = require('../utils/withTransaction');

function sampleError(code, message) { const e = new Error(message); e.code = code; return e; }

function getInventoryEntryUnitCostPerBox(entry) {
  const rate = Number(entry?.purchaseRate);
  const packing = Number(entry?.packing);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  if (entry.purchaseRateBasis === 'per_box') return rate;
  if (entry.purchaseRateBasis === 'per_piece' && Number.isFinite(packing) && packing > 0) return rate * packing;
  return null;
}

function mergeBagUnitCost({ previousQty, previousUnitCostPerBox, previousCostStatus, incomingQty, incomingUnitCostPerBox }) {
  const oldQty = Number(previousQty || 0);
  const addQty = Number(incomingQty || 0);
  const incomingCost = Number(incomingUnitCostPerBox || 0);
  if (!Number.isInteger(addQty) || addQty < 1) return { unitCostPerBox: 0, costStatus: 'missing' };
  if (oldQty <= 0) {
    return incomingCost > 0
      ? { unitCostPerBox: incomingCost, costStatus: 'verified' }
      : { unitCostPerBox: 0, costStatus: 'missing' };
  }
  if (previousCostStatus === 'verified' && Number(previousUnitCostPerBox) > 0 && incomingCost > 0) {
    return {
      unitCostPerBox: Number(((oldQty * Number(previousUnitCostPerBox) + addQty * incomingCost) / (oldQty + addQty)).toFixed(6)),
      costStatus: 'verified'
    };
  }
  return { unitCostPerBox: 0, costStatus: 'missing' };
}

function calculateWeightedSampleCost(allocations) {
  if (!Array.isArray(allocations) || allocations.length === 0 ||
      allocations.some(item => item.costStatus !== 'verified' || !Number.isFinite(Number(item.unitCostPerBox)) || Number(item.unitCostPerBox) <= 0 ||
        !Number.isInteger(Number(item.qty)) || Number(item.qty) < 1)) {
    return { unitCost: 0, costStatus: 'missing' };
  }
  const totalQty = allocations.reduce((sum, item) => sum + Number(item.qty), 0);
  if (!totalQty) return { unitCost: 0, costStatus: 'missing' };
  const totalCost = allocations.reduce((sum, item) => sum + (Number(item.qty) * Number(item.unitCostPerBox)), 0);
  return { unitCost: Number((totalCost / totalQty).toFixed(6)), costStatus: 'verified' };
}

async function recordMrSampleIssuances({ mrId, doctorId, visitId = null, date = new Date(), allocations, session }) {
  const isObjectId = value => typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value);
  if (!isObjectId(String(mrId)) || !isObjectId(String(doctorId)) ||
      (visitId !== null && !isObjectId(String(visitId))) ||
      !(date instanceof Date) || Number.isNaN(date.getTime()) ||
      !Array.isArray(allocations) || allocations.length === 0 || !session) {
    throw sampleError('INVALID_SAMPLE_ISSUANCE_COST_RECORD', 'Valid MR, doctor, optional visit, date, batch allocations and transaction are required');
  }
  const groups = new Map();
  for (const item of allocations) {
    if (!isObjectId(String(item?.productId)) || typeof item?.batchNo !== 'string' ||
        !Number.isInteger(Number(item?.qty)) || Number(item.qty) < 1) {
      throw sampleError('INVALID_SAMPLE_ISSUANCE_COST_LINE', 'Every sample cost allocation requires a valid product, batch and positive whole-unit quantity');
    }
    const productId = String(item.productId);
    if (!groups.has(productId)) groups.set(productId, []);
    groups.get(productId).push(item);
  }
  const records = [];
  for (const [productId, productAllocations] of groups) {
    const qty = productAllocations.reduce((sum, item) => sum + Number(item.qty), 0);
    const cost = calculateWeightedSampleCost(productAllocations);
    const batchAllocations = productAllocations.map(item => ({
      batchNo: item.batchNo,
      sourceInventoryEntryId: item.sourceInventoryEntryId || null,
      warehouseId: item.warehouseId || null,
      expiryDate: item.expiryDate || null,
      qty: Number(item.qty),
      unitCostPerBox: item.costStatus === 'verified' ? Number(item.unitCostPerBox) : 0,
      costStatus: item.costStatus === 'verified' ? 'verified' : 'missing'
    }));
    const [record] = await MrSampleIssuance.create([{
      mrId,
      doctorId,
      visitId,
      productId,
      qty,
      unitCost: cost.unitCost,
      costStatus: cost.costStatus,
      batchAllocations,
      date
    }], { session });
    records.push(record);
  }
  return records;
}


async function reserveDoctorMonthlySampleQuota({ doctorId, doctorName = '', visitDate, requestedQty, monthlyQuota, session }) {
  if (typeof doctorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(doctorId) ||
      !(visitDate instanceof Date) || Number.isNaN(visitDate.getTime()) ||
      !Number.isFinite(requestedQty) || requestedQty <= 0 ||
      !Number.isFinite(monthlyQuota) || monthlyQuota < 0 || !session) {
    throw sampleError('INVALID_SAMPLE_QUOTA_RESERVATION', 'Valid doctor, visit date, sample quantity, quota and transaction session are required');
  }

  if (requestedQty > monthlyQuota) {
    throw sampleError('SAMPLE_MONTHLY_QUOTA_EXCEEDED', 'The doctor monthly sample quota would be exceeded; no samples were consumed');
  }

  const periodKey = `y${visitDate.getFullYear()}${String(visitDate.getMonth() + 1).padStart(2, '0')}`;
  const usagePath = `sampleQuotaUsage.${periodKey}`;
  const doctorUsage = await Doctor.findById(doctorId).select(usagePath).session(session).lean();
  if (!doctorUsage) throw sampleError('SAMPLE_DOCTOR_NOT_FOUND', 'Doctor record not found for monthly sample quota reservation');

  const existingUsage = doctorUsage.sampleQuotaUsage?.get?.(periodKey) ?? doctorUsage.sampleQuotaUsage?.[periodKey];
  if (existingUsage === undefined || existingUsage === null) {
    const startOfMonth = new Date(visitDate.getFullYear(), visitDate.getMonth(), 1);
    const startOfNextMonth = new Date(visitDate.getFullYear(), visitDate.getMonth() + 1, 1);
    const legacyFilter = {
      date: { $gte: startOfMonth, $lt: startOfNextMonth },
      $or: [
        { doctorId: { $eq: doctorId } },
        ...(typeof doctorName === 'string' && doctorName.trim()
          ? [{ doctorName: { $eq: doctorName.trim() } }]
          : [])
      ]
    };
    const legacyVisits = await MrVisit.find(legacyFilter).select('sampleDetails').session(session).lean();
    const legacyUsedQty = legacyVisits.reduce((total, visit) =>
      total + (visit.sampleDetails || []).reduce((sum, sample) => sum + (Number(sample.qty) || 0), 0), 0);

    // Seed the usage counter once from historical visits created before this
    // counter existed. The conditional write makes concurrent first reservations
    // converge on one baseline; the transaction retries on a competing write.
    await Doctor.updateOne(
      { _id: { $eq: doctorId }, [usagePath]: { $exists: false } },
      { $set: { [usagePath]: legacyUsedQty } },
      { session, runValidators: true }
    );
  }

  const updatedDoctor = await Doctor.findOneAndUpdate(
    {
      _id: { $eq: doctorId },
      $or: [
        { [usagePath]: { $exists: false } },
        { [usagePath]: { $lte: monthlyQuota - requestedQty } }
      ]
    },
    { $inc: { [usagePath]: requestedQty } },
    { returnDocument: 'after', session, runValidators: true }
  );

  if (!updatedDoctor) {
    throw sampleError('SAMPLE_MONTHLY_QUOTA_EXCEEDED', 'The doctor monthly sample quota would be exceeded; no samples were consumed');
  }

  return {
    doctorId: updatedDoctor._id,
    month: periodKey,
    usedQty: Number(updatedDoctor.sampleQuotaUsage?.get?.(periodKey) ?? updatedDoctor.sampleQuotaUsage?.[periodKey] ?? requestedQty),
    monthlyQuota
  };
}

async function resolveSourceWarehouse(warehouseId, session) {
  if (warehouseId) {
    if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId)) throw sampleError('INVALID_WAREHOUSE_ID', 'A valid sample source warehouse identifier is required');
    const w = await Warehouse.findOne({ _id: { $eq: warehouseId } }).session(session);
    if (!w) throw sampleError('WAREHOUSE_NOT_FOUND', 'Sample source warehouse not found');
    return w;
  }
  const defaults = await Warehouse.find({ isDefault: true, type: { $ne: 'dealer_consignment' } }).session(session).limit(2);
  if (defaults.length !== 1) {
    throw sampleError('SAMPLE_WAREHOUSE_REQUIRED', 'Select a source warehouse for MR sample allocation');
  }
  return defaults[0];
}

async function issueSamplesToMr({ mrId, items, warehouseId = null, actorId = null, actorName = 'System' }) {
  if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId) ||
      !Array.isArray(items) || items.length === 0) {
    throw sampleError('INVALID_SAMPLE_ALLOCATION', 'A valid MR and at least one sample allocation line are required');
  }
  // Validate the complete request before opening a transaction or consuming any stock.
  for (const item of items) {
    const qty = Number(item?.qty);
    if (typeof item?.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(item.productId) ||
        !Number.isInteger(qty) || qty < 1 ||
        (item.batchNo !== undefined && (typeof item.batchNo !== 'string' || item.batchNo.length > 100))) {
      throw sampleError('INVALID_SAMPLE_ALLOCATION_LINE', 'Every sample allocation requires a valid product, positive whole-unit quantity and valid optional batch number');
    }
  }
  return withTransaction(async session => {
    const warehouse = await resolveSourceWarehouse(warehouseId, session);
    const sampleCutoffs = items.map(() => new Date());
    const productIds = [...new Set(items.map(item => String(item.productId).toLowerCase()))];
    const products = await Product.find({ _id: { $in: productIds } }).session(session);
    const productsById = new Map(products.map(product => [String(product._id).toLowerCase(), product]));

    // Read every requested product/batch scope once. The documents stay live in
    // memory so repeated request lines see earlier transactional stock deductions.
    const scopeByKey = new Map();
    for (const item of items) {
      const batchNo = item.batchNo ? item.batchNo : null;
      const key = `${String(item.productId).toLowerCase()}|${batchNo === null ? '*' : batchNo}`;
      if (!scopeByKey.has(key)) {
        scopeByKey.set(key, {
          productId: item.productId,
          batchNo,
          filter: {
            productId: { $eq: item.productId },
            batchNo: batchNo === null
              ? { $type: 'string', $ne: '' }
              : { $eq: batchNo }
          }
        });
      }
    }
    const earliestCutoff = sampleCutoffs.reduce((earliest, value) => value < earliest ? value : earliest);
    const entries = await InventoryEntry.find({
      warehouseId: warehouse._id,
      qcStatus: 'approved',
      marketReleased: true,
      batchNo: { $type: 'string', $ne: '' },
      qtyBoxes: { $gt: 0 },
      expiryDate: { $gte: earliestCutoff },
      $or: Array.from(scopeByKey.values(), scope => scope.filter)
    }).session(session).sort({ expiryDate: 1, createdAt: 1 });

    const entriesByProductId = new Map();
    for (const entry of entries) {
      const key = String(entry.productId?._id || entry.productId).toLowerCase();
      if (!entriesByProductId.has(key)) entriesByProductId.set(key, []);
      entriesByProductId.get(key).push(entry);
    }

    // Preload existing field bags only for source lots eligible for at least one
    // line. Exact product+batch keys avoid cross-product batch-label collisions.
    const bagPairs = new Map();
    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx];
      const productKey = String(item.productId).toLowerCase();
      const candidates = entriesByProductId.get(productKey) || [];
      for (const entry of candidates) {
        if (entry.expiryDate && new Date(entry.expiryDate) < sampleCutoffs[idx]) continue;
        if (item.batchNo && String(entry.batchNo || '') !== item.batchNo) continue;
        const batchNo = String(entry.batchNo || '');
        if (!batchNo) continue;
        const pairKey = `${productKey}|${batchNo}`;
        if (!bagPairs.has(pairKey)) {
          bagPairs.set(pairKey, {
            productId: entry.productId?._id || entry.productId,
            batchNo
          });
        }
      }
    }
    const bags = bagPairs.size
      ? await MrSampleBag.find({
          mrId: { $eq: mrId },
          $or: Array.from(bagPairs.values(), pair => ({
            productId: { $eq: pair.productId },
            batchNo: { $eq: pair.batchNo }
          }))
        }).session(session)
      : [];
    const bagsByKey = new Map(bags.map(bag => [
      `${String(bag.productId?._id || bag.productId).toLowerCase()}|${String(bag.batchNo || '')}`,
      bag
    ]));

    const results = [];
    for (let idx = 0; idx < items.length; idx += 1) {
      const requested = items[idx];
      const qty = Number(requested.qty);
      if (requested.batchNo !== undefined && (typeof requested.batchNo !== 'string' || requested.batchNo.length > 100)) {
        throw sampleError('INVALID_BATCH_NO', 'Invalid sample batch number');
      }
      const productKey = String(requested.productId).toLowerCase();
      const product = productsById.get(productKey);
      if (!product) throw sampleError('PRODUCT_NOT_FOUND', 'Sample product not found');
      const entriesForItem = (entriesByProductId.get(productKey) || []).filter(entry =>
        (!entry.expiryDate || new Date(entry.expiryDate) >= sampleCutoffs[idx]) &&
        (!requested.batchNo || String(entry.batchNo || '') === requested.batchNo)
      );
      const available = entriesForItem.reduce((sum, entry) => sum + Number(entry.qtyBoxes || 0), 0);
      if (available + 1e-9 < qty) {
        throw sampleError('INSUFFICIENT_SAMPLE_STOCK', `${product.name}: requested ${qty}, approved stock available ${available}`);
      }
      if (Number(product.stockLevel || 0) + 1e-9 < qty) {
        throw sampleError('AGGREGATE_STOCK_MISMATCH', `${product.name}: aggregate stock is lower than warehouse sample allocation`);
      }

      let remaining = qty;
      for (const entry of entriesForItem) {
        if (remaining <= 1e-9) break;
        const entryQty = Number(entry.qtyBoxes || 0);
        if (!Number.isInteger(entryQty)) {
          throw sampleError('SAMPLE_STOCK_QUANTITY_INVALID', 'Fractional warehouse sample stock must be reconciled before allocation');
        }
        const take = Math.min(remaining, entryQty);
        if (!(take > 0)) continue;
        entry.qtyBoxes = Number(entry.qtyBoxes || 0) - take;
        await entry.save({ session });
        const batchNo = entry.batchNo || '';
        const bagKey = `${productKey}|${String(batchNo)}`;
        let bag = bagsByKey.get(bagKey);
        if (!bag) {
          bag = new MrSampleBag({
            mrId,
            productId: product._id,
            batchNo,
            qty: 0,
            sourceAllocations: []
          });
          bagsByKey.set(bagKey, bag);
        }
        const previousQty = Number(bag.qty || 0);
        const sourceAllocations = Array.isArray(bag.sourceAllocations) ? bag.sourceAllocations : [];
        const lineageQty = sourceAllocations.reduce((sum, allocation) => sum + Number(allocation.qty || 0), 0);
        if (previousQty > 0 && Math.abs(lineageQty - previousQty) > 0.0001) {
          throw sampleError('MR_SAMPLE_LEGACY_LINEAGE_REQUIRED', 'Existing field-bag stock has no complete source-lot allocation; reconcile it before adding or returning more stock');
        }
        const existingSource = sourceAllocations.find(allocation => String(allocation.sourceInventoryEntryId) === String(entry._id));
        if (existingSource) existingSource.qty = Number(existingSource.qty || 0) + take;
        else sourceAllocations.push({
          sourceInventoryEntryId: entry._id,
          warehouseId: entry.warehouseId,
          batchNo,
          qty: take,
          packing: Number(entry.packing || 1),
          expiryDate: entry.expiryDate,
          mfgDate: entry.mfgDate || null,
          productionBatchId: entry.productionBatchId || null,
          manufacturingUnitId: entry.manufacturingUnitId || null,
          manufacturingUnitName: entry.manufacturingUnitName || '',
          marketReleased: entry.marketReleased === true,
          purchaseRate: Number(entry.purchaseRate || 0),
          purchaseRateBasis: entry.purchaseRateBasis || 'unknown',
          unitCostPerBox: getInventoryEntryUnitCostPerBox(entry) || 0,
          costStatus: getInventoryEntryUnitCostPerBox(entry) ? 'verified' : 'missing'
        });
        bag.sourceAllocations = sourceAllocations;
        const incomingUnitCost = getInventoryEntryUnitCostPerBox(entry);
        const mergedCost = calculateWeightedSampleCost(sourceAllocations.map(allocation => ({
          qty: Number(allocation.qty),
          unitCostPerBox: Number(allocation.unitCostPerBox || 0),
          costStatus: allocation.costStatus === 'verified' ? 'verified' : 'missing'
        })));
        bag.unitCostPerBox = mergedCost.unitCost;
        bag.costStatus = mergedCost.costStatus;
        bag.qty = previousQty + take;
        if (entry.expiryDate && (!bag.expiryDate || new Date(entry.expiryDate) < new Date(bag.expiryDate))) bag.expiryDate = entry.expiryDate;
        bag.allocatedBy = actorId || null;
        bag.allocatedAt = new Date();
        await bag.save({ session });
        await StockLedger.create([{
          productId: product._id, warehouseId: warehouse._id, warehouseName: warehouse.name,
          type: 'OUT', qtyBoxes: -take, balanceBoxes: entry.qtyBoxes,
          reference: `MR-SAMPLE:${mrId}`, movementKey: `mr-sample:${mrId}:${product._id}:${entry._id}:${Date.now()}:${idx}`,
          note: 'Sample transfer to MR field bag', createdBy: actorName,
          packing: entry.packing || 1, batchNo,
          unitCostPerBox: incomingUnitCost || 0,
          costStatus: incomingUnitCost ? 'verified' : 'missing'
        }], { session });
        results.push(bag);
        remaining -= take;
      }
      product.stockLevel = Number(product.stockLevel || 0) - qty;
      await product.save({ session });
    }
    return { warehouse, items: results };
  });
}

async function consumeSamplesFromMr({ mrId, sampleDetails, session }) {
  if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId) ||
      !Array.isArray(sampleDetails) || sampleDetails.length === 0 || !session) {
    throw sampleError('INVALID_SAMPLE_CONSUMPTION', 'Valid MR, transaction session and at least one sample detail are required');
  }
  // Never silently skip a malformed line: the visit/issuance record must match
  // the physical stock movement exactly.
  for (const sample of sampleDetails) {
    const qty = Number(sample?.qty);
    if (typeof sample?.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(sample.productId) ||
        !Number.isInteger(qty) || qty < 1 ||
        (sample.batchNo !== undefined && (typeof sample.batchNo !== 'string' || sample.batchNo.length > 100))) {
      throw sampleError('INVALID_SAMPLE_CONSUMPTION_LINE', 'Every sample detail requires a valid product, positive whole-unit quantity and valid optional batch number');
    }
  }

  // Fetch all requested MR field-bag stock in one read. Keep each request's
  // batch scope separate so batch-specific requests cannot consume other lots.
  const sampleCutoffs = sampleDetails.map(() => new Date());
  const scopeByKey = new Map();
  for (const sample of sampleDetails) {
    const batchNo = sample.batchNo ? sample.batchNo : null;
    const key = `${sample.productId}|${batchNo === null ? '*' : batchNo}`;
    if (!scopeByKey.has(key)) {
      scopeByKey.set(key, {
        productId: sample.productId,
        batchNo,
        filter: {
          productId: { $eq: sample.productId },
          batchNo: batchNo === null
            ? { $type: 'string', $ne: '' }
            : { $eq: batchNo }
        }
      });
    }
  }
  const earliestCutoff = sampleCutoffs.reduce((earliest, value) => value < earliest ? value : earliest);
  const bagScopes = Array.from(scopeByKey.values());
  const allBags = await MrSampleBag.find({
    mrId: { $eq: mrId },
    qty: { $gt: 0 },
    expiryDate: { $gte: earliestCutoff },
    $or: bagScopes.map(scope => scope.filter)
  }).session(session).sort({ expiryDate: 1, createdAt: 1 });

  // Recall identifiers are product + batch pairs; batch labels are not unique
  // across products. Only screen batches actually eligible for this request.
  const recallPairs = new Map();
  for (const bag of allBags) {
    const batchNo = String(bag.batchNo || '');
    if (!batchNo) continue;
    const productId = String(bag.productId?._id || bag.productId);
    recallPairs.set(`${productId}|${batchNo}`, { productId, batchNo });
  }
  const recalledPairs = new Set();
  if (recallPairs.size) {
    const recalls = await Recall.find({
      $or: Array.from(recallPairs.values()).map(pair => ({
        productId: { $eq: pair.productId },
        batchNo: { $eq: pair.batchNo }
      }))
    }).select('batchNo productId').session(session).lean();
    for (const recall of recalls) {
      recalledPairs.add(`${String(recall.productId?._id || recall.productId)}|${String(recall.batchNo || '')}`);
    }
  }

  const allocations = [];
  for (let sampleIndex = 0; sampleIndex < sampleDetails.length; sampleIndex += 1) {
    const sample = sampleDetails[sampleIndex];
    const qty = Number(sample.qty);
    const cutoff = sampleCutoffs[sampleIndex];
    const bags = allBags.filter(bag => {
      const productId = String(bag.productId?._id || bag.productId);
      const batchNo = String(bag.batchNo || '');
      return productId === sample.productId &&
        new Date(bag.expiryDate) >= cutoff &&
        (sample.batchNo ? batchNo === sample.batchNo : Boolean(batchNo));
    });
    if (bags.some(bag => recalledPairs.has(`${String(bag.productId?._id || bag.productId)}|${String(bag.batchNo || '')}`))) {
      throw sampleError('RECALLED_SAMPLE_BATCH_BLOCKED', 'Recalled sample batches cannot be handed to doctors');
    }
    const available = bags.reduce((sum, bag) => sum + Number(bag.qty || 0), 0);
    if (available + 1e-9 < qty) throw sampleError('INSUFFICIENT_MR_SAMPLE_STOCK', `${sample.name || 'Sample'}: MR bag has ${available}, requested ${qty}`);

    let remaining = qty;
    for (const bag of bags) {
      if (remaining <= 1e-9) break;
      const bagQty = Number(bag.qty || 0);
      if (!Number.isInteger(bagQty)) {
        throw sampleError('MR_SAMPLE_STOCK_QUANTITY_INVALID', 'Fractional MR field-bag stock must be reconciled before doctor handover');
      }
      const take = Math.min(remaining, bagQty);
      const sourceAllocations = Array.isArray(bag.sourceAllocations) ? bag.sourceAllocations : [];
      const lineageQty = sourceAllocations.reduce((sum, allocation) => sum + Number(allocation.qty || 0), 0);
      if (Math.abs(lineageQty - bagQty) > 0.0001) {
        throw sampleError('MR_SAMPLE_LEGACY_LINEAGE_REQUIRED', 'Field-bag stock has incomplete source-lot allocation; reconcile it before doctor handover');
      }
      let sourceRemaining = take;
      const consumedSources = [];
      for (const source of sourceAllocations) {
        if (sourceRemaining <= 0) break;
        const sourceQty = Number(source.qty || 0);
        const sourceTake = Math.min(sourceQty, sourceRemaining);
        if (sourceTake <= 0) continue;
        consumedSources.push({
          productId: String(sample.productId),
          batchNo: source.batchNo || bag.batchNo || '',
          sourceInventoryEntryId: source.sourceInventoryEntryId,
          warehouseId: source.warehouseId,
          expiryDate: source.expiryDate,
          qty: sourceTake,
          unitCostPerBox: source.costStatus === 'verified' ? Number(source.unitCostPerBox) : 0,
          costStatus: source.costStatus === 'verified' ? 'verified' : 'missing'
        });
        source.qty = sourceQty - sourceTake;
        sourceRemaining -= sourceTake;
      }
      bag.sourceAllocations = sourceAllocations.filter(source => Number(source.qty || 0) > 0);
      allocations.push(...consumedSources);
      bag.qty = bagQty - take;
      const remainingCost = calculateWeightedSampleCost(bag.sourceAllocations.map(source => ({
        qty: Number(source.qty), unitCostPerBox: Number(source.unitCostPerBox || 0),
        costStatus: source.costStatus === 'verified' ? 'verified' : 'missing'
      })));
      bag.unitCostPerBox = remainingCost.unitCost;
      bag.costStatus = remainingCost.costStatus;
      await bag.save({ session });
      remaining -= take;
    }
  }
  return { mrId, allocations };
}

async function loadMrSampleBagsForReturn(mrId, items, session) {
  const uniquePairs = new Map();
  for (const item of items) {
    const productId = String(item.productId);
    const batchNo = item.batchNo.trim();
    uniquePairs.set(`${productId}|${batchNo}`, { productId, batchNo });
  }
  const pairs = [...uniquePairs.values()];
  if (!pairs.length) return new Map();
  const bags = await MrSampleBag.find({
    mrId: { $eq: mrId },
    $or: pairs.map(pair => ({
      productId: { $eq: pair.productId },
      batchNo: { $eq: pair.batchNo }
    }))
  }).session(session);
  return new Map(bags.map(bag => [
    `${String(bag.productId)}|${String(bag.batchNo || '').trim()}`,
    bag
  ]));
}

async function returnSamplesFromMr({ mrId, items, actorId, actorName, reason, returnNo, session }) {
  if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId) ||
      typeof actorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(actorId) ||
      typeof actorName !== 'string' || !actorName.trim() ||
      typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 1000 ||
      typeof returnNo !== 'string' || !returnNo.trim() ||
      !Array.isArray(items) || items.length === 0 || !session) {
    throw sampleError('INVALID_SAMPLE_RETURN', 'MR, actor, substantive reason, return number, transaction and return lines are required');
  }
  for (const item of items) {
    const qty = Number(item?.qty);
    if (typeof item?.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(item.productId) ||
        typeof item.batchNo !== 'string' || !item.batchNo.trim() || item.batchNo.length > 100 ||
        !Number.isInteger(qty) || qty < 1 ||
        !['sealed', 'damaged', 'expired', 'recalled', 'other'].includes(item.condition) ||
        (item.notes !== undefined && (typeof item.notes !== 'string' || item.notes.length > 500))) {
      throw sampleError('INVALID_SAMPLE_RETURN_LINE', 'Every return line requires a valid product, batch, positive whole-unit quantity and return condition');
    }
  }

  const persistedItems = [];
  const bagsByProductAndBatch = await loadMrSampleBagsForReturn(mrId, items, session);
  for (const item of items) {
    const updatedBag = bagsByProductAndBatch.get(`${item.productId}|${item.batchNo.trim()}`);
    if (!updatedBag || Number(updatedBag.qty || 0) < Number(item.qty)) {
      throw sampleError('MR_SAMPLE_RETURN_STOCK_CONFLICT', 'Returned quantity exceeds the available batch-specific MR field-bag balance');
    }
    const sourceAllocations = Array.isArray(updatedBag.sourceAllocations) ? updatedBag.sourceAllocations : [];
    const lineageQty = sourceAllocations.reduce((sum, allocation) => sum + Number(allocation.qty || 0), 0);
    if (Math.abs(lineageQty - Number(updatedBag.qty || 0)) > 0.0001) {
      throw sampleError('MR_SAMPLE_LEGACY_LINEAGE_REQUIRED', 'This field-bag balance has no complete source-lot lineage and cannot be returned as reusable stock');
    }
    let sourceRemaining = Number(item.qty);
    const returnedSources = [];
    for (const source of sourceAllocations) {
      if (sourceRemaining <= 0) break;
      const sourceQty = Number(source.qty || 0);
      const sourceTake = Math.min(sourceQty, sourceRemaining);
      if (sourceTake <= 0) continue;
      returnedSources.push({
        sourceInventoryEntryId: source.sourceInventoryEntryId,
        warehouseId: source.warehouseId,
        batchNo: source.batchNo,
        qty: sourceTake,
        packing: source.packing,
        expiryDate: source.expiryDate,
        mfgDate: source.mfgDate || null,
        productionBatchId: source.productionBatchId || null,
        manufacturingUnitId: source.manufacturingUnitId || null,
        manufacturingUnitName: source.manufacturingUnitName || '',
        marketReleased: source.marketReleased === true,
        unitCostPerBox: source.costStatus === 'verified' ? Number(source.unitCostPerBox || 0) : 0,
        costStatus: source.costStatus === 'verified' ? 'verified' : 'missing'
      });
      source.qty = sourceQty - sourceTake;
      sourceRemaining -= sourceTake;
    }
    if (sourceRemaining > 0) throw sampleError('MR_SAMPLE_SOURCE_ALLOCATION_MISMATCH', 'Source-lot allocations do not cover the requested return quantity');
    updatedBag.sourceAllocations = sourceAllocations.filter(source => Number(source.qty || 0) > 0);
    updatedBag.qty = Number(updatedBag.qty || 0) - Number(item.qty);
    const returnedCost = calculateWeightedSampleCost(returnedSources.map(source => ({
      qty: Number(source.qty), unitCostPerBox: Number(source.unitCostPerBox || 0),
      costStatus: source.costStatus === 'verified' ? 'verified' : 'missing'
    })));
    const returnedUnitCostPerBox = returnedCost.unitCost;
    const returnedCostStatus = returnedCost.costStatus;
    const remainingCost = calculateWeightedSampleCost(updatedBag.sourceAllocations.map(source => ({
      qty: Number(source.qty), unitCostPerBox: Number(source.unitCostPerBox || 0),
      costStatus: source.costStatus === 'verified' ? 'verified' : 'missing'
    })));
    updatedBag.unitCostPerBox = remainingCost.unitCost;
    updatedBag.costStatus = remainingCost.costStatus;
    await updatedBag.save({ session });
    persistedItems.push({
      productId: item.productId,
      batchNo: item.batchNo.trim(),
      qty: Number(item.qty),
      expiryDate: updatedBag.expiryDate || null,
      sourceAllocations: returnedSources,
      unitCostPerBox: returnedUnitCostPerBox,
      costStatus: returnedCostStatus,
      condition: item.condition,
      notes: item.notes || ''
    });
  }

  const [record] = await MrSampleReturn.create([{
    returnNo: returnNo.trim(),
    mrId,
    returnedBy: actorId,
    returnedByName: actorName.trim(),
    returnedAt: new Date(),
    reason: reason.trim(),
    status: 'quarantined',
    items: persistedItems
  }], { session });
  return record;
}


async function disposeMrSampleReturn({ returnId, actorId, actorName, witnessId, firmId, outcome = 'destroyed', method, reason, evidenceRef, session }) {
  const objectId = value => typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value);
  if (!objectId(returnId) || !objectId(actorId) || !objectId(witnessId) || !objectId(firmId) ||
      typeof actorName !== 'string' || !actorName.trim() ||
      !['destroyed', 'returned_to_warehouse'].includes(outcome) ||
      !['incineration', 'authorized_waste_contractor', 'other', 'independent_qc_reinspection'].includes(method) ||
      (outcome === 'returned_to_warehouse' && method !== 'independent_qc_reinspection') ||
      (outcome === 'destroyed' && method === 'independent_qc_reinspection') ||
      typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 1000 ||
      typeof evidenceRef !== 'string' || !evidenceRef.trim() || evidenceRef.length > 500 ||
      !session) {
    throw sampleError('INVALID_SAMPLE_RETURN_DISPOSITION', 'A valid return, quality approver, independent witness, destruction method, substantive reason, evidence reference and transaction are required');
  }
  if (actorId === witnessId) {
    throw sampleError('SAMPLE_RETURN_DISPOSITION_WITNESS_REQUIRED', 'The quality approver and destruction witness must be different people');
  }
  const current = await MrSampleReturn.findById(returnId).session(session);
  if (!current) throw sampleError('SAMPLE_RETURN_NOT_FOUND', 'MR sample return record not found');
  if (current.status !== 'quarantined') {
    throw sampleError('SAMPLE_RETURN_ALREADY_DISPOSED', 'Only quarantined MR sample returns can be disposed');
  }
  if (String(current.returnedBy) === actorId || String(current.returnedBy) === witnessId) {
    throw sampleError('SAMPLE_RETURN_MAKER_CHECKER_REQUIRED', 'The return recorder cannot approve or witness destruction of the same returned stock');
  }
  const membership = await UserFirm.findOne({ userId: { $eq: witnessId }, firmId: { $eq: firmId }, active: true }).session(session).lean();
  if (!membership) throw sampleError('SAMPLE_RETURN_WITNESS_NOT_FOUND', 'The destruction witness must be an active member of this firm');
  const witness = await User.findById(witnessId).select('name email').session(session).lean();
  if (!witness) throw sampleError('SAMPLE_RETURN_WITNESS_NOT_FOUND', 'The recorded destruction witness user no longer exists');
  if (outcome === 'returned_to_warehouse') {
    const now = new Date();
    const reentryAllocations = [];
    const sourceEntryIds = new Set();
    const productIds = new Set();
    const recallPairs = new Map();

    // Validate every stored lineage record before querying or mutating stock.
    for (let itemIndex = 0; itemIndex < (current.items || []).length; itemIndex += 1) {
      const item = current.items[itemIndex];
      if (item.condition !== 'sealed') {
        throw sampleError('SAMPLE_RETURN_REENTRY_CONDITION_BLOCKED', 'Only physically sealed sample returns may be considered for warehouse re-entry');
      }
      const allocations = Array.isArray(item.sourceAllocations) ? item.sourceAllocations : [];
      const allocatedQty = allocations.reduce((sum, allocation) => sum + Number(allocation.qty || 0), 0);
      if (!allocations.length || Math.abs(allocatedQty - Number(item.qty || 0)) > 0.0001) {
        throw sampleError('SAMPLE_RETURN_SOURCE_LINEAGE_REQUIRED', 'Warehouse re-entry requires complete original inventory-entry lineage for every returned unit');
      }
      for (let allocationIndex = 0; allocationIndex < allocations.length; allocationIndex += 1) {
        const allocation = allocations[allocationIndex];
        const qty = Number(allocation.qty);
        const expiry = allocation.expiryDate ? new Date(allocation.expiryDate) : null;
        if (!allocation.sourceInventoryEntryId || !allocation.warehouseId ||
            !Number.isInteger(qty) || qty < 1 ||
            !Number.isInteger(Number(allocation.packing)) || Number(allocation.packing) < 1 ||
            !expiry || !Number.isFinite(expiry.getTime()) || expiry <= now ||
            allocation.marketReleased !== true) {
          throw sampleError('SAMPLE_RETURN_SOURCE_LINEAGE_REQUIRED', 'Source entry, warehouse, packing, valid future expiry and original market-release evidence are required for re-entry');
        }
        const sourceEntryId = String(allocation.sourceInventoryEntryId);
        const productId = String(item.productId?._id || item.productId);
        sourceEntryIds.add(sourceEntryId);
        productIds.add(productId);
        const batchNo = String(allocation.batchNo || '');
        recallPairs.set(`${productId}|${batchNo}`, { productId, batchNo });
        reentryAllocations.push({ item, allocation, itemIndex, allocationIndex, qty, expiry, sourceEntryId, productId, batchNo });
      }
    }

    // Load each referenced document set once, retaining live Mongoose documents
    // for the transactional stock updates below.
    const [sourceEntries, products, recalls] = await Promise.all([
      InventoryEntry.find({ _id: { $in: Array.from(sourceEntryIds) } }).session(session),
      Product.find({ _id: { $in: Array.from(productIds) } }).session(session),
      recallPairs.size
        ? Recall.find({ $or: Array.from(recallPairs.values()).map(pair => ({
            productId: { $eq: pair.productId },
            batchNo: { $eq: pair.batchNo }
          })) }).session(session).lean()
        : Promise.resolve([])
    ]);
    const sourceEntriesById = new Map(sourceEntries.map(entry => [String(entry._id), entry]));
    const productsById = new Map(products.map(product => [String(product._id), product]));
    const recalledPairs = new Set(recalls.map(recall =>
      `${String(recall.productId?._id || recall.productId)}|${String(recall.batchNo || '')}`
    ));
    const batchIds = new Set();
    for (const allocation of reentryAllocations) {
      const sourceEntry = sourceEntriesById.get(allocation.sourceEntryId);
      if (sourceEntry?.productionBatchId) batchIds.add(String(sourceEntry.productionBatchId));
    }
    const batches = batchIds.size
      ? await BatchProduction.find({ _id: { $in: Array.from(batchIds) } }).session(session).select('status qcStatus releasedBy releasedAt')
      : [];
    const batchesById = new Map(batches.map(batch => [String(batch._id), batch]));

    // Preserve the original eligibility checks and sequential, transactional
    // writes. Reused documents also make repeated allocations cumulative.
    for (const allocation of reentryAllocations) {
      const { qty, expiry, sourceEntryId, productId, batchNo, allocation: sourceAllocation, itemIndex, allocationIndex } = allocation;
      const sourceEntry = sourceEntriesById.get(sourceEntryId);
      const product = productsById.get(productId);
      if (!sourceEntry || !product ||
          String(sourceEntry.productId) !== productId ||
          String(sourceEntry.warehouseId) !== String(sourceAllocation.warehouseId) ||
          String(sourceEntry.batchNo || '') !== batchNo ||
          Number(sourceEntry.packing) !== Number(sourceAllocation.packing) ||
          sourceEntry.qcStatus !== 'approved' || sourceEntry.marketReleased !== true ||
          !sourceEntry.expiryDate || new Date(sourceEntry.expiryDate) <= now ||
          new Date(sourceEntry.expiryDate).getTime() !== expiry.getTime()) {
        throw sampleError('SAMPLE_RETURN_SOURCE_LOT_NOT_ELIGIBLE', 'Original inventory lot no longer matches the recorded source evidence or is not approved and market-released');
      }
      if (recalledPairs.has(`${productId}|${batchNo}`)) {
        throw sampleError('SAMPLE_RETURN_RECALLED_LOT_BLOCKED', 'A recalled source lot cannot be returned to usable warehouse stock');
      }
      if (sourceEntry.productionBatchId) {
        const batch = batchesById.get(String(sourceEntry.productionBatchId));
        if (!batch || batch.status !== 'completed' || batch.qcStatus !== 'approved' || !batch.releasedBy || !batch.releasedAt) {
          throw sampleError('SAMPLE_RETURN_SOURCE_BATCH_NOT_RELEASED', 'Original manufacturing batch is not currently eligible for market release');
        }
      }
      sourceEntry.qtyBoxes = Number(sourceEntry.qtyBoxes || 0) + qty;
      await sourceEntry.save({ session });
      product.stockLevel = Number(product.stockLevel || 0) + qty;
      await product.save({ session });
      await StockLedger.create([{
        productId: product._id,
        warehouseId: sourceEntry.warehouseId,
        warehouseName: sourceEntry.warehouseName,
        type: 'IN',
        qtyBoxes: qty,
        balanceBoxes: sourceEntry.qtyBoxes,
        reference: current.returnNo,
        movementKey: `mr-sample-return-reentry:${returnId}:${itemIndex}:${allocationIndex}:${sourceEntry._id}`,
        note: `Independent QC re-entry of sealed MR sample return ${current.returnNo}`,
        createdBy: actorName.trim(),
        packing: sourceEntry.packing,
        batchNo: sourceEntry.batchNo || '',
        unitCostPerBox: sourceAllocation.costStatus === 'verified' ? Number(sourceAllocation.unitCostPerBox || 0) : 0,
        costStatus: sourceAllocation.costStatus === 'verified' ? 'verified' : 'missing'
      }], { session });
    }
  } else if (outcome !== 'destroyed') {
    throw sampleError('INVALID_SAMPLE_RETURN_DISPOSITION', 'Unsupported MR sample return disposition');
  }
  const filter = { _id: { $eq: returnId }, status: 'quarantined', returnedBy: { $ne: actorId } };
  if (current.updatedAt) filter.updatedAt = current.updatedAt;
  const disposed = await MrSampleReturn.findOneAndUpdate(
    filter,
    { $set: {
      status: 'disposed',
      disposition: {
        outcome,
        method,
        reason: reason.trim(),
        evidenceRef: evidenceRef.trim(),
        disposedAt: new Date(),
        disposedBy: actorId,
        disposedByName: actorName.trim(),
        witnessedBy: witness._id,
        witnessedByName: String(witness.name || witness.email || '').trim()
      }
    } },
    { returnDocument: 'after', session, runValidators: true }
  );
  if (!disposed) throw sampleError('SAMPLE_RETURN_DISPOSITION_CONFLICT', 'The return changed or was disposed by another approver; reload before retrying');
  return disposed;
}

module.exports = { issueSamplesToMr, consumeSamplesFromMr, returnSamplesFromMr, reserveDoctorMonthlySampleQuota, disposeMrSampleReturn, getInventoryEntryUnitCostPerBox, mergeBagUnitCost, calculateWeightedSampleCost, recordMrSampleIssuances, loadMrSampleBagsForReturn };
