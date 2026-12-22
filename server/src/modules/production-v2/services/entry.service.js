import mongoose from 'mongoose';
import { Machine, ManufacturingWorkOrder, Operator } from '../../../models/index.js';
import { owned, transaction, validId } from '../../../lib/operations.js';
import { ProductionEntryV2, ProductionV2Audit, WorkOrderProgress } from '../models.js';
import { recalculateWorkOrderProgress, resolveOperationsDefinition } from './delay.service.js';
import { syncToolStrokesForEntry } from '../../toolroom-v2/service.js';

const SUPERVISOR_ROLES = ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user'];

function makeErr(message, status = 400, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

export async function listEntries({ organizationId, workOrderId, date, cursor, limit = 50 }) {
  const cleanLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const filter = { organizationId, isDeleted: false };
  if (workOrderId && validId(workOrderId)) filter.workOrderId = workOrderId;
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) filter.date = date;
  if (cursor && validId(cursor)) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };

  const items = await ProductionEntryV2.find(filter)
    .populate('workOrderId', 'number quantity productId')
    .populate('machineId', 'name code')
    .populate('operatorId', 'name employeeCode')
    .sort({ _id: -1 })
    .limit(cleanLimit + 1)
    .lean();

  const hasMore = items.length > cleanLimit;
  const pageItems = hasMore ? items.slice(0, cleanLimit) : items;
  const nextCursor = hasMore ? String(pageItems[pageItems.length - 1]._id) : null;

  return { entries: pageItems, nextCursor };
}

async function checkPrecedingOpOverflow({
  organizationId,
  workOrder,
  operationName,
  operationSequence,
  additionalGoodQty,
  excludeEntryId = null,
  session = null,
}) {
  const opsDef = await resolveOperationsDefinition(organizationId, workOrder, session);
  const idx = opsDef.findIndex(
    (o) =>
      o.operationName.toLowerCase() === String(operationName || '').toLowerCase() ||
      o.sequence === Number(operationSequence),
  );
  if (idx <= 0) return { exceeded: false };

  const prevOp = opsDef[idx - 1];
  const entries = await ProductionEntryV2.find({
    organizationId,
    workOrderId: workOrder._id,
    isDeleted: false,
    ...(excludeEntryId ? { _id: { $ne: excludeEntryId } } : {}),
  })
    .select('operationName operationSequence goodQty')
    .session(session)
    .lean();

  let prevGood = 0;
  let curGood = 0;
  for (const e of entries) {
    if (e.operationName === prevOp.operationName || e.operationSequence === prevOp.sequence) {
      prevGood += Number(e.goodQty || 0);
    }
    if (e.operationName === operationName || e.operationSequence === idx) {
      curGood += Number(e.goodQty || 0);
    }
  }

  const nextTotal = curGood + Number(additionalGoodQty || 0);
  if (nextTotal > prevGood) {
    return {
      exceeded: true,
      prevOpName: prevOp.operationName,
      precedingGoodQty: prevGood,
      attemptedTotal: nextTotal,
    };
  }
  return { exceeded: false };
}

export async function createEntry({ organizationId, user, payload }) {
  const existing = await ProductionEntryV2.findOne({ organizationId, requestId: payload.requestId }).lean();
  if (existing && !existing.isDeleted) {
    return { entry: existing, idempotent: true, progress: await WorkOrderProgress.findOne({ organizationId, workOrderId: existing.workOrderId }).lean() };
  }

  const workOrder = await owned(ManufacturingWorkOrder, payload.workOrderId, organizationId);
  await owned(Machine, payload.machineId, organizationId);
  if (payload.operatorId) await owned(Operator, payload.operatorId, organizationId);

  const opsDef = await resolveOperationsDefinition(organizationId, workOrder);
  const matchedOp = opsDef.find(
    (o) =>
      (payload.operationId && String(o.operationId) === String(payload.operationId)) ||
      (payload.operationName && o.operationName.toLowerCase() === payload.operationName.toLowerCase()),
  );
  const operationName = matchedOp?.operationName || payload.operationName || 'General Machining';
  const operationSequence = matchedOp?.sequence ?? Number(payload.operationSequence || 0);
  const operationId = matchedOp?.operationId || (validId(payload.operationId) ? payload.operationId : null);

  if (payload.supervisorOverride && !SUPERVISOR_ROLES.includes(user.role)) {
    throw makeErr('Only supervisors or managers can override preceding operation quantity', 403);
  }

  const overflow = await checkPrecedingOpOverflow({
    organizationId,
    workOrder,
    operationName,
    operationSequence,
    additionalGoodQty: payload.goodQty,
  });

  if (overflow.exceeded && !payload.supervisorOverride) {
    throw makeErr(
      `Total good qty (${overflow.attemptedTotal}) exceeds previous operation "${overflow.prevOpName}" output (${overflow.precedingGoodQty}). Enable Supervisor Override to proceed.`,
      422,
      { canOverride: true, ...overflow },
    );
  }

  let savedEntry = null;
  await transaction(async (session) => {
    const [doc] = await ProductionEntryV2.create(
      [
        {
          organizationId,
          workOrderId: workOrder._id,
          batchId: workOrder.batchId || null,
          operationId,
          operationSequence,
          operationName,
          machineId: payload.machineId,
          operatorId: payload.operatorId || null,
          date: payload.date,
          shift: payload.shift,
          hoursWorked: Number(payload.hoursWorked || 0),
          goodQty: payload.goodQty,
          rejectQty: payload.rejectQty || 0,
          scrapQty: payload.scrapQty || 0,
          reasonCode: payload.reasonCode || 'none',
          notes: payload.notes || '',
          source: payload.source || 'manual',
          requestId: payload.requestId,
          supervisorOverride: Boolean(payload.supervisorOverride),
          version: 1,
          createdBy: user.id,
        },
      ],
      { session },
    );
    savedEntry = doc;

    await WorkOrderProgress.updateOne(
      { organizationId, workOrderId: workOrder._id },
      {
        $setOnInsert: { organizationId, workOrderId: workOrder._id, orderNumber: workOrder.number, productId: workOrder.productId, plannedQty: workOrder.quantity },
        $inc: {
          totalGoodQty: payload.goodQty,
          totalRejectQty: payload.rejectQty || 0,
          totalScrapQty: payload.scrapQty || 0,
        },
      },
      { upsert: true, session },
    );

    await syncToolStrokesForEntry({
      organizationId,
      productionEntryId: doc._id,
      productId: workOrder.productId,
      operationName,
      goodQty: payload.goodQty,
      rejectQty: payload.rejectQty || 0,
      isDelete: false,
      session,
    });

    await ProductionV2Audit.create(
      [
        {
          organizationId,
          userId: user.id,
          action: payload.source && payload.source !== 'manual' ? 'bulk_confirm' : 'create',
          entityId: doc._id,
          requestId: payload.requestId,
          before: null,
          after: doc.toObject(),
        },
      ],
      { session },
    );
  });

  const progress = await recalculateWorkOrderProgress(organizationId, workOrder._id);
  const populated = await ProductionEntryV2.findById(savedEntry._id)
    .populate('workOrderId', 'number quantity productId')
    .populate('machineId', 'name code')
    .populate('operatorId', 'name employeeCode')
    .lean();

  return { entry: populated || savedEntry, idempotent: false, progress };
}

export async function createBulkEntries({ organizationId, user, entries = [] }) {
  const created = [];
  for (const item of entries) {
    const res = await createEntry({ organizationId, user, payload: item });
    created.push(res.entry);
  }
  return { entries: created, count: created.length };
}

export async function updateEntry({ organizationId, user, id, payload }) {
  if (!validId(id)) throw makeErr('Invalid entry ID', 400);
  const current = await ProductionEntryV2.findOne({ _id: id, organizationId, isDeleted: false });
  if (!current) throw makeErr('Production entry not found', 404);
  if (Number(payload.version) !== Number(current.version)) {
    throw makeErr('Entry was updated by someone else. Refresh and retry.', 409, { currentVersion: current.version });
  }

  const before = current.toObject();
  const nextGood = payload.goodQty ?? current.goodQty;
  const nextReject = payload.rejectQty ?? current.rejectQty;
  const nextScrap = payload.scrapQty ?? current.scrapQty;

  const deltaGood = nextGood - current.goodQty;
  const deltaReject = nextReject - current.rejectQty;
  const deltaScrap = nextScrap - current.scrapQty;

  let updatedDoc = null;
  await transaction(async (session) => {
    updatedDoc = await ProductionEntryV2.findOneAndUpdate(
      { _id: current._id, organizationId, version: payload.version, isDeleted: false },
      {
        $set: {
          goodQty: nextGood,
          rejectQty: nextReject,
          scrapQty: nextScrap,
          reasonCode: payload.reasonCode ?? current.reasonCode,
          shift: payload.shift ?? current.shift,
          notes: payload.notes ?? current.notes,
          updatedBy: user.id,
        },
        $inc: { version: 1 },
      },
      { new: true, session },
    );
    if (!updatedDoc) throw makeErr('Concurrent edit detected. Refresh and retry.', 409);

    if (deltaGood !== 0 || deltaReject !== 0 || deltaScrap !== 0) {
      await WorkOrderProgress.updateOne(
        { organizationId, workOrderId: current.workOrderId },
        { $inc: { totalGoodQty: deltaGood, totalRejectQty: deltaReject, totalScrapQty: deltaScrap } },
        { session },
      );
      const wo = await ManufacturingWorkOrder.findById(current.workOrderId).select('productId').session(session).lean();
      await syncToolStrokesForEntry({
        organizationId,
        productionEntryId: current._id,
        productId: wo?.productId,
        operationName: current.operationName,
        goodQty: nextGood,
        rejectQty: nextReject,
        isDelete: false,
        session,
      });
    }

    await ProductionV2Audit.create(
      [
        {
          organizationId,
          userId: user.id,
          action: 'update',
          entityId: current._id,
          requestId: payload.requestId || current.requestId,
          before,
          after: updatedDoc.toObject(),
        },
      ],
      { session },
    );
  });

  const progress = await recalculateWorkOrderProgress(organizationId, current.workOrderId);
  return { entry: updatedDoc, progress };
}

export async function softDeleteEntry({ organizationId, user, id }) {
  if (!validId(id)) throw makeErr('Invalid entry ID', 400);
  const current = await ProductionEntryV2.findOne({ _id: id, organizationId, isDeleted: false });
  if (!current) throw makeErr('Production entry not found', 404);

  const before = current.toObject();
  await transaction(async (session) => {
    const res = await ProductionEntryV2.findOneAndUpdate(
      { _id: current._id, organizationId, isDeleted: false },
      {
        $set: { isDeleted: true, deletedAt: new Date(), updatedBy: user.id },
        $inc: { version: 1 },
      },
      { new: true, session },
    );
    if (!res) throw makeErr('Entry already deleted', 409);

    await WorkOrderProgress.updateOne(
      { organizationId, workOrderId: current.workOrderId },
      {
        $inc: {
          totalGoodQty: -Number(current.goodQty || 0),
          totalRejectQty: -Number(current.rejectQty || 0),
          totalScrapQty: -Number(current.scrapQty || 0),
        },
      },
      { session },
    );

    const wo = await ManufacturingWorkOrder.findById(current.workOrderId).select('productId').session(session).lean();
    await syncToolStrokesForEntry({
      organizationId,
      productionEntryId: current._id,
      productId: wo?.productId,
      operationName: current.operationName,
      goodQty: 0,
      rejectQty: 0,
      isDelete: true,
      session,
    });

    await ProductionV2Audit.create(
      [
        {
          organizationId,
          userId: user.id,
          action: 'delete',
          entityId: current._id,
          requestId: current.requestId,
          before,
          after: res.toObject(),
        },
      ],
      { session },
    );
  });

  const progress = await recalculateWorkOrderProgress(organizationId, current.workOrderId);
  return { deletedId: String(current._id), progress };
}
