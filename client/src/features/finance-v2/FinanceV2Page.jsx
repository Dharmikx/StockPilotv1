import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Landmark, RefreshCw, ShieldCheck } from 'lucide-react';
import { API_BASE } from '../../lib/api.js';

export default function FinanceV2Page({ request }) {
  const [tab, setTab] = useState('threeway');
  const [matches, setMatches] = useState([]);
  const [msme, setMsme] = useState({ profiles: [], alerts: [] });
  const [cashflow, setCashflow] = useState({ expectedInflow: 0, expectedOutflow: 0, netProjected: 0, horizonDays: 30 });
  const [gstr2b, setGstr2b] = useState([]);
  const [bankJobs, setBankJobs] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // 3-Way Match Check form
  const [poQty, setPoQty] = useState('100');
  const [recQty, setRecQty] = useState('100');
  const [billQty, setBillQty] = useState('100');
  const [poAmt, setPoAmt] = useState('50000');
  const [billAmt, setBillAmt] = useState('50000');

  // Bank import quick paste
  const [bankLedgerId, setBankLedgerId] = useState('');
  const [openBal, setOpenBal] = useState('100000');
  const [closeBal, setCloseBal] = useState('115000');
  const [bankCsv, setBankCsv] = useState('2026-12-20,NEFT Client Receipt,0,15000');

  // GSTR-2B quick JSON/CSV line check
  const [gstrInv, setGstrInv] = useState('');
  const [gstrTax, setGstrTax] = useState('1800');

  // MSME supplier profile
  const [msmeSupId, setMsmeSupId] = useState('');
  const [msmeCat, setMsmeCat] = useState('micro');
  const [msmeDays, setMsmeDays] = useState('15');

  const loadAll = async () => {
    try {
      setErr('');
      const [mRes, msRes, cfRes, gRes, bRes, lRes, supRes] = await Promise.all([
        request('/v2/finance/three-way-match'),
        request('/v2/finance/msme-tracker'),
        request('/v2/finance/cashflow-forecast?days=30'),
        request('/v2/finance/gstr2b'),
        request('/v2/finance/bank-imports'),
        request('/finance/ledgers'),
        request('/suppliers'),
      ]);
      setMatches(mRes?.data || []);
      setMsme(msRes?.data || { profiles: [], alerts: [] });
      setCashflow(cfRes?.data || { expectedInflow: 0, expectedOutflow: 0, netProjected: 0 });
      setGstr2b(gRes?.data || []);
      setBankJobs(bRes?.data || []);
      const lList = lRes?.items || lRes?.ledgers || [];
      setLedgers(lList);
      if (!bankLedgerId && lList[0]?._id) setBankLedgerId(lList[0]._id);
      const sList = supRes?.items || supRes?.suppliers || [];
      setSuppliers(sList);
      if (!msmeSupId && sList[0]?._id) setMsmeSupId(sList[0]._id);
    } catch (e) {
      setErr(e.message || 'Failed to load Finance v2');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const checkThreeWay = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const res = await request('/v2/finance/three-way-match/check', 'POST', {
        poQty: Number(poQty),
        receivedQty: Number(recQty),
        billedQty: Number(billQty),
        poAmount: Number(poAmt),
        billedAmount: Number(billAmt),
      });
      setNotice(`3-Way Match Result: ${res?.data?.status?.toUpperCase()}`);
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const importBank = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const rows = bankCsv
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line) => {
          const [date, narration, debit, credit] = line.split(',');
          return { date: date?.trim(), narration: narration?.trim(), debit: Number(debit || 0), credit: Number(credit || 0) };
        });
      const res = await request('/v2/finance/bank-imports', 'POST', {
        filename: `stmt-${Date.now()}.csv`,
        bankLedgerId,
        openingBalance: Number(openBal),
        closingBalance: Number(closeBal),
        rows,
      });
      setNotice(res?.data?.balanceMatches ? 'Statement imported & paise balance matched!' : 'Imported, but closing balance does not match sum of rows.');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const reconcile2B = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request('/v2/finance/gstr2b/reconcile', 'POST', {
        period: new Date().toISOString().slice(0, 7),
        rows: [{ invoiceNo: gstrInv, taxAmount: Number(gstrTax || 0) }],
      });
      setNotice('GSTR-2B reconciled against ERP Purchase Vouchers');
      setGstrInv('');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const saveMsme = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request('/v2/finance/msme-profiles', 'POST', {
        supplierId: msmeSupId,
        msmeCategory: msmeCat,
        agreedDays: Number(msmeDays || 15),
      });
      setNotice('MSME profile saved');
      await loadAll();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const downloadTallyXml = async () => {
    try {
      const token = localStorage.getItem('token');
      const r = await fetch(`${API_BASE}/v2/finance/tally-xml`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      const txt = await r.text();
      const blob = new Blob([txt], { type: 'application/xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stockpilot-tally-${new Date().toISOString().slice(0, 10)}.xml`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (ex) {
      setErr(ex.message);
    }
  };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div className="sp-v2-head">
          <div className="sp-icon-badge" style={{ background: '#ecfdf5', color: '#059669' }}>
            <Landmark size={21} strokeWidth={2.2} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>Finance Automation &amp; Controls v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              PO-GRN-Bill 3-Way Match, Paise-Exact Bank Import, GSTR-2B ITC Reconciler, MSME 45d 43B(h) &amp; Tally XML
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm" onClick={downloadTallyXml}><Download size={14} /> Export Tally XML</button>
          <button className="btn btn-sm" onClick={loadAll} disabled={busy}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 14 }}>
        <div className="card" style={{ padding: 12 }}><div style={{ fontSize: 12, color: '#64748b' }}>30d Expected Inflow</div><strong style={{ fontSize: 18, color: '#16a34a' }}>INR {(cashflow.expectedInflow || 0).toLocaleString('en-IN')}</strong></div>
        <div className="card" style={{ padding: 12 }}><div style={{ fontSize: 12, color: '#64748b' }}>30d Expected Outflow</div><strong style={{ fontSize: 18, color: '#dc2626' }}>INR {(cashflow.expectedOutflow || 0).toLocaleString('en-IN')}</strong></div>
        <div className="card" style={{ padding: 12 }}><div style={{ fontSize: 12, color: '#64748b' }}>Net Projected Cash</div><strong style={{ fontSize: 18 }}>INR {(cashflow.netProjected || 0).toLocaleString('en-IN')}</strong></div>
      </div>

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}
      {notice && <div className="alert alert-success" style={{ marginBottom: 10 }}>{notice}</div>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {[
          ['threeway', `3-Way Match (${matches.length})`],
          ['bank', `Bank Statement Import (${bankJobs.length})`],
          ['gstr2b', `GSTR-2B ITC (${gstr2b.length})`],
          ['msme', `MSME 45d Due (${msme.alerts?.length || 0})`],
        ].map(([k, lbl]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{lbl}</button>
        ))}
      </div>

      {tab === 'threeway' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={checkThreeWay} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><ShieldCheck size={17} /> Check PO vs GRN vs Bill</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
              <div><label className="field-label">PO Qty</label><input type="number" className="input" value={poQty} onChange={(e) => setPoQty(e.target.value)} /></div>
              <div><label className="field-label">Received</label><input type="number" className="input" value={recQty} onChange={(e) => setRecQty(e.target.value)} /></div>
              <div><label className="field-label">Billed Qty</label><input type="number" className="input" value={billQty} onChange={(e) => setBillQty(e.target.value)} /></div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div><label className="field-label">PO Amount (INR)</label><input type="number" className="input" value={poAmt} onChange={(e) => setPoAmt(e.target.value)} /></div>
              <div><label className="field-label">Billed Amount (INR)</label><input type="number" className="input" value={billAmt} onChange={(e) => setBillAmt(e.target.value)} /></div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>Run 3-Way Match</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Match Results</h3>
            {matches.map((m) => (
              <div key={m._id} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between' }}>
                <div>
                  <strong>{m.status.toUpperCase()}</strong> · PO ₹{(m.poAmountPaise / 100).toLocaleString('en-IN')} / Bill ₹{(m.billedAmountPaise / 100).toLocaleString('en-IN')}
                  {m.differences?.length > 0 && <div style={{ fontSize: 12, color: '#dc2626' }}>{m.differences.join('; ')}</div>}
                </div>
                {m.status === 'matched' ? <CheckCircle2 size={16} color="#16a34a" /> : <AlertTriangle size={16} color="#dc2626" />}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'bank' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={importBank} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Bank CSV Check (Paise-Exact)</h3>
            <label className="field-label">Bank Ledger</label>
            <select className="input" value={bankLedgerId} onChange={(e) => setBankLedgerId(e.target.value)} style={{ marginBottom: 8 }}>
              {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
              <div><label className="field-label">Opening (INR)</label><input type="number" className="input" value={openBal} onChange={(e) => setOpenBal(e.target.value)} /></div>
              <div><label className="field-label">Closing (INR)</label><input type="number" className="input" value={closeBal} onChange={(e) => setCloseBal(e.target.value)} /></div>
            </div>
            <label className="field-label">Rows (date,narration,debit,credit)</label>
            <textarea className="input" rows={3} value={bankCsv} onChange={(e) => setBankCsv(e.target.value)} style={{ marginBottom: 10 }} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Validate & Stage Import</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Import Jobs</h3>
            {bankJobs.map((j) => (
              <div key={j._id} style={{ padding: 8, borderBottom: '1px solid #e2e8f0' }}>
                <strong>{j.filename}</strong> · {j.rows?.length || 0} rows ·{' '}
                <span style={{ color: j.balanceMatches ? '#16a34a' : '#dc2626', fontWeight: 700 }}>
                  {j.balanceMatches ? 'BALANCED' : 'MISMATCH'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'gstr2b' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={reconcile2B} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}><FileSpreadsheet size={17} /> GSTR-2B Quick Match</h3>
            <label className="field-label">Supplier Invoice No *</label>
            <input className="input" value={gstrInv} onChange={(e) => setGstrInv(e.target.value)} required placeholder="INV-2026-88" style={{ marginBottom: 8 }} />
            <label className="field-label">2B ITC Tax Amount (INR)</label>
            <input type="number" className="input" value={gstrTax} onChange={(e) => setGstrTax(e.target.value)} style={{ marginBottom: 10 }} />
            <button type="submit" className="btn btn-primary" disabled={busy}>Match Against Purchase Books</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>GSTR-2B Reconciliation</h3>
            {gstr2b.map((r) => (
              <div key={r._id} style={{ padding: 6, borderBottom: '1px solid #e2e8f0', fontSize: 13 }}>
                <strong>{r.invoiceNo}</strong> · {r.matchStatus} — <span style={{ color: '#64748b' }}>{r.note}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'msme' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <form className="card" onSubmit={saveMsme} style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Tag MSME Supplier (43B(h))</h3>
            <label className="field-label">Supplier</label>
            <select className="input" value={msmeSupId} onChange={(e) => setMsmeSupId(e.target.value)} style={{ marginBottom: 8 }}>
              {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div>
                <label className="field-label">Category</label>
                <select className="input" value={msmeCat} onChange={(e) => setMsmeCat(e.target.value)}>
                  <option value="micro">Micro (15-45d)</option>
                  <option value="small">Small (15-45d)</option>
                  <option value="medium">Medium</option>
                </select>
              </div>
              <div>
                <label className="field-label">Agreed Days (Max 45)</label>
                <input type="number" max="45" className="input" value={msmeDays} onChange={(e) => setMsmeDays(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>Save MSME Tag</button>
          </form>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>MSME Due Tracker</h3>
            {(msme.alerts || []).map((a) => (
              <div key={a.voucherId} style={{ padding: 8, borderBottom: '1px solid #e2e8f0', color: a.overdue ? '#dc2626' : '#0f172a' }}>
                <strong>{a.supplierName}</strong> ({a.voucherNumber}) — Due: {a.dueDate} ({a.overdue ? `${Math.abs(a.daysLeft)}d OVERDUE` : `${a.daysLeft}d left`})
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
