const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const Customer = require('../../models/Customer');
const Order = require('../../models/Order');
const Invoice = require('../../models/Invoice');
const Payment = require('../../models/Payment');
const Challan = require('../../models/Challan');
const MrVisit = require('../../models/MrVisit');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const cogsService = require('../../services/cogsService');
const PaymentPromise = require('../../models/PaymentPromise');
const LostSale = require('../../models/LostSale');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { createSalesOrder } = require('../../services/salesOrderService');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

const numeric = z.union([z.number(), z.string()]);
const siSchemas = {
  repeatOrder: z.object({
    warehouseId: z.string().optional(),
    shippingAddress: z.unknown().optional(),
    customerPoNo: z.string().optional(),
    expectedDeliveryDate: z.union([z.string(), z.number()]).optional(),
    priority: z.string().optional(),
    sourceType: z.string().optional(),
    sourcePersonId: z.string().optional(),
    sourcePersonName: z.string().optional(),
  }).passthrough(),
  paymentPromiseCreate: z.object({
    customerId: z.string().optional(),
    invoiceId: z.string().nullable().optional(),
    promisedDate: z.union([z.string(), z.number()]).optional(),
    promisedAmount: numeric.optional(),
    status: z.string().optional(),
    notes: z.string().optional(),
  }).passthrough(),
  paymentPromiseUpdate: z.object({
    promisedDate: z.union([z.string(), z.number()]).optional(),
    promisedAmount: numeric.optional(),
    status: z.string().optional(),
    notes: z.string().optional(),
  }).passthrough(),
  lostSale: z.object({
    productId: z.string().optional(),
    customerId: z.string().nullable().optional(),
    requestedQty: numeric.optional(),
    reason: z.string().optional(),
    notes: z.string().optional(),
    source: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();
const money = n => Number(Number(n || 0).toFixed(2));
const isObjectIdString = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);

async function outstanding(customerId) {
  const rows = await Invoice.find({ type:'sale', customerId, isFinalized:true, status:{ $nin:['paid','cancelled','draft'] } }).select('amount nettTotal amountPaid dueDate date invoiceNo status').lean();
  return rows.map(i => ({ ...i, balance: money(Number(i.amount || i.nettTotal || 0) - Number(i.amountPaid || 0)) }));
}

function creditHealth(customer, invoices, promises) {
  const now = new Date();
  const overdue = invoices.filter(i => i.balance > 0 && new Date(i.dueDate || i.date || now) < now);
  const overdueValue = money(overdue.reduce((s,i)=>s+i.balance,0));
  const missed = promises.filter(p => p.status === 'missed').length;
  const limit = Number(customer.creditLimit || 0);
  const total = money(invoices.reduce((s,i)=>s+i.balance,0));
  const util = limit > 0 ? total / limit : 0;
  let label='GOOD', score=90;
  if (overdueValue > 0) score -= 20;
  if (overdueValue > Math.max(25000, limit * .25)) score -= 25;
  if (missed) score -= Math.min(30, missed * 10);
  if (util > .9) score -= 20;
  if (score < 50) label='RISK'; else if (score < 75) label='WATCH';
  return { label, score: Math.max(0,score), totalOutstanding:total, overdueValue, creditLimit:limit, availableCredit: limit > 0 ? Math.max(0,money(limit-total)) : null, utilizationPercent: limit > 0 ? money(util*100) : null, missedPromises:missed };
}

router.get('/customers/:id/360', authorize('customer:view'), async (req,res) => {
  try {
    const customer = await Customer.findById(req.params.id).lean();
    if (!customer) return res.status(404).json({code:'CUSTOMER_NOT_FOUND',error:'Customer not found'});
    const [orders, challans, invoices, payments, visits, promises, openInvoices] = await Promise.all([
      Order.find({customerId:customer._id}).sort({createdAt:-1}).limit(20).lean(),
      Challan.find({partyName:customer.name}).sort({createdAt:-1}).limit(20).lean(),
      Invoice.find({type:'sale',$or:[{customerId:customer._id},{customerName:customer.name}]}).sort({date:-1}).limit(20).lean(),
      Payment.find({type:'receive',$or:[{partyId:customer._id},{partyName:customer.name}]}).sort({date:-1,createdAt:-1}).limit(20).lean(),
      MrVisit.find({$or:[{customerId:customer._id},{doctorName:customer.name}]}).sort({date:-1}).limit(20).lean(),
      PaymentPromise.find({customerId:customer._id}).sort({promisedDate:-1}).limit(20).lean(),
      outstanding(customer._id)
    ]);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);
    const monthSales = money(invoices.filter(i=>new Date(i.date||i.createdAt)>=monthStart).reduce((s,i)=>s+Number(i.amount||i.nettTotal||0),0));
    const latest = [
      ...orders.map(x=>({type:'order',date:x.createdAt,label:x.orderNo||'Order',amount:x.totalAmount,status:x.status})),
      ...challans.map(x=>({type:'challan',date:x.createdAt,label:x.challanNo||'Challan',amount:x.nettTotal,status:x.status})),
      ...invoices.map(x=>({type:'invoice',date:x.date||x.createdAt,label:x.invoiceNo||'Invoice',amount:x.amount||x.nettTotal,status:x.status})),
      ...payments.map(x=>({type:'payment',date:x.date||x.createdAt,label:'Payment',amount:x.amount,status:x.paymentMethod||x.mode}))
    ].sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,30);
    res.json({customer,summary:{monthSales,lastSale:invoices[0]?.date||null,openOrders:orders.filter(o=>!['fulfilled','delivered','cancelled'].includes(o.status)).length,creditHealth:creditHealth(customer,openInvoices,promises)},orders,challans,invoices,payments,visits,promises,activity:latest});
  } catch(e){sendInternalError(e, req, res);}
});

router.post('/orders/:id/repeat', authorize('order:create'), idempotency, validate(siSchemas.repeatOrder), async (req,res) => {
  try {
    const prior = await Order.findById(req.params.id).lean();
    if (!prior) return res.status(404).json({code:'ORDER_NOT_FOUND',error:'Order not found'});
    if (!prior.customerId) return res.status(409).json({code:'CUSTOMER_LINK_REQUIRED',error:'The source order is not linked to a CRM customer and cannot be repeated safely.'});
    const result = await createSalesOrder({
      customerId: prior.customerId,
      warehouseId: req.body.warehouseId || prior.warehouseId || null,
      shippingAddress: req.body.shippingAddress || prior.shippingAddress,
      billingAddress: prior.billingAddress,
      customerPoNo: req.body.customerPoNo || '',
      expectedDeliveryDate: req.body.expectedDeliveryDate || null,
      priority: req.body.priority || prior.priority || 'normal',
      items: (prior.items || []).map(item => ({ productId: item.productId, qty: Number(item.qty || 0) })),
      sourceType: req.body.sourceType || 'existing_customer',
      sourcePersonId: req.body.sourcePersonId || null,
      sourcePersonName: req.body.sourcePersonName || '',
      notes: `Repeated from ${prior.orderNo || prior._id}. ${req.body.notes || ''}`.trim(),
      orderChannel: 'crm',
    });
    res.status(result.approvalRequired ? 202 : 201).json(result);
  } catch(e){respondWithError(res, e, req, { message: 'Unable to complete the sales intelligence request', code: 'REPEAT_ORDER_FAILED' });}
});

router.get('/collections', authorize('payment:view'), async(req,res)=>{
  try{
    const invoices=await Invoice.find({type:'sale',isFinalized:true,status:{$nin:['paid','cancelled','draft']}}).sort({dueDate:1,date:1}).lean();
    const now=new Date(); const buckets={dueToday:0,days1to30:0,days31to60:0,days60plus:0};
    const rows=invoices.map(i=>{const balance=money(Number(i.amount||i.nettTotal||0)-Number(i.amountPaid||0)); const due=new Date(i.dueDate||i.date||now); const days=Math.floor((now-due)/(86400000)); if(Math.abs(days)<=0)buckets.dueToday+=balance; else if(days<=30)buckets.days1to30+=balance; else if(days<=60)buckets.days31to60+=balance; else buckets.days60plus+=balance; return {...i,balance,daysOverdue:Math.max(0,days)};});
    const promises=await PaymentPromise.find({status:'pending'}).sort({promisedDate:1}).lean();
    const overduePromises=[]; for(const p of promises){ if(new Date(p.promisedDate)<now){ await PaymentPromise.updateOne({_id:p._id,status:'pending'},{$set:{status:'missed'}}); overduePromises.push({...p,status:'missed'}); } }
    res.json({buckets:Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,money(v)])),rows,promises:[...promises.filter(p=>new Date(p.promisedDate)>=now),...overduePromises]});
  }catch(e){sendInternalError(e, req, res);}
});

router.post('/payment-promises', authorize('payment:create'), idempotency, validate(siSchemas.paymentPromiseCreate), async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const customerId = body.customerId;
    if (typeof customerId !== 'string' || !/^[a-f0-9]{24}$/i.test(customerId)) {
      return res.status(400).json({ error: 'A valid customerId is required' });
    }
    const customer = await Customer.findOne({ _id: new mongoose.Types.ObjectId(customerId) }).select('name').lean();
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const invoiceId = body.invoiceId == null ? null : body.invoiceId;
    const assignedMrId = body.assignedMrId == null ? null : body.assignedMrId;
    if (invoiceId !== null && (typeof invoiceId !== 'string' || !/^[a-f0-9]{24}$/i.test(invoiceId))) {
      return res.status(400).json({ error: 'A valid invoiceId is required' });
    }
    if (assignedMrId !== null && (typeof assignedMrId !== 'string' || !/^[a-f0-9]{24}$/i.test(assignedMrId))) {
      return res.status(400).json({ error: 'A valid assignedMrId is required' });
    }
    if (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount < 0) {
      return res.status(400).json({ error: 'amount must be a non-negative number' });
    }
    const promisedDate = new Date(body.promisedDate);
    if (Number.isNaN(promisedDate.getTime())) {
      return res.status(400).json({ error: 'A valid promisedDate is required' });
    }
    for (const [field, max] of [['invoiceNo', 64], ['assignedMrName', 160], ['notes', 2000]]) {
      if (body[field] !== undefined && (typeof body[field] !== 'string' || body[field].length > max)) {
        return res.status(400).json({ error: field + ' must be a string of at most ' + max + ' characters' });
      }
    }
    const promise = await PaymentPromise.create({
      customerId: new mongoose.Types.ObjectId(customerId),
      customerName: customer.name,
      invoiceId: invoiceId === null ? null : new mongoose.Types.ObjectId(invoiceId),
      invoiceNo: body.invoiceNo === undefined ? '' : body.invoiceNo,
      amount: body.amount,
      promisedDate,
      assignedMrId: assignedMrId === null ? null : new mongoose.Types.ObjectId(assignedMrId),
      assignedMrName: body.assignedMrName === undefined ? '' : body.assignedMrName,
      notes: body.notes === undefined ? '' : body.notes,
      createdBy: req.user?.name || req.user?.email || '',
    });
    res.status(201).json(promise);
  } catch (error) {
    respondWithError(res, error, req, { message: 'Unable to complete the sales intelligence request' });
  }
});
router.patch('/payment-promises/:id', authorize('payment:create'), idempotency, validate(siSchemas.paymentPromiseUpdate), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-f0-9]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'A valid payment promise id is required' });
    }
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const update = {};
    const allowedStatuses = ['pending', 'kept', 'missed', 'cancelled'];
    if (body.promisedDate !== undefined) {
      const promisedDate = new Date(body.promisedDate);
      if (Number.isNaN(promisedDate.getTime())) return res.status(400).json({ error: 'A valid promisedDate is required' });
      update.promisedDate = promisedDate;
    }
    if (body.amount !== undefined) {
      if (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount < 0) {
        return res.status(400).json({ error: 'amount must be a non-negative number' });
      }
      update.amount = body.amount;
    }
    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !allowedStatuses.includes(body.status)) {
        return res.status(400).json({ error: 'A valid payment promise status is required' });
      }
      update.status = body.status;
      if (['kept', 'missed', 'cancelled'].includes(body.status)) update.resolvedAt = new Date();
    }
    if (body.assignedMrId !== undefined) {
      if (body.assignedMrId !== null &&
          (typeof body.assignedMrId !== 'string' || !/^[a-f0-9]{24}$/i.test(body.assignedMrId))) {
        return res.status(400).json({ error: 'A valid assignedMrId is required' });
      }
      update.assignedMrId = body.assignedMrId === null ? null : new mongoose.Types.ObjectId(body.assignedMrId);
    }
    for (const [field, max] of [['assignedMrName', 160], ['notes', 2000]]) {
      if (body[field] !== undefined) {
        if (typeof body[field] !== 'string' || body[field].length > max) {
          return res.status(400).json({ error: field + ' must be a string of at most ' + max + ' characters' });
        }
        update[field] = body[field];
      }
    }
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No supported payment promise fields supplied' });
    const promiseId = new mongoose.Types.ObjectId(req.params.id);
    const promise = await PaymentPromise.findOneAndUpdate(
      { _id: promiseId },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );
    if (!promise) return res.status(404).json({ error: 'Payment promise not found' });
    res.json(promise);
  } catch (error) {
    respondWithError(res, error, req, { message: 'Unable to complete the sales intelligence request' });
  }
});

router.post('/lost-sales', authorize('customer:create'), idempotency, validate(siSchemas.lostSale), async (req, res) => {
  try {
    const { productId, customerId, requestedQty, reason, notes, source } = req.body || {};
    if (!isObjectIdString(productId)) return res.status(400).json({ error: 'A valid productId is required' });
    if (customerId != null && !isObjectIdString(customerId)) return res.status(400).json({ error: 'A valid customerId is required' });
    const quantity = Number(requestedQty);
    if (!Number.isFinite(quantity) || quantity < 0) return res.status(400).json({ error: 'requestedQty must be a non-negative number' });
    const allowedReasons = ['out_of_stock', 'price', 'competitor', 'delivery_time', 'customer_cancelled', 'other'];
    if (!allowedReasons.includes(reason)) return res.status(400).json({ error: 'A valid lost-sale reason is required' });

    const product = await Product.findOne({ _id: new mongoose.Types.ObjectId(productId) }).select('name price').lean();
    if (!product) return res.status(404).json({ error: 'Product not found' });
    const customer = customerId ? await Customer.findOne({ _id: new mongoose.Types.ObjectId(customerId) }).select('name').lean() : null;
    if (customerId && !customer) return res.status(404).json({ error: 'Customer not found' });

    const allowedSources = ['sales', 'mr', 'website', 'phone', 'other'];
    const doc = await LostSale.create({
      productId: product._id,
      productName: product.name,
      customerId: customer?._id || null,
      customerName: customer?.name || '',
      requestedQty: quantity,
      estimatedValue: money(quantity * Number(product.price || 0)),
      reason,
      notes: typeof notes === 'string' ? notes.slice(0, 2000) : '',
      source: allowedSources.includes(source) ? source : 'sales',
    });
    res.status(201).json(doc);
  } catch (error) {
    respondWithError(res, error, req, { message: 'Unable to complete the sales intelligence request' });
  }
});
router.get('/lost-sales', authorize('customer:view'), async(req,res)=>{
  try {
    const from = req.query.from === undefined
      ? new Date(new Date().getFullYear(), new Date().getMonth(), 1)
      : new Date(String(req.query.from));
    if (Number.isNaN(from.getTime())) return res.status(400).json({ error: 'A valid from date is required' });
    const rows = await LostSale.find({ occurredAt: { $gte: from } }).sort({ occurredAt: -1 }).lean();const byReason={},byProduct={};for(const r of rows){byReason[r.reason]=money((byReason[r.reason]||0)+Number(r.estimatedValue||0));byProduct[r.productName]=money((byProduct[r.productName]||0)+Number(r.estimatedValue||0));}res.json({totalLostValue:money(rows.reduce((s,r)=>s+Number(r.estimatedValue||0),0)),rows,byReason,byProduct});}catch(e){sendInternalError(e, req, res);}});

router.get('/action-center', authorize('customer:view'), async(req,res)=>{
  try{
    const now=new Date(), dormantCutoff=new Date(now.getTime()-45*86400000);
    const [partialOrders,pendingApprovals,promises,customers] = await Promise.all([
      Order.find({status:'partially_fulfilled'}).sort({updatedAt:1}).limit(25).lean(),
      Order.find({approvalStatus:'pending_approval'}).sort({createdAt:1}).limit(25).lean(),
      PaymentPromise.find({status:{$in:['pending','missed']}}).sort({promisedDate:1}).limit(50).lean(),
      Customer.find({}).select('name company phone').lean()
    ]);
    const recentOrders=await Order.find({createdAt:{$gte:dormantCutoff}}).select('customerId').lean(); const active=new Set(recentOrders.map(o=>String(o.customerId)).filter(Boolean));
    const dormant=customers.filter(c=>!active.has(String(c._id))).slice(0,25);
    const overdueInvoices=(await Invoice.find({type:'sale',isFinalized:true,status:{$nin:['paid','cancelled','draft']}}).sort({dueDate:1}).limit(100).lean()).map(i=>({...i,balance:money(Number(i.amount||i.nettTotal||0)-Number(i.amountPaid||0))})).filter(i=>i.balance>0&&new Date(i.dueDate||i.date)<now).slice(0,30);
    res.json({counts:{partialOrders:partialOrders.length,pendingApprovals:pendingApprovals.length,paymentPromises:promises.length,dormantCustomers:dormant.length,overdueInvoices:overdueInvoices.length},partialOrders,pendingApprovals,promises,dormantCustomers:dormant,overdueInvoices});
  }catch(e){sendInternalError(e, req, res);}
});

router.get('/margin-report', authorize('customer:view'), async(req,res)=>{
  try{
    const rawLimit = req.query.limit === undefined ? '100' : String(req.query.limit);
    if (!/^(?:[1-9]\d{0,2}|1000)$/.test(rawLimit)) {
      return res.status(400).json({ error: 'limit must be an integer between 1 and 1000' });
    }
    const limit = Number(rawLimit);
    const orders=await Order.find({status:{$nin:['draft','cancelled']}}).sort({createdAt:-1}).limit(limit).lean(); const productIds=[...new Set(orders.flatMap(o=>(o.items||[]).map(i=>String(i.productId))))];
    const entries=await InventoryEntry.find({productId:{$in:productIds}}).limit(2000).lean();
    // One costing definition: the lot cost the ledger uses, and no invented cost for a
    // lot whose rate basis is missing. An uncosted line is counted, not priced at zero.
    const unitCostMinor=cogsService.productCostIndex(entries);
    const rows=[]; for(const o of orders){let revenue=0,cogs=0,uncostedLines=0;for(const i of o.items||[]){const q=Number(i.qty||0),r=Number(i.price||0),c=unitCostMinor.get(String(i.productId));revenue+=q*r;if(c==null){uncostedLines+=1;continue;}cogs+=q*(c/100);}const margin=money(revenue-cogs);rows.push({orderId:o._id,orderNo:o.orderNo,customer:o.name,revenue:money(revenue),estimatedCogs:money(cogs),margin,marginPercent:revenue?money(margin/revenue*100):0,costBasis:'lot',uncostedLines});} res.json(rows);
  }catch(e){sendInternalError(e, req, res);}
});

module.exports=router;
