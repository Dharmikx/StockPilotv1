import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTimeHHMM, computeShiftHours } from '../src/lib/peopleSync.js';
import { parseNaturalProductionNote } from '../src/modules/production-v2/services/ai.service.js';

test('normalizeTimeHHMM parses 12h and 24h shift times accurately', () => {
  assert.equal(normalizeTimeHHMM('9am'), '09:00');
  assert.equal(normalizeTimeHHMM('9:30 pm'), '21:30');
  assert.equal(normalizeTimeHHMM('12am'), '00:00');
  assert.equal(normalizeTimeHHMM('12pm'), '12:00');
  assert.equal(normalizeTimeHHMM('09:15'), '09:15');
  assert.equal(normalizeTimeHHMM('21:00'), '21:00');
  assert.equal(normalizeTimeHHMM('invalid'), '');
});

test('computeShiftHours calculates regular, overtime, and overnight shift hours', () => {
  const day12 = computeShiftHours('09:00', '21:00', 8);
  assert.equal(day12.totalHours, 12);
  assert.equal(day12.overtimeHours, 4);

  const night12 = computeShiftHours('21:00', '09:00', 8);
  assert.equal(night12.totalHours, 12);
  assert.equal(night12.overtimeHours, 4);

  const normal8 = computeShiftHours('09:00', '17:00', 8);
  assert.equal(normal8.totalHours, 8);
  assert.equal(normal8.overtimeHours, 0);
});

test('parseNaturalProductionNote extracts qty, product WO, setup, machine, operator and in/out times', () => {
  const parsed = parseNaturalProductionNote(
    '20 nos screw jack setup 1 against WO-001 on CNC-1 operator ramesh 9am to 9pm',
    {
      workOrders: [{ _id: 'wo1', number: 'WO-001', productId: { name: 'Screw Jack' } }],
      machines: [{ _id: 'm1', code: 'CNC-1', name: 'Haas CNC' }],
      operators: [{ _id: 'op1', name: 'Ramesh Patel', employeeCode: 'OP-01' }],
    },
  );
  assert.equal(parsed.rows.length, 1);
  const row = parsed.rows[0];
  assert.equal(row.goodQty, 20);
  assert.equal(row.rawWorkOrder, 'WO-001');
  assert.equal(row.rawOperation, 'Setup 1');
  assert.equal(row.rawMachine, 'CNC-1');
  assert.equal(row.rawOperator, 'Ramesh Patel');
  assert.equal(row.inTime, '09:00');
  assert.equal(row.outTime, '21:00');
});
