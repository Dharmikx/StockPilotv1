import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Gauge, RefreshCw, Search, ShieldAlert, Sparkles } from 'lucide-react';
import { API_BASE } from '../../lib/api.js';

const newReqId = () => `qv2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function QualityV2Page({ request }) {
  const [tab, setTab] = useState('inspect');
  const [ctx, setCtx] = useState({ items: [], workOrders: [], plans: [], gauges: [] });
  const [inspections, setInspections] = useState([]);
  const [ncrs, setNcrs] = useState([]);
  const [capas, setCapas] = useState([]);
  const [dash, setDash] = useState({ repeatDefects: [], pareto: [], gaugeAlerts: [] });
  const [traceLot, setTraceLot] = useState('');
  const [traceData, setTraceData] = useState(null);

  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [planId, setPlanId] = useState('');
  const [itemId, setItemId] = useState('');
  const [refId, setRefId] = useState('');
  const [lotNo, setLotNo] = useState('');
  const [stage, setStage] = useState('in_process');
  const [inspectedQty, setInspectedQty] = useState('10');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [readings, setReadings] = useState([{ name: 'OD Diameter', min: 49.98, max: 50.02, unit: 'mm', actual: '' }]);

  const [gCode, setGCode] = useState('');
  const [gName, setGName] = useState('');
  const [gDue, setGDue] = useState(() => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));

  const [capaDefect, setCapaDefect] = useState('');
  const [capaRoot, setCapaRoot] = useState('');
  const [capaAction, setCapaAction] = useState('');

  const loadAll = async () => {
    try {
      setErr('');
      const [cRes, iRes, nRes, caRes, dRes] = await Promise.all([
        request('/v2/quality/context'),
        request('/v2/quality/inspections'),
        request('/v2/quality/ncrs'),
        request('/v2/quality/capas'),
        request('/v2/quality/dashboard'),
      ]);
      const cData = cRes?.data || { items: [], workOrders: [], plans: [], gauges: [] };
      setCtx(cData);
      if (!itemId && cData.items?.[0]?._id) setItemId(cData.items[0]._id);
      if (!refId && cData.workOrders?.[0]?._id) setRefId(cData.workOrders[0]._id);
      setInspections(iRes?.data?.inspections || []);
      setNcrs(nRes?.data?.ncrs || []);
      setCapas(caRes?.data?.capas || []);
      setDash(dRes?.data || { repeatDefects: [], pareto: [], gaugeAlerts: [] });
    } catch (e) {
      setErr(e.message || 'Failed to load Quality v2');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selectPlan = (pid) => {
    setPlanId(pid);
    const p = (ctx.plans || []).find((x) => String(x._id) === String(pid));
    if (p) {
      if (p.itemId?._id || p.itemId) setItemId(p.itemId._id || p.itemId);
      setStage(p.stage || 'in_process');
      setReadings((p.parameters || []).map((s) => ({ name: s.name, min: s.min, max: s.max, unit: s.unit || 'mm', actual: '' })));
    }
  };

  const submitInspection = async (e) => {
    e.preventDefault();
    if (!itemId) return setErr('Select an item first');
    const cleanReadings = readings.filter((r) => r.actual !== '').map((r) => ({ ...r, actual: Number(r.actual) }));
    if (!cleanReadings.length) return setErr('Enter at least one measured reading');
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      const res = await request('/v2/quality/inspections', 'POST', {
        planId: planId || undefined,
        itemId,
        refType: 'ManufacturingWorkOrder',
        refId: refId || itemId,
        lotNo,
        stage,
        inspectedQty: Number(inspectedQty || 1),
        rejectedQty: Number(rejectedQty || 0),
        readings: cleanReadings,
        createNcrIfRejected: true,
        requestId: newReqId(),
      });
      const ins = res?.data?.inspection;
      setNotice(`Inspection saved: ${(ins?.result || 'done').toUpperCase()}${res?.data?.ncr ? ` + NCR ${res.data.ncr.ncrNo} created` : ''}`);
      setLotNo('');
      setRejectedQty('0');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const runTrace = async (e) => {
    e.preventDefault();
    if (!traceLot.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const res = await request(`/v2/quality/trace/${encodeURIComponent(traceLot.trim())}`);
      setTraceData(res?.data || null);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const updateDisposition = async (id, disposition) => {
    setBusy(true);
    try {
      await request(`/v2/quality/ncrs/${id}`, 'PATCH', { disposition, status: 'closed' });
      setNotice(`NCR marked ${disposition}`);
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const suggestCapaAi = async () => {
    if (!capaDefect.trim()) return;
    setBusy(true);
    try {
      const res = await request('/v2/quality/ai/capa-suggest', 'POST', { defectCode: capaDefect });
      setCapaRoot(res?.data?.suggestion?.rootCause || '');
      setCapaAction((res?.data?.suggestion?.actions || [])[0] || '');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const saveCapa = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request('/v2/quality/capas', 'POST', {
        containment: capaDefect,
        rootCause: capaRoot,
        actions: [{ text: capaAction || 'Verify setup & tooling', ownerName: 'QA' }],
      });
      setNotice('CAPA saved');
      setCapaDefect('');
      setCapaRoot('');
      setCapaAction('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const addGauge = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request('/v2/quality/gauges', 'POST', {
        code: gCode,
        name: gName,
        lastCalibrated: new Date().toISOString().slice(0, 10),
        nextDue: gDue,
      });
      setNotice(`Gauge ${gCode} registered`);
      setGCode('');
      setGName('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoDraft = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const token = localStorage.getItem('token');
      const r = await fetch(`${API_BASE}/v2/quality/ai/extract`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
        credentials: 'include',
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'AI scan failed');
      const d = j.data?.draft || {};
      if (d.lotNo) setLotNo(d.lotNo);
      if (Array.isArray(d.readings) && d.readings.length) setReadings(d.readings);
      setNotice('AI draft readings loaded — please review before saving.');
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
            <ClipboardCheck size={21} strokeWidth={2.2} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>Quality Control v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              Live tolerance limits, auto NCR, 1-click Lot Traceability, Gauge calibration &amp; 8D CAPA
            </p>
          </div>
        </div>
        <button className="btn btn-sm" onClick={loadAll} disabled={busy}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {dash.repeatDefects?.length > 0 && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: 10, borderRadius: 10, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={18} />
          <span>
            <strong>Repeat Defect Alert (3+ NCRs in 7 days):</strong>{' '}
            {dash.repeatDefects.map((a) => `${a.defectCode} on ${a.itemName} (${a.count}x)`).join(', ')}
          </span>
        </div>
      )}

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}
      {notice && <div className="alert alert-success" style={{ marginBottom: 10 }}>{notice}</div>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {[
          ['inspect', 'Quick Inspection'],
          ['ncr', `NCR Queue (${ncrs.filter((x) => x.status === 'open').length})`],
          ['trace', 'Lot Traceability'],
          ['gauges', `Gauges (${ctx.gauges?.length || 0})`],
          ['capa', `CAPA & Pareto (${capas.length})`],
        ].map(([k, lbl]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'inspect' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={submitInspection} style={{ padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Record Inspection</h3>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Sparkles size={14} /> AI Scan Sheet
                <input type="file" accept="image/*" onChange={handlePhotoDraft} style={{ display: 'none' }} />
              </label>
            </div>
            <label className="field-label">Inspection Plan (Optional)</label>
            <select className="input" value={planId} onChange={(e) => selectPlan(e.target.value)} style={{ marginBottom: 8 }}>
              <option value="">-- Custom / Manual Check --</option>
              {(ctx.plans || []).map((p) => (
                <option key={p._id} value={p._id}>{p.operationName || 'Plan'} ({p.stage})</option>
              ))}
            </select>
            <label className="field-label">Product / Part *</label>
            <select className="input" value={itemId} onChange={(e) => setItemId(e.target.value)} required style={{ marginBottom: 8 }}>
              {(ctx.items || []).map((it) => <option key={it._id} value={it._id}>{it.name} ({it.sku})</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
              <div>
                <label className="field-label">Lot / Batch No *</label>
                <input className="input" value={lotNo} onChange={(e) => setLotNo(e.target.value)} required placeholder="LOT-2026-01" />
              </div>
              <div>
                <label className="field-label">Stage</label>
                <select className="input" value={stage} onChange={(e) => setStage(e.target.value)}>
                  <option value="incoming">Incoming (IQC)</option>
                  <option value="in_process">In-Process</option>
                  <option value="final">Pre-Dispatch (Final)</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div>
                <label className="field-label">Qty Inspected</label>
                <input type="number" className="input" min="1" value={inspectedQty} onChange={(e) => setInspectedQty(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Qty Rejected</label>
                <input type="number" className="input" min="0" value={rejectedQty} onChange={(e) => setRejectedQty(e.target.value)} />
              </div>
            </div>
            {readings.map((r, i) => {
              const num = Number(r.actual);
              const out = r.actual !== '' && ((r.min != null && num < r.min) || (r.max != null && num > r.max));
              return (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 6, alignItems: 'center', marginBottom: 6, background: out ? '#fef2f2' : '#f8fafc', padding: 6, borderRadius: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{r.name}</span>
                  <span style={{ fontSize: 12, color: '#64748b' }}>[{r.min} .. {r.max} {r.unit}]</span>
                  <input
                    type="number"
                    step="0.001"
                    className="input"
                    placeholder="Actual"
                    value={r.actual}
                    onChange={(e) => setReadings((prev) => prev.map((x, idx) => (idx === i ? { ...x, actual: e.target.value } : x)))}
                    style={out ? { borderColor: '#dc2626', color: '#dc2626', fontWeight: 700 } : {}}
                  />
                </div>
              );
            })}
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%', marginTop: 8 }}>
              <CheckCircle2 size={16} /> Save Inspection
            </button>
          </form>

          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Recent Inspections ({inspections.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {inspections.slice(0, 12).map((i) => (
                <div key={i._id} style={{ padding: 10, border: '1px solid #e2e8f0', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{i.lotNo || i.itemId?.name} <span style={{ fontSize: 12, color: '#64748b' }}>· {i.stage}</span></div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Checked: {i.inspectedQty} | Rejected: {i.rejectedQty}</div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 99, background: i.result === 'accept' ? '#dcfce7' : i.result === 'reject' ? '#fee2e2' : '#fef3c7', color: i.result === 'accept' ? '#166534' : i.result === 'reject' ? '#991b1b' : '#92400e' }}>
                    {(i.result || 'accept').toUpperCase()}
                  </span>
                </div>
              ))}
              {!inspections.length && <div style={{ fontSize: 13, color: '#64748b' }}>No v2 inspections recorded yet.</div>}
            </div>
          </div>
        </div>
      )}

      {tab === 'ncr' && (
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Non-Conformance Reports (NCR)</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>NCR No</th><th>Lot</th><th>Defect</th><th>Qty</th><th>Disposition</th><th>Actions</th></tr></thead>
              <tbody>
                {ncrs.map((n) => (
                  <tr key={n._id}>
                    <td><strong>{n.ncrNo}</strong></td>
                    <td>{n.lotNo || n.itemId?.name}</td>
                    <td>{n.defectCode}</td>
                    <td>{n.qty}</td>
                    <td>{n.disposition}</td>
                    <td style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {['rework', 'scrap', 'use_as_is', 'return_to_supplier'].map((d) => (
                        <button key={d} className="btn btn-sm" disabled={busy} onClick={() => updateDisposition(n._id, d)}>{d.replaceAll('_', ' ')}</button>
                      ))}
                    </td>
                  </tr>
                ))}
                {!ncrs.length && <tr><td colSpan={6}>No NCRs yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'trace' && (
        <div className="card" style={{ padding: 16 }}>
          <form onSubmit={runTrace} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input className="input" placeholder="Enter Lot / Batch / Heat No (e.g. LOT-2026-08)" value={traceLot} onChange={(e) => setTraceLot(e.target.value)} />
            <button type="submit" className="btn btn-primary" disabled={busy}><Search size={15} /> Trace End-to-End</button>
          </form>
          {traceData && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <div className="card" style={{ padding: 12 }}><strong>Material Lots:</strong> {traceData.materialLots?.length || 0}</div>
              <div className="card" style={{ padding: 12 }}><strong>Batches:</strong> {traceData.batches?.length || 0} | <strong>Shopfloor Entries:</strong> {traceData.productionEntries?.length || 0}</div>
              <div className="card" style={{ padding: 12 }}><strong>QC Checks:</strong> {traceData.inspections?.length || 0} | <strong>NCRs:</strong> {traceData.ncrs?.length || 0}</div>
              <div className="card" style={{ padding: 12 }}><strong>Dispatches:</strong> {traceData.dispatches?.length || 0}</div>
            </div>
          )}
        </div>
      )}

      {tab === 'gauges' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={addGauge} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><Gauge size={18} /> Add Calibration Gauge</h3>
            <label className="field-label">Gauge Code *</label>
            <input className="input" value={gCode} onChange={(e) => setGCode(e.target.value)} required placeholder="VER-001" style={{ marginBottom: 8 }} />
            <label className="field-label">Gauge Name *</label>
            <input className="input" value={gName} onChange={(e) => setGName(e.target.value)} required placeholder="Mitutoyo Digital Vernier 150mm" style={{ marginBottom: 8 }} />
            <label className="field-label">Next Calibration Due *</label>
            <input type="date" className="input" value={gDue} onChange={(e) => setGDue(e.target.value)} required style={{ marginBottom: 10 }} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Register Gauge</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Gauge Register &amp; 15d Alerts</h3>
            {(ctx.gauges || []).map((g) => (
              <div key={g._id} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between' }}>
                <div><strong>{g.code}</strong> · {g.name}<div style={{ fontSize: 12, color: '#64748b' }}>Due: {g.nextDue}</div></div>
                <span style={{ fontSize: 12, fontWeight: 700, color: g.nextDue < new Date().toISOString().slice(0, 10) ? '#dc2626' : '#16a34a' }}>{g.nextDue}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'capa' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={saveCapa} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><ShieldAlert size={18} /> 8D CAPA</h3>
            <label className="field-label">Defect / Containment Summary *</label>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <input className="input" value={capaDefect} onChange={(e) => setCapaDefect(e.target.value)} required placeholder="Bore diameter oversize 0.05mm" />
              <button type="button" className="btn btn-sm" onClick={suggestCapaAi} disabled={busy}><Sparkles size={14} /> AI Draft</button>
            </div>
            <label className="field-label">Root Cause *</label>
            <textarea className="input" rows={2} value={capaRoot} onChange={(e) => setCapaRoot(e.target.value)} required style={{ marginBottom: 8 }} />
            <label className="field-label">Corrective Action</label>
            <textarea className="input" rows={2} value={capaAction} onChange={(e) => setCapaAction(e.target.value)} style={{ marginBottom: 10 }} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Save CAPA</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Top Defect Pareto &amp; CAPAs</h3>
            {(dash.pareto || []).map((p) => (
              <div key={p.defectCode} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
                <span>{p.defectCode}</span><strong>{p.qty}</strong>
              </div>
            ))}
            <hr />
            {capas.map((c) => (
              <div key={c._id} style={{ padding: 6, borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                <strong>{c.capaNo || 'CAPA'}</strong>: {c.rootCause}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
