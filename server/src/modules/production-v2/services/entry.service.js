import mongoose from 'mongoose';
import {
  Machine,
  ManufacturingWorkOrder,
  Operator,
  ProcessRouting,
  ProductionBatch,
  ProductionRecord,
  SetupExecution,
  SetupRework,
  SetupTransfer,
} from '../../../models/index.js';
import { owned, transaction, validId } from '../../../lib/operations.js';
import { computeShiftHours, normalizeTimeHHMM, syncAttendanceFromProduction } from '../../../lib/peopleSync.js';
import { ProductionEntryV2, ProductionV2Audit, WorkOrderProgress } from '../models.js';
import { recalculateWorkOrderProgress, resolveOperationsDefinition } from './delay.service.js';
import { syncToolStrokesForEntry } from '../../toolroom-v2/service.js';

const SUPERVISOR_ROLES = ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user'];

function makeErr(message, status = 400, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

async function resolveLinkedBatch(organizationId, workOrder, session = null) {
  if (!workOrder) return null;
  if (workOrder.batchId) {
    const b = await ProductionBatch.findOne({ _id: workOrder.batchId, organizationId }).session(session || null);
    if (b) return b;
  }
  if (workOrder.orderId) {
    const b = await ProductionBatch.findOne({
      organizationId,
      orderId: workOrder.orderId,
      productId: workOrder.productId,
    })
      .sort({ createdAt: -1 })
      .session(session || null);
    if (b) return b;
  }
  return null;
}

async function resolveMatchingSetup(organizationId, batch, { operationId, operationName, operationSequence }, session = null) {
  if (!batch?.routingId) return null;
  const setups = await SetupExecution.find({ organizationId, batchId: batch._id })
    .sort({ sequence: 1 })
    .session(session || null);
  if (!setups.length) return null;

  if (operationId) {
    const byId = setups.find((s) => String(s.setupStepId) === String(operationId));
    if (byId) return byId;
  }
  // Match by setup name via ProcessRouting
  const routing = await ProcessRouting.findOne({ _id: batch.routingId, organizationId }).session(session || null).lean();
  if (routing?.steps?.length && operationName) {
    const low = String(operationName).trim().toLowerCase();
    const stepByName = routing.steps.find((st) => String(st.name || '').trim().toLowerCase() === low || String(st.name || '').toLowerCase().includes(low));
    if (stepByName) {
      const hit = setups.find((s) => String(s.setupStepId) === String(stepByName._id));
      if (hit) return hit;
    }
    // Check "setup 1", "setup-2", "step 1"
    const m = low.match(/(?:setup|step|op)[\s\-_]*(\d+)/i);
    if (m) {
      const seq = Number(m[1]) - 1;
      const hit = setups.find((s) => s.sequence === seq);
      if (hit) return hit;
    }
  }
  if (Number.isInteger(operationSequence)) {
    const bySeq = setups.find((s) => s.sequence === operationSequence);
    if (bySeq) return bySeq;
  }
  return setups[0];
}

async function recomputeLegacyOrRoutedBatch(organizationId, batch, session = null) {
  if (!batch) return;
  if (batch.routingId) {
    const last = await SetupExecution.findOne({ organizationId, batchId: batch._id })
      .sort({ sequence: -1 })
      .session(session || null);
    if (!last) return;
    const [sums, recoveries] = await Promise.all([
      ProductionRecord.aggregate([
        { $match: { organizationId: batch.organizationId, batchId: batch._id, setupStepId: last.setupStepId } },
        { $group: { _id: null, ok: { $sum: '$okQuantity' }, reject: { $sum: '$rejectedQuantity' }, rework: { $sum: '$reworkQuantity' } } },
      ]).session(session || null),
      SetupRework.aggregate([
        { $match: { organizationId: batch.organizationId, batchId: batch._id, setupStepId: last.setupStepId } },
        { $group: { _id: null, ok: { $sum: '$recoveredOk' }, reject: { $sum: '$rejected' } } },
      ]).session(session || null),
    ]);
    const t = sums[0] || { ok: 0, reject: 0, rework: 0 };
    const rw = recoveries[0] || { ok: 0, reject: 0 };
    const ok = Math.max(0, t.ok + rw.ok);
    const rej = Math.max(0, t.reject + rw.reject);
    const rew = Math.max(0, t.rework - rw.ok - rw.reject);
    await ProductionBatch.updateOne(
      { _id: batch._id, organizationId },
      { $set: { actualQuantityProduced: ok + rej + rew, rejectedQuantity: rej, reworkQuantity: rew, status: 'running' } },
      { session: session || undefined },
    );
  } else {
    const sums = await ProductionRecord.aggregate([
      { $match: { organizationId: batch.organizationId, batchId: batch._id } },
      { $group: { _id: null, ok: { $sum: '$okQuantity' }, reject: { $sum: '$rejectedQuantity' }, rework: { $sum: '$reworkQuantity' } } },
    ]).session(session || null);
    const t = sums[0] || { ok: 0, reject: 0, rework: 0 };
    await ProductionBatch.updateOne(
      { _id: batch._id, organizationId },
      { $set: { actualQuantityProduced: t.ok + t.reject + t.rework, rejectedQuantity: t.reject, reworkQuantity: t.rework, status: 'running' } },
      { session: session || undefined },
    );
  }
}

export async function listEntries({ organizationId, workOrderId, date, cursor, limit = 50 }) {
  const cleanLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const filter = { organizationId, isDeleted: false };
  if (workOrderId && validId(workOrderId)) filter.workOrderId = workOrderId;
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) filter.date = date;
  if (cursor && validId(cursor)) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };

  const items = await ProductionEntryV2.find(filter)
    .populate('workOrderId', 'number quantity productId')
    .populate('batchId', 'batchNumber')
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

  const normIn = normalizeTimeHHMM(payload.inTime);
  const normOut = normalizeTimeHHMM(payload.outTime);
  const hrsObj = normIn && normOut ? computeShiftHours(normIn, normOut, 8) : { totalHours: Number(payload.hoursWorked || 0), overtimeHours: 0 };
  const totalQty = Number(payload.goodQty || 0) + Number(payload.rejectQty || 0) + Number(payload.scrapQty || 0);

  let savedEntry = null;
  let linkedBatch = null;
  let autoTransferredQty = 0;

  await transaction(async (session) => {
    linkedBatch = await resolveLinkedBatch(organizationId, workOrder, session);
    const matchedSetup = linkedBatch
      ? await resolveMatchingSetup(organizationId, linkedBatch, { operationId, operationName, operationSequence }, session)
      : null;

    const [doc] = await ProductionEntryV2.create(
      [
        {
          organizationId,
          workOrderId: workOrder._id,
          batchId: linkedBatch?._id || workOrder.batchId || null,
          operationId,
          operationSequence,
          operationName,
          machineId: payload.machineId,
          operatorId: payload.operatorId || null,
          date: payload.date,
          shift: payload.shift,
          inTime: normIn,
          outTime: normOut,
          hoursWorked: hrsObj.totalHours,
          overtimeHours: hrsObj.overtimeHours,
          goodQty: payload.goodQty,
          rejectQty: payload.rejectQty || 0,
          scrapQty: payload.scrapQty || 0,
          reasonCode: payload.reasonCode || 'none',
          notes: payload.notes || '',
          source: payload.source || 'manual',
          requestId: payload.requestId,
          supervisorOverride: Boolean(payload.supervisorOverride),
          linkedSetupStepId: matchedSetup?.setupStepId || null,
          version: 1,
          createdBy: user.id,
        },
      ],
      { session },
    );
    savedEntry = doc;

    // SYNC TO PRODUCTION BATCH + SETUP EXECUTION + PRODUCTION RECORD (-/+ Qty on Setups!)
    if (linkedBatch && payload.operatorId) {
      if (matchedSetup) {
        // Deduct from Setup waiting/pending quantity by incrementing processedQuantity
        const updatedSetup = await SetupExecution.findOneAndUpdate(
          { _id: matchedSetup._id, organizationId },
          { $inc: { processedQuantity: totalQty } },
          { new: true, session },
        );
        // Optionally auto-transfer OK qty straight into the next setup (-20 from Setup 1, +20 into Setup 2)
        if (payload.autoTransferToNextSetup && Number(payload.goodQty || 0) > 0 && updatedSetup) {
          const nextSetup = await SetupExecution.findOne({
            organizationId,
            batchId: linkedBatch._id,
            sequence: updatedSetup.sequence + 1,
          }).session(session);
          if (nextSetup) {
            await SetupExecution.updateOne(
              { _id: updatedSetup._id, organizationId },
              { $inc: { transferredQuantity: payload.goodQty } },
              { session },
            );
            await SetupExecution.updateOne(
              { _id: nextSetup._id, organizationId },
              { $inc: { receivedQuantity: payload.goodQty } },
              { session },
            );
            await SetupTransfer.create(
              [
                {
                  organizationId,
                  batchId: linkedBatch._id,
                  fromSetupStepId: updatedSetup.setupStepId,
                  toSetupStepId: nextSetup.setupStepId,
                  quantity: payload.goodQty,
                  actorId: user.id,
                },
              ],
              { session },
            );
            autoTransferredQty = Number(payload.goodQty);
          }
        }
      }

      const [linkedRec] = await ProductionRecord.create(
        [
          {
            organizationId,
            batchId: linkedBatch._id,
            setupStepId: matchedSetup?.setupStepId || null,
            machineId: payload.machineId,
            operatorId: payload.operatorId,
            recordDate: payload.date,
            inTime: normIn,
            outTime: normOut,
            hoursWorked: hrsObj.totalHours,
            overtimeHours: hrsObj.overtimeHours,
            sourceEntryV2Id: doc._id,
            quantity: totalQty,
            okQuantity: Number(payload.goodQty || 0),
            rejectedQuantity: Number(payload.rejectQty || 0),
            reworkQuantity: Number(payload.scrapQty || 0),
            shift: payload.shift,
            notes: `[Fast Shopfloor ${workOrder.number}] ${payload.notes || ''}`.trim(),
          },
        ],
        { session },
      );

      await ProductionEntryV2.updateOne(
        { _id: doc._id },
        { $set: { linkedProductionRecordId: linkedRec._id, autoTransferredQty } },
        { session },
      );
      await recomputeLegacyOrRoutedBatch(organizationId, linkedBatch, session);
    }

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

  // Auto-sync Attendance if operator + in/out time provided
  let attendanceSynced = false;
  if (payload.operatorId && normIn && normOut) {
    const syncRes = await syncAttendanceFromProduction({
      organizationId,
      operatorId: payload.operatorId,
      recordDate: payload.date,
      inTime: normIn,
      outTime: normOut,
      shift: payload.shift,
      actorId: user.id,
      source: 'fast_shopfloor',
    }).catch(() => null);
    if (syncRes) {
      attendanceSynced = true;
      await ProductionEntryV2.updateOne(
        { _id: savedEntry._id },
        { $set: { attendanceSynced: true, overtimeHours: syncRes.overtimeHours } },
      );
      if (savedEntry.linkedProductionRecordId) {
        await ProductionRecord.updateOne(
          { _id: savedEntry.linkedProductionRecordId },
          { $set: { attendanceSynced: true, employeeId: syncRes.employee._id, overtimeHours: syncRes.overtimeHours } },
        );
      }
    }
  }

  const progress = await recalculateWorkOrderProgress(organizationId, workOrder._id);
  const populated = await ProductionEntryV2.findById(savedEntry._id)
    .populate('workOrderId', 'number quantity productId')
    .populate('batchId', 'batchNumber')
    .populate('machineId', 'name code')
    .populate('operatorId', 'name employeeCode')
    .lean();

  return { entry: populated || savedEntry, idempotent: false, progress, attendanceSynced, autoTransferredQty };
}

export async function createBulkEntries({ organizationId, user, entries = [] }) {
  const created = [];
  for (const item of entries) {
    const res = await createEntry({ organizationId, user, payload: item });
    created.push(res.entry);
  }
  return { entries: created, count: created.length };
}

export async function transferBetweenSetups({ organizationId, user, workOrderId, fromSetupStepId, quantity }) {
  const wo = await owned(ManufacturingWorkOrder, workOrderId, organizationId);
  const batch = await resolveLinkedBatch(organizationId, wo);
  if (!batch || !batch.routingId) throw makeErr('No routed production batch linked to this work order', 422);

  const from = await SetupExecution.findOne({ organizationId, batchId: batch._id, setupStepId: fromSetupStepId });
  if (!from) throw makeErr('Source setup not found on linked batch', 404);
  const next = await SetupExecution.findOne({ organizationId, batchId: batch._id, sequence: from.sequence + 1 });
  if (!next) throw makeErr('This is already the final setup — no next setup to transfer to', 422);

  const transfer = await transaction(async (session) => {
    const [sums, recovered] = await Promise.all([
      ProductionRecord.aggregate([
        { $match: { organizationId: batch.organizationId, batchId: batch._id, setupStepId: from.setupStepId } },
        { $group: { _id: null, ok: { $sum: '$okQuantity' } } },
      ]).session(session),
      SetupRework.aggregate([
        { $match: { organizationId: batch.organizationId, batchId: batch._id, setupStepId: from.setupStepId } },
        { $group: { _id: null, ok: { $sum: '$recoveredOk' } } },
      ]).session(session),
    ]);
    const ok = (sums[0]?.ok || 0) + (recovered[0]?.ok || 0);
    const changed = await SetupExecution.updateOne(
      { _id: from._id, transferredQuantity: { $lte: ok - quantity } },
      { $inc: { transferredQuantity: quantity } },
      { session },
    );
    if (changed.modifiedCount !== 1) throw makeErr('Insufficient untransferred OK parts on this setup', 409);
    await SetupExecution.updateOne({ _id: next._id }, { $inc: { receivedQuantity: quantity } }, { session });
    const [doc] = await SetupTransfer.create(
      [{ organizationId, batchId: batch._id, fromSetupStepId: from.setupStepId, toSetupStepId: next.setupStepId, quantity, actorId: user.id }],
      { session },
    );
    return doc;
  });
  return { transfer, batchId: batch._id };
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
      if (current.linkedProductionRecordId) {
        await ProductionRecord.updateOne(
          { _id: current.linkedProductionRecordId, organizationId },
          {
            $set: {
              quantity: nextGood + nextReject + nextScrap,
              okQuantity: nextGood,
              rejectedQuantity: nextReject,
              reworkQuantity: nextScrap,
            },
          },
          { session },
        );
        if (current.linkedSetupStepId && current.batchId) {
          await SetupExecution.updateOne(
            { organizationId, batchId: current.batchId, setupStepId: current.linkedSetupStepId },
            { $inc: { processedQuantity: deltaGood + deltaReject + deltaScrap } },
            { session },
          );
          const batch = await ProductionBatch.findOne({ _id: current.batchId, organizationId }).session(session);
          await recomputeLegacyOrRoutedBatch(organizationId, batch, session);
        }
      }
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
  const totalQty = Number(current.goodQty || 0) + Number(current.rejectQty || 0) + Number(current.scrapQty || 0);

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

    // Reverse linked ProductionRecord, SetupExecution (-/+ qty), and ProductionBatch!
    if (current.linkedProductionRecordId) {
      await ProductionRecord.deleteOne({ _id: current.linkedProductionRecordId, organizationId }).session(session);
    }
    if (current.linkedSetupStepId && current.batchId) {
      const exec = await SetupExecution.findOneAndUpdate(
        { organizationId, batchId: current.batchId, setupStepId: current.linkedSetupStepId },
        {
          $inc: {
            processedQuantity: -totalQty,
            ...(current.autoTransferredQty > 0 ? { transferredQuantity: -current.autoTransferredQty } : {}),
          },
        },
        { new: true, session },
      );
      if (exec && current.autoTransferredQty > 0) {
        await SetupExecution.updateOne(
          { organizationId, batchId: current.batchId, sequence: exec.sequence + 1 },
          { $inc: { receivedQuantity: -current.autoTransferredQty } },
          { session },
        );
      }
      const batch = await ProductionBatch.findOne({ _id: current.batchId, organizationId }).session(session);
      await recomputeLegacyOrRoutedBatch(organizationId, batch, session);
    }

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
