import { Router } from 'express';
import { z } from 'zod';
import {
  Product,
  Warehouse,
  Supplier,
  Customer,
  Machine,
  Operator,
  PurchaseOrder,
  GoodsReceipt,
  SalesOrder,
  JobWorkOrder,
  ProductionBatch,
  ProductionRecord,
  SetupExecution,
  SetupRework,
  SetupTransfer,
  Inspection,
  MaterialLot,
  Drawing,
  Dispatch,
  ProcessRouting,
  QCTemplate,
  MaterialRequisition,
  MaterialIndent,
  MaterialIssue,
  ManufacturingBOM,
  ManufacturingWorkOrder,
  JobWorkScrap,
  AuditLog,
} from '../models/index.js';
import { permit } from '../middleware/auth.js';
import { asyncRoute, bad } from '../lib/errors.js';
import { owned, moveStock, transaction, validId } from '../lib/operations.js';
import { syncPurchaseToToolroom } from '../lib/toolSync.js';
import { roundMoney } from '../lib/accounting.js';
import { cached } from '../lib/cache.js';
import { nextSequence } from '../lib/sequence.js';
import { enrichRecords } from '../lib/enrich.js';
import { computeShiftHours, normalizeTimeHHMM, ensureEmployeeForOperator, syncAttendanceFromProduction } from '../lib/peopleSync.js';

const router = Router();
const org = (req) => req.user.organizationId;
const id = z.string().refine(validId, 'Invalid ID');
const text = z.string().trim().min(1).max(160);
const positive = z.number().int().positive();
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};
const audit = (req, action, entityType, entityId, before, after) =>
  AuditLog.create({
    organizationId: org(req),
    actorId: req.user.id,
    action,
    entityType,
    entityId,
    before: before || null,
    after: after || null,
  }).catch(() => {});

const prodRoles = ['owner', 'admin', 'production_user'];
const storeRoles = ['owner', 'admin', 'store_user'];
const qualityRoles = ['owner', 'admin', 'quality_manager', 'qc_inspector'];
const financeRoles = ['owner', 'admin', 'finance_manager', 'accountant'];

// Helper: recalculate a ProductionBatch's totals from its records (for routed or legacy batches)
async function recomputeBatchTotals(organizationId, batch, session = null) {
  if (!batch) return;
  if (batch.routingId) {
    const last = await SetupExecution.findOne({ organizationId, batchId: batch._id })
      .sort({ sequence: -1 })
      .session(session || null);
    if (!last) return;
    const [sums, recoveries] = await Promise.all([
      ProductionRecord.aggregate([
        { $match: { organizationId: batch.organizationId, batchId: batch._id, setupStepId: last.setupStepId } },
        { $group: { _id: null, ok: { $sum: '$okQuantity' }, reject: { $sum: '$rejectedQuantity' }, rework: { $sum: '$reworkQuantity' } } },
      ]).session(session || null),
      SetupRework.aggregate([
        { $match: { organizationId: batch.organizationId, batchId: batch._id, setupStepId: last.setupStepId } },
        { $group: { _id: null, ok: { $sum: '$recoveredOk' }, reject: { $sum: '$rejected' } } },
      ]).session(session || null),
    ]);
    const t = sums[0] || { ok: 0, reject: 0, rework: 0 };
    const rw = recoveries[0] || { ok: 0, reject: 0 };
    const ok = Math.max(0, t.ok + rw.ok);
    const rej = Math.max(0, t.reject + rw.reject);
    const rew = Math.max(0, t.rework - rw.ok - rw.reject);
    await ProductionBatch.updateOne(
      { _id: batch._id, organizationId },
      { $set: { actualQuantityProduced: ok + rej + rew, rejectedQuantity: rej, reworkQuantity: rew } },
      { session: session || undefined },
    );
  } else {
    const sums = await ProductionRecord.aggregate([
      { $match: { organizationId: batch.organizationId, batchId: batch._id } },
      { $group: { _id: null, ok: { $sum: '$okQuantity' }, reject: { $sum: '$rejectedQuantity' }, rework: { $sum: '$reworkQuantity' } } },
    ]).session(session || null);
    const t = sums[0] || { ok: 0, reject: 0, rework: 0 };
    await ProductionBatch.updateOne(
      { _id: batch._id, organizationId },
      { $set: { actualQuantityProduced: t.ok + t.reject + t.rework, rejectedQuantity: t.reject, reworkQuantity: t.rework } },
      { session: session || undefined },
    );
  }
}

// =========================================================================
// FAST PRODUCT LOOKUP (2,000+ products, cached compact projection + category filter)
// =========================================================================
router.get('/products/lookup', asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const rawCat = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const limit = Math.min(5000, Math.max(1, Number(req.query.limit) || (q ? 50 : 2000)));
  const cacheKey = `prod:lookup:${rawCat || 'all'}`;

  if (!q && limit >= 1000) {
    const all = await cached(cacheKey, 60, organizationId, async () => {
      const filter = { organizationId, active: true };
      if (rawCat && rawCat !== 'all') {
        const cats = rawCat.split(',').map((s) => s.trim()).filter(Boolean);
        if (cats.length) filter.category = cats.length === 1 ? cats[0] : { $in: cats };
      }
      return Product.find(filter)
        .select('_id name sku unit category')
        .sort({ name: 1 })
        .limit(5000)
        .lean();
    });
    return res.json({ items: all, total: all.length });
  }

  const filter = { organizationId, active: true };
  if (rawCat && rawCat !== 'all') {
    const cats = rawCat.split(',').map((s) => s.trim()).filter(Boolean);
    if (cats.length) filter.category = cats.length === 1 ? cats[0] : { $in: cats };
  }
  if (q) {
    const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: esc, $options: 'i' } },
      { sku: { $regex: esc, $options: 'i' } },
    ];
  }
  const items = await Product.find(filter)
    .select('_id name sku unit category')
    .sort({ name: 1 })
    .limit(limit)
    .lean();
  res.json({ items, total: items.length });
}));

// =========================================================================
// GOODS RECEIPT NOTES (GRN): PO -> GRN -> Purchase Bill
// =========================================================================
router.get('/goods-receipts', permit(...storeRoles, ...financeRoles), asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  if (req.query.purchaseOrderId && validId(req.query.purchaseOrderId)) {
    filter.purchaseOrderId = req.query.purchaseOrderId;
  }
  if (req.query.status) filter.status = String(req.query.status);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const raw = await GoodsReceipt.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  const items = await enrichRecords(org(req), raw, { products: true, suppliers: true, warehouses: true });
  const poIds = [...new Set(raw.map((r) => r.purchaseOrderId).filter(Boolean).map(String))];
  if (poIds.length) {
    const pos = await PurchaseOrder.find({ organizationId: org(req), _id: { $in: poIds } })
      .select('_id poNumber status')
      .lean();
    const poMap = new Map(pos.map((p) => [String(p._id), p]));
    for (const item of items) {
      const po = poMap.get(String(item.purchaseOrderId));
      if (po) item.poNumber = po.poNumber || `PO-${String(po._id).slice(-6).toUpperCase()}`;
    }
  }
  res.json({ items, total: items.length });
}));

router.post('/goods-receipts', permit(...storeRoles), asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      grnNumber: z.string().trim().max(60).optional(),
      purchaseOrderId: id.optional().nullable(),
      supplierId: id.optional().nullable(),
      warehouseId: id.optional().nullable(),
      challanNumber: z.string().trim().max(80).default(''),
      receivedDate: z.string().optional(),
      notes: z.string().max(500).default(''),
      lines: z.array(z.object({
        productId: id,
        quantity: positive,
        unitCost: z.number().min(0).optional(),
      })).min(1).max(100),
    }),
    req.body,
  );

  const created = await transaction(async (session) => {
    let po = null;
    let warehouseId = d.warehouseId || null;
    let supplierId = d.supplierId || null;
    if (d.purchaseOrderId) {
      po = await owned(PurchaseOrder, d.purchaseOrderId, org(req), session);
      if (!['ordered', 'partial', 'draft'].includes(po.status)) bad('Purchase order is closed or cancelled', 422);
      if (po.status === 'draft') po.status = 'ordered';
      warehouseId = String(po.warehouseId);
      supplierId = String(po.supplierId);
    }
    if (!warehouseId) bad('Select a receiving warehouse', 400);
    await owned(Warehouse, warehouseId, org(req), session);
    if (supplierId) await owned(Supplier, supplierId, org(req), session);

    const grnLines = [];
    const seen = new Set();
    for (const line of d.lines) {
      if (seen.has(line.productId)) bad('Duplicate product in GRN', 422);
      seen.add(line.productId);
      let orderedQty = line.quantity;
      let unitCost = Number(line.unitCost ?? 0);
      if (po) {
        const poLine = po.lines.find((x) => String(x.productId) === line.productId);
        if (!poLine) bad('Product not on selected purchase order', 422);
        if (poLine.received + line.quantity > poLine.quantity) bad('Receipt exceeds ordered quantity on PO', 422);
        orderedQty = poLine.quantity;
        unitCost = line.unitCost !== undefined ? Number(line.unitCost) : Number(poLine.unitCost || 0);
        poLine.received += line.quantity;
      }
      await moveStock({
        org: org(req),
        productId: line.productId,
        warehouseId,
        delta: line.quantity,
        type: 'receipt',
        reference: po ? (po.poNumber || String(po._id)) : (d.challanNumber || 'GRN'),
        actorId: req.user.id,
        session,
      });
      await syncPurchaseToToolroom({
        organizationId: org(req),
        productId: line.productId,
        quantity: line.quantity,
        supplierId,
        reference: po ? `PO:${po.poNumber || String(po._id).slice(-6).toUpperCase()}` : `GRN:${d.challanNumber || 'DIRECT'}`,
        actorId: req.user.id,
        session,
      });
      grnLines.push({ productId: line.productId, orderedQty, quantity: line.quantity, unitCost });
    }

    if (po) {
      po.status = po.lines.every((x) => x.received >= x.quantity) ? 'received' : 'partial';
      await po.save({ session });
    }

    const grnNumber = d.grnNumber?.trim() || (await nextSequence(org(req), 'grn', 'GRN', { session }));
    const [grn] = await GoodsReceipt.create(
      [{
        organizationId: org(req),
        grnNumber,
        purchaseOrderId: po ? po._id : null,
        supplierId: supplierId || null,
        warehouseId,
        challanNumber: d.challanNumber,
        receivedDate: d.receivedDate ? new Date(d.receivedDate) : new Date(),
        lines: grnLines,
        notes: d.notes,
        status: 'received',
        actorId: req.user.id,
      }],
      { session },
    );
    return grn;
  });

  audit(req, 'create', 'GoodsReceipt', created._id, null, created.toObject());
  const [enriched] = await enrichRecords(org(req), [created], { products: true, suppliers: true, warehouses: true });
  res.status(201).json(enriched);
}));

router.delete('/goods-receipts/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  await transaction(async (session) => {
    const grn = await owned(GoodsReceipt, req.params.id, org(req), session);
    if (grn.voucherId) bad('This GRN is linked to a posted Purchase Bill. Delete or cancel the bill first.', 409);
    // Reverse stock movements safely
    for (const line of grn.lines || []) {
      await moveStock({
        org: org(req),
        productId: String(line.productId),
        warehouseId: String(grn.warehouseId),
        delta: -Math.abs(Number(line.quantity || 0)),
        type: 'adjustment',
        reference: `DEL:${grn.grnNumber}`,
        actorId: req.user.id,
        session,
      });
    }
    if (grn.purchaseOrderId) {
      const po = await PurchaseOrder.findOne({ _id: grn.purchaseOrderId, organizationId: org(req) }).session(session);
      if (po) {
        for (const line of grn.lines || []) {
          const poLine = po.lines.find((x) => String(x.productId) === String(line.productId));
          if (poLine) poLine.received = Math.max(0, poLine.received - Number(line.quantity || 0));
        }
        po.status = po.lines.every((x) => x.received >= x.quantity)
          ? 'received'
          : po.lines.some((x) => x.received > 0)
            ? 'partial'
            : 'ordered';
        await po.save({ session });
      }
    }
    await GoodsReceipt.deleteOne({ _id: grn._id, organizationId: org(req) }).session(session);
    audit(req, 'delete', 'GoodsReceipt', grn._id, grn.toObject(), null);
  });
  res.json({ ok: true });
}));

// =========================================================================
// EDIT / DELETE — MASTERS
// =========================================================================
router.delete('/products/:id', permit('owner', 'admin', ...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Product, req.params.id, org(req));
  const [hasSO, hasPO, hasBOM, hasBatch] = await Promise.all([
    SalesOrder.exists({ organizationId: org(req), productId: doc._id }),
    PurchaseOrder.exists({ organizationId: org(req), 'lines.productId': doc._id }),
    ManufacturingBOM.exists({ organizationId: org(req), productId: doc._id }),
    ProductionBatch.exists({ organizationId: org(req), productId: doc._id }),
  ]);
  if (hasSO || hasPO || hasBOM || hasBatch) {
    bad('Cannot delete product because it is used in orders, BOMs, or batches. You can edit or deactivate it instead.', 409);
  }
  await Product.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Product', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/warehouses/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({ name: text.optional(), code: text.optional(), location: z.string().max(200).optional() }), req.body);
  const before = await owned(Warehouse, req.params.id, org(req));
  const doc = await Warehouse.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'Warehouse', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/warehouses/:id', permit('owner', 'admin', ...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Warehouse, req.params.id, org(req));
  const inUse = await PurchaseOrder.exists({ organizationId: org(req), warehouseId: doc._id });
  if (inUse) bad('Cannot delete warehouse referenced by purchase orders.', 409);
  await Warehouse.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Warehouse', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/suppliers/:id', permit(...storeRoles, ...financeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    name: text.optional(),
    email: z.string().max(120).optional(),
    phone: z.string().max(30).optional(),
    gstin: z.string().max(20).optional(),
    state: z.string().max(80).optional(),
    address: z.string().max(300).optional(),
  }), req.body);
  const before = await owned(Supplier, req.params.id, org(req));
  const doc = await Supplier.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'Supplier', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/suppliers/:id', permit('owner', 'admin', ...storeRoles, ...financeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Supplier, req.params.id, org(req));
  if (await PurchaseOrder.exists({ organizationId: org(req), supplierId: doc._id })) {
    bad('Cannot delete supplier referenced by purchase orders.', 409);
  }
  await Supplier.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Supplier', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/customers/:id', permit(...storeRoles, ...financeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    name: text.optional(),
    customerCode: z.string().trim().max(40).optional(),
    email: z.string().max(120).optional(),
    phone: z.string().max(30).optional(),
    gstin: z.string().max(20).optional(),
    state: z.string().max(80).optional(),
    address: z.string().max(300).optional(),
  }), req.body);
  const before = await owned(Customer, req.params.id, org(req));
  const doc = await Customer.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'Customer', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/customers/:id', permit('owner', 'admin', ...financeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Customer, req.params.id, org(req));
  const [hasSO, hasJW] = await Promise.all([
    SalesOrder.exists({ organizationId: org(req), customerId: doc._id }),
    JobWorkOrder.exists({ organizationId: org(req), customerId: doc._id }),
  ]);
  if (hasSO || hasJW) bad('Cannot delete customer linked to sales or job work orders.', 409);
  await Customer.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Customer', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/machines/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({ name: text.optional(), code: text.optional(), location: z.string().max(200).optional(), hourlyRate: z.number().min(0).optional(), powerCostPerHour: z.number().min(0).optional() }), req.body);
  const before = await owned(Machine, req.params.id, org(req));
  const doc = await Machine.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'Machine', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/machines/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Machine, req.params.id, org(req));
  await Machine.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Machine', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/operators/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({ name: text.optional(), employeeCode: text.optional(), hourlyRate: z.number().min(0).optional(), active: z.boolean().optional() }), req.body);
  const before = await owned(Operator, req.params.id, org(req));
  const doc = await Operator.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  await ensureEmployeeForOperator({ organizationId: org(req), operator: doc }).catch(() => {});
  audit(req, 'update', 'Operator', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/operators/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Operator, req.params.id, org(req));
  await Operator.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Operator', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

// =========================================================================
// EDIT / DELETE — ORDERS (Sales Orders, Job Work Orders, Purchase Orders)
// =========================================================================
router.patch('/salesorders/:id', permit('owner', 'admin', ...storeRoles, ...financeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    orderNumber: text.optional(),
    customerId: id.optional(),
    productId: id.optional(),
    quantity: positive.optional(),
    unitPrice: z.number().min(0).optional(),
    status: z.enum(['draft', 'confirmed', 'in_production', 'completed', 'cancelled']).optional(),
  }), req.body);
  const doc = await owned(SalesOrder, req.params.id, org(req));
  const before = doc.toObject();
  if (d.customerId) await owned(Customer, d.customerId, org(req));
  if (d.productId) await owned(Product, d.productId, org(req));
  Object.assign(doc, d);
  doc.totalAmount = roundMoney(Number(doc.quantity || 0) * Number(doc.unitPrice || 0));
  await doc.save();
  audit(req, 'update', 'SalesOrder', doc._id, before, doc.toObject());
  const [enriched] = await enrichRecords(org(req), [doc], { products: true, customers: true });
  res.json(enriched);
}));

router.delete('/salesorders/:id', permit('owner', 'admin', ...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(SalesOrder, req.params.id, org(req));
  const hasDispatch = await Dispatch.exists({ organizationId: org(req), orderId: doc._id });
  if (hasDispatch) bad('Cannot delete Sales Order because Dispatches exist for it. Delete those Dispatches first.', 409);
  const hasBatch = await ProductionBatch.exists({ organizationId: org(req), orderId: doc._id, orderType: 'sales' });
  if (hasBatch) bad('Cannot delete Sales Order because Production Batches are linked to it. Delete those Batches first.', 409);
  await SalesOrder.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'SalesOrder', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/jobworkorders/:id', permit('owner', 'admin', ...storeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    orderNumber: text.optional(),
    customerId: id.optional(),
    productId: id.optional(),
    orderedQuantity: positive.optional(),
    unitPrice: z.number().min(0).optional(),
    processDescription: z.string().max(500).optional(),
    notes: z.string().max(1000).optional(),
    status: z.enum(['open', 'in_progress', 'completed', 'closed', 'cancelled']).optional(),
  }), req.body);
  const doc = await owned(JobWorkOrder, req.params.id, org(req));
  const before = doc.toObject();
  if (d.customerId) await owned(Customer, d.customerId, org(req));
  if (d.productId) await owned(Product, d.productId, org(req));
  Object.assign(doc, d);
  doc.totalAmount = roundMoney(Number(doc.orderedQuantity || 0) * Number(doc.unitPrice || 0));
  await doc.save();
  audit(req, 'update', 'JobWorkOrder', doc._id, before, doc.toObject());
  const [enriched] = await enrichRecords(org(req), [doc], { products: true, customers: true });
  res.json(enriched);
}));

router.delete('/jobworkorders/:id', permit('owner', 'admin'), asyncRoute(async (req, res) => {
  const doc = await owned(JobWorkOrder, req.params.id, org(req));
  await JobWorkOrder.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'JobWorkOrder', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/purchase-orders/:id', permit(...storeRoles, ...financeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    poNumber: z.string().trim().max(60).optional(),
    supplierId: id.optional(),
    warehouseId: id.optional(),
    notes: z.string().max(500).optional(),
    lines: z.array(z.object({ productId: id, quantity: positive, unitCost: z.number().min(0) })).min(1).max(100).optional(),
  }), req.body);
  const doc = await owned(PurchaseOrder, req.params.id, org(req));
  const before = doc.toObject();
  if (d.supplierId) await owned(Supplier, d.supplierId, org(req));
  if (d.warehouseId) await owned(Warehouse, d.warehouseId, org(req));
  if (d.poNumber !== undefined) doc.poNumber = d.poNumber;
  if (d.supplierId) doc.supplierId = d.supplierId;
  if (d.warehouseId) doc.warehouseId = d.warehouseId;
  if (d.notes !== undefined) doc.notes = d.notes;
  if (d.lines) {
    const oldReceived = new Map(doc.lines.map((l) => [String(l.productId), Number(l.received || 0)]));
    for (const l of d.lines) {
      const rec = oldReceived.get(l.productId) || 0;
      if (l.quantity < rec) bad('Cannot set ordered quantity below already received quantity', 422);
    }
    doc.lines = d.lines.map((l) => ({
      productId: l.productId,
      quantity: l.quantity,
      unitCost: l.unitCost,
      received: oldReceived.get(l.productId) || 0,
    }));
    doc.status = doc.lines.every((x) => x.received >= x.quantity)
      ? 'received'
      : doc.lines.some((x) => x.received > 0)
        ? 'partial'
        : doc.status === 'draft'
          ? 'draft'
          : 'ordered';
  }
  await doc.save();
  audit(req, 'update', 'PurchaseOrder', doc._id, before, doc.toObject());
  const [enriched] = await enrichRecords(org(req), [doc], { products: true, suppliers: true, warehouses: true });
  res.json(enriched);
}));

router.delete('/purchase-orders/:id', permit('owner', 'admin', ...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(PurchaseOrder, req.params.id, org(req));
  const hasReceived = (doc.lines || []).some((l) => Number(l.received || 0) > 0);
  if (hasReceived) bad('Cannot delete Purchase Order that has received GRNs. Delete its GRNs first.', 409);
  await PurchaseOrder.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'PurchaseOrder', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

// =========================================================================
// EDIT / DELETE — DISPATCHES
// =========================================================================
router.patch('/dispatches/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    dispatchNumber: text.optional(),
    quantity: positive.optional(),
    unitPrice: z.number().min(0).optional(),
    vehicleNumber: z.string().max(60).optional(),
    notes: z.string().max(500).optional(),
  }), req.body);
  const doc = await owned(Dispatch, req.params.id, org(req));
  const before = doc.toObject();
  Object.assign(doc, d);
  await doc.save();
  audit(req, 'update', 'Dispatch', doc._id, before, doc.toObject());
  const [enriched] = await enrichRecords(org(req), [doc], { products: true, customers: true, orders: true, batches: true });
  res.json(enriched);
}));

router.delete('/dispatches/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Dispatch, req.params.id, org(req));
  if (doc.voucherId) bad('This Dispatch is linked to a posted Sales Bill. Delete/cancel the bill first.', 409);
  await Dispatch.deleteOne({ _id: doc._id, organizationId: org(req) });
  // If parent Sales Order or Batch was auto-closed on full delivery, reopen it when dispatch is deleted.
  if (doc.orderId) {
    const order = await SalesOrder.findOne({ _id: doc.orderId, organizationId: org(req) });
    if (order && order.status === 'completed') {
      const siblingBatches = await ProductionBatch.find({ organizationId: org(req), orderId: order._id, orderType: 'sales' }).select('_id').lean();
      const sentAgg = await Dispatch.aggregate([
        { $match: { organizationId: org(req), status: { $ne: 'cancelled' }, $or: [{ orderId: order._id }, { batchId: { $in: siblingBatches.map((b) => b._id) } }] } },
        { $group: { _id: null, total: { $sum: '$quantity' } } },
      ]);
      if (Number(sentAgg[0]?.total || 0) < Number(order.quantity || 0)) {
        order.status = 'in_production';
        await order.save();
        await ManufacturingWorkOrder.updateMany({ organizationId: org(req), orderId: order._id, orderType: 'sales', status: 'completed' }, { $set: { status: 'running' } });
      }
    }
  }
  if (doc.batchId) {
    await ProductionBatch.updateOne({ _id: doc.batchId, organizationId: org(req), status: 'dispatched' }, { $set: { status: 'approved' } });
  }
  audit(req, 'delete', 'Dispatch', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

// =========================================================================
// EDIT / DELETE — PRODUCTION, QUALITY & ENGINEERING
// =========================================================================
router.delete('/productionbatches/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const doc = await owned(ProductionBatch, req.params.id, org(req));
  const [hasDisp, hasRec, hasInsp] = await Promise.all([
    Dispatch.exists({ organizationId: org(req), batchId: doc._id }),
    ProductionRecord.exists({ organizationId: org(req), batchId: doc._id }),
    Inspection.exists({ organizationId: org(req), batchId: doc._id }),
  ]);
  if (hasDisp) bad('Cannot delete batch with dispatches. Delete dispatches first.', 409);
  if (hasRec || hasInsp) bad('Cannot delete batch with production records or QC inspections. Delete those records first.', 409);
  await Promise.all([
    SetupExecution.deleteMany({ organizationId: org(req), batchId: doc._id }),
    ProductionBatch.deleteOne({ _id: doc._id, organizationId: org(req) }),
  ]);
  audit(req, 'delete', 'ProductionBatch', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/productionrecords/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    quantity: z.number().int().min(0).optional(),
    okQuantity: z.number().int().min(0).optional(),
    rejectedQuantity: z.number().int().min(0).optional(),
    reworkQuantity: z.number().int().min(0).optional(),
    recordDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    inTime: z.string().trim().optional(),
    outTime: z.string().trim().optional(),
    shift: text.optional(),
    notes: z.string().max(500).optional(),
  }), req.body);

  const updated = await transaction(async (session) => {
    const rec = await owned(ProductionRecord, req.params.id, org(req), session);
    const before = rec.toObject();
    const nextQty = d.quantity ?? rec.quantity;
    const nextOk = d.okQuantity ?? rec.okQuantity;
    const nextRej = d.rejectedQuantity ?? rec.rejectedQuantity;
    const nextRew = d.reworkQuantity ?? rec.reworkQuantity;
    if (nextOk + nextRej + nextRew !== nextQty) bad('OK + Rejected + Rework must equal total produced quantity', 422);

    const delta = nextQty - rec.quantity;
    if (rec.setupStepId && delta !== 0) {
      const exec = await SetupExecution.findOne({ organizationId: org(req), batchId: rec.batchId, setupStepId: rec.setupStepId }).session(session);
      if (exec) {
        if (exec.processedQuantity + delta > exec.receivedQuantity) bad('Updated quantity exceeds received setup input', 422);
        if (exec.processedQuantity + delta < 0) bad('Invalid setup quantity', 422);
        exec.processedQuantity += delta;
        await exec.save({ session });
      }
    }
    rec.quantity = nextQty;
    rec.okQuantity = nextOk;
    rec.rejectedQuantity = nextRej;
    rec.reworkQuantity = nextRew;
    if (d.recordDate !== undefined) rec.recordDate = d.recordDate;
    if (d.inTime !== undefined) rec.inTime = normalizeTimeHHMM(d.inTime) || rec.inTime;
    if (d.outTime !== undefined) rec.outTime = normalizeTimeHHMM(d.outTime) || rec.outTime;
    if (rec.inTime && rec.outTime) {
      const hrs = computeShiftHours(rec.inTime, rec.outTime, 8);
      rec.hoursWorked = hrs.totalHours;
      rec.overtimeHours = hrs.overtimeHours;
    }
    if (d.shift !== undefined) rec.shift = d.shift;
    if (d.notes !== undefined) rec.notes = d.notes;
    await rec.save({ session });

    const batch = await ProductionBatch.findOne({ _id: rec.batchId, organizationId: org(req) }).session(session);
    await recomputeBatchTotals(org(req), batch, session);
    audit(req, 'update', 'ProductionRecord', rec._id, before, rec.toObject());
    return rec;
  });
  if (updated.inTime && updated.outTime && updated.recordDate) {
    const syncRes = await syncAttendanceFromProduction({
      organizationId: org(req),
      operatorId: updated.operatorId,
      recordDate: updated.recordDate,
      inTime: updated.inTime,
      outTime: updated.outTime,
      shift: updated.shift,
      actorId: req.user.id,
      source: 'production_record',
    }).catch(() => null);
    if (syncRes) {
      await ProductionRecord.updateOne({ _id: updated._id }, { $set: { attendanceSynced: true, employeeId: syncRes.employee._id } });
    }
  }
  res.json(updated);
}));

router.delete('/productionrecords/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  await transaction(async (session) => {
    const rec = await owned(ProductionRecord, req.params.id, org(req), session);
    if (rec.setupStepId) {
      await SetupExecution.updateOne(
        { organizationId: org(req), batchId: rec.batchId, setupStepId: rec.setupStepId },
        { $inc: { processedQuantity: -rec.quantity } },
        { session },
      );
    }
    await ProductionRecord.deleteOne({ _id: rec._id, organizationId: org(req) }).session(session);
    const batch = await ProductionBatch.findOne({ _id: rec.batchId, organizationId: org(req) }).session(session);
    await recomputeBatchTotals(org(req), batch, session);
    audit(req, 'delete', 'ProductionRecord', rec._id, rec.toObject(), null);
  });
  res.json({ ok: true });
}));

router.delete('/inspections/:id', permit(...qualityRoles), asyncRoute(async (req, res) => {
  const doc = await owned(Inspection, req.params.id, org(req));
  if (doc.approvedAt && !['owner', 'admin'].includes(req.user.role)) {
    bad('Only owner/admin can delete an approved QC inspection report', 403);
  }
  await Inspection.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Inspection', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/materiallots/:id', permit(...storeRoles, ...qualityRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({ lotNumber: text.optional(), materialName: text.optional(), quantity: z.number().positive().optional(), qcNotes: z.string().max(1000).optional() }), req.body);
  const before = await owned(MaterialLot, req.params.id, org(req));
  const doc = await MaterialLot.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'MaterialLot', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/materiallots/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(MaterialLot, req.params.id, org(req));
  await MaterialLot.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'MaterialLot', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.delete('/drawings/:id', permit('owner', 'admin', 'quality_manager'), asyncRoute(async (req, res) => {
  const doc = await owned(Drawing, req.params.id, org(req));
  await Drawing.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'Drawing', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.delete('/processroutings/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const doc = await owned(ProcessRouting, req.params.id, org(req));
  if (doc.locked) bad('This routing is locked because a Production Batch uses it. Create a new revision instead.', 409);
  await ProcessRouting.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'ProcessRouting', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.delete('/qctemplates/:id', permit('owner', 'admin', 'quality_manager'), asyncRoute(async (req, res) => {
  const doc = await owned(QCTemplate, req.params.id, org(req));
  if (doc.locked) bad('This QC template is locked by an inspection report.', 409);
  await QCTemplate.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'QCTemplate', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

// =========================================================================
// EDIT / DELETE — PLANNING (Requisitions, Indents, Issues, BOMs, Work Orders, Scrap)
// =========================================================================
router.patch('/materialrequisitions/:id', permit(...prodRoles, ...storeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({ number: text.optional(), department: text.optional(), quantity: positive.optional(), purpose: z.string().max(500).optional(), requiredDate: z.string().optional() }), req.body);
  const before = await owned(MaterialRequisition, req.params.id, org(req));
  const doc = await MaterialRequisition.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'MaterialRequisition', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/materialrequisitions/:id', permit(...prodRoles, ...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(MaterialRequisition, req.params.id, org(req));
  if ((doc.issuedQuantity || 0) > 0) bad('Cannot delete a requisition that already has material issues.', 409);
  await MaterialRequisition.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'MaterialRequisition', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/materialindents/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({ number: text.optional(), quantity: positive.optional(), notes: z.string().max(500).optional() }), req.body);
  const before = await owned(MaterialIndent, req.params.id, org(req));
  const doc = await MaterialIndent.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'MaterialIndent', doc._id, before.toObject(), doc.toObject());
  res.json(doc);
}));

router.delete('/materialindents/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(MaterialIndent, req.params.id, org(req));
  if (doc.purchaseOrderId) bad('Cannot delete indent already converted to a Purchase Order.', 409);
  await MaterialIndent.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'MaterialIndent', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.delete('/materialissues/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  await transaction(async (session) => {
    const doc = await owned(MaterialIssue, req.params.id, org(req), session);
    await moveStock({
      org: org(req),
      productId: String(doc.productId),
      warehouseId: String(doc.warehouseId),
      delta: Math.abs(doc.quantity),
      type: 'adjustment',
      reference: `DEL-ISSUE:${doc.number}`,
      actorId: req.user.id,
      session,
    });
    if (doc.requisitionId) {
      const r = await MaterialRequisition.findOne({ _id: doc.requisitionId, organizationId: org(req) }).session(session);
      if (r) {
        r.issuedQuantity = Math.max(0, (r.issuedQuantity || 0) - doc.quantity);
        r.status = r.issuedQuantity === 0 ? 'pending' : r.issuedQuantity < r.quantity ? 'partial' : 'fulfilled';
        await r.save({ session });
      }
    }
    await MaterialIssue.deleteOne({ _id: doc._id, organizationId: org(req) }).session(session);
    audit(req, 'delete', 'MaterialIssue', doc._id, doc.toObject(), null);
  });
  res.json({ ok: true });
}));

router.delete('/manufacturingboms/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const doc = await owned(ManufacturingBOM, req.params.id, org(req));
  if (doc.locked) bad('This BOM is locked because a Work Order uses it. Create a new revision instead.', 409);
  await ManufacturingBOM.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'ManufacturingBOM', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.patch('/manufacturingworkorders/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const d = parse(z.object({
    number: text.optional(),
    quantity: positive.optional(),
    status: z.enum(['planned', 'released', 'running', 'completed', 'cancelled']).optional(),
    plannedStart: z.string().optional(),
    dueDate: z.string().optional(),
    notes: z.string().max(1000).optional(),
  }), req.body);
  const before = await owned(ManufacturingWorkOrder, req.params.id, org(req));
  const doc = await ManufacturingWorkOrder.findOneAndUpdate({ _id: before._id, organizationId: org(req) }, { $set: d }, { new: true, runValidators: true });
  audit(req, 'update', 'ManufacturingWorkOrder', doc._id, before.toObject(), doc.toObject());
  const [enriched] = await enrichRecords(org(req), [doc], { products: true, orders: true });
  res.json(enriched);
}));

router.delete('/manufacturingworkorders/:id', permit(...prodRoles), asyncRoute(async (req, res) => {
  const doc = await owned(ManufacturingWorkOrder, req.params.id, org(req));
  await ManufacturingWorkOrder.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'ManufacturingWorkOrder', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

router.delete('/jobworkscrap/:id', permit(...storeRoles), asyncRoute(async (req, res) => {
  const doc = await owned(JobWorkScrap, req.params.id, org(req));
  await JobWorkScrap.deleteOne({ _id: doc._id, organizationId: org(req) });
  audit(req, 'delete', 'JobWorkScrap', doc._id, doc.toObject(), null);
  res.json({ ok: true });
}));

export default router;
