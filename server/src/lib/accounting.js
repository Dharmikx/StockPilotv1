import { cached, cacheGet, cacheSet, cacheDel } from './cache.js';

export const roundMoney = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export const DEFAULT_TALLY_GROUPS = [
  { name: 'Capital Account', parentGroup: 'Primary', nature: 'liabilities', affectsGrossProfit: false, isPrimary: true },
  { name: 'Reserves & Surplus', parentGroup: 'Capital Account', nature: 'liabilities', affectsGrossProfit: false, isPrimary: false },
  { name: 'Loans (Liability)', parentGroup: 'Primary', nature: 'liabilities', affectsGrossProfit: false, isPrimary: true },
  { name: 'Bank OD A/c', parentGroup: 'Loans (Liability)', nature: 'liabilities', affectsGrossProfit: false, isPrimary: false },
  { name: 'Secured Loans', parentGroup: 'Loans (Liability)', nature: 'liabilities', affectsGrossProfit: false, isPrimary: false },
  { name: 'Current Liabilities', parentGroup: 'Primary', nature: 'liabilities', affectsGrossProfit: false, isPrimary: true },
  { name: 'Duties & Taxes', parentGroup: 'Current Liabilities', nature: 'liabilities', affectsGrossProfit: false, isPrimary: false },
  { name: 'Provisions', parentGroup: 'Current Liabilities', nature: 'liabilities', affectsGrossProfit: false, isPrimary: false },
  { name: 'Sundry Creditors', parentGroup: 'Current Liabilities', nature: 'liabilities', affectsGrossProfit: false, isPrimary: false },
  { name: 'Fixed Assets', parentGroup: 'Primary', nature: 'assets', affectsGrossProfit: false, isPrimary: true },
  { name: 'Investments', parentGroup: 'Primary', nature: 'assets', affectsGrossProfit: false, isPrimary: true },
  { name: 'Current Assets', parentGroup: 'Primary', nature: 'assets', affectsGrossProfit: false, isPrimary: true },
  { name: 'Stock-in-Hand', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: true, isPrimary: false },
  { name: 'Deposits (Asset)', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false, isPrimary: false },
  { name: 'Loans & Advances (Asset)', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false, isPrimary: false },
  { name: 'Sundry Debtors', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false, isPrimary: false },
  { name: 'Cash-in-Hand', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false, isPrimary: false },
  { name: 'Bank Accounts', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false, isPrimary: false },
  { name: 'Sales Accounts', parentGroup: 'Primary', nature: 'income', affectsGrossProfit: true, isPrimary: true },
  { name: 'Direct Incomes', parentGroup: 'Primary', nature: 'income', affectsGrossProfit: true, isPrimary: true },
  { name: 'Indirect Incomes', parentGroup: 'Primary', nature: 'income', affectsGrossProfit: false, isPrimary: true },
  { name: 'Purchase Accounts', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: true, isPrimary: true },
  { name: 'Direct Expenses', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: true, isPrimary: true },
  { name: 'Indirect Expenses', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: false, isPrimary: true },
  { name: 'Suspense A/c', parentGroup: 'Primary', nature: 'liabilities', affectsGrossProfit: false, isPrimary: true },
];

export const DEFAULT_TALLY_LEDGERS = [
  { name: 'Cash', groupName: 'Cash-in-Hand', openingType: 'Dr' },
  { name: 'Primary Bank Account', groupName: 'Bank Accounts', openingType: 'Dr' },
  { name: 'Capital Account', groupName: 'Capital Account', openingType: 'Cr' },
  { name: 'Sales A/c', groupName: 'Sales Accounts', openingType: 'Cr' },
  { name: 'Purchase A/c', groupName: 'Purchase Accounts', openingType: 'Dr' },
  { name: 'Output CGST', groupName: 'Duties & Taxes', openingType: 'Cr', taxType: 'CGST', taxRate: 9 },
  { name: 'Output SGST', groupName: 'Duties & Taxes', openingType: 'Cr', taxType: 'SGST', taxRate: 9 },
  { name: 'Output IGST', groupName: 'Duties & Taxes', openingType: 'Cr', taxType: 'IGST', taxRate: 18 },
  { name: 'Input CGST', groupName: 'Duties & Taxes', openingType: 'Dr', taxType: 'CGST', taxRate: 9 },
  { name: 'Input SGST', groupName: 'Duties & Taxes', openingType: 'Dr', taxType: 'SGST', taxRate: 9 },
  { name: 'Input IGST', groupName: 'Duties & Taxes', openingType: 'Dr', taxType: 'IGST', taxRate: 18 },
  { name: 'TDS Payable', groupName: 'Duties & Taxes', openingType: 'Cr', taxType: 'TDS', tdsSection: '194C' },
  { name: 'Salary & Wages Expense', groupName: 'Direct Expenses', openingType: 'Dr' },
  { name: 'Salary Payable', groupName: 'Current Liabilities', openingType: 'Cr' },
  { name: 'PF & ESI Payable', groupName: 'Duties & Taxes', openingType: 'Cr' },
  { name: 'Manufacturing Power & Fuel', groupName: 'Direct Expenses', openingType: 'Dr' },
  { name: 'Office & Admin Expenses', groupName: 'Indirect Expenses', openingType: 'Dr' },
  { name: 'Round Off', groupName: 'Indirect Expenses', openingType: 'Dr' },
];

export function validateDoubleEntry(entries, isOptional = false) {
  if (!Array.isArray(entries) || entries.length < 2) {
    throw new Error('Voucher requires at least two double-entry lines (Dr and Cr)');
  }
  let debit = 0;
  let credit = 0;
  for (const e of entries) {
    const amt = roundMoney(e.amount);
    if (!(amt > 0)) {
      throw new Error('Every voucher line amount must be positive');
    }
    if (e.type === 'Dr') debit = roundMoney(debit + amt);
    else if (e.type === 'Cr') credit = roundMoney(credit + amt);
    else throw new Error('Entry type must be Dr or Cr');
  }
  if (!isOptional && Math.abs(debit - credit) > 0.01) {
    throw new Error(`Double-entry mismatch: Debit (${debit}) must equal Credit (${credit})`);
  }
  return { debit, credit };
}

export function computeItemInvoice(lines = [], gstType = 'intra') {
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  const computedLines = lines.map((line) => {
    const qty = Number(line.quantity || 0);
    const rate = Number(line.rate || 0);
    const disc = Number(line.discountPercent || 0);
    const gstRate = gstType === 'exempt' || gstType === 'na' ? 0 : Number(line.gstRate || 0);
    const taxableAmount = roundMoney(qty * rate * (1 - disc / 100));
    const cgst = gstType === 'intra' ? roundMoney((taxableAmount * gstRate) / 200) : 0;
    const sgst = gstType === 'intra' ? roundMoney((taxableAmount * gstRate) / 200) : 0;
    const igst = gstType === 'inter' ? roundMoney((taxableAmount * gstRate) / 100) : 0;
    const total = roundMoney(taxableAmount + cgst + sgst + igst);
    taxableTotal = roundMoney(taxableTotal + taxableAmount);
    cgstTotal = roundMoney(cgstTotal + cgst);
    sgstTotal = roundMoney(sgstTotal + sgst);
    igstTotal = roundMoney(igstTotal + igst);
    return {
      ...line,
      quantity: qty,
      rate,
      discountPercent: disc,
      gstRate,
      taxableAmount,
      cgst,
      sgst,
      igst,
      total,
    };
  });
  const grandTotal = roundMoney(taxableTotal + cgstTotal + sgstTotal + igstTotal);
  return {
    lines: computedLines,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    grandTotal,
  };
}

export function computeLedgerBalances({ groups, ledgers, vouchers, fromDate = null, toDate = null }) {
  const groupById = new Map(groups.map((g) => [String(g._id), g]));
  const startMs = fromDate ? new Date(fromDate).getTime() : null;
  const endMs = toDate ? new Date(toDate).setHours(23, 59, 59, 999) : null;

  const stats = new Map();
  for (const l of ledgers) {
    const openSigned = l.openingType === 'Cr' ? -roundMoney(l.openingBalance) : roundMoney(l.openingBalance);
    stats.set(String(l._id), {
      ledger: l,
      group: groupById.get(String(l.groupId)) || null,
      prePeriodSigned: openSigned,
      periodDebit: 0,
      periodCredit: 0,
    });
  }

  for (const v of vouchers) {
    if (v.status === 'cancelled' || v.isOptional || v.voucherType === 'Memo') continue;
    const vTime = new Date(v.date).getTime();
    if (endMs && vTime > endMs) continue;
    for (const e of v.entries || []) {
      const row = stats.get(String(e.ledgerId));
      if (!row) continue;
      const amt = roundMoney(e.amount);
      if (startMs && vTime < startMs) {
        row.prePeriodSigned += e.type === 'Dr' ? amt : -amt;
      } else {
        if (e.type === 'Dr') row.periodDebit = roundMoney(row.periodDebit + amt);
        else row.periodCredit = roundMoney(row.periodCredit + amt);
      }
    }
  }

  const trialBalance = [];
  let totalOpeningDr = 0;
  let totalOpeningCr = 0;
  let totalPeriodDr = 0;
  let totalPeriodCr = 0;
  let totalClosingDr = 0;
  let totalClosingCr = 0;

  for (const row of stats.values()) {
    const openSigned = roundMoney(row.prePeriodSigned);
    const closingSigned = roundMoney(openSigned + row.periodDebit - row.periodCredit);
    const openingDr = openSigned > 0 ? openSigned : 0;
    const openingCr = openSigned < 0 ? Math.abs(openSigned) : 0;
    const closingDr = closingSigned > 0 ? closingSigned : 0;
    const closingCr = closingSigned < 0 ? Math.abs(closingSigned) : 0;

    totalOpeningDr = roundMoney(totalOpeningDr + openingDr);
    totalOpeningCr = roundMoney(totalOpeningCr + openingCr);
    totalPeriodDr = roundMoney(totalPeriodDr + row.periodDebit);
    totalPeriodCr = roundMoney(totalPeriodCr + row.periodCredit);
    totalClosingDr = roundMoney(totalClosingDr + closingDr);
    totalClosingCr = roundMoney(totalClosingCr + closingCr);

    trialBalance.push({
      ledgerId: String(row.ledger._id),
      name: row.ledger.name,
      groupName: row.group?.name || 'Uncategorized',
      nature: row.group?.nature || 'assets',
      affectsGrossProfit: Boolean(row.group?.affectsGrossProfit),
      openingDr,
      openingCr,
      periodDebit: row.periodDebit,
      periodCredit: row.periodCredit,
      closingDr,
      closingCr,
      closingSigned,
    });
  }

  // Profit & Loss A/c (Trading + Indirect)
  let sales = 0;
  let directIncomes = 0;
  let purchases = 0;
  let directExpenses = 0;
  let indirectIncomes = 0;
  let indirectExpenses = 0;

  for (const row of trialBalance) {
    // Income carries Cr (-signed) as positive revenue; Expense carries Dr (+signed) as positive cost
    if (row.nature === 'income') {
      const val = roundMoney(-row.closingSigned);
      if (row.groupName === 'Sales Accounts') sales = roundMoney(sales + val);
      else if (row.affectsGrossProfit) directIncomes = roundMoney(directIncomes + val);
      else indirectIncomes = roundMoney(indirectIncomes + val);
    } else if (row.nature === 'expenses') {
      const val = roundMoney(row.closingSigned);
      if (row.groupName === 'Purchase Accounts') purchases = roundMoney(purchases + val);
      else if (row.affectsGrossProfit) directExpenses = roundMoney(directExpenses + val);
      else indirectExpenses = roundMoney(indirectExpenses + val);
    }
  }

  const grossProfit = roundMoney(sales + directIncomes - purchases - directExpenses);
  const netProfit = roundMoney(grossProfit + indirectIncomes - indirectExpenses);

  // Balance Sheet buckets
  const assetGroups = new Map();
  const liabilityGroups = new Map();
  let totalAssets = 0;
  let totalLiabilities = 0;
  let currentAssets = 0;
  let currentLiabilities = 0;
  let cashAndBank = 0;
  let sundryDebtors = 0;
  let sundryCreditors = 0;
  let capitalAndReserves = 0;
  let loansLiability = 0;
  let fixedAssets = 0;

  for (const row of trialBalance) {
    if (row.nature !== 'assets' && row.nature !== 'liabilities') continue;
    if (row.closingSigned === 0) continue;

    // Tally places Dr balances on Assets side, Cr balances on Liabilities side (or preserves group side)
    if (row.nature === 'assets') {
      const val = roundMoney(row.closingSigned);
      assetGroups.set(row.groupName, roundMoney((assetGroups.get(row.groupName) || 0) + val));
      totalAssets = roundMoney(totalAssets + val);
      if (['Current Assets', 'Cash-in-Hand', 'Bank Accounts', 'Sundry Debtors', 'Stock-in-Hand', 'Deposits (Asset)', 'Loans & Advances (Asset)'].includes(row.groupName)) {
        currentAssets = roundMoney(currentAssets + val);
      }
      if (['Cash-in-Hand', 'Bank Accounts'].includes(row.groupName)) cashAndBank = roundMoney(cashAndBank + val);
      if (row.groupName === 'Sundry Debtors') sundryDebtors = roundMoney(sundryDebtors + val);
      if (row.groupName === 'Fixed Assets') fixedAssets = roundMoney(fixedAssets + val);
    } else {
      const val = roundMoney(-row.closingSigned);
      liabilityGroups.set(row.groupName, roundMoney((liabilityGroups.get(row.groupName) || 0) + val));
      totalLiabilities = roundMoney(totalLiabilities + val);
      if (['Current Liabilities', 'Sundry Creditors', 'Duties & Taxes', 'Provisions', 'Bank OD A/c'].includes(row.groupName)) {
        currentLiabilities = roundMoney(currentLiabilities + val);
      }
      if (row.groupName === 'Sundry Creditors') sundryCreditors = roundMoney(sundryCreditors + val);
      if (['Capital Account', 'Reserves & Surplus'].includes(row.groupName)) capitalAndReserves = roundMoney(capitalAndReserves + val);
      if (['Loans (Liability)', 'Bank OD A/c', 'Secured Loans'].includes(row.groupName)) loansLiability = roundMoney(loansLiability + val);
    }
  }

  const totalLiabilitiesWithProfit = roundMoney(totalLiabilities + netProfit);

  const ratios = {
    currentRatio: currentLiabilities > 0 ? roundMoney(currentAssets / currentLiabilities) : null,
    quickRatio: currentLiabilities > 0 ? roundMoney((cashAndBank + sundryDebtors) / currentLiabilities) : null,
    debtEquityRatio: capitalAndReserves > 0 ? roundMoney(loansLiability / capitalAndReserves) : null,
    grossProfitMargin: sales > 0 ? roundMoney((grossProfit / sales) * 100) : null,
    netProfitMargin: sales > 0 ? roundMoney((netProfit / sales) * 100) : null,
    workingCapital: roundMoney(currentAssets - currentLiabilities),
    cashAndBank,
    sundryDebtors,
    sundryCreditors,
    fixedAssets,
  };

  return {
    trialBalance,
    totals: {
      openingDr: totalOpeningDr,
      openingCr: totalOpeningCr,
      periodDr: totalPeriodDr,
      periodCr: totalPeriodCr,
      closingDr: totalClosingDr,
      closingCr: totalClosingCr,
    },
    profitAndLoss: {
      sales,
      directIncomes,
      purchases,
      directExpenses,
      grossProfit,
      indirectIncomes,
      indirectExpenses,
      netProfit,
      items: trialBalance.filter((x) => x.nature === 'income' || x.nature === 'expenses'),
    },
    balanceSheet: {
      assets: Array.from(assetGroups.entries()).map(([groupName, amount]) => ({ groupName, amount })),
      liabilities: Array.from(liabilityGroups.entries()).map(([groupName, amount]) => ({ groupName, amount })),
      netProfit,
      totalAssets,
      totalLiabilities: totalLiabilitiesWithProfit,
      difference: roundMoney(totalAssets - totalLiabilitiesWithProfit),
    },
    ratios,
  };
}

function normBillRef(ref) {
  return String(ref || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function computeBillOutstandings({ ledgers, groups, vouchers, asOfDate = new Date() }) {
  const groupById = new Map(groups.map((g) => [String(g._id), g]));
  const ledgerById = new Map(ledgers.map((l) => [String(l._id), l]));
  const refTime = new Date(asOfDate).getTime();

  // Chronological order ensures FIFO settlement behaves predictably
  const activeVouchers = (vouchers || [])
    .filter((v) => v.status !== 'cancelled' && !v.isOptional && v.voucherType !== 'Memo')
    .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

  // Per-party bill buckets + alias lookup (supports matching billRef, referenceNumber, or voucherNumber)
  const billsByParty = new Map(); // ledgerId -> Map(normRef -> bill)
  const aliasByParty = new Map(); // ledgerId -> Map(normVoucherNo -> primaryNormRef)
  const settlements = [];

  for (const v of activeVouchers) {
    for (const e of v.entries || []) {
      const ledger = ledgerById.get(String(e.ledgerId));
      if (!ledger) continue;
      const grp = groupById.get(String(ledger.groupId));
      if (!['Sundry Debtors', 'Sundry Creditors'].includes(grp?.name)) continue;

      const lid = String(ledger._id);
      const isDebtor = grp.name === 'Sundry Debtors';
      // For Debtors: Dr increases receivable, Cr settles it. For Creditors: Cr increases payable, Dr settles it.
      const amt = roundMoney(e.amount);
      if (amt <= 0) continue;
      const isBillIncrease = isDebtor ? e.type === 'Dr' : e.type === 'Cr';

      const displayRef = String(e.billRef || v.referenceNumber || v.voucherNumber || '').trim();
      const keyRef = normBillRef(displayRef);
      const vNoRef = normBillRef(v.voucherNumber);

      if (isBillIncrease) {
        if (!billsByParty.has(lid)) billsByParty.set(lid, new Map());
        if (!aliasByParty.has(lid)) aliasByParty.set(lid, new Map());
        const pBills = billsByParty.get(lid);
        const pAlias = aliasByParty.get(lid);

        const primaryKey = keyRef || vNoRef || `VCH-${v._id || Math.random()}`;
        if (!pBills.has(primaryKey)) {
          pBills.set(primaryKey, {
            ledgerId: lid,
            ledgerName: ledger.name,
            partyKind: isDebtor ? 'receivable' : 'payable',
            billRef: displayRef || v.voucherNumber || primaryKey,
            billDate: v.date,
            dueDate: e.dueDate || v.date,
            originalAmount: 0,
            pendingAmount: 0,
          });
        }
        const b = pBills.get(primaryKey);
        b.originalAmount = roundMoney(b.originalAmount + amt);
        b.pendingAmount = roundMoney(b.pendingAmount + amt);
        if (e.dueDate) b.dueDate = e.dueDate;
        if (vNoRef && vNoRef !== primaryKey) pAlias.set(vNoRef, primaryKey);
        if (v.referenceNumber) {
          const rNo = normBillRef(v.referenceNumber);
          if (rNo && rNo !== primaryKey) pAlias.set(rNo, primaryKey);
        }
      } else {
        settlements.push({
          ledgerId: lid,
          ledgerName: ledger.name,
          isDebtor,
          amount: amt,
          billType: e.billType || 'On Account',
          refCandidates: [normBillRef(e.billRef), normBillRef(v.referenceNumber)].filter(Boolean),
          date: v.date,
        });
      }
    }
  }

  // Pass 2: Apply exact normalized billRef matches first, then FIFO settle any remaining balance for the same party
  for (const s of settlements) {
    const pBills = billsByParty.get(s.ledgerId);
    if (!pBills || pBills.size === 0) continue;
    const pAlias = aliasByParty.get(s.ledgerId) || new Map();
    let remaining = s.amount;

    // 2a. Exact normalized ref match (case-insensitive, whitespace-insensitive, alias-aware)
    for (const cand of s.refCandidates) {
      if (remaining <= 0.01) break;
      const targetKey = pBills.has(cand) ? cand : pAlias.get(cand);
      if (!targetKey || !pBills.has(targetKey)) continue;
      const bill = pBills.get(targetKey);
      if (bill.pendingAmount <= 0.01) continue;
      const applied = Math.min(bill.pendingAmount, remaining);
      bill.pendingAmount = roundMoney(bill.pendingAmount - applied);
      remaining = roundMoney(remaining - applied);
    }

    // 2b. FIFO settlement for On-Account receipts/payments or remaining overpayment on the same party
    if (remaining > 0.01) {
      const openSorted = Array.from(pBills.values())
        .filter((b) => b.pendingAmount > 0.01)
        .sort((a, b) => new Date(a.billDate || 0) - new Date(b.billDate || 0));
      for (const bill of openSorted) {
        if (remaining <= 0.01) break;
        const applied = Math.min(bill.pendingAmount, remaining);
        bill.pendingAmount = roundMoney(bill.pendingAmount - applied);
        remaining = roundMoney(remaining - applied);
      }
    }
  }

  const receivables = [];
  const payables = [];
  for (const pBills of billsByParty.values()) {
    for (const b of pBills.values()) {
      if (b.pendingAmount <= 0.01) continue;
      const ageDays = Math.max(0, Math.floor((refTime - new Date(b.dueDate || b.billDate).getTime()) / (24 * 3600 * 1000)));
      const bucket = ageDays <= 30 ? '0-30' : ageDays <= 60 ? '31-60' : ageDays <= 90 ? '61-90' : '90+';
      const row = { ...b, ageDays, bucket };
      if (b.partyKind === 'receivable') receivables.push(row);
      else payables.push(row);
    }
  }

  return {
    receivables,
    payables,
    totalReceivable: roundMoney(receivables.reduce((s, r) => s + r.pendingAmount, 0)),
    totalPayable: roundMoney(payables.reduce((s, r) => s + r.pendingAmount, 0)),
  };
}

export async function ensureTallyDefaults(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre }) {
  const key = `tally:defaults:${organizationId}`;
  if (await cacheGet(key)) return [];
  const existingGroups = await AccountGroup.find({ organizationId }).lean();
  if (existingGroups.length > 0) {
    await cacheSet(key, true, 600);
    return existingGroups;
  }

  const groups = await AccountGroup.insertMany(
    DEFAULT_TALLY_GROUPS.map((g) => ({ ...g, organizationId })),
    { ordered: false },
  ).catch(() => AccountGroup.find({ organizationId }).lean());

  const groupMap = new Map(groups.map((g) => [g.name, g._id]));
  const ledgerDocs = DEFAULT_TALLY_LEDGERS.filter((l) => groupMap.has(l.groupName)).map((l) => ({
    organizationId,
    name: l.name,
    groupId: groupMap.get(l.groupName),
    openingBalance: 0,
    openingType: l.openingType,
    taxType: l.taxType || 'none',
    taxRate: l.taxRate || 0,
    tdsSection: l.tdsSection || '',
  }));

  if (ledgerDocs.length) {
    await Ledger.insertMany(ledgerDocs, { ordered: false }).catch(() => {});
  }

  await Currency.updateOne(
    { organizationId, code: 'INR' },
    { $setOnInsert: { organizationId, code: 'INR', symbol: '₹', name: 'Indian Rupee', exchangeRate: 1, isBase: true } },
    { upsert: true },
  ).catch(() => {});

  const cat = await CostCategory.findOneAndUpdate(
    { organizationId, name: 'Departments' },
    { $setOnInsert: { organizationId, name: 'Departments', allocateRevenue: true } },
    { upsert: true, new: true },
  ).catch(() => null);

  if (cat) {
    await CostCentre.insertMany(
      ['Production', 'Quality Control', 'Store & Logistics', 'Administration', 'Toolroom'].map((name) => ({
        organizationId,
        name,
        categoryId: cat._id,
      })),
      { ordered: false },
    ).catch(() => {});
  }

  await cacheSet(key, true, 600);
  return groups;
}

export async function syncPartiesToLedgers(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre, Customer, Supplier }, force = false) {
  const runSync = async () => {
    await ensureTallyDefaults(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre });
    const [debtorGroup, creditorGroup, customers, suppliers, existing] = await Promise.all([
      AccountGroup.findOne({ organizationId, name: 'Sundry Debtors' }).lean(),
      AccountGroup.findOne({ organizationId, name: 'Sundry Creditors' }).lean(),
      Customer.find({ organizationId }).lean(),
      Supplier.find({ organizationId }).lean(),
      Ledger.find({ organizationId }).lean(),
    ]);

    const created = [];
    if (debtorGroup) {
      for (const c of customers) {
        const match = existing.find(
          (l) => (l.customerId && String(l.customerId) === String(c._id)) || l.name.toLowerCase() === c.name.trim().toLowerCase(),
        );
        if (match) {
          if (!match.customerId || (!match.gstin && c.gstin) || (!match.state && c.state)) {
            await Ledger.updateOne(
              { _id: match._id },
              {
                $set: {
                  customerId: match.customerId || c._id,
                  partyType: match.partyType === 'none' ? 'customer' : match.partyType,
                  gstin: match.gstin || c.gstin || '',
                  state: match.state || c.state || '',
                },
              },
            ).catch(() => {});
          }
          continue;
        }
        const doc = await Ledger.create({
          organizationId,
          name: c.name,
          alias: c.customerCode || '',
          groupId: debtorGroup._id,
          openingType: 'Dr',
          gstin: c.gstin || '',
          state: c.state || '',
          gstRegistrationType: c.gstin ? 'Regular' : 'Unregistered',
          maintainBillByBill: true,
          partyType: 'customer',
          customerId: c._id,
        }).catch(() => null);
        if (doc) {
          existing.push(doc);
          created.push(doc);
        }
      }
    }

    if (creditorGroup) {
      for (const s of suppliers) {
        const match = existing.find(
          (l) => (l.supplierId && String(l.supplierId) === String(s._id)) || l.name.toLowerCase() === s.name.trim().toLowerCase(),
        );
        if (match) {
          if (!match.supplierId || (!match.gstin && s.gstin) || (!match.state && s.state)) {
            await Ledger.updateOne(
              { _id: match._id },
              {
                $set: {
                  supplierId: match.supplierId || s._id,
                  partyType: match.partyType === 'none' ? 'supplier' : match.partyType,
                  gstin: match.gstin || s.gstin || '',
                  state: match.state || s.state || '',
                },
              },
            ).catch(() => {});
          }
          continue;
        }
        const doc = await Ledger.create({
          organizationId,
          name: s.name,
          groupId: creditorGroup._id,
          openingType: 'Cr',
          gstin: s.gstin || '',
          state: s.state || '',
          gstRegistrationType: s.gstin ? 'Regular' : 'Unregistered',
          maintainBillByBill: true,
          partyType: 'supplier',
          supplierId: s._id,
        }).catch(() => null);
        if (doc) {
          existing.push(doc);
          created.push(doc);
        }
      }
    }
    return created;
  };
  const syncKey = `tally:partiesSynced:${organizationId}`;
  if (!force && (await cacheGet(syncKey))) return [];
  const created = await runSync();
  await cacheSet(syncKey, true, 120);
  return created;
}

// Fast O(1) single-party ledger upsert (avoids scanning 5 collections on customer/supplier creation).
export async function syncSinglePartyLedger(organizationId, partyDoc, kind, { AccountGroup, Ledger, Currency, CostCategory, CostCentre }) {
  if (!partyDoc) return null;
  await cacheDel(`tally:partiesSynced:${organizationId}`);
  await ensureTallyDefaults(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre });
  const isCust = kind === 'customer';
  const groupName = isCust ? 'Sundry Debtors' : 'Sundry Creditors';
  const group = await AccountGroup.findOne({ organizationId, name: groupName }).select('_id').lean();
  if (!group) return null;

  const filter = isCust
    ? { organizationId, $or: [{ customerId: partyDoc._id }, { name: partyDoc.name }] }
    : { organizationId, $or: [{ supplierId: partyDoc._id }, { name: partyDoc.name }] };

  return Ledger.findOneAndUpdate(
    filter,
    {
      $setOnInsert: {
        organizationId,
        name: partyDoc.name,
        alias: partyDoc.customerCode || '',
        groupId: group._id,
        openingType: isCust ? 'Dr' : 'Cr',
        maintainBillByBill: true,
        partyType: kind,
        ...(isCust ? { customerId: partyDoc._id } : { supplierId: partyDoc._id }),
      },
      $set: {
        ...(partyDoc.gstin ? { gstin: partyDoc.gstin, gstRegistrationType: 'Regular' } : {}),
        ...(partyDoc.state ? { state: partyDoc.state } : {}),
      },
    },
    { upsert: true, new: true },
  ).catch(() => null);
}
