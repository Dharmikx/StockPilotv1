import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDoubleEntry,
  computeItemInvoice,
  computeLedgerBalances,
  computeBillOutstandings,
} from '../src/lib/accounting.js';

test('double entry rejects unbalanced and accepts balanced vouchers', () => {
  assert.throws(
    () => validateDoubleEntry([
      { ledgerId: '1', type: 'Dr', amount: 1000 },
      { ledgerId: '2', type: 'Cr', amount: 900 },
    ]),
    /mismatch/i,
  );
  const res = validateDoubleEntry([
    { ledgerId: '1', type: 'Dr', amount: 1180 },
    { ledgerId: '2', type: 'Cr', amount: 1000 },
    { ledgerId: '3', type: 'Cr', amount: 90 },
    { ledgerId: '4', type: 'Cr', amount: 90 },
  ]);
  assert.equal(res.debit, 1180);
  assert.equal(res.credit, 1180);
});

test('GST item invoice computes intra-state CGST/SGST and inter-state IGST accurately', () => {
  const intra = computeItemInvoice(
    [{ description: 'Shaft', quantity: 10, rate: 500, discountPercent: 10, gstRate: 18 }],
    'intra',
  );
  assert.equal(intra.taxableTotal, 4500);
  assert.equal(intra.cgstTotal, 405);
  assert.equal(intra.sgstTotal, 405);
  assert.equal(intra.igstTotal, 0);
  assert.equal(intra.grandTotal, 5310);

  const inter = computeItemInvoice(
    [{ description: 'Shaft', quantity: 10, rate: 500, discountPercent: 10, gstRate: 18 }],
    'inter',
  );
  assert.equal(inter.cgstTotal, 0);
  assert.equal(inter.sgstTotal, 0);
  assert.equal(inter.igstTotal, 810);
  assert.equal(inter.grandTotal, 5310);
});

test('trial balance, P&L and balance sheet stay strictly balanced', () => {
  const groups = [
    { _id: 'g-cap', name: 'Capital Account', nature: 'liabilities', affectsGrossProfit: false },
    { _id: 'g-bank', name: 'Bank Accounts', nature: 'assets', affectsGrossProfit: false },
    { _id: 'g-debt', name: 'Sundry Debtors', nature: 'assets', affectsGrossProfit: false },
    { _id: 'g-sales', name: 'Sales Accounts', nature: 'income', affectsGrossProfit: true },
    { _id: 'g-exp', name: 'Direct Expenses', nature: 'expenses', affectsGrossProfit: true },
  ];
  const ledgers = [
    { _id: 'l-cap', name: 'Capital', groupId: 'g-cap', openingBalance: 100000, openingType: 'Cr' },
    { _id: 'l-bank', name: 'Bank', groupId: 'g-bank', openingBalance: 100000, openingType: 'Dr' },
    { _id: 'l-cust', name: 'Acme Motors', groupId: 'g-debt', openingBalance: 0, openingType: 'Dr' },
    { _id: 'l-sales', name: 'Sales', groupId: 'g-sales', openingBalance: 0, openingType: 'Cr' },
    { _id: 'l-power', name: 'Power', groupId: 'g-exp', openingBalance: 0, openingType: 'Dr' },
  ];
  const vouchers = [
    {
      status: 'posted',
      isOptional: false,
      voucherType: 'Sales',
      voucherNumber: 'INV-0001',
      date: '2026-12-01',
      entries: [
        { ledgerId: 'l-cust', type: 'Dr', amount: 50000, billType: 'New Ref', billRef: 'INV-0001', dueDate: '2026-12-05' },
        { ledgerId: 'l-sales', type: 'Cr', amount: 50000 },
      ],
    },
    {
      status: 'posted',
      isOptional: false,
      voucherType: 'Payment',
      voucherNumber: 'PAY-0001',
      date: '2026-12-03',
      entries: [
        { ledgerId: 'l-power', type: 'Dr', amount: 12000 },
        { ledgerId: 'l-bank', type: 'Cr', amount: 12000 },
      ],
    },
    {
      status: 'posted',
      isOptional: false,
      voucherType: 'Receipt',
      voucherNumber: 'RCP-0001',
      date: '2026-12-04',
      entries: [
        { ledgerId: 'l-bank', type: 'Dr', amount: 20000 },
        { ledgerId: 'l-cust', type: 'Cr', amount: 20000, billType: 'Agst Ref', billRef: 'INV-0001' },
      ],
    },
  ];

  const report = computeLedgerBalances({ groups, ledgers, vouchers });
  assert.equal(report.totals.closingDr, report.totals.closingCr);
  assert.equal(report.profitAndLoss.sales, 50000);
  assert.equal(report.profitAndLoss.directExpenses, 12000);
  assert.equal(report.profitAndLoss.netProfit, 38000);
  assert.equal(report.balanceSheet.totalAssets, 138000);
  assert.equal(report.balanceSheet.totalLiabilities, 138000);
  assert.equal(report.balanceSheet.difference, 0);

  const out = computeBillOutstandings({ ledgers, groups, vouchers, asOfDate: '2026-12-10' });
  assert.equal(out.totalReceivable, 30000);
  assert.equal(out.receivables[0].billRef, 'INV-0001');
  assert.equal(out.receivables[0].bucket, '0-30');
});
