import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Conversation, Message, KnowledgeDocument, AIQuotaConfig, AIActionLog } from './models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { validId } from '../../lib/operations.js';
import { getAIConfig } from './config/ai.config.js';
import { isAnyProviderConfigured } from './services/modelRouter.service.js';
import { getUsageSummary } from './services/usage.service.js';
import { ingestKnowledgeDocument, deleteKnowledgeDocument } from './services/rag.service.js';
import { runChatSSE } from './services/chat.service.js';
import { proposeAction, resolveProposal } from './services/agent.service.js';
import { aiChatRateLimit, aiUploadRateLimit } from './middleware/aiRateLimit.js';

const router = Router();
const org = (req) => req.user.organizationId;
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

const DOC_UPLOAD_ROLES = [
  'owner',
  'admin',
  'production_manager',
  'production_supervisor',
  'quality_manager',
  'store_manager',
  'hr_manager',
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: getAIConfig().maxUploadBytes },
  fileFilter: (req, file, cb) => {
    const allowed = [
      'application/pdf',
      'text/plain',
      'text/markdown',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (allowed.includes(file.mimetype)) return cb(null, true);
    return cb(Object.assign(new Error('Supported files: PDF, TXT, MD, or DOCX (max 10 MB).'), { status: 400 }));
  },
});

// Company-wide feature gate (uses cached req.featureFlags — zero extra DB query)
router.use((req, res, next) => {
  if (req.featureFlags?.factoryAI === false) {
    return res.status(403).json({ error: 'Factory Intelligence AI is disabled in company Settings.' });
  }
  return next();
});

router.get('/health', (req, res) => {
  const cfg = getAIConfig();
  res.json({
    ok: true,
    enabled: cfg.enabled,
    configured: isAnyProviderConfigured(),
    primaryProvider: cfg.primaryProvider,
    modelFast: cfg.models.fast,
    role: req.user.role,
  });
});

// Streaming Chat (SSE)
router.post('/chat', aiChatRateLimit, asyncRoute(async (req, res) => {
  if (req.user.role === 'viewer') bad('Pending accounts cannot access Factory Intelligence.', 403);
  const d = parse(
    z.object({
      conversationId: z.string().refine(validId, 'Invalid conversation ID').optional().nullable(),
      message: z.string().trim().min(1).max(4000),
      moduleContext: z.string().trim().max(80).optional().default('Dashboard'),
      machineContext: z.string().trim().max(160).optional().nullable(),
    }),
    req.body,
  );
  await runChatSSE({
    req,
    res,
    user: req.user,
    conversationId: d.conversationId || null,
    messageText: d.message,
    moduleContext: d.moduleContext,
    machineContext: d.machineContext || null,
  });
}));

// Conversations (strictly scoped to current user + tenant!)
router.get('/conversations', asyncRoute(async (req, res) => {
  const items = await Conversation.find({
    organizationId: org(req),
    userId: req.user.id,
    archived: false,
  })
    .sort({ lastMessageAt: -1 })
    .limit(50)
    .lean();
  res.json({ items });
}));

router.post('/conversations', asyncRoute(async (req, res) => {
  const d = parse(z.object({ title: z.string().trim().max(120).optional(), moduleContext: z.string().trim().max(80).optional() }), req.body || {});
  const doc = await Conversation.create({
    organizationId: org(req),
    userId: req.user.id,
    title: d.title || 'New Conversation',
    moduleContext: d.moduleContext || 'Dashboard',
  });
  res.status(201).json(doc);
}));

router.get('/conversations/:id/messages', asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) bad('Invalid conversation ID');
  const conv = await Conversation.findOne({ _id: req.params.id, organizationId: org(req), userId: req.user.id, archived: false }).lean();
  if (!conv) bad('Conversation not found', 404);
  const items = await Message.find({ organizationId: org(req), conversationId: conv._id, userId: req.user.id })
    .sort({ createdAt: 1 })
    .limit(200)
    .lean();
  res.json({ conversation: conv, items });
}));

router.delete('/conversations/:id', asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) bad('Invalid conversation ID');
  const conv = await Conversation.findOneAndUpdate(
    { _id: req.params.id, organizationId: org(req), userId: req.user.id },
    { $set: { archived: true } },
    { new: true },
  );
  if (!conv) bad('Conversation not found', 404);
  res.json({ ok: true });
}));

// Knowledge Base (Org + Global Verified Manuals / SOPs)
router.get('/knowledge', asyncRoute(async (req, res) => {
  const filter = { $or: [{ organizationId: org(req) }, { scope: 'global' }] };
  if (!['owner', 'admin'].includes(req.user.role)) {
    filter.approvalStatus = 'approved';
    filter.accessRoles = req.user.role;
  }
  const items = await KnowledgeDocument.find(filter)
    .select('-cloudinaryPublicId')
    .sort({ scope: 1, createdAt: -1 })
    .limit(100)
    .lean();
  res.json({ items });
}));

router.post('/knowledge', permit(...DOC_UPLOAD_ROLES), aiUploadRateLimit, upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) bad('Attach a PDF, TXT, MD, or DOCX file.');
  const meta = {
    title: String(req.body?.title || '').trim(),
    documentType: ['manual', 'sop', 'drawing_spec', 'quality_std', 'maintenance_guide', 'controller_ref', 'other'].includes(req.body?.documentType) ? req.body.documentType : 'sop',
    machineManufacturer: String(req.body?.machineManufacturer || '').trim(),
    machineModel: String(req.body?.machineModel || '').trim(),
    controllerType: String(req.body?.controllerType || '').trim(),
    controllerVersion: String(req.body?.controllerVersion || '').trim(),
    department: String(req.body?.department || 'General').trim(),
    revision: String(req.body?.revision || 'Rev A').trim(),
    scope: req.body?.scope === 'global' ? 'global' : 'org',
  };
  const result = await ingestKnowledgeDocument({ organizationId: org(req), user: req.user, file: req.file, meta });
  res.status(result.duplicate ? 200 : 201).json(result);
}));

router.delete('/knowledge/:id', permit(...DOC_UPLOAD_ROLES), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) bad('Invalid document ID');
  res.json(await deleteKnowledgeDocument({ organizationId: org(req), user: req.user, documentId: req.params.id }));
}));

// Usage & Quota Accounting
router.get('/usage', permit('owner', 'admin'), asyncRoute(async (req, res) => {
  const monthKey = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : undefined;
  res.json(await getUsageSummary(org(req), monthKey));
}));

router.put('/quota', permit('owner', 'admin'), asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      enabled: z.boolean().optional(),
      monthlyTokenLimit: z.number().int().min(0).optional(),
      dailyUserRequestLimit: z.number().int().min(1).optional(),
      maxConcurrentRequests: z.number().int().min(1).max(50).optional(),
    }),
    req.body,
  );
  const doc = await AIQuotaConfig.findOneAndUpdate(
    { organizationId: org(req) },
    { $set: { ...d, updatedBy: req.user.id } },
    { upsert: true, new: true },
  ).lean();
  res.json(doc);
}));

// Phase 6: Human-in-the-loop Action Proposals
router.get('/actions', asyncRoute(async (req, res) => {
  const items = await AIActionLog.find({
    organizationId: org(req),
    actionType: 'action_proposed',
    ...(['owner', 'admin'].includes(req.user.role) ? {} : { userId: req.user.id }),
  })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();
  res.json({ items });
}));

router.post('/actions/propose', asyncRoute(async (req, res) => {
  const d = parse(z.object({ toolName: z.string(), payload: z.any(), conversationId: z.string().optional().nullable() }), req.body);
  res.status(201).json(await proposeAction({ user: req.user, conversationId: d.conversationId || null, toolName: d.toolName, payload: d.payload }));
}));

router.post('/actions/:id/resolve', asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) bad('Invalid action ID');
  const d = parse(z.object({ decision: z.enum(['approve', 'reject']) }), req.body);
  res.json(await resolveProposal({ user: req.user, actionLogId: req.params.id, decision: d.decision }));
}));

export default router;
