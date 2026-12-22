import { Router } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  Announcement,
  Attendance,
  Employee,
  Holiday,
  LeaveRequest,
  Machine,
  Organization,
  PayrollRun,
} from '../../models/index.js';
import { permit } from '../../middleware/auth.js';
import { asyncRoute, bad } from '../../lib/errors.js';
import { owned, validId } from '../../lib/operations.js';
import {
  AttendanceFlagV2,
  EmployeeSkillV2,
  PaySettingV2,
  ShiftRosterV2,
} from './models.js';

const router = Router();
const org = (req) => req.user.organizationId;
const HR_ROLES = ['owner', 'admin', 'hr_manager', 'hr_executive'];
const OPS_READ = [...HR_ROLES, 'production_manager', 'production_supervisor'];
const canHR = permit(...HR_ROLES);
const canOpsRead = permit(...OPS_READ);

const idSchema = z.string().refine(validId, 'Invalid ID');
const env = (res, data = {}, nextCursor = null, status = 200) => res.status(status).json({ ok: true, data, nextCursor, error: null });
const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) bad(r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
  return r.data;
};

router.use(
  asyncRoute(async (req, res, next) => {
    const comp = await Organization.findById(org(req)).select('featureFlags').lean();
    if (comp?.featureFlags?.hrV2 === false) {
      return res.status(403).json({ ok: false, data: null, error: 'HR v2 module is disabled in company Settings.' });
    }
    return next();
  }),
);

// Exported pure helpers for tests
export function detectAttendanceFlags(records = []) {
  const flags = [];
  for (const r of records) {
    if (r.checkIn && !r.checkOut) {
      flags.push({ employeeId: r.employeeId, date: r.date, type: 'missing_checkout', details: `Checked in at ${r.checkIn}, missing check-out` });
    }
    if (Number(r.overtimeHours || 0) > 4) {
      flags.push({ employeeId: r.employeeId, date: r.date, type: 'excess_overtime', details: `High OT: ${r.overtimeHours} hrs` });
    }
  }
  return flags;
}

export function runPrePayrollChecks({ currentItems = [], previousItems = [], employees = [] }) {
  const prevByEmp = new Map(previousItems.map((i) => [String(i.employeeId), Number(i.netPay || 0)]));
  const empMap = new Map(employees.map((e) => [String(e._id), e]));
  const warnings = [];

  for (const item of currentItems) {
    const eid = String(item.employeeId);
    const emp = empMap.get(eid);
    if (!emp?.bankAccountNumber || !emp?.ifsc) {
      warnings.push({ employeeId: eid, employeeName: item.employeeName, severity: 'high', reason: 'Missing Bank Account or IFSC code' });
    }
    if (Number(item.paidDays || 0) === 0 && Number(item.netPay || 0) === 0) {
      warnings.push({ employeeId: eid, employeeName: item.employeeName, severity: 'medium', reason: 'Zero paid days in selected month' });
    }
    const prevNet = prevByEmp.get(eid) || 0;
    if (prevNet > 0) {
      const deltaPct = Math.abs((Number(item.netPay || 0) - prevNet) / prevNet) * 100;
      if (deltaPct > 30) {
        warnings.push({
          employeeId: eid,
          employeeName: item.employeeName,
          severity: 'high',
          reason: `Salary changed by ${deltaPct.toFixed(0)}% vs previous month (${prevNet} -> ${item.netPay})`,
        });
      }
    }
  }
  return warnings;
}

export function checkRosterConflict(approvedLeaves = [], employeeId, date) {
  return approvedLeaves.some(
    (l) =>
      String(l.employeeId) === String(employeeId) &&
      l.status === 'approved' &&
      l.fromDate <= date &&
      l.toDate >= date,
  );
}

// H1: Token-scoped self-service endpoints (never trust req.params.employeeId)
router.get('/me/profile', asyncRoute(async (req, res) => {
  const emp = await Employee.findOne({ organizationId: org(req), userId: req.user.id })
    .select('employeeCode name departmentId designation status joiningDate leaveBalances bankName')
    .lean();
  return env(res, emp || null);
}));

router.get('/me/leaves', asyncRoute(async (req, res) => {
  const emp = await Employee.findOne({ organizationId: org(req), userId: req.user.id }).select('_id').lean();
  if (!emp) return env(res, []);
  const leaves = await LeaveRequest.find({ organizationId: org(req), employeeId: emp._id }).sort({ createdAt: -1 }).limit(30).lean();
  return env(res, leaves);
}));

// H2: Attendance Exceptions & Missing Punches
router.get('/attendance-flags', canOpsRead, asyncRoute(async (req, res) => {
  const flags = await AttendanceFlagV2.find({ organizationId: org(req), status: 'open' })
    .populate('employeeId', 'name employeeCode')
    .sort({ date: -1 })
    .limit(100)
    .lean();
  return env(res, flags);
}));

router.post('/attendance-flags/scan', canHR, asyncRoute(async (req, res) => {
  const d = parse(z.object({ monthPrefix: z.string().regex(/^\d{4}-\d{2}$/) }), req.body);
  const records = await Attendance.find({ organizationId: org(req), date: { $regex: `^${d.monthPrefix}` } }).lean();
  const detected = detectAttendanceFlags(records);

  let created = 0;
  for (const f of detected) {
    const exists = await AttendanceFlagV2.findOne({ organizationId: org(req), employeeId: f.employeeId, date: f.date, type: f.type }).lean();
    if (!exists) {
      await AttendanceFlagV2.create({ organizationId: org(req), ...f, status: 'open' });
      created += 1;
    }
  }
  return env(res, { scanned: records.length, created });
}));

router.patch('/attendance-flags/:id/resolve', canHR, asyncRoute(async (req, res) => {
  const flag = await owned(AttendanceFlagV2, req.params.id, org(req));
  flag.status = 'resolved';
  flag.resolvedBy = req.user.id;
  flag.resolvedAt = new Date();
  await flag.save();
  return env(res, flag);
}));

// H3 & H4: Pre-Payroll Checker & Lock Summary
router.get('/pre-payroll-check', canHR, asyncRoute(async (req, res) => {
  const now = new Date();
  const month = Number(req.query.month || now.getMonth() + 1);
  const year = Number(req.query.year || now.getFullYear());
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;

  const [curRun, prevRun, employees] = await Promise.all([
    PayrollRun.findOne({ organizationId: org(req), month, year }).lean(),
    PayrollRun.findOne({ organizationId: org(req), month: prevMonth, year: prevYear }).lean(),
    Employee.find({ organizationId: org(req), status: 'active' }).select('name bankAccountNumber ifsc').lean(),
  ]);
  const warnings = runPrePayrollChecks({
    currentItems: curRun?.items || [],
    previousItems: prevRun?.items || [],
    employees,
  });
  return env(res, { month, year, runStatus: curRun?.status || 'none', warnings });
}));

// H5: Operator Skill Matrix
router.get('/skills', canOpsRead, asyncRoute(async (req, res) => {
  const list = await EmployeeSkillV2.find({ organizationId: org(req) })
    .populate('employeeId', 'name employeeCode')
    .populate('machineId', 'name code')
    .sort({ updatedAt: -1 })
    .limit(150)
    .lean();
  return env(res, list);
}));

router.post('/skills', canHR, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      employeeId: idSchema,
      operationName: z.string().trim().min(1).max(120),
      machineId: idSchema.optional().nullable(),
      level: z.enum(['L1_trainee', 'L2_supervised', 'L3_independent', 'L4_trainer']),
      validTill: z.string().optional().default(''),
    }),
    req.body,
  );
  await owned(Employee, d.employeeId, org(req));
  if (d.machineId) await owned(Machine, d.machineId, org(req));
  const doc = await EmployeeSkillV2.findOneAndUpdate(
    { organizationId: org(req), employeeId: d.employeeId, operationName: d.operationName },
    { $set: { ...d, organizationId: org(req) } },
    { upsert: true, new: true },
  );
  return env(res, doc, null, 201);
}));

// H6: Shift Roster with Leave Conflict Guard
router.get('/roster', canOpsRead, asyncRoute(async (req, res) => {
  const filter = { organizationId: org(req) };
  if (req.query.date) filter.date = String(req.query.date);
  const rows = await ShiftRosterV2.find(filter)
    .populate('employeeId', 'name employeeCode')
    .populate('shiftId', 'name startTime endTime')
    .populate('machineId', 'name code')
    .sort({ date: -1 })
    .limit(120)
    .lean();
  return env(res, rows);
}));

router.post('/roster', canOpsRead, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      shiftId: idSchema,
      employeeId: idSchema,
      machineId: idSchema.optional().nullable(),
      operationName: z.string().trim().optional().default(''),
      notes: z.string().trim().optional().default(''),
    }),
    req.body,
  );
  await owned(Employee, d.employeeId, org(req));
  const leaves = await LeaveRequest.find({
    organizationId: org(req),
    employeeId: d.employeeId,
    status: 'approved',
    fromDate: { $lte: d.date },
    toDate: { $gte: d.date },
  }).lean();
  if (checkRosterConflict(leaves, d.employeeId, d.date)) {
    bad('Employee has approved leave on this date; cannot assign shift.');
  }
  const doc = await ShiftRosterV2.findOneAndUpdate(
    { organizationId: org(req), date: d.date, employeeId: d.employeeId },
    { $set: { ...d, organizationId: org(req) } },
    { upsert: true, new: true },
  );
  return env(res, doc, null, 201);
}));

// Dated Pay Settings
router.get('/pay-settings', canHR, asyncRoute(async (req, res) => {
  const list = await PaySettingV2.find({ organizationId: org(req) }).sort({ effectiveFrom: -1 }).limit(50).lean();
  return env(res, list);
}));

router.post('/pay-settings', canHR, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      key: z.string().trim().min(2).max(60),
      value: z.number(),
      effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().optional().default(''),
    }),
    req.body,
  );
  const doc = await PaySettingV2.create({ organizationId: org(req), ...d });
  return env(res, doc, null, 201);
}));

// Privacy-Safe AI Notice Drafting & Public Policy Q&A (NEVER sends salary/PAN/UAN/bank data!)
router.post('/ai/notice-draft', canHR, asyncRoute(async (req, res) => {
  const d = parse(
    z.object({
      topic: z.string().trim().min(3).max(200),
      language: z.enum(['en', 'hi', 'gu']).default('en'),
    }),
    req.body,
  );
  const fallback =
    d.language === 'hi'
      ? `सूचना: ${d.topic}। कृपया सभी कर्मचारी समय का पालन करें और नियमों का ध्यान रखें।`
      : `Notice: ${d.topic}. All team members are requested to follow factory schedule and guidelines.`;

  if (!process.env.GEMINI_API_KEY) return env(res, { draft: fallback, aiUsed: false });
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const out = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Write a short, respectful factory HR notice in ${d.language === 'hi' ? 'Hindi' : d.language === 'gu' ? 'Gujarati' : 'simple English'} about: "${d.topic}". Keep under 80 words.`,
    });
    return env(res, { draft: out.text || fallback, aiUsed: true });
  } catch {
    return env(res, { draft: fallback, aiUsed: false });
  }
}));

router.post('/ai/policy-ask', asyncRoute(async (req, res) => {
  const d = parse(z.object({ question: z.string().trim().min(2).max(240) }), req.body);
  // STRICTLY only public announcements & holidays — ZERO salary/PAN/bank/personal data!
  const [announcements, holidays] = await Promise.all([
    Announcement.find({ organizationId: org(req) }).select('title message createdAt').sort({ createdAt: -1 }).limit(8).lean(),
    Holiday.find({ organizationId: org(req) }).select('name date type').sort({ date: 1 }).limit(15).lean(),
  ]);
  const summary = `Upcoming holidays: ${holidays.map((h) => `${h.date} ${h.name}`).join(', ') || 'None listed'}. Recent notices: ${announcements.map((a) => a.title).join('; ') || 'None'}.`;
  return env(res, { answer: summary, sources: ['Holiday Calendar', 'Public Announcements'] });
}));

export default router;
