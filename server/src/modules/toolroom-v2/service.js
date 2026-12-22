import { Organization } from '../../models/index.js';
import { DieToolRegister, DieToolUsage } from './models.js';

export function computeToolStrokeAlert(strokesSinceService, serviceLimit, warnAtPct = 80) {
  const limit = Math.max(1, Number(serviceLimit || 1));
  const used = Math.max(0, Number(strokesSinceService || 0));
  const pct = (used / limit) * 100;
  if (pct >= 100) return 'overdue_100';
  if (pct >= Number(warnAtPct || 80)) return 'warning_80';
  return 'ok';
}

export function computeStrokesForQty(goodQty = 0, rejectQty = 0, cavities = 1) {
  const totalParts = Math.max(0, Number(goodQty || 0)) + Math.max(0, Number(rejectQty || 0));
  const cav = Math.max(1, Number(cavities || 1));
  return Math.ceil(totalParts / cav);
}

/**
 * T3 hook: called inside ProductionEntryV2 create / update / delete transactions.
 * Finds matching registered dies/moulds by operation/product and updates stroke counters cleanly.
 */
export async function syncToolStrokesForEntry({ organizationId, productionEntryId, productId, operationName, goodQty, rejectQty, isDelete = false, session = null }) {
  const comp = await Organization.findById(organizationId).select('featureFlags').session(session).lean();
  if (comp?.featureFlags?.toolroomV2 === false) return [];

  const tools = await DieToolRegister.find({
    organizationId,
    isDeleted: false,
    status: { $ne: 'scrapped' },
    $or: [{ productIds: productId }, ...(operationName ? [{ operationName }] : [])],
  }).session(session);

  if (!tools.length) return [];

  const updated = [];
  for (const tool of tools) {
    const existing = await DieToolUsage.findOne({ organizationId, productionEntryId, toolId: tool._id }).session(session);
    const targetStrokes = isDelete ? 0 : computeStrokesForQty(goodQty, rejectQty, tool.cavities);
    const prevStrokes = existing?.strokes || 0;
    const delta = targetStrokes - prevStrokes;
    if (delta === 0) continue;

    await DieToolUsage.findOneAndUpdate(
      { organizationId, productionEntryId, toolId: tool._id },
      { $set: { strokes: targetStrokes, at: new Date() } },
      { upsert: true, session },
    );

    tool.strokesSinceService = Math.max(0, Number(tool.strokesSinceService || 0) + delta);
    tool.totalStrokes = Math.max(0, Number(tool.totalStrokes || 0) + delta);
    tool.nextAlert = computeToolStrokeAlert(tool.strokesSinceService, tool.serviceLimit, tool.warnAtPct);
    await tool.save({ session });
    updated.push(tool);
  }
  return updated;
}
