import React, { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  Clock,
  CalendarCheck,
  Wallet,
  Receipt,
  Award,
  Briefcase,
  Megaphone,
  RefreshCw,
  Plus,
  CheckCircle2,
  Download,
  Printer,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import SearchSelect from '../components/SearchSelect.jsx';
import ExportBar from '../components/ExportBar.jsx';
import { generatePayslipPDF } from '../lib/exportUtils.js';

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(n || 0));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');
const todayISO = () => new Date().toISOString().slice(0, 10);

const HR_TABS = [
  { id: 'overview', label: 'HR & Admin Hub', icon: Users, selfService: true },
  { id: 'directory', label: 'Employees & Org Chart', icon: UserCheck, selfService: false },
  { id: 'attendance', label: 'Attendance & Shifts', icon: Clock, selfService: true },
  { id: 'leaves', label: 'Leave Management', icon: CalendarCheck, selfService: true },
  { id: 'payroll', label: 'Payroll & Payslips', icon: Wallet, selfService: true },
  { id: 'expenses', label: 'Expenses & Advances', icon: Receipt, selfService: true },
  { id: 'performance', label: 'Performance & Training', icon: Award, selfService: false },
  { id: 'admin', label: 'Assets & Gate Pass', icon: Briefcase, selfService: false },
  { id: 'notices', label: 'Notices & Helpdesk', icon: Megaphone, selfService: true },
];

export default function HRAdminSuite({ activeTab = 'overview', onTabChange, request, featureFlags = {}, company = null }) {
  const [tab, setTab] = useState(activeTab);
  const [boot, setBoot] = useState(null);
  const [appUsers, setAppUsers] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [payrollRuns, setPayrollRuns] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [trainings, setTrainings] = useState([]);
  const [gatePasses, setGatePasses] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [selectedSlip, setSelectedSlip] = useState(null);
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [attDate, setAttDate] = useState(todayISO());
  const [payMonth, setPayMonth] = useState(new Date().getMonth() + 1);
  const [payYear, setPayYear] = useState(new Date().getFullYear());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setTab(activeTab);
  }, [activeTab]);

  async function loadTabSlice(targetTab = tab, isAdminHR = boot?.isHRAdmin) {
    const jobs = [];
    if (targetTab === 'attendance') jobs.push(request('/hr/attendance?date=' + attDate).then((r) => setAttendance(r.items || [])));
    if (targetTab === 'leaves' || targetTab === 'overview') jobs.push(request('/hr/leaves').then((r) => setLeaves(r.items || [])));
    if (targetTab === 'payroll') {
      jobs.push(
        request('/hr/payroll').then((r) => setPayrollRuns(r.items || [])),
        request('/hr/advances').then((r) => setAdvances(r.items || [])),
      );
    }
    if (targetTab === 'expenses') {
      jobs.push(
        request('/hr/expenses').then((r) => setExpenses(r.items || [])),
        request('/hr/advances').then((r) => setAdvances(r.items || [])),
      );
    }
    if (targetTab === 'notices') jobs.push(request('/hr/tickets').then((r) => setTickets(r.items || [])));
    if (isAdminHR) {
      if (targetTab === 'directory' && !appUsers.length) jobs.push(request('/hr/users').then((r) => setAppUsers(r.items || [])));
      if (featureFlags?.hrAdvanced !== false && targetTab === 'performance') {
        jobs.push(
          request('/hr/performance').then((r) => setReviews(r.items || [])),
          request('/hr/trainings').then((r) => setTrainings(r.items || [])),
        );
      }
      if (featureFlags?.hrAdvanced !== false && (targetTab === 'admin' || targetTab === 'overview')) {
        jobs.push(request('/hr/gate-passes').then((r) => setGatePasses(r.items || [])));
      }
    }
    if (jobs.length) await Promise.all(jobs);
  }

  async function loadAll(scope = tab) {
    setBusy(true);
    setErr('');
    try {
      const b = await request('/hr/bootstrap');
      setBoot(b);
      await loadTabSlice(scope, b.isHRAdmin);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadAll(tab);
    const onEntityCreated = () => loadAll(tab);
    window.addEventListener('sp-entity-created', onEntityCreated);
    return () => window.removeEventListener('sp-entity-created', onEntityCreated);
  }, [attDate]);

  useEffect(() => {
    if (boot) loadTabSlice(tab, boot.isHRAdmin).catch(() => {});
  }, [tab]);

  function switchTab(next) {
    setTab(next);
    onTabChange?.(next);
  }

  async function runAction(fn, msg, scope = tab) {
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      await fn();
      if (msg) setNotice(msg);
      await loadAll(scope);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const isHR = Boolean(boot?.isHRAdmin);
  const employees = boot?.employees || [];
  const shifts = boot?.shifts || [];
  const holidays = boot?.holidays || [];
  const announcements = boot?.announcements || [];
  const assets = boot?.assets || [];

  const deptCounts = Object.entries(
    employees.reduce((acc, e) => {
      const d = e.department || 'General';
      acc[d] = (acc[d] || 0) + 1;
      return acc;
    }, {}),
  ).map(([department, count]) => ({ department, count }));

  const visibleTabs = HR_TABS.filter((t) => (isHR || t.selfService) && (featureFlags?.hrAdvanced !== false || !['performance', 'admin'].includes(t.id)));

  return (
    <div className="suite-wrap">
      <section className="panel suite-header">
        <div>
          <span className="eyebrow">PEOPLE OPERATIONS, PAYROLL &amp; PLANT ADMIN</span>
          <h2>HR, Payroll &amp; Administration Suite</h2>
          <p className="muted">
            Employee directory &amp; org tree, shifts &amp; attendance, leaves, PF/ESI/TDS payroll (integrated with Tally Finance), expenses, assets, gate passes &amp; helpdesk.
          </p>
        </div>
        <button type="button" className="small" onClick={loadAll} disabled={busy}>
          <RefreshCw size={14} /> Refresh HR
        </button>
      </section>

      <div className="suite-tabs" role="tablist">
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} type="button" className={tab === t.id ? 'active' : ''} onClick={() => switchTab(t.id)}>
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}
      {notice && <div className="success-message banner" onClick={() => setNotice('')}>{notice} <span>×</span></div>}

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <>
          <div className="metrics">
            <div className="metric">
              <span>Active Headcount</span>
              <strong className="num">{boot?.stats?.activeEmployees ?? 0}</strong>
              <small>Total records: {boot?.stats?.totalEmployees ?? 0}</small>
            </div>
            <div className="metric">
              <span>Present Today</span>
              <strong className="num positive">{boot?.stats?.presentToday ?? 0}</strong>
              <small>Date: {todayISO()}</small>
            </div>
            <div className="metric">
              <span>Pending Leave Approvals</span>
              <strong className="num">{boot?.stats?.pendingLeaves ?? 0}</strong>
              <small>Open helpdesk tickets: {boot?.stats?.openTickets ?? 0}</small>
            </div>
            <div className="metric">
              <span>Visitors On-Site (Gate Pass)</span>
              <strong className="num">{boot?.stats?.activeVisitors ?? 0}</strong>
              <small>Upcoming holidays: {holidays.length}</small>
            </div>
          </div>

          <div className="columns">
            <section className="panel">
              <h3>Workforce by Department</h3>
              <div style={{ width: '100%', height: 240 }}>
                <ResponsiveContainer>
                  <BarChart data={deptCounts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="panel">
              <h3>Company Notice Board</h3>
              {announcements.length === 0 ? (
                <p className="muted">No circulars published yet.</p>
              ) : (
                announcements.slice(0, 5).map((a) => (
                  <div key={a._id} className="activity" style={{ alignItems: 'start', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                      <strong>{a.title}</strong>
                      <span className="pill">{a.category}</span>
                    </div>
                    <p className="muted" style={{ margin: 0 }}>{a.content}</p>
                    <button
                      type="button"
                      className="small"
                      onClick={() => runAction(() => request(`/hr/announcements/${a._id}/acknowledge`, 'POST'), 'Circular acknowledged.')}
                    >
                      Acknowledge ({a.acknowledgedBy?.length || 0})
                    </button>
                  </div>
                ))
              )}
            </section>
          </div>
        </>
      )}

      {/* 2. EMPLOYEE DIRECTORY & ORG CHART */}
      {tab === 'directory' && isHR && (
        <>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h3>Employee Master ({employees.length})</h3>
                <p className="muted">Import existing shopfloor Operators &amp; verified App Users into HR in one click, or add new staff with statutory KYC &amp; salary CTC.</p>
              </div>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() =>
                  runAction(async () => {
                    const r = await request('/hr/employees/sync-operators', 'POST');
                    setNotice(`Imported ${r.synced} operators/users into HR.`);
                  })
                }
              >
                Sync Operators &amp; App Users
              </button>
            </div>
          </section>

          <form
            className="panel form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = Object.fromEntries(new FormData(form));
              runAction(async () => {
                await request('/hr/employees', 'POST', {
                  employeeCode: f.employeeCode,
                  name: f.name,
                  email: f.email,
                  phone: f.phone,
                  department: f.department,
                  designation: f.designation,
                  employmentType: f.employmentType,
                  dateOfJoining: f.dateOfJoining || undefined,
                  userId: f.userId || undefined,
                  shiftId: f.shiftId || undefined,
                  reportingManagerId: f.reportingManagerId || undefined,
                  workLocation: f.workLocation,
                  pan: f.pan,
                  uan: f.uan,
                  bankName: f.bankName,
                  bankAccountNumber: f.bankAccountNumber,
                  ifsc: f.ifsc,
                  salaryStructure: {
                    basic: Number(f.basic || 15000),
                    hra: Number(f.hra || 6000),
                    conveyance: Number(f.conveyance || 1600),
                    specialAllowance: Number(f.specialAllowance || 2400),
                    pfEmployeePercent: Number(f.pfEmployeePercent || 12),
                    pfEmployerPercent: Number(f.pfEmployeePercent || 12),
                    esiEmployeePercent: 0.75,
                    esiEmployerPercent: 3.25,
                    professionalTax: Number(f.professionalTax || 200),
                    tdsMonthly: Number(f.tdsMonthly || 0),
                  },
                });
                form.reset();
              }, 'Employee added to directory.');
            }}
          >
            <h3>Onboard New Employee</h3>
            <div className="form-grid">
              <label>Employee Code<input name="employeeCode" required placeholder="EMP-101" /></label>
              <label>Full Name<input name="name" required placeholder="Rajesh Sharma" /></label>
              <label>Work Email<input name="email" type="email" placeholder="rajesh@factory.com" /></label>
              <label>Phone<input name="phone" placeholder="+91 98..." /></label>
              <label>Department<input name="department" required defaultValue="Production" /></label>
              <label>Designation<input name="designation" required defaultValue="CNC Operator" /></label>
              <label>Date of Joining<input name="dateOfJoining" type="date" required defaultValue={todayISO()} /></label>
              <label>
                Link App Login (for Worker Portal / Self-Service)
                <select name="userId">
                  <option value="">Not linked yet</option>
                  {appUsers.map((u) => (
                    <option key={u._id} value={u._id}>{u.name} ({u.role.replaceAll('_', ' ')})</option>
                  ))}
                </select>
              </label>
              <label>
                Employment Type
                <select name="employmentType">
                  <option value="permanent">Permanent</option>
                  <option value="contract">Contract</option>
                  <option value="apprentice">Apprentice</option>
                  <option value="trainee">Trainee</option>
                </select>
              </label>
              <label>
                Assigned Shift
                <select name="shiftId">
                  <option value="">Default Shift</option>
                  {shifts.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.startTime}-{s.endTime})</option>)}
                </select>
              </label>
              <label>
                Reporting Manager
                <SearchSelect name="reportingManagerId">
                  <option value="">Top-level / None</option>
                  {employees.map((e) => <option key={e._id} value={e._id}>{e.employeeCode} · {e.name}</option>)}
                </SearchSelect>
              </label>
              <label>Basic Salary (₹/mo)<input name="basic" type="number" min="0" defaultValue="15000" /></label>
              <label>HRA (₹/mo)<input name="hra" type="number" min="0" defaultValue="6000" /></label>
              <label>Conveyance (₹/mo)<input name="conveyance" type="number" min="0" defaultValue="1600" /></label>
              <label>Special Allowance (₹/mo)<input name="specialAllowance" type="number" min="0" defaultValue="2400" /></label>
              <label>PF %<input name="pfEmployeePercent" type="number" min="0" max="24" defaultValue="12" /></label>
              <label>Prof. Tax / TDS (₹)<div style={{ display: 'flex', gap: 6 }}><input name="professionalTax" type="number" defaultValue="200" /><input name="tdsMonthly" type="number" defaultValue="0" /></div></label>
              <label>PAN / UAN<div style={{ display: 'flex', gap: 6 }}><input name="pan" placeholder="PAN" /><input name="uan" placeholder="UAN" /></div></label>
              <label>Bank &amp; A/c No<div style={{ display: 'flex', gap: 6 }}><input name="bankName" placeholder="Bank" /><input name="bankAccountNumber" placeholder="Account" /></div></label>
              <label>IFSC &amp; Plant<div style={{ display: 'flex', gap: 6 }}><input name="ifsc" placeholder="IFSC" /><input name="workLocation" defaultValue="Main Plant" /></div></label>
            </div>
            <button className="primary" disabled={busy}><Plus size={16} /> Add Employee</button>
          </form>

          <section className="panel">
            <div className="section-heading">
              <h3>Staff Roster &amp; Reporting Hierarchy ({employees.length})</h3>
              <ExportBar
                compact
                company={company}
                filename="employee-roster"
                title="Employee Directory & Salary Structure"
                sheetName="Employees"
                headers={['Code', 'Name', 'Department', 'Designation', 'Manager', 'Email', 'Phone', 'Joining Date', 'Monthly Gross', 'Status']}
                rows={employees.map((e) => {
                  const s = e.salaryStructure || {};
                  const gross = (s.basic || 0) + (s.hra || 0) + (s.conveyance || 0) + (s.specialAllowance || 0);
                  return [
                    e.employeeCode,
                    e.name,
                    e.department,
                    e.designation,
                    e.reportingManagerId?.name || '',
                    e.email || '',
                    e.phone || '',
                    e.dateOfJoining ? new Date(e.dateOfJoining).toLocaleDateString('en-IN') : '',
                    gross,
                    e.status,
                  ];
                })}
                orientation="landscape"
              />
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr><th>Code</th><th>Name</th><th>Dept / Role</th><th>Manager</th><th>Monthly Gross</th><th>Status</th><th>Profile</th></tr>
                </thead>
                <tbody>
                  {employees.map((e) => {
                    const s = e.salaryStructure || {};
                    const gross = (s.basic || 0) + (s.hra || 0) + (s.conveyance || 0) + (s.specialAllowance || 0);
                    return (
                      <tr key={e._id}>
                        <td className="mono">{e.employeeCode}</td>
                        <td><strong>{e.name}</strong><small style={{ display: 'block' }}>{e.email || e.phone || '—'}</small></td>
                        <td>{e.department}<small style={{ display: 'block' }}>{e.designation}</small></td>
                        <td>{e.reportingManagerId?.name || '—'}</td>
                        <td className="num">{money(gross)}</td>
                        <td><span className="pill">{e.status}</span></td>
                        <td><button type="button" className="small" onClick={() => setSelectedEmp(e)}>Checklist &amp; KYC</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {selectedEmp && (
            <section className="panel">
              <div className="section-heading">
                <h3>{selectedEmp.name} ({selectedEmp.employeeCode}) — Onboarding, Joining Date &amp; Login Link</h3>
                <button type="button" className="small" onClick={() => setSelectedEmp(null)}>Close</button>
              </div>
              <p className="muted">Joined: {fmtDate(selectedEmp.dateOfJoining)} · PAN: {selectedEmp.pan || '—'} · UAN: {selectedEmp.uan || '—'} · Bank: {selectedEmp.bankName || '—'} {selectedEmp.bankAccountNumber || ''}</p>
              <form
                className="form-grid"
                style={{ marginBottom: 14 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  runAction(async () => {
                    const updated = await request(`/hr/employees/${selectedEmp._id}`, 'PATCH', {
                      dateOfJoining: f.dateOfJoining || undefined,
                      userId: f.userId || null,
                    });
                    setSelectedEmp(updated);
                  }, 'Employee joining date & login link updated.');
                }}
              >
                <label>
                  Date of Joining
                  <input name="dateOfJoining" type="date" defaultValue={selectedEmp.dateOfJoining ? new Date(selectedEmp.dateOfJoining).toISOString().slice(0, 10) : todayISO()} />
                </label>
                <label>
                  Linked App User (for Worker Portal)
                  <select name="userId" defaultValue={selectedEmp.userId || ''}>
                    <option value="">Unlinked</option>
                    {appUsers.map((u) => <option key={u._id} value={u._id}>{u.name} ({u.email})</option>)}
                  </select>
                </label>
                <button className="primary" style={{ alignSelf: 'end' }} disabled={busy}>Update Link &amp; Date</button>
              </form>
              <div style={{ display: 'grid', gap: 8 }}>
                {(selectedEmp.onboardingChecklist || []).map((item, idx) => (
                  <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="checkbox"
                      style={{ width: 18, minHeight: 18 }}
                      checked={item.done}
                      onChange={(e) =>
                        runAction(async () => {
                          const updated = await request(`/hr/employees/${selectedEmp._id}/onboarding`, 'PATCH', {
                            index: idx,
                            done: e.target.checked,
                          });
                          setSelectedEmp(updated);
                        })
                      }
                    />
                    {item.task}
                  </label>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* 3. ATTENDANCE, SHIFTS & HOLIDAYS */}
      {tab === 'attendance' && (
        <>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h3>Daily Attendance Register</h3>
                <p className="muted">Mark daily attendance and overtime hours for payroll integration.</p>
              </div>
              <input type="date" style={{ width: 170 }} value={attDate} onChange={(e) => setAttDate(e.target.value)} />
            </div>

            {isHR && (
              <form
                className="form-grid"
                style={{ marginTop: 14 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const f = Object.fromEntries(new FormData(form));
                  runAction(async () => {
                    await request('/hr/attendance', 'POST', {
                      employeeId: f.employeeId,
                      date: attDate,
                      shiftId: f.shiftId || undefined,
                      status: f.status,
                      checkIn: f.checkIn,
                      checkOut: f.checkOut,
                      overtimeHours: Number(f.overtimeHours || 0),
                    });
                    form.reset();
                  }, 'Attendance saved.');
                }}
              >
                <label>
                  Employee
                  <SearchSelect name="employeeId" required>
                    <option value="">Select employee</option>
                    {employees.map((e) => <option key={e._id} value={e._id}>{e.employeeCode} · {e.name}</option>)}
                  </SearchSelect>
                </label>
                <label>
                  Status
                  <select name="status">
                    {['present', 'absent', 'half_day', 'on_duty', 'week_off', 'holiday'].map((s) => (
                      <option key={s} value={s}>{s.replace('_', ' ')}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Shift
                  <select name="shiftId">
                    <option value="">Default</option>
                    {shifts.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                  </select>
                </label>
                <label>Check-In<input name="checkIn" type="time" defaultValue="09:00" /></label>
                <label>Check-Out<input name="checkOut" type="time" defaultValue="18:00" /></label>
                <label>Overtime Hours<input name="overtimeHours" type="number" min="0" step="0.5" defaultValue="0" /></label>
                <button className="primary" disabled={busy}>Mark Attendance</button>
                {employees.length > 0 && (
                  <button
                    type="button"
                    className="small"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        () =>
                          request('/hr/attendance', 'POST', {
                            records: employees
                              .filter((e) => e.status === 'active' || e.status === 'probation')
                              .map((e) => ({ employeeId: e._id, date: attDate, status: 'present', checkIn: '09:00', checkOut: '18:00', overtimeHours: 0 })),
                          }),
                        `Marked all active staff present for ${attDate}.`,
                      )
                    }
                  >
                    Mark All Active Present
                  </button>
                )}
              </form>
            )}

            <div className="section-heading" style={{ marginTop: 14 }}>
              <h4>Attendance Log ({attDate})</h4>
              <ExportBar
                compact
                company={company}
                filename={`attendance-${attDate}`}
                title="Daily Attendance & Overtime Register"
                subtitle={`Date: ${attDate}`}
                sheetName="Attendance"
                headers={['Date', 'Code', 'Employee', 'Shift', 'Status', 'Check In', 'Check Out', 'OT Hours']}
                rows={attendance.map((a) => [
                  a.date,
                  a.employeeId?.employeeCode || '',
                  a.employeeId?.name || '',
                  a.shiftId?.name || 'Default',
                  a.status,
                  a.checkIn || '',
                  a.checkOut || '',
                  a.overtimeHours || 0,
                ])}
              />
            </div>

            <div className="tablewrap" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Date</th><th>Employee</th><th>Shift</th><th>Status</th><th>In / Out</th><th>OT Hrs</th></tr></thead>
                <tbody>
                  {attendance.map((a) => (
                    <tr key={a._id}>
                      <td>{a.date}</td>
                      <td><strong>{a.employeeId?.name}</strong> ({a.employeeId?.employeeCode})</td>
                      <td>{a.shiftId?.name || 'Default'}</td>
                      <td><span className="pill">{a.status}</span></td>
                      <td>{a.checkIn || '—'} / {a.checkOut || '—'}</td>
                      <td className="num">{a.overtimeHours || 0}</td>
                    </tr>
                  ))}
                  {!attendance.length && <tr><td colSpan="6" className="muted">No attendance records for {attDate}.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <div className="columns">
            <section className="panel">
              <h3>Factory Shifts ({shifts.length})</h3>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Code</th><th>Shift Name</th><th>Timing</th><th>OT Mult.</th></tr></thead>
                  <tbody>
                    {shifts.map((s) => (
                      <tr key={s._id}>
                        <td className="mono">{s.code}</td>
                        <td>{s.name}</td>
                        <td>{s.startTime} – {s.endTime}</td>
                        <td>{s.overtimeMultiplier}x</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <h3>Plant Holiday Calendar</h3>
              {isHR && (
                <form
                  style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const f = Object.fromEntries(new FormData(form));
                    runAction(async () => {
                      await request('/hr/holidays', 'POST', f);
                      form.reset();
                    }, 'Holiday added.');
                  }}
                >
                  <input name="name" required placeholder="Republic Day / Diwali" style={{ flex: 1 }} />
                  <input name="date" type="date" required style={{ width: 155 }} />
                  <button className="primary" disabled={busy}>Add</button>
                </form>
              )}
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Date</th><th>Holiday</th><th>Type</th></tr></thead>
                  <tbody>
                    {holidays.map((h) => (
                      <tr key={h._id}><td>{h.date}</td><td>{h.name}</td><td>{h.type}</td></tr>
                    ))}
                    {!holidays.length && <tr><td colSpan="3" className="muted">No holidays added yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}

      {/* 4. LEAVE MANAGEMENT */}
      {tab === 'leaves' && (
        <>
          <form
            className="panel form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = Object.fromEntries(new FormData(form));
              runAction(async () => {
                await request('/hr/leaves', 'POST', {
                  employeeId: f.employeeId || undefined,
                  leaveType: f.leaveType,
                  fromDate: f.fromDate,
                  toDate: f.toDate,
                  halfDay: Boolean(f.halfDay),
                  reason: f.reason,
                });
                form.reset();
              }, 'Leave application submitted.');
            }}
          >
            <h3>Apply for Leave</h3>
            {boot?.myEmployee?.leaveBalances && (
              <p className="muted">
                My Balances — CL: <b>{boot.myEmployee.leaveBalances.cl}</b> · SL: <b>{boot.myEmployee.leaveBalances.sl}</b> · EL: <b>{boot.myEmployee.leaveBalances.el}</b> · Comp-off: <b>{boot.myEmployee.leaveBalances.compOff}</b>
              </p>
            )}
            <div className="form-grid">
              {isHR && (
                <label>
                  Employee
                  <SearchSelect name="employeeId" required>
                    <option value="">Select employee</option>
                    {employees.map((e) => <option key={e._id} value={e._id}>{e.employeeCode} · {e.name}</option>)}
                  </SearchSelect>
                </label>
              )}
              <label>
                Leave Type
                <select name="leaveType">
                  <option value="cl">Casual Leave (CL)</option>
                  <option value="sl">Sick Leave (SL)</option>
                  <option value="el">Earned Leave (EL)</option>
                  <option value="compOff">Compensatory Off</option>
                  <option value="lop">Loss of Pay (LOP)</option>
                </select>
              </label>
              <label>From Date<input name="fromDate" type="date" required defaultValue={todayISO()} /></label>
              <label>To Date<input name="toDate" type="date" required defaultValue={todayISO()} /></label>
              <label>Reason<input name="reason" required placeholder="Family function / medical" /></label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end' }}>
                <input name="halfDay" type="checkbox" style={{ width: 18, minHeight: 18 }} /> Half Day
              </label>
            </div>
            <button className="primary" disabled={busy}>Submit Leave Request</button>
          </form>

          <section className="panel">
            <h3>Leave Requests ({leaves.length})</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {leaves.map((l) => (
                    <tr key={l._id}>
                      <td><strong>{l.employeeId?.name}</strong></td>
                      <td>{l.leaveType.toUpperCase()}</td>
                      <td>{l.fromDate} → {l.toDate}</td>
                      <td>{l.days}</td>
                      <td>{l.reason}</td>
                      <td><span className="pill">{l.status}</span></td>
                      <td>
                        {isHR && l.status === 'pending' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="small" onClick={() => runAction(() => request(`/hr/leaves/${l._id}/decision`, 'PATCH', { status: 'approved' }), 'Leave approved.')}>Approve</button>
                            <button type="button" className="small" onClick={() => runAction(() => request(`/hr/leaves/${l._id}/decision`, 'PATCH', { status: 'rejected' }), 'Leave rejected.')}>Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* 5. PAYROLL & PAYSLIPS */}
      {tab === 'payroll' && (
        <>
          {isHR && (
            <form
              className="panel form"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () => request('/hr/payroll/run', 'POST', { month: Number(payMonth), year: Number(payYear) }),
                  `Payroll computed for ${payMonth}/${payYear}.`,
                );
              }}
            >
              <h3>Run Monthly Payroll (Auto Month Days + Plant Holidays + Attendance + CL/SL/EL + Overtime)</h3>
              <p className="muted" style={{ marginBottom: 10 }}>
                Automatically adds all General Holidays from the Plant Holiday Calendar (for joined employees), present days, paid leaves, and overtime.
              </p>
              <div className="form-grid">
                <label>Month<input type="number" min="1" max="12" value={payMonth} onChange={(e) => setPayMonth(e.target.value)} /></label>
                <label>Year<input type="number" min="2020" max="2100" value={payYear} onChange={(e) => setPayYear(e.target.value)} /></label>
              </div>
              <button className="primary" disabled={busy}>Compute Monthly Payroll</button>
            </form>
          )}

          {payrollRuns.map((run) => (
            <section className="panel" key={run._id}>
              <div className="section-heading" style={{ flexWrap: 'wrap' }}>
                <div>
                  <h3>Payroll {String(run.month).padStart(2, '0')}/{run.year} · <span className="pill">{run.status}</span></h3>
                  {isHR && (
                    <p className="muted">
                      Gross: <b>{money(run.totalGross)}</b> · Deductions: <b>{money(run.totalDeductions)}</b> · Net Pay: <b className="positive">{money(run.totalNetPay)}</b> · Employer PF/ESI: <b>{money(run.totalEmployerContribution)}</b>
                    </p>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <ExportBar
                    compact
                    company={company}
                    filename={`payroll-${run.year}-${String(run.month).padStart(2, '0')}`}
                    title={`Monthly Payroll Register — ${String(run.month).padStart(2, '0')}/${run.year}`}
                    subtitle={`Status: ${run.status} | Month Basis: ${run.items?.[0]?.workingDays || new Date(run.year, run.month, 0).getDate()} days`}
                    sheetName="Payroll"
                    orientation="landscape"
                    headers={['Code', 'Employee', 'Department', 'Paid Days', 'LOP Days', 'OT Hrs', 'OT Pay', 'Basic', 'HRA', 'Gross Pay', 'PF', 'ESI', 'PT', 'TDS', 'Adv Recovery', 'Total Deductions', 'Net Pay']}
                    rows={run.items.map((item) => [
                      item.employeeCode,
                      item.employeeName,
                      item.department || '',
                      item.paidDays,
                      item.lopDays,
                      item.overtimeHours || 0,
                      item.earnings?.overtimePay || 0,
                      item.earnings?.basic || 0,
                      item.earnings?.hra || 0,
                      item.grossPay || 0,
                      item.deductions?.pfEmployee || 0,
                      item.deductions?.esiEmployee || 0,
                      item.deductions?.professionalTax || 0,
                      item.deductions?.tds || 0,
                      item.deductions?.advanceRecovery || 0,
                      item.totalDeductions || 0,
                      item.netPay || 0,
                    ])}
                  />
                  {isHR && (
                    <>
                      {run.status === 'draft' && (
                        <button type="button" className="primary" onClick={() => runAction(() => request(`/hr/payroll/${run._id}/approve`, 'PATCH'), 'Payroll approved.')}>
                          Approve Payroll
                        </button>
                      )}
                      {run.status === 'approved' && !run.voucherId && (
                        <button type="button" className="primary" onClick={() => runAction(() => request(`/hr/payroll/${run._id}/post-finance`, 'POST'), 'Payroll Journal Voucher posted to Tally Finance!')}>
                          <CheckCircle2 size={15} /> Post to Tally Finance
                        </button>
                      )}
                      {run.voucherId && <span className="pill pill-ok">Posted to Tally ✓</span>}
                    </>
                  )}
                </div>
              </div>

              <div className="tablewrap" style={{ marginTop: 12 }}>
                <table>
                  <thead>
                    <tr><th>Code</th><th>Employee</th><th>Paid / LOP Days</th><th>OT Pay</th><th>Gross</th><th>PF + ESI + PT + Adv</th><th>Net Pay</th><th>Payslip</th></tr>
                  </thead>
                  <tbody>
                    {run.items.map((item) => (
                      <tr key={item.employeeCode}>
                        <td className="mono">{item.employeeCode}</td>
                        <td><strong>{item.employeeName}</strong><small style={{ display: 'block' }}>{item.department}</small></td>
                        <td>{item.paidDays === 0 && item.grossPay === 0 ? <span className="pill">Not joined in period</span> : `${item.paidDays} / ${item.lopDays}`}</td>
                        <td className="num">{money(item.earnings?.overtimePay)}</td>
                        <td className="num">{money(item.grossPay)}</td>
                        <td className="num">{money(item.totalDeductions)}</td>
                        <td className="num positive"><strong>{money(item.netPay)}</strong></td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button type="button" className="small" onClick={() => setSelectedSlip({ run, item })}>
                              View
                            </button>
                            <button
                              type="button"
                              className="small"
                              title="Download Payslip PDF"
                              onClick={() =>
                                generatePayslipPDF({
                                  run,
                                  item,
                                  company,
                                  employee: employees.find((e) => e.employeeCode === item.employeeCode),
                                  mode: 'download',
                                })
                              }
                            >
                              <Download size={13} /> PDF
                            </button>
                            <button
                              type="button"
                              className="small"
                              title="Print Payslip"
                              onClick={() =>
                                generatePayslipPDF({
                                  run,
                                  item,
                                  company,
                                  employee: employees.find((e) => e.employeeCode === item.employeeCode),
                                  mode: 'print',
                                })
                              }
                            >
                              <Printer size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}

          {selectedSlip && (
            <section className="panel">
              <div className="section-heading">
                <h3>Payslip — {selectedSlip.item.employeeName} ({String(selectedSlip.run.month).padStart(2, '0')}/{selectedSlip.run.year})</h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="small"
                    onClick={() =>
                      generatePayslipPDF({
                        run: selectedSlip.run,
                        item: selectedSlip.item,
                        company,
                        employee: employees.find((e) => e.employeeCode === selectedSlip.item.employeeCode),
                        mode: 'download',
                      })
                    }
                  >
                    <Download size={14} /> Download PDF
                  </button>
                  <button
                    type="button"
                    className="small"
                    onClick={() =>
                      generatePayslipPDF({
                        run: selectedSlip.run,
                        item: selectedSlip.item,
                        company,
                        employee: employees.find((e) => e.employeeCode === selectedSlip.item.employeeCode),
                        mode: 'print',
                      })
                    }
                  >
                    <Printer size={14} /> Print
                  </button>
                  <button type="button" className="small" onClick={() => setSelectedSlip(null)}>Close</button>
                </div>
              </div>
              <div className="columns" style={{ marginTop: 12 }}>
                <div className="tablewrap">
                  <table>
                    <thead><tr><th>Earnings</th><th>Amount</th></tr></thead>
                    <tbody>
                      <tr><td>Basic</td><td className="num">{money(selectedSlip.item.earnings.basic)}</td></tr>
                      <tr><td>HRA</td><td className="num">{money(selectedSlip.item.earnings.hra)}</td></tr>
                      <tr><td>Conveyance</td><td className="num">{money(selectedSlip.item.earnings.conveyance)}</td></tr>
                      <tr><td>Special Allowance</td><td className="num">{money(selectedSlip.item.earnings.specialAllowance)}</td></tr>
                      <tr><td>Overtime ({selectedSlip.item.overtimeHours} hrs)</td><td className="num">{money(selectedSlip.item.earnings.overtimePay)}</td></tr>
                      <tr><td><strong>Total Gross</strong></td><td className="num"><strong>{money(selectedSlip.item.grossPay)}</strong></td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="tablewrap">
                  <table>
                    <thead><tr><th>Deductions</th><th>Amount</th></tr></thead>
                    <tbody>
                      <tr><td>PF (Employee)</td><td className="num">{money(selectedSlip.item.deductions.pfEmployee)}</td></tr>
                      <tr><td>ESI (Employee)</td><td className="num">{money(selectedSlip.item.deductions.esiEmployee)}</td></tr>
                      <tr><td>Professional Tax</td><td className="num">{money(selectedSlip.item.deductions.professionalTax)}</td></tr>
                      <tr><td>TDS</td><td className="num">{money(selectedSlip.item.deductions.tds)}</td></tr>
                      <tr><td>Advance Recovery</td><td className="num">{money(selectedSlip.item.deductions.advanceRecovery)}</td></tr>
                      <tr><td><strong>Net Pay</strong></td><td className="num positive"><strong>{money(selectedSlip.item.netPay)}</strong></td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* 6. EXPENSES & ADVANCES */}
      {tab === 'expenses' && (
        <div className="columns">
          <section className="panel">
            <h3>Expense Claims &amp; Reimbursements</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = Object.fromEntries(new FormData(form));
                runAction(async () => {
                  await request('/hr/expenses', 'POST', { ...f, amount: Number(f.amount), employeeId: f.employeeId || undefined });
                  form.reset();
                }, 'Expense claim submitted.');
              }}
            >
              {isHR && (
                <select name="employeeId" required>
                  <option value="">Employee</option>
                  {employees.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
                </select>
              )}
              <input name="title" required placeholder="Travel / Site visit / Tools" />
              <select name="category">
                {['travel', 'conveyance', 'meals', 'lodging', 'supplies', 'medical', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
              <input name="expenseDate" type="date" required defaultValue={todayISO()} />
              <input name="amount" type="number" min="1" required placeholder="Amount (₹)" />
              <input name="receiptRef" placeholder="Bill / Receipt Ref" />
              <button className="primary" disabled={busy}>Submit Claim</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Employee</th><th>Claim</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {expenses.map((x) => (
                    <tr key={x._id}>
                      <td>{x.employeeId?.name}</td>
                      <td>{x.title} ({x.category})</td>
                      <td className="num">{money(x.amount)}</td>
                      <td><span className="pill">{x.status}</span></td>
                      <td>
                        {isHR && x.status === 'pending' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="small" onClick={() => runAction(() => request(`/hr/expenses/${x._id}/decision`, 'PATCH', { status: 'approved' }), 'Approved.')}>Approve</button>
                            <button type="button" className="small" onClick={() => runAction(() => request(`/hr/expenses/${x._id}/decision`, 'PATCH', { status: 'rejected' }), 'Rejected.')}>Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <h3>Salary Advances &amp; Loan Recovery</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = Object.fromEntries(new FormData(form));
                runAction(async () => {
                  await request('/hr/advances', 'POST', {
                    ...f,
                    amount: Number(f.amount),
                    monthlyRecovery: Number(f.monthlyRecovery),
                    employeeId: f.employeeId || undefined,
                  });
                  form.reset();
                }, 'Advance requested.');
              }}
            >
              {isHR && (
                <select name="employeeId" required>
                  <option value="">Employee</option>
                  {employees.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
                </select>
              )}
              <input name="purpose" required placeholder="Medical / Emergency advance" />
              <input name="amount" type="number" min="1" required placeholder="Advance Amount (₹)" />
              <input name="monthlyRecovery" type="number" min="1" required placeholder="Monthly EMI (₹)" />
              <button className="primary" disabled={busy}>Request Advance</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Employee</th><th>Amount</th><th>Recovered</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {advances.map((a) => (
                    <tr key={a._id}>
                      <td>{a.employeeId?.name}</td>
                      <td className="num">{money(a.amount)}</td>
                      <td className="num">{money(a.recoveredAmount)}</td>
                      <td><span className="pill">{a.status}</span></td>
                      <td>
                        {isHR && a.status === 'pending' && (
                          <button type="button" className="small" onClick={() => runAction(() => request(`/hr/advances/${a._id}/decision`, 'PATCH', { status: 'approved' }), 'Advance approved (auto-recovers in Payroll).')}>Approve</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 7. PERFORMANCE & TRAINING */}
      {tab === 'performance' && isHR && (
        <div className="columns">
          <section className="panel">
            <h3>Performance Appraisals &amp; KPI Reviews</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = Object.fromEntries(new FormData(form));
                runAction(async () => {
                  await request('/hr/performance', 'POST', { ...f, overallRating: Number(f.overallRating) });
                  form.reset();
                }, 'Performance review recorded.');
              }}
            >
              <select name="employeeId" required>
                <option value="">Select Employee</option>
                {employees.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
              </select>
              <input name="cycle" required placeholder="FY 2026-27 H2" />
              <input name="overallRating" type="number" min="1" max="5" step="0.5" required placeholder="Rating (1-5)" />
              <input name="appraisalRecommendation" placeholder="10% Increment / Promotion" />
              <input name="strengths" placeholder="Strengths" style={{ gridColumn: 'span 2' }} />
              <button className="primary" disabled={busy}>Save Appraisal</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Employee</th><th>Cycle</th><th>Rating</th><th>Recommendation</th></tr></thead>
                <tbody>
                  {reviews.map((r) => (
                    <tr key={r._id}><td>{r.employeeId?.name}</td><td>{r.cycle}</td><td><strong>{r.overallRating} / 5</strong></td><td>{r.appraisalRecommendation || '—'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <h3>Safety, ISO &amp; Skill Training Matrix</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = Object.fromEntries(new FormData(form));
                runAction(async () => {
                  await request('/hr/trainings', 'POST', f);
                  form.reset();
                }, 'Training certificate logged.');
              }}
            >
              <select name="employeeId" required>
                <option value="">Select Employee</option>
                {employees.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
              </select>
              <input name="title" required placeholder="ISO 9001 / CNC Safety / Crane" />
              <select name="category">
                {['safety', 'quality_iso', 'technical', 'compliance', 'leadership'].map((c) => <option key={c}>{c}</option>)}
              </select>
              <input name="expiryDate" type="date" title="Certificate Expiry" />
              <button className="primary" disabled={busy}>Log Training</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Employee</th><th>Training</th><th>Category</th><th>Expiry</th></tr></thead>
                <tbody>
                  {trainings.map((t) => (
                    <tr key={t._id}><td>{t.employeeId?.name}</td><td>{t.title}</td><td>{t.category}</td><td>{fmtDate(t.expiryDate)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 8. ASSETS & GATE PASS */}
      {tab === 'admin' && isHR && (
        <div className="columns">
          <section className="panel">
            <h3>Company Assets &amp; PPE Register</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = Object.fromEntries(new FormData(form));
                runAction(async () => {
                  await request('/hr/assets', 'POST', { ...f, purchaseCost: Number(f.purchaseCost || 0), assignedTo: f.assignedTo || undefined });
                  form.reset();
                }, 'Asset registered.');
              }}
            >
              <input name="assetTag" required placeholder="AST-LAP-01" />
              <input name="name" required placeholder="Dell Latitude / Safety Kit" />
              <select name="category">
                {['laptop', 'vehicle', 'instrument', 'ppe', 'mobile', 'furniture', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
              <select name="assignedTo">
                <option value="">Unassigned (In Store)</option>
                {employees.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
              </select>
              <input name="purchaseCost" type="number" min="0" placeholder="Cost (₹)" />
              <button className="primary" disabled={busy}>Add Asset</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Tag</th><th>Asset</th><th>Assigned To</th><th>Status</th></tr></thead>
                <tbody>
                  {assets.map((a) => (
                    <tr key={a._id}><td className="mono">{a.assetTag}</td><td>{a.name} ({a.category})</td><td>{a.assignedTo?.name || 'Available'}</td><td><span className="pill">{a.status}</span></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <h3>Visitor, Contractor &amp; Vehicle Gate Pass</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = Object.fromEntries(new FormData(form));
                runAction(async () => {
                  await request('/hr/gate-passes', 'POST', { ...f, hostEmployeeId: f.hostEmployeeId || undefined });
                  form.reset();
                }, 'Gate pass issued.');
              }}
            >
              <select name="passType">
                <option value="visitor">Visitor</option>
                <option value="contractor">Contractor</option>
                <option value="vehicle">Vehicle / Transport</option>
                <option value="material_out">Material Gate Pass</option>
              </select>
              <input name="personName" required placeholder="Visitor / Driver Name" />
              <input name="company" placeholder="Company" />
              <input name="purpose" required placeholder="Audit / Delivery / Meeting" />
              <input name="vehicleNumber" placeholder="Vehicle No (GJ-01-...)" />
              <select name="hostEmployeeId">
                <option value="">Host Employee</option>
                {employees.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
              </select>
              <button className="primary" disabled={busy}>Issue Gate Pass</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Pass</th><th>Person / Vehicle</th><th>Purpose</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {gatePasses.map((g) => (
                    <tr key={g._id}>
                      <td className="mono">{g.passNumber}</td>
                      <td><strong>{g.personName}</strong><small style={{ display: 'block' }}>{g.company} {g.vehicleNumber}</small></td>
                      <td>{g.purpose}</td>
                      <td><span className="pill">{g.status}</span></td>
                      <td>
                        {g.status === 'in' && (
                          <button type="button" className="small" onClick={() => runAction(() => request(`/hr/gate-passes/${g._id}/checkout`, 'PATCH'), 'Checked out.')}>Check Out</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 9. NOTICES & HELPDESK */}
      {tab === 'notices' && (
        <div className="columns">
          <section className="panel">
            <h3>Announcements &amp; Policy Circulars</h3>
            {isHR && (
              <form
                className="form-grid"
                style={{ gridTemplateColumns: '1fr 1fr' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const f = Object.fromEntries(new FormData(form));
                  runAction(async () => {
                    await request('/hr/announcements', 'POST', { ...f, pinned: Boolean(f.pinned) });
                    form.reset();
                  }, 'Announcement published & notified.');
                }}
              >
                <input name="title" required placeholder="Circular Title" />
                <select name="category">
                  {['general', 'policy', 'safety', 'holiday', 'urgent'].map((c) => <option key={c}>{c}</option>)}
                </select>
                <textarea name="content" required rows="3" placeholder="Message to all plant employees..." style={{ gridColumn: 'span 2' }} />
                <button className="primary" disabled={busy}>Publish Notice</button>
              </form>
            )}
            <div className="tablewrap">
              <table>
                <thead><tr><th>Title</th><th>Category</th><th>Date</th><th>Acknowledged</th></tr></thead>
                <tbody>
                  {announcements.map((a) => (
                    <tr key={a._id}>
                      <td><strong>{a.title}</strong><small style={{ display: 'block' }}>{a.content}</small></td>
                      <td><span className="pill">{a.category}</span></td>
                      <td>{fmtDate(a.createdAt)}</td>
                      <td>{a.acknowledgedBy?.length || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <h3>Employee Helpdesk &amp; Admin Tickets</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = Object.fromEntries(new FormData(form));
                runAction(async () => {
                  await request('/hr/tickets', 'POST', f);
                  form.reset();
                }, 'Support ticket raised.');
              }}
            >
              <select name="category">
                {['facility', 'it_support', 'transport', 'id_badge', 'safety', 'payroll_query', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
              <select name="priority">
                {['low', 'medium', 'high', 'urgent'].map((p) => <option key={p}>{p}</option>)}
              </select>
              <input name="subject" required placeholder="Issue summary" style={{ gridColumn: 'span 2' }} />
              <button className="primary" disabled={busy}>Raise Ticket</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Ticket</th><th>Subject</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {tickets.map((t) => (
                    <tr key={t._id}>
                      <td className="mono">{t.ticketNumber}</td>
                      <td>{t.subject}</td>
                      <td>{t.priority}</td>
                      <td><span className="pill">{t.status}</span></td>
                      <td>
                        {isHR && t.status !== 'resolved' && (
                          <button type="button" className="small" onClick={() => runAction(() => request(`/hr/tickets/${t._id}`, 'PATCH', { status: 'resolved' }), 'Ticket resolved.')}>Resolve</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
