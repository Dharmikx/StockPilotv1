import { Product, ToolBalance, ToolItem, ToolMovement } from '../models/index.js';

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
    .select('name sku category unit reorderPoint')
    .session(session)
    .lean();
  if (!product) return null;

  let tool = await ToolItem.findOne({ organizationId, productId }).session(session);
  if (!tool && !isToolroomCategory(product.category)) return null;

  if (!tool) {
    const baseCode = `TL-${String(product.sku || product.name || 'ITEM')
      .replace(/[^a-zA-Z0-9-]+/g, '')
      .toUpperCase()
      .slice(0, 24)}`;
    let code = baseCode || `TL-${Date.now().toString(36).toUpperCase()}`;
    const clash = await ToolItem.findOne({ organizationId, code }).session(session).lean();
    if (clash) code = `${baseCode}-${String(product._id).slice(-4).toUpperCase()}`;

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
