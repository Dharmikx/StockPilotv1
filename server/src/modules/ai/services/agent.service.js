import { z } from 'zod';
import { AIActionLog } from '../models/index.js';
import { MaterialIndent as ErpMaterialIndent, Product as ErpProduct } from '../../../models/index.js';
import { nextSequence } from '../../../lib/sequence.js';

// Phase 6: Strictly human-in-the-loop proposal -> confirm -> execute workflow.
// Zero autonomous database mutations are ever allowed without explicit user approval.

const ACTION_SPECS = {
  draft_material_indent: {
    allowedRoles: ['owner', 'admin', 'store_manager', 'store_supervisor', 'store_user'],
    schema: z.object({
      productId: z.string().min(12),
      quantity: z.number().int().positive(),
      notes: z.string().max(400).default('Drafted by Factory Intelligence AI'),
    }),
    async execute({ organizationId, userId }, data) {
      const prod = await ErpProduct.findOne({ _id: data.productId, organizationId }).select('_id name sku').lean();
      if (!prod) throw Object.assign(new Error('Product not found in organization'), { status: 404 });
      const number = await nextSequence(organizationId, 'indent', 'IND');
      const doc = await ErpMaterialIndent.create({
        organizationId,
        number,
        productId: prod._id,
        quantity: data.quantity,
        notes: data.notes,
        status: 'pending',
        requestedBy: userId,
      });
      return { summary: `Created pending Material Indent ${doc.number} for ${prod.name} (${data.quantity} pcs).`, recordId: String(doc._id) };
    },
  },
};

export async function proposeAction({ user, conversationId = null, toolName, payload }) {
  const spec = ACTION_SPECS[toolName];
  if (!spec) throw Object.assign(new Error(`Unsupported action "${toolName}"`), { status: 400 });
  if (!spec.allowedRoles.includes(user.role)) {
    throw Object.assign(new Error(`Role "${user.role}" cannot propose ${toolName}`), { status: 403 });
  }
  const parsed = spec.schema.safeParse(payload);
  if (!parsed.success) {
    throw Object.assign(new Error(parsed.error.issues.map((i) => i.message).join('; ')), { status: 400 });
  }
  const log = await AIActionLog.create({
    organizationId: user.organizationId,
    userId: user.id,
    userRole: user.role,
    conversationId,
    actionType: 'action_proposed',
    toolName,
    proposalPayload: parsed.data,
    status: 'pending_approval',
    resultSummary: `Awaiting approval for ${toolName}`,
  });
  return log.toObject();
}

export async function resolveProposal({ user, actionLogId, decision }) {
  const log = await AIActionLog.findOne({
    _id: actionLogId,
    organizationId: user.organizationId,
    actionType: 'action_proposed',
  });
  if (!log) throw Object.assign(new Error('Action proposal not found'), { status: 404 });
  if (log.status !== 'pending_approval') {
    throw Object.assign(new Error(`Proposal already ${log.status}`), { status: 409 });
  }
  const spec = ACTION_SPECS[log.toolName];
  if (!spec || !spec.allowedRoles.includes(user.role)) {
    throw Object.assign(new Error('You are not authorized to approve this action.'), { status: 403 });
  }

  if (decision === 'reject') {
    log.status = 'rejected';
    log.approvedBy = user.id;
    log.resultSummary = 'Rejected by user';
    await log.save();
    return { status: 'rejected', log: log.toObject() };
  }

  const parsed = spec.schema.safeParse(log.proposalPayload);
  if (!parsed.success) throw Object.assign(new Error('Invalid proposal payload'), { status: 400 });
  const outcome = await spec.execute({ organizationId: user.organizationId, userId: user.id }, parsed.data);
  log.status = 'executed';
  log.approvedBy = user.id;
  log.resultSummary = outcome.summary;
  await log.save();
  return { status: 'executed', outcome, log: log.toObject() };
}
