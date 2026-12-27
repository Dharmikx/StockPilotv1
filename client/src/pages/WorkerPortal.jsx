import React, { useEffect, useState } from 'react';
import { Clock, Wallet, CalendarCheck, MessageSquareWarning, Bell, RefreshCw, Download, Printer } from 'lucide-react';
import ExportBar from '../components/ExportBar.jsx';
import { WorkerPersonArt } from '../components/RedesignArt.jsx';
import { generatePayslipPDF } from '../lib/exportUtils.js';

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');
const todayISO = () => new Date().toISOString().slice(0, 10);

function AnalogClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const a = (now.getHours() % 12) * 30 + now.getMinutes() / 2;
  const b = now.getMinutes() * 6;
  return (
    <svg viewBox="0 0 220 220" role="img" aria-label="Current time clock">
      <circle cx="110" cy="110" r="100" fill="#0b1220" stroke="#FF9F1C" strokeWidth="5" />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d={`M110 20v${i % 3 ? 8 : 15}`}
          stroke="#B9C2F0"
          strokeWidth="3"
          transform={`rotate(${i * 30} 110 110)`}
        />
      ))}
      <path d="M110 110V58" stroke="#fff" strokeWidth="7" strokeLinecap="round" transform={`rotate(${a} 110 110)`} />
      <path d="M110 110V34" stroke="#35D6F5" strokeWidth="4" strokeLinecap="round" transform={`rotate(${b} 110 110)`} />
      <circle cx="110" cy="110" r="7" fill="#FF9F1C" />
    </svg>
  );
}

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
    <div className="wkr">
      <div className="wkhead">
        <div>
          <span className="eyebrow" style={{ color: '#35D6F5' }}>WORKER SELF-SERVICE</span>
          <h2>Namaste, {emp?.name || user?.name}</h2>
          <p>
            {emp
              ? `${emp.employeeCode} · ${emp.department} · ${emp.designation}`
              : 'Your attendance, overtime, salary slips, leave requests & notices.'}
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
            <select style={{ width: 112, background: '#131d31', color: '#fff', border: '1px solid #243250' }} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>Month {m}</option>
              ))}
            </select>
            <input style={{ width: 88, background: '#131d31', color: '#fff', border: '1px solid #243250' }} type="number" min="2020" max="2100" value={year} onChange={(e) => setYear(Number(e.target.value))} />
            <button type="button" className="small" onClick={loadPortal} disabled={busy}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>
        <WorkerPersonArt size={86} />
      </div>

      {portal && !portal.linked && (
        <div className="error banner">
          Your login account is not yet linked to an Employee profile in HR. Ask HR/Supervisor to link your email or account in the Employee Directory.
        </div>
      )}

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}
      {notice && <div className="success-message banner" onClick={() => setNotice('')}>{notice} <span>×</span></div>}

      <div className="wktabs">
        {[
          ['attendance', 'In / Out', Clock],
          ['salary', 'Salary', Wallet],
          ['leaves', 'Leave', CalendarCheck],
          ['complaints', 'Complaints', MessageSquareWarning],
          ['notices', 'Notices', Bell],
        ].map(([id, label, Icon]) => (
          <button key={id} type="button" className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === 'attendance' && (
        <>
          <section className="sp-paper">
            <div className="clockwrap">
              <AnalogClock />
              <div style={{ textAlign: 'center' }}>
                <strong style={{ fontSize: 16 }}>
                  {att.presentDays ?? 0} Present · {att.halfDays ?? 0} Half · {att.absentDays ?? 0} Absent
                </strong>
                <div className="muted">
                  Working days ({month}/{year}): {att.workingDaysTotal ?? 0} · Overtime: <b>{att.overtimeHours ?? 0} hrs</b>
                </div>
              </div>
            </div>
          </section>

          <section className="sp-paper">
            <div className="sp-ch">
              <h3>My time ({month}/{year})</h3>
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
                <thead><tr><th>Date</th><th>Shift</th><th>Status</th><th>In</th><th>Out</th><th>O.T.</th><th>Source</th></tr></thead>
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
        </>
      )}

      {tab === 'salary' && (
        <>
          {latestSlip && (
            <section className="sp-paper slip">
              <div className="sp-ch">
                <h3>Payslip · {String(latestSlip.month).padStart(2, '0')}/{latestSlip.year}</h3>
                <span className="sp-stamp" style={{ color: 'var(--sp-ok)' }}>{latestSlip.status}</span>
              </div>
              <div className="sp-leader"><span>Basic</span><i /><b>{money(latestSlip.earnings?.basic)}</b></div>
              <div className="sp-leader"><span>HRA + Conveyance</span><i /><b>{money((latestSlip.earnings?.hra || 0) + (latestSlip.earnings?.conveyance || 0))}</b></div>
              <div className="sp-leader"><span>Special Allowance</span><i /><b>{money(latestSlip.earnings?.specialAllowance)}</b></div>
              <div className="sp-leader"><span>Overtime ({latestSlip.overtimeHours} hrs)</span><i /><b>{money(latestSlip.earnings?.overtimePay)}</b></div>
              <div className="sp-leader"><span>Total Deductions</span><i /><b>− {money(latestSlip.totalDeductions)}</b></div>
              <div className="sp-net">
                <span>Net salary</span>
                <b>{money(latestSlip.netPay)}</b>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="primary"
                  onClick={() => generatePayslipPDF({ run: latestSlip, item: latestSlip, company, employee: emp, mode: 'download' })}
                >
                  <Download size={14} /> Download PDF
                </button>
                <button
                  type="button"
                  className="small"
                  onClick={() => generatePayslipPDF({ run: latestSlip, item: latestSlip, company, employee: emp, mode: 'print' })}
                >
                  <Printer size={14} /> Print
                </button>
              </div>
            </section>
          )}

          {emp?.salaryStructure && (
            <section className="sp-paper">
              <h3 style={{ marginBottom: 8 }}>My Agreed Monthly Base Structure</h3>
              <div className="sp-leader"><span>Basic</span><i /><b>{money(emp.salaryStructure.basic)}</b></div>
              <div className="sp-leader"><span>HRA + Conveyance</span><i /><b>{money((emp.salaryStructure.hra || 0) + (emp.salaryStructure.conveyance || 0))}</b></div>
              <div className="sp-leader"><span>Special Allowance</span><i /><b>{money(emp.salaryStructure.specialAllowance)}</b></div>
              <div className="sp-leader"><span>PF % / Prof. Tax</span><i /><b>{emp.salaryStructure.pfEmployeePercent}% / {money(emp.salaryStructure.professionalTax)}</b></div>
            </section>
          )}

          <section className="sp-paper">
            <h3>Salary Slip History</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Month</th><th>Paid / LOP</th><th>O.T.</th><th>Gross</th><th>Deduct</th><th>Net</th><th>Status</th><th>PDF</th></tr></thead>
                <tbody>
                  {payslips.map((p) => (
                    <tr key={`${p.year}-${p.month}`}>
                      <td><strong>{String(p.month).padStart(2, '0')}/{p.year}</strong></td>
                      <td>{p.paidDays} / {p.lopDays}</td>
                      <td className="num">{p.overtimeHours}h</td>
                      <td className="num">{money(p.grossPay)}</td>
                      <td className="num">{money(p.totalDeductions)}</td>
                      <td className="num positive"><strong>{money(p.netPay)}</strong></td>
                      <td><span className="pill">{p.status}</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button type="button" className="small" onClick={() => setSelectedSlip(p)}>View</button>
                          <button
                            type="button"
                            className="small"
                            onClick={() => generatePayslipPDF({ run: p, item: p, company, employee: emp, mode: 'download' })}
                          >
                            <Download size={13} />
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
            <section className="sp-paper">
              <div className="sp-ch">
                <h3>Breakdown — {String(selectedSlip.month).padStart(2, '0')}/{selectedSlip.year}</h3>
                <button type="button" className="small" onClick={() => setSelectedSlip(null)}>Close</button>
              </div>
              <div className="sp-leader"><span>Basic</span><i /><b>{money(selectedSlip.earnings?.basic)}</b></div>
              <div className="sp-leader"><span>HRA</span><i /><b>{money(selectedSlip.earnings?.hra)}</b></div>
              <div className="sp-leader"><span>Conveyance</span><i /><b>{money(selectedSlip.earnings?.conveyance)}</b></div>
              <div className="sp-leader"><span>Special Allowance</span><i /><b>{money(selectedSlip.earnings?.specialAllowance)}</b></div>
              <div className="sp-leader"><span>Overtime ({selectedSlip.overtimeHours} hrs)</span><i /><b>{money(selectedSlip.earnings?.overtimePay)}</b></div>
              <div className="sp-leader"><span>PF / ESI / PT / TDS</span><i /><b>{money((selectedSlip.deductions?.pfEmployee || 0) + (selectedSlip.deductions?.esiEmployee || 0) + (selectedSlip.deductions?.professionalTax || 0) + (selectedSlip.deductions?.tds || 0))}</b></div>
              <div className="sp-leader"><span>Advance Recovery</span><i /><b>{money(selectedSlip.deductions?.advanceRecovery)}</b></div>
              <div className="sp-net"><span>Net Payable</span><b>{money(selectedSlip.netPay)}</b></div>
            </section>
          )}
        </>
      )}

      {tab === 'leaves' && (
        <>
          <div className="sp-tokens">
            <div><b>{emp?.leaveBalances?.cl ?? 0}</b><small>CL left</small></div>
            <div><b>{emp?.leaveBalances?.sl ?? 0}</b><small>SL left</small></div>
            <div><b>{emp?.leaveBalances?.el ?? 0}</b><small>EL left</small></div>
            <div><b>{emp?.leaveBalances?.compOff ?? 0}</b><small>Comp Off</small></div>
          </div>

          <form
            className="sp-paper form"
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label>From Date<input name="fromDate" type="date" required defaultValue={todayISO()} /></label>
              <label>To Date<input name="toDate" type="date" required defaultValue={todayISO()} /></label>
            </div>
            <label>Reason<input name="reason" required placeholder="Personal / medical / family reason" /></label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input name="halfDay" type="checkbox" style={{ width: 18, minHeight: 18 }} /> Half Day
            </label>
            <button className="primary" disabled={busy || !portal?.linked}>Send Leave Request</button>
          </form>

          <section className="sp-paper">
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
            className="sp-paper form"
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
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
            </div>
            <label>Subject<input name="subject" required placeholder="Short title of complaint" /></label>
            <label>Details<textarea name="description" rows="3" required placeholder="Describe the issue clearly..." /></label>
            <button className="primary" disabled={busy}>Submit Complaint</button>
          </form>

          <section className="sp-paper">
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
        <div className="sp-stack">
          <section className="sp-paper">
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

          <section className="sp-paper">
            <h3>Personal Notifications &amp; Holidays ({year})</h3>
            {(portal?.notifications || []).map((n) => (
              <div key={n._id} className="activity">
                <span className="activity-dot" />
                <div><b>{n.title}</b><small>{n.message} · {fmtDate(n.createdAt)}</small></div>
              </div>
            ))}
            <h3 style={{ marginTop: 16 }}>Plant Holidays ({year})</h3>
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
