import { Router } from 'express';
import { z } from 'zod';
import { Machine, ManufacturingWorkOrder, Organization, Product } from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { owned, validId } from '../../lib/operations.js';
import { DieToolIssue, DieToolRegister, DieToolService } from './models.js';
import { computeToolStrokeAlert } from './service.js';

const router = Router();
const org = (req) => req.user.organizationId;
const WRITE_ROLES = ['owner', 'admin', 'store_manager', 'store_supervisor', 'store_user', 'production_manager', 'production_user'];
const READ_ROLES = [...WRITE_ROLES, 'production_supervisor', 'quality_manager'];
const canRead = permit(...READ_ROLES);
const canWrite = permit(...WRITE_ROLES);

const idSchema = z.string().refine(validId, 'Invalid ID');
const env = (res, data = {}, status = 200) => res.status(status).json({ ok: true, data, error: null });
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

router.use(asyncRoute(async (req, res, next) => {
  const comp = await Organization.findById(org(req)).select('featureFlags').lean();
  if (comp?.featureFlags?.toolroomV2 === false) {
    return res.status(403).json({ ok: false, data: null, error: 'Toolroom v2 (Dies & Stroke Life) is disabled in Settings.' });
  }
  return next();
}));

router.get('/context', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const [products, machines, workOrders] = await Promise.all([
    Product.find({ organizationId, active: true }).select('name sku').lean(),
    Machine.find({ organizationId }).select('name code').lean(),
    ManufacturingWorkOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } }).select('number productId quantity').lean(),
  ]);
  return env(res, { products, machines, workOrders });
}));

router.get('/tools', canRead, asyncRoute(async (req, res) => {
  const tools = await DieToolRegister.find({ organizationId: org(req), isDeleted: false }).populate('productIds', 'name sku').sort({ nextAlert: -1, strokesSinceService: -1 }).lean();
  return env(res, { tools });
}));

router.post('/tools', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      code: z.string().trim().min(1).max(60),
      name: z.string().trim().min(1).max(160),
      type: z.enum(['die', 'mould', 'jig', 'fixture', 'insert_holder', 'other']).default('die'),
      productIds: z.array(idSchema).default([]),
      operationName: z.string().max(120).default(''),
      location: z.string().max(100).default('Tool Crib'),
      cavities: z.number().int().min(1).default(1),
      strokesSinceService: z.number().int().min(0).default(0),
      totalStrokes: z.number().int().min(0).default(0),
      serviceLimit: z.number().int().min(1).default(50000),
      warnAtPct: z.number().min(10).max(100).default(80),
    }),
    req.body,
  );
  const nextAlert = computeToolStrokeAlert(d.strokesSinceService, d.serviceLimit, d.warnAtPct);
  const tool = await DieToolRegister.create({ ...d, totalStrokes: Math.max(d.totalStrokes, d.strokesSinceService), nextAlert, organizationId: org(req) });
  return env(res, { tool }, 201);
}));

router.post('/tools/:id/issue', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ issuedTo: z.string().min(1), machineId: idSchema.optional().nullable(), notes: z.string().default('') }), req.body);
  const tool = await DieToolRegister.findOne({ _id: req.params.id, organizationId: org(req), isDeleted: false });
  if (!tool) bad('Tool / Die not found', 404);
  if (tool.status === 'in_service') bad('Tool is currently under repair/service', 422);
  tool.status = 'issued';
  await tool.save();
  const issue = await DieToolIssue.create({ ...d, toolId: tool._id, organizationId: org(req) });
  return env(res, { tool, issue }, 201);
}));

router.post('/tools/:id/return', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ condition: z.enum(['good', 'worn', 'damaged']).default('good'), notes: z.string().default('') }), req.body);
  const tool = await DieToolRegister.findOne({ _id: req.params.id, organizationId: org(req), isDeleted: false });
  if (!tool) bad('Tool / Die not found', 404);
  tool.status = d.condition === 'damaged' ? 'in_service' : 'available';
  await tool.save();
  const openIssue = await DieToolIssue.findOne({ organizationId: org(req), toolId: tool._id, inAt: null }).sort({ outAt: -1 });
  if (openIssue) {
    openIssue.inAt = new Date();
    openIssue.condition = d.condition;
    openIssue.notes = d.notes || openIssue.notes;
    await openIssue.save();
  }
  return env(res, { tool });
}));

router.get('/services', canRead, asyncRoute(async (req, res) => env(res, { services: await DieToolService.find({ organizationId: org(req) }).populate('toolId', 'code name').sort({ startedAt: -1 }).limit(50).lean() })));
router.post('/services', canWrite, asyncRoute(async (req, res) => {
  const d = parse(z.object({ toolId: idSchema, serviceType: z.enum(['pm_service', 'regrind', 'repair', 'cavity_polish']).default('pm_service'), problem: z.string().min(2), action: z.string().default(''), cost: z.number().min(0).default(0), downtimeMinutes: z.number().int().min(0).default(0), closeImmediately: z.boolean().default(true) }), req.body);
  const tool = await owned(DieToolRegister, d.toolId, org(req));
  const svc = await DieToolService.create({
    ...d,
    organizationId: org(req),
    strokesAtService: tool.strokesSinceService || 0,
    status: d.closeImmediately ? 'closed' : 'open',
    endAt: d.closeImmediately ? new Date() : null,
  });
  await DieToolRegister.updateOne(
    { _id: tool._id },
    { $set: d.closeImmediately ? { status: 'available', strokesSinceService: 0, nextAlert: 'ok' } : { status: 'in_service' } },
  );
  return env(res, { service: svc }, 201);
}));

// T4 & T6 Alerts + Work Order Readiness Check
router.get('/alerts', canRead, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const [tools, openWOs] = await Promise.all([
    DieToolRegister.find({ organizationId, isDeleted: false }).populate('productIds', 'name sku').lean(),
    ManufacturingWorkOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } }).populate('productId', 'name sku').lean(),
  ]);

  const serviceAlerts = tools.filter((t) => t.nextAlert !== 'ok' || t.status === 'in_service');
  const planningWarnings = [];
  for (const wo of openWOs) {
    const blocked = tools.filter((t) => t.productIds.some((p) => String(p._id) === String(wo.productId?._id || wo.productId)) && (t.status === 'in_service' || t.nextAlert === 'overdue_100' || t.nextAlert === 'warning_80'));
    for (const b of blocked) {
      planningWarnings.push({ workOrderNumber: wo.number, productName: wo.productId?.name || '', toolCode: b.code, toolName: b.name, reason: b.status === 'in_service' ? 'Under Repair/Service' : `${b.strokesSinceService}/${b.serviceLimit} strokes (${b.nextAlert})` });
    }
  }
  return env(res, { serviceAlerts, planningWarnings });
}));

export default router;
