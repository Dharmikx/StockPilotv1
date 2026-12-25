import React, { useEffect, useState } from 'react';
import { Clock, Wallet, CalendarCheck, MessageSquareWarning, Bell, RefreshCw, Download, Printer } from 'lucide-react';
import ExportBar from '../components/ExportBar.jsx';
import { generatePayslipPDF } from '../lib/exportUtils.js';

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');
const todayISO = () => new Date().toISOString().slice(0, 10);

export default function WorkerPortal({ request, user, company = null }) {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [tab, setTab] = useState('attendance');
  const [portal, setPortal] = useState(null);
  const [selectedSlip, setSelectedSlip] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  async function loadPortal() {
    setBusy(true);
    setErr('');
    try {
      setPortal(await request(`/hr/worker-portal?month=${month}&year=${year}`));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadPortal();
  }, [month, year]);

  async function runAction(fn, msg) {
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      await fn();
      if (msg) setNotice(msg);
      await loadPortal();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const emp = portal?.employee;
  const att = portal?.attendanceSummary || {};
  const payslips = portal?.payslips || [];
  const latestSlip = payslips[0] || null;

  return (
    <div className="suite-wrap">
      <section className="panel suite-header">
        <div>
          <span className="eyebrow">WORKER &amp; OPERATOR SELF-SERVICE</span>
          <h2>Hello, {emp?.name || user?.name}</h2>
          <p className="muted">
            {emp
              ? `${emp.employeeCode} · ${emp.department} · ${emp.designation}`
              : 'View your attendance, overtime, salary details, leave applications, complaints, and notices.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select style={{ width: 110 }} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>Month {m}</option>
            ))}
          </select>
          <input style={{ width: 95 }} type="number" min="2020" max="2100" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          <button type="button" className="small" onClick={loadPortal} disabled={busy}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </section>

      {portal && !portal.linked && (
        <div className="error banner">
          Your login account is not yet linked to an Employee profile in HR. Ask HR/Supervisor to link your email or account in the Employee Directory.
        </div>
      )}

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}
      {notice && <div className="success-message banner" onClick={() => setNotice('')}>{notice} <span>×</span></div>}

      <div className="metrics">
        <div className="metric">
          <span>Total Working Days ({month}/{year})</span>
          <strong className="num">{att.workingDaysTotal ?? 0}</strong>
          <small>Present: {att.presentDays ?? 0} · Half: {att.halfDays ?? 0} · Absent: {att.absentDays ?? 0}</small>
        </div>
        <div className="metric">
          <span>Overtime (O.T.) Hours</span>
          <strong className="num">{att.overtimeHours ?? 0} hrs</strong>
          <small>Latest O.T. Pay: {money(latestSlip?.earnings?.overtimePay || 0)}</small>
        </div>
        <div className="metric">
          <span>Latest Net Salary</span>
          <strong className="num positive">{latestSlip ? money(latestSlip.netPay) : '—'}</strong>
          <small>{latestSlip ? `${String(latestSlip.month).padStart(2, '0')}/${latestSlip.year} · ${latestSlip.status}` : 'No payroll run yet'}</small>
        </div>
        <div className="metric">
          <span>Leave Balances</span>
          <strong className="num">
            {emp ? (emp.leaveBalances?.cl || 0) + (emp.leaveBalances?.sl || 0) + (emp.leaveBalances?.el || 0) : 0}
          </strong>
          <small>CL: {emp?.leaveBalances?.cl ?? 0} · SL: {emp?.leaveBalances?.sl ?? 0} · EL: {emp?.leaveBalances?.el ?? 0}</small>
        </div>
      </div>

      <div className="suite-tabs">
        {[
          ['attendance', 'Working Days & O.T.', Clock],
          ['salary', 'Salary Details', Wallet],
          ['leaves', 'Leave Application', CalendarCheck],
          ['complaints', 'Complaint Form', MessageSquareWarning],
          ['notices', 'General Notifications', Bell],
        ].map(([id, label, Icon]) => (
          <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === 'attendance' && (
        <section className="panel">
          <div className="section-heading">
            <h3>Monthly Attendance &amp; Overtime Log ({month}/{year})</h3>
            <ExportBar
              compact
              company={company}
              filename={`my-attendance-${year}-${String(month).padStart(2, '0')}`}
              title={`My Attendance & Overtime Log — ${emp?.name || user?.name || ''}`}
              subtitle={`Period: ${String(month).padStart(2, '0')}/${year}`}
              sheetName="Attendance"
              headers={['Date', 'Shift', 'Status', 'In Time', 'Out Time', 'O.T. Hours', 'Source']}
              rows={(att.records || []).map((r) => [
                r.date,
                r.shiftId?.name || 'Default',
                r.status.replace('_', ' '),
                r.checkIn || '',
                r.checkOut || '',
                r.overtimeHours || 0,
                r.source === 'production_record' ? 'Auto: Production' : r.source === 'fast_shopfloor' ? 'Auto: Shopfloor' : 'Manual HR',
              ])}
            />
          </div>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Date</th><th>Shift</th><th>Status</th><th>In Time</th><th>Out Time</th><th>O.T. Hours</th><th>Source</th></tr></thead>
              <tbody>
                {(att.records || []).map((r) => (
                  <tr key={r._id}>
                    <td><strong>{r.date}</strong></td>
                    <td>{r.shiftId?.name || 'Default'}</td>
                    <td><span className="pill">{r.status.replace('_', ' ')}</span></td>
                    <td>{r.checkIn || '—'}</td>
                    <td>{r.checkOut || '—'}</td>
                    <td className="num"><strong>{r.overtimeHours || 0}</strong></td>
                    <td><small className="muted">{r.source === 'production_record' ? 'Auto: Production' : r.source === 'fast_shopfloor' ? 'Auto: Shopfloor' : 'HR'}</small></td>
                  </tr>
                ))}
                {!(att.records || []).length && (
                  <tr><td colSpan="7" className="muted">No attendance entries recorded for {month}/{year}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'salary' && (
        <>
          {emp?.salaryStructure && (
            <section className="panel">
              <h3>My Agreed Salary Structure (Monthly Base)</h3>
              <div className="metrics" style={{ marginBottom: 0 }}>
                <div className="metric"><span>Basic</span><strong className="num">{money(emp.salaryStructure.basic)}</strong></div>
                <div className="metric"><span>HRA + Conveyance</span><strong className="num">{money((emp.salaryStructure.hra || 0) + (emp.salaryStructure.conveyance || 0))}</strong></div>
                <div className="metric"><span>Special Allowance</span><strong className="num">{money(emp.salaryStructure.specialAllowance)}</strong></div>
                <div className="metric"><span>PF % / Prof. Tax</span><strong className="num">{emp.salaryStructure.pfEmployeePercent}% / {money(emp.salaryStructure.professionalTax)}</strong></div>
              </div>
            </section>
          )}

          <section className="panel">
            <h3>My Monthly Salary &amp; Payslips</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Month</th><th>Paid / LOP Days</th><th>O.T. Hrs &amp; Pay</th><th>Gross Salary</th><th>Deductions</th><th>Net Salary</th><th>Status</th><th>Details</th></tr></thead>
                <tbody>
                  {payslips.map((p) => (
                    <tr key={`${p.year}-${p.month}`}>
                      <td><strong>{String(p.month).padStart(2, '0')}/{p.year}</strong></td>
                      <td>{p.paidDays} / {p.lopDays}</td>
                      <td className="num">{p.overtimeHours} hrs · {money(p.earnings?.overtimePay)}</td>
                      <td className="num">{money(p.grossPay)}</td>
                      <td className="num">{money(p.totalDeductions)}</td>
                      <td className="num positive"><strong>{money(p.netPay)}</strong></td>
                      <td><span className="pill">{p.status}</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button type="button" className="small" onClick={() => setSelectedSlip(p)}>Breakdown</button>
                          <button
                            type="button"
                            className="small"
                            onClick={() => generatePayslipPDF({ run: p, item: p, company, employee: emp, mode: 'download' })}
                          >
                            <Download size={13} /> PDF
                          </button>
                          <button
                            type="button"
                            className="small"
                            onClick={() => generatePayslipPDF({ run: p, item: p, company, employee: emp, mode: 'print' })}
                          >
                            <Printer size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!payslips.length && <tr><td colSpan="8" className="muted">No salary slips generated yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          {selectedSlip && (
            <section className="panel">
              <div className="section-heading">
                <h3>Salary Breakdown — {String(selectedSlip.month).padStart(2, '0')}/{selectedSlip.year}</h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="small"
                    onClick={() => generatePayslipPDF({ run: selectedSlip, item: selectedSlip, company, employee: emp, mode: 'download' })}
                  >
                    <Download size={14} /> Download PDF
                  </button>
                  <button
                    type="button"
                    className="small"
                    onClick={() => generatePayslipPDF({ run: selectedSlip, item: selectedSlip, company, employee: emp, mode: 'print' })}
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
                      <tr><td>Basic</td><td className="num">{money(selectedSlip.earnings?.basic)}</td></tr>
                      <tr><td>HRA</td><td className="num">{money(selectedSlip.earnings?.hra)}</td></tr>
                      <tr><td>Conveyance</td><td className="num">{money(selectedSlip.earnings?.conveyance)}</td></tr>
                      <tr><td>Special Allowance</td><td className="num">{money(selectedSlip.earnings?.specialAllowance)}</td></tr>
                      <tr><td>Overtime ({selectedSlip.overtimeHours} hrs)</td><td className="num">{money(selectedSlip.earnings?.overtimePay)}</td></tr>
                      <tr><td><strong>Total Gross</strong></td><td className="num"><strong>{money(selectedSlip.grossPay)}</strong></td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="tablewrap">
                  <table>
                    <thead><tr><th>Deductions</th><th>Amount</th></tr></thead>
                    <tbody>
                      <tr><td>PF</td><td className="num">{money(selectedSlip.deductions?.pfEmployee)}</td></tr>
                      <tr><td>ESI</td><td className="num">{money(selectedSlip.deductions?.esiEmployee)}</td></tr>
                      <tr><td>Professional Tax</td><td className="num">{money(selectedSlip.deductions?.professionalTax)}</td></tr>
                      <tr><td>TDS</td><td className="num">{money(selectedSlip.deductions?.tds)}</td></tr>
                      <tr><td>Advance Recovery</td><td className="num">{money(selectedSlip.deductions?.advanceRecovery)}</td></tr>
                      <tr><td><strong>Net Payable</strong></td><td className="num positive"><strong>{money(selectedSlip.netPay)}</strong></td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </>
      )}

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
                  leaveType: f.leaveType,
                  fromDate: f.fromDate,
                  toDate: f.toDate,
                  halfDay: Boolean(f.halfDay),
                  reason: f.reason,
                });
                form.reset();
              }, 'Leave application sent to HR/Supervisor.');
            }}
          >
            <h3>Apply for Leave</h3>
            <div className="form-grid">
              <label>
                Leave Type
                <select name="leaveType">
                  <option value="cl">Casual Leave (CL · Bal: {emp?.leaveBalances?.cl ?? 0})</option>
                  <option value="sl">Sick Leave (SL · Bal: {emp?.leaveBalances?.sl ?? 0})</option>
                  <option value="el">Earned Leave (EL · Bal: {emp?.leaveBalances?.el ?? 0})</option>
                  <option value="compOff">Comp Off (Bal: {emp?.leaveBalances?.compOff ?? 0})</option>
                  <option value="lop">Loss of Pay (LOP)</option>
                </select>
              </label>
              <label>From Date<input name="fromDate" type="date" required defaultValue={todayISO()} /></label>
              <label>To Date<input name="toDate" type="date" required defaultValue={todayISO()} /></label>
              <label style={{ gridColumn: 'span 2' }}>Reason<input name="reason" required placeholder="Personal / medical / family reason" /></label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end' }}>
                <input name="halfDay" type="checkbox" style={{ width: 18, minHeight: 18 }} /> Half Day
              </label>
            </div>
            <button className="primary" disabled={busy || !portal?.linked}>Submit Leave Application</button>
          </form>

          <section className="panel">
            <h3>My Leave Applications</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Remarks</th></tr></thead>
                <tbody>
                  {(portal?.leaves || []).map((l) => (
                    <tr key={l._id}>
                      <td>{l.leaveType.toUpperCase()}</td>
                      <td>{l.fromDate} → {l.toDate}</td>
                      <td>{l.days}</td>
                      <td>{l.reason}</td>
                      <td><span className="pill">{l.status}</span></td>
                      <td>{l.reviewNotes || '—'}</td>
                    </tr>
                  ))}
                  {!(portal?.leaves || []).length && <tr><td colSpan="6" className="muted">No leave applications yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {tab === 'complaints' && (
        <>
          <form
            className="panel form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = Object.fromEntries(new FormData(form));
              runAction(async () => {
                await request('/hr/tickets', 'POST', f);
                form.reset();
              }, 'Complaint submitted to HR & Admin.');
            }}
          >
            <h3>Complaint / Grievance Form</h3>
            <div className="form-grid">
              <label>
                Category
                <select name="category">
                  <option value="safety">Safety / PPE Issue</option>
                  <option value="payroll_query">Salary / O.T. Query</option>
                  <option value="facility">Workshop / Facility Issue</option>
                  <option value="transport">Transport / Canteen</option>
                  <option value="id_badge">ID Card / Uniform</option>
                  <option value="other">Other Complaint</option>
                </select>
              </label>
              <label>
                Priority
                <select name="priority">
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                  <option value="low">Low</option>
                </select>
              </label>
              <label>Subject<input name="subject" required placeholder="Short title of complaint" /></label>
              <label style={{ gridColumn: '1 / -1' }}>Details<textarea name="description" rows="3" required placeholder="Describe the issue clearly..." /></label>
            </div>
            <button className="primary" disabled={busy}>Submit Complaint</button>
          </form>

          <section className="panel">
            <h3>My Submitted Complaints</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Ticket</th><th>Category</th><th>Subject</th><th>Priority</th><th>Status</th><th>Resolution</th></tr></thead>
                <tbody>
                  {(portal?.tickets || []).map((t) => (
                    <tr key={t._id}>
                      <td className="mono">{t.ticketNumber}</td>
                      <td>{t.category.replace('_', ' ')}</td>
                      <td>{t.subject}</td>
                      <td>{t.priority}</td>
                      <td><span className="pill">{t.status}</span></td>
                      <td>{t.resolutionNotes || '—'}</td>
                    </tr>
                  ))}
                  {!(portal?.tickets || []).length && <tr><td colSpan="6" className="muted">No complaints submitted.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {tab === 'notices' && (
        <div className="columns">
          <section className="panel">
            <h3>General Company Notices &amp; Circulars</h3>
            {(portal?.announcements || []).map((a) => (
              <div key={a._id} className="activity" style={{ alignItems: 'start', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                  <strong>{a.title}</strong>
                  <span className="pill">{a.category}</span>
                </div>
                <p className="muted" style={{ margin: 0 }}>{a.content}</p>
                <small>{fmtDate(a.createdAt)}</small>
                <button
                  type="button"
                  className="small"
                  onClick={() => runAction(() => request(`/hr/announcements/${a._id}/acknowledge`, 'POST'), 'Notice acknowledged.')}
                >
                  Acknowledge ({a.acknowledgedBy?.length || 0})
                </button>
              </div>
            ))}
            {!(portal?.announcements || []).length && <p className="muted">No general notices published yet.</p>}
          </section>

          <section className="panel">
            <h3>Personal Notifications &amp; Holidays ({year})</h3>
            {(portal?.notifications || []).map((n) => (
              <div key={n._id} className="activity">
                <span className="activity-dot" />
                <div><b>{n.title}</b><small>{n.message} · {fmtDate(n.createdAt)}</small></div>
              </div>
            ))}
            <h3 style={{ marginTop: 18 }}>Plant Holidays ({year})</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Date</th><th>Holiday</th><th>Type</th></tr></thead>
                <tbody>
                  {(portal?.holidays || []).map((h) => (
                    <tr key={h._id}><td>{h.date}</td><td>{h.name}</td><td>{h.type}</td></tr>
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
