import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Dispatch, JobWorkMovement, JobWorkOrder, Machine, ManufacturingBOM, ManufacturingWorkOrder, Operator, Organization, ProcessRouting, ProductionBatch, ProductionRecord, SalesOrder, SetupExecution, SetupRework } from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { owned, validId } from '../../lib/operations.js';
import { ProductionAIDraft, REJECTION_REASONS, WorkOrderProgress } from './models.js';
import { createBulkEntries, createEntry, listEntries, softDeleteEntry, transferBetweenSetups, updateEntry } from './services/entry.service.js';
import { recalculateWorkOrderProgress } from './services/delay.service.js';
import { getOrgRejectionBaselineAndSpikes, getWorkOrderMaterialAndFlags } from './services/material.service.js';
import { askProductionQuery, extractProductionDraft } from './services/ai.service.js';

const router = Router();
const org = (req) => req.user.organizationId;

const PROD_WRITE_ROLES = ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user'];
const PROD_READ_ROLES = [...PROD_WRITE_ROLES, 'quality_manager', 'qc_inspector', 'store_manager', 'store_supervisor', 'store_user'];
const canRead = permit(...PROD_READ_ROLES);
const canWrite = permit(...PROD_WRITE_ROLES);

const idSchema = z.string().refine(validId, 'Invalid ID');
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
});

const parse = (schema, body) => {
  const result = schema.safeParse(body);
  if (!result.success) bad(result.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return result.data;
};

const envelope = (res, data = {}, nextCursor = null, status = 200) =>
  res.status(status).json({ ok: true, data, nextCursor, error: null });

// Company-wide Production v2 feature gate (can be switched off cleanly without affecting legacy modules)
router.use(
  asyncRoute(async (req, res, next) => {
    const company = await Organization.findById(org(req)).select('featureFlags').lean();
    if (company?.featureFlags?.productionV2 === false) {
      return res.status(403).json({
        ok: false,
        data: null,
        nextCursor: null,
        error: 'Production v2 module is disabled in company Settings.',
      });
    }
    return next();
  }),
);

// Bootstrap masters for Fast Entry mobile UI (work orders + their operations + machines + operators + reasons)
router.get(
  '/context',
  canRead,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const [rawWorkOrders, machines, operators, routings, boms, batches, setups, prodRecAgg, reworkAgg, company, closedSO, closedJW, openSO, openJW, dispAgg, jwOutAgg] = await Promise.all([
      ManufacturingWorkOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } })
        .populate('productId', 'name sku unit')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Machine.find({ organizationId }).sort({ code: 1 }).lean(),
      Operator.find({ organizationId, active: true }).sort({ name: 1 }).lean(),
      ProcessRouting.find({ organizationId, active: true }).lean(),
      ManufacturingBOM.find({ organizationId, active: true }).lean(),
      ProductionBatch.find({ organizationId }).sort({ createdAt: -1 }).lean(),
      SetupExecution.find({ organizationId }).sort({ sequence: 1 }).lean(),
      ProductionRecord.aggregate([
        { $match: { organizationId, setupStepId: { $ne: null } } },
        { $group: { _id: { batchId: '$batchId', setupStepId: '$setupStepId' }, ok: { $sum: '$okQuantity' }, rejected: { $sum: '$rejectedQuantity' }, rework: { $sum: '$reworkQuantity' }, processed: { $sum: '$quantity' } } },
      ]),
      SetupRework.aggregate([
        { $match: { organizationId } },
        { $group: { _id: { batchId: '$batchId', setupStepId: '$setupStepId' }, ok: { $sum: '$recoveredOk' }, rejected: { $sum: '$rejected' } } },
      ]),
      Organization.findById(organizationId).select('featureFlags').lean(),
      SalesOrder.find({ organizationId, status: { $in: ['completed', 'cancelled'] } }).select('_id').lean(),
      JobWorkOrder.find({ organizationId, status: { $in: ['completed', 'closed', 'cancelled'] } }).select('_id').lean(),
      SalesOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } }).select('_id quantity').lean(),
      JobWorkOrder.find({ organizationId, status: { $nin: ['completed', 'closed', 'cancelled'] } }).select('_id orderedQuantity').lean(),
      Dispatch.aggregate([{ $match: { organizationId, status: { $ne: 'cancelled' } } }, { $group: { _id: { orderId: '$orderId', batchId: '$batchId' }, qty: { $sum: '$quantity' } } }]),
      JobWorkMovement.aggregate([{ $match: { organizationId, direction: 'outward' } }, { $group: { _id: '$jobWorkOrderId', qty: { $sum: '$quantity' } } }]),
    ]);
    const b2o = new Map(batches.map((b) => [String(b._id), String(b.orderId)]));
    const soSent = new Map();
    for (const d of dispAgg) {
      const oid = String(d._id.orderId || b2o.get(String(d._id.batchId)) || '');
      if (oid) soSent.set(oid, (soSent.get(oid) || 0) + Number(d.qty || 0));
    }
    const jwSent = new Map(jwOutAgg.map((m) => [String(m._id), Number(m.qty || 0)]));
    const closedOrderSet = new Set([
      ...closedSO.map((x) => String(x._id)),
      ...closedJW.map((x) => String(x._id)),
      ...openSO.filter((o) => (soSent.get(String(o._id)) || 0) >= Number(o.quantity || 0)).map((o) => String(o._id)),
      ...openJW.filter((o) => (jwSent.get(String(o._id)) || 0) >= Number(o.orderedQuantity || 0)).map((o) => String(o._id)),
    ]);
    const workOrders = rawWorkOrders.filter((w) => !w.orderId || !closedOrderSet.has(String(w.orderId)));

    const recMap = new Map(prodRecAgg.map((r) => [`${r._id.batchId}:${r._id.setupStepId}`, r]));
    const rwMap = new Map(reworkAgg.map((r) => [`${r._id.batchId}:${r._id.setupStepId}`, r]));

    const woWithOps = workOrders.map((w) => {
      const routing = routings.find((r) => String(r._id) === String(w.routingId));
      const bom = boms.find((b) => String(b._id) === String(w.bomId));
      const linkedBatch =
        (w.batchId && batches.find((b) => String(b._id) === String(w.batchId))) ||
        batches.find((b) => String(b.orderId) === String(w.orderId) && String(b.productId) === String(w.productId?._id || w.productId)) ||
        null;
      const batchRouting = linkedBatch?.routingId ? routings.find((r) => String(r._id) === String(linkedBatch.routingId)) : routing;
      const operations = batchRouting?.steps?.length
        ? batchRouting.steps.map((s, idx) => ({ operationId: s._id, operationName: s.name, sequence: idx, machineId: s.machineId || null }))
        : routing?.steps?.length
          ? routing.steps.map((s, idx) => ({ operationId: s._id, operationName: s.name, sequence: idx, machineId: s.machineId || null }))
          : (bom?.operations || []).map((op, idx) => ({ operationId: op.setupStepId || op._id, operationName: op.name, sequence: idx, machineId: op.machineId || null }));

      const batchSetups = linkedBatch ? setups.filter((s) => String(s.batchId) === String(linkedBatch._id)) : [];
      const setupProgress = batchSetups.map((s, idx) => {
        const rec = recMap.get(`${linkedBatch._id}:${s.setupStepId}`) || { ok: 0, rejected: 0, rework: 0, processed: 0 };
        const rw = rwMap.get(`${linkedBatch._id}:${s.setupStepId}`) || { ok: 0, rejected: 0 };
        const stepDef = batchRouting?.steps?.find((st) => String(st._id) === String(s.setupStepId));
        const ok = Number(rec.ok || 0) + Number(rw.ok || 0);
        const processed = Number(s.processedQuantity || rec.processed || 0);
        const waiting = Math.max(0, Number(s.receivedQuantity || 0) - processed);
        const transferable = Math.max(0, ok - Number(s.transferredQuantity || 0));
        return {
          setupStepId: s.setupStepId,
          sequence: s.sequence,
          name: stepDef?.name || `Setup ${idx + 1}`,
          receivedQuantity: s.receivedQuantity || 0,
          processed,
          waiting,
          ok,
          rejected: Number(rec.rejected || 0) + Number(rw.rejected || 0),
          transferredQuantity: s.transferredQuantity || 0,
          transferable,
          hasNext: idx < batchSetups.length - 1,
        };
      });

      return {
        ...w,
        linkedBatchId: linkedBatch?._id || null,
        linkedBatchNumber: linkedBatch?.batchNumber || null,
        operations,
        setupProgress,
      };
    });

    return envelope(res, {
      workOrders: woWithOps,
      machines,
      operators,
      rejectionReasons: REJECTION_REASONS,
      thresholdPct: Number(company?.featureFlags?.abnormalConsumptionPct ?? 5),
    });
  }),
);

// F1: List paginated entries (cursor-based)
router.get(
  '/entries',
  canRead,
  asyncRoute(async (req, res) => {
    const { entries, nextCursor } = await listEntries({
      organizationId: org(req),
      workOrderId: req.query.workOrderId,
      date: req.query.date,
      cursor: req.query.cursor,
      limit: req.query.limit,
    });
    return envelope(res, { entries }, nextCursor);
  }),
);

const entryCreateSchema = z.object({
  workOrderId: idSchema,
  operationId: z.string().optional().nullable(),
  operationSequence: z.number().int().min(0).optional(),
  operationName: z.string().trim().min(1).max(120),
  machineId: idSchema,
  operatorId: idSchema.optional().nullable(),
  date: dateSchema.default(() => new Date().toISOString().slice(0, 10)),
  shift: z.string().trim().min(1).max(30).default('Day'),
  inTime: z.string().trim().max(12).optional().default(''),
  outTime: z.string().trim().max(12).optional().default(''),
  hoursWorked: z.number().min(0).max(24).optional().default(0),
  goodQty: z.number().int().min(0),
  rejectQty: z.number().int().min(0).default(0),
  scrapQty: z.number().int().min(0).default(0),
  reasonCode: z.string().trim().max(60).default('none'),
  notes: z.string().max(400).default(''),
  source: z.enum(['manual', 'photo_ai', 'voice_ai']).default('manual'),
  requestId: z.string().trim().min(6).max(120),
  supervisorOverride: z.boolean().default(false),
  autoTransferToNextSetup: z.boolean().default(false),
});

// 1-click partial transfer from Setup N -> Setup N+1 directly inside Fast Shopfloor
router.post(
  '/setup-transfer',
  canWrite,
  asyncRoute(async (req, res) => {
    const d = parse(
      z.object({
        workOrderId: idSchema,
        fromSetupStepId: idSchema,
        quantity: z.number().int().positive(),
      }),
      req.body,
    );
    const result = await transferBetweenSetups({ organizationId: org(req), user: req.user, ...d });
    return envelope(res, result, null, 201);
  }),
);

// F1: Create single fast entry (idempotent via requestId)
router.post(
  '/entries',
  canWrite,
  asyncRoute(async (req, res) => {
    const payload = parse(entryCreateSchema, req.body);
    if (payload.goodQty + payload.rejectQty + payload.scrapQty === 0) {
      bad('Enter at least one good, reject, or scrap piece', 422);
    }
    const result = await createEntry({ organizationId: org(req), user: req.user, payload });
    return envelope(res, result, null, result.idempotent ? 200 : 201);
  }),
);

// F1 / F2: Bulk create entries (e.g. confirmed AI drafts)
router.post(
  '/entries/bulk',
  canWrite,
  asyncRoute(async (req, res) => {
    const d = parse(z.object({ entries: z.array(entryCreateSchema).min(1).max(100) }), req.body);
    const result = await createBulkEntries({ organizationId: org(req), user: req.user, entries: d.entries });
    return envelope(res, result, null, 201);
  }),
);

// F1: Optimistic-locked update
router.patch(
  '/entries/:id',
  canWrite,
  asyncRoute(async (req, res) => {
    const payload = parse(
      z.object({
        version: z.number().int().min(1),
        goodQty: z.number().int().min(0).optional(),
        rejectQty: z.number().int().min(0).optional(),
        scrapQty: z.number().int().min(0).optional(),
        reasonCode: z.string().trim().max(60).optional(),
        shift: z.string().trim().min(1).max(30).optional(),
        notes: z.string().max(400).optional(),
      }),
      req.body,
    );
    const result = await updateEntry({ organizationId: org(req), user: req.user, id: req.params.id, payload });
    return envelope(res, result);
  }),
);

// F1: Soft delete (reverses totals atomically)
router.delete(
  '/entries/:id',
  canWrite,
  asyncRoute(async (req, res) => {
    const result = await softDeleteEntry({ organizationId: org(req), user: req.user, id: req.params.id });
    return envelope(res, result);
  }),
);

// F3 & F5: Work Order Delay Risk Dashboard + Rejection Spikes + DueDate Quick Setter
router.get(
  '/dashboard',
  canRead,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const [rawOpenOrders, progressRows, spikes, closedSO, closedJW, openSO, openJW, batches, dispAgg, jwOutAgg] = await Promise.all([
      ManufacturingWorkOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } })
        .populate('productId', 'name sku unit')
        .sort({ dueDate: 1, createdAt: -1 })
        .lean(),
      WorkOrderProgress.find({ organizationId }).populate('productId', 'name sku unit').lean(),
      getOrgRejectionBaselineAndSpikes(organizationId),
      SalesOrder.find({ organizationId, status: { $in: ['completed', 'cancelled'] } }).select('_id').lean(),
      JobWorkOrder.find({ organizationId, status: { $in: ['completed', 'closed', 'cancelled'] } }).select('_id').lean(),
      SalesOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } }).select('_id quantity').lean(),
      JobWorkOrder.find({ organizationId, status: { $nin: ['completed', 'closed', 'cancelled'] } }).select('_id orderedQuantity').lean(),
      ProductionBatch.find({ organizationId }).select('_id orderId').lean(),
      Dispatch.aggregate([{ $match: { organizationId, status: { $ne: 'cancelled' } } }, { $group: { _id: { orderId: '$orderId', batchId: '$batchId' }, qty: { $sum: '$quantity' } } }]),
      JobWorkMovement.aggregate([{ $match: { organizationId, direction: 'outward' } }, { $group: { _id: '$jobWorkOrderId', qty: { $sum: '$quantity' } } }]),
    ]);
    const b2o = new Map(batches.map((b) => [String(b._id), String(b.orderId)]));
    const soSent = new Map();
    for (const d of dispAgg) {
      const oid = String(d._id.orderId || b2o.get(String(d._id.batchId)) || '');
      if (oid) soSent.set(oid, (soSent.get(oid) || 0) + Number(d.qty || 0));
    }
    const jwSent = new Map(jwOutAgg.map((m) => [String(m._id), Number(m.qty || 0)]));
    const closedOrderSet = new Set([
      ...closedSO.map((x) => String(x._id)),
      ...closedJW.map((x) => String(x._id)),
      ...openSO.filter((o) => (soSent.get(String(o._id)) || 0) >= Number(o.quantity || 0)).map((o) => String(o._id)),
      ...openJW.filter((o) => (jwSent.get(String(o._id)) || 0) >= Number(o.orderedQuantity || 0)).map((o) => String(o._id)),
    ]);
    const openOrders = rawOpenOrders.filter((w) => !w.orderId || !closedOrderSet.has(String(w.orderId)));

    const progMap = new Map(progressRows.map((p) => [String(p.workOrderId), p]));
    const cards = [];
    for (const wo of openOrders) {
      let prog = progMap.get(String(wo._id));
      if (!prog) {
        prog = await recalculateWorkOrderProgress(organizationId, wo._id);
      }
      if (prog) {
        cards.push({
          ...prog,
          product: wo.productId || prog.productId,
          status: wo.status,
        });
      }
    }

    const orderPriority = { red: 0, yellow: 1, unknown: 2, green: 3 };
    cards.sort((a, b) => (orderPriority[a.risk] ?? 4) - (orderPriority[b.risk] ?? 4));

    const summary = {
      red: cards.filter((c) => c.risk === 'red').length,
      yellow: cards.filter((c) => c.risk === 'yellow').length,
      green: cards.filter((c) => c.risk === 'green').length,
      unknown: cards.filter((c) => c.risk === 'unknown').length,
      totalOpen: cards.length,
    };

    return envelope(res, { orders: cards, summary, rejectionSpikes: spikes });
  }),
);

// Allow updating a WorkOrder dueDate cleanly for F3 delay calculation without breaking old forms
router.patch(
  '/workorders/:id/due-date',
  canWrite,
  asyncRoute(async (req, res) => {
    const d = parse(z.object({ dueDate: dateSchema.nullable() }), req.body);
    const wo = await owned(ManufacturingWorkOrder, req.params.id, org(req));
    wo.dueDate = d.dueDate ? new Date(`${d.dueDate}T18:00:00.000Z`) : null;
    await wo.save();
    const progress = await recalculateWorkOrderProgress(org(req), wo._id);
    return envelope(res, { workOrderId: wo._id, dueDate: wo.dueDate, progress });
  }),
);

// F4 + F5: Work Order Material Shortage & Abnormal Consumption Check
router.get(
  '/workorders/:id/material-check',
  canRead,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const wo = await owned(ManufacturingWorkOrder, req.params.id, organizationId);
    const progress = (await WorkOrderProgress.findOne({ organizationId, workOrderId: wo._id }).lean()) ||
      (await recalculateWorkOrderProgress(organizationId, wo._id));
    const company = await Organization.findById(organizationId).select('featureFlags').lean();
    const thresholdPct = Number(company?.featureFlags?.abnormalConsumptionPct ?? 5);

    const completedGoodQty = Number(progress?.totalGoodQty || 0);
    const totalProducedQty = completedGoodQty + Number(progress?.totalRejectQty || 0) + Number(progress?.totalScrapQty || 0);
    const result = await getWorkOrderMaterialAndFlags({
      organizationId,
      workOrder: wo,
      completedGoodQty,
      totalProducedQty,
      thresholdPct,
    });
    return envelope(res, { workOrder: { _id: wo._id, number: wo.number, quantity: wo.quantity }, ...result });
  }),
);

// F2: Photo or Voice to AI Draft
router.get(
  '/ai/drafts',
  canRead,
  asyncRoute(async (req, res) => {
    const drafts = await ProductionAIDraft.find({ organizationId: org(req), status: 'draft' }).sort({ createdAt: -1 }).limit(15).lean();
    return envelope(res, { drafts });
  }),
);

router.post(
  '/ai/extract',
  canWrite,
  upload.single('file'),
  asyncRoute(async (req, res) => {
    const type = req.body?.type === 'voice' ? 'voice' : 'photo';
    const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
    if (!req.file && !transcript) bad('Attach a handwritten log photo, voice recording, or Hindi/English voice note', 400);

    const draft = await extractProductionDraft({
      organizationId: org(req),
      userId: req.user.id,
      type,
      buffer: req.file?.buffer || null,
      mimeType: req.file?.mimetype || '',
      transcript,
    });
    return envelope(res, { draft }, null, 201);
  }),
);

// F2: Confirm Draft -> passes through the exact same F1 entry service!
router.post(
  '/ai/drafts/:id/confirm',
  canWrite,
  asyncRoute(async (req, res) => {
    const draft = await owned(ProductionAIDraft, req.params.id, org(req));
    if (draft.status === 'confirmed') bad('Draft already confirmed', 409);

    const body = parse(z.object({ entries: z.array(entryCreateSchema).min(1).max(100) }), req.body);
    const result = await createBulkEntries({ organizationId: org(req), user: req.user, entries: body.entries });
    draft.status = 'confirmed';
    await draft.save();
    return envelope(res, { ...result, draftId: draft._id }, null, 201);
  }),
);

router.delete(
  '/ai/drafts/:id',
  canWrite,
  asyncRoute(async (req, res) => {
    const draft = await owned(ProductionAIDraft, req.params.id, org(req));
    draft.status = 'discarded';
    await draft.save();
    return envelope(res, { discardedId: draft._id });
  }),
);

// F6: Ask Production (Strict read-only parameterized query catalog)
router.post(
  '/ai/ask',
  canRead,
  asyncRoute(async (req, res) => {
    const { question } = parse(z.object({ question: z.string().trim().min(2).max(300) }), req.body);
    const result = await askProductionQuery({ organizationId: org(req), question });
    return envelope(res, result);
  }),
);

export default router;
