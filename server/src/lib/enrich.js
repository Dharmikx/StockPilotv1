import {
  Product,
  Customer,
  Supplier,
  Warehouse,
  SalesOrder,
  JobWorkOrder,
  ProductionBatch,
  Operator,
  Machine,
  ProcessRouting,
} from '../models/index.js';

function collectIds(items, fields) {
  const ids = new Set();
  for (const item of items) {
    if (!item) continue;
    for (const path of fields) {
      const val = path(item);
      if (Array.isArray(val)) {
        for (const v of val) if (v) ids.add(String(v?._id || v));
      } else if (val) {
        ids.add(String(val?._id || val));
      }
    }
  }
  return Array.from(ids);
}

/**
 * O(N) hash-map join helper that resolves ObjectId references into human-readable labels
 * using a single batched $in query per referenced collection (zero N+1 queries).
 */
export async function buildProductMap(organizationId, productIds) {
  const clean = [...new Set((productIds || []).filter(Boolean).map(String))];
  if (!clean.length) return new Map();
  const docs = await Product.find({ organizationId, _id: { $in: clean } })
    .select('_id name sku unit category')
    .lean();
  return new Map(docs.map((p) => [String(p._id), p]));
}

export async function enrichRecords(organizationId, items = [], opts = {}) {
  if (!Array.isArray(items) || !items.length) return items;
  const {
    products = false,
    customers = false,
    suppliers = false,
    warehouses = false,
    orders = false,
    batches = false,
    operators = false,
    machines = false,
    routings = false,
  } = opts;

  const jobs = {};
  if (products) {
    const pids = collectIds(items, [
      (x) => x.productId,
      (x) => (x.lines || []).map((l) => l.productId),
      (x) => (x.materials || []).map((m) => m.productId),
      (x) => (x.operations || []).flatMap((op) => (op.resources || []).map((r) => r.productId)),
    ]);
    if (pids.length) {
      jobs.p = Product.find({ organizationId, _id: { $in: pids } }).select('_id name sku unit category').lean();
    }
  }
  if (customers) {
    const cids = collectIds(items, [(x) => x.customerId]);
    if (cids.length) jobs.c = Customer.find({ organizationId, _id: { $in: cids } }).select('_id name customerCode').lean();
  }
  if (suppliers) {
    const sids = collectIds(items, [
      (x) => x.supplierId,
      (x) => (x.materials || []).map((m) => m.supplierId),
    ]);
    if (sids.length) jobs.s = Supplier.find({ organizationId, _id: { $in: sids } }).select('_id name').lean();
  }
  if (warehouses) {
    const wids = collectIds(items, [(x) => x.warehouseId]);
    if (wids.length) jobs.w = Warehouse.find({ organizationId, _id: { $in: wids } }).select('_id name code').lean();
  }
  if (orders) {
    const oids = collectIds(items, [(x) => x.orderId, (x) => x.jobWorkOrderId]);
    if (oids.length) {
      jobs.so = SalesOrder.find({ organizationId, _id: { $in: oids } }).select('_id orderNumber customerId productId quantity unitPrice').lean();
      jobs.jw = JobWorkOrder.find({ organizationId, _id: { $in: oids } }).select('_id orderNumber customerId productId orderedQuantity unitPrice').lean();
    }
  }
  if (batches) {
    const bids = collectIds(items, [(x) => x.batchId]);
    if (bids.length) jobs.b = ProductionBatch.find({ organizationId, _id: { $in: bids } }).select('_id batchNumber productId orderId').lean();
  }
  if (operators) {
    const opids = collectIds(items, [(x) => x.operatorId]);
    if (opids.length) jobs.op = Operator.find({ organizationId, _id: { $in: opids } }).select('_id name employeeCode').lean();
  }
  if (machines) {
    const mids = collectIds(items, [(x) => x.machineId]);
    if (mids.length) jobs.m = Machine.find({ organizationId, _id: { $in: mids } }).select('_id name code').lean();
  }
  if (routings) {
    const rids = collectIds(items, [(x) => x.routingId]);
    if (rids.length) jobs.r = ProcessRouting.find({ organizationId, _id: { $in: rids } }).select('_id revision steps').lean();
  }

  const keys = Object.keys(jobs);
  const vals = await Promise.all(keys.map((k) => jobs[k]));
  const maps = {};
  keys.forEach((k, i) => {
    maps[k] = new Map(vals[i].map((d) => [String(d._id), d]));
  });

  const pMap = maps.p || new Map();
  const cMap = maps.c || new Map();
  const sMap = maps.s || new Map();
  const wMap = maps.w || new Map();
  const oMap = new Map([...(maps.so || new Map()).entries(), ...(maps.jw || new Map()).entries()]);
  const bMap = maps.b || new Map();
  const opMap = maps.op || new Map();
  const mMap = maps.m || new Map();
  const rMap = maps.r || new Map();

  return items.map((raw) => {
    const x = raw?.toObject ? raw.toObject() : { ...raw };
    if (products && x.productId) {
      const p = pMap.get(String(x.productId?._id || x.productId));
      if (p) {
        x.productName = p.name;
        x.productSku = p.sku;
        x.productUnit = p.unit;
      }
    }
    if (products && Array.isArray(x.lines)) {
      x.lines = x.lines.map((l) => {
        const p = pMap.get(String(l.productId?._id || l.productId));
        return p ? { ...l, productName: p.name, productSku: p.sku, productUnit: p.unit } : l;
      });
    }
    if (products && Array.isArray(x.materials)) {
      x.materials = x.materials.map((m) => {
        const p = pMap.get(String(m.productId?._id || m.productId));
        const s = sMap.get(String(m.supplierId?._id || m.supplierId));
        return {
          ...m,
          ...(p ? { productName: p.name, productSku: p.sku, productUnit: p.unit } : {}),
          ...(s ? { supplierName: s.name } : {}),
        };
      });
    }
    if (products && Array.isArray(x.operations)) {
      x.operations = x.operations.map((op) => ({
        ...op,
        resources: Array.isArray(op.resources)
          ? op.resources.map((r) => {
              const p = r.productId ? pMap.get(String(r.productId?._id || r.productId)) : null;
              return p ? { ...r, productName: p.name, productSku: p.sku } : r;
            })
          : [],
      }));
    }
    if (customers && x.customerId) {
      const c = cMap.get(String(x.customerId?._id || x.customerId));
      if (c) x.customerName = c.name;
    }
    if (suppliers && x.supplierId) {
      const s = sMap.get(String(x.supplierId?._id || x.supplierId));
      if (s) x.supplierName = s.name;
    }
    if (warehouses && x.warehouseId) {
      const w = wMap.get(String(x.warehouseId?._id || x.warehouseId));
      if (w) x.warehouseName = w.name;
    }
    if (orders && (x.orderId || x.jobWorkOrderId)) {
      const o = oMap.get(String(x.orderId || x.jobWorkOrderId));
      if (o) x.orderNumber = o.orderNumber;
    }
    if (batches && x.batchId) {
      const b = bMap.get(String(x.batchId?._id || x.batchId));
      if (b) x.batchNumber = b.batchNumber;
    }
    if (operators && x.operatorId) {
      const op = opMap.get(String(x.operatorId?._id || x.operatorId));
      if (op) x.operatorName = op.name;
    }
    if (machines && x.machineId) {
      const m = mMap.get(String(x.machineId?._id || x.machineId));
      if (m) x.machineName = m.name;
    }
    if (routings && x.routingId) {
      const r = rMap.get(String(x.routingId?._id || x.routingId));
      if (r) x.routingRevision = r.revision;
    }
    return x;
  });
}
