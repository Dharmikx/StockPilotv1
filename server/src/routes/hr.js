import { Router } from 'express';
import { z } from 'zod';
import {
  Department,
  Shift,
  Employee,
  Attendance,
  Holiday,
  LeaveRequest,
  PayrollRun,
  EmployeeAdvance,
  ExpenseClaim,
  PerformanceReview,
  TrainingRecord,
  CompanyAsset,
  GatePass,
  Announcement,
  AdminTicket,
  Operator,
  User,
  Ledger,
  Voucher,
  Organization,
  WorkflowNotification,
  AuditLog,
} from '../models/index.js';
import { permit } from '../middleware/auth.js';
import { asyncRoute, bad } from '../lib/errors.js';
import { owned, validId } from '../lib/operations.js';
import { roundMoney, validateDoubleEntry } from '../lib/accounting.js';
import { calculateLeaveDays, calculatePayslip, ensureHRDefaults } from '../lib/payroll.js';
import { cached } from '../lib/cache.js';

const router = Router();
const org = (req) => req.user.organizationId;
const hrRoles = ['owner', 'admin', 'hr_manager', 'hr_executive'];
const canHR = permit(...hrRoles);

const parse = (schema, body) => {
  const result = schema.safeParse(body);
  if (!result.success) bad(result.error.issues.map((x) => x.path.join('.') + ': ' + x.message).join('; '));
  return result.data;
};
const id = z.string().refine(validId, 'Invalid ID');
const text = z.string().trim().min(1).max(160);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');

async function resolveMyEmployee(req) {
  const organizationId = org(req);
  let emp = await Employee.findOne({ organizationId, userId: req.user.id }).lean();
  if (!emp) {
    const user = await User.findOne({ _id: req.user.id, organizationId }).select('email').lean();
    if (user?.email) {
      emp = await Employee.findOneAndUpdate(
        { organizationId, email: user.email, userId: null },
        { $set: { userId: req.user.id } },
        { new: true },
      ).lean();
    }
  }
  return emp;
}

async function requireHRAdvanced(req, res, next) {
  const company = await Organization.findById(org(req)).select('featureFlags').lean();
  if (company?.featureFlags?.hrAdvanced === false) {
    return next(Object.assign(new Error('Advanced HR & Admin modules are disabled in company Settings'), { status: 403 }));
  }
  return next();
}

// Worker / Employee self-service endpoint: strictly scoped to own working days, OT, salary, leaves, complaints & notices.
router.get('/worker-portal', asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const now = new Date();
  const month = Math.max(1, Math.min(12, Number(req.query.month) || now.getMonth() + 1));
  const year = Math.max(2020, Math.min(2100, Number(req.query.year) || now.getFullYear()));
  const prefix = `${year}-${String(month).padStart(2, '0')}`;

  const employee = await resolveMyEmployee(req);
  const [announcements, tickets, holidays, notifications] = await Promise.all([
    Announcement.find({ organizationId }).sort({ pinned: -1, createdAt: -1 }).limit(30).lean(),
    AdminTicket.find({ organizationId, createdBy: req.user.id }).sort({ createdAt: -1 }).limit(50).lean(),
    Holiday.find({ organizationId, date: { $regex: `^${year}-` } }).sort({ date: 1 }).lean(),
    WorkflowNotification.find({ organizationId, recipientId: req.user.id }).sort({ createdAt: -1 }).limit(30).lean(),
  ]);

  if (!employee) {
    return res.json({
      linked: false,
      month,
      year,
      employee: null,
      attendanceSummary: { totalDaysMarked: 0, presentDays: 0, halfDays: 0, absentDays: 0, overtimeHours: 0, records: [] },
      payslips: [],
      leaves: [],
      tickets,
      announcements,
      holidays,
      notifications,
    });
  }

  const [attendanceRecords, leaves, payrollRuns] = await Promise.all([
    Attendance.find({ organizationId, employeeId: employee._id, date: { $regex: `^${prefix}` } }).populate('shiftId', 'name startTime endTime').sort({ date: -1 }).lean(),
    LeaveRequest.find({ organizationId, employeeId: employee._id }).sort({ createdAt: -1 }).limit(50).lean(),
    PayrollRun.find({ organizationId, 'items.employeeId': employee._id }).sort({ year: -1, month: -1 }).limit(12).lean(),
  ]);

  const presentDays = attendanceRecords.filter((a) => ['present', 'on_duty', 'week_off', 'holiday'].includes(a.status)).length;
  const halfDays = attendanceRecords.filter((a) => a.status === 'half_day').length;
  const absentDays = attendanceRecords.filter((a) => a.status === 'absent').length;
  const overtimeHours = roundMoney(attendanceRecords.reduce((s, a) => s + Number(a.overtimeHours || 0), 0));

  const payslips = payrollRuns
    .map((run) => {
      const item = run.items.find((i) => String(i.employeeId) === String(employee._id));
      return item ? { month: run.month, year: run.year, status: run.status, ...item } : null;
    })
    .filter(Boolean);

  res.json({
    linked: true,
    month,
    year,
    employee: {
      _id: employee._id,
      employeeCode: employee.employeeCode,
      name: employee.name,
      department: employee.department,
      designation: employee.designation,
      dateOfJoining: employee.dateOfJoining,
      workLocation: employee.workLocation,
      leaveBalances: employee.leaveBalances,
      salaryStructure: employee.salaryStructure,
    },
    attendanceSummary: {
      totalDaysMarked: attendanceRecords.length,
      workingDaysTotal: roundMoney(presentDays + halfDays * 0.5),
      presentDays,
      halfDays,
      absentDays,
      overtimeHours,
      records: attendanceRecords,
    },
    payslips,
    leaves,
    tickets,
    announcements,
    holidays,
    notifications,
  });
}));

router.get('/users', canHR, asyncRoute(async (req, res) => {
  const items = await User.find({ organizationId: org(req), emailVerified: true }).select('name email username role').sort({ name: 1 }).lean();
  res.json({ items });
}));

router.get('/bootstrap', asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const isAdminHR = hrRoles.includes(req.user.role);
  const today = new Date().toISOString().slice(0, 10);
  const shared = await cached(`hr:boot:${isAdminHR}:${today}`, 20, organizationId, async () => {
    await ensureHRDefaults(organizationId, { Shift, Department });
    const [departments, shifts, employees, holidays, announcements, todayAttendance, pendingLeaves, openTickets, activeVisitors, assets] = await Promise.all([
      Department.find({ organizationId }).sort({ name: 1 }).lean(),
      Shift.find({ organizationId }).sort({ name: 1 }).lean(),
      isAdminHR
        ? Employee.find({ organizationId }).populate('shiftId', 'name code').populate('reportingManagerId', 'name employeeCode').sort({ employeeCode: 1 }).lean()
        : Employee.find({ organizationId, status: { $ne: 'exited' } }).select('employeeCode name department designation reportingManagerId userId status workLocation').lean(),
      Holiday.find({ organizationId }).sort({ date: 1 }).lean(),
      Announcement.find({ organizationId }).sort({ pinned: -1, createdAt: -1 }).limit(30).lean(),
      Attendance.find({ organizationId, date: today }).lean(),
      LeaveRequest.countDocuments({ organizationId, status: 'pending' }),
      AdminTicket.countDocuments({ organizationId, status: { $in: ['open', 'in_progress'] } }),
      GatePass.countDocuments({ organizationId, status: 'in' }),
      isAdminHR ? CompanyAsset.find({ organizationId }).populate('assignedTo', 'name employeeCode').lean() : Promise.resolve([]),
    ]);
    return {
      isHRAdmin: isAdminHR,
      departments,
      shifts,
      employees,
      holidays,
      announcements,
      assets,
      stats: {
        totalEmployees: employees.length,
        activeEmployees: employees.filter((e) => e.status === 'active' || e.status === 'probation').length,
        presentToday: todayAttendance.filter((a) => ['present', 'on_duty', 'half_day'].includes(a.status)).length,
        pendingLeaves,
        openTickets,
        activeVisitors,
      },
    };
  });
  const myEmployee = (shared.employees || []).find((e) => String(e.userId) === String(req.user.id)) || null;
  res.json({ ...shared, myEmployee });
}));

router.post('/departments', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ name: text, code: text, description: z.string().max(400).default('') }), req.body);
  res.status(201).json(await Department.create({ ...d, organizationId: org(req) }));
}));

router.post('/shifts', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    name: text,
    code: text,
    startTime: z.string().default('09:00'),
    endTime: z.string().default('18:00'),
    graceMinutes: z.number().int().min(0).default(15),
    workHours: z.number().min(1).max(24).default(8),
    overtimeMultiplier: z.number().min(1).max(4).default(1.5),
  }), req.body);
  res.status(201).json(await Shift.create({ ...d, organizationId: org(req) }));
}));

router.get('/employees', asyncRoute(async (req, res) => {
  const isAdminHR = hrRoles.includes(req.user.role);
  const items = isAdminHR
    ? await Employee.find({ organizationId: org(req) }).populate('shiftId', 'name code').populate('reportingManagerId', 'name employeeCode').sort({ employeeCode: 1 }).lean()
    : await Employee.find({ organizationId: org(req) }).select('employeeCode name department designation reportingManagerId userId status workLocation').sort({ employeeCode: 1 }).lean();
  res.json({ items });
}));

router.post('/employees', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    employeeCode: text,
    name: text,
    email: z.string().max(160).default(''),
    phone: z.string().max(40).default(''),
    department: text,
    designation: text,
    employmentType: z.enum(['permanent', 'contract', 'apprentice', 'trainee']).default('permanent'),
    reportingManagerId: id.optional(),
    shiftId: id.optional(),
    userId: id.optional(),
    dateOfJoining: z.string().optional(),
    workLocation: z.string().max(120).default('Main Plant'),
    status: z.enum(['active', 'probation', 'on_notice', 'exited']).default('active'),
    bankName: z.string().max(100).default(''),
    bankAccountNumber: z.string().max(40).default(''),
    ifsc: z.string().max(20).default(''),
    pan: z.string().max(20).default(''),
    uan: z.string().max(30).default(''),
    esicNumber: z.string().max(30).default(''),
    salaryStructure: z.object({
      basic: z.number().min(0).default(15000),
      hra: z.number().min(0).default(6000),
      conveyance: z.number().min(0).default(1600),
      specialAllowance: z.number().min(0).default(2400),
      pfEmployeePercent: z.number().min(0).max(100).default(12),
      pfEmployerPercent: z.number().min(0).max(100).default(12),
      esiEmployeePercent: z.number().min(0).max(100).default(0.75),
      esiEmployerPercent: z.number().min(0).max(100).default(3.25),
      professionalTax: z.number().min(0).default(200),
      tdsMonthly: z.number().min(0).default(0),
    }).optional(),
  }), req.body);

  if (d.reportingManagerId) await owned(Employee, d.reportingManagerId, org(req));
  if (d.shiftId) await owned(Shift, d.shiftId, org(req));
  if (d.userId) await owned(User, d.userId, org(req));

  const doc = await Employee.create({
    ...d,
    organizationId: org(req),
    onboardingChecklist: [
      { task: 'ID Badge & Biometric Enrollment', done: false },
      { task: 'Shopfloor Safety & PPE Induction', done: false },
      { task: 'Bank, PAN & UAN KYC Verification', done: false },
      { task: 'IT / ERP Login Provisioned', done: Boolean(d.userId) },
    ],
  });
  res.status(201).json(doc);
}));

router.patch('/employees/:id', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    department: text.optional(),
    designation: text.optional(),
    status: z.enum(['active', 'probation', 'on_notice', 'exited']).optional(),
    dateOfJoining: z.string().optional(),
    userId: id.nullable().optional(),
    shiftId: id.nullable().optional(),
    reportingManagerId: id.nullable().optional(),
    salaryStructure: z.object({
      basic: z.number().min(0),
      hra: z.number().min(0),
      conveyance: z.number().min(0),
      specialAllowance: z.number().min(0),
      pfEmployeePercent: z.number().min(0).max(100),
      pfEmployerPercent: z.number().min(0).max(100),
      esiEmployeePercent: z.number().min(0).max(100),
      esiEmployerPercent: z.number().min(0).max(100),
      professionalTax: z.number().min(0),
      tdsMonthly: z.number().min(0),
    }).optional(),
  }), req.body);
  const emp = await owned(Employee, req.params.id, org(req));
  Object.assign(emp, d);
  await emp.save();
  res.json(emp);
}));

router.patch('/employees/:id/onboarding', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ index: z.number().int().min(0), done: z.boolean() }), req.body);
  const emp = await owned(Employee, req.params.id, org(req));
  if (!emp.onboardingChecklist[d.index]) bad('Checklist item not found', 404);
  emp.onboardingChecklist[d.index].done = d.done;
  await emp.save();
  res.json(emp);
}));

router.post('/employees/sync-operators', canHR, asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const [operators, users, existing] = await Promise.all([
    Operator.find({ organizationId }).lean(),
    User.find({ organizationId, emailVerified: true }).lean(),
    Employee.find({ organizationId }).select('employeeCode userId operatorId email').lean(),
  ]);
  const created = [];
  for (const op of operators) {
    if (existing.some((e) => String(e.operatorId) === String(op._id) || e.employeeCode === op.employeeCode.toUpperCase())) continue;
    created.push(await Employee.create({
      organizationId,
      employeeCode: op.employeeCode.toUpperCase(),
      name: op.name,
      department: 'Production',
      designation: 'Machine Operator',
      operatorId: op._id,
      status: op.active ? 'active' : 'exited',
    }));
  }
  for (const u of users) {
    if (existing.some((e) => String(e.userId) === String(u._id) || (e.email && e.email === u.email))) continue;
    const code = 'USR-' + String(u._id).slice(-5).toUpperCase();
    if (existing.some((e) => e.employeeCode === code) || created.some((e) => e.employeeCode === code)) continue;
    created.push(await Employee.create({
      organizationId,
      employeeCode: code,
      name: u.name,
      email: u.email,
      department: u.role.includes('quality') || u.role === 'qc_inspector' ? 'Quality Control' : u.role === 'store_user' ? 'Store & Logistics' : 'Administration',
      designation: u.role.replaceAll('_', ' '),
      userId: u._id,
    }));
  }
  res.json({ synced: created.length, items: created });
}));

router.get('/attendance', asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  if (typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)) {
    filter.date = req.query.date;
  } else if (req.query.month && req.query.year) {
    const m = Math.max(1, Math.min(12, Number(req.query.month) || 0));
    const y = Math.max(2020, Math.min(2100, Number(req.query.year) || 0));
    if (m && y) {
      filter.date = { $regex: `^${y}-${String(m).padStart(2, '0')}` };
    }
  }
  if (!hrRoles.includes(req.user.role)) {
    const me = await resolveMyEmployee(req);
    filter.employeeId = me?._id || null;
  }
  const items = await Attendance.find(filter).populate('employeeId', 'employeeCode name department').populate('shiftId', 'name code').sort({ date: -1 }).limit(500).lean();
  res.json({ items });
}));

router.post('/attendance', canHR, asyncRoute(async (req, res) => {
  const recordSchema = z.object({
    employeeId: id,
    date: dateStr,
    shiftId: id.optional(),
    status: z.enum(['present', 'absent', 'half_day', 'on_leave', 'holiday', 'week_off', 'on_duty']),
    checkIn: z.string().max(10).default(''),
    checkOut: z.string().max(10).default(''),
    lateMinutes: z.number().min(0).default(0),
    overtimeHours: z.number().min(0).default(0),
    notes: z.string().max(200).default(''),
  });
  const body = Array.isArray(req.body.records)
    ? parse(z.object({ records: z.array(recordSchema).min(1).max(200) }), req.body).records
    : [parse(recordSchema, req.body)];

  const saved = [];
  for (const r of body) {
    await owned(Employee, r.employeeId, org(req));
    if (r.shiftId) await owned(Shift, r.shiftId, org(req));
    const doc = await Attendance.findOneAndUpdate(
      { organizationId: org(req), employeeId: r.employeeId, date: r.date },
      { $set: { ...r, organizationId: org(req), markedBy: req.user.id } },
      { upsert: true, new: true, runValidators: true },
    );
    saved.push(doc);
  }
  res.status(201).json({ items: saved });
}));

router.get('/holidays', asyncRoute(async (req, res) => {
  res.json({ items: await Holiday.find({ organizationId: org(req) }).sort({ date: 1 }).lean() });
}));

router.post('/holidays', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ name: text, date: dateStr, type: z.enum(['national', 'festival', 'plant_maintenance', 'optional']).default('festival'), notes: z.string().default('') }), req.body);
  res.status(201).json(await Holiday.create({ ...d, organizationId: org(req) }));
}));

router.get('/leaves', asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  if (!hrRoles.includes(req.user.role)) {
    const me = await resolveMyEmployee(req);
    filter.employeeId = me?._id || null;
  }
  const items = await LeaveRequest.find(filter).populate('employeeId', 'employeeCode name department leaveBalances').sort({ createdAt: -1 }).limit(200).lean();
  res.json({ items });
}));

router.post('/leaves', asyncRoute(async (req, res) => {
  const d = parse(z.object({
    employeeId: id.optional(),
    leaveType: z.enum(['cl', 'sl', 'el', 'compOff', 'lop']),
    fromDate: dateStr,
    toDate: dateStr,
    halfDay: z.boolean().default(false),
    reason: text,
  }), req.body);

  let targetId = d.employeeId;
  if (!hrRoles.includes(req.user.role)) {
    const me = await resolveMyEmployee(req);
    if (!me) bad('Link your user account to an Employee record in HR first', 422);
    targetId = String(me._id);
  } else if (!targetId) {
    const me = await resolveMyEmployee(req);
    if (!me) bad('Select an employee for this leave request', 422);
    targetId = String(me._id);
  }
  const emp = await owned(Employee, targetId, org(req));
  let days;
  try {
    days = calculateLeaveDays(d.fromDate, d.toDate, d.halfDay);
  } catch (e) {
    bad(e.message, 422);
  }
  if (d.leaveType !== 'lop' && Number(emp.leaveBalances?.[d.leaveType] || 0) < days) {
    bad(`Insufficient ${d.leaveType.toUpperCase()} balance (available: ${emp.leaveBalances?.[d.leaveType] || 0})`, 422);
  }
  const doc = await LeaveRequest.create({
    organizationId: org(req),
    employeeId: emp._id,
    leaveType: d.leaveType,
    fromDate: d.fromDate,
    toDate: d.toDate,
    days,
    halfDay: d.halfDay,
    reason: d.reason,
  });
  res.status(201).json(doc);
}));

router.patch('/leaves/:id/decision', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['approved', 'rejected']), reviewNotes: z.string().max(400).default('') }), req.body);
  const leave = await owned(LeaveRequest, req.params.id, org(req));
  if (leave.status !== 'pending') bad('Leave request is already finalized', 409);

  if (d.status === 'approved' && leave.leaveType !== 'lop') {
    const emp = await owned(Employee, leave.employeeId, org(req));
    const currentBal = Number(emp.leaveBalances?.[leave.leaveType] || 0);
    if (currentBal < leave.days) bad('Employee no longer has sufficient leave balance', 422);
    emp.leaveBalances[leave.leaveType] = roundMoney(currentBal - leave.days);
    await emp.save();
  }
  leave.status = d.status;
  leave.reviewedBy = req.user.id;
  leave.reviewedAt = new Date();
  leave.reviewNotes = d.reviewNotes;
  await leave.save();
  res.json(leave);
}));

router.get('/payroll', asyncRoute(async (req, res) => {
  const isAdminHR = hrRoles.includes(req.user.role);
  const runs = await PayrollRun.find({ organizationId: org(req) }).sort({ year: -1, month: -1 }).limit(24).lean();
  if (isAdminHR) return res.json({ items: runs });
  const me = await resolveMyEmployee(req);
  const filtered = runs.map((run) => ({
    _id: run._id,
    month: run.month,
    year: run.year,
    status: run.status,
    items: me ? run.items.filter((i) => String(i.employeeId) === String(me._id)) : [],
  }));
  res.json({ items: filtered });
}));

router.post('/payroll/run', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2020).max(2100),
    workingDays: z.number().int().min(1).max(31).optional(),
    bonuses: z.record(z.number().min(0)).optional().default({}),
  }), req.body);

  const organizationId = org(req);
  const existing = await PayrollRun.findOne({ organizationId, month: d.month, year: d.year });
  if (existing && existing.status !== 'draft') bad('Payroll for this month is already approved or paid', 409);

  const prefix = `${d.year}-${String(d.month).padStart(2, '0')}`;
  const [employees, attendance, leaves, holidays, advances] = await Promise.all([
    Employee.find({ organizationId, status: { $in: ['active', 'probation', 'on_notice'] } }).lean(),
    Attendance.find({ organizationId, date: { $regex: `^${prefix}` } }).lean(),
    LeaveRequest.find({ organizationId, status: 'approved', fromDate: { $regex: `^${prefix}` } }).lean(),
    Holiday.find({ organizationId, date: { $regex: `^${prefix}` } }).select('date').lean(),
    EmployeeAdvance.find({ organizationId, status: { $in: ['approved', 'repaying'] } }).lean(),
  ]);

  if (!employees.length) bad('Add employees before running payroll', 422);

  const holidayDates = holidays.map((h) => h.date);
  const items = employees.map((emp) => {
    const empAtt = attendance.filter((a) => String(a.employeeId) === String(emp._id));
    const empLeaves = leaves.filter((l) => String(l.employeeId) === String(emp._id));
    const adv = advances.find((a) => String(a.employeeId) === String(emp._id));
    return calculatePayslip({
      employee: emp,
      month: d.month,
      year: d.year,
      attendanceRecords: empAtt,
      approvedLeaves: empLeaves,
      holidayDates,
      workingDays: d.workingDays,
      bonus: d.bonuses[String(emp._id)] || 0,
      activeAdvance: adv || null,
    });
  });

  const totalGross = roundMoney(items.reduce((s, x) => s + x.grossPay, 0));
  const totalDeductions = roundMoney(items.reduce((s, x) => s + x.totalDeductions, 0));
  const totalNetPay = roundMoney(items.reduce((s, x) => s + x.netPay, 0));
  const totalEmployerContribution = roundMoney(items.reduce((s, x) => s + x.employerContributions.pfEmployer + x.employerContributions.esiEmployer, 0));

  const run = existing
    ? await PayrollRun.findByIdAndUpdate(
        existing._id,
        { $set: { items, totalGross, totalDeductions, totalNetPay, totalEmployerContribution, processedBy: req.user.id } },
        { new: true },
      )
    : await PayrollRun.create({
        organizationId,
        month: d.month,
        year: d.year,
        items,
        totalGross,
        totalDeductions,
        totalNetPay,
        totalEmployerContribution,
        processedBy: req.user.id,
      });

  res.status(201).json(run);
}));

router.patch('/payroll/:id/approve', canHR, asyncRoute(async (req, res) => {
  const run = await owned(PayrollRun, req.params.id, org(req));
  if (run.status !== 'draft') bad('Payroll run is already approved', 409);
  for (const item of run.items) {
    if (item.deductions.advanceRecovery > 0) {
      const adv = await EmployeeAdvance.findOne({ organizationId: org(req), employeeId: item.employeeId, status: { $in: ['approved', 'repaying'] } });
      if (adv) {
        adv.recoveredAmount = roundMoney(adv.recoveredAmount + item.deductions.advanceRecovery);
        adv.status = adv.recoveredAmount >= adv.amount ? 'closed' : 'repaying';
        await adv.save();
      }
    }
  }
  run.status = 'approved';
  run.approvedBy = req.user.id;
  run.approvedAt = new Date();
  await run.save();
  res.json(run);
}));

router.post('/payroll/:id/post-finance', permit('owner', 'admin', 'hr_manager', 'finance_manager', 'accountant'), asyncRoute(async (req, res) => {
  const organizationId = org(req);
  const run = await owned(PayrollRun, req.params.id, organizationId);
  if (run.voucherId) bad('Payroll already posted to Tally Finance', 409);
  if (run.status === 'draft') bad('Approve payroll run before posting to Finance', 422);

  const [salaryExp, salaryPayable, pfPayable, tdsPayable] = await Promise.all([
    Ledger.findOne({ organizationId, name: 'Salary & Wages Expense' }).lean(),
    Ledger.findOne({ organizationId, name: 'Salary Payable' }).lean(),
    Ledger.findOne({ organizationId, name: 'PF & ESI Payable' }).lean(),
    Ledger.findOne({ organizationId, name: 'TDS Payable' }).lean(),
  ]);
  if (!salaryExp || !salaryPayable || !pfPayable || !tdsPayable) {
    bad('Open Finance & Tally once first to initialize default salary ledgers', 422);
  }

  const totalPFESI = roundMoney(
    run.items.reduce(
      (s, x) =>
        s +
        x.deductions.pfEmployee +
        x.deductions.esiEmployee +
        x.deductions.professionalTax +
        x.employerContributions.pfEmployer +
        x.employerContributions.esiEmployer,
      0,
    ),
  );
  const totalTDS = roundMoney(run.items.reduce((s, x) => s + x.deductions.tds, 0));
  const totalEmployer = roundMoney(run.totalEmployerContribution);
  const totalExpense = roundMoney(run.totalGross + totalEmployer);
  const netSalaryCredit = roundMoney(totalExpense - totalPFESI - totalTDS);

  const entries = [
    { ledgerId: salaryExp._id, type: 'Dr', amount: totalExpense },
    { ledgerId: salaryPayable._id, type: 'Cr', amount: netSalaryCredit },
  ];
  if (totalPFESI > 0) entries.push({ ledgerId: pfPayable._id, type: 'Cr', amount: totalPFESI });
  if (totalTDS > 0) entries.push({ ledgerId: tdsPayable._id, type: 'Cr', amount: totalTDS });

  validateDoubleEntry(entries);

  const voucherNumber = `PAYROLL-${run.year}-${String(run.month).padStart(2, '0')}`;
  const voucher = await Voucher.create({
    organizationId,
    voucherNumber,
    voucherType: 'Journal',
    date: new Date(run.year, run.month - 1, 28),
    narration: `Payroll provision for ${String(run.month).padStart(2, '0')}/${run.year} (${run.items.length} employees)`,
    entries,
    linkedPayrollRunId: run._id,
    createdBy: req.user.id,
  });

  run.voucherId = voucher._id;
  run.status = 'paid';
  run.items.forEach((x) => { x.paymentStatus = 'paid'; });
  await run.save();
  await AuditLog.create({ organizationId, actorId: req.user.id, action: 'post_payroll_jv', entityType: 'PayrollRun', entityId: run._id, after: { voucherId: voucher._id } });
  res.json({ run, voucher });
}));

router.get('/advances', asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  if (!hrRoles.includes(req.user.role)) {
    const me = await resolveMyEmployee(req);
    filter.employeeId = me?._id || null;
  }
  res.json({ items: await EmployeeAdvance.find(filter).populate('employeeId', 'employeeCode name').sort({ createdAt: -1 }).lean() });
}));

router.post('/advances', asyncRoute(async (req, res) => {
  const d = parse(z.object({ employeeId: id.optional(), amount: z.number().positive(), purpose: text, monthlyRecovery: z.number().positive() }), req.body);
  let targetId = d.employeeId;
  if (!hrRoles.includes(req.user.role)) {
    const me = await resolveMyEmployee(req);
    if (!me) bad('Employee record required', 422);
    targetId = String(me._id);
  } else if (!targetId) {
    const me = await resolveMyEmployee(req);
    if (!me) bad('Select an employee for this advance', 422);
    targetId = String(me._id);
  }
  await owned(Employee, targetId, org(req));
  res.status(201).json(await EmployeeAdvance.create({ ...d, employeeId: targetId, organizationId: org(req) }));
}));

router.patch('/advances/:id/decision', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['approved', 'rejected']) }), req.body);
  const adv = await owned(EmployeeAdvance, req.params.id, org(req));
  if (adv.status !== 'pending') bad('Advance already processed', 409);
  adv.status = d.status;
  adv.approvedBy = req.user.id;
  await adv.save();
  res.json(adv);
}));

router.get('/expenses', asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  if (!hrRoles.includes(req.user.role)) {
    const me = await resolveMyEmployee(req);
    filter.employeeId = me?._id || null;
  }
  res.json({ items: await ExpenseClaim.find(filter).populate('employeeId', 'employeeCode name department').sort({ createdAt: -1 }).lean() });
}));

router.post('/expenses', asyncRoute(async (req, res) => {
  const d = parse(z.object({
    employeeId: id.optional(),
    title: text,
    category: z.enum(['travel', 'conveyance', 'meals', 'lodging', 'supplies', 'medical', 'other']).default('travel'),
    expenseDate: z.string(),
    amount: z.number().positive(),
    receiptRef: z.string().max(80).default(''),
    description: z.string().max(500).default(''),
  }), req.body);
  let targetId = d.employeeId;
  if (!hrRoles.includes(req.user.role)) {
    const me = await resolveMyEmployee(req);
    if (!me) bad('Employee record required', 422);
    targetId = String(me._id);
  } else if (!targetId) {
    const me = await resolveMyEmployee(req);
    if (!me) bad('Select an employee for this expense claim', 422);
    targetId = String(me._id);
  }
  await owned(Employee, targetId, org(req));
  res.status(201).json(await ExpenseClaim.create({ ...d, employeeId: targetId, organizationId: org(req) }));
}));

router.patch('/expenses/:id/decision', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['approved', 'rejected', 'reimbursed']) }), req.body);
  const doc = await owned(ExpenseClaim, req.params.id, org(req));
  doc.status = d.status;
  doc.reviewedBy = req.user.id;
  await doc.save();
  res.json(doc);
}));

router.get('/performance', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  res.json({ items: await PerformanceReview.find({ organizationId: org(req) }).populate('employeeId', 'employeeCode name department').sort({ createdAt: -1 }).lean() });
}));

router.post('/performance', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    employeeId: id,
    cycle: text,
    overallRating: z.number().min(1).max(5),
    strengths: z.string().max(500).default(''),
    improvements: z.string().max(500).default(''),
    appraisalRecommendation: z.string().max(200).default(''),
  }), req.body);
  await owned(Employee, d.employeeId, org(req));
  res.status(201).json(await PerformanceReview.create({ ...d, reviewerId: req.user.id, organizationId: org(req) }));
}));

router.get('/trainings', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  res.json({ items: await TrainingRecord.find({ organizationId: org(req) }).populate('employeeId', 'employeeCode name department').sort({ createdAt: -1 }).lean() });
}));

router.post('/trainings', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    employeeId: id,
    title: text,
    category: z.enum(['safety', 'quality_iso', 'technical', 'compliance', 'leadership']).default('safety'),
    provider: z.string().max(120).default('Internal'),
    completedDate: z.string().optional(),
    expiryDate: z.string().optional(),
    certificateNo: z.string().max(80).default(''),
    status: z.enum(['scheduled', 'completed', 'expired']).default('completed'),
  }), req.body);
  await owned(Employee, d.employeeId, org(req));
  res.status(201).json(await TrainingRecord.create({ ...d, organizationId: org(req) }));
}));

router.get('/assets', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  res.json({ items: await CompanyAsset.find({ organizationId: org(req) }).populate('assignedTo', 'employeeCode name').sort({ createdAt: -1 }).lean() });
}));

router.post('/assets', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    assetTag: text,
    name: text,
    category: z.enum(['laptop', 'vehicle', 'instrument', 'ppe', 'mobile', 'furniture', 'other']).default('laptop'),
    serialNumber: z.string().max(80).default(''),
    purchaseCost: z.number().min(0).default(0),
    assignedTo: id.optional(),
    condition: z.enum(['new', 'good', 'fair', 'repair', 'retired']).default('good'),
    notes: z.string().max(400).default(''),
  }), req.body);
  if (d.assignedTo) await owned(Employee, d.assignedTo, org(req));
  res.status(201).json(await CompanyAsset.create({
    ...d,
    status: d.assignedTo ? 'assigned' : 'available',
    assignedDate: d.assignedTo ? new Date() : null,
    organizationId: org(req),
  }));
}));

router.patch('/assets/:id', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({ assignedTo: id.nullable().optional(), status: z.enum(['available', 'assigned', 'maintenance', 'retired']).optional(), condition: z.enum(['new', 'good', 'fair', 'repair', 'retired']).optional() }), req.body);
  const asset = await owned(CompanyAsset, req.params.id, org(req));
  if (d.assignedTo) await owned(Employee, d.assignedTo, org(req));
  Object.assign(asset, d);
  if (d.assignedTo === null) { asset.status = d.status || 'available'; asset.assignedDate = null; }
  else if (d.assignedTo) { asset.status = 'assigned'; asset.assignedDate = new Date(); }
  await asset.save();
  res.json(asset);
}));

router.get('/gate-passes', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  res.json({ items: await GatePass.find({ organizationId: org(req) }).populate('hostEmployeeId', 'name employeeCode').sort({ inTime: -1 }).limit(200).lean() });
}));

router.post('/gate-passes', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  const d = parse(z.object({
    passType: z.enum(['visitor', 'material_out', 'vehicle', 'contractor']).default('visitor'),
    personName: text,
    company: z.string().max(120).default(''),
    phone: z.string().max(30).default(''),
    purpose: text,
    hostEmployeeId: id.optional(),
    vehicleNumber: z.string().max(30).default(''),
    badgeNumber: z.string().max(30).default(''),
    notes: z.string().max(400).default(''),
  }), req.body);
  if (d.hostEmployeeId) await owned(Employee, d.hostEmployeeId, org(req));
  const count = await GatePass.countDocuments({ organizationId: org(req) });
  const passNumber = `GP-${String(count + 1).padStart(4, '0')}`;
  res.status(201).json(await GatePass.create({ ...d, passNumber, organizationId: org(req), loggedBy: req.user.id }));
}));

router.patch('/gate-passes/:id/checkout', canHR, requireHRAdvanced, asyncRoute(async (req, res) => {
  const gp = await owned(GatePass, req.params.id, org(req));
  gp.status = 'out';
  gp.outTime = new Date();
  await gp.save();
  res.json(gp);
}));

router.get('/announcements', asyncRoute(async (req, res) => {
  res.json({ items: await Announcement.find({ organizationId: org(req) }).sort({ pinned: -1, createdAt: -1 }).limit(50).lean() });
}));

router.post('/announcements', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ title: text, category: z.enum(['general', 'policy', 'safety', 'holiday', 'urgent']).default('general'), content: z.string().trim().min(1).max(2000), pinned: z.boolean().default(false) }), req.body);
  const doc = await Announcement.create({ ...d, organizationId: org(req), publishedBy: req.user.id });
  const users = await User.find({ organizationId: org(req), emailVerified: true }).select('_id').lean();
  if (users.length) {
    await WorkflowNotification.insertMany(users.map((u) => ({
      organizationId: org(req),
      recipientId: u._id,
      kind: 'announcement',
      title: `Notice: ${d.title}`,
      message: d.content.slice(0, 140),
      targetPage: 'HR & Admin',
      relatedId: doc._id,
    }))).catch(() => {});
  }
  res.status(201).json(doc);
}));

router.post('/announcements/:id/acknowledge', asyncRoute(async (req, res) => {
  const doc = await Announcement.findOneAndUpdate(
    { _id: req.params.id, organizationId: org(req) },
    { $addToSet: { acknowledgedBy: req.user.id } },
    { new: true },
  );
  if (!doc) bad('Announcement not found', 404);
  res.json(doc);
}));

router.get('/tickets', asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  if (!hrRoles.includes(req.user.role)) filter.createdBy = req.user.id;
  res.json({ items: await AdminTicket.find(filter).populate('employeeId', 'name employeeCode').sort({ createdAt: -1 }).lean() });
}));

router.post('/tickets', asyncRoute(async (req, res) => {
  const d = parse(z.object({
    category: z.enum(['it_support', 'facility', 'transport', 'id_badge', 'safety', 'payroll_query', 'other']).default('facility'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    subject: text,
    description: z.string().max(1000).default(''),
  }), req.body);
  const me = await resolveMyEmployee(req);
  const count = await AdminTicket.countDocuments({ organizationId: org(req) });
  const ticketNumber = `TKT-${String(count + 1).padStart(4, '0')}`;
  res.status(201).json(await AdminTicket.create({ ...d, ticketNumber, employeeId: me?._id || null, organizationId: org(req), createdBy: req.user.id }));
}));

router.patch('/tickets/:id', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['open', 'in_progress', 'resolved', 'closed']), resolutionNotes: z.string().max(500).default('') }), req.body);
  const doc = await owned(AdminTicket, req.params.id, org(req));
  doc.status = d.status;
  if (d.resolutionNotes) doc.resolutionNotes = d.resolutionNotes;
  await doc.save();
  res.json(doc);
}));

export default router;
