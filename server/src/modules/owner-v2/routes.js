import { Router } from 'express';
import { z } from 'zod';
import {
  Attendance,
  Employee,
  Organization,
  PurchaseOrder,
  SalesOrder,
  Voucher,
} from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { owned, validId } from '../../lib/operations.js';
import { WorkOrderProgress, ProductionEntryV2 } from '../production-v2/models.js';
import { InspectionNCR, GaugeInstrument } from '../quality-v2/models.js';
import { MachineBreakdown } from '../maintenance-v2/models.js';
import { DieToolRegister } from '../toolroom-v2/models.js';
import { OrderCostConfigV2, OwnerAlertV2, OwnerDailySummary, OwnerQuestionLog } from './models.js';
import { buildOrder360Trace, listTrackableOrders } from './order360.service.js';

const router = Router();
const org = (req) => req.user.organizationId;
const OWNER_ROLES = ['owner', 'admin'];
const canRead = permit(...OWNER_ROLES);

const env = (res, data = {}, nextCursor = null, status = 200) => res.status(status).json({ ok: true, data, nextCursor, error: null });
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

router.use(
  asyncRoute(async (req, res, next) => {
    const comp = await Organization.findById(org(req)).select('featureFlags').lean();
    if (comp?.featureFlags?.ownerV2 === false) {
      return res.status(403).json({ ok: false, data: null, error: 'Executive Owner v2 module is disabled in company Settings.' });
    }
    return next();
  }),
);

// Exported strict read-only intent whitelist for Hindi/Hinglish/English queries
export function classifyOwnerQuestionIntent(question = '') {
  const q = String(question || '').toLowerCase();
  if (/dispatch|pending.*order|delivery|sales order|kitna.*order|baki/.test(q)) return 'pending_orders';
  if (/break|machine.*band|maintenance|down|kharab/.test(q)) return 'open_breakdowns';
  if (/reject|ncr|quality|defect|kharab piece/.test(q)) return 'today_quality';
  if (/die|mould|tool|stroke|service/.test(q)) return 'tool_service_due';
  if (/present|absent|attendance|staff|kitne log|haazri/.test(q)) return 'today_attendance';
  if (/cash|sale|purchase|payment|paisa|finance|voucher/.test(q)) return 'today_finance';
  if (/production|aaj.*bana|output|qty|pieces/.test(q)) return 'today_production';
  return 'unsupported';
}

export async function buildOwnerSummary(organizationId, date = new Date().toISOString().slice(0, 10)) {
  const [prodAgg, delayCount, ncrOpen, dueGauges, openBreakdowns, dueTools, attPresent, activeEmpCount, openSO, openPO, todayVouchers] = await Promise.all([
    ProductionEntryV2.aggregate([
      { $match: { organizationId, date, isDeleted: false } },
      { $group: { _id: null, good: { $sum: '$goodQty' }, reject: { $sum: '$rejectQty' }, scrap: { $sum: '$scrapQty' } } },
    ]),
    WorkOrderProgress.countDocuments({ organizationId, risk: 'red' }),
    InspectionNCR.countDocuments({ organizationId, status: 'open' }),
    GaugeInstrument.countDocuments({ organizationId, isDeleted: false, nextDue: { $lte: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10) } }),
    MachineBreakdown.countDocuments({ organizationId, isDeleted: false, status: { $in: ['open', 'assigned', 'waiting_for_part'] } }),
    DieToolRegister.countDocuments({ organizationId, isDeleted: false, nextAlert: { $in: ['warning_80', 'overdue_100'] } }),
    Attendance.countDocuments({ organizationId, date, status: { $in: ['present', 'late', 'half_day'] } }),
    Employee.countDocuments({ organizationId, status: 'active' }),
    SalesOrder.countDocuments({ organizationId, status: { $in: ['confirmed', 'pending', 'in_production'] } }),
    PurchaseOrder.countDocuments({ organizationId, status: 'ordered' }),
    Voucher.find({ organizationId, status: 'posted', date: { $gte: new Date(`${date}T00:00:00Z`) } }).select('voucherType entries').lean(),
  ]);

  let salesToday = 0;
  let purchaseToday = 0;
  for (const v of todayVouchers) {
    const amt = Number(v.entries?.[0]?.amount || 0);
    if (v.voucherType === 'Sales') salesToday += amt;
    if (v.voucherType === 'Purchase') purchaseToday += amt;
  }

  const p = prodAgg[0] || { good: 0, reject: 0, scrap: 0 };
  const rejectRatePct = p.good + p.reject > 0 ? Number(((p.reject / (p.good + p.reject)) * 100).toFixed(2)) : 0;

  return {
    date,
    production: { goodQty: p.good, rejectQty: p.reject, scrapQty: p.scrap, rejectRatePct, delaysToday: delayCount },
    quality: { openNCRs: ncrOpen, gaugesDueSoon: dueGauges },
    maintenance: { openBreakdowns },
    toolroom: { toolsServiceDue: dueTools },
    stores: { pendingSalesOrders: openSO, pendingPurchaseOrders: openPO },
    hr: { presentToday: attPresent, activeEmployees: activeEmpCount },
    finance: { salesToday, purchaseToday, vouchersPostedToday: todayVouchers.length },
  };
}

// O1/O2: Unified Factory Today Executive View + Needs Attention Queue
router.get('/today', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const date = req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  const summary = await buildOwnerSummary(organizationId, date);

  await OwnerDailySummary.findOneAndUpdate(
    { organizationId, date },
    { $set: summary },
    { upsert: true },
  );

  // Sync top actionable attention items non-destructively
  const candidates = [];
  if (summary.maintenance.openBreakdowns > 0) {
    candidates.push({
      alertKey: `bk-${date}`,
      type: 'maintenance_breakdown',
      targetPage: 'Maintenance v2',
      severity: 3,
      message: `${summary.maintenance.openBreakdowns} machine breakdown ticket(s) currently open`,
    });
  }
  if (summary.quality.openNCRs > 0) {
    candidates.push({
      alertKey: `ncr-${date}`,
      type: 'quality_ncr',
      targetPage: 'Quality v2',
      severity: 2,
      message: `${summary.quality.openNCRs} open Quality NCR(s) waiting disposition`,
    });
  }
  if (summary.toolroom.toolsServiceDue > 0) {
    candidates.push({
      alertKey: `tool-${date}`,
      type: 'toolroom_service',
      targetPage: 'Toolroom v2',
      severity: 2,
      message: `${summary.toolroom.toolsServiceDue} die/mould(s) reached >=80% stroke service limit`,
    });
  }

  for (const c of candidates) {
    await OwnerAlertV2.findOneAndUpdate(
      { organizationId, alertKey: c.alertKey },
      { $setOnInsert: { organizationId, ...c, status: 'open' } },
      { upsert: true },
    );
  }

  const alerts = await OwnerAlertV2.find({ organizationId, status: { $ne: 'resolved' } })
    .sort({ severity: -1, createdAt: -1 })
    .limit(25)
    .lean();

  const digestText = [
    `StockPilot Daily Digest (${date})`,
    `• Production: ${summary.production.goodQty} good pcs | ${summary.production.rejectQty} reject (${summary.production.rejectRatePct}%)`,
    `• Workforce: ${summary.hr.presentToday}/${summary.hr.activeEmployees} present today`,
    `• Maintenance: ${summary.maintenance.openBreakdowns} open breakdown(s)`,
    `• Quality & Tooling: ${summary.quality.openNCRs} open NCR(s), ${summary.toolroom.toolsServiceDue} tool(s) due service`,
    `• Orders & Finance: ${summary.stores.pendingSalesOrders} open Sales Orders | INR ${summary.finance.salesToday.toLocaleString('en-IN')} billed today`,
  ].join('\n');

  return env(res, { summary, alerts, digestText });
}));

// Acknowledge an alert (NEVER mutates source module documents)
router.patch('/alerts/:id/ack', canRead, asyncRoute(async (req, res) => {
  const alert = await owned(OwnerAlertV2, req.params.id, org(req));
  alert.status = 'acknowledged';
  alert.acknowledgedBy = req.user.id;
  await alert.save();
  return env(res, alert);
}));

// O4/O5: Strictly Whitelisted Read-Only Ask ERP (English / Hindi / Hinglish)
router.post('/ask', canRead, asyncRoute(async (req, res) => {
  const d = parse(z.object({ question: z.string().trim().min(2).max(240) }), req.body);
  const organizationId = org(req);
  const intent = classifyOwnerQuestionIntent(d.question);
  const summary = await buildOwnerSummary(organizationId);

  let answer = '';
  switch (intent) {
    case 'today_production':
      answer = `Today (${summary.date}): ${summary.production.goodQty} good pieces produced, ${summary.production.rejectQty} rejected (${summary.production.rejectRatePct}%), ${summary.production.delaysToday} delay log(s).`;
      break;
    case 'open_breakdowns':
      answer = `${summary.maintenance.openBreakdowns} machine breakdown ticket(s) are currently open or waiting spares.`;
      break;
    case 'today_quality':
      answer = `There are ${summary.quality.openNCRs} open NCR(s) and ${summary.quality.gaugesDueSoon} gauge(s) due calibration within 15 days.`;
      break;
    case 'tool_service_due':
      answer = `${summary.toolroom.toolsServiceDue} registered die/mould(s) have reached 80% or 100% stroke service limits.`;
      break;
    case 'today_attendance':
      answer = `Attendance today: ${summary.hr.presentToday} present out of ${summary.hr.activeEmployees} active employees.`;
      break;
    case 'pending_orders':
      answer = `${summary.stores.pendingSalesOrders} Sales Order(s) and ${summary.stores.pendingPurchaseOrders} Purchase Order(s) are open.`;
      break;
    case 'today_finance':
      answer = `Today's posted vouchers (${summary.finance.vouchersPostedToday}): Sales INR ${summary.finance.salesToday.toLocaleString('en-IN')}, Purchase INR ${summary.finance.purchaseToday.toLocaleString('en-IN')}.`;
      break;
    default:
      answer = "I can't answer that yet. Try asking about today's production, machine breakdowns, NCR/quality, die/tool stroke limits, attendance, pending orders, or today's sales/purchase.";
  }

  await OwnerQuestionLog.create({
    organizationId,
    userId: req.user.id,
    question: d.question,
    queryUsed: intent,
  });

  return env(res, { intent, answer, summary });
}));

// Order-360: Complete Order-Level Manufacturing Lifecycle, Traceability & Costing
router.get('/orders', canRead, asyncRoute(async (req, res) => {
  const orders = await listTrackableOrders(org(req));
  return env(res, { orders });
}));

router.get('/orders/:orderType/:id/trace360', canRead, asyncRoute(async (req, res) => {
  const { orderType, id } = req.params;
  if (!['sales', 'jobwork'].includes(orderType) || !validId(id)) bad('Invalid orderType or ID');
  const report = await buildOrder360Trace(org(req), orderType, id);
  if (!report) bad('Order not found', 404);
  return env(res, report);
}));

router.put('/orders/:orderType/:id/costing', canRead, asyncRoute(async (req, res) => {
  const { orderType, id } = req.params;
  if (!['sales', 'jobwork'].includes(orderType) || !validId(id)) bad('Invalid orderType or ID');
  const d = parse(
    z.object({
      materialCostOverride: z.number().min(0).nullable().optional(),
      labourCostOverride: z.number().min(0).nullable().optional(),
      machineCostOverride: z.number().min(0).nullable().optional(),
      electricityCost: z.number().min(0).default(0),
      jobWorkCost: z.number().min(0).default(0),
      otherOverheads: z.number().min(0).default(0),
      scrapRecoveryValue: z.number().min(0).default(0),
      packingCost: z.number().min(0).default(0),
      deliveredAt: z.string().nullable().optional(),
      customerAckNote: z.string().max(240).optional().default(''),
      notes: z.string().max(400).optional().default(''),
    }),
    req.body,
  );
  const cfg = await OrderCostConfigV2.findOneAndUpdate(
    { organizationId: org(req), orderType, orderId: id },
    { $set: { ...d, organizationId: org(req), orderType, orderId: id } },
    { upsert: true, new: true },
  );
  const report = await buildOrder360Trace(org(req), orderType, id);
  return env(res, { costConfig: cfg, costing: report?.costing || null });
}));

export default router;
