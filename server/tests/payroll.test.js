import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLeaveDays, calculatePayslip } from '../src/lib/payroll.js';

test('leave day calculator supports full days, half days, and rejects invalid ranges', () => {
  assert.equal(calculateLeaveDays('2026-12-10', '2026-12-12', false), 3);
  assert.equal(calculateLeaveDays('2026-12-10', '2026-12-10', true), 0.5);
  assert.throws(() => calculateLeaveDays('2026-12-12', '2026-12-10', false), /Invalid/);
  assert.throws(() => calculateLeaveDays('2026-12-10', '2026-12-11', true), /single date/i);
});

test('payroll calculation prorates attendance, overtime, statutory PF/ESI, and advance recovery', () => {
  const employee = {
    _id: 'emp1',
    employeeCode: 'EMP-001',
    name: 'Ramesh Patel',
    department: 'Production',
    salaryStructure: {
      basic: 13000,
      hra: 5200,
      conveyance: 1600,
      specialAllowance: 1000,
      pfEmployeePercent: 12,
      pfEmployerPercent: 12,
      esiEmployeePercent: 0.75,
      esiEmployerPercent: 3.25,
      professionalTax: 200,
      tdsMonthly: 0,
    },
  };

  const attendanceRecords = Array.from({ length: 24 }, (_, i) => ({
    status: 'present',
    overtimeHours: i === 0 ? 8 : 0,
  }));

  const payslip = calculatePayslip({
    employee,
    attendanceRecords,
    approvedLeaves: [{ leaveType: 'cl', days: 2 }],
    holidaysCount: 0,
    workingDays: 26,
    bonus: 500,
    activeAdvance: { amount: 5000, recoveredAmount: 1000, monthlyRecovery: 1000 },
  });

  assert.equal(payslip.paidDays, 26);
  assert.equal(payslip.lopDays, 0);
  // 8 OT hours on 13000 / (26*8) = 62.5/hr * 8 * 1.5 = 750
  assert.equal(payslip.earnings.overtimePay, 750);
  assert.equal(payslip.earnings.bonus, 500);
  assert.equal(payslip.grossPay, 22050);
  // Gross > 21000 => ESI is 0
  assert.equal(payslip.deductions.esiEmployee, 0);
  assert.equal(payslip.deductions.pfEmployee, 1560);
  assert.equal(payslip.deductions.professionalTax, 200);
  assert.equal(payslip.deductions.advanceRecovery, 1000);
  assert.equal(payslip.totalDeductions, 2760);
  assert.equal(payslip.netPay, 19290);
});
