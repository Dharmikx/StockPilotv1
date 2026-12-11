import { roundMoney } from './accounting.js';

export const DEFAULT_SHIFTS = [
  { name: 'Day Shift', code: 'DAY', startTime: '09:00', endTime: '18:00', workHours: 8, overtimeMultiplier: 1.5 },
  { name: 'Shift A (Morning)', code: 'A', startTime: '06:00', endTime: '14:30', workHours: 8, overtimeMultiplier: 1.5 },
  { name: 'Shift B (Evening)', code: 'B', startTime: '14:30', endTime: '23:00', workHours: 8, overtimeMultiplier: 1.5 },
  { name: 'Night Shift', code: 'NIGHT', startTime: '22:00', endTime: '06:30', workHours: 8, overtimeMultiplier: 2.0 },
];

export const DEFAULT_DEPARTMENTS = [
  { name: 'Production', code: 'PROD', description: 'CNC machining, assembly and shopfloor operations' },
  { name: 'Quality Control', code: 'QC', description: 'Incoming, in-process and final inspection' },
  { name: 'Store & Logistics', code: 'STORE', description: 'Inventory, warehousing, receiving and dispatch' },
  { name: 'Toolroom', code: 'TOOL', description: 'Cutting tools, inserts and regrinding control' },
  { name: 'Finance & Accounts', code: 'FIN', description: 'Tally accounting, GST, banking and cost control' },
  { name: 'HR & Admin', code: 'HR', description: 'People operations, payroll, safety and facility admin' },
];

export function calculateLeaveDays(fromDate, toDate, halfDay = false) {
  const start = new Date(fromDate + 'T00:00:00Z');
  const end = new Date(toDate + 'T00:00:00Z');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new Error('Invalid leave date range');
  }
  const diffDays = Math.round((end.getTime() - start.getTime()) / (24 * 3600 * 1000)) + 1;
  if (halfDay) {
    if (diffDays !== 1) throw new Error('Half-day leave must be a single date');
    return 0.5;
  }
  return diffDays;
}

export function calculatePayslip({
  employee,
  attendanceRecords = [],
  approvedLeaves = [],
  holidaysCount = 0,
  workingDays = 26,
  bonus = 0,
  otherDeduction = 0,
  activeAdvance = null,
}) {
  const safeWorkingDays = Math.max(1, Number(workingDays || 26));
  const salary = employee.salaryStructure || {};

  let presentDays = 0;
  let overtimeHours = 0;
  let explicitAbsents = 0;

  for (const a of attendanceRecords) {
    if (['present', 'on_duty', 'week_off', 'holiday'].includes(a.status)) presentDays += 1;
    else if (a.status === 'half_day') presentDays += 0.5;
    else if (a.status === 'absent') explicitAbsents += 1;
    overtimeHours = roundMoney(overtimeHours + Number(a.overtimeHours || 0));
  }

  let paidLeaveDays = 0;
  let lopLeaveDays = 0;
  for (const lv of approvedLeaves) {
    if (lv.leaveType === 'lop') lopLeaveDays += Number(lv.days || 0);
    else paidLeaveDays += Number(lv.days || 0);
  }

  // If no attendance was marked for the employee in this month, assume full attendance minus LOP unless explicit absents exist
  const hasAttendance = attendanceRecords.length > 0;
  const effectivePresent = hasAttendance ? presentDays + holidaysCount : Math.max(0, safeWorkingDays - paidLeaveDays - lopLeaveDays);
  const paidDays = Math.min(safeWorkingDays, Math.max(0, effectivePresent + paidLeaveDays));
  const lopDays = hasAttendance
    ? Math.max(0, roundMoney(safeWorkingDays - paidDays))
    : Math.max(lopLeaveDays, explicitAbsents);

  const ratio = Math.min(1, paidDays / safeWorkingDays);
  const basic = roundMoney(Number(salary.basic || 0) * ratio);
  const hra = roundMoney(Number(salary.hra || 0) * ratio);
  const conveyance = roundMoney(Number(salary.conveyance || 0) * ratio);
  const specialAllowance = roundMoney(Number(salary.specialAllowance || 0) * ratio);

  const hourlyRate = Number(salary.basic || 0) / (safeWorkingDays * 8);
  const overtimePay = roundMoney(hourlyRate * overtimeHours * 1.5);
  const safeBonus = roundMoney(bonus);
  const grossPay = roundMoney(basic + hra + conveyance + specialAllowance + overtimePay + safeBonus);

  const pfEmployee = roundMoney((basic * Number(salary.pfEmployeePercent ?? 12)) / 100);
  const pfEmployer = roundMoney((basic * Number(salary.pfEmployerPercent ?? 12)) / 100);

  // ESI applies in India when monthly gross <= 21000
  const esiApplicable = grossPay > 0 && grossPay <= 21000;
  const esiEmployee = esiApplicable ? roundMoney((grossPay * Number(salary.esiEmployeePercent ?? 0.75)) / 100) : 0;
  const esiEmployer = esiApplicable ? roundMoney((grossPay * Number(salary.esiEmployerPercent ?? 3.25)) / 100) : 0;

  const professionalTax = grossPay > 0 ? roundMoney(salary.professionalTax ?? 200) : 0;
  const tds = roundMoney(salary.tdsMonthly ?? 0);

  let advanceRecovery = 0;
  if (activeAdvance) {
    const remaining = roundMoney(Number(activeAdvance.amount || 0) - Number(activeAdvance.recoveredAmount || 0));
    advanceRecovery = Math.max(0, Math.min(remaining, Number(activeAdvance.monthlyRecovery || 0)));
  }

  const safeOther = roundMoney(otherDeduction);
  const totalDeductions = roundMoney(pfEmployee + esiEmployee + professionalTax + tds + advanceRecovery + safeOther);
  const netPay = Math.max(0, roundMoney(grossPay - totalDeductions));

  return {
    employeeId: employee._id,
    employeeCode: employee.employeeCode,
    employeeName: employee.name,
    department: employee.department || '',
    workingDays: safeWorkingDays,
    presentDays: roundMoney(effectivePresent),
    paidDays: roundMoney(paidDays),
    lopDays: roundMoney(lopDays),
    overtimeHours,
    earnings: {
      basic,
      hra,
      conveyance,
      specialAllowance,
      overtimePay,
      bonus: safeBonus,
    },
    deductions: {
      pfEmployee,
      esiEmployee,
      professionalTax,
      tds,
      advanceRecovery,
      otherDeduction: safeOther,
    },
    employerContributions: {
      pfEmployer,
      esiEmployer,
    },
    grossPay,
    totalDeductions,
    netPay,
    paymentStatus: 'pending',
  };
}

export async function ensureHRDefaults(organizationId, { Shift, Department }) {
  const [shiftCount, deptCount] = await Promise.all([
    Shift.countDocuments({ organizationId }),
    Department.countDocuments({ organizationId }),
  ]);
  if (shiftCount === 0) {
    await Shift.insertMany(DEFAULT_SHIFTS.map((s) => ({ ...s, organizationId })), { ordered: false }).catch(() => {});
  }
  if (deptCount === 0) {
    await Department.insertMany(DEFAULT_DEPARTMENTS.map((d) => ({ ...d, organizationId })), { ordered: false }).catch(() => {});
  }
}
