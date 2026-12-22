import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDelayMetrics, addWorkingDays, workingDaysBetween } from '../src/modules/production-v2/services/delay.service.js';
import { evaluateMaterialShortage, evaluateAbnormalConsumption, evaluateRejectionSpikes } from '../src/modules/production-v2/services/material.service.js';
import { fallbackClassifyQuestion } from '../src/modules/production-v2/services/ai.service.js';

test('F3 delay risk flags Red when expected finish exceeds due date and computes 7d rate', () => {
  const today = '2026-12-21'; // Monday
  const res = computeDelayMetrics({
    workOrder: { quantity: 100, dueDate: '2026-12-23T18:00:00.000Z' },
    operationsDef: [{ operationName: 'Turning', sequence: 0, standardCycleMinutes: 5 }],
    entries30d: [
      { operationName: 'Turning', date: '2026-12-19', goodQty: 35, rejectQty: 1, scrapQty: 0 },
      { operationName: 'Turning', date: '2026-12-21', goodQty: 35, rejectQty: 0, scrapQty: 0 },
    ],
    todayStr: today,
  });

  // 70 produced in last 7 working days -> 10/day -> 30 remaining = 3 working days -> finishes Thu Dec 24 > Dec 23 due date -> Red
  assert.equal(res.totalGoodQty, 70);
  assert.equal(res.operations[0].dailyRate, 10);
  assert.equal(res.operations[0].daysNeeded, 3);
  assert.equal(res.risk, 'red');
  assert.ok(res.reasons.some((r) => r.includes('Slow operation')));
});

test('F3 delay risk shows Green when finish is safely before due date with healthy margin', () => {
  const today = '2026-12-21';
  const res = computeDelayMetrics({
    workOrder: { quantity: 100, dueDate: '2026-12-30T18:00:00.000Z' },
    operationsDef: [{ operationName: 'Turning', sequence: 0, standardCycleMinutes: 5 }],
    entries30d: [{ operationName: 'Turning', date: '2026-12-21', goodQty: 70, rejectQty: 0, scrapQty: 0 }],
    todayStr: today,
  });
  assert.equal(res.risk, 'green');
  assert.ok(workingDaysBetween(res.expectedFinish, new Date('2026-12-30T18:00:00.000Z')) > 1);
  assert.equal(addWorkingDays('2026-12-21T00:00:00.000Z', 6).getUTCDay() !== 0, true);
});

test('F4 calculates remaining BOM demand minus (store stock - unconsumed WIP)', () => {
  const res = evaluateMaterialShortage({
    plannedQty: 200,
    completedGoodQty: 100, // 100 remaining
    bomMaterials: [{ productId: 'p1', quantityPerUnit: 2, wastagePercent: 10, unit: 'kg', role: 'raw_material' }],
    stockByProduct: new Map([['p1', 250]]),
    issuedByProduct: new Map([['p1', 280]]), // consumed estimate = 100 * 2.2 = 220 -> 60 unconsumed WIP -> net store 190
    productById: new Map([['p1', { _id: 'p1', name: 'EN24 Bar', sku: 'RM-1', unit: 'kg' }]]),
  });

  // required = 100 * 2 * 1.1 = 220; net available = 250 - 60 = 190 -> short = 30
  assert.equal(res.shortageCount, 1);
  assert.equal(res.lines[0].required, 220);
  assert.equal(res.lines[0].alreadyIssuedWip, 60);
  assert.equal(res.lines[0].short, 30);
});

test('F5 flags material issued >5% above BOM and detects 7d vs 30d machine rejection spikes', () => {
  const alerts = evaluateAbnormalConsumption({
    totalProducedQty: 100,
    bomMaterials: [{ productId: 'p1', quantityPerUnit: 1, wastagePercent: 0, unit: 'nos' }],
    issuedByProduct: new Map([['p1', 112]]), // 12% over BOM
    productById: new Map([['p1', { _id: 'p1', name: 'Blank', unit: 'nos' }]]),
    thresholdPct: 5,
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].variancePct, 12);

  const spikes = evaluateRejectionSpikes({
    todayStr: '2026-12-21',
    entries30d: [
      { machineId: { _id: 'm1', name: 'CNC-1' }, operationName: 'Turning', date: '2026-12-01', goodQty: 99, rejectQty: 1, scrapQty: 0 },
      { machineId: { _id: 'm1', name: 'CNC-1' }, operationName: 'Turning', date: '2026-12-21', goodQty: 40, rejectQty: 10, scrapQty: 0 },
    ],
  });
  assert.equal(spikes.length, 1);
  assert.ok(spikes[0].rate7Pct > spikes[0].rate30Pct);
});

test('F6 fallback Hindi/Hinglish/English question router picks strict whitelisted intents only', () => {
  assert.equal(fallbackClassifyQuestion('Aaj machine 3 ka output kitna hai?').intent, 'today_output_by_machine');
  assert.equal(fallbackClassifyQuestion('Aaj machine 3 ka output kitna hai?').machineFilter, '3');
  assert.equal(fallbackClassifyQuestion('Which work orders are delayed?').intent, 'delayed_work_orders');
  assert.equal(fallbackClassifyQuestion('Machine wise rejection rate').intent, 'rejection_by_machine');
  assert.equal(fallbackClassifyQuestion('Material shortage stock check').intent, 'material_shortages');
});
