import React, { useEffect, useState } from 'react';
import { Boxes, CheckCircle2, Lock, RefreshCw, ShieldCheck } from 'lucide-react';

const newReqId = () => `sv2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function StoresV2Page({ request }) {
  const [tab, setTab] = useState('summary');
  const [summary, setSummary] = useState({ items: [], holdsCount: 0, belowReorderCount: 0, slowOrDeadCount: 0 });
  const [holds, setHolds] = useState([]);
  const [counts, setCounts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [holdProd, setHoldProd] = useState('');
  const [holdWh, setHoldWh] = useState('');
  const [holdLot, setHoldLot] = useState('');
  const [holdQty, setHoldQty] = useState('10');

  const [countWh, setCountWh] = useState('');
  const [countProd, setCountProd] = useState('');
  const [countQty, setCountQty] = useState('0');

  const loadAll = async () => {
    try {
      setErr('');
      const [sRes, hRes, cRes, wRes] = await Promise.all([
        request('/v2/stores/summary'),
        request('/v2/stores/holds'),
        request('/v2/stores/counts'),
        request('/warehouses'),
      ]);
      const items = sRes?.data?.items || [];
      setSummary(sRes?.data || { items: [] });
      setHolds(hRes?.data || []);
      setCounts(cRes?.data || []);
      const whList = wRes?.items || wRes?.warehouses || [];
      setWarehouses(whList);
      if (!holdWh && whList[0]?._id) {
        setHoldWh(whList[0]._id);
        setCountWh(whList[0]._id);
      }
      if (!holdProd && items[0]?.productId) {
        setHoldProd(items[0].productId);
        setCountProd(items[0].productId);
      }
    } catch (e) {
      setErr(e.message || 'Failed to load Stores v2');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const createHold = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await request('/v2/stores/holds', 'POST', {
        productId: holdProd,
        warehouseId: holdWh,
        lotNo: holdLot,
        qty: Number(holdQty),
        requestId: newReqId(),
      });
      setNotice('Material received into Stock under IQC Hold');
      setHoldLot('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const releaseHold = async (id, action) => {
    setBusy(true);
    try {
      await request(`/v2/stores/holds/${id}/release`, 'PATCH', { action });
      setNotice(`Lot hold ${action}d`);
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const createCount = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request('/v2/stores/counts', 'POST', {
        warehouseId: countWh,
        lines: [{ productId: countProd, countedQty: Number(countQty) }],
      });
      setNotice('Stock count draft saved');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const approveCount = async (id) => {
    setBusy(true);
    try {
      await request(`/v2/stores/counts/${id}/approve`, 'POST', {});
      setNotice('Variance approved & posted to Stock ledger via moveStock');
      await loadAll();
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
          <div className="sp-icon-badge" style={{ background: '#e0f2fe', color: '#0284c7' }}>
            <Boxes size={21} strokeWidth={2.2} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>Stores &amp; Warehouse Control v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              Available vs IQC-held stock, ABC &amp; 90/180d Slow/Dead analysis, and Mobile Stock Counts
            </p>
          </div>
        </div>
        <button className="btn btn-sm" onClick={loadAll} disabled={busy}><RefreshCw size={14} /> Refresh</button>
      </div>

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}
      {notice && <div className="alert alert-success" style={{ marginBottom: 10 }}>{notice}</div>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {[
          ['summary', `Stock & ABC (${summary.items?.length || 0})`],
          ['holds', `IQC Holds (${summary.holdsCount || 0})`],
          ['counts', `Cycle Counts (${counts.length})`],
        ].map(([k, lbl]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'summary' && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
            <span className="badge">Below Reorder: <strong>{summary.belowReorderCount || 0}</strong></span>
            <span className="badge">Slow / Dead (90d+): <strong>{summary.slowOrDeadCount || 0}</strong></span>
            <span className="badge">Active IQC Holds: <strong>{summary.holdsCount || 0}</strong></span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr><th>Item</th><th>On Hand</th><th>Held (QC)</th><th>Available</th><th>Reorder Pt</th><th>ABC</th><th>Movement</th></tr>
              </thead>
              <tbody>
                {(summary.items || []).slice(0, 60).map((it) => (
                  <tr key={it.productId} style={it.belowReorder ? { background: '#fef2f2' } : {}}>
                    <td><strong>{it.name}</strong> <span style={{ fontSize: 12, color: '#64748b' }}>{it.sku}</span></td>
                    <td>{it.onHand} {it.unit}</td>
                    <td>{it.heldQty}</td>
                    <td><strong>{it.available}</strong></td>
                    <td>{it.reorderPoint}</td>
                    <td><strong>Class {it.abcClass}</strong></td>
                    <td>{it.movementClass}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'holds' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={createHold} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><Lock size={17} /> Receive Under IQC Hold</h3>
            <label className="field-label">Product</label>
            <select className="input" value={holdProd} onChange={(e) => setHoldProd(e.target.value)} style={{ marginBottom: 8 }}>
              {(summary.items || []).map((i) => <option key={i.productId} value={i.productId}>{i.name}</option>)}
            </select>
            <label className="field-label">Warehouse</label>
            <select className="input" value={holdWh} onChange={(e) => setHoldWh(e.target.value)} style={{ marginBottom: 8 }}>
              {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div><label className="field-label">Lot No *</label><input className="input" value={holdLot} onChange={(e) => setHoldLot(e.target.value)} required /></div>
              <div><label className="field-label">Qty *</label><input type="number" className="input" value={holdQty} onChange={(e) => setHoldQty(e.target.value)} required /></div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>Receive & Hold for QC</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Lot Holds</h3>
            {holds.map((h) => (
              <div key={h._id} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{h.lotNo}</strong> · {h.productId?.name} ({h.qty})
                  <div style={{ fontSize: 12, color: '#64748b' }}>{h.holdStatus.toUpperCase()}</div>
                </div>
                {h.holdStatus === 'on_hold' && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-sm btn-primary" onClick={() => releaseHold(h._id, 'release')}><ShieldCheck size={13} /> Release</button>
                    <button className="btn btn-sm" onClick={() => releaseHold(h._id, 'reject')}>Reject</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'counts' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={createCount} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Mobile Cycle Count</h3>
            <label className="field-label">Warehouse</label>
            <select className="input" value={countWh} onChange={(e) => setCountWh(e.target.value)} style={{ marginBottom: 8 }}>
              {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
            </select>
            <label className="field-label">Product</label>
            <select className="input" value={countProd} onChange={(e) => setCountProd(e.target.value)} style={{ marginBottom: 8 }}>
              {(summary.items || []).map((i) => <option key={i.productId} value={i.productId}>{i.name}</option>)}
            </select>
            <label className="field-label">Physical Counted Qty</label>
            <input type="number" className="input" value={countQty} onChange={(e) => setCountQty(e.target.value)} style={{ marginBottom: 10 }} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Submit Count Draft</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Counts & Variances</h3>
            {counts.map((c) => (
              <div key={c._id} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{c.countNo}</strong> ({c.warehouseId?.name})
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    {c.lines?.map((l) => `${l.productName}: sys ${l.systemQty} / cnt ${l.countedQty} (Δ ${l.variance})`).join('; ')}
                  </div>
                </div>
                {c.status === 'draft' ? (
                  <button className="btn btn-sm btn-primary" onClick={() => approveCount(c._id)}><CheckCircle2 size={13} /> Approve</button>
                ) : (
                  <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 700 }}>APPROVED</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
