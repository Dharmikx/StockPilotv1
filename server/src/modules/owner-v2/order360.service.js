import {
  CostCentre,
  Dispatch,
  Inspection,
  JobWorkMovement,
  JobWorkOrder,
  JobWorkScrap,
  Machine,
  ManufacturingBOM,
  ManufacturingWorkOrder,
  MaterialIssue,
  MaterialLot,
  Operator,
  ProductionBatch,
  ProductionRecord,
  PurchaseOrder,
  SalesOrder,
  ToolMovement,
  Voucher,
} from '../../models/index.js';
import { ProductionEntryV2, WorkOrderProgress } from '../production-v2/models.js';
import { InspectionNCR, InspectionV2 } from '../quality-v2/models.js';
import { MachineBreakdown } from '../maintenance-v2/models.js';
import { DieToolUsage } from '../toolroom-v2/models.js';
import { OrderCostConfigV2 } from './models.js';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/**
 * Pure Order-360 Costing & Profitability roll-up (exported for deterministic tests).
 */
export function computeOrder360Costing({
  orderQty = 1,
  revenue = 0,
  materialGrossCost = 0,
  scrapRecoveryValue = 0,
  labourCost = 0,
  machineOperatingCost = 0,
  electricityCost = 0,
  jobWorkCost = 0,
  breakdownSpareCost = 0,
  packingCost = 0,
  otherOverheads = 0,
}) {
  const qty = Math.max(1, Number(orderQty || 1));
  const netMaterialCost = Math.max(0, round2(Number(materialGrossCost || 0) - Number(scrapRecoveryValue || 0)));
  const totalCost = round2(
    netMaterialCost +
      Number(labourCost || 0) +
      Number(machineOperatingCost || 0) +
      Number(electricityCost || 0) +
      Number(jobWorkCost || 0) +
      Number(breakdownSpareCost || 0) +
      Number(packingCost || 0) +
      Number(otherOverheads || 0),
  );
  const rev = round2(revenue);
  const costPerUnit = round2(totalCost / qty);
  const netProfit = round2(rev - totalCost);
  const marginPct = rev > 0 ? round2((netProfit * 100) / rev) : 0;

  return {
    orderQty: qty,
    revenue: rev,
    materialGrossCost: round2(materialGrossCost),
    scrapRecoveryValue: round2(scrapRecoveryValue),
    netMaterialCost,
    labourCost: round2(labourCost),
    machineOperatingCost: round2(machineOperatingCost),
    electricityCost: round2(electricityCost),
    jobWorkCost: round2(jobWorkCost),
    breakdownSpareCost: round2(breakdownSpareCost),
    packingCost: round2(packingCost),
    otherOverheads: round2(otherOverheads),
    totalCost,
    costPerUnit,
    netProfit,
    marginPct,
  };
}

export async function listTrackableOrders(organizationId) {
  const [salesOrders, jobWorkOrders] = await Promise.all([
    SalesOrder.find({ organizationId })
      .populate('customerId', 'name customerCode')
      .populate('productId', 'name sku unit')
      .sort({ createdAt: -1 })
      .limit(80)
      .lean(),
    JobWorkOrder.find({ organizationId })
      .populate('customerId', 'name customerCode')
      .populate('productId', 'name sku unit')
      .sort({ createdAt: -1 })
      .limit(80)
      .lean(),
  ]);

  return [
    ...salesOrders.map((o) => ({
      _id: o._id,
      orderType: 'sales',
      orderNumber: o.orderNumber,
      customerName: o.customerId?.name || 'Customer',
      productName: o.productId?.name || 'Product',
      sku: o.productId?.sku || '',
      unit: o.productId?.unit || 'nos',
      quantity: o.quantity,
      unitPrice: o.unitPrice || 0,
      totalAmount: o.totalAmount || o.quantity * (o.unitPrice || 0),
      status: o.status,
      createdAt: o.createdAt,
    })),
    ...jobWorkOrders.map((o) => ({
      _id: o._id,
      orderType: 'jobwork',
      orderNumber: o.orderNumber,
      customerName: o.customerId?.name || 'Customer',
      productName: o.productId?.name || 'Product',
      sku: o.productId?.sku || '',
      unit: o.productId?.unit || 'nos',
      quantity: o.orderedQuantity,
      unitPrice: o.unitPrice || 0,
      totalAmount: o.totalAmount || o.orderedQuantity * (o.unitPrice || 0),
      status: o.status,
      createdAt: o.createdAt,
    })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function buildOrder360Trace(organizationId, orderType, orderId) {
  const isJobWork = orderType === 'jobwork';
  const order = isJobWork
    ? await JobWorkOrder.findOne({ _id: orderId, organizationId }).populate('customerId', 'name customerCode gstin state').populate('productId', 'name sku unit category').lean()
    : await SalesOrder.findOne({ _id: orderId, organizationId }).populate('customerId', 'name customerCode gstin state').populate('productId', 'name sku unit category').lean();

  if (!order) return null;

  const orderQty = isJobWork ? order.orderedQuantity : order.quantity;
  const revenue = Number(order.totalAmount || orderQty * (order.unitPrice || 0));

  const [workOrders, batches, lots, dispatches, costConfig, costCentres] = await Promise.all([
    ManufacturingWorkOrder.find({ organizationId, orderId }).populate('bomId').populate('routingId').lean(),
    ProductionBatch.find({ organizationId, orderId }).populate('materialLotIds').lean(),
    MaterialLot.find({ organizationId, orderId }).populate('supplierId', 'name').lean(),
    Dispatch.find({ organizationId, orderId }).sort({ dispatchedAt: -1 }).lean(),
    OrderCostConfigV2.findOne({ organizationId, orderType, orderId }).lean(),
    CostCentre.find({ organizationId }).select('name').lean(),
  ]);

  const woIds = workOrders.map((w) => w._id);
  const batchIds = batches.map((b) => b._id);

  const [entriesV2, legacyRecs, woProgress, inspV2, inspLegacy, ncrs, jobMovements, jobScrap, pos] = await Promise.all([
    woIds.length
      ? ProductionEntryV2.find({ organizationId, workOrderId: { $in: woIds }, isDeleted: false })
          .populate('machineId', 'name code hourlyRate powerCostPerHour')
          .populate('operatorId', 'name employeeCode hourlyRate')
          .sort({ date: 1, createdAt: 1 })
          .lean()
      : [],
    batchIds.length
      ? ProductionRecord.find({ organizationId, batchId: { $in: batchIds } })
          .populate('machineId', 'name code hourlyRate powerCostPerHour')
          .populate('operatorId', 'name employeeCode hourlyRate')
          .sort({ createdAt: 1 })
          .lean()
      : [],
    woIds.length ? WorkOrderProgress.find({ organizationId, workOrderId: { $in: woIds } }).lean() : [],
    woIds.length || batchIds.length
      ? InspectionV2.find({ organizationId, isDeleted: false, $or: [{ refId: { $in: [...woIds, ...batchIds] } }, { itemId: order.productId?._id }] })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean()
      : [],
    batchIds.length ? Inspection.find({ organizationId, batchId: { $in: batchIds } }).sort({ createdAt: -1 }).lean() : [],
    woIds.length ? InspectionNCR.find({ organizationId, isDeleted: false, $or: [{ workOrderId: { $in: woIds } }, { itemId: order.productId?._id }] }).sort({ createdAt: -1 }).limit(30).lean() : [],
    isJobWork ? JobWorkMovement.find({ organizationId, jobWorkOrderId: orderId }).sort({ date: 1 }).lean() : [],
    isJobWork ? JobWorkScrap.find({ organizationId, jobWorkOrderId: orderId }).lean() : [],
    PurchaseOrder.find({ organizationId }).sort({ createdAt: -1 }).limit(100).select('lines.productId lines.unitCost').lean(),
  ]);

  const entryIds = entriesV2.map((e) => e._id);
  const machineIdSet = new Set();
  for (const e of entriesV2) if (e.machineId?._id) machineIdSet.add(String(e.machineId._id));
  for (const r of legacyRecs) if (r.machineId?._id) machineIdSet.add(String(r.machineId._id));
  const machineIds = Array.from(machineIdSet);

  const fromWindow = new Date(order.createdAt || Date.now() - 30 * 86400000);
  const [breakdowns, dieUsages, materialIssues, toolMovements, activeBom] = await Promise.all([
    machineIds.length
      ? MachineBreakdown.find({ organizationId, isDeleted: false, machineId: { $in: machineIds }, reportedAt: { $gte: fromWindow } })
          .populate('machineId', 'name code')
          .populate('partsUsed.productId', 'name sku')
          .sort({ reportedAt: -1 })
          .lean()
      : [],
    entryIds.length ? DieToolUsage.find({ organizationId, productionEntryId: { $in: entryIds } }).populate('toolId', 'code name').lean() : [],
    MaterialIssue.find({ organizationId, createdAt: { $gte: fromWindow } })
      .populate('productId', 'name sku unit')
      .populate('machineId', 'name code')
      .limit(100)
      .lean(),
    machineIds.length
      ? ToolMovement.find({ organizationId, machineId: { $in: machineIds }, createdAt: { $gte: fromWindow } })
          .populate('toolId', 'name code category')
          .populate('machineId', 'name code')
          .limit(50)
          .lean()
      : [],
    ManufacturingBOM.findOne({ organizationId, productId: order.productId?._id, active: true })
      .populate('materials.productId', 'name sku unit')
      .lean(),
  ]);

  // Price lookup from latest PurchaseOrder lines
  const lastCostByProduct = new Map();
  for (const po of pos) {
    for (const l of po.lines || []) {
      const pid = String(l.productId);
      if (!lastCostByProduct.has(pid)) lastCostByProduct.set(pid, Number(l.unitCost || 0));
    }
  }

  // Machine & Manpower aggregation
  const machineStats = new Map();
  const manpowerStats = new Map();
  let computedMachineCost = 0;
  let computedElectricityCost = 0;
  let computedLabourCost = 0;

  const absorbRow = (mach, op, good, reject, scrap, hours, dateStr) => {
    const h = Number(hours || 0);
    if (mach) {
      const mk = String(mach._id);
      const cur = machineStats.get(mk) || {
        machineId: mk,
        name: mach.name,
        code: mach.code,
        hours: 0,
        goodQty: 0,
        rejectQty: 0,
        scrapQty: 0,
        operatingCost: 0,
        powerCost: 0,
      };
      cur.hours = round2(cur.hours + h);
      cur.goodQty += Number(good || 0);
      cur.rejectQty += Number(reject || 0);
      cur.scrapQty += Number(scrap || 0);
      const mCost = h * Number(mach.hourlyRate || 0);
      const pCost = h * Number(mach.powerCostPerHour || 0);
      cur.operatingCost = round2(cur.operatingCost + mCost);
      cur.powerCost = round2(cur.powerCost + pCost);
      computedMachineCost += mCost;
      computedElectricityCost += pCost;
      machineStats.set(mk, cur);
    }
    if (op) {
      const ok = String(op._id);
      const cur = manpowerStats.get(ok) || {
        operatorId: ok,
        name: op.name,
        employeeCode: op.employeeCode,
        hours: 0,
        goodQty: 0,
        labourCost: 0,
        lastDate: dateStr || '',
      };
      cur.hours = round2(cur.hours + h);
      cur.goodQty += Number(good || 0);
      const lCost = h * Number(op.hourlyRate || 0);
      cur.labourCost = round2(cur.labourCost + lCost);
      computedLabourCost += lCost;
      manpowerStats.set(ok, cur);
    }
  };

  for (const e of entriesV2) {
    absorbRow(e.machineId, e.operatorId, e.goodQty, e.rejectQty, e.scrapQty, e.hoursWorked, e.date);
  }
  for (const r of legacyRecs) {
    absorbRow(r.machineId, r.operatorId, r.okQuantity, r.rejectedQuantity, r.reworkQuantity, 0, new Date(r.createdAt).toISOString().slice(0, 10));
  }

  // Material consumption estimate from linked BOM or filtered MaterialIssues
  const bomMaterials = (activeBom?.materials || []).map((m) => {
    const pid = String(m.productId?._id || m.productId);
    const estQty = round2(Number(m.quantityPerUnit || 0) * orderQty * (1 + Number(m.wastagePercent || 0) / 100));
    const unitCost = lastCostByProduct.get(pid) || 0;
    return {
      productId: pid,
      name: m.productId?.name || 'Material',
      sku: m.productId?.sku || '',
      role: m.role,
      unit: m.unit || m.productId?.unit || 'pcs',
      wastagePercent: m.wastagePercent || 0,
      plannedWithWastageQty: estQty,
      unitCost,
      estimatedCost: round2(estQty * unitCost),
    };
  });
  const bomMaterialTotal = bomMaterials.reduce((s, x) => s + x.estimatedCost, 0);

  // Cost Centre vouchers if configured or matching orderNumber
  const matchedCC =
    (costConfig?.costCentreId && costCentres.find((c) => String(c._id) === String(costConfig.costCentreId))) ||
    costCentres.find((c) => c.name.toUpperCase().includes(String(order.orderNumber || '').toUpperCase()));
  let ccExpenseTotal = 0;
  if (matchedCC) {
    const vouchers = await Voucher.find({
      organizationId,
      status: 'posted',
      'entries.costCentreId': matchedCC._id,
    }).select('voucherNumber voucherType entries').lean();
    for (const v of vouchers) {
      if (v.voucherType === 'Sales') continue;
      for (const en of v.entries || []) {
        if (String(en.costCentreId) === String(matchedCC._id) && en.type === 'Dr') {
          ccExpenseTotal += Number(en.amount || 0);
        }
      }
    }
  }

  const totalDowntimeMinutes = breakdowns.reduce((s, b) => s + Number(b.downtimeMinutes || 0), 0);
  const completedGood = entriesV2.length
    ? entriesV2.reduce((s, e) => s + Number(e.goodQty || 0), 0)
    : batches.reduce((s, b) => s + Number(b.actualQuantityProduced || 0), 0);
  const totalRejected = entriesV2.length
    ? entriesV2.reduce((s, e) => s + Number(e.rejectQty || 0), 0)
    : batches.reduce((s, b) => s + Number(b.rejectedQuantity || 0), 0);

  const costing = computeOrder360Costing({
    orderQty,
    revenue,
    materialGrossCost: costConfig?.materialCostOverride ?? bomMaterialTotal,
    scrapRecoveryValue: costConfig?.scrapRecoveryValue ?? 0,
    labourCost: costConfig?.labourCostOverride ?? computedLabourCost,
    machineOperatingCost: costConfig?.machineCostOverride ?? computedMachineCost,
    electricityCost: (costConfig?.electricityCost || 0) + computedElectricityCost,
    jobWorkCost: costConfig?.jobWorkCost || 0,
    breakdownSpareCost: 0,
    packingCost: costConfig?.packingCost || 0,
    otherOverheads: (costConfig?.otherOverheads || 0) + ccExpenseTotal,
  });

  return {
    order: {
      _id: order._id,
      orderType,
      orderNumber: order.orderNumber,
      customer: order.customerId,
      product: order.productId,
      quantity: orderQty,
      unitPrice: order.unitPrice || 0,
      revenue,
      status: order.status,
      createdAt: order.createdAt,
      dueDate: workOrders[0]?.dueDate || null,
    },
    productionSummary: {
      plannedQty: orderQty,
      completedGood,
      totalRejected,
      pendingQty: Math.max(0, orderQty - completedGood),
      workOrders,
      batches,
      progress: woProgress,
      dailyEntries: entriesV2,
      legacyRecords: legacyRecs,
    },
    materialsAndWastage: {
      bomRevision: activeBom?.revision || null,
      bomMaterials,
      materialLots: lots,
      recentIssues: materialIssues.slice(0, 20),
      jobWorkScrap: jobScrap,
    },
    machinesAndDowntime: {
      machineBreakdown: Array.from(machineStats.values()),
      breakdowns,
      totalDowntimeMinutes,
    },
    manpower: Array.from(manpowerStats.values()),
    tooling: { dieUsages, toolMovements },
    qualityControl: {
      incomingLots: lots,
      inspectionsV2: inspV2,
      legacyInspections: inspLegacy,
      ncrs,
    },
    jobWork: {
      isJobWork,
      movements: jobMovements,
      scrap: jobScrap,
    },
    dispatchAndDelivery: {
      dispatches,
      deliveredAt: costConfig?.deliveredAt || null,
      customerAckNote: costConfig?.customerAckNote || '',
    },
    costCentreName: matchedCC?.name || null,
    costConfig: costConfig || null,
    costing,
  };
}
