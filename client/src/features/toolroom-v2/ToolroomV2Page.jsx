import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Wrench } from 'lucide-react';

export default function ToolroomV2Page({ request }) {
  const [tools, setTools] = useState([]);
  const [products, setProducts] = useState([]);
  const [machines, setMachines] = useState([]);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('die');
  const [cavities, setCavities] = useState('1');
  const [serviceLimit, setServiceLimit] = useState('10000');
  const [operationName, setOperationName] = useState('');
  const [productId, setProductId] = useState('');
  const [issueMap, setIssueMap] = useState({});

  const loadAll = async () => {
    try {
      setErr('');
      const [tRes, pRes, mRes] = await Promise.all([
        request('/v2/toolroom/tools'),
        request('/products'),
        request('/machines'),
      ]);
      setTools(tRes?.data?.tools || []);
      setProducts(pRes?.items || pRes?.products || []);
      setMachines(mRes?.items || mRes?.machines || []);
    } catch (e) {
      setErr(e.message || 'Failed to load Toolroom v2');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const registerTool = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await request('/v2/toolroom/tools', 'POST', {
        code,
        name,
        type,
        cavities: Number(cavities || 1),
        serviceLimit: Number(serviceLimit || 10000),
        operationName,
        productIds: productId ? [productId] : [],
      });
      setNotice(`Registered die/tool ${code}`);
      setCode('');
      setName('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const issueTool = async (id) => {
    const machineId = issueMap[id];
    if (!machineId) return setErr('Select a machine first');
    setBusy(true);
    try {
      await request(`/v2/toolroom/tools/${id}/issue`, 'POST', { issuedTo: 'Shopfloor Line', machineId });
      setNotice('Tool issued to machine');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const returnTool = async (id) => {
    setBusy(true);
    try {
      await request(`/v2/toolroom/tools/${id}/return`, 'POST', { condition: 'good' });
      setNotice('Tool returned to Toolroom');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const serviceTool = async (id) => {
    setBusy(true);
    try {
      await request('/v2/toolroom/services', 'POST', {
        toolId: id,
        serviceType: 'pm_service',
        problem: 'Scheduled stroke maintenance',
        action: 'Sharpening & pin check',
        closeImmediately: true,
      });
      setNotice('Tool serviced & stroke counter reset');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const dueCount = tools.filter((t) => t.nextAlert !== 'ok').length;

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div className="sp-v2-head">
          <div className="sp-icon-badge" style={{ background: '#f5f3ff', color: '#7c3aed' }}>
            <Wrench size={21} strokeWidth={2.2} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>Dies, Moulds &amp; Stroke Control v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              Auto-counts strokes directly from Production v2 entries, triggers 80%/100% service warnings &amp; logs sharpening
            </p>
          </div>
        </div>
        <button className="btn btn-sm" onClick={loadAll} disabled={busy}><RefreshCw size={14} /> Refresh</button>
      </div>

      {dueCount > 0 && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: 10, borderRadius: 10, marginBottom: 12 }}>
          <AlertTriangle size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          <strong>{dueCount} Die/Mould(s) approaching or past service limit!</strong> Schedule sharpening before next run.
        </div>
      )}

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}
      {notice && <div className="alert alert-success" style={{ marginBottom: 10 }}>{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
        <form className="card" onSubmit={registerTool} style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Register Die / Mould / Fixture</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <div>
              <label className="field-label">Tool Code *</label>
              <input className="input" value={code} onChange={(e) => setCode(e.target.value)} required placeholder="DIE-402" />
            </div>
            <div>
              <label className="field-label">Type</label>
              <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="die">Die</option>
                <option value="mould">Mould</option>
                <option value="jig">Jig</option>
                <option value="fixture">Fixture</option>
                <option value="insert_holder">Insert Holder</option>
              </select>
            </div>
          </div>
          <label className="field-label">Name *</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Bracket Blanking Progressive Die" style={{ marginBottom: 8 }} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <div>
              <label className="field-label">Cavities</label>
              <input type="number" className="input" min="1" value={cavities} onChange={(e) => setCavities(e.target.value)} />
            </div>
            <div>
              <label className="field-label">Service Limit (Strokes)</label>
              <input type="number" className="input" min="100" value={serviceLimit} onChange={(e) => setServiceLimit(e.target.value)} />
            </div>
          </div>
          <label className="field-label">Link Product (Auto-counts strokes on Production v2)</label>
          <select className="input" value={productId} onChange={(e) => setProductId(e.target.value)} style={{ marginBottom: 8 }}>
            <option value="">-- Optional Product Link --</option>
            {products.map((p) => <option key={p._id} value={p._id}>{p.name} ({p.sku})</option>)}
          </select>
          <label className="field-label">Operation Name Match (Optional)</label>
          <input className="input" value={operationName} onChange={(e) => setOperationName(e.target.value)} placeholder="e.g. Blanking" style={{ marginBottom: 10 }} />
          <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%' }}>Save Die / Tool</button>
        </form>

        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Registered Dies &amp; Stroke Counters ({tools.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {tools.map((t) => {
              const pct = Math.min(100, Math.round((t.strokesSinceService / Math.max(1, t.serviceLimit)) * 100));
              return (
                <div key={t._id} style={{ padding: 10, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong>{t.code} · {t.name}</strong>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: t.nextAlert === 'overdue_100' ? '#fee2e2' : t.nextAlert === 'warning_80' ? '#fef3c7' : '#dcfce7', color: t.nextAlert === 'overdue_100' ? '#991b1b' : t.nextAlert === 'warning_80' ? '#92400e' : '#166534' }}>
                      {t.status.toUpperCase()} · {pct}%
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>
                    Strokes since service: <strong>{t.strokesSinceService}</strong> / {t.serviceLimit} | Total lifetime: {t.totalStrokes}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {t.status === 'available' && (
                      <>
                        <select className="input" style={{ width: 170 }} value={issueMap[t._id] || ''} onChange={(e) => setIssueMap((p) => ({ ...p, [t._id]: e.target.value }))}>
                          <option value="">Pick Machine...</option>
                          {machines.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
                        </select>
                        <button className="btn btn-sm" onClick={() => issueTool(t._id)}>Issue</button>
                      </>
                    )}
                    {t.status === 'issued' && <button className="btn btn-sm" onClick={() => returnTool(t._id)}>Return</button>}
                    <button className="btn btn-sm btn-primary" onClick={() => serviceTool(t._id)}>
                      <CheckCircle2 size={13} /> Log Service &amp; Reset
                    </button>
                  </div>
                </div>
              );
            })}
            {!tools.length && <div style={{ fontSize: 13, color: '#64748b' }}>No dies/moulds registered yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
