import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLeaveDays, calculatePayslip, computeAccruedPayrollToDate } from '../src/lib/payroll.js';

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

test('employee joined in December receives zero salary when computing October payroll', () => {
  const employee = {
    _id: 'emp2',
    employeeCode: 'EMP-102',
    name: 'December Joiner',
    department: 'Production',
    dateOfJoining: new Date('2026-12-11T00:00:00Z'),
    salaryStructure: {
      basic: 15000,
      hra: 6000,
      conveyance: 1600,
      specialAllowance: 2400,
      pfEmployeePercent: 12,
      pfEmployerPercent: 12,
      esiEmployeePercent: 0.75,
      esiEmployerPercent: 3.25,
      professionalTax: 200,
      tdsMonthly: 500,
    },
  };

  const octPayslip = calculatePayslip({
    employee,
    month: 10,
    year: 2026,
    attendanceRecords: [],
    approvedLeaves: [],
    workingDays: 26,
    activeAdvance: { amount: 5000, recoveredAmount: 0, monthlyRecovery: 1000 },
  });

  assert.equal(octPayslip.paidDays, 0);
  assert.equal(octPayslip.presentDays, 0);
  assert.equal(octPayslip.grossPay, 0);
  assert.equal(octPayslip.totalDeductions, 0);
  assert.equal(octPayslip.netPay, 0);
  assert.equal(octPayslip.employerContributions.pfEmployer, 0);
});

test('mid-month joiner without attendance is prorated from date of joining', () => {
  const employee = {
    _id: 'emp3',
    employeeCode: 'EMP-103',
    name: 'Mid Month Joiner',
    department: 'Quality Control',
    dateOfJoining: new Date('2026-10-17T00:00:00Z'), // 15 calendar days out of 31 in Oct
    salaryStructure: {
      basic: 20000,
      hra: 6000,
      conveyance: 0,
      specialAllowance: 0,
      pfEmployeePercent: 0,
      pfEmployerPercent: 0,
      esiEmployeePercent: 0,
      esiEmployerPercent: 0,
      professionalTax: 0,
      tdsMonthly: 0,
    },
  };

  const payslip = calculatePayslip({
    employee,
    month: 10,
    year: 2026,
    attendanceRecords: [],
    approvedLeaves: [],
    workingDays: 26,
  });

  assert.ok(payslip.paidDays > 0 && payslip.paidDays < 26);
  assert.ok(payslip.grossPay > 0 && payslip.grossPay < 26000);
});

test('accrued payroll to date reflects elapsed month days and excludes future joiners', () => {
  const employees = [
    {
      _id: 'e1',
      status: 'active',
      dateOfJoining: new Date('2026-01-01T00:00:00Z'),
      salaryStructure: { basic: 20000, hra: 8000, conveyance: 1500, specialAllowance: 1500 }, // 31000/mo
    },
    {
      _id: 'e2',
      status: 'active',
      dateOfJoining: new Date('2026-12-20T00:00:00Z'), // future joiner relative to Dec 12
      salaryStructure: { basic: 30000, hra: 0, conveyance: 0, specialAllowance: 0 },
    },
  ];
  const accrued = computeAccruedPayrollToDate({
    employees,
    attendanceRecords: [],
    approvedLeaves: [],
    asOfDate: new Date('2026-12-12T00:00:00Z'),
  });
  // 12 days out of 31 in Dec * 31000 = 12000; future joiner = 0
  assert.equal(accrued, 12000);
});

test('payroll automatically adds plant holiday days and uses calendar month days when workingDays omitted', () => {
  const emp = {
    _id: 'emp_hol',
    employeeCode: 'EMP-201',
    name: 'Holiday Test',
    dateOfJoining: new Date('2026-01-01T00:00:00Z'),
    salaryStructure: { basic: 31000, hra: 0, conveyance: 0, specialAllowance: 0, pfEmployeePercent: 0, esiEmployeePercent: 0, professionalTax: 0, tdsMonthly: 0 },
  };
  const augAttendance = Array.from({ length: 24 }, (_, i) => ({
    date: `2026-08-${String(i + 1).padStart(2, '0')}`,
    status: 'present',
    overtimeHours: 0,
  }));
  // 2026-08-15 is already in augAttendance above; 2026-08-28 is NOT marked in attendance => +1 holiday auto-credited
  const slip = calculatePayslip({
    employee: emp,
    month: 8,
    year: 2026,
    attendanceRecords: augAttendance,
    approvedLeaves: [{ leaveType: 'cl', days: 1, fromDate: '2026-08-29' }],
    holidayDates: ['2026-08-15', '2026-08-28'],
  });
  assert.equal(slip.workingDays, 31);
  assert.equal(slip.paidDays, 26); // 24 present + 1 un-marked holiday (Aug 28) + 1 CL
  assert.equal(slip.grossPay, 26000);
});

