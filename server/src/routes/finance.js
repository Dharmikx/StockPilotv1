import { Router } from 'express';
import { z } from 'zod';
import {
  AccountGroup,
  Ledger,
  CostCategory,
  CostCentre,
  FinanceBudget,
  Currency,
  Voucher,
  Customer,
  Supplier,
  PurchaseOrder,
  GoodsReceipt,
  SalesOrder,
  Dispatch,
  Organization,
  AuditLog,
} from '../models/index.js';
import { permit } from '../middleware/auth.js';
import { asyncRoute, bad } from '../lib/errors.js';
import { owned, validId } from '../lib/operations.js';
import {
  roundMoney,
  validateDoubleEntry,
  computeItemInvoice,
  computeLedgerBalances,
  computeBillOutstandings,
  ensureTallyDefaults,
  syncPartiesToLedgers,
} from '../lib/accounting.js';
import { cached } from '../lib/cache.js';
import { nextSequence } from '../lib/sequence.js';
import { enrichRecords } from '../lib/enrich.js';

const router = Router();
const org = (req) => req.user.organizationId;
const finRoles = ['owner', 'admin', 'finance_manager', 'accountant'];
const canFin = permit(...finRoles);

function requireFinanceAdvanced(req, res, next) {
  if (req.featureFlags?.financeAdvanced === false) {
    return next(Object.assign(new Error('Advanced Finance modules are disabled in company Settings'), { status: 403 }));
  }
  return next();
}

const parse = (schema, body) => {
  const result = schema.safeParse(body);
  if (!result.success) bad(result.error.issues.map((x) => x.path.join('.') + ': ' + x.message).join('; '));
  return result.data;
};
const id = z.string().refine(validId, 'Invalid ID');
const text = z.string().trim().min(1).max(160);

async function nextVoucherNumber(organizationId, voucherType) {
  const prefixMap = {
    Contra: 'CNT',
    Payment: 'PAY',
    Receipt: 'RCP',
    Journal: 'JRN',
    Sales: 'INV',
    Purchase: 'PUR',
    'Credit Note': 'CRN',
    'Debit Note': 'DBN',
    Memo: 'MEM',
  };
  const prefix = prefixMap[voucherType] || 'VCH';
  return nextSequence(organizationId, `vch:${prefix}`, prefix, { pad: 4, year: false });
}

router.get(
  '/link-options',
  canFin,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const data = await cached('fin:linkopts', 20, organizationId, async () => {
      const [rawPos, rawGrns, rawSos, rawDisps, ledgers] = await Promise.all([
        PurchaseOrder.find({ organizationId, status: { $ne: 'cancelled' } }).sort({ createdAt: -1 }).limit(150).lean(),
        GoodsReceipt.find({ organizationId, status: { $ne: 'cancelled' } }).sort({ createdAt: -1 }).limit(150).lean(),
        SalesOrder.find({ organizationId, status: { $ne: 'cancelled' } }).sort({ createdAt: -1 }).limit(150).lean(),
        Dispatch.find({ organizationId, status: { $ne: 'cancelled' } }).sort({ createdAt: -1 }).limit(150).lean(),
        Ledger.find({ organizationId }).select('_id name supplierId customerId partyType gstin state').lean(),
      ]);
      const [purchaseOrders, goodsReceipts, salesOrders, dispatches] = await Promise.all([
        enrichRecords(organizationId, rawPos, { products: true, suppliers: true, warehouses: true }),
        enrichRecords(organizationId, rawGrns, { products: true, suppliers: true, warehouses: true }),
        enrichRecords(organizationId, rawSos, { products: true, customers: true }),
        enrichRecords(organizationId, rawDisps, { products: true, customers: true, orders: true, batches: true }),
      ]);
      const ledgerBySupplier = new Map();
      const ledgerByCustomer = new Map();
      for (const l of ledgers) {
        if (l.supplierId) ledgerBySupplier.set(String(l.supplierId), l._id);
        if (l.customerId) ledgerByCustomer.set(String(l.customerId), l._id);
      }
      const poMap = new Map(purchaseOrders.map((p) => [String(p._id), p]));
      const soMap = new Map(salesOrders.map((s) => [String(s._id), s]));
      return {
        purchaseOrders: purchaseOrders.map((p) => ({
          ...p,
          poNumber: p.poNumber || `PO-${String(p._id).slice(-6).toUpperCase()}`,
          partyLedgerId: ledgerBySupplier.get(String(p.supplierId)) || null,
        })),
        goodsReceipts: goodsReceipts.map((g) => {
          const po = poMap.get(String(g.purchaseOrderId));
          return {
            ...g,
            poNumber: po?.poNumber || (g.purchaseOrderId ? `PO-${String(g.purchaseOrderId).slice(-6).toUpperCase()}` : ''),
            partyLedgerId: ledgerBySupplier.get(String(g.supplierId)) || null,
          };
        }),
        salesOrders: salesOrders.map((s) => ({
          ...s,
          partyLedgerId: ledgerByCustomer.get(String(s.customerId)) || null,
        })),
        dispatches: dispatches.map((d) => {
          const so = soMap.get(String(d.orderId));
          return {
            ...d,
            orderNumber: d.orderNumber || so?.orderNumber || '',
            productId: d.productId || so?.productId || null,
            productName: d.productName || so?.productName || null,
            productSku: d.productSku || so?.productSku || null,
            productUnit: d.productUnit || so?.productUnit || 'pcs',
            customerId: d.customerId || so?.customerId || null,
            customerName: d.customerName || so?.customerName || null,
            unitPrice: Number(d.unitPrice || so?.unitPrice || 0),
            partyLedgerId: ledgerByCustomer.get(String(d.customerId || so?.customerId)) || null,
          };
        }),
      };
    });
    res.json(data);
  }),
);

router.get(
  '/bootstrap',
  canFin,
  asyncRoute(async (req, res) => {
    const organizationId = org(req);
    const payload = await cached('fin:boot', 20, organizationId, async () => {
      await ensureTallyDefaults(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre });
      const [groups, ledgers, costCategories, costCentres, currencies, budgets, vouchers] = await Promise.all([
        AccountGroup.find({ organizationId }).sort({ nature: 1, name: 1 }).lean(),
        Ledger.find({ organizationId }).populate('groupId', 'name nature affectsGrossProfit').sort({ name: 1 }).lean(),
        CostCategory.find({ organizationId }).sort({ name: 1 }).lean(),
        CostCentre.find({ organizationId }).populate('categoryId', 'name').sort({ name: 1 }).lean(),
        Currency.find({ organizationId }).sort({ isBase: -1, code: 1 }).lean(),
        FinanceBudget.find({ organizationId }).sort({ periodStart: -1 }).lean(),
        Voucher.find({ organizationId })
          .populate('entries.ledgerId', 'name')
          .populate('partyLedgerId', 'name gstin state')
          .sort({ date: -1, createdAt: -1 })
          .limit(150)
          .lean(),
      ]);
      const summary = computeLedgerBalances({ groups, ledgers, vouchers });
      const outstandings = computeBillOutstandings({ ledgers, groups, vouchers });
      return { groups, ledgers, costCategories, costCentres, currencies, budgets, vouchers, summary, outstandings };
    });
    res.json(payload);
  }),
);

router.get('/groups', canFin, asyncRoute(async (req, res) => {
  await ensureTallyDefaults(org(req), { AccountGroup, Ledger, Currency, CostCategory, CostCentre });
  const items = await AccountGroup.find({ organizationId: org(req) }).sort({ nature: 1, name: 1 }).lean();
  res.json({ items });
}));

router.post('/groups', canFin, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    name: text,
    parentGroup: z.string().trim().default('Primary'),
    nature: z.enum(['assets', 'liabilities', 'income', 'expenses']),
    affectsGrossProfit: z.boolean().default(false),
  }), req.body);
  const doc = await AccountGroup.create({ ...d, organizationId: org(req), isPrimary: false });
  res.status(201).json(doc);
}));

router.get('/ledgers', canFin, asyncRoute(async (req, res) => {
  await syncPartiesToLedgers(org(req), { AccountGroup, Ledger, Currency, CostCategory, CostCentre, Customer, Supplier });
  const items = await Ledger.find({ organizationId: org(req) }).populate('groupId', 'name nature').sort({ name: 1 }).lean();
  res.json({ items });
}));

router.post('/ledgers', canFin, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    name: text,
    alias: z.string().max(100).default(''),
    groupId: id,
    openingBalance: z.number().min(0).default(0),
    openingType: z.enum(['Dr', 'Cr']).default('Dr'),
    gstin: z.string().max(20).default(''),
    pan: z.string().max(20).default(''),
    state: z.string().max(80).default(''),
    address: z.string().max(300).default(''),
    email: z.string().max(120).default(''),
    phone: z.string().max(30).default(''),
    gstRegistrationType: z.enum(['Regular', 'Composition', 'Unregistered', 'Consumer', 'NA']).default('NA'),
    taxType: z.enum(['none', 'CGST', 'SGST', 'IGST', 'TDS', 'Cess']).default('none'),
    taxRate: z.number().min(0).max(100).default(0),
    tdsSection: z.string().max(30).default(''),
    bankAccountNumber: z.string().max(40).default(''),
    ifsc: z.string().max(20).default(''),
    bankName: z.string().max(100).default(''),
    creditLimit: z.number().min(0).default(0),
    creditDays: z.number().int().min(0).default(0),
    maintainBillByBill: z.boolean().default(false),
    partyType: z.enum(['none', 'customer', 'supplier']).default('none'),
  }), req.body);
  const organizationId = org(req);
  const grp = await owned(AccountGroup, d.groupId, organizationId);
  let partyType = d.partyType;
  let customerId = null;
  let supplierId = null;

  if (partyType === 'customer' || grp.name === 'Sundry Debtors') {
    partyType = 'customer';
    let cust = await Customer.findOne({ organizationId, name: new RegExp(`^${d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    if (!cust) {
      const autoCode = (d.alias || d.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'CUST') + '-' + String(Math.floor(100 + Math.random() * 900));
      cust = await Customer.create({
        organizationId,
        name: d.name,
        customerCode: d.alias || autoCode,
        email: d.email || '',
        phone: d.phone || '',
        gstin: d.gstin || '',
        state: d.state || '',
        address: d.address || '',
      }).catch(() => null);
    }
    if (cust) customerId = cust._id;
  } else if (partyType === 'supplier' || grp.name === 'Sundry Creditors') {
    partyType = 'supplier';
    let sup = await Supplier.findOne({ organizationId, name: new RegExp(`^${d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    if (!sup) {
      sup = await Supplier.create({
        organizationId,
        name: d.name,
        email: d.email || '',
        phone: d.phone || '',
        gstin: d.gstin || '',
        state: d.state || '',
        address: d.address || '',
      }).catch(() => null);
    }
    if (sup) supplierId = sup._id;
  }

  const doc = await Ledger.create({
    ...d,
    partyType,
    customerId,
    supplierId,
    gstRegistrationType: d.gstRegistrationType === 'NA' && d.gstin ? 'Regular' : d.gstRegistrationType,
    organizationId,
  });
  const populated = await Ledger.findById(doc._id).populate('groupId', 'name nature').lean();
  res.status(201).json(populated || doc);
}));

router.post('/ledgers/sync-parties', canFin, asyncRoute(async (req, res) => {
  const created = await syncPartiesToLedgers(org(req), { AccountGroup, Ledger, Currency, CostCategory, CostCentre, Customer, Supplier });
  res.json({ synced: created.length, items: created });
}));

router.post('/cost-categories', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({ name: text, allocateRevenue: z.boolean().default(true), allocateNonRevenue: z.boolean().default(false) }), req.body);
  res.status(201).json(await CostCategory.create({ ...d, organizationId: org(req) }));
}));

router.post('/cost-centres', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({ name: text, categoryId: id.optional(), parentName: z.string().default('Primary') }), req.body);
  if (d.categoryId) await owned(CostCategory, d.categoryId, org(req));
  res.status(201).json(await CostCentre.create({ ...d, organizationId: org(req) }));
}));

router.post('/budgets', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const entry = z.object({ targetType: z.enum(['group', 'ledger']), groupId: id.optional(), ledgerId: id.optional(), amount: z.number().min(0) });
  const d = parse(z.object({
    name: text,
    periodStart: z.string(),
    periodEnd: z.string(),
    entries: z.array(entry).min(1),
    notes: z.string().default(''),
  }), req.body);
  for (const e of d.entries) {
    if (e.targetType === 'group' && e.groupId) await owned(AccountGroup, e.groupId, org(req));
    if (e.targetType === 'ledger' && e.ledgerId) await owned(Ledger, e.ledgerId, org(req));
  }
  res.status(201).json(await FinanceBudget.create({ ...d, organizationId: org(req) }));
}));

router.post('/currencies', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({ code: z.string().trim().min(2).max(6).toUpperCase(), symbol: text, name: text, exchangeRate: z.number().positive(), isBase: z.boolean().default(false) }), req.body);
  res.status(201).json(await Currency.create({ ...d, organizationId: org(req) }));
}));

router.get('/vouchers', canFin, asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  const allowedVoucherTypes = ['Contra', 'Payment', 'Receipt', 'Journal', 'Sales', 'Purchase', 'Credit Note', 'Debit Note', 'Memo'];
  if (typeof req.query.voucherType === 'string' && allowedVoucherTypes.includes(req.query.voucherType)) {
    filter.voucherType = req.query.voucherType;
  }
  if ((typeof req.query.fromDate === 'string' && req.query.fromDate) || (typeof req.query.toDate === 'string' && req.query.toDate)) {
    filter.date = {};
    if (typeof req.query.fromDate === 'string' && req.query.fromDate) filter.date.$gte = new Date(req.query.fromDate);
    if (typeof req.query.toDate === 'string' && req.query.toDate) {
      const end = new Date(req.query.toDate);
      end.setHours(23, 59, 59, 999);
      filter.date.$lte = end;
    }
  }
  if (typeof req.query.ledgerId === 'string' && validId(req.query.ledgerId)) {
    filter['entries.ledgerId'] = req.query.ledgerId;
  }
  const items = await Voucher.find(filter)
    .populate('entries.ledgerId', 'name')
    .populate('partyLedgerId', 'name gstin')
    .sort({ date: -1, createdAt: -1 })
    .limit(300)
    .lean();
  res.json({ items });
}));

const voucherEntrySchema = z.object({
  ledgerId: id,
  type: z.enum(['Dr', 'Cr']),
  amount: z.number().positive(),
  billType: z.enum(['New Ref', 'Agst Ref', 'Advance', 'On Account']).default('On Account'),
  billRef: z.string().max(80).default(''),
  dueDate: z.string().optional(),
  costCentreId: id.optional(),
  instrumentNo: z.string().max(60).default(''),
  instrumentDate: z.string().optional(),
});

router.post('/vouchers', canFin, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    voucherNumber: z.string().trim().max(60).optional(),
    voucherType: z.enum(['Contra', 'Payment', 'Receipt', 'Journal', 'Sales', 'Purchase', 'Credit Note', 'Debit Note', 'Memo']),
    date: z.string(),
    partyLedgerId: id.optional(),
    referenceNumber: z.string().max(80).default(''),
    referenceDate: z.string().optional(),
    placeOfSupply: z.string().max(80).default(''),
    gstType: z.enum(['intra', 'inter', 'exempt', 'na']).default('na'),
    currencyCode: z.string().max(6).default('INR'),
    exchangeRate: z.number().positive().default(1),
    tdsSection: z.string().max(30).default(''),
    tdsAmount: z.number().min(0).default(0),
    narration: z.string().max(1000).default(''),
    isOptional: z.boolean().default(false),
    entries: z.array(voucherEntrySchema).min(2),
  }), req.body);

  try {
    validateDoubleEntry(d.entries, d.isOptional || d.voucherType === 'Memo');
  } catch (e) {
    bad(e.message, 422);
  }
  const ledgerIds = [...new Set([...d.entries.map((e) => e.ledgerId), ...(d.partyLedgerId ? [d.partyLedgerId] : [])])];
  const costCentreIds = [...new Set(d.entries.map((e) => e.costCentreId).filter(Boolean))];
  await Promise.all([
    ...ledgerIds.map((lid) => owned(Ledger, lid, org(req))),
    ...costCentreIds.map((cid) => owned(CostCentre, cid, org(req))),
  ]);
  const voucherNumber = d.voucherNumber?.trim() || (await nextVoucherNumber(org(req), d.voucherType));
  const doc = await Voucher.create({
    ...d,
    voucherNumber,
    organizationId: org(req),
    createdBy: req.user.id,
  });
  AuditLog.create({ organizationId: org(req), actorId: req.user.id, action: 'create', entityType: 'Voucher', entityId: doc._id, after: doc.toObject() }).catch(() => {});
  res.status(201).json(doc);
}));

// Tally Item-Invoice mode: calculates GST, constructs balanced double-entry lines and posts voucher.
router.post('/vouchers/invoice', canFin, asyncRoute(async (req, res) => {
  const lineSchema = z.object({
    productId: id.optional(),
    description: text,
    hsnCode: z.string().max(20).default(''),
    quantity: z.number().positive(),
    unit: z.string().max(20).default('pcs'),
    rate: z.number().min(0),
    discountPercent: z.number().min(0).max(100).default(0),
    gstRate: z.number().min(0).max(100).default(18),
  });
  const d = parse(z.object({
    voucherNumber: z.string().trim().max(60).optional(),
    voucherType: z.enum(['Sales', 'Purchase', 'Credit Note', 'Debit Note']),
    date: z.string(),
    partyLedgerId: id,
    accountLedgerId: id,
    gstType: z.enum(['intra', 'inter', 'exempt']).default('intra'),
    placeOfSupply: z.string().max(80).default(''),
    referenceNumber: z.string().max(80).default(''),
    dueDate: z.string().optional(),
    costCentreId: id.optional(),
    tdsSection: z.string().max(30).default(''),
    tdsAmount: z.number().min(0).default(0),
    tdsLedgerId: id.optional(),
    narration: z.string().max(1000).default(''),
    linkedPurchaseOrderId: id.optional().nullable(),
    linkedGrnIds: z.array(id).optional().default([]),
    linkedSalesOrderId: id.optional().nullable(),
    linkedDispatchIds: z.array(id).optional().default([]),
    items: z.array(lineSchema).min(1),
  }), req.body);

  const organizationId = org(req);
  const isOutput = d.voucherType === 'Sales' || d.voucherType === 'Debit Note';
  const taxNames = isOutput ? ['Output CGST', 'Output SGST', 'Output IGST', 'TDS Payable'] : ['Input CGST', 'Input SGST', 'Input IGST', 'TDS Payable'];
  const [neededLedgers, taxLedgers] = await Promise.all([
    Ledger.find({ organizationId, _id: { $in: [d.partyLedgerId, d.accountLedgerId, ...(d.tdsLedgerId ? [d.tdsLedgerId] : [])] } }).select('_id name').lean(),
    Ledger.find({ organizationId, name: { $in: taxNames } }).select('_id name').lean(),
    ...(d.costCentreId ? [owned(CostCentre, d.costCentreId, organizationId)] : []),
  ]);
  if (!neededLedgers.some((l) => String(l._id) === d.partyLedgerId)) bad('Party ledger not found', 404);
  if (!neededLedgers.some((l) => String(l._id) === d.accountLedgerId)) bad('Account ledger not found', 404);
  const taxByName = new Map(taxLedgers.map((l) => [l.name, l]));
  const cgstL = taxByName.get(isOutput ? 'Output CGST' : 'Input CGST');
  const sgstL = taxByName.get(isOutput ? 'Output SGST' : 'Input SGST');
  const igstL = taxByName.get(isOutput ? 'Output IGST' : 'Input IGST');
  const tdsL = d.tdsLedgerId ? neededLedgers.find((l) => String(l._id) === d.tdsLedgerId) : taxByName.get('TDS Payable');

  const calc = computeItemInvoice(d.items, d.gstType);
  if (calc.grandTotal <= 0) bad('Invoice total must be greater than zero', 422);

  const voucherNumber = d.voucherNumber?.trim() || (await nextVoucherNumber(organizationId, d.voucherType));
  const partyIsDr = d.voucherType === 'Sales' || d.voucherType === 'Debit Note';
  const acctType = partyIsDr ? 'Cr' : 'Dr';
  const partyType = partyIsDr ? 'Dr' : 'Cr';

  const tdsAmt = roundMoney(d.tdsAmount || 0);
  const netPartyAmount = roundMoney(calc.grandTotal - tdsAmt);
  if (netPartyAmount <= 0) bad('TDS cannot exceed invoice total', 422);

  const entries = [
    {
      ledgerId: d.partyLedgerId,
      type: partyType,
      amount: netPartyAmount,
      billType: 'New Ref',
      billRef: d.referenceNumber || voucherNumber,
      dueDate: d.dueDate || undefined,
    },
    {
      ledgerId: d.accountLedgerId,
      type: acctType,
      amount: calc.taxableTotal,
      costCentreId: d.costCentreId || undefined,
    },
  ];
  if (calc.cgstTotal > 0) {
    if (!cgstL) bad('Missing CGST ledger; seed Tally defaults first', 422);
    entries.push({ ledgerId: cgstL._id, type: acctType, amount: calc.cgstTotal });
  }
  if (calc.sgstTotal > 0) {
    if (!sgstL) bad('Missing SGST ledger; seed Tally defaults first', 422);
    entries.push({ ledgerId: sgstL._id, type: acctType, amount: calc.sgstTotal });
  }
  if (calc.igstTotal > 0) {
    if (!igstL) bad('Missing IGST ledger; seed Tally defaults first', 422);
    entries.push({ ledgerId: igstL._id, type: acctType, amount: calc.igstTotal });
  }
  if (tdsAmt > 0) {
    if (!tdsL) bad('Missing TDS ledger', 422);
    entries.push({ ledgerId: tdsL._id, type: partyType, amount: tdsAmt });
  }

  validateDoubleEntry(entries);

  const doc = await Voucher.create({
    organizationId,
    voucherNumber,
    voucherType: d.voucherType,
    date: d.date,
    partyLedgerId: d.partyLedgerId,
    referenceNumber: d.referenceNumber || voucherNumber,
    placeOfSupply: d.placeOfSupply,
    gstType: d.gstType,
    tdsSection: d.tdsSection,
    tdsAmount: tdsAmt,
    narration: d.narration,
    entries,
    inventoryLines: calc.lines,
    linkedPurchaseOrderId: d.linkedPurchaseOrderId || null,
    linkedGrnIds: d.linkedGrnIds || [],
    linkedSalesOrderId: d.linkedSalesOrderId || null,
    linkedDispatchIds: d.linkedDispatchIds || [],
    createdBy: req.user.id,
  });
  // Link GRNs / Dispatches to this posted bill
  const linkUpdates = [];
  if (d.linkedGrnIds?.length) {
    linkUpdates.push(GoodsReceipt.updateMany({ organizationId, _id: { $in: d.linkedGrnIds } }, { $set: { status: 'billed', voucherId: doc._id } }));
  }
  if (d.linkedDispatchIds?.length) {
    linkUpdates.push(Dispatch.updateMany({ organizationId, _id: { $in: d.linkedDispatchIds } }, { $set: { status: 'billed', voucherId: doc._id } }));
  }
  if (linkUpdates.length) await Promise.all(linkUpdates);
  AuditLog.create({ organizationId, actorId: req.user.id, action: 'create_invoice', entityType: 'Voucher', entityId: doc._id, after: doc.toObject() }).catch(() => {});
  res.status(201).json(doc);
}));

router.patch('/vouchers/:id', canFin, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    date: z.string().optional(),
    voucherNumber: z.string().trim().max(60).optional(),
    referenceNumber: z.string().max(80).optional(),
    narration: z.string().max(1000).optional(),
    placeOfSupply: z.string().max(80).optional(),
    entries: z.array(voucherEntrySchema).min(2).optional(),
  }), req.body);
  const doc = await owned(Voucher, req.params.id, org(req));
  const before = doc.toObject();
  if (d.entries) {
    try {
      validateDoubleEntry(d.entries, doc.isOptional || doc.voucherType === 'Memo');
    } catch (e) {
      bad(e.message, 422);
    }
    doc.entries = d.entries;
  }
  if (d.date !== undefined) doc.date = new Date(d.date);
  if (d.voucherNumber !== undefined && d.voucherNumber) doc.voucherNumber = d.voucherNumber;
  if (d.referenceNumber !== undefined) doc.referenceNumber = d.referenceNumber;
  if (d.narration !== undefined) doc.narration = d.narration;
  if (d.placeOfSupply !== undefined) doc.placeOfSupply = d.placeOfSupply;
  await doc.save();
  AuditLog.create({ organizationId: org(req), actorId: req.user.id, action: 'update', entityType: 'Voucher', entityId: doc._id, before, after: doc.toObject() }).catch(() => {});
  const populated = await Voucher.findById(doc._id).populate('entries.ledgerId', 'name').populate('partyLedgerId', 'name gstin state').lean();
  res.json(populated || doc);
}));

router.delete('/vouchers/:id', canFin, asyncRoute(async (req, res) => {
  const doc = await owned(Voucher, req.params.id, org(req));
  const organizationId = org(req);
  await Promise.all([
    GoodsReceipt.updateMany({ organizationId, voucherId: doc._id }, { $set: { status: 'received', voucherId: null } }),
    Dispatch.updateMany({ organizationId, voucherId: doc._id }, { $set: { status: 'dispatched', voucherId: null } }),
    Voucher.deleteOne({ _id: doc._id, organizationId }),
  ]);
  AuditLog.create({ organizationId, actorId: req.user.id, action: 'delete', entityType: 'Voucher', entityId: doc._id, before: doc.toObject(), after: null }).catch(() => {});
  res.json({ ok: true });
}));

router.patch('/vouchers/:id/cancel', canFin, asyncRoute(async (req, res) => {
  const doc = await owned(Voucher, req.params.id, org(req));
  if (doc.status === 'cancelled') bad('Voucher already cancelled', 409);
  doc.status = 'cancelled';
  await doc.save();
  await AuditLog.create({ organizationId: org(req), actorId: req.user.id, action: 'cancel', entityType: 'Voucher', entityId: doc._id, after: doc.toObject() });
  res.json(doc);
}));

async function loadFinanceData(organizationId) {
  await ensureTallyDefaults(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre });
  const [groups, ledgers, vouchers] = await Promise.all([
    AccountGroup.find({ organizationId }).lean(),
    Ledger.find({ organizationId }).lean(),
    Voucher.find({ organizationId, status: 'posted' }).lean(),
  ]);
  return { groups, ledgers, vouchers };
}

router.get('/reports/statements', canFin, asyncRoute(async (req, res) => {
  const { groups, ledgers, vouchers } = await loadFinanceData(org(req));
  const report = computeLedgerBalances({
    groups,
    ledgers,
    vouchers,
    fromDate: req.query.fromDate || null,
    toDate: req.query.toDate || null,
  });
  const outstandings = computeBillOutstandings({ ledgers, groups, vouchers });
  res.json({ ...report, outstandings });
}));

router.get('/reports/ledger/:id', canFin, asyncRoute(async (req, res) => {
  const ledger = await owned(Ledger, req.params.id, org(req));
  const vouchers = await Voucher.find({
    organizationId: org(req),
    status: 'posted',
    isOptional: false,
    voucherType: { $ne: 'Memo' },
    'entries.ledgerId': ledger._id,
  })
    .populate('entries.ledgerId', 'name')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  let running = ledger.openingType === 'Cr' ? -roundMoney(ledger.openingBalance) : roundMoney(ledger.openingBalance);
  const rows = [];
  for (const v of vouchers) {
    for (const e of v.entries) {
      if (String(e.ledgerId?._id || e.ledgerId) !== String(ledger._id)) continue;
      const amt = roundMoney(e.amount);
      running = roundMoney(running + (e.type === 'Dr' ? amt : -amt));
      const contraNames = v.entries
        .filter((x) => String(x.ledgerId?._id || x.ledgerId) !== String(ledger._id))
        .map((x) => x.ledgerId?.name || 'Account')
        .join(', ');
      rows.push({
        voucherId: v._id,
        date: v.date,
        voucherNumber: v.voucherNumber,
        voucherType: v.voucherType,
        particulars: contraNames || v.narration || v.voucherType,
        narration: v.narration,
        debit: e.type === 'Dr' ? amt : 0,
        credit: e.type === 'Cr' ? amt : 0,
        runningBalance: Math.abs(running),
        runningType: running >= 0 ? 'Dr' : 'Cr',
      });
    }
  }
  res.json({
    ledger,
    openingBalance: roundMoney(ledger.openingBalance),
    openingType: ledger.openingType,
    closingBalance: Math.abs(running),
    closingType: running >= 0 ? 'Dr' : 'Cr',
    rows,
  });
}));

router.get('/reports/gst', canFin, asyncRoute(async (req, res) => {
  const vouchers = await Voucher.find({
    organizationId: org(req),
    status: 'posted',
    voucherType: { $in: ['Sales', 'Purchase', 'Credit Note', 'Debit Note'] },
  })
    .populate('partyLedgerId', 'name gstin state gstRegistrationType')
    .sort({ date: -1 })
    .lean();

  const summary = {
    outward: { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0, count: 0 },
    inward: { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0, count: 0 },
    hsn: new Map(),
  };

  for (const v of vouchers) {
    const isOut = v.voucherType === 'Sales' || v.voucherType === 'Debit Note';
    const sign = v.voucherType === 'Credit Note' || v.voucherType === 'Debit Note' ? -1 : 1;
    const bucket = isOut ? summary.outward : summary.inward;
    bucket.count += 1;
    for (const line of v.inventoryLines || []) {
      bucket.taxable = roundMoney(bucket.taxable + sign * line.taxableAmount);
      bucket.cgst = roundMoney(bucket.cgst + sign * line.cgst);
      bucket.sgst = roundMoney(bucket.sgst + sign * line.sgst);
      bucket.igst = roundMoney(bucket.igst + sign * line.igst);
      bucket.total = roundMoney(bucket.total + sign * line.total);
      const hsnKey = `${line.hsnCode || 'NA'}::${line.gstRate}`;
      const existing = summary.hsn.get(hsnKey) || { hsnCode: line.hsnCode || 'NA', gstRate: line.gstRate, qty: 0, taxable: 0, tax: 0 };
      existing.qty = roundMoney(existing.qty + sign * line.quantity);
      existing.taxable = roundMoney(existing.taxable + sign * line.taxableAmount);
      existing.tax = roundMoney(existing.tax + sign * (line.cgst + line.sgst + line.igst));
      summary.hsn.set(hsnKey, existing);
    }
  }

  const netPayable = {
    cgst: roundMoney(summary.outward.cgst - summary.inward.cgst),
    sgst: roundMoney(summary.outward.sgst - summary.inward.sgst),
    igst: roundMoney(summary.outward.igst - summary.inward.igst),
  };
  netPayable.total = roundMoney(netPayable.cgst + netPayable.sgst + netPayable.igst);

  res.json({
    outward: summary.outward,
    inward: summary.inward,
    netPayable,
    hsnSummary: Array.from(summary.hsn.values()),
    vouchers,
  });
}));

router.get('/reports/tds', canFin, asyncRoute(async (req, res) => {
  const vouchers = await Voucher.find({
    organizationId: org(req),
    status: 'posted',
    tdsAmount: { $gt: 0 },
  })
    .populate('partyLedgerId', 'name pan')
    .sort({ date: -1 })
    .lean();
  const bySection = new Map();
  for (const v of vouchers) {
    const sec = v.tdsSection || 'General';
    bySection.set(sec, roundMoney((bySection.get(sec) || 0) + v.tdsAmount));
  }
  res.json({
    totalTds: roundMoney(vouchers.reduce((s, v) => s + (v.tdsAmount || 0), 0)),
    sections: Array.from(bySection.entries()).map(([section, amount]) => ({ section, amount })),
    vouchers,
  });
}));

router.get('/reports/cost-centres', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const [centres, vouchers] = await Promise.all([
    CostCentre.find({ organizationId: org(req) }).populate('categoryId', 'name').lean(),
    Voucher.find({ organizationId: org(req), status: 'posted', isOptional: false }).lean(),
  ]);
  const map = new Map(centres.map((c) => [String(c._id), { ...c, debit: 0, credit: 0, net: 0 }]));
  for (const v of vouchers) {
    for (const e of v.entries || []) {
      if (!e.costCentreId) continue;
      const row = map.get(String(e.costCentreId));
      if (!row) continue;
      if (e.type === 'Dr') row.debit = roundMoney(row.debit + e.amount);
      else row.credit = roundMoney(row.credit + e.amount);
      row.net = roundMoney(row.debit - row.credit);
    }
  }
  res.json({ items: Array.from(map.values()) });
}));

router.get('/reports/budget-variance', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const [budgets, data] = await Promise.all([
    FinanceBudget.find({ organizationId: org(req) }).lean(),
    loadFinanceData(org(req)),
  ]);
  const results = budgets.map((b) => {
    const report = computeLedgerBalances({ ...data, fromDate: b.periodStart, toDate: b.periodEnd });
    const rows = b.entries.map((entry) => {
      let actual = 0;
      let targetName = '';
      if (entry.targetType === 'ledger') {
        const l = report.trialBalance.find((x) => x.ledgerId === String(entry.ledgerId));
        targetName = l?.name || 'Ledger';
        actual = l ? Math.abs(l.closingSigned) : 0;
      } else {
        const g = data.groups.find((x) => String(x._id) === String(entry.groupId));
        targetName = g?.name || 'Group';
        actual = report.trialBalance
          .filter((x) => x.groupName === targetName)
          .reduce((s, x) => roundMoney(s + Math.abs(x.closingSigned)), 0);
      }
      return {
        targetType: entry.targetType,
        targetName,
        budgeted: entry.amount,
        actual,
        variance: roundMoney(entry.amount - actual),
      };
    });
    return { ...b, rows };
  });
  res.json({ items: results });
}));

router.get('/brs', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const bankGroups = await AccountGroup.find({ organizationId, name: { $in: ['Bank Accounts', 'Bank OD A/c'] } }).select('_id').lean();
  const bankLedgers = await Ledger.find({ organizationId, groupId: { $in: bankGroups.map((g) => g._id) } }).lean();
  const ledgerIds = bankLedgers.map((l) => l._id);
  const vouchers = await Voucher.find({ organizationId, status: 'posted', 'entries.ledgerId': { $in: ledgerIds } })
    .populate('entries.ledgerId', 'name')
    .sort({ date: -1 })
    .lean();

  const entries = [];
  for (const v of vouchers) {
    for (const e of v.entries) {
      if (!ledgerIds.some((idVal) => String(idVal) === String(e.ledgerId?._id || e.ledgerId))) continue;
      entries.push({
        voucherId: v._id,
        entryId: e._id,
        voucherNumber: v.voucherNumber,
        voucherType: v.voucherType,
        date: v.date,
        bankLedgerName: e.ledgerId?.name,
        type: e.type,
        amount: e.amount,
        instrumentNo: e.instrumentNo || '',
        instrumentDate: e.instrumentDate || null,
        bankDate: e.bankDate || null,
        isReconciled: Boolean(e.isReconciled),
        narration: v.narration,
      });
    }
  }
  res.json({ bankLedgers, entries });
}));

router.patch('/brs/reconcile', canFin, requireFinanceAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    voucherId: id,
    entryId: id,
    bankDate: z.string().nullable().optional(),
    isReconciled: z.boolean(),
  }), req.body);
  const voucher = await owned(Voucher, d.voucherId, org(req));
  const entry = voucher.entries.id(d.entryId);
  if (!entry) bad('Voucher entry not found', 404);
  entry.isReconciled = d.isReconciled;
  entry.bankDate = d.isReconciled ? (d.bankDate ? new Date(d.bankDate) : new Date()) : null;
  await voucher.save();
  res.json({ ok: true, entry });
}));

export default router;
