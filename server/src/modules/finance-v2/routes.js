import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  Ledger,
  MaterialLot,
  Organization,
  PurchaseOrder,
  Supplier,
  Voucher,
} from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { owned, validId } from '../../lib/operations.js';
import {
  BankImportJobV2,
  BankLedgerRuleV2,
  GSTR2BRowV2,
  MSMEProfileV2,
  PaymentReminderV2,
  ThreeWayMatchV2,
} from './models.js';

const router = Router();
const org = (req) => req.user.organizationId;
const FIN_ROLES = ['owner', 'admin', 'finance_manager', 'accountant', 'finance_user'];
const READ_ROLES = [...FIN_ROLES, 'purchase_manager', 'sales_manager'];
const canRead = permit(...READ_ROLES);
const canWrite = permit(...FIN_ROLES);

const idSchema = z.string().refine(validId, 'Invalid ID');
const env = (res, data = {}, nextCursor = null, status = 200) => res.status(status).json({ ok: true, data, nextCursor, error: null });
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

router.use(
  asyncRoute(async (req, res, next) => {
    const comp = await Organization.findById(org(req)).select('featureFlags').lean();
    if (comp?.featureFlags?.financeV2 === false) {
      return res.status(403).json({ ok: false, data: null, error: 'Finance v2 module is disabled in company Settings.' });
    }
    return next();
  }),
);

// Exported pure integer-paise financial helpers (F1, F2, F4, F5, F7, F8)
export const toPaise = (rupees) => Math.round(Number(rupees || 0) * 100);
export const fromPaise = (paise) => Math.round(Number(paise || 0)) / 100;

export function reconcileBankStatementPaise(openingRupees, closingRupees, rows = []) {
  const openingPaise = toPaise(openingRupees);
  const closingPaise = toPaise(closingRupees);
  let deltaPaise = 0;
  for (const r of rows) {
    deltaPaise += toPaise(r.credit || 0) - toPaise(r.debit || 0);
  }
  const computedClosingPaise = openingPaise + deltaPaise;
  return {
    openingPaise,
    closingPaise,
    computedClosingPaise,
    balanceMatches: computedClosingPaise === closingPaise,
    diffPaise: computedClosingPaise - closingPaise,
  };
}

export function computeThreeWayMatch({ poQty = 0, receivedQty = 0, billedQty = 0, poAmount = 0, billedAmount = 0 }) {
  const differences = [];
  if (Number(billedQty) > Number(receivedQty)) {
    differences.push(`Billed qty (${billedQty}) exceeds received qty (${receivedQty})`);
  }
  if (Number(receivedQty) > Number(poQty)) {
    differences.push(`Received qty (${receivedQty}) exceeds PO qty (${poQty})`);
  }
  const poPaise = toPaise(poAmount);
  const billedPaise = toPaise(billedAmount);
  if (billedPaise > poPaise + 100) {
    differences.push(`Billed amount (${fromPaise(billedPaise)}) exceeds PO amount (${fromPaise(poPaise)})`);
  }
  return {
    status: differences.length ? 'mismatch' : 'matched',
    differences,
    poAmountPaise: poPaise,
    billedAmountPaise: billedPaise,
  };
}

export function reconcileGstr2bRows(portalRows = [], bookVouchers = []) {
  const voucherByKey = new Map();
  for (const v of bookVouchers) {
    const inv = String(v.referenceNumber || v.voucherNumber || '').trim().toUpperCase();
    if (inv) voucherByKey.set(inv, v);
  }
  const results = [];
  const matchedKeys = new Set();

  for (const r of portalRows) {
    const inv = String(r.invoiceNo || '').trim().toUpperCase();
    const v = voucherByKey.get(inv);
    const portalTaxPaise = toPaise(r.taxAmount || 0);
    if (!v) {
      results.push({ ...r, matchStatus: 'missing_in_books', note: 'Present in GSTR-2B but missing in ERP Purchase Vouchers' });
    } else {
      matchedKeys.add(inv);
      const bookTaxPaise = toPaise(v.taxAmount || 0);
      if (Math.abs(portalTaxPaise - bookTaxPaise) > 500) {
        results.push({ ...r, matchStatus: 'tax_mismatch', matchedVoucherId: v._id, note: `Book tax ${fromPaise(bookTaxPaise)} vs 2B ${fromPaise(portalTaxPaise)}` });
      } else {
        results.push({ ...r, matchStatus: 'matched', matchedVoucherId: v._id, note: 'ITC verified' });
      }
    }
  }
  for (const v of bookVouchers) {
    const inv = String(v.referenceNumber || v.voucherNumber || '').trim().toUpperCase();
    if (inv && !matchedKeys.has(inv)) {
      results.push({ invoiceNo: inv, supplierGstin: v.supplierGstin || '', taxableAmount: v.taxableAmount || 0, taxAmount: v.taxAmount || 0, matchStatus: 'missing_in_2b', matchedVoucherId: v._id, note: 'Booked in ERP, follow up with supplier to file GSTR-1' });
    }
  }
  return results;
}

export function computeMsmeDueStatus(billDate, agreedDays = 15, msmeCategory = 'micro', now = new Date()) {
  const maxLegalDays = msmeCategory === 'micro' || msmeCategory === 'small' ? Math.min(45, Number(agreedDays || 15)) : 45;
  const dueDate = new Date(new Date(billDate).getTime() + maxLegalDays * 86400000);
  const daysLeft = Math.ceil((dueDate.getTime() - now.getTime()) / 86400000);
  return {
    dueDate: dueDate.toISOString().slice(0, 10),
    daysLeft,
    overdue: daysLeft < 0,
    dueSoon: daysLeft >= 0 && daysLeft <= 7,
    maxLegalDays,
  };
}

export function buildTallyVoucherXml(vouchers = [], companyName = 'StockPilot ERP') {
  const esc = (s) => String(s || '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  const body = vouchers
    .map((v) => {
      const dt = new Date(v.date || Date.now()).toISOString().slice(0, 10).replace(/-/g, '');
      const entriesXml = (v.entries || [])
        .map(
          (e) =>
            `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${esc(e.ledgerName || e.ledgerId)}</LEDGERNAME><ISDEEMEDPOSITIVE>${e.type === 'Dr' ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE><AMOUNT>${e.type === 'Dr' ? -Math.abs(e.amount) : Math.abs(e.amount)}</AMOUNT></ALLLEDGERENTRIES.LIST>`,
        )
        .join('');
      return `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${esc(v.voucherType)}" ACTION="Create"><DATE>${dt}</DATE><VOUCHERTYPENAME>${esc(v.voucherType)}</VOUCHERTYPENAME><VOUCHERNUMBER>${esc(v.voucherNumber)}</VOUCHERNUMBER><NARRATION>${esc(v.narration)}</NARRATION>${entriesXml}</VOUCHER></TALLYMESSAGE>`;
    })
    .join('\n');
  return `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${esc(companyName)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA>${body}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
}

// F1: Bank Statement Import & Paise Check + Learned Rule Match
router.get('/bank-imports', canRead, asyncRoute(async (req, res) => {
  const jobs = await BankImportJobV2.find({ organizationId: org(req) }).sort({ createdAt: -1 }).limit(30).lean();
  return env(res, jobs);
}));

router.post('/bank-imports', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      filename: z.string().trim().min(1),
      bankLedgerId: idSchema,
      openingBalance: z.number(),
      closingBalance: z.number(),
      rows: z.array(z.object({ date: z.string(), narration: z.string(), debit: z.number().min(0).default(0), credit: z.number().min(0).default(0) })).min(1).max(300),
    }),
    req.body,
  );
  await owned(Ledger, d.bankLedgerId, org(req));
  const fileHash = crypto.createHash('sha256').update(`${d.filename}|${d.openingBalance}|${d.closingBalance}|${JSON.stringify(d.rows)}`).digest('hex');
  const dup = await BankImportJobV2.findOne({ organizationId: org(req), fileHash }).lean();
  if (dup) return env(res, dup);

  const check = reconcileBankStatementPaise(d.openingBalance, d.closingBalance, d.rows);
  const rules = await BankLedgerRuleV2.find({ organizationId: org(req) }).lean();

  const mappedRows = d.rows.map((r, idx) => {
    const low = r.narration.toLowerCase();
    const matched = rules.find((rule) => low.includes(rule.narrationPattern));
    return {
      date: r.date,
      narration: r.narration,
      debitPaise: toPaise(r.debit),
      creditPaise: toPaise(r.credit),
      suggestedLedgerId: matched?.ledgerId || null,
      suggestedLedgerName: matched?.ledgerName || '',
      confirmed: false,
      rowKey: `${fileHash.slice(0, 10)}-${idx}`,
    };
  });

  const job = await BankImportJobV2.create({
    organizationId: org(req),
    filename: d.filename,
    fileHash,
    bankLedgerId: d.bankLedgerId,
    openingPaise: check.openingPaise,
    closingPaise: check.closingPaise,
    computedClosingPaise: check.computedClosingPaise,
    balanceMatches: check.balanceMatches,
    rows: mappedRows,
    createdBy: req.user.id,
  });
  return env(res, job, null, 201);
}));

router.post('/bank-imports/:id/post', canWrite, asyncRoute(async (req, res) => {
  const job = await owned(BankImportJobV2, req.params.id, org(req));
  if (!job.balanceMatches) bad('Opening + Credits - Debits does not match Closing balance. Fix statement rows first.');
  const d = parse(
    z.object({
      mappings: z.array(z.object({ rowIndex: z.number().int().min(0), ledgerId: idSchema, learnKeyword: z.string().trim().optional() })).min(1),
    }),
    req.body,
  );

  let postedCount = 0;
  for (const m of d.mappings) {
    const row = job.rows[m.rowIndex];
    if (!row || row.postedVoucherId) continue;
    const ledger = await owned(Ledger, m.ledgerId, org(req));
    const isReceipt = row.creditPaise > 0;
    const amount = fromPaise(isReceipt ? row.creditPaise : row.debitPaise);
    if (amount <= 0) continue;

    const v = await Voucher.create({
      organizationId: org(req),
      voucherNumber: `BNK-${Date.now().toString(36).toUpperCase()}-${m.rowIndex}`,
      voucherType: isReceipt ? 'Receipt' : 'Payment',
      date: new Date(row.date || Date.now()),
      narration: `Bank Import: ${row.narration}`,
      entries: isReceipt
        ? [{ ledgerId: job.bankLedgerId, type: 'Dr', amount }, { ledgerId: ledger._id, type: 'Cr', amount }]
        : [{ ledgerId: ledger._id, type: 'Dr', amount }, { ledgerId: job.bankLedgerId, type: 'Cr', amount }],
      createdBy: req.user.id,
    });
    row.postedVoucherId = v._id;
    row.suggestedLedgerId = ledger._id;
    row.suggestedLedgerName = ledger.name;
    row.confirmed = true;
    postedCount += 1;

    if (m.learnKeyword && m.learnKeyword.length >= 3) {
      await BankLedgerRuleV2.findOneAndUpdate(
        { organizationId: org(req), narrationPattern: m.learnKeyword.toLowerCase() },
        { $set: { ledgerId: ledger._id, ledgerName: ledger.name }, $inc: { timesConfirmed: 1 } },
        { upsert: true },
      );
    }
  }
  if (job.rows.every((r) => r.postedVoucherId || (r.debitPaise === 0 && r.creditPaise === 0))) {
    job.status = 'posted';
  }
  await job.save();
  return env(res, { job, postedCount });
}));

// F2: 3-Way Match (PO vs MaterialLot GRN vs Purchase Voucher)
router.get('/three-way-match', canRead, asyncRoute(async (req, res) => {
  const list = await ThreeWayMatchV2.find({ organizationId: org(req) })
    .populate('purchaseOrderId', 'orderNumber')
    .populate('voucherId', 'voucherNumber referenceNumber')
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();
  return env(res, list);
}));

router.post('/three-way-match/check', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      purchaseOrderId: idSchema.optional().nullable(),
      voucherId: idSchema.optional().nullable(),
      challanRef: z.string().trim().optional().default(''),
      poQty: z.number().min(0),
      receivedQty: z.number().min(0),
      billedQty: z.number().min(0),
      poAmount: z.number().min(0),
      billedAmount: z.number().min(0),
    }),
    req.body,
  );
  const result = computeThreeWayMatch(d);
  const doc = await ThreeWayMatchV2.create({
    organizationId: org(req),
    purchaseOrderId: d.purchaseOrderId || null,
    voucherId: d.voucherId || null,
    challanRef: d.challanRef,
    poAmountPaise: result.poAmountPaise,
    receivedQty: d.receivedQty,
    billedQty: d.billedQty,
    billedAmountPaise: result.billedAmountPaise,
    differences: result.differences,
    status: result.status,
  });
  return env(res, doc, null, 201);
}));

// F3: Customer Overdue Ageing & Payment Reminder Drafts
router.get('/reminders', canRead, asyncRoute(async (req, res) => {
  const [salesVouchers, reminders] = await Promise.all([
    Voucher.find({ organizationId: org(req), voucherType: 'Sales', status: 'posted' })
      .populate('partyLedgerId', 'name')
      .sort({ date: 1 })
      .limit(200)
      .lean(),
    PaymentReminderV2.find({ organizationId: org(req) }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);
  return env(res, { salesVouchers, reminders });
}));

router.post('/reminders', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      partyLedgerId: idSchema,
      partyName: z.string().trim().min(1),
      billRefs: z.array(z.string()).default([]),
      totalOverdue: z.number().positive(),
    }),
    req.body,
  );
  const draftText = `Dear ${d.partyName} team,\n\nGentle reminder: invoices (${d.billRefs.join(', ') || 'pending bills'}) totaling INR ${d.totalOverdue.toLocaleString('en-IN')} are overdue. Kindly arrange payment or share UTR details.\n\nThank you.`;
  const rem = await PaymentReminderV2.create({
    organizationId: org(req),
    partyLedgerId: d.partyLedgerId,
    partyName: d.partyName,
    billRefs: d.billRefs,
    totalOverduePaise: toPaise(d.totalOverdue),
    draftText,
    status: 'draft',
  });
  return env(res, rem, null, 201);
}));

// F4: GSTR-2B ITC Reconciler
router.get('/gstr2b', canRead, asyncRoute(async (req, res) => {
  const rows = await GSTR2BRowV2.find({ organizationId: org(req) }).sort({ createdAt: -1 }).limit(200).lean();
  return env(res, rows);
}));

router.post('/gstr2b/reconcile', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      period: z.string().trim().min(4).max(16),
      rows: z.array(
        z.object({
          supplierGstin: z.string().trim().default(''),
          supplierName: z.string().trim().default(''),
          invoiceNo: z.string().trim().min(1),
          invoiceDate: z.string().trim().default(''),
          taxableAmount: z.number().min(0).default(0),
          taxAmount: z.number().min(0).default(0),
        }),
      ).min(1).max(300),
    }),
    req.body,
  );

  const rawVouchers = await Voucher.find({ organizationId: org(req), voucherType: 'Purchase', status: 'posted' })
    .populate('partyLedgerId', 'gstin')
    .lean();
  const bookVouchers = rawVouchers.map((v) => ({
    _id: v._id,
    voucherNumber: v.voucherNumber,
    referenceNumber: v.referenceNumber,
    supplierGstin: v.partyLedgerId?.gstin || '',
    taxableAmount: (v.inventoryLines || []).reduce((s, l) => s + Number(l.taxableAmount || 0), 0),
    taxAmount: (v.inventoryLines || []).reduce((s, l) => s + Number(l.cgst || 0) + Number(l.sgst || 0) + Number(l.igst || 0), 0),
  }));

  const reconciled = reconcileGstr2bRows(d.rows, bookVouchers);
  await GSTR2BRowV2.deleteMany({ organizationId: org(req), period: d.period });
  const docs = await GSTR2BRowV2.insertMany(
    reconciled.map((r) => ({
      organizationId: org(req),
      period: d.period,
      supplierGstin: r.supplierGstin || 'NA',
      supplierName: r.supplierName || '',
      invoiceNo: r.invoiceNo,
      invoiceDate: r.invoiceDate || '',
      taxablePaise: toPaise(r.taxableAmount),
      taxPaise: toPaise(r.taxAmount),
      matchStatus: r.matchStatus,
      matchedVoucherId: r.matchedVoucherId || null,
      note: r.note || '',
    })),
  );
  return env(res, docs, null, 201);
}));

// F5: MSME 45-Day Section 43B(h) Tracker
router.get('/msme-tracker', canRead, asyncRoute(async (req, res) => {
  const [profiles, purchaseVouchers] = await Promise.all([
    MSMEProfileV2.find({ organizationId: org(req) }).populate('supplierId', 'name').lean(),
    Voucher.find({ organizationId: org(req), voucherType: 'Purchase', status: 'posted' })
      .populate('partyLedgerId', 'name supplierId')
      .sort({ date: -1 })
      .limit(120)
      .lean(),
  ]);
  const profBySupplier = new Map(profiles.map((p) => [String(p.supplierId?._id || p.supplierId), p]));
  const alerts = [];
  for (const v of purchaseVouchers) {
    const sid = v.partyLedgerId?.supplierId ? String(v.partyLedgerId.supplierId) : null;
    const prof = sid ? profBySupplier.get(sid) : null;
    if (!prof || prof.msmeCategory === 'non_msme') continue;
    const due = computeMsmeDueStatus(v.date, prof.agreedDays, prof.msmeCategory);
    alerts.push({
      voucherId: v._id,
      voucherNumber: v.voucherNumber,
      referenceNumber: v.referenceNumber,
      supplierName: prof.supplierId?.name || v.partyLedgerId?.name,
      msmeCategory: prof.msmeCategory,
      udyamNumber: prof.udyamNumber,
      billDate: v.date,
      ...due,
    });
  }
  return env(res, { profiles, alerts });
}));

router.post('/msme-profiles', canWrite, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      supplierId: idSchema,
      msmeCategory: z.enum(['micro', 'small', 'medium', 'non_msme']),
      udyamNumber: z.string().trim().max(40).default(''),
      agreedDays: z.number().int().min(0).max(45).default(15),
    }),
    req.body,
  );
  await owned(Supplier, d.supplierId, org(req));
  const doc = await MSMEProfileV2.findOneAndUpdate(
    { organizationId: org(req), supplierId: d.supplierId },
    { $set: { ...d, organizationId: org(req) } },
    { upsert: true, new: true },
  );
  return env(res, doc, null, 201);
}));

// F7: Tally XML Export
router.get('/tally-xml', canRead, asyncRoute(async (req, res) => {
  const [comp, vouchers] = await Promise.all([
    Organization.findById(org(req)).select('name').lean(),
    Voucher.find({ organizationId: org(req), status: 'posted' })
      .populate('entries.ledgerId', 'name')
      .sort({ date: -1 })
      .limit(200)
      .lean(),
  ]);
  const mapped = vouchers.map((v) => ({
    ...v,
    entries: (v.entries || []).map((e) => ({ ...e, ledgerName: e.ledgerId?.name || 'Ledger' })),
  }));
  const xml = buildTallyVoucherXml(mapped, comp?.name || 'StockPilot ERP');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
}));

// F8: 7 / 15 / 30 Day Cashflow Forecast
router.get('/cashflow-forecast', canRead, asyncRoute(async (req, res) => {
  const horizon = Math.min(90, Math.max(7, Number(req.query.days || 30)));
  const vouchers = await Voucher.find({ organizationId: org(req), voucherType: { $in: ['Sales', 'Purchase'] }, status: 'posted' })
    .select('voucherType date entries')
    .sort({ date: -1 })
    .limit(250)
    .lean();

  let receivables = 0;
  let payables = 0;
  for (const v of vouchers) {
    const amt = Number(v.entries?.[0]?.amount || 0);
    if (v.voucherType === 'Sales') receivables += amt;
    if (v.voucherType === 'Purchase') payables += amt;
  }
  return env(res, {
    horizonDays: horizon,
    expectedInflow: Math.round(receivables * 0.65),
    expectedOutflow: Math.round(payables * 0.7),
    netProjected: Math.round(receivables * 0.65 - payables * 0.7),
  });
}));

export default router;
