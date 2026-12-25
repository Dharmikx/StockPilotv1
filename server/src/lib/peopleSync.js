import { Employee, Operator, User, Attendance, Shift, ProductionRecord } from '../models/index.js';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/**
 * Parse "HH:MM" (or "9am", "9:30 pm", "21:00") into normalized "HH:MM" 24-hour string.
 */
export function normalizeTimeHHMM(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  const m24 = s.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (m24) return `${m24[1].padStart(2, '0')}:${m24[2]}`;
  const m12 = s.match(/^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)$/);
  if (m12) {
    let h = Number(m12[1]);
    const min = Number(m12[2] || 0);
    if (h < 1 || h > 12) return '';
    if (m12[3] === 'pm' && h !== 12) h += 12;
    if (m12[3] === 'am' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return '';
}

function toMinutes(hhmm) {
  const norm = normalizeTimeHHMM(hhmm);
  if (!norm) return null;
  const [h, m] = norm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Compute total worked hours and overtime hours between inTime and outTime.
 * Handles overnight shifts (e.g., 21:00 -> 09:00 = 12 hours, 4 hrs OT for 8h shift).
 */
export function computeShiftHours(inTime, outTime, standardHours = 8) {
  const inMin = toMinutes(inTime);
  const outMin = toMinutes(outTime);
  if (inMin === null || outMin === null) return { totalHours: 0, overtimeHours: 0, inTime: '', outTime: '' };
  let diff = outMin - inMin;
  if (diff <= 0) diff += 24 * 60; // overnight shift
  const totalHours = round2(diff / 60);
  const std = Math.max(1, Number(standardHours || 8));
  const overtimeHours = round2(Math.max(0, totalHours - std));
  return {
    totalHours,
    overtimeHours,
    inTime: normalizeTimeHHMM(inTime),
    outTime: normalizeTimeHHMM(outTime),
  };
}

/**
 * Ensure an Operator always has a linked Employee record so attendance, salary, leaves,
 * and Worker Portal stay unified (everyone in the company shares one Employee master).
 */
export async function ensureEmployeeForOperator({ organizationId, operator, session = null }) {
  if (!operator) return null;
  const code = String(operator.employeeCode || '').trim().toUpperCase();
  let emp = await Employee.findOne({ organizationId, operatorId: operator._id }).session(session || null);
  if (!emp && code) {
    emp = await Employee.findOne({ organizationId, employeeCode: code }).session(session || null);
  }
  if (!emp && operator.name) {
    const esc = operator.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    emp = await Employee.findOne({ organizationId, name: new RegExp(`^${esc}$`, 'i') }).session(session || null);
  }

  if (emp) {
    let dirty = false;
    if (!emp.operatorId || String(emp.operatorId) !== String(operator._id)) {
      emp.operatorId = operator._id;
      dirty = true;
    }
    if (emp.name !== operator.name && operator.name) {
      emp.name = operator.name;
      dirty = true;
    }
    if (operator.active === false && emp.status !== 'exited') {
      emp.status = 'exited';
      dirty = true;
    } else if (operator.active === true && emp.status === 'exited') {
      emp.status = 'active';
      dirty = true;
    }
    if (dirty) await emp.save({ session: session || undefined });
    return emp;
  }

  const fallbackCode = code || `OP-${String(operator._id).slice(-5).toUpperCase()}`;
  const [created] = await Employee.create(
    [
      {
        organizationId,
        employeeCode: fallbackCode,
        name: operator.name,
        department: 'Production',
        designation: 'Machine Operator',
        operatorId: operator._id,
        status: operator.active === false ? 'exited' : 'active',
        onboardingChecklist: [
          { task: 'ID Badge & Biometric Enrollment', done: false },
          { task: 'Shopfloor Safety & PPE Induction', done: false },
          { task: 'Bank, PAN & UAN KYC Verification', done: false },
          { task: 'IT / ERP Login Provisioned', done: false },
        ],
      },
    ],
    { session: session || undefined },
  );
  return created;
}

/**
 * Ensure an Employee always has a linked Operator record so everyone in the company
 * can appear in Production Records / Fast Shopfloor without maintaining duplicate lists.
 */
export async function ensureOperatorForEmployee({ organizationId, employee, session = null }) {
  if (!employee) return null;
  const code = String(employee.employeeCode || '').trim().toUpperCase();
  let op = employee.operatorId
    ? await Operator.findOne({ _id: employee.operatorId, organizationId }).session(session || null)
    : null;
  if (!op && code) {
    op = await Operator.findOne({ organizationId, employeeCode: code }).session(session || null);
  }
  if (op) {
    let dirty = false;
    if (op.name !== employee.name && employee.name) {
      op.name = employee.name;
      dirty = true;
    }
    const nextActive = employee.status !== 'exited';
    if (op.active !== nextActive) {
      op.active = nextActive;
      dirty = true;
    }
    if (dirty) await op.save({ session: session || undefined });
    if (!employee.operatorId || String(employee.operatorId) !== String(op._id)) {
      await Employee.updateOne(
        { _id: employee._id, organizationId },
        { $set: { operatorId: op._id } },
        { session: session || undefined },
      );
    }
    return op;
  }

  const [created] = await Operator.create(
    [
      {
        organizationId,
        name: employee.name,
        employeeCode: code || `EMP-${String(employee._id).slice(-5).toUpperCase()}`,
        active: employee.status !== 'exited',
      },
    ],
    { session: session || undefined },
  );
  await Employee.updateOne(
    { _id: employee._id, organizationId },
    { $set: { operatorId: created._id } },
    { session: session || undefined },
  );
  return created;
}

/**
 * Auto-sync Attendance from a Production Record or Fast Shopfloor entry.
 * Marks the operator/employee Present for `recordDate` with checkIn, checkOut, and calculated OT hours.
 * If multiple production records exist for the same operator on the same day, computes the widest
 * in/out span cleanly.
 */
export async function syncAttendanceFromProduction({
  organizationId,
  operatorId,
  recordDate,
  inTime,
  outTime,
  shift = '',
  actorId = null,
  source = 'production_record',
  session = null,
}) {
  if (!operatorId || !recordDate || !/^\d{4}-\d{2}-\d{2}$/.test(recordDate)) return null;
  const normIn = normalizeTimeHHMM(inTime);
  const normOut = normalizeTimeHHMM(outTime);
  if (!normIn || !normOut) return null;

  const operator = await Operator.findOne({ _id: operatorId, organizationId }).session(session || null);
  if (!operator) return null;

  const employee = await ensureEmployeeForOperator({ organizationId, operator, session });
  if (!employee) return null;

  // Match shift definition (for standard work hours)
  let shiftDoc = employee.shiftId
    ? await Shift.findOne({ _id: employee.shiftId, organizationId }).session(session || null).lean()
    : null;
  if (!shiftDoc && shift) {
    const esc = String(shift).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    shiftDoc = await Shift.findOne({
      organizationId,
      $or: [{ code: new RegExp(`^${esc}$`, 'i') }, { name: new RegExp(esc, 'i') }],
    })
      .session(session || null)
      .lean();
  }
  const standardHours = Number(shiftDoc?.workHours || 8);

  // Merge earliest inTime & latest outTime across all production records for this operator on recordDate
  const sameDayRecords = await ProductionRecord.find({
    organizationId,
    operatorId: operator._id,
    recordDate,
    inTime: { $ne: '' },
    outTime: { $ne: '' },
  })
    .select('inTime outTime')
    .session(session || null)
    .lean();

  let bestIn = normIn;
  let bestOut = normOut;
  let bestInMin = toMinutes(normIn);
  let bestOutMin = toMinutes(normOut);
  if (bestOutMin <= bestInMin) bestOutMin += 24 * 60;

  for (const r of sameDayRecords) {
    const rIn = toMinutes(r.inTime);
    let rOut = toMinutes(r.outTime);
    if (rIn === null || rOut === null) continue;
    if (rOut <= rIn) rOut += 24 * 60;
    if (rIn < bestInMin) {
      bestInMin = rIn;
      bestIn = normalizeTimeHHMM(r.inTime);
    }
    if (rOut > bestOutMin) {
      bestOutMin = rOut;
      bestOut = normalizeTimeHHMM(r.outTime);
    }
  }

  const { totalHours, overtimeHours } = computeShiftHours(bestIn, bestOut, standardHours);

  const attendance = await Attendance.findOneAndUpdate(
    { organizationId, employeeId: employee._id, date: recordDate },
    {
      $set: {
        organizationId,
        employeeId: employee._id,
        date: recordDate,
        shiftId: shiftDoc?._id || employee.shiftId || null,
        status: 'present',
        checkIn: bestIn,
        checkOut: bestOut,
        overtimeHours,
        source,
        notes: `Auto-synced from ${source === 'fast_shopfloor' ? 'Fast Shopfloor' : 'Production Record'} (${totalHours}h worked)`,
        ...(actorId ? { markedBy: actorId } : {}),
      },
    },
    { upsert: true, new: true, runValidators: true, session: session || undefined },
  ).lean();

  return { employee, attendance, totalHours, overtimeHours };
}

/**
 * Bidirectional sync of ALL company people: Operator <-> Employee <-> User.
 * Ensures every manager, supervisor, operator, and worker has one unified linked identity.
 */
export async function resyncAllPeople(organizationId) {
  const [operators, employees, users] = await Promise.all([
    Operator.find({ organizationId }).lean(),
    Employee.find({ organizationId }).lean(),
    User.find({ organizationId, emailVerified: true }).lean(),
  ]);

  let linkedEmployees = 0;
  let linkedOperators = 0;
  let linkedUsers = 0;

  // 1. Every Operator -> Employee
  for (const op of operators) {
    const before = employees.find((e) => String(e.operatorId) === String(op._id));
    await ensureEmployeeForOperator({ organizationId, operator: op });
    if (!before) linkedEmployees += 1;
  }

  // 2. Refresh Employees & ensure every Employee -> Operator
  const freshEmployees = await Employee.find({ organizationId });
  for (const emp of freshEmployees) {
    const hadOp = Boolean(emp.operatorId);
    await ensureOperatorForEmployee({ organizationId, employee: emp });
    if (!hadOp) linkedOperators += 1;
  }

  // 3. Every verified User -> Employee (create Employee if none matches by userId/email)
  const latestEmps = await Employee.find({ organizationId }).lean();
  for (const u of users) {
    const matched = latestEmps.find(
      (e) => String(e.userId) === String(u._id) || (e.email && u.email && e.email.toLowerCase() === u.email.toLowerCase()),
    );
    if (matched) {
      if (!matched.userId || String(matched.userId) !== String(u._id)) {
        await Employee.updateOne({ _id: matched._id, organizationId }, { $set: { userId: u._id } });
        linkedUsers += 1;
      }
      continue;
    }
    const code = `USR-${String(u._id).slice(-5).toUpperCase()}`;
    if (latestEmps.some((e) => e.employeeCode === code)) continue;
    const dept =
      u.role.includes('quality') || u.role === 'qc_inspector'
        ? 'Quality Control'
        : u.role.includes('store')
          ? 'Store & Logistics'
          : u.role.includes('finance') || u.role === 'accountant'
            ? 'Finance & Accounts'
            : u.role.includes('hr')
              ? 'HR & Admin'
              : u.role.includes('production') || u.role === 'worker'
                ? 'Production'
                : 'Administration';
    const createdEmp = await Employee.create({
      organizationId,
      employeeCode: code,
      name: u.name,
      email: u.email,
      department: dept,
      designation: u.role.replaceAll('_', ' '),
      userId: u._id,
    });
    await ensureOperatorForEmployee({ organizationId, employee: createdEmp });
    linkedUsers += 1;
  }

  return { linkedEmployees, linkedOperators, linkedUsers };
}
