import { ManufacturingBOM, ManufacturingWorkOrder, Organization, ProcessRouting } from '../../../models/index.js';
import { ProductionEntryV2, WorkOrderProgress } from '../models.js';
import { getWorkOrderMaterialAndFlags, evaluateRejectionSpikes } from './material.service.js';

const SHIFT_MINUTES = 480; // Standard 8-hour shift for standard-time capacity fallback
const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export function addWorkingDays(baseDate, workingDaysToAdd) {
  const days = Math.max(0, Math.ceil(Number(workingDaysToAdd || 0)));
  const d = new Date(baseDate);
  d.setUTCHours(18, 0, 0, 0);
  let added = 0;
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0) added += 1; // 6-day factory week (Mon-Sat)
  }
  return d;
}

export function workingDaysBetween(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  start.setUTCHours(0, 0, 0, 0);
  end.setUTCHours(0, 0, 0, 0);
  if (end.getTime() === start.getTime()) return 0;
  const forward = end > start;
  const step = forward ? 1 : -1;
  const cursor = new Date(start);
  let count = 0;
  let guard = 0;
  while (cursor.getTime() !== end.getTime() && guard < 1500) {
    cursor.setUTCDate(cursor.getUTCDate() + step);
    if (cursor.getUTCDay() !== 0) count += step;
    guard += 1;
  }
  return count;
}

/**
 * Pure F3 rules engine: calculates daily rate (7 working days), remaining days needed,
 * expected finish date, Green/Yellow/Red risk, and explicit delay reasons.
 */
export function computeDelayMetrics({
  workOrder,
  operationsDef = [],
  entries30d = [],
  materialShortageCount = 0,
  consumptionAlerts = [],
  rejectionSpikes = [],
  todayStr = new Date().toISOString().slice(0, 10),
}) {
  const plannedQty = Number(workOrder?.quantity || 0);
  const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

  // Collect last 7 working dates (excluding Sunday) up to todayStr
  const recentWorkDates = new Set();
  const cursor = new Date(todayDate);
  let safety = 0;
  while (recentWorkDates.size < 7 && safety < 30) {
    if (cursor.getUTCDay() !== 0) recentWorkDates.add(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    safety += 1;
  }
  const last2WorkDates = Array.from(recentWorkDates).slice(0, 2);

  // Merge operations from BOM/Routing definition plus any ad-hoc operation seen in entries
  const opMap = new Map();
  operationsDef.forEach((op, idx) => {
    const name = op.operationName || op.name || `Operation ${idx + 1}`;
    const key = op.operationId ? String(op.operationId) : name.toLowerCase();
    opMap.set(key, {
      operationId: op.operationId || null,
      operationName: name,
      sequence: op.sequence ?? idx,
      standardCycleMinutes: Number(op.standardCycleMinutes || op.cycleMinutes || 0),
      goodQty: 0,
      rejectQty: 0,
      scrapQty: 0,
      recentGoodQty: 0,
      lastEntryDate: null,
    });
  });

  let totalRejectQty = 0;
  let totalScrapQty = 0;
  let latestEntryAnyOp = null;

  for (const e of entries30d) {
    const opName = e.operationName || 'General Machining';
    const keyById = e.operationId ? String(e.operationId) : null;
    let bucket = (keyById && opMap.get(keyById)) || opMap.get(opName.toLowerCase());
    if (!bucket) {
      bucket = {
        operationId: e.operationId || null,
        operationName: opName,
        sequence: opMap.size,
        standardCycleMinutes: 0,
        goodQty: 0,
        rejectQty: 0,
        scrapQty: 0,
        recentGoodQty: 0,
        lastEntryDate: null,
      };
      opMap.set(keyById || opName.toLowerCase(), bucket);
    }
    const g = Number(e.goodQty || 0);
    const r = Number(e.rejectQty || 0);
    const s = Number(e.scrapQty || 0);
    bucket.goodQty += g;
    bucket.rejectQty += r;
    bucket.scrapQty += s;
    totalRejectQty += r;
    totalScrapQty += s;
    if (recentWorkDates.has(e.date)) bucket.recentGoodQty += g;
    if (!bucket.lastEntryDate || e.date > bucket.lastEntryDate) bucket.lastEntryDate = e.date;
    if (!latestEntryAnyOp || e.date > latestEntryAnyOp) latestEntryAnyOp = e.date;
  }

  const reasons = [];
  if (materialShortageCount > 0) {
    reasons.push(`Material short (${materialShortageCount} SKU${materialShortageCount > 1 ? 's' : ''})`);
  }

  const opRows = Array.from(opMap.values()).sort((a, b) => a.sequence - b.sequence);
  let totalPendingDays = 0;
  let hasNotEnoughData = opRows.length === 0;

  for (const op of opRows) {
    const remaining = Math.max(0, plannedQty - op.goodQty);
    let dailyRate = 0;
    if (op.recentGoodQty > 0) {
      dailyRate = round2(op.recentGoodQty / 7);
    } else if (op.standardCycleMinutes > 0) {
      dailyRate = round2(SHIFT_MINUTES / op.standardCycleMinutes);
    }
    op.dailyRate = dailyRate;
    op.daysNeeded = remaining === 0 ? 0 : dailyRate > 0 ? round2(remaining / dailyRate) : null;

    if (remaining > 0) {
      if (op.daysNeeded === null) {
        hasNotEnoughData = true;
      } else {
        totalPendingDays += op.daysNeeded;
        if (op.recentGoodQty > 0 && op.daysNeeded > 2 && workOrder?.dueDate) {
          reasons.push(`Slow operation (${op.operationName})`);
        }
      }
      if (!op.lastEntryDate || !last2WorkDates.includes(op.lastEntryDate)) {
        if (op.lastEntryDate && op.lastEntryDate < last2WorkDates[last2WorkDates.length - 1]) {
          reasons.push(`No entries for 2 days (${op.operationName})`);
        }
      }
    }
  }

  if (opRows.length && !latestEntryAnyOp && !opRows.some((o) => o.standardCycleMinutes > 0)) {
    hasNotEnoughData = true;
    reasons.push('Not enough production history');
  } else if (hasNotEnoughData && !reasons.some((r) => r.includes('history'))) {
    reasons.push('Not enough production history');
  }

  const completedGoodQty = opRows.length
    ? opRows[opRows.length - 1].goodQty
    : entries30d.reduce((s, e) => s + Number(e.goodQty || 0), 0);

  const expectedFinish = hasNotEnoughData && completedGoodQty < plannedQty
    ? null
    : addWorkingDays(todayDate, totalPendingDays);

  const dueDate = workOrder?.dueDate ? new Date(workOrder.dueDate) : null;
  let risk = 'unknown';

  if (completedGoodQty >= plannedQty && plannedQty > 0) {
    risk = 'green';
  } else if (expectedFinish && dueDate) {
    const marginDays = workingDaysBetween(expectedFinish, dueDate);
    if (marginDays < 0) risk = 'red';
    else if (marginDays <= 1) risk = 'yellow';
    else risk = materialShortageCount > 0 || consumptionAlerts.length > 0 || rejectionSpikes.length > 0 ? 'yellow' : 'green';
  } else if (!dueDate) {
    if (materialShortageCount > 0 || consumptionAlerts.length > 0 || rejectionSpikes.length > 0) {
      risk = 'yellow';
    } else if (completedGoodQty > 0) {
      risk = 'green';
    } else {
      risk = 'unknown';
    }
    if (reasons.length === 0) reasons.push('Set due date on work order for finish-date risk check');
  } else if (materialShortageCount > 0) {
    risk = 'red';
  }

  const flags = [...consumptionAlerts, ...rejectionSpikes];
  const uniqueReasons = Array.from(new Set(reasons));

  return {
    operations: opRows,
    totalGoodQty: completedGoodQty,
    totalRejectQty,
    totalScrapQty,
    expectedFinish,
    risk,
    reasons: uniqueReasons,
    materialShortageCount,
    abnormalConsumption: consumptionAlerts.length > 0,
    rejectionSpike: rejectionSpikes.length > 0,
    flags,
  };
}

export async function resolveOperationsDefinition(organizationId, workOrder, session = null) {
  const ops = [];
  if (workOrder.routingId) {
    const routing = await ProcessRouting.findOne({ _id: workOrder.routingId, organizationId }).session(session).lean();
    if (routing?.steps?.length) {
      routing.steps.forEach((s, idx) => {
        ops.push({ operationId: s._id, operationName: s.name, sequence: idx, standardCycleMinutes: 0 });
      });
    }
  }
  if (workOrder.bomId) {
    const bom = await ManufacturingBOM.findOne({ _id: workOrder.bomId, organizationId }).session(session).lean();
    if (bom?.operations?.length) {
      if (!ops.length) {
        bom.operations.forEach((op, idx) => {
          ops.push({
            operationId: op.setupStepId || op._id,
            operationName: op.name,
            sequence: idx,
            standardCycleMinutes: Number(op.cycleMinutes || 0),
          });
        });
      } else {
        // Enrich routing steps with cycleMinutes from BOM if matched
        bom.operations.forEach((op) => {
          const match = ops.find((x) => (op.setupStepId && String(x.operationId) === String(op.setupStepId)) || x.operationName === op.name);
          if (match && !match.standardCycleMinutes) {
            match.standardCycleMinutes = Number(op.cycleMinutes || 0);
          }
        });
      }
    }
  }
  return ops;
}

export async function recalculateWorkOrderProgress(organizationId, workOrderId, session = null) {
  const workOrder = await ManufacturingWorkOrder.findOne({ _id: workOrderId, organizationId }).session(session).lean();
  if (!workOrder) return null;

  const orgDoc = await Organization.findById(organizationId).select('featureFlags').session(session).lean();
  const thresholdPct = Number(orgDoc?.featureFlags?.abnormalConsumptionPct ?? 5);

  const todayStr = new Date().toISOString().slice(0, 10);
  const from30 = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);

  const [operationsDef, allEntries] = await Promise.all([
    resolveOperationsDefinition(organizationId, workOrder, session),
    ProductionEntryV2.find({ organizationId, workOrderId: workOrder._id, isDeleted: false })
      .populate('machineId', 'name code')
      .session(session)
      .lean(),
  ]);

  // Compute total good on final operation so material check knows remaining demand
  const opNamesOrdered = operationsDef.map((o) => o.operationName);
  const lastOpName = opNamesOrdered[opNamesOrdered.length - 1];
  const completedGoodQty = lastOpName
    ? allEntries.filter((e) => e.operationName === lastOpName).reduce((s, e) => s + Number(e.goodQty || 0), 0)
    : allEntries.reduce((s, e) => s + Number(e.goodQty || 0), 0);
  const totalProducedQty = allEntries.reduce((s, e) => s + Number(e.goodQty || 0) + Number(e.rejectQty || 0) + Number(e.scrapQty || 0), 0);

  const [{ shortage, consumptionAlerts }, recentEntries] = await Promise.all([
    getWorkOrderMaterialAndFlags({ organizationId, workOrder, completedGoodQty, totalProducedQty, thresholdPct, session }),
    Promise.resolve(allEntries.filter((e) => e.date >= from30)),
  ]);

  const rejectionSpikes = evaluateRejectionSpikes({ entries30d: recentEntries, todayStr });

  const metrics = computeDelayMetrics({
    workOrder,
    operationsDef,
    entries30d: allEntries,
    materialShortageCount: shortage.shortageCount,
    consumptionAlerts,
    rejectionSpikes,
    todayStr,
  });

  const payload = {
    organizationId,
    workOrderId: workOrder._id,
    orderNumber: workOrder.number,
    productId: workOrder.productId,
    plannedQty: workOrder.quantity,
    dueDate: workOrder.dueDate || null,
    ...metrics,
  };

  return WorkOrderProgress.findOneAndUpdate(
    { organizationId, workOrderId: workOrder._id },
    { $set: payload },
    { upsert: true, new: true, session },
  ).lean();
}
