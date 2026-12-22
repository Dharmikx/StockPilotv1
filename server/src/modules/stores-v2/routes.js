import { Router } from 'express';
import { z } from 'zod';
import {
  MaterialLot,
  Movement,
  Organization,
  Product,
  PurchaseOrder,
  Stock,
  Warehouse,
} from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { moveStock, owned, transaction, validId } from '../../lib/operations.js';
import {
  ReorderSettingV2,
  StockCountV2,
  StockItemAliasV2,
  StockLotHold,
} from './models.js';

const router = Router();
const org = (req) => req.user.organizationId;
const STORE_ROLES = ['owner', 'admin', 'store_manager', 'store_supervisor', 'store_user'];
const QC_RELEASE_ROLES = ['owner', 'admin', 'quality_manager', 'qc_inspector', 'store_manager'];
const READ_ROLES = [...STORE_ROLES, 'quality_manager', 'qc_inspector', 'production_manager', 'production_supervisor', 'purchase_manager'];
const canRead = permit(...READ_ROLES);
const canWrite = permit(...STORE_ROLES);
const canRelease = permit(...QC_RELEASE_ROLES);

const idSchema = z.string().refine(validId, 'Invalid ID');
const env = (res, data = {}, nextCursor = null, status = 200) => res.status(status).json({ ok: true, data, nextCursor, error: null });
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

router.use(
  asyncRoute(async (req, res, next) => {
    const comp = await Organization.findById(org(req)).select('featureFlags').lean();
    if (comp?.featureFlags?.storesV2 === false) {
      return res.status(403).json({ ok: false, data: null, error: 'Stores v2 module is disabled in company Settings.' });
    }
    return next();
  }),
);

// Exported pure helpers for tests
export function computeReorderPoint(avgDailyUse, leadTimeDays = 7, safetyStock = 10) {
  return Math.ceil(Math.max(0, Number(avgDailyUse || 0)) * Math.max(1, Number(leadTimeDays || 7)) + Math.max(0, Number(safetyStock || 0)));
}

export function classifyAbcAndSlowMoving(items = [], now = new Date()) {
  const sorted = [...items].sort((a, b) => Number(b.stockValue || 0) - Number(a.stockValue || 0));
  const totalValue = sorted.reduce((s, x) => s + Number(x.stockValue || 0), 0) || 1;
  let running = 0;
  return sorted.map((item) => {
    running += Number(item.stockValue || 0);
    const cumPct = (running / totalValue) * 100;
    const abcClass = cumPct <= 70 ? 'A' : cumPct <= 90 ? 'B' : 'C';
    const lastMoved = item.lastMovedAt ? new Date(item.lastMovedAt) : null;
    const daysSinceMove = lastMoved ? Math.floor((now.getTime() - lastMoved.getTime()) / (24 * 60 * 60 * 1000)) : 999;
    const movementClass = daysSinceMove >= 180 ? 'dead_180d' : daysSinceMove >= 90 ? 'slow_90d' : 'active';
    return { ...item, abcClass, daysSinceMove, movementClass };
  });
}

// S1: Stock Summary with on-hand, held-by-IQC, available, & dynamic reorder
router.get('/summary', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [stocks, holds, products, settings, outMoves] = await Promise.all([
    Stock.find({ organizationId }).populate('warehouseId', 'name code').lean(),
    StockLotHold.find({ organizationId, holdStatus: 'on_hold' }).lean(),
    Product.find({ organizationId }).select('name sku category unit reorderLevel unitPrice costPrice').lean(),
    ReorderSettingV2.find({ organizationId }).lean(),
    Movement.aggregate([
      { $match: { organizationId, delta: { $lt: 0 }, createdAt: { $gte: since30d } } },
      { $group: { _id: '$productId', totalOut: { $sum: { $abs: '$delta' } }, lastMovedAt: { $max: '$createdAt' } } },
    ]),
  ]);

  const onHandMap = new Map();
  for (const s of stocks) {
    const pid = String(s.productId);
    onHandMap.set(pid, (onHandMap.get(pid) || 0) + Number(s.quantity || 0));
  }
  const heldMap = new Map();
  for (const h of holds) {
    const pid = String(h.productId);
    heldMap.set(pid, (heldMap.get(pid) || 0) + Number(h.qty || 0));
  }
  const settingMap = new Map(settings.map((x) => [String(x.productId), x]));
  const moveMap = new Map(outMoves.map((x) => [String(x._id), x]));

  const rows = products.map((p) => {
    const pid = String(p._id);
    const onHand = onHandMap.get(pid) || 0;
    const heldQty = heldMap.get(pid) || 0;
    const available = Math.max(0, onHand - heldQty);
    const m = moveMap.get(pid);
    const avgDailyUse = Number(((m?.totalOut || 0) / 30).toFixed(2));
    const st = settingMap.get(pid);
    const reorderPoint = st
      ? computeReorderPoint(avgDailyUse, st.leadTimeDays, st.safetyStock)
      : Number(p.reorderLevel || 0);
    const unitCost = Number(p.costPrice || p.unitPrice || 0);
    const stockValue = Math.round(onHand * unitCost * 100) / 100;
    return {
      productId: p._id,
      name: p.name,
      sku: p.sku,
      category: p.category,
      unit: p.unit,
      onHand,
      heldQty,
      available,
      avgDailyUse,
      reorderPoint,
      belowReorder: available <= reorderPoint && reorderPoint > 0,
      stockValue,
      lastMovedAt: m?.lastMovedAt || null,
    };
  });

  const classified = classifyAbcAndSlowMoving(rows);
  return env(res, {
    items: classified,
    holdsCount: holds.length,
    belowReorderCount: classified.filter((x) => x.belowReorder).length,
    slowOrDeadCount: classified.filter((x) => x.movementClass !== 'active').length,
  });
}));

// S2: Material Inward Hold-on-Arrival & QC Release
router.get('/holds', canRead, asyncRoute(async (req, res) => {
  const holds = await StockLotHold.find({ organizationId: org(req) })
    .populate('productId', 'name sku unit')
    .populate('warehouseId', 'name code')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return env(res, holds);
}));

router.post('/holds', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      productId: idSchema,
      warehouseId: idSchema,
      lotNo: z.string().trim().min(1).max(60),
      qty: z.number().positive(),
      reason: z.string().trim().max(240).optional().default('Awaiting IQC pass'),
      requestId: z.string().trim().min(3).max(80),
    }),
    req.body,
  );
  const existing = await StockLotHold.findOne({ organizationId: org(req), requestId: d.requestId }).lean();
  if (existing) return env(res, existing);

  let created = null;
  await transaction(async (session) => {
    await moveStock({
      org: org(req),
      productId: d.productId,
      warehouseId: d.warehouseId,
      delta: d.qty,
      type: 'in',
      reference: `GRN-HOLD:${d.lotNo}`,
      actorId: req.user.id,
      session,
    });
    const [hold] = await StockLotHold.create(
      [{ organizationId: org(req), ...d, holdStatus: 'on_hold' }],
      { session },
    );
    created = hold;
  });
  return env(res, created, null, 201);
}));

router.patch('/holds/:id/release', canRelease, asyncRoute(async (req, res) => {
  const d = parse(z.object({ action: z.enum(['release', 'reject']).default('release') }), req.body);
  const hold = await owned(StockLotHold, req.params.id, org(req));
  if (hold.holdStatus !== 'on_hold') bad(`Hold already ${hold.holdStatus}`);

  await transaction(async (session) => {
    if (d.action === 'reject') {
      await moveStock({
        org: org(req),
        productId: hold.productId,
        warehouseId: hold.warehouseId,
        delta: -Math.abs(hold.qty),
        type: 'out',
        reference: `IQC-REJECT:${hold.lotNo}`,
        actorId: req.user.id,
        session,
      });
    }
    hold.holdStatus = d.action === 'release' ? 'released' : 'rejected';
    hold.releasedBy = req.user.id;
    await hold.save({ session });
  });
  return env(res, hold);
}));

// S3/S4: Reorder Settings & Auto Draft PR from Shortages
router.put('/reorder/:productId', canWrite, asyncRoute(async (req, res) => {
  await owned(Product, req.params.productId, org(req));
  const d = parse(
    z.object({
      leadTimeDays: z.number().int().min(1).max(180),
      safetyStock: z.number().min(0),
      preferredReorderQty: z.number().positive(),
    }),
    req.body,
  );
  const doc = await ReorderSettingV2.findOneAndUpdate(
    { organizationId: org(req), productId: req.params.productId },
    { $set: { ...d, organizationId: org(req), productId: req.params.productId } },
    { upsert: true, new: true },
  );
  return env(res, doc);
}));

router.post('/shortage-pr', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      productId: idSchema,
      supplierId: idSchema,
      warehouseId: idSchema,
      qty: z.number().positive(),
      unitCost: z.number().min(0).default(0),
    }),
    req.body,
  );
  await owned(Product, d.productId, org(req));
  const orderNumber = `PR-V2-${Date.now().toString(36).toUpperCase()}`;
  const po = await PurchaseOrder.create({
    organizationId: org(req),
    orderNumber,
    supplierId: d.supplierId,
    warehouseId: d.warehouseId,
    status: 'ordered',
    notes: 'Auto-created from Stores v2 Reorder Shortage',
    items: [{ productId: d.productId, quantity: d.qty, unitCost: d.unitCost }],
  });
  return env(res, po, null, 201);
}));

// S6: Mobile Physical Stock Count with Variance Approval
router.get('/counts', canRead, asyncRoute(async (req, res) => {
  const list = await StockCountV2.find({ organizationId: org(req) })
    .populate('warehouseId', 'name code')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return env(res, list);
}));

router.post('/counts', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      warehouseId: idSchema,
      lines: z.array(z.object({ productId: idSchema, countedQty: z.number().min(0) })).min(1).max(200),
    }),
    req.body,
  );
  await owned(Warehouse, d.warehouseId, org(req));
  const pids = d.lines.map((l) => l.productId);
  const [products, stocks] = await Promise.all([
    Product.find({ organizationId: org(req), _id: { $in: pids } }).select('name sku').lean(),
    Stock.find({ organizationId: org(req), warehouseId: d.warehouseId, productId: { $in: pids } }).lean(),
  ]);
  const pMap = new Map(products.map((p) => [String(p._id), p]));
  const sMap = new Map(stocks.map((s) => [String(s.productId), Number(s.quantity || 0)]));

  const countLines = d.lines.map((l) => {
    const p = pMap.get(String(l.productId));
    const systemQty = sMap.get(String(l.productId)) || 0;
    return {
      productId: l.productId,
      productName: p?.name || 'Item',
      sku: p?.sku || '',
      systemQty,
      countedQty: l.countedQty,
      variance: l.countedQty - systemQty,
    };
  });

  const doc = await StockCountV2.create({
    organizationId: org(req),
    countNo: `CNT-${Date.now().toString(36).toUpperCase()}`,
    warehouseId: d.warehouseId,
    lines: countLines,
    status: 'draft',
    createdBy: req.user.id,
  });
  return env(res, doc, null, 201);
}));

router.post('/counts/:id/approve', canRelease, asyncRoute(async (req, res) => {
  const count = await owned(StockCountV2, req.params.id, org(req));
  if (count.status === 'approved') return env(res, count);

  await transaction(async (session) => {
    for (const line of count.lines) {
      if (!line.variance || line.variance === 0) continue;
      await moveStock({
        org: org(req),
        productId: line.productId,
        warehouseId: count.warehouseId,
        delta: line.variance,
        type: 'adjust',
        reference: `STOCK-COUNT:${count.countNo}`,
        actorId: req.user.id,
        session,
      });
    }
    count.status = 'approved';
    count.approvedBy = req.user.id;
    count.approvedAt = new Date();
    await count.save({ session });
  });
  return env(res, count);
}));

// S8: Supplier Alias Dictionary
router.get('/aliases', canRead, asyncRoute(async (req, res) => {
  const list = await StockItemAliasV2.find({ organizationId: org(req) })
    .populate('productId', 'name sku')
    .populate('supplierId', 'name')
    .sort({ timesConfirmed: -1 })
    .limit(100)
    .lean();
  return env(res, list);
}));

router.post('/aliases', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      supplierId: idSchema.optional().nullable(),
      supplierText: z.string().trim().min(2).max(160),
      productId: idSchema,
    }),
    req.body,
  );
  await owned(Product, d.productId, org(req));
  const cleanText = d.supplierText.toLowerCase();
  const doc = await StockItemAliasV2.findOneAndUpdate(
    { organizationId: org(req), supplierText: cleanText },
    {
      $set: { supplierId: d.supplierId || null, productId: d.productId },
      $inc: { timesConfirmed: 1 },
    },
    { upsert: true, new: true },
  );
  return env(res, doc, null, 201);
}));

export default router;
