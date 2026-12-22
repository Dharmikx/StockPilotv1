import React, { useEffect, useState } from 'react';
import { AlertTriangle, Award, CalendarCheck, CheckCircle2, RefreshCw, Sparkles, Users } from 'lucide-react';

export default function HRV2Page({ request }) {
  const [tab, setTab] = useState('flags');
  const [flags, setFlags] = useState([]);
  const [payrollCheck, setPayrollCheck] = useState({ warnings: [], runStatus: 'none' });
  const [skills, setSkills] = useState([]);
  const [roster, setRoster] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [empId, setEmpId] = useState('');
  const [opName, setOpName] = useState('');
  const [skillLevel, setSkillLevel] = useState('L3_independent');

  const [rDate, setRDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rShiftId, setRShiftId] = useState('');

  const [noticeTopic, setNoticeTopic] = useState('');
  const [noticeLang, setNoticeLang] = useState('hi');
  const [noticeDraft, setNoticeDraft] = useState('');

  const loadAll = async () => {
    try {
      setErr('');
      const [fRes, pRes, skRes, roRes, bRes] = await Promise.all([
        request('/v2/hr/attendance-flags'),
        request('/v2/hr/pre-payroll-check'),
        request('/v2/hr/skills'),
        request('/v2/hr/roster'),
        request('/hr/bootstrap'),
      ]);
      setFlags(fRes?.data || []);
      setPayrollCheck(pRes?.data || { warnings: [] });
      setSkills(skRes?.data || []);
      setRoster(roRes?.data || []);
      const empList = bRes?.employees || [];
      setEmployees(empList);
      if (!empId && empList[0]?._id) setEmpId(empList[0]._id);
      const sList = bRes?.shifts || [];
      setShifts(sList);
      if (!rShiftId && sList[0]?._id) setRShiftId(sList[0]._id);
    } catch (e) {
      setErr(e.message || 'Failed to load HR v2');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const scanAttendance = async () => {
    setBusy(true);
    try {
      const monthPrefix = new Date().toISOString().slice(0, 7);
      const res = await request('/v2/hr/attendance-flags/scan', 'POST', { monthPrefix });
      setNotice(`Scanned ${res?.data?.scanned || 0} attendance rows, created ${res?.data?.created || 0} flags.`);
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const resolveFlag = async (id) => {
    setBusy(true);
    try {
      await request(`/v2/hr/attendance-flags/${id}/resolve`, 'PATCH', {});
      setNotice('Flag resolved');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const saveSkill = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request('/v2/hr/skills', 'POST', { employeeId: empId, operationName: opName, level: skillLevel });
      setNotice('Operator skill saved');
      setOpName('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const saveRoster = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await request('/v2/hr/roster', 'POST', { date: rDate, shiftId: rShiftId, employeeId: empId });
      setNotice('Shift roster assigned (no leave conflict)');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const draftAiNotice = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await request('/v2/hr/ai/notice-draft', 'POST', { topic: noticeTopic, language: noticeLang });
      setNoticeDraft(res?.data?.draft || '');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div className="sp-v2-head">
          <div className="sp-icon-badge" style={{ background: '#eff6ff', color: '#2563eb' }}>
            <Users size={21} strokeWidth={2.2} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>HR &amp; Workforce Control v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              Attendance anomaly scan, Pre-Payroll &gt;30% swing checker, Operator L1-L4 skill matrix &amp; Privacy-Safe AI Notice Drafter
            </p>
          </div>
        </div>
        <button className="btn btn-sm" onClick={loadAll} disabled={busy}><RefreshCw size={14} /> Refresh</button>
      </div>

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}
      {notice && <div className="alert alert-success" style={{ marginBottom: 10 }}>{notice}</div>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {[
          ['flags', `Attendance Flags (${flags.length})`],
          ['prepay', `Pre-Payroll Check (${payrollCheck.warnings?.length || 0})`],
          ['skills', `Skill Matrix (${skills.length})`],
          ['roster', `Shift Roster (${roster.length})`],
          ['ai', 'Notice Drafter (No Salary Data)'],
        ].map(([k, lbl]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{lbl}</button>
        ))}
      </div>

      {tab === 'flags' && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>Open Attendance Exceptions</h3>
            <button className="btn btn-sm btn-primary" onClick={scanAttendance} disabled={busy}>Scan Current Month</button>
          </div>
          {flags.map((f) => (
            <div key={f._id} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>{f.employeeId?.name || 'Employee'}</strong> ({f.date}) · {f.type}
                <div style={{ fontSize: 12, color: '#64748b' }}>{f.details}</div>
              </div>
              <button className="btn btn-sm" onClick={() => resolveFlag(f._id)}><CheckCircle2 size={13} /> Resolve</button>
            </div>
          ))}
          {!flags.length && <div style={{ fontSize: 13, color: '#64748b' }}>No open attendance flags.</div>}
        </div>
      )}

      {tab === 'prepay' && (
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Pre-Payroll Verification ({payrollCheck.month}/{payrollCheck.year})</h3>
          {(payrollCheck.warnings || []).map((w, i) => (
            <div key={i} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', color: w.severity === 'high' ? '#b91c1c' : '#92400e', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} />
              <span><strong>{w.employeeName}:</strong> {w.reason}</span>
            </div>
          ))}
          {!(payrollCheck.warnings || []).length && <div style={{ fontSize: 13, color: '#16a34a' }}>No missing IFSC/bank or &gt;30% salary swings detected.</div>}
        </div>
      )}

      {tab === 'skills' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={saveSkill} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><Award size={17} /> Assign Skill Level</h3>
            <label className="field-label">Employee</label>
            <select className="input" value={empId} onChange={(e) => setEmpId(e.target.value)} style={{ marginBottom: 8 }}>
              {employees.map((e) => <option key={e._id} value={e._id}>{e.name} ({e.employeeCode})</option>)}
            </select>
            <label className="field-label">Operation *</label>
            <input className="input" value={opName} onChange={(e) => setOpName(e.target.value)} required placeholder="CNC Turning / Weld Check" style={{ marginBottom: 8 }} />
            <label className="field-label">Proficiency</label>
            <select className="input" value={skillLevel} onChange={(e) => setSkillLevel(e.target.value)} style={{ marginBottom: 10 }}>
              <option value="L1_trainee">L1 Trainee</option>
              <option value="L2_supervised">L2 Supervised</option>
              <option value="L3_independent">L3 Independent</option>
              <option value="L4_trainer">L4 Trainer</option>
            </select>
            <button type="submit" className="btn btn-primary" disabled={busy}>Save Skill</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Operator Skills Matrix</h3>
            {skills.map((s) => (
              <div key={s._id} style={{ padding: 6, borderBottom: '1px solid #e2e8f0', fontSize: 13 }}>
                <strong>{s.employeeId?.name}</strong> · {s.operationName} — <strong>{s.level}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'roster' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={saveRoster} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><CalendarCheck size={17} /> Assign Shift (Leave-Guarded)</h3>
            <label className="field-label">Date</label>
            <input type="date" className="input" value={rDate} onChange={(e) => setRDate(e.target.value)} style={{ marginBottom: 8 }} />
            <label className="field-label">Employee</label>
            <select className="input" value={empId} onChange={(e) => setEmpId(e.target.value)} style={{ marginBottom: 8 }}>
              {employees.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}
            </select>
            <label className="field-label">Shift</label>
            <select className="input" value={rShiftId} onChange={(e) => setRShiftId(e.target.value)} style={{ marginBottom: 10 }}>
              {shifts.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.startTime}-{s.endTime})</option>)}
            </select>
            <button type="submit" className="btn btn-primary" disabled={busy}>Assign Shift</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Planned Shift Roster</h3>
            {roster.map((r) => (
              <div key={r._id} style={{ padding: 6, borderBottom: '1px solid #e2e8f0', fontSize: 13 }}>
                <strong>{r.date}</strong> · {r.employeeId?.name} → {r.shiftId?.name}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <form className="card" onSubmit={draftAiNotice} style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}><Sparkles size={17} /> Factory Notice & Translation Assistant</h3>
          <p style={{ fontSize: 12, color: '#64748b' }}>Privacy Safe: No salary, bank, PAN, or UAN fields ever enter AI prompts.</p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <input className="input" style={{ flex: 1, minWidth: 220 }} value={noticeTopic} onChange={(e) => setNoticeTopic(e.target.value)} required placeholder="Holiday on 15th August + Safety shoes mandatory" />
            <select className="input" style={{ width: 150 }} value={noticeLang} onChange={(e) => setNoticeLang(e.target.value)}>
              <option value="hi">Hindi</option>
              <option value="gu">Gujarati</option>
              <option value="en">English</option>
            </select>
            <button type="submit" className="btn btn-primary" disabled={busy}>Draft Notice</button>
          </div>
          {noticeDraft && <textarea className="input" rows={4} value={noticeDraft} onChange={(e) => setNoticeDraft(e.target.value)} />}
        </form>
      )}
    </div>
  );
}
