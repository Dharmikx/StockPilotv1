import { ManufacturingBOM, MaterialIssue, Product, Stock } from '../../../models/index.js';
import { ProductionEntryV2 } from '../models.js';

const round3 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;
const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/**
 * Pure F4 calculator: compares BOM remaining material demand against
 * store available stock minus unconsumed WIP already issued.
 */
export function evaluateMaterialShortage({
  plannedQty,
  completedGoodQty = 0,
  bomMaterials = [],
  stockByProduct = new Map(),
  issuedByProduct = new Map(),
  productById = new Map(),
}) {
  const remainingQty = Math.max(0, Number(plannedQty || 0) - Number(completedGoodQty || 0));
  const lines = [];
  let shortageCount = 0;

  for (const m of bomMaterials) {
    const pid = String(m.productId?._id || m.productId);
    const prod = productById.get(pid);
    const qtyPerUnit = Number(m.quantityPerUnit || 0);
    const wasteFactor = 1 + Number(m.wastagePercent || 0) / 100;
    const required = round3(remainingQty * qtyPerUnit * wasteFactor);
    const stockAvailable = round3(stockByProduct.get(pid) || 0);
    const totalIssued = round3(issuedByProduct.get(pid) || 0);
    const consumedEstimate = round3(Number(completedGoodQty || 0) * qtyPerUnit * wasteFactor);
    const wipIssuedUnconsumed = round3(Math.max(0, totalIssued - consumedEstimate));
    const effectiveStock = round3(Math.max(0, stockAvailable - wipIssuedUnconsumed));
    const short = round3(Math.max(0, required - effectiveStock));
    if (short > 0.001) shortageCount += 1;

    lines.push({
      productId: pid,
      productName: prod?.name || 'Material SKU',
      sku: prod?.sku || '',
      role: m.role || 'raw_material',
      unit: m.unit || prod?.unit || 'pcs',
      remainingOrderQty: remainingQty,
      bomQtyPerUnit: qtyPerUnit,
      wastagePercent: Number(m.wastagePercent || 0),
      required,
      stockAvailable,
      alreadyIssuedWip: wipIssuedUnconsumed,
      short,
      isShort: short > 0.001,
    });
  }

  return { remainingQty, shortageCount, lines };
}

/**
 * Pure F5 calculator: flags materials issued > thresholdPct% (default 5%) above expected BOM qty
 * for total actual parts produced (good + reject + scrap).
 */
export function evaluateAbnormalConsumption({
  totalProducedQty = 0,
  bomMaterials = [],
  issuedByProduct = new Map(),
  productById = new Map(),
  thresholdPct = 5,
}) {
  const alerts = [];
  for (const m of bomMaterials) {
    const pid = String(m.productId?._id || m.productId);
    const prod = productById.get(pid);
    const wasteFactor = 1 + Number(m.wastagePercent || 0) / 100;
    const expectedQty = round3(Number(totalProducedQty || 0) * Number(m.quantityPerUnit || 0) * wasteFactor);
    const actualIssued = round3(issuedByProduct.get(pid) || 0);
    if (expectedQty <= 0 || actualIssued <= 0) continue;

    const maxAllowed = expectedQty * (1 + Number(thresholdPct || 5) / 100);
    if (actualIssued > maxAllowed) {
      const variancePct = round2(((actualIssued - expectedQty) / expectedQty) * 100);
      alerts.push({
        kind: 'abnormal_consumption',
        severity: variancePct > 20 ? 'red' : 'yellow',
        productId: pid,
        productName: prod?.name || 'Material',
        unit: m.unit || prod?.unit || 'pcs',
        expectedQty,
        actualIssued,
        variancePct,
        message: `${prod?.name || 'Material'} issued ${variancePct}% above BOM (${actualIssued} vs ${expectedQty} ${m.unit || 'pcs'})`,
      });
    }
  }
  return alerts;
}

/**
 * Pure F5 rejection spike detector: flags machines/operations whose last-7d rejection rate
 * exceeds baseline 30d rate by spikeMultiplier (default 1.5x) with meaningful volume (>=15 parts).
 */
export function evaluateRejectionSpikes({ entries30d = [], todayStr, spikeMultiplier = 1.5 }) {
  const cutoff7 = new Date(new Date(todayStr).getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const buckets = new Map();

  for (const e of entries30d) {
    const key = `${String(e.machineId?._id || e.machineId)}::${e.operationName || 'Op'}`;
    if (!buckets.has(key)) {
      buckets.set(key, {
        machineId: String(e.machineId?._id || e.machineId),
        machineName: e.machineId?.name || e.machineCode || '',
        operationName: e.operationName || 'Op',
        total30: 0,
        bad30: 0,
        total7: 0,
        bad7: 0,
      });
    }
    const b = buckets.get(key);
    const total = Number(e.goodQty || 0) + Number(e.rejectQty || 0) + Number(e.scrapQty || 0);
    const bad = Number(e.rejectQty || 0) + Number(e.scrapQty || 0);
    b.total30 += total;
    b.bad30 += bad;
    if ((e.date || '') >= cutoff7) {
      b.total7 += total;
      b.bad7 += bad;
    }
  }

  const spikes = [];
  for (const b of buckets.values()) {
    if (b.total7 < 15 || b.total30 < 15) continue;
    const rate30 = b.bad30 / b.total30;
    const rate7 = b.bad7 / b.total7;
    if (rate7 >= 0.03 && (rate30 === 0 || rate7 > rate30 * spikeMultiplier)) {
      spikes.push({
        kind: 'rejection_spike',
        severity: rate7 >= 0.1 ? 'red' : 'yellow',
        machineId: b.machineId,
        machineName: b.machineName,
        operationName: b.operationName,
        rate7Pct: round2(rate7 * 100),
        rate30Pct: round2(rate30 * 100),
        message: `${b.machineName || 'Machine'} (${b.operationName}) rejection spiked to ${round2(rate7 * 100)}% vs ${round2(rate30 * 100)}% 30d avg`,
      });
    }
  }
  return spikes;
}

export async function getWorkOrderMaterialAndFlags({
  organizationId,
  workOrder,
  completedGoodQty = 0,
  totalProducedQty = 0,
  thresholdPct = 5,
  session = null,
}) {
  if (!workOrder?.bomId) {
    return {
      hasBom: false,
      shortage: { remainingQty: Math.max(0, Number(workOrder?.quantity || 0) - completedGoodQty), shortageCount: 0, lines: [] },
      consumptionAlerts: [],
    };
  }

  const bom = await ManufacturingBOM.findOne({ _id: workOrder.bomId, organizationId }).session(session).lean();
  const materials = bom?.materials || [];
  if (!materials.length) {
    return { hasBom: Boolean(bom), shortage: { remainingQty: 0, shortageCount: 0, lines: [] }, consumptionAlerts: [] };
  }

  const matIds = materials.map((m) => m.productId);
  const [products, stocks, issues] = await Promise.all([
    Product.find({ organizationId, _id: { $in: matIds } }).select('_id name sku unit').session(session).lean(),
    Stock.aggregate([
      { $match: { organizationId, productId: { $in: matIds } } },
      { $group: { _id: '$productId', qty: { $sum: '$quantity' } } },
    ]).session(session),
    MaterialIssue.aggregate([
      { $match: { organizationId, productId: { $in: matIds } } },
      { $group: { _id: '$productId', qty: { $sum: '$quantity' } } },
    ]).session(session),
  ]);

  const productById = new Map(products.map((p) => [String(p._id), p]));
  const stockByProduct = new Map(stocks.map((s) => [String(s._id), s.qty || 0]));
  const issuedByProduct = new Map(issues.map((i) => [String(i._id), i.qty || 0]));

  const shortage = evaluateMaterialShortage({
    plannedQty: workOrder.quantity,
    completedGoodQty,
    bomMaterials: materials,
    stockByProduct,
    issuedByProduct,
    productById,
  });

  const consumptionAlerts = evaluateAbnormalConsumption({
    totalProducedQty,
    bomMaterials: materials,
    issuedByProduct,
    productById,
    thresholdPct,
  });

  return { hasBom: true, shortage, consumptionAlerts };
}

export async function getOrgRejectionBaselineAndSpikes(organizationId, todayStr = new Date().toISOString().slice(0, 10)) {
  const from30 = new Date(new Date(todayStr).getTime() - 29 * 86400000).toISOString().slice(0, 10);
  const entries30d = await ProductionEntryV2.find({
    organizationId,
    isDeleted: false,
    date: { $gte: from30 },
  })
    .populate('machineId', 'name code')
    .select('machineId operationName date goodQty rejectQty scrapQty')
    .lean();
  return evaluateRejectionSpikes({ entries30d, todayStr });
}
