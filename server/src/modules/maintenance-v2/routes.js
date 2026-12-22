import { Router } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { Machine, Organization, Product, Warehouse } from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { moveStock, owned, transaction, validId } from '../../lib/operations.js';
import { MachineBreakdown, MachineMaintenanceStats, PreventiveLog, PreventivePlan } from './models.js';

const router = Router();
const org = (req) => req.user.organizationId;
const MAINT_ROLES = ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user', 'store_manager', 'store_user'];
const READ_ROLES = [...MAINT_ROLES, 'quality_manager', 'qc_inspector', 'worker'];
const canRead = permit(...READ_ROLES);
const canWrite = permit(...MAINT_ROLES);

const idSchema = z.string().refine(validId, 'Invalid ID');
const env = (res, data = {}, status = 200) => res.status(status).json({ ok: true, data, error: null });
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

router.use(asyncRoute(async (req, res, next) => {
  const comp = await Organization.findById(org(req)).select('featureFlags').lean();
  if (comp?.featureFlags?.maintenanceV2 === false) {
    return res.status(403).json({ ok: false, data: null, error: 'Maintenance v2 module is disabled in company Settings.' });
  }
  return next();
}));

// Pure M4 & M6 formulas (exported for unit tests)
export function computeMTTRandMTBF({ totalRepairMinutes = 0, breakdownCount = 0, runningMinutes = 30 * 8 * 60 }) {
  if (!breakdownCount || breakdownCount <= 0) return { mttrMinutes: 0, mtbfMinutes: runningMinutes };
  return {
    mttrMinutes: Math.round((totalRepairMinutes / breakdownCount) * 10) / 10,
    mtbfMinutes: Math.round((Math.max(0, runningMinutes - totalRepairMinutes) / breakdownCount) * 10) / 10,
  };
}

export function detectRepeatMachineFaults(breakdowns30d = [], threshold = 3) {
  const counts = new Map();
  for (const b of breakdowns30d) {
    if (b.isDeleted) continue;
    const key = `${String(b.machineId?._id || b.machineId)}::${String(b.faultCode || '').toUpperCase()}`;
    const cur = counts.get(key) || { machineName: b.machineId?.name || 'Machine', faultCode: b.faultCode, count: 0 };
    cur.count += 1;
    counts.set(key, cur);
  }
  return Array.from(counts.values()).filter((x) => x.count >= threshold).sort((a, b) => b.count - a.count);
}

router.get('/context', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const [machines, spareProducts, warehouses] = await Promise.all([
    Machine.find({ organizationId }).sort({ code: 1 }).lean(),
    Product.find({ organizationId, active: true, category: { $in: ['machine_spare', 'consumable', 'miscellaneous', 'unclassified'] } }).select('name sku unit').lean(),
    Warehouse.find({ organizationId }).select('name code').lean(),
  ]);
  return env(res, { machines, spareProducts, warehouses });
}));

// M1 & M2 Breakdowns
router.get('/breakdowns', canRead, asyncRoute(async (req, res) => {
  const items = await MachineBreakdown.find({ organizationId: org(req), isDeleted: false })
    .populate('machineId', 'name code location')
    .sort({ reportedAt: -1 })
    .limit(60)
    .lean();
  return env(res, { breakdowns: items });
}));

router.post('/breakdowns', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      machineId: idSchema,
      faultCode: z.string().trim().min(1).max(60),
      description: z.string().trim().min(2).max(500),
      priority: z.enum(['low', 'medium', 'high', 'critical']).default('high'),
      assignedTo: z.string().max(100).default(''),
      requestId: z.string().trim().min(6).max(120),
    }),
    req.body,
  );
  const existing = await MachineBreakdown.findOne({ organizationId: org(req), requestId: d.requestId }).lean();
  if (existing) return env(res, { breakdown: existing, idempotent: true });

  await owned(Machine, d.machineId, org(req));
  const doc = await MachineBreakdown.create({
    ...d,
    organizationId: org(req),
    ticketNo: 'BD-' + Date.now().toString().slice(-6),
    status: d.assignedTo ? 'assigned' : 'open',
    startedAt: new Date(),
    createdBy: req.user.id,
  });
  return env(res, { breakdown: doc }, 201);
}));

router.patch('/breakdowns/:id', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      status: z.enum(['open', 'assigned', 'waiting_for_part', 'fixed', 'verified']).optional(),
      assignedTo: z.string().optional(),
      rootCause: z.string().optional(),
      actionTaken: z.string().optional(),
      downtimeMinutes: z.number().min(0).optional(),
    }),
    req.body,
  );
  const doc = await MachineBreakdown.findOne({ _id: req.params.id, organizationId: org(req), isDeleted: false });
  if (!doc) bad('Breakdown ticket not found', 404);

  const wasOpen = !['fixed', 'verified'].includes(doc.status);
  Object.assign(doc, d);
  const isNowClosed = ['fixed', 'verified'].includes(doc.status);

  if (wasOpen && isNowClosed) {
    doc.fixedAt = new Date();
    if (!doc.downtimeMinutes) {
      doc.downtimeMinutes = Math.max(1, Math.round((doc.fixedAt.getTime() - new Date(doc.reportedAt).getTime()) / 60000));
    }
    const monthKey = doc.fixedAt.toISOString().slice(0, 7);
    await MachineMaintenanceStats.findOneAndUpdate(
      { organizationId: org(req), machineId: doc.machineId, month: monthKey },
      { $inc: { breakdownCount: 1, downtimeMinutes: doc.downtimeMinutes } },
      { upsert: true },
    );
  }
  await doc.save();
  return env(res, { breakdown: doc });
}));

// M5 Spare parts issued strictly through moveStock atomic ledger
router.post('/breakdowns/:id/parts', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ productId: idSchema, warehouseId: idSchema, quantity: z.number().int().positive() }), req.body);
  const breakdown = await transaction(async (session) => {
    const bd = await MachineBreakdown.findOne({ _id: req.params.id, organizationId: org(req), isDeleted: false }).session(session);
    if (!bd) bad('Breakdown ticket not found', 404);
    await moveStock({
      org: org(req),
      productId: d.productId,
      warehouseId: d.warehouseId,
      delta: -d.quantity,
      type: 'adjustment',
      reference: `MAINT:${bd.ticketNo}`,
      actorId: req.user.id,
      session,
    });
    bd.partsUsed.push({ productId: d.productId, warehouseId: d.warehouseId, quantity: d.quantity });
    await bd.save({ session });
    return bd;
  });
  return env(res, { breakdown });
}));

// M3 PM Plans
router.get('/pm-plans', canRead, asyncRoute(async (req, res) => env(res, { plans: await PreventivePlan.find({ organizationId: org(req), isDeleted: false }).populate('machineId', 'name code').sort({ nextDue: 1 }).lean() })));
router.post('/pm-plans', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ machineId: idSchema, title: z.string().min(2), everyDays: z.number().int().min(1).default(30), nextDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), checklist: z.array(z.string()).min(1) }), req.body);
  await owned(Machine, d.machineId, org(req));
  const plan = await PreventivePlan.create({ ...d, organizationId: org(req) });
  return env(res, { plan }, 201);
}));

router.post('/pm-plans/:id/complete', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ checklistResults: z.array(z.object({ task: z.string(), ok: z.boolean() })).default([]), notes: z.string().default('') }), req.body);
  const plan = await PreventivePlan.findOne({ _id: req.params.id, organizationId: org(req), isDeleted: false });
  if (!plan) bad('PM plan not found', 404);
  const today = new Date().toISOString().slice(0, 10);
  const next = new Date(Date.now() + Number(plan.everyDays || 30) * 86400000).toISOString().slice(0, 10);
  const log = await PreventiveLog.create({ organizationId: org(req), planId: plan._id, machineId: plan.machineId, checklistResults: d.checklistResults, notes: d.notes, doneBy: req.user.id });
  plan.lastDone = today;
  plan.nextDue = next;
  await plan.save();
  return env(res, { plan, log });
}));

// M4 & M6 Dashboard (MTTR/MTBF + Repeat Faults + Overdue PM)
router.get('/dashboard', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const today = new Date().toISOString().slice(0, 10);
  const from30 = new Date(Date.now() - 29 * 86400000);
  const monthKey = today.slice(0, 7);

  const [machines, breakdowns30d, stats, pmPlans] = await Promise.all([
    Machine.find({ organizationId }).lean(),
    MachineBreakdown.find({ organizationId, isDeleted: false, reportedAt: { $gte: from30 } }).populate('machineId', 'name code').lean(),
    MachineMaintenanceStats.find({ organizationId, month: monthKey }).lean(),
    PreventivePlan.find({ organizationId, isDeleted: false, nextDue: { $lte: today } }).populate('machineId', 'name code').lean(),
  ]);

  const repeatFaults = detectRepeatMachineFaults(breakdowns30d, 3);
  const openBreakdowns = breakdowns30d.filter((b) => !['fixed', 'verified'].includes(b.status));
  const statRows = machines.map((m) => {
    const st = stats.find((s) => String(s.machineId) === String(m._id)) || { breakdownCount: 0, downtimeMinutes: 0 };
    const kpi = computeMTTRandMTBF({ totalRepairMinutes: st.downtimeMinutes, breakdownCount: st.breakdownCount });
    return { machineId: m._id, machineName: m.name, code: m.code, breakdownsMonth: st.breakdownCount, downtimeMinutes: st.downtimeMinutes, ...kpi };
  });

  return env(res, { openBreakdowns, repeatFaults, overduePM: pmPlans, machineStats: statRows });
}));

// M7 & M8 AI Helpers (Hindi ticket draft + Past Fix Suggestions)
router.post('/ai/ticket-draft', canWrite, asyncRoute(async (req, res) => {
  const { text } = parse(z.object({ text: z.string().trim().min(2).max(400) }), req.body);
  const machines = await Machine.find({ organizationId: org(req) }).select('_id name code').lean();
  const low = text.toLowerCase();
  const mach = machines.find((m) => low.includes(m.code.toLowerCase()) || low.includes(m.name.toLowerCase()));
  let faultCode = 'GENERAL';
  if (low.includes('spindle') || low.includes('chatter')) faultCode = 'SPINDLE';
  else if (low.includes('coolant') || low.includes('leak')) faultCode = 'COOLANT_LEAK';
  else if (low.includes('chuck') || low.includes('hydraulic')) faultCode = 'HYDRAULIC';
  else if (low.includes('power') || low.includes('trip') || low.includes('alarm')) faultCode = 'ELECTRICAL';
  return env(res, { draft: { machineId: mach?._id || '', faultCode, description: text, priority: low.includes('band') || low.includes('stop') ? 'critical' : 'high' } });
}));

router.post('/ai/suggest-fix', canRead, asyncRoute(async (req, res) => {
  const { faultCode, machineId } = parse(z.object({ faultCode: z.string().min(1), machineId: idSchema.optional() }), req.body);
  const past = await MachineBreakdown.find({
    organizationId: org(req),
    faultCode: faultCode.toUpperCase(),
    status: { $in: ['fixed', 'verified'] },
    ...(machineId ? { machineId } : {}),
  }).sort({ fixedAt: -1 }).limit(5).select('ticketNo rootCause actionTaken downtimeMinutes').lean();
  return env(res, { pastFixes: past });
}));

export default router;
