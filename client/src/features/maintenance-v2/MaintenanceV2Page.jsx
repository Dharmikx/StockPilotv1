import React, { useEffect, useState } from 'react';
import { AlertOctagon, CheckCircle2, Clock, RefreshCw, Sparkles, Wrench } from 'lucide-react';

const newReqId = () => `mv2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function MaintenanceV2Page({ request }) {
  const [tab, setTab] = useState('breakdowns');
  const [machines, setMachines] = useState([]);
  const [breakdowns, setBreakdowns] = useState([]);
  const [plans, setPlans] = useState([]);
  const [dash, setDash] = useState({ repeatFaults: [], machineStats: [], overduePM: [] });
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [machineId, setMachineId] = useState('');
  const [faultCode, setFaultCode] = useState('MECHANICAL');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('high');

  const [pmTitle, setPmTitle] = useState('');
  const [pmFreq, setPmFreq] = useState('30');

  const loadAll = async () => {
    try {
      setErr('');
      const [mRes, bRes, pRes, dRes] = await Promise.all([
        request('/machines'),
        request('/v2/maintenance/breakdowns'),
        request('/v2/maintenance/pm-plans'),
        request('/v2/maintenance/dashboard'),
      ]);
      const mList = mRes?.items || mRes?.machines || [];
      setMachines(mList);
      if (!machineId && mList[0]?._id) setMachineId(mList[0]._id);
      setBreakdowns(bRes?.data?.breakdowns || []);
      setPlans(pRes?.data?.plans || []);
      setDash(dRes?.data || { repeatFaults: [], machineStats: [], overduePM: [] });
    } catch (e) {
      setErr(e.message || 'Failed to load Maintenance v2');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const reportBreakdown = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const res = await request('/v2/maintenance/breakdowns', 'POST', {
        machineId,
        faultCode,
        description,
        priority,
        requestId: newReqId(),
      });
      setNotice(`Ticket ${res?.data?.breakdown?.ticketNo || ''} logged`);
      setDescription('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const advanceTicket = async (id, status, rootCause = '') => {
    setBusy(true);
    try {
      await request(`/v2/maintenance/breakdowns/${id}`, 'PATCH', { status, rootCause });
      setNotice(`Ticket moved to ${status}`);
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const createPM = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request('/v2/maintenance/pm-plans', 'POST', {
        machineId,
        title: pmTitle,
        everyDays: Number(pmFreq || 30),
        nextDue: new Date(Date.now() + Number(pmFreq || 30) * 86400000).toISOString().slice(0, 10),
        checklist: ['Check oil level', 'Clean filters', 'Check spindle vibration'],
      });
      setNotice('PM Plan created');
      setPmTitle('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const completePM = async (id) => {
    setBusy(true);
    try {
      await request(`/v2/maintenance/pm-plans/${id}/complete`, 'POST', { checklistResults: [{ task: 'Checklist verified', ok: true }], notes: 'Done' });
      setNotice('PM completed and next due date scheduled');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const draftVoiceAi = async () => {
    if (!description.trim()) return;
    setBusy(true);
    try {
      const res = await request('/v2/maintenance/ai/ticket-draft', 'POST', { text: description });
      if (res?.data?.draft?.faultCode) setFaultCode(res.data.draft.faultCode);
      if (res?.data?.draft?.machineId) setMachineId(res.data.draft.machineId);
      setNotice(`AI classified fault: ${res?.data?.draft?.faultCode || 'GENERAL'}`);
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
          <div className="sp-icon-badge" style={{ background: '#fff7ed', color: '#ea580c' }}>
            <Wrench size={21} strokeWidth={2.2} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>Machine Maintenance v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              1-minute breakdown reporting, Preventive Maintenance checklists, MTTR &amp; MTBF tracking
            </p>
          </div>
        </div>
        <button className="btn btn-sm" onClick={loadAll} disabled={busy}><RefreshCw size={14} /> Refresh</button>
      </div>

      {dash.repeatFaults?.length > 0 && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: 10, borderRadius: 10, marginBottom: 12 }}>
          <AlertOctagon size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          <strong>Repeat Fault Alert (3+ breakdowns in 30d):</strong>{' '}
          {dash.repeatFaults.map((a) => `${a.machineName} · ${a.faultCode} (${a.count}x)`).join(', ')}
        </div>
      )}

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}
      {notice && <div className="alert alert-success" style={{ marginBottom: 10 }}>{notice}</div>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {[
          ['breakdowns', `Breakdowns (${breakdowns.filter((t) => !['fixed', 'verified'].includes(t.status)).length} open)`],
          ['pm', `PM Plans (${plans.length})`],
          ['stats', 'MTTR & MTBF Reliability'],
        ].map(([k, lbl]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{lbl}</button>
        ))}
      </div>

      {tab === 'breakdowns' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={reportBreakdown} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Report Breakdown</h3>
            <label className="field-label">Machine *</label>
            <select className="input" value={machineId} onChange={(e) => setMachineId(e.target.value)} required style={{ marginBottom: 8 }}>
              {machines.map((m) => <option key={m._id} value={m._id}>{m.name} ({m.code})</option>)}
            </select>
            <label className="field-label">Symptom / Hinglish Note *</label>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="Spindle vibration + coolant leak" />
              <button type="button" className="btn btn-sm" onClick={draftVoiceAi}><Sparkles size={14} /> AI Assist</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div>
                <label className="field-label">Fault Code</label>
                <select className="input" value={faultCode} onChange={(e) => setFaultCode(e.target.value)}>
                  <option value="MECHANICAL">Mechanical</option>
                  <option value="SPINDLE">Spindle / Chatter</option>
                  <option value="COOLANT_LEAK">Coolant Leak</option>
                  <option value="HYDRAULIC">Hydraulic</option>
                  <option value="ELECTRICAL">Electrical / Alarm</option>
                  <option value="GENERAL">General</option>
                </select>
              </div>
              <div>
                <label className="field-label">Priority</label>
                <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High (Machine Stopped)</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%' }}>Create Ticket</button>
          </form>

          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Breakdown Tickets</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {breakdowns.slice(0, 15).map((t) => (
                <div key={t._id} style={{ padding: 10, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong>{t.ticketNo} · {t.machineId?.name}</strong>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: ['fixed', 'verified'].includes(t.status) ? '#dcfce7' : '#fee2e2', color: ['fixed', 'verified'].includes(t.status) ? '#166534' : '#991b1b' }}>
                      {t.status.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, marginBottom: 6 }}>{t.description}</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {t.status === 'open' && <button className="btn btn-sm" onClick={() => advanceTicket(t._id, 'assigned')}>Assign</button>}
                    {!['fixed', 'verified'].includes(t.status) && (
                      <button className="btn btn-sm btn-primary" onClick={() => advanceTicket(t._id, 'fixed', 'Repaired & tested')}>
                        <CheckCircle2 size={13} /> Mark Fixed
                      </button>
                    )}
                    {t.status === 'fixed' && <button className="btn btn-sm" onClick={() => advanceTicket(t._id, 'verified')}>Verify &amp; Close</button>}
                  </div>
                </div>
              ))}
              {!breakdowns.length && <div style={{ fontSize: 13, color: '#64748b' }}>No breakdown tickets yet.</div>}
            </div>
          </div>
        </div>
      )}

      {tab === 'pm' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={createPM} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>New PM Plan</h3>
            <label className="field-label">Machine</label>
            <select className="input" value={machineId} onChange={(e) => setMachineId(e.target.value)} style={{ marginBottom: 8 }}>
              {machines.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
            </select>
            <label className="field-label">PM Title *</label>
            <input className="input" value={pmTitle} onChange={(e) => setPmTitle(e.target.value)} required placeholder="Monthly Spindle & Hydraulic Check" style={{ marginBottom: 8 }} />
            <label className="field-label">Frequency (Days)</label>
            <input type="number" className="input" min="1" value={pmFreq} onChange={(e) => setPmFreq(e.target.value)} style={{ marginBottom: 10 }} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Create PM Plan</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Active PM Plans</h3>
            {plans.map((pm) => (
              <div key={pm._id} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{pm.title}</strong> ({pm.machineId?.name})
                  <div style={{ fontSize: 12, color: '#64748b' }}>Every {pm.everyDays}d · Next due: {pm.nextDue}</div>
                </div>
                <button className="btn btn-sm btn-primary" onClick={() => completePM(pm._id)}>Complete</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'stats' && (
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}><Clock size={18} /> Machine MTTR &amp; MTBF</h3>
          <table className="table">
            <thead><tr><th>Machine</th><th>Breakdowns (Mo)</th><th>Downtime (min)</th><th>MTTR (min)</th><th>MTBF (min)</th></tr></thead>
            <tbody>
              {(dash.machineStats || []).map((s) => (
                <tr key={s.machineId}>
                  <td><strong>{s.machineName}</strong> ({s.code})</td>
                  <td>{s.breakdownsMonth}</td>
                  <td>{s.downtimeMinutes}</td>
                  <td>{s.mttrMinutes}</td>
                  <td>{s.mtbfMinutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
