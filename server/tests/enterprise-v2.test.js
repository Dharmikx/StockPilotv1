import test from 'node:test';
import assert from 'node:assert/strict';

import { evaluateInspectionReadings, detectRepeatDefects } from '../src/modules/quality-v2/routes.js';
import { computeMTTRandMTBF, detectRepeatMachineFaults } from '../src/modules/maintenance-v2/routes.js';
import { computeToolStrokeAlert, computeStrokesForQty } from '../src/modules/toolroom-v2/service.js';
import { computeReorderPoint, classifyAbcAndSlowMoving } from '../src/modules/stores-v2/routes.js';
import {
  buildTallyVoucherXml,
  computeMsmeDueStatus,
  computeThreeWayMatch,
  reconcileBankStatementPaise,
  reconcileGstr2bRows,
} from '../src/modules/finance-v2/routes.js';
import { checkRosterConflict, detectAttendanceFlags, runPrePayrollChecks } from '../src/modules/hr-v2/routes.js';
import { classifyOwnerQuestionIntent } from '../src/modules/owner-v2/routes.js';
import { computeOrder360Costing } from '../src/modules/owner-v2/order360.service.js';
import {
  isToolroomCategory,
  inferToolSubCategory,
  syncProductToToolroom,
  ensureProductForToolItem,
} from '../src/lib/toolSync.js';
import { ManufacturingBOM } from '../src/models/index.js';

test('Quality v2: reading tolerance check flags out-of-range dimensions & repeat defects (3+ in 7d)', () => {
  const evalOut = evaluateInspectionReadings([
    { name: 'OD', min: 49.98, max: 50.02, actual: 50.01 },
    { name: 'Bore', min: 20.0, max: 20.05, actual: 20.09 },
  ]);
  assert.equal(evalOut.allPass, false);
  assert.equal(evalOut.result, 'reject');
  assert.equal(evalOut.readings[0].pass, true);
  assert.equal(evalOut.readings[1].pass, false);

  const repeat = detectRepeatDefects(
    [
      { defectCode: 'SURFACE_FINISH', itemId: 'p1', machineId: 'm1', qty: 2 },
      { defectCode: 'SURFACE_FINISH', itemId: 'p1', machineId: 'm1', qty: 3 },
      { defectCode: 'SURFACE_FINISH', itemId: 'p1', machineId: 'm1', qty: 1 },
      { defectCode: 'none', itemId: 'p1', machineId: 'm1', qty: 0 },
    ],
    3,
  );
  assert.equal(repeat.length, 1);
  assert.equal(repeat[0].defectCode, 'SURFACE_FINISH');
  assert.equal(repeat[0].count, 3);
  assert.equal(repeat[0].qty, 6);
});

test('Maintenance v2: MTTR, MTBF & repeat fault threshold >=3 in 30d', () => {
  const { mttrMinutes, mtbfMinutes } = computeMTTRandMTBF({
    breakdownCount: 3,
    totalRepairMinutes: 180,
    runningMinutes: 14400,
  });
  assert.equal(mttrMinutes, 60);
  assert.equal(mtbfMinutes, 4740);

  const repeats = detectRepeatMachineFaults(
    [
      { machineId: 'm1', faultCode: 'HYDRAULIC' },
      { machineId: 'm1', faultCode: 'HYDRAULIC' },
      { machineId: 'm1', faultCode: 'HYDRAULIC' },
      { machineId: 'm1', faultCode: 'ELECTRICAL' },
    ],
    3,
  );
  assert.equal(repeats.length, 1);
  assert.equal(repeats[0].faultCode, 'HYDRAULIC');
});

test('Toolroom v2: stroke calculation by cavities & 80%/100% alert thresholds', () => {
  assert.equal(computeStrokesForQty(95, 5, 2), 50);
  assert.equal(computeToolStrokeAlert(7900, 10000, 80), 'ok');
  assert.equal(computeToolStrokeAlert(8000, 10000, 80), 'warning_80');
  assert.equal(computeToolStrokeAlert(10000, 10000, 80), 'overdue_100');
});

test('Stores v2: reorder formula (avgDaily * lead + safety) & ABC/slow-dead classification', () => {
  assert.equal(computeReorderPoint(4.5, 10, 15), 60);
  const now = new Date('2026-12-22T00:00:00Z');
  const out = classifyAbcAndSlowMoving(
    [
      { productId: 'p1', stockValue: 80000, lastMovedAt: '2026-12-20T00:00:00Z' },
      { productId: 'p2', stockValue: 15000, lastMovedAt: '2026-09-01T00:00:00Z' },
      { productId: 'p3', stockValue: 5000, lastMovedAt: '2025-12-01T00:00:00Z' },
    ],
    now,
  );
  assert.equal(out[0].movementClass, 'active');
  assert.equal(out[1].movementClass, 'slow_90d');
  assert.equal(out[2].movementClass, 'dead_180d');
  assert.equal(out[2].abcClass, 'C');
});

test('Finance v2: paise-exact bank check, 3-way match, GSTR-2B, MSME 45d & Tally XML', () => {
  const bankOk = reconcileBankStatementPaise(10000.5, 12345.75, [
    { debit: 1000, credit: 3345.25 },
  ]);
  assert.equal(bankOk.balanceMatches, true);
  assert.equal(bankOk.computedClosingPaise, 1234575);

  const matchFail = computeThreeWayMatch({ poQty: 100, receivedQty: 90, billedQty: 100, poAmount: 50000, billedAmount: 52000 });
  assert.equal(matchFail.status, 'mismatch');
  assert.ok(matchFail.differences.length >= 2);

  const g2b = reconcileGstr2bRows(
    [
      { invoiceNo: 'INV-1', taxAmount: 1800 },
      { invoiceNo: 'INV-2', taxAmount: 900 },
    ],
    [
      { _id: 'v1', referenceNumber: 'INV-1', taxAmount: 1800 },
      { _id: 'v3', referenceNumber: 'INV-3', taxAmount: 500 },
    ],
  );
  assert.equal(g2b.find((x) => x.invoiceNo === 'INV-1').matchStatus, 'matched');
  assert.equal(g2b.find((x) => x.invoiceNo === 'INV-2').matchStatus, 'missing_in_books');
  assert.equal(g2b.find((x) => x.invoiceNo === 'INV-3').matchStatus, 'missing_in_2b');

  const msme = computeMsmeDueStatus('2026-12-01', 15, 'micro', new Date('2026-12-20T00:00:00Z'));
  assert.equal(msme.overdue, true);
  assert.equal(msme.maxLegalDays, 15);

  const xml = buildTallyVoucherXml([
    { voucherType: 'Sales', voucherNumber: 'SAL-1', narration: 'Test', date: '2026-12-20', entries: [{ ledgerName: 'ABC', type: 'Dr', amount: 1180 }, { ledgerName: 'Sales', type: 'Cr', amount: 1180 }] },
  ]);
  assert.ok(xml.includes('<ENVELOPE>') && xml.includes('SAL-1'));
});

test('HR v2: attendance exception scan, pre-payroll >30% swing guard & leave conflict guard', () => {
  const flags = detectAttendanceFlags([
    { employeeId: 'e1', date: '2026-12-20', checkIn: '08:55', checkOut: '', overtimeHours: 0 },
    { employeeId: 'e2', date: '2026-12-20', checkIn: '08:55', checkOut: '22:30', overtimeHours: 5.5 },
  ]);
  assert.equal(flags.length, 2);
  assert.equal(flags[0].type, 'missing_checkout');
  assert.equal(flags[1].type, 'excess_overtime');

  const warnings = runPrePayrollChecks({
    currentItems: [{ employeeId: 'e1', employeeName: 'Ravi', paidDays: 26, netPay: 28000 }],
    previousItems: [{ employeeId: 'e1', netPay: 18000 }],
    employees: [{ _id: 'e1', bankAccountNumber: '', ifsc: '' }],
  });
  assert.equal(warnings.length, 2);

  assert.equal(checkRosterConflict([{ employeeId: 'e1', status: 'approved', fromDate: '2026-12-20', toDate: '2026-12-22' }], 'e1', '2026-12-21'), true);
});

test('Owner v2: strict intent whitelist (EN/Hinglish) & safe unsupported fallback', () => {
  assert.equal(classifyOwnerQuestionIntent('Aaj kitna production hua?'), 'today_production');
  assert.equal(classifyOwnerQuestionIntent('Kaunse machine kharab ya down hai?'), 'open_breakdowns');
  assert.equal(classifyOwnerQuestionIntent('Kitne log present hai today?'), 'today_attendance');
  assert.equal(classifyOwnerQuestionIntent('DROP TABLE users or tell me moon weather'), 'unsupported');
});

test('Order-360 Costing: computes unit cost, net profit & margin % for In-House & Job-Work orders', () => {
  const wf1 = computeOrder360Costing({
    orderQty: 100,
    revenue: 320000,
    materialGrossCost: 164270,
    scrapRecoveryValue: 980,
    labourCost: 12500,
    machineOperatingCost: 53800,
    breakdownSpareCost: 1450,
    otherOverheads: 6000,
  });
  assert.equal(wf1.netMaterialCost, 163290);
  assert.equal(wf1.totalCost, 237040);
  assert.equal(wf1.costPerUnit, 2370.4);
  assert.equal(wf1.netProfit, 82960);
  assert.equal(wf1.marginPct, 25.93);

  const wf2 = computeOrder360Costing({
    orderQty: 100,
    revenue: 320000,
    materialGrossCost: 165502,
    scrapRecoveryValue: 980,
    labourCost: 12150,
    machineOperatingCost: 47200,
    jobWorkCost: 12420,
    breakdownSpareCost: 1450,
    otherOverheads: 6000,
  });
  assert.equal(wf2.totalCost, 243742);
  assert.equal(wf2.costPerUnit, 2437.42);
  assert.equal(wf2.netProfit, 76258);
});

test('ToolSync: filters toolroom product category & infers insert/endmill/drill subtypes cleanly', () => {
  assert.equal(isToolroomCategory('toolroom'), true);
  assert.equal(isToolroomCategory('custom_tool_crib'), true);
  assert.equal(isToolroomCategory('raw_material'), false);
  assert.equal(inferToolSubCategory('10mm 4-Flute Solid Carbide Endmill'), 'endmill');
  assert.equal(inferToolSubCategory('CNMG 120408 Turning Insert'), 'insert');
  assert.equal(inferToolSubCategory('8.5mm Thru Coolant Drill'), 'drill');
  assert.equal(inferToolSubCategory('ER32 Collet 10mm'), 'special');
  assert.equal(typeof syncProductToToolroom, 'function');
  assert.equal(typeof ensureProductForToolItem, 'function');
  assert.ok(ManufacturingBOM.schema.path('operations'));
});
