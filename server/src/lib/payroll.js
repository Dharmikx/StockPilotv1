import { roundMoney } from './accounting.js';
import { cached } from './cache.js';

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

function toUtcDateStart(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function zeroPayslip(employee, safeWorkingDays) {
  return {
    employeeId: employee._id,
    employeeCode: employee.employeeCode,
    employeeName: employee.name,
    department: employee.department || '',
    workingDays: safeWorkingDays,
    presentDays: 0,
    paidDays: 0,
    lopDays: 0,
    overtimeHours: 0,
    earnings: {
      basic: 0,
      hra: 0,
      conveyance: 0,
      specialAllowance: 0,
      overtimePay: 0,
      bonus: 0,
    },
    deductions: {
      pfEmployee: 0,
      esiEmployee: 0,
      professionalTax: 0,
      tds: 0,
      advanceRecovery: 0,
      otherDeduction: 0,
    },
    employerContributions: {
      pfEmployer: 0,
      esiEmployer: 0,
    },
    grossPay: 0,
    totalDeductions: 0,
    netPay: 0,
    paymentStatus: 'pending',
  };
}

export function calculatePayslip({
  employee,
  month,
  year,
  attendanceRecords = [],
  approvedLeaves = [],
  holidaysCount = 0,
  holidayDates = [],
  workingDays = null,
  bonus = 0,
  otherDeduction = 0,
  activeAdvance = null,
}) {
  const daysInMonth = month && year ? new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate() : 26;
  const safeWorkingDays = Math.max(1, Number(workingDays || daysInMonth));
  const salary = employee.salaryStructure || {};

  // Check employment eligibility against payroll month/year and dateOfJoining
  let eligibleWorkingDays = safeWorkingDays;
  let dojStr = null;

  if (month && year) {
    const monthStart = new Date(Date.UTC(Number(year), Number(month) - 1, 1));
    const daysInMonth = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
    const monthEnd = new Date(Date.UTC(Number(year), Number(month) - 1, daysInMonth));
    const doj = toUtcDateStart(employee.dateOfJoining);

    if (doj) {
      dojStr = doj.toISOString().slice(0, 10);
      // Joined after this payroll month ended => 0 salary for this month
      if (doj > monthEnd) {
        return zeroPayslip(employee, safeWorkingDays);
      }
      // Joined mid-month => prorate maximum eligible working days from joining date
      if (doj > monthStart) {
        const activeCalendarDays = daysInMonth - doj.getUTCDate() + 1;
        eligibleWorkingDays = Math.max(0, roundMoney((safeWorkingDays * activeCalendarDays) / daysInMonth));
        if (eligibleWorkingDays <= 0) {
          return zeroPayslip(employee, safeWorkingDays);
        }
      }
    }
  }

  const validAttendance = dojStr
    ? attendanceRecords.filter((a) => !a.date || a.date >= dojStr)
    : attendanceRecords;
  const validLeaves = dojStr
    ? approvedLeaves.filter((l) => !l.fromDate || l.fromDate >= dojStr)
    : approvedLeaves;

  let presentDays = 0;
  let overtimeHours = 0;
  let explicitAbsents = 0;

  for (const a of validAttendance) {
    if (['present', 'on_duty', 'week_off', 'holiday'].includes(a.status)) presentDays += 1;
    else if (a.status === 'half_day') presentDays += 0.5;
    else if (a.status === 'absent') explicitAbsents += 1;
    overtimeHours = roundMoney(overtimeHours + Number(a.overtimeHours || 0));
  }

  let paidLeaveDays = 0;
  let lopLeaveDays = 0;
  for (const lv of validLeaves) {
    if (lv.leaveType === 'lop') lopLeaveDays += Number(lv.days || 0);
    else paidLeaveDays += Number(lv.days || 0);
  }

  const hasAttendance = validAttendance.length > 0;
  const markedDates = new Set(validAttendance.map((a) => a.date).filter(Boolean));
  const eligibleHolidays =
    holidayDates && holidayDates.length > 0
      ? holidayDates.filter((d) => (!dojStr || d >= dojStr) && !markedDates.has(d)).length
      : holidaysCount;

  const effectivePresent = hasAttendance
    ? Math.min(eligibleWorkingDays, presentDays + eligibleHolidays)
    : Math.max(0, eligibleWorkingDays - paidLeaveDays - lopLeaveDays);
  const paidDays = Math.min(eligibleWorkingDays, Math.max(0, effectivePresent + paidLeaveDays));
  const lopDays = hasAttendance
    ? Math.max(0, roundMoney(eligibleWorkingDays - paidDays))
    : Math.max(lopLeaveDays, explicitAbsents);

  if (paidDays <= 0 && overtimeHours <= 0 && Number(bonus || 0) <= 0) {
    return zeroPayslip(employee, safeWorkingDays);
  }

  const ratio = Math.min(1, paidDays / safeWorkingDays);
  const basic = roundMoney(Number(salary.basic || 0) * ratio);
  const hra = roundMoney(Number(salary.hra || 0) * ratio);
  const conveyance = roundMoney(Number(salary.conveyance || 0) * ratio);
  const specialAllowance = roundMoney(Number(salary.specialAllowance || 0) * ratio);

  const hourlyRate = Number(salary.basic || 0) / (safeWorkingDays * 8);
  const overtimePay = roundMoney(hourlyRate * overtimeHours * 1.5);
  const safeBonus = roundMoney(bonus);
  const grossPay = roundMoney(basic + hra + conveyance + specialAllowance + overtimePay + safeBonus);

  if (grossPay <= 0) {
    return zeroPayslip(employee, safeWorkingDays);
  }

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

export function computeAccruedPayrollToDate({
  employees = [],
  attendanceRecords = [],
  approvedLeaves = [],
  asOfDate = new Date(),
}) {
  const ref = new Date(asOfDate);
  const year = ref.getUTCFullYear();
  const month = ref.getUTCMonth() + 1;
  const dayOfMonth = ref.getUTCDate();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const asOfDayStart = new Date(Date.UTC(year, month - 1, dayOfMonth));
  const asOfStr = asOfDayStart.toISOString().slice(0, 10);

  let totalAccrued = 0;
  for (const emp of employees) {
    if (!['active', 'probation', 'on_notice'].includes(emp.status || 'active')) continue;
    const s = emp.salaryStructure || {};
    const monthlyGross = roundMoney(
      Number(s.basic || 0) + Number(s.hra || 0) + Number(s.conveyance || 0) + Number(s.specialAllowance || 0),
    );
    if (monthlyGross <= 0) continue;

    const doj = toUtcDateStart(emp.dateOfJoining);
    if (doj && doj > asOfDayStart) continue;

    const dojStr = doj ? doj.toISOString().slice(0, 10) : null;
    const empAtt = attendanceRecords.filter(
      (a) =>
        String(a.employeeId) === String(emp._id) &&
        (!a.date || (a.date <= asOfStr && (!dojStr || a.date >= dojStr))),
    );
    const empLeaves = approvedLeaves.filter(
      (l) =>
        String(l.employeeId) === String(emp._id) &&
        (!l.fromDate || (l.fromDate <= asOfStr && (!dojStr || l.fromDate >= dojStr))),
    );

    if (empAtt.length > 0) {
      let present = 0;
      let ot = 0;
      for (const a of empAtt) {
        if (['present', 'on_duty', 'week_off', 'holiday'].includes(a.status)) present += 1;
        else if (a.status === 'half_day') present += 0.5;
        ot = roundMoney(ot + Number(a.overtimeHours || 0));
      }
      const paidLeave = empLeaves
        .filter((l) => l.leaveType !== 'lop')
        .reduce((sum, l) => sum + Number(l.days || 0), 0);
      const earnedDays = Math.min(26, present + paidLeave);
      const hourlyRate = Number(s.basic || 0) / (26 * 8);
      const otPay = roundMoney(hourlyRate * ot * 1.5);
      totalAccrued = roundMoney(totalAccrued + (monthlyGross * earnedDays) / 26 + otPay);
    } else {
      const effectiveStart = doj && doj > monthStart ? doj : monthStart;
      const elapsedDays = Math.max(0, Math.floor((asOfDayStart - effectiveStart) / (24 * 3600 * 1000)) + 1);
      totalAccrued = roundMoney(totalAccrued + (monthlyGross * elapsedDays) / daysInMonth);
    }
  }

  return roundMoney(totalAccrued);
}

export async function ensureHRDefaults(organizationId, { Shift, Department }) {
  return cached('hr:defaults', 600, organizationId, async () => {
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
    return true;
  });
}
