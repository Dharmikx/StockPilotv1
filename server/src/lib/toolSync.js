import { Product, Stock, ToolBalance, ToolItem, ToolMovement } from '../models/index.js';

/**
 * Pure helper to determine whether a Product belongs to the Toolroom category
 * and infer its cutting-tool sub-type (`insert`, `endmill`, `drill`, `chamfer`, `special`).
 */
export function isToolroomCategory(category = '') {
  const c = String(category || '').trim().toLowerCase();
  return c === 'toolroom' || c.includes('tool');
}

export function inferToolSubCategory(name = '', fallback = 'other') {
  const low = String(name || '').toLowerCase();
  if (/insert|cnmg|apmt|ccgt|tnmg|wnmg|mgmn|dcmt|vcmt|tcmt|ser|snmg/.test(low)) return 'insert';
  if (/endmill|end mill|ball nose|bull nose|slot drill/.test(low)) return 'endmill';
  if (/drill|remer|reamer|tap|boring/.test(low)) return 'drill';
  if (/chamfer|countersink|deburr/.test(low)) return 'chamfer';
  if (/collet|holder|chuck|arbor|fixture|mandrel|special/.test(low)) return 'special';
  return fallback;
}

async function allocateToolCode(organizationId, product, session = null) {
  const baseCode = `TL-${String(product.sku || product.name || 'ITEM')
    .replace(/[^a-zA-Z0-9-]+/g, '')
    .toUpperCase()
    .slice(0, 24)}`;
  let code = baseCode || `TL-${Date.now().toString(36).toUpperCase()}`;
  const clash = await ToolItem.findOne({ organizationId, code }).session(session).lean();
  if (clash) code = `${baseCode}-${String(product._id).slice(-4).toUpperCase()}`;
  return code;
}

/**
 * Keeps a Toolroom entry (`ToolItem` + `ToolBalance`) synchronized whenever a `Product`
 * in the `toolroom` (or `*tool*`) category is created or updated.
 */
export async function syncProductToToolroom({ product, actorId = null, session = null }) {
  if (!product || !isToolroomCategory(product.category)) return null;
  const organizationId = product.organizationId;

  let tool = await ToolItem.findOne({ organizationId, productId: product._id }).session(session);
  if (tool) {
    const patch = {};
    if (product.name && tool.name !== product.name) patch.name = product.name;
    if (product.unit && tool.unit !== product.unit) patch.unit = product.unit;
    if (product.reorderPoint != null && tool.reorderPoint !== Number(product.reorderPoint)) {
      patch.reorderPoint = Number(product.reorderPoint);
    }
    if (typeof product.active === 'boolean' && tool.active !== product.active) patch.active = product.active;
    if (Object.keys(patch).length) {
      await ToolItem.updateOne({ _id: tool._id }, { $set: patch }, { session });
      Object.assign(tool, patch);
    }
    await ToolBalance.updateOne(
      { organizationId, toolId: tool._id },
      { $setOnInsert: { organizationId, toolId: tool._id, available: 0 } },
      { upsert: true, session },
    );
    return tool;
  }

  const code = await allocateToolCode(organizationId, product, session);
  const [created] = await ToolItem.create(
    [
      {
        organizationId,
        productId: product._id,
        code,
        name: product.name,
        category: inferToolSubCategory(product.name),
        unit: product.unit || 'pcs',
        reorderPoint: Number(product.reorderPoint ?? 5),
        active: product.active !== false,
      },
    ],
    { session },
  );
  tool = created;

  const agg = await Stock.aggregate([
    { $match: { organizationId, productId: product._id } },
    { $group: { _id: null, qty: { $sum: '$quantity' } } },
  ]).session(session);
  const initAvail = Math.max(0, Math.round(Number(agg[0]?.qty || 0)));

  await ToolBalance.create([{ organizationId, toolId: tool._id, available: initAvail }], { session });
  if (initAvail > 0 && actorId) {
    await ToolMovement.create(
      [
        {
          organizationId,
          toolId: tool._id,
          type: 'purchase',
          quantity: initAvail,
          reference: `SYNC:${product.sku}`,
          notes: 'Auto-synced from Product Master stock',
          actorId,
        },
      ],
      { session },
    );
  }
  return tool;
}

/**
 * Ensures every ToolItem created directly in Toolroom also has a unified `Product`
 * record under category `toolroom` so tools appear identically in Products & Toolroom.
 */
export async function ensureProductForToolItem({ organizationId, data, session = null }) {
  const baseSku = String(data.code || data.name || 'TL')
    .trim()
    .replace(/[^a-zA-Z0-9-]+/g, '')
    .toUpperCase()
    .slice(0, 32) || `TL-${Date.now().toString(36).toUpperCase()}`;

  let existing = await Product.findOne({ organizationId, sku: baseSku }).session(session);
  if (existing) {
    if (!isToolroomCategory(existing.category)) {
      const altSku = `TL-${baseSku}`.slice(0, 40);
      const clash = await Product.findOne({ organizationId, sku: altSku }).session(session);
      if (!clash) {
        const [created] = await Product.create(
          [
            {
              organizationId,
              name: data.name,
              sku: altSku,
              category: 'toolroom',
              unit: data.unit || 'pcs',
              reorderPoint: Number(data.reorderPoint ?? 5),
              description: [data.manufacturer, data.grade, data.coating].filter(Boolean).join(' · '),
            },
          ],
          { session },
        );
        return created;
      }
      const uniqueSku = `${altSku}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      const [created] = await Product.create(
        [
          {
            organizationId,
            name: data.name,
            sku: uniqueSku,
            category: 'toolroom',
            unit: data.unit || 'pcs',
            reorderPoint: Number(data.reorderPoint ?? 5),
            description: [data.manufacturer, data.grade, data.coating].filter(Boolean).join(' · '),
          },
        ],
        { session },
      );
      return created;
    }
    return existing;
  }

  const [created] = await Product.create(
    [
      {
        organizationId,
        name: data.name,
        sku: baseSku,
        category: 'toolroom',
        unit: data.unit || 'pcs',
        reorderPoint: Number(data.reorderPoint ?? 5),
        description: [data.manufacturer, data.grade, data.coating].filter(Boolean).join(' · '),
      },
    ],
    { session },
  );
  return created;
}

/**
 * Automatically credits Toolroom available balance whenever a purchased Product
 * linked to a ToolItem (or categorized as `toolroom`) is received via GRN or Purchase Bill.
 */
export async function syncPurchaseToToolroom({
  organizationId,
  productId,
  quantity,
  supplierId = null,
  reference = '',
  actorId,
  session = null,
}) {
  const qty = Math.round(Number(quantity || 0));
  if (!productId || qty <= 0) return null;

  const product = await Product.findOne({ _id: productId, organizationId })
    .select('organizationId name sku category unit reorderPoint active')
    .session(session)
    .lean();
  if (!product) return null;

  let tool = await ToolItem.findOne({ organizationId, productId }).session(session);
  if (!tool && !isToolroomCategory(product.category)) return null;

  if (!tool) {
    const code = await allocateToolCode(organizationId, product, session);
    const [created] = await ToolItem.create(
      [
        {
          organizationId,
          productId: product._id,
          supplierId: supplierId || null,
          code,
          name: product.name,
          category: inferToolSubCategory(product.name),
          unit: product.unit || 'pcs',
          reorderPoint: Number(product.reorderPoint ?? 5),
        },
      ],
      { session },
    );
    tool = created;
    await ToolBalance.create([{ organizationId, toolId: tool._id, available: 0 }], { session });
  }

  await ToolBalance.updateOne(
    { organizationId, toolId: tool._id },
    { $setOnInsert: { organizationId, toolId: tool._id }, $inc: { available: qty } },
    { upsert: true, session },
  );

  await ToolMovement.create(
    [
      {
        organizationId,
        toolId: tool._id,
        type: 'purchase',
        quantity: qty,
        supplierId: supplierId || tool.supplierId || null,
        reference: reference || `SKU:${product.sku}`,
        notes: 'Auto-synced from Purchase Receipt / Bill',
        actorId,
      },
    ],
    { session },
  );

  return tool;
}
