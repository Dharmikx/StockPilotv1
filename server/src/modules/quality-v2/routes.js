import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  Dispatch,
  Machine,
  ManufacturingWorkOrder,
  MaterialIssue,
  MaterialLot,
  Organization,
  Product,
  ProductionBatch,
  Supplier,
} from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { owned, validId } from '../../lib/operations.js';
import { ProductionEntryV2 } from '../production-v2/models.js';
import {
  GaugeInstrument,
  InspectionNCR,
  InspectionPlanV2,
  InspectionV2,
  QualityCAPA,
  QualityDaily,
} from './models.js';

const router = Router();
const org = (req) => req.user.organizationId;
const QC_ROLES = ['owner', 'admin', 'quality_manager', 'qc_inspector'];
const QC_READ = [...QC_ROLES, 'production_manager', 'production_supervisor', 'production_user', 'store_manager', 'store_supervisor', 'store_user'];
const canRead = permit(...QC_READ);
const canWrite = permit(...QC_ROLES);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });

const idSchema = z.string().refine(validId, 'Invalid ID');
const env = (res, data = {}, nextCursor = null, status = 200) => res.status(status).json({ ok: true, data, nextCursor, error: null });
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

// Feature gate
router.use(
  asyncRoute(async (req, res, next) => {
    const comp = await Organization.findById(org(req)).select('featureFlags').lean();
    if (comp?.featureFlags?.qualityV2 === false) {
      return res.status(403).json({ ok: false, data: null, error: 'Quality v2 module is disabled in company Settings.' });
    }
    return next();
  }),
);

// Pure Q1 & Q4 helpers (exported for tests)
export function evaluateInspectionReadings(readings = [], deviationRequested = false) {
  const checked = readings.map((r) => {
    const actual = Number(r.actual);
    const min = Number(r.min);
    const max = Number(r.max);
    return {
      ...r,
      actual,
      min,
      max,
      pass: Number.isFinite(actual) && actual >= min && actual <= max,
    };
  });
  const allPass = checked.every((x) => x.pass);
  const result = allPass ? 'accept' : deviationRequested ? 'deviation' : 'reject';
  return { readings: checked, allPass, result };
}

export function detectRepeatDefects(ncrs = [], threshold = 3) {
  const byKey = new Map();
  for (const n of ncrs) {
    if (!n.defectCode || n.defectCode === 'none') continue;
    const mKey = n.machineId ? String(n.machineId?._id || n.machineId) : 'sup:' + String(n.supplierId?._id || n.supplierId || 'na');
    const key = `${n.defectCode}::${String(n.itemId?._id || n.itemId)}::${mKey}`;
    const cur = byKey.get(key) || { defectCode: n.defectCode, itemName: n.itemId?.name || 'Item', target: n.machineId?.name || n.supplierId?.name || 'General', count: 0, qty: 0 };
    cur.count += 1;
    cur.qty += Number(n.qty || 0);
    byKey.set(key, cur);
  }
  return Array.from(byKey.values()).filter((x) => x.count >= threshold).sort((a, b) => b.count - a.count);
}

router.get(
  '/context',
  canRead,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const [items, workOrders, lots, machines, suppliers, plans, gauges] = await Promise.all([
      Product.find({ organizationId, active: true }).select('name sku unit').sort({ name: 1 }).lean(),
      ManufacturingWorkOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } }).select('number productId quantity').lean(),
      MaterialLot.find({ organizationId }).select('lotNumber materialName supplierId qcStatus').sort({ createdAt: -1 }).limit(50).lean(),
      Machine.find({ organizationId }).select('name code').lean(),
      Supplier.find({ organizationId }).select('name').lean(),
      InspectionPlanV2.find({ organizationId, active: true }).sort({ version: -1 }).lean(),
      GaugeInstrument.find({ organizationId, isDeleted: false }).sort({ nextDue: 1 }).lean(),
    ]);
    return env(res, { items, workOrders, lots, machines, suppliers, plans, gauges });
  }),
);

// Q1 Plans
router.get('/plans', canRead, asyncRoute(async (req, res) => env(res, { plans: await InspectionPlanV2.find({ organizationId: org(req), active: true }).populate('itemId', 'name sku').sort({ createdAt: -1 }).lean() })));
router.post('/plans', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      itemId: idSchema,
      operationName: z.string().trim().min(1).max(80).default('Final'),
      stage: z.enum(['incoming', 'in_process', 'final']),
      parameters: z.array(z.object({ name: z.string().trim().min(1), specification: z.string().default(''), min: z.number(), max: z.number(), unit: z.string().default('mm'), instrument: z.string().default(''), sampleSize: z.number().int().positive().default(5) })).min(1),
    }),
    req.body,
  );
  await owned(Product, d.itemId, org(req));
  if (d.parameters.some((p) => p.min > p.max)) bad('Min tolerance cannot exceed Max tolerance', 422);
  const latest = await InspectionPlanV2.findOne({ organizationId: org(req), itemId: d.itemId, stage: d.stage }).sort({ version: -1 }).lean();
  const plan = await InspectionPlanV2.create({ ...d, organizationId: org(req), version: (latest?.version || 0) + 1 });
  return env(res, { plan }, null, 201);
}));

// Q1 Inspections + Q2 1-Tap NCR
router.get('/inspections', canRead, asyncRoute(async (req, res) => {
  const rows = await InspectionV2.find({ organizationId: org(req), isDeleted: false })
    .populate('itemId', 'name sku')
    .populate('machineId', 'name code')
    .populate('gaugeId', 'code name nextDue')
    .sort({ _id: -1 })
    .limit(60)
    .lean();
  return env(res, { inspections: rows });
}));

router.post('/inspections', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      stage: z.enum(['incoming', 'in_process', 'final']),
      refType: z.enum(['MaterialLot', 'ManufacturingWorkOrder', 'ProductionBatch', 'Dispatch']).default('ManufacturingWorkOrder'),
      refId: idSchema,
      itemId: idSchema,
      machineId: idSchema.optional().nullable(),
      supplierId: idSchema.optional().nullable(),
      gaugeId: idSchema.optional().nullable(),
      planId: idSchema.optional().nullable(),
      lotNo: z.string().max(60).default(''),
      readings: z.array(z.object({ name: z.string().min(1), min: z.number(), max: z.number(), actual: z.number(), unit: z.string().default('mm') })).min(1),
      inspectedQty: z.number().int().positive().default(5),
      rejectedQty: z.number().int().min(0).default(0),
      defectCode: z.string().max(60).default('none'),
      deviationRequested: z.boolean().default(false),
      deviationReason: z.string().max(300).default(''),
      createNcrIfRejected: z.boolean().default(false),
      requestId: z.string().trim().min(6).max(120),
    }),
    req.body,
  );
  const organizationId = org(req);
  const existing = await InspectionV2.findOne({ organizationId, requestId: d.requestId }).lean();
  if (existing) return env(res, { inspection: existing, idempotent: true });

  await owned(Product, d.itemId, organizationId);
  if (d.gaugeId) await owned(GaugeInstrument, d.gaugeId, organizationId);
  if (d.deviationRequested && !d.deviationReason.trim()) bad('Deviation approval requires a reason', 422);

  const evalRes = evaluateInspectionReadings(d.readings, d.deviationRequested);
  const doc = await InspectionV2.create({
    organizationId,
    stage: d.stage,
    refType: d.refType,
    refId: d.refId,
    itemId: d.itemId,
    machineId: d.machineId || null,
    supplierId: d.supplierId || null,
    gaugeId: d.gaugeId || null,
    planId: d.planId || null,
    lotNo: d.lotNo,
    readings: evalRes.readings,
    inspectedQty: d.inspectedQty,
    rejectedQty: evalRes.result === 'reject' ? Math.max(1, d.rejectedQty) : d.rejectedQty,
    defectCode: evalRes.result === 'reject' && d.defectCode === 'none' ? 'out_of_tolerance' : d.defectCode,
    result: evalRes.result,
    deviationReason: d.deviationReason,
    approvedBy: evalRes.result === 'deviation' ? req.user.id : null,
    inspectorId: req.user.id,
    requestId: d.requestId,
  });

  const today = new Date().toISOString().slice(0, 10);
  await QualityDaily.create({
    organizationId,
    date: today,
    itemId: d.itemId,
    machineId: d.machineId || null,
    supplierId: d.supplierId || null,
    defectCode: doc.defectCode,
    inspectedQty: doc.inspectedQty,
    rejectedQty: doc.rejectedQty,
  });

  let ncr = null;
  if (d.createNcrIfRejected && evalRes.result === 'reject') {
    ncr = await InspectionNCR.create({
      organizationId,
      ncrNo: 'NCR-' + Date.now().toString().slice(-6),
      inspectionId: doc._id,
      itemId: d.itemId,
      workOrderId: d.refType === 'ManufacturingWorkOrder' ? d.refId : null,
      machineId: d.machineId || null,
      supplierId: d.supplierId || null,
      lotNo: d.lotNo,
      defectCode: doc.defectCode,
      qty: doc.rejectedQty,
      disposition: 'pending',
      status: 'open',
      notes: 'Auto-created from failed inspection readings',
      createdBy: req.user.id,
    });
  }

  return env(res, { inspection: doc, ncr }, null, 201);
}));

// Q2 NCRs + Disposition
router.get('/ncrs', canRead, asyncRoute(async (req, res) => env(res, { ncrs: await InspectionNCR.find({ organizationId: org(req), isDeleted: false }).populate('itemId', 'name sku').populate('machineId', 'name code').populate('supplierId', 'name').sort({ createdAt: -1 }).limit(50).lean() })));
router.post('/ncrs', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      inspectionId: idSchema.optional().nullable(),
      itemId: idSchema,
      machineId: idSchema.optional().nullable(),
      supplierId: idSchema.optional().nullable(),
      lotNo: z.string().default(''),
      defectCode: z.string().min(1),
      qty: z.number().int().positive(),
      disposition: z.enum(['pending', 'rework', 'scrap', 'return_to_supplier', 'use_as_is']).default('pending'),
      notes: z.string().default(''),
    }),
    req.body,
  );
  await owned(Product, d.itemId, org(req));
  const ncr = await InspectionNCR.create({ ...d, organizationId: org(req), ncrNo: 'NCR-' + Date.now().toString().slice(-6), createdBy: req.user.id });
  return env(res, { ncr }, null, 201);
}));

router.patch('/ncrs/:id', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ disposition: z.enum(['pending', 'rework', 'scrap', 'return_to_supplier', 'use_as_is']).optional(), status: z.enum(['open', 'in_progress', 'closed']).optional(), notes: z.string().optional() }), req.body);
  const ncr = await InspectionNCR.findOneAndUpdate({ _id: req.params.id, organizationId: org(req), isDeleted: false }, { $set: d }, { new: true });
  if (!ncr) bad('NCR not found', 404);
  return env(res, { ncr });
}));

// Q3 Full Lot / Batch Traceability
router.get('/trace/:lotNo', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const lotNo = String(req.params.lotNo || '').trim();
  if (!lotNo) bad('Enter lot or batch number', 400);

  const [lots, batches, inspections, ncrs] = await Promise.all([
    MaterialLot.find({ organizationId, lotNumber: new RegExp(lotNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).populate('supplierId', 'name gstin').lean(),
    ProductionBatch.find({ organizationId, batchNumber: new RegExp(lotNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).populate('productId', 'name sku').lean(),
    InspectionV2.find({ organizationId, lotNo: new RegExp(lotNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), isDeleted: false }).populate('itemId', 'name').lean(),
    InspectionNCR.find({ organizationId, lotNo: new RegExp(lotNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), isDeleted: false }).populate('itemId', 'name').lean(),
  ]);

  const batchIds = batches.map((b) => b._id);
  const [prodEntries, dispatches, issues] = await Promise.all([
    batchIds.length ? ProductionEntryV2.find({ organizationId, batchId: { $in: batchIds }, isDeleted: false }).populate('machineId', 'name code').lean() : [],
    batchIds.length ? Dispatch.find({ organizationId, batchId: { $in: batchIds } }).lean() : [],
    MaterialIssue.find({ organizationId }).sort({ createdAt: -1 }).limit(10).populate('productId', 'name').lean(),
  ]);

  return env(res, { lotNo, materialLots: lots, batches, productionEntries: prodEntries, inspections, ncrs, dispatches, materialIssues: issues.slice(0, 5) });
}));

// Q4 Quality Dashboard + Repeat Defects + Pareto + Q5 Gauge Expiry
router.get('/dashboard', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const from7 = new Date(Date.now() - 6 * 86400000);
  const todayStr = new Date().toISOString().slice(0, 10);
  const plus15 = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const [recentNcrs, daily, gauges, capas] = await Promise.all([
    InspectionNCR.find({ organizationId, isDeleted: false, createdAt: { $gte: from7 } }).populate('itemId', 'name').populate('machineId', 'name').populate('supplierId', 'name').lean(),
    QualityDaily.find({ organizationId, createdAt: { $gte: new Date(Date.now() - 29 * 86400000) } }).lean(),
    GaugeInstrument.find({ organizationId, isDeleted: false }).sort({ nextDue: 1 }).lean(),
    QualityCAPA.find({ organizationId, isDeleted: false }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  const repeatDefects = detectRepeatDefects(recentNcrs, 3);
  const defectParetoMap = new Map();
  let totalInsp = 0, totalRej = 0;
  for (const d of daily) {
    totalInsp += Number(d.inspectedQty || 0);
    totalRej += Number(d.rejectedQty || 0);
    if (d.defectCode && d.defectCode !== 'none' && d.rejectedQty > 0) {
      defectParetoMap.set(d.defectCode, (defectParetoMap.get(d.defectCode) || 0) + Number(d.rejectedQty));
    }
  }
  const pareto = Array.from(defectParetoMap.entries()).map(([defectCode, qty]) => ({ defectCode, qty })).sort((a, b) => b.qty - a.qty).slice(0, 8);
  const gaugeAlerts = gauges.filter((g) => g.nextDue <= plus15).map((g) => ({ ...g, overdue: g.nextDue < todayStr }));

  return env(res, { totalInspected30d: totalInsp, totalRejected30d: totalRej, rejectionRatePct: totalInsp > 0 ? Math.round((totalRej / totalInsp) * 10000) / 100 : 0, repeatDefects, pareto, gaugeAlerts, openNcrCount: recentNcrs.filter((n) => n.status !== 'closed').length, openCapas: capas.filter((c) => c.status !== 'closed') });
}));

// Q5 Gauges
router.get('/gauges', canRead, asyncRoute(async (req, res) => env(res, { gauges: await GaugeInstrument.find({ organizationId: org(req), isDeleted: false }).sort({ nextDue: 1 }).lean() })));
router.post('/gauges', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ code: z.string().min(1), name: z.string().min(1), rangeSpec: z.string().default(''), location: z.string().default(''), lastCalibrated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), nextDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), certificateRef: z.string().default('') }), req.body);
  const gauge = await GaugeInstrument.create({ ...d, organizationId: org(req) });
  return env(res, { gauge }, null, 201);
}));

// Q6 CAPA + AI Suggest Causes & Q7 Photo Inspection Sheet Draft
router.get('/capas', canRead, asyncRoute(async (req, res) => env(res, { capas: await QualityCAPA.find({ organizationId: org(req), isDeleted: false }).sort({ createdAt: -1 }).lean() })));
router.post('/capas', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ ncrIds: z.array(idSchema).default([]), containment: z.string().default(''), rootCause: z.string().min(2), actions: z.array(z.object({ text: z.string().min(1), ownerName: z.string().default('QA'), dueDate: z.string().default('') })).min(1), aiSuggested: z.boolean().default(false) }), req.body);
  const capa = await QualityCAPA.create({ ...d, organizationId: org(req), capaNo: 'CAPA-' + Date.now().toString().slice(-6) });
  return env(res, { capa }, null, 201);
}));

router.post('/ai/capa-suggest', canWrite, asyncRoute(async (req, res) => {
  const { ncrId, defectCode, notes } = parse(z.object({ ncrId: idSchema.optional(), defectCode: z.string().min(1), notes: z.string().default('') }), req.body);
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 10000 } });
      const resp = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        contents: [{ role: 'user', parts: [{ text: `Suggest 8D containment, probable root cause, and 2 preventive actions for manufacturing defect "${defectCode}". Context: ${notes}. Keep concise JSON.` }] }],
        config: { responseMimeType: 'application/json', responseJsonSchema: { type: 'object', properties: { containment: { type: 'string' }, rootCause: { type: 'string' }, actions: { type: 'array', items: { type: 'string' } } } } },
      });
      const parsed = JSON.parse(resp.text || '{}');
      return env(res, { suggestion: parsed, disclaimer: 'AI Suggestion Only — QA Engineer must verify before closing CAPA' });
    } catch {}
  }
  return env(res, {
    suggestion: {
      containment: `Quarantine current lot & 100% check affected parts for ${defectCode}`,
      rootCause: `Verify fixture clamping, tool wear offset, and incoming material spec against drawing tolerance (${defectCode})`,
      actions: ['Inspect & recalibrate cutting tool / gauge offset before restarting batch', 'Add first-off piece sign-off checklist step on setup start'],
    },
    disclaimer: 'Rule-based Suggestion — QA Engineer must verify before closing CAPA',
  });
}));

router.post('/ai/extract', canWrite, upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) bad('Upload inspection sheet photo or test certificate', 400);
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) bad('GEMINI_API_KEY is required on server for inspection sheet extraction', 503);
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 15000 } });
  const resp = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    contents: [{ role: 'user', parts: [{ text: 'Extract inspection readings (parameter name, min, max, actual value, unit, lotNo) from this inspection sheet or MTC photo. Never guess unclear numbers; omit actual if illegible.' }, { inlineData: { mimeType: req.file.mimetype || 'image/jpeg', data: req.file.buffer.toString('base64') } }] }],
    config: { responseMimeType: 'application/json', responseJsonSchema: { type: 'object', properties: { lotNo: { type: 'string' }, readings: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, min: { type: 'number' }, max: { type: 'number' }, actual: { type: 'number' }, unit: { type: 'string' } } } } } } },
  });
  return env(res, { draft: JSON.parse(resp.text || '{"readings":[]}'), note: 'Verify every reading — server computes Pass/Fail on save.' });
}));

export default router;
