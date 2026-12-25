import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Mic,
  PackageCheck,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { API_BASE } from '../../lib/api.js';

const newReqId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `pv2-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const RISK_STYLE = {
  red: { bg: '#fef2f2', border: '#ef4444', badgeBg: '#fee2e2', badgeText: '#b91c1c', label: 'RED · DELAYED' },
  yellow: { bg: '#fffbeb', border: '#f59e0b', badgeBg: '#fef3c7', badgeText: '#b45309', label: 'YELLOW · AT RISK' },
  green: { bg: '#f0fdf4', border: '#10b981', badgeBg: '#dcfce7', badgeText: '#047857', label: 'GREEN · ON TRACK' },
  unknown: { bg: '#f8fafc', border: '#94a3b8', badgeBg: '#e2e8f0', badgeText: '#334155', label: 'NOT ENOUGH DATA' },
};

async function compressImageToMax1600(file) {
  if (!file || !file.type.startsWith('image/')) return file;
  try {
    const imgUrl = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const maxW = 1600;
    const scale = img.width > maxW ? maxW / img.width : 1;
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export default function ProductionV2Page({ request, user, demoMode = false }) {
  const [tab, setTab] = useState('entry');
  const [ctx, setCtx] = useState({ workOrders: [], machines: [], operators: [], rejectionReasons: [], thresholdPct: 5 });
  const [entries, setEntries] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [dashboard, setDashboard] = useState({ orders: [], summary: {}, rejectionSpikes: [] });
  const [drafts, setDrafts] = useState([]);
  const [activeDraft, setActiveDraft] = useState(null);
  const [matCheck, setMatCheck] = useState(null);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [canOverridePrompt, setCanOverridePrompt] = useState(false);

  // F1: Remembers last machine & shift per operator device
  const [workOrderId, setWorkOrderId] = useState('');
  const [operationName, setOperationName] = useState('');
  const [operationId, setOperationId] = useState('');
  const [operationSeq, setOperationSeq] = useState(0);
  const [machineId, setMachineId] = useState(() => localStorage.getItem('sp_v2_last_machine') || '');
  const [operatorId, setOperatorId] = useState('');
  const [shift, setShift] = useState(() => localStorage.getItem('sp_v2_last_shift') || 'Day');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [inTime, setInTime] = useState('09:00');
  const [outTime, setOutTime] = useState('18:00');
  const [autoTransfer, setAutoTransfer] = useState(true);
  const [goodQty, setGoodQty] = useState('');
  const [rejectQty, setRejectQty] = useState('0');
  const [scrapQty, setScrapQty] = useState('0');
  const [reasonCode, setReasonCode] = useState('none');
  const [notes, setNotes] = useState('');
  const [supervisorOverride, setSupervisorOverride] = useState(false);

  // F2 & F6 state
  const [voiceText, setVoiceText] = useState('');
  const [listening, setListening] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [askQuestion, setAskQuestion] = useState('');
  const [askResult, setAskResult] = useState(null);

  const isSupervisor = ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user'].includes(user?.role);

  async function loadAll(cursor = null) {
    setBusy(true);
    setErr('');
    try {
      const [cRes, eRes, dRes, drRes] = await Promise.all([
        request('/v2/production/context'),
        request('/v2/production/entries' + (cursor ? `?cursor=${cursor}` : '')),
        request('/v2/production/dashboard'),
        request('/v2/production/ai/drafts').catch(() => ({ data: { drafts: [] } })),
      ]);
      const cData = cRes.data || {};
      setCtx(cData);
      if (!workOrderId && cData.workOrders?.length) {
        const firstWo = cData.workOrders[0];
        setWorkOrderId(firstWo._id);
        if (firstWo.operations?.length) {
          setOperationName(firstWo.operations[0].operationName);
          setOperationId(firstWo.operations[0].operationId || '');
          setOperationSeq(firstWo.operations[0].sequence || 0);
        }
      }
      if (!machineId && cData.machines?.length) {
        setMachineId(cData.machines[0]._id);
      }
      const fetched = eRes.data?.entries || [];
      setEntries((prev) => (cursor ? [...prev, ...fetched] : fetched));
      setNextCursor(eRes.nextCursor || null);
      setDashboard(dRes.data || { orders: [], summary: {}, rejectionSpikes: [] });
      setDrafts(drRes.data?.drafts || []);
      if (!activeDraft && drRes.data?.drafts?.length) setActiveDraft(drRes.data.drafts[0]);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const selectedWO = ctx.workOrders.find((w) => String(w._id) === String(workOrderId));

  function handleSelectWO(nextId) {
    setWorkOrderId(nextId);
    const wo = ctx.workOrders.find((w) => String(w._id) === String(nextId));
    if (wo?.operations?.length) {
      setOperationName(wo.operations[0].operationName);
      setOperationId(wo.operations[0].operationId || '');
      setOperationSeq(wo.operations[0].sequence || 0);
    } else {
      setOperationName('General Machining');
      setOperationId('');
      setOperationSeq(0);
    }
    setCanOverridePrompt(false);
  }

  // F1 Save with Optimistic Row + Idempotency Request ID
  async function saveFastEntry(e) {
    e.preventDefault();
    if (!workOrderId || !machineId) {
      setErr('Select Work Order and Machine first.');
      return;
    }
    const g = Number(goodQty || 0);
    const r = Number(rejectQty || 0);
    const s = Number(scrapQty || 0);
    if (g < 0 || r < 0 || s < 0 || g + r + s === 0) {
      setErr('Enter valid non-negative quantities (at least 1 piece total).');
      return;
    }

    localStorage.setItem('sp_v2_last_machine', machineId);
    localStorage.setItem('sp_v2_last_shift', shift);

    const requestId = newReqId();
    const machObj = ctx.machines.find((m) => m._id === machineId);
    const optimisticRow = {
      _id: `optimistic-${requestId}`,
      _optimistic: true,
      requestId,
      workOrderId: selectedWO ? { _id: selectedWO._id, number: selectedWO.number } : { number: 'Work Order' },
      operationName: operationName || 'General Machining',
      machineId: machObj || { name: 'Machine' },
      date: entryDate,
      shift,
      goodQty: g,
      rejectQty: r,
      scrapQty: s,
      reasonCode,
      version: 1,
    };

    setEntries((prev) => [optimisticRow, ...prev]);
    setBusy(true);
    setErr('');
    setNotice('');

    try {
      const resp = await request('/v2/production/entries', 'POST', {
        workOrderId,
        operationId: operationId || null,
        operationSequence: operationSeq,
        operationName: operationName || 'General Machining',
        machineId,
        operatorId: operatorId || null,
        date: entryDate,
        shift,
        inTime,
        outTime,
        goodQty: g,
        rejectQty: r,
        scrapQty: s,
        reasonCode,
        notes,
        source: 'manual',
        requestId,
        supervisorOverride,
        autoTransferToNextSetup: autoTransfer,
      });

      const saved = resp.data?.entry;
      const xferQty = resp.data?.autoTransferredQty || 0;
      const attSynced = resp.data?.attendanceSynced;
      setEntries((prev) => prev.map((x) => (x._id === optimisticRow._id ? saved : x)));
      setGoodQty('');
      setRejectQty('0');
      setScrapQty('0');
      setNotes('');
      setSupervisorOverride(false);
      setCanOverridePrompt(false);
      const extras = [
        xferQty > 0 ? `${xferQty} OK moved to next setup` : '',
        attSynced ? 'Attendance marked Present' : '',
      ].filter(Boolean).join(' · ');
      setNotice(`Saved entry & linked to Work Order / Batch${extras ? ` (${extras})` : ''}.`);
      // Refresh dashboard + context (for live setup balances!) silently
      Promise.all([
        request('/v2/production/dashboard').then((d) => setDashboard(d.data || dashboard)),
        request('/v2/production/context').then((c) => c.data && setCtx(c.data)),
      ]).catch(() => {});
    } catch (e2) {
      setEntries((prev) => prev.filter((x) => x._id !== optimisticRow._id));
      setErr(e2.message);
      if (e2.message.includes('Supervisor Override') && isSupervisor) {
        setCanOverridePrompt(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSetupTransfer(woId, fromSetupStepId, qty) {
    if (!qty || qty <= 0) return;
    setBusy(true);
    setErr('');
    try {
      await request('/v2/production/setup-transfer', 'POST', {
        workOrderId: woId,
        fromSetupStepId,
        quantity: Number(qty),
      });
      setNotice(`Transferred ${qty} OK pcs to next setup.`);
      const [cRes, dRes] = await Promise.all([
        request('/v2/production/context'),
        request('/v2/production/dashboard'),
      ]);
      if (cRes.data) setCtx(cRes.data);
      if (dRes.data) setDashboard(dRes.data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSoftDelete(entry) {
    if (!window.confirm('Soft-delete this entry and reverse its quantities from Work Order, Batch & Setup progress?')) return;
    setBusy(true);
    setErr('');
    try {
      await request(`/v2/production/entries/${entry._id}`, 'DELETE');
      setEntries((prev) => prev.filter((x) => x._id !== entry._id));
      setNotice('Entry deleted (Work Order, Batch & Setup totals reversed).');
      Promise.all([
        request('/v2/production/dashboard').then((d) => setDashboard(d.data || dashboard)),
        request('/v2/production/context').then((c) => c.data && setCtx(c.data)),
      ]).catch(() => {});
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function checkMaterialShortage(woId) {
    setBusy(true);
    setErr('');
    try {
      const res = await request(`/v2/production/workorders/${woId}/material-check`);
      setMatCheck(res.data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function updateDueDate(woId, newDate) {
    setBusy(true);
    setErr('');
    try {
      await request(`/v2/production/workorders/${woId}/due-date`, 'PATCH', { dueDate: newDate || null });
      const dRes = await request('/v2/production/dashboard');
      setDashboard(dRes.data || dashboard);
      setNotice('Work order due date updated and risk recalculated.');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function extractAI(mode) {
    if (demoMode) {
      setErr('Read-Only Demo Mode: photo/voice AI uploads are disabled here. Review the seeded draft rows below.');
      return;
    }
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      if (mode === 'photo') {
        if (!photoFile) throw new Error('Choose a photo of the handwritten log first.');
        const compressed = await compressImageToMax1600(photoFile);
        const fd = new FormData();
        fd.append('type', 'photo');
        fd.append('file', compressed);
        const resp = await fetch(`${API_BASE}/v2/production/ai/extract`, { method: 'POST', credentials: 'include', body: fd });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || 'AI photo extraction failed');
        setActiveDraft(json.data.draft);
        setDrafts((prev) => [json.data.draft, ...prev]);
        setPhotoFile(null);
      } else {
        if (!voiceText.trim()) throw new Error('Speak or type a Hindi/English production update first.');
        const json = await request('/v2/production/ai/extract', 'POST', { type: 'voice', transcript: voiceText.trim() });
        setActiveDraft(json.data.draft);
        setDrafts((prev) => [json.data.draft, ...prev]);
        setVoiceText('');
      }
      setNotice('AI Draft ready. Check highlighted yellow fields before confirming.');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function startHindiVoiceCapture() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setErr('Browser voice recognition not supported here — type Hindi/English note directly in the box below.');
      return;
    }
    const rec = new SR();
    rec.lang = 'hi-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const txt = ev.results?.[0]?.[0]?.transcript || '';
      setVoiceText((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  }

  async function confirmActiveDraft() {
    if (!activeDraft?.extractedRows?.length) return;
    setBusy(true);
    setErr('');
    try {
      const payloadEntries = activeDraft.extractedRows.map((row) => ({
        workOrderId: row.workOrderId,
        operationId: row.operationId || null,
        operationName: row.operationName || 'General Machining',
        machineId: row.machineId,
        operatorId: row.operatorId || null,
        date: row.date || new Date().toISOString().slice(0, 10),
        shift: row.shift || 'Day',
        inTime: row.inTime || '',
        outTime: row.outTime || '',
        goodQty: Number(row.goodQty || 0),
        rejectQty: Number(row.rejectQty || 0),
        scrapQty: Number(row.scrapQty || 0),
        reasonCode: row.reasonCode || 'none',
        source: activeDraft.type === 'voice' ? 'voice_ai' : 'photo_ai',
        requestId: newReqId(),
        supervisorOverride: false,
        autoTransferToNextSetup: autoTransfer,
      }));
      await request(`/v2/production/ai/drafts/${activeDraft._id}/confirm`, 'POST', { entries: payloadEntries });
      setNotice(`Confirmed & posted ${payloadEntries.length} row(s) through Fast Entry API.`);
      setActiveDraft(null);
      await loadAll();
      setTab('entry');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function runAsk(qStr = askQuestion) {
    if (!qStr.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const res = await request('/v2/production/ai/ask', 'POST', { question: qStr.trim() });
      setAskResult(res.data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="panel" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <span className="eyebrow">SHOPFLOOR PRODUCTION CONTROL v2</span>
          <h3>Fast Production Entry, Delay Risk &amp; AI Drafts</h3>
          <p className="muted">Mobile touch entry with duplicate protection, 7-day delay risk warnings, BOM shortage check, and verified AI drafts.</p>
        </div>
        <button type="button" className="small" onClick={() => loadAll()} disabled={busy}>
          <RefreshCw size={14} /> Refresh
        </button>
      </section>

      <div className="suite-tabs" role="tablist">
        <button type="button" className={tab === 'entry' ? 'active' : ''} onClick={() => setTab('entry')}>
          <Plus size={14} /> Fast Entry
        </button>
        <button type="button" className={tab === 'risk' ? 'active' : ''} onClick={() => setTab('risk')}>
          <Clock size={14} /> Delay &amp; Material Risk ({(dashboard.summary?.red || 0) + (dashboard.summary?.yellow || 0)} Alerts)
        </button>
        <button type="button" className={tab === 'ai' ? 'active' : ''} onClick={() => setTab('ai')}>
          <Camera size={14} /> Photo / Voice AI ({drafts.length})
        </button>
        <button type="button" className={tab === 'ask' ? 'active' : ''} onClick={() => setTab('ask')}>
          <Sparkles size={14} /> Ask Production
        </button>
      </div>

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}
      {notice && <div className="success-message banner" onClick={() => setNotice('')}>{notice} <span>×</span></div>}

      {/* F1: FAST MOBILE ENTRY */}
      {tab === 'entry' && (
        <>
          {isSupervisor && (
            <form className="panel form" onSubmit={saveFastEntry}>
              <div className="section-heading">
                <h3>Quick Production Entry (Mobile-First)</h3>
                <span className="pill">Remembers Last Machine &amp; Shift</span>
              </div>
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
                <label>
                  Work Order *
                  <select required value={workOrderId} onChange={(e) => handleSelectWO(e.target.value)} style={{ minHeight: 46 }}>
                    <option value="">Select work order</option>
                    {ctx.workOrders.map((w) => (
                      <option key={w._id} value={w._id}>
                        {w.number} &middot; {w.productId?.name || 'Part'} ({w.quantity} pcs)
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Operation / Setup *
                  {selectedWO?.operations?.length ? (
                    <select
                      value={operationName}
                      style={{ minHeight: 46 }}
                      onChange={(e) => {
                        const op = selectedWO.operations.find((x) => x.operationName === e.target.value);
                        setOperationName(e.target.value);
                        setOperationId(op?.operationId || '');
                        setOperationSeq(op?.sequence || 0);
                      }}
                    >
                      {selectedWO.operations.map((op) => (
                        <option key={op.operationName} value={op.operationName}>
                          {op.operationName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input value={operationName} onChange={(e) => setOperationName(e.target.value)} placeholder="e.g. Setup 1: Turning" required style={{ minHeight: 46 }} />
                  )}
                </label>

                <label>
                  Machine *
                  <select required value={machineId} onChange={(e) => setMachineId(e.target.value)} style={{ minHeight: 46 }}>
                    <option value="">Select machine</option>
                    {ctx.machines.map((m) => (
                      <option key={m._id} value={m._id}>
                        {m.code} &middot; {m.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Shift &amp; Date
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select value={shift} onChange={(e) => setShift(e.target.value)} style={{ minHeight: 46, flex: 1 }}>
                      {['Day', 'Night', 'A', 'B', 'C'].map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} style={{ minHeight: 46, flex: 1 }} />
                  </div>
                </label>

                <label>
                  Operator (auto-marks Attendance)
                  <select value={operatorId} onChange={(e) => setOperatorId(e.target.value)} style={{ minHeight: 46 }}>
                    <option value="">Select operator / employee</option>
                    {ctx.operators.map((o) => (
                      <option key={o._id} value={o._id}>
                        {o.name} ({o.employeeCode})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  In Time &amp; Out Time
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} style={{ minHeight: 46, flex: 1 }} title="Shift In Time" />
                    <input type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} style={{ minHeight: 46, flex: 1 }} title="Shift Out Time" />
                  </div>
                </label>

                <label>
                  Good / OK Qty *
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    placeholder="0"
                    value={goodQty}
                    onChange={(e) => setGoodQty(e.target.value)}
                    style={{ minHeight: 54, fontSize: 22, fontWeight: 700, color: '#047857' }}
                  />
                </label>

                <label>
                  Rejected Qty
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={rejectQty}
                    onChange={(e) => setRejectQty(e.target.value)}
                    style={{ minHeight: 54, fontSize: 22, fontWeight: 700, color: '#b91c1c' }}
                  />
                </label>

                <label>
                  Scrap Qty
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={scrapQty}
                    onChange={(e) => setScrapQty(e.target.value)}
                    style={{ minHeight: 54, fontSize: 22, fontWeight: 700, color: '#b45309' }}
                  />
                </label>

                <label>
                  Rejection Reason
                  <select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} style={{ minHeight: 54 }}>
                    {(ctx.rejectionReasons || []).map((r) => (
                      <option key={r.code} value={r.code}>{r.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 12px', fontSize: 13 }}>
                <input type="checkbox" style={{ width: 16, minHeight: 16 }} checked={autoTransfer} onChange={(e) => setAutoTransfer(e.target.checked)} />
                Auto-minus from this setup &amp; transfer OK qty directly to the next setup (e.g. 20 OK Setup 1 → Ready in Setup 2)
              </label>

              {canOverridePrompt && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 12px', color: '#b45309', fontWeight: 600 }}>
                  <input type="checkbox" checked={supervisorOverride} onChange={(e) => setSupervisorOverride(e.target.checked)} />
                  Supervisor Override: allow good qty exceeding previous operation output
                </label>
              )}

              <button type="submit" className="primary" disabled={busy} style={{ minHeight: 48, fontSize: 15 }}>
                <CheckCircle2 size={17} /> {busy ? 'Saving…' : 'Save Production Entry'}
              </button>
            </form>
          )}

          {selectedWO?.setupProgress?.length > 0 && (
            <section className="panel">
              <div className="section-heading">
                <h3>Live Setup Balance — {selectedWO.number} ({selectedWO.linkedBatchNumber || 'Linked Batch'})</h3>
                <span className="pill">Synced with Production Records &amp; Setup Operations</span>
              </div>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr><th>Setup</th><th className="num">Received</th><th className="num">Processed (−)</th><th className="num">Waiting</th><th className="num">OK</th><th className="num">Transferred</th><th className="num">Ready → Next</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {selectedWO.setupProgress.map((sp) => (
                      <tr key={String(sp.setupStepId)}>
                        <td><strong>Setup {sp.sequence + 1} · {sp.name}</strong></td>
                        <td className="num">{sp.receivedQuantity}</td>
                        <td className="num">{sp.processed}</td>
                        <td className="num"><strong>{sp.waiting}</strong></td>
                        <td className="num positive"><strong>{sp.ok}</strong></td>
                        <td className="num">{sp.transferredQuantity}</td>
                        <td className="num"><strong>{sp.transferable}</strong></td>
                        <td>
                          {sp.hasNext && sp.transferable > 0 && isSupervisor ? (
                            <button
                              type="button"
                              className="small primary"
                              disabled={busy}
                              onClick={() => handleSetupTransfer(selectedWO._id, sp.setupStepId, sp.transferable)}
                            >
                              Transfer {sp.transferable} OK → Setup {sp.sequence + 2}
                            </button>
                          ) : sp.hasNext ? '—' : <span className="pill">Final Setup</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="panel">
            <div className="section-heading">
              <h3>Recent Production Entries ({entries.length})</h3>
              {nextCursor && (
                <button type="button" className="small" disabled={busy} onClick={() => loadAll(nextCursor)}>
                  Load Older Entries
                </button>
              )}
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr><th>Date / Shift</th><th>Work Order</th><th>Operation</th><th>Machine</th><th className="num">Good</th><th className="num">Reject</th><th className="num">Scrap</th><th>Reason / Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {entries.map((row) => (
                    <tr key={row._id} style={row._optimistic ? { opacity: 0.65, background: '#f8fafc' } : undefined}>
                      <td>{row.date}<small style={{ display: 'block' }}>{row.shift}</small></td>
                      <td><strong>{row.workOrderId?.number || '—'}</strong></td>
                      <td>{row.operationName}</td>
                      <td>{row.machineId?.code || row.machineId?.name || '—'}</td>
                      <td className="num positive"><strong>{row.goodQty}</strong></td>
                      <td className="num danger">{row.rejectQty || 0}</td>
                      <td className="num">{row.scrapQty || 0}</td>
                      <td>
                        <span className="pill">{row._optimistic ? 'Saving…' : (row.reasonCode || 'none').replaceAll('_', ' ')}</span>
                        {row.source !== 'manual' && <small style={{ display: 'block' }}>{row.source}</small>}
                        {row.inTime && row.outTime && <small style={{ display: 'block' }}>{row.inTime}–{row.outTime}{row.attendanceSynced ? ' · ✓ Att.' : ''}</small>}
                        {row.autoTransferredQty > 0 && <small style={{ display: 'block', color: '#047857' }}>→ {row.autoTransferredQty} moved next setup</small>}
                      </td>
                      <td>
                        {!row._optimistic && isSupervisor && (
                          <button type="button" className="small" onClick={() => handleSoftDelete(row)} title="Soft Delete & Reverse Totals">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!entries.length && <tr><td colSpan="9" className="muted">No entries recorded yet. Submit the fast mobile form above to begin.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* F3 + F4 + F5: DELAY RISK & MATERIAL SHORTAGE DASHBOARD */}
      {tab === 'risk' && (
        <>
          <div className="metrics">
            <div className="metric" style={{ borderLeft: '4px solid #ef4444' }}><span>Red (Delayed)</span><strong className="num danger">{dashboard.summary?.red || 0}</strong></div>
            <div className="metric" style={{ borderLeft: '4px solid #f59e0b' }}><span>Yellow (Tight / Alert)</span><strong className="num" style={{ color: '#b45309' }}>{dashboard.summary?.yellow || 0}</strong></div>
            <div className="metric" style={{ borderLeft: '4px solid #10b981' }}><span>Green (On Track)</span><strong className="num positive">{dashboard.summary?.green || 0}</strong></div>
            <div className="metric"><span>Rejection Spikes (7d vs 30d)</span><strong className="num danger">{dashboard.rejectionSpikes?.length || 0}</strong></div>
          </div>

          {dashboard.rejectionSpikes?.length > 0 && (
            <section className="panel" style={{ borderColor: '#f59e0b', background: '#fffbeb' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#92400e' }}><ShieldAlert size={18} /> Abnormal Rejection Rate Spikes</h3>
              <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                {dashboard.rejectionSpikes.map((s, i) => (
                  <div key={i} style={{ fontSize: 13 }}><strong>&bull;</strong> {s.message}</div>
                ))}
              </div>
            </section>
          )}

          <div style={{ display: 'grid', gap: 12 }}>
            {(dashboard.orders || []).map((o) => {
              const st = RISK_STYLE[o.risk] || RISK_STYLE.unknown;
              return (
                <section key={o.workOrderId} className="panel" style={{ background: st.bg, borderColor: st.border }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                    <div>
                      <span className="pill" style={{ background: st.badgeBg, color: st.badgeText, fontWeight: 700 }}>{st.label}</span>
                      <h3 style={{ marginTop: 6 }}>{o.orderNumber} &middot; {o.product?.name || 'Manufactured Part'}</h3>
                      <p className="muted" style={{ fontSize: 13 }}>
                        Progress: <strong>{o.totalGoodQty || 0}</strong> / {o.plannedQty} pcs &middot; Expected Finish:{' '}
                        <strong>{o.expectedFinish ? String(o.expectedFinish).slice(0, 10) : 'Need more history'}</strong>
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <label style={{ fontSize: 12 }}>
                        Due Date
                        <input
                          type="date"
                          disabled={!isSupervisor}
                          value={o.dueDate ? String(o.dueDate).slice(0, 10) : ''}
                          onChange={(e) => updateDueDate(o.workOrderId, e.target.value)}
                        />
                      </label>
                      <button type="button" className="small" onClick={() => checkMaterialShortage(o.workOrderId)}>
                        <PackageCheck size={14} /> Material Check (F4)
                      </button>
                    </div>
                  </div>

                  {o.reasons?.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {o.reasons.map((r, i) => (
                        <span key={i} className="pill" style={{ background: '#ffffff', border: '1px solid #cbd5e1' }}>
                          <AlertTriangle size={12} /> {r}
                        </span>
                      ))}
                    </div>
                  )}

                  {o.flags?.length > 0 && (
                    <div style={{ marginTop: 8, fontSize: 12.5, color: '#991b1b' }}>
                      {o.flags.map((f, idx) => <div key={idx}><strong>Flag:</strong> {f.message}</div>)}
                    </div>
                  )}

                  {o.operations?.length > 0 && (
                    <div className="tablewrap" style={{ marginTop: 10 }}>
                      <table>
                        <thead><tr><th>Operation</th><th className="num">Good</th><th className="num">Reject</th><th className="num">7d Rate/Day</th><th className="num">Days Needed</th><th>Last Entry</th></tr></thead>
                        <tbody>
                          {o.operations.map((op, i) => (
                            <tr key={i}>
                              <td>{op.operationName}</td>
                              <td className="num positive">{op.goodQty}</td>
                              <td className="num danger">{op.rejectQty}</td>
                              <td className="num">{op.dailyRate || 0}</td>
                              <td className="num">{op.daysNeeded ?? 'N/A'}</td>
                              <td>{op.lastEntryDate || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {matCheck && (
            <section className="panel">
              <div className="section-heading">
                <h3>BOM Material Shortage Check — {matCheck.workOrder?.number} (Read-Only from Stores)</h3>
                <button type="button" className="small" onClick={() => setMatCheck(null)}>Close</button>
              </div>
              {!matCheck.hasBom ? (
                <p className="muted">No Manufacturing BOM is attached to this work order yet.</p>
              ) : (
                <>
                  <div className="tablewrap">
                    <table>
                      <thead><tr><th>Material</th><th className="num">BOM / Unit</th><th className="num">Required ({matCheck.shortage?.remainingQty} rem)</th><th className="num">Store Stock</th><th className="num">In WIP</th><th className="num">Short Qty</th></tr></thead>
                      <tbody>
                        {(matCheck.shortage?.lines || []).map((l) => (
                          <tr key={l.productId} className={l.isShort ? 'tool-row-critical' : ''}>
                            <td><strong>{l.productName}</strong> <small>{l.sku}</small></td>
                            <td className="num">{l.bomQtyPerUnit} {l.unit} (+{l.wastagePercent}%)</td>
                            <td className="num">{l.required} {l.unit}</td>
                            <td className="num">{l.stockAvailable}</td>
                            <td className="num">{l.alreadyIssuedWip}</td>
                            <td className={`num ${l.isShort ? 'danger' : 'positive'}`}><strong>{l.short} {l.unit}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {matCheck.consumptionAlerts?.length > 0 && (
                    <div className="error banner" style={{ marginTop: 12 }}>
                      {matCheck.consumptionAlerts.map((a, i) => <div key={i}>{a.message}</div>)}
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}

      {/* F2: PHOTO & VOICE AI DRAFTS */}
      {tab === 'ai' && (
        <>
          <div className="columns">
            <section className="panel form">
              <h3>Upload Handwritten Sheet Photo</h3>
              <p className="muted">Auto-compressed under 1600px before upload. Unclear numbers are highlighted for manual check.</p>
              <input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} />
              <button type="button" className="primary" disabled={busy} onClick={() => extractAI('photo')}>
                <Camera size={15} /> Extract Handwritten Rows
              </button>
            </section>

            <section className="panel form">
              <h3>Voice / Hindi Regional Note</h3>
              <p className="muted">Speak Hindi/English or type e.g. &ldquo;Aaj CNC-01 par Flange 95 good, 3 reject finish problem&rdquo;</p>
              <textarea rows="3" value={voiceText} onChange={(e) => setVoiceText(e.target.value)} placeholder="Speak or type production output..." />
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`sp-voice-btn ${listening ? 'listening' : ''}`}
                  style={{ minHeight: 38, color: '#0f172a', background: listening ? undefined : '#eff6ff', borderColor: listening ? undefined : '#93c5fd' }}
                  onClick={startHindiVoiceCapture}
                  disabled={listening}
                >
                  <Mic size={16} strokeWidth={2.3} color={listening ? '#fff' : '#2563eb'} /> {listening ? 'Listening…' : 'Speak (Hindi / EN)'}
                </button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => extractAI('voice')}>
                  <Send size={15} /> Parse Voice Draft
                </button>
              </div>
            </section>
          </div>

          {activeDraft && (
            <section className="panel">
              <div className="section-heading">
                <h3>Draft Verification ({activeDraft.type.toUpperCase()}) &middot; Yellow = Review Required</h3>
                <button type="button" className="primary" disabled={busy} onClick={confirmActiveDraft}>
                  <CheckCircle2 size={15} /> Confirm &amp; Post to Fast Entry
                </button>
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Work Order</th><th>Operation</th><th>Machine</th><th>Good</th><th>Reject</th><th>Scrap</th><th>Reason</th></tr></thead>
                  <tbody>
                    {(activeDraft.extractedRows || []).map((row, idx) => {
                      const unclear = new Set(row.unclearFields || []);
                      const hl = (f) => (unclear.has(f) ? { border: '2px solid #f59e0b', background: '#fffbeb' } : undefined);
                      const updateRow = (patch) =>
                        setActiveDraft((prev) => ({
                          ...prev,
                          extractedRows: prev.extractedRows.map((x, j) => (j === idx ? { ...x, ...patch } : x)),
                        }));
                      return (
                        <tr key={idx}>
                          <td>
                            <select style={hl('workOrderId')} value={row.workOrderId} onChange={(e) => updateRow({ workOrderId: e.target.value })}>
                              <option value="">{row.rawWorkOrder ? `Select (${row.rawWorkOrder})` : 'Select WO'}</option>
                              {ctx.workOrders.map((w) => <option key={w._id} value={w._id}>{w.number}</option>)}
                            </select>
                          </td>
                          <td><input value={row.operationName} onChange={(e) => updateRow({ operationName: e.target.value })} /></td>
                          <td>
                            <select style={hl('machineId')} value={row.machineId} onChange={(e) => updateRow({ machineId: e.target.value })}>
                              <option value="">{row.rawMachine ? `Select (${row.rawMachine})` : 'Select Machine'}</option>
                              {ctx.machines.map((m) => <option key={m._id} value={m._id}>{m.code} &middot; {m.name}</option>)}
                            </select>
                          </td>
                          <td><input type="number" min="0" style={{ width: 90, ...hl('goodQty') }} value={row.goodQty} onChange={(e) => updateRow({ goodQty: e.target.value })} /></td>
                          <td><input type="number" min="0" style={{ width: 80, ...hl('rejectQty') }} value={row.rejectQty} onChange={(e) => updateRow({ rejectQty: e.target.value })} /></td>
                          <td><input type="number" min="0" style={{ width: 80, ...hl('scrapQty') }} value={row.scrapQty} onChange={(e) => updateRow({ scrapQty: e.target.value })} /></td>
                          <td>
                            <select value={row.reasonCode || 'none'} onChange={(e) => updateRow({ reasonCode: e.target.value })}>
                              {(ctx.rejectionReasons || []).map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* F6: ASK PRODUCTION (FIXED SAFE QUERIES) */}
      {tab === 'ask' && (
        <section className="panel">
          <h3>Ask Production (Safe Read-Only Shopfloor Queries)</h3>
          <p className="muted" style={{ marginBottom: 10 }}>
            Ask in English or Hindi/Hinglish. Mapped strictly to fixed read-only production metrics — AI never executes arbitrary queries or writes.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {[
              'Aaj machine 1 ka output kitna hai?',
              'Which work orders are delayed?',
              'Machine wise rejection rate last 7 days',
              'Show material shortages for open orders',
              'Any abnormal material consumption?',
              'Today shift output summary',
            ].map((q) => (
              <button key={q} type="button" className="small" onClick={() => { setAskQuestion(q); runAsk(q); }}>
                {q}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              style={{ flex: 1 }}
              value={askQuestion}
              onChange={(e) => setAskQuestion(e.target.value)}
              placeholder="e.g. Aaj machine CNC-01 ka output kitna hai?"
              onKeyDown={(e) => e.key === 'Enter' && runAsk()}
            />
            <button type="button" className="sp-ask-submit" style={{ minHeight: 40 }} disabled={busy} onClick={() => runAsk()}>
              <Sparkles size={15} /> Ask AI
            </button>
          </div>

          {askResult && (
            <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
              <div className="success-message" style={{ padding: '10px 14px', borderRadius: 10 }}>
                <strong>Answer ({askResult.intent.replaceAll('_', ' ')}):</strong> {askResult.answer}
              </div>
              {askResult.rows?.length > 0 && (
                <div className="tablewrap">
                  <table>
                    <thead>
                      <tr>{Object.keys(askResult.rows[0]).map((k) => <th key={k}>{k}</th>)}</tr>
                    </thead>
                    <tbody>
                      {askResult.rows.map((r, i) => (
                        <tr key={i}>{Object.values(r).map((v, j) => <td key={j}>{String(v ?? '—')}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
