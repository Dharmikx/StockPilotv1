import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Factory,
  IndianRupee,
  Layers,
  PackageCheck,
  RefreshCw,
  Save,
  TrendingUp,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function Order360Panel({ request }) {
  const [orders, setOrders] = useState([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [report, setReport] = useState(null);
  const [subTab, setSubTab] = useState('overview');
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // Cost override fields
  const [electricityCost, setElectricityCost] = useState('0');
  const [jobWorkCost, setJobWorkCost] = useState('0');
  const [packingCost, setPackingCost] = useState('0');
  const [otherOverheads, setOtherOverheads] = useState('0');
  const [scrapRecoveryValue, setScrapRecoveryValue] = useState('0');
  const [customerAckNote, setCustomerAckNote] = useState('');

  const loadOrders = async () => {
    try {
      setErr('');
      const res = await request('/v2/owner/orders');
      const list = res?.data?.orders || [];
      setOrders(list);
      if (!selectedKey && list[0]) {
        const key = `${list[0].orderType}:${list[0]._id}`;
        setSelectedKey(key);
        await loadTrace(list[0].orderType, list[0]._id);
      }
    } catch (e) {
      setErr(e.message || 'Failed to load orders');
    }
  };

  const loadTrace = async (orderType, id) => {
    if (!orderType || !id) return;
    setBusy(true);
    setErr('');
    try {
      const res = await request(`/v2/owner/orders/${orderType}/${id}/trace360`);
      const rep = res?.data || null;
      setReport(rep);
      const cfg = rep?.costConfig || {};
      setElectricityCost(String(cfg.electricityCost ?? rep?.costing?.electricityCost ?? 0));
      setJobWorkCost(String(cfg.jobWorkCost ?? rep?.costing?.jobWorkCost ?? 0));
      setPackingCost(String(cfg.packingCost ?? rep?.costing?.packingCost ?? 0));
      setOtherOverheads(String(cfg.otherOverheads ?? rep?.costing?.otherOverheads ?? 0));
      setScrapRecoveryValue(String(cfg.scrapRecoveryValue ?? rep?.costing?.scrapRecoveryValue ?? 0));
      setCustomerAckNote(cfg.customerAckNote || rep?.dispatchAndDelivery?.customerAckNote || '');
    } catch (e) {
      setErr(e.message || 'Failed to load Order 360 report');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const onSelectOrder = async (val) => {
    setSelectedKey(val);
    const [orderType, id] = val.split(':');
    await loadTrace(orderType, id);
  };

  const saveCosting = async (e) => {
    e.preventDefault();
    if (!selectedKey) return;
    const [orderType, id] = selectedKey.split(':');
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      await request(`/v2/owner/orders/${orderType}/${id}/costing`, 'PUT', {
        electricityCost: Number(electricityCost || 0),
        jobWorkCost: Number(jobWorkCost || 0),
        packingCost: Number(packingCost || 0),
        otherOverheads: Number(otherOverheads || 0),
        scrapRecoveryValue: Number(scrapRecoveryValue || 0),
        customerAckNote,
      });
      setNotice('Order costing & delivery acknowledgement saved');
      await loadTrace(orderType, id);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const o = report?.order;
  const c = report?.costing;
  const p = report?.productionSummary;

  return (
    <div>
      <div className="card" style={{ padding: 16, marginBottom: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <label className="field-label">Select Customer Order / Job-Work Order for Complete 360° Lifecycle</label>
          <select className="input" value={selectedKey} onChange={(e) => onSelectOrder(e.target.value)}>
            {orders.map((ord) => (
              <option key={`${ord.orderType}:${ord._id}`} value={`${ord.orderType}:${ord._id}`}>
                {ord.orderNumber} — {ord.customerName} · {ord.productName} ({ord.quantity} {ord.unit}) [{ord.orderType === 'jobwork' ? 'Job-Work Workflow' : 'In-House Sales Order'}]
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-sm" onClick={() => selectedKey && onSelectOrder(selectedKey)} disabled={busy}>
          <RefreshCw size={14} /> Refresh Order
        </button>
      </div>

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}
      {notice && <div className="alert alert-success" style={{ marginBottom: 10 }}>{notice}</div>}

      {report && (
        <>
          {/* Costing & Profitability Top Bar */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 14 }}>
            <div className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Order Value (Pre-GST)</span>
                <span className="sp-icon-sm" style={{ background: '#eff6ff', color: '#2563eb' }}><IndianRupee size={16} /></span>
              </div>
              <strong style={{ fontSize: 22, display: 'block', marginTop: 6 }}>{inr(c?.revenue)}</strong>
              <div style={{ fontSize: 12, color: '#64748b' }}>{o?.quantity} {o?.product?.unit} @ {inr(o?.unitPrice)}/pc · {o?.status?.toUpperCase()}</div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Manufacturing Cost</span>
                <span className="sp-icon-sm" style={{ background: '#fff7ed', color: '#ea580c' }}><Factory size={16} /></span>
              </div>
              <strong style={{ fontSize: 22, display: 'block', marginTop: 6 }}>{inr(c?.totalCost)}</strong>
              <div style={{ fontSize: 12, color: '#64748b' }}>Cost / Unit: <strong>{inr(c?.costPerUnit)}</strong></div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Net Order Profit</span>
                <span className="sp-icon-sm" style={{ background: (c?.netProfit || 0) >= 0 ? '#ecfdf5' : '#fef2f2', color: (c?.netProfit || 0) >= 0 ? '#059669' : '#dc2626' }}><TrendingUp size={16} /></span>
              </div>
              <strong style={{ fontSize: 22, display: 'block', marginTop: 6, color: (c?.netProfit || 0) >= 0 ? '#059669' : '#dc2626' }}>
                {inr(c?.netProfit)}
              </strong>
              <div style={{ fontSize: 12, color: '#64748b' }}>Margin: <strong>{c?.marginPct || 0}%</strong></div>
            </div>

            <div className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Production &amp; Downtime</span>
                <span className="sp-icon-sm" style={{ background: '#f5f3ff', color: '#7c3aed' }}><PackageCheck size={16} /></span>
              </div>
              <strong style={{ fontSize: 22, display: 'block', marginTop: 6 }}>{p?.completedGood || 0} / {p?.plannedQty || 0} OK</strong>
              <div style={{ fontSize: 12, color: '#64748b' }}>Reject: {p?.totalRejected || 0} | Downtime: {report.machinesAndDowntime?.totalDowntimeMinutes || 0} min</div>
            </div>
          </div>

          {/* 360 Detail Tabs */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {[
              ['overview', 'Cost Sheet & Overview'],
              ['daily', `Day & Machine Production (${p?.dailyEntries?.length || 0})`],
              ['materials', `Materials & Wastage (${report.materialsAndWastage?.bomMaterials?.length || 0})`],
              ['manpower', `Manpower & Downtime (${report.manpower?.length || 0})`],
              ['quality', `QC, Job-Work & Dispatch`],
            ].map(([k, lbl]) => (
              <button key={k} className={`btn btn-sm ${subTab === k ? 'btn-primary' : ''}`} onClick={() => setSubTab(k)}>
                {lbl}
              </button>
            ))}
          </div>

          {subTab === 'overview' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
              <div className="card" style={{ padding: 16 }}>
                <h3 style={{ marginTop: 0 }}><Layers size={17} color="#2563eb" /> Complete Costing Breakdown</h3>
                <table className="table">
                  <tbody>
                    <tr><td>Raw Material, Components &amp; Tooling (Gross)</td><td style={{ textAlign: 'right' }}>{inr(c?.materialGrossCost)}</td></tr>
                    <tr><td>Less: Scrap Chips &amp; Offcut Recovery</td><td style={{ textAlign: 'right', color: '#16a34a' }}>-{inr(c?.scrapRecoveryValue)}</td></tr>
                    <tr><td><strong>Net Direct Material Cost</strong></td><td style={{ textAlign: 'right' }}><strong>{inr(c?.netMaterialCost)}</strong></td></tr>
                    <tr><td>Manpower / Salary &amp; OT Allocation</td><td style={{ textAlign: 'right' }}>{inr(c?.labourCost)}</td></tr>
                    <tr><td>Machine Operating Cost</td><td style={{ textAlign: 'right' }}>{inr(c?.machineOperatingCost)}</td></tr>
                    <tr><td>Electricity / Power Consumption</td><td style={{ textAlign: 'right' }}>{inr(c?.electricityCost)}</td></tr>
                    <tr><td>Job-Work Processing &amp; Transport Charges</td><td style={{ textAlign: 'right' }}>{inr(c?.jobWorkCost)}</td></tr>
                    <tr><td>Maintenance / Breakdown Spares</td><td style={{ textAlign: 'right' }}>{inr(c?.breakdownSpareCost)}</td></tr>
                    <tr><td>Packing &amp; Finishing</td><td style={{ textAlign: 'right' }}>{inr(c?.packingCost)}</td></tr>
                    <tr><td>Overheads &amp; Inspection Expenses</td><td style={{ textAlign: 'right' }}>{inr(c?.otherOverheads)}</td></tr>
                    <tr style={{ background: '#f8fafc' }}><td><strong>Total Manufacturing Cost</strong></td><td style={{ textAlign: 'right' }}><strong>{inr(c?.totalCost)}</strong></td></tr>
                    <tr style={{ background: '#ecfdf5' }}><td><strong>Net Order Profit ({c?.marginPct}%)</strong></td><td style={{ textAlign: 'right', color: '#047857' }}><strong>{inr(c?.netProfit)}</strong></td></tr>
                  </tbody>
                </table>
              </div>

              <form className="card" onSubmit={saveCosting} style={{ padding: 16 }}>
                <h3 style={{ marginTop: 0 }}><Save size={17} color="#ea580c" /> Adjust Order Overheads &amp; POD Note</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                  <div><label className="field-label">Electricity Cost (₹)</label><input type="number" className="input" value={electricityCost} onChange={(e) => setElectricityCost(e.target.value)} /></div>
                  <div><label className="field-label">Job-Work Charges (₹)</label><input type="number" className="input" value={jobWorkCost} onChange={(e) => setJobWorkCost(e.target.value)} /></div>
                  <div><label className="field-label">Packing Cost (₹)</label><input type="number" className="input" value={packingCost} onChange={(e) => setPackingCost(e.target.value)} /></div>
                  <div><label className="field-label">Scrap Recovery Credit (₹)</label><input type="number" className="input" value={scrapRecoveryValue} onChange={(e) => setScrapRecoveryValue(e.target.value)} /></div>
                </div>
                <label className="field-label">Other Overheads / Inspection / Freight (₹)</label>
                <input type="number" className="input" value={otherOverheads} onChange={(e) => setOtherOverheads(e.target.value)} style={{ marginBottom: 10 }} />
                <label className="field-label">Customer Delivery / POD Acknowledgement</label>
                <input className="input" value={customerAckNote} onChange={(e) => setCustomerAckNote(e.target.value)} placeholder="e.g. Delivered Day 10 via LR-9041, signed by Stores" style={{ marginBottom: 12 }} />
                <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%' }}>
                  <CheckCircle2 size={15} /> Save Order Costing &amp; Ack
                </button>
              </form>
            </div>
          )}

          {subTab === 'daily' && (
            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginTop: 0 }}><Factory size={17} color="#2563eb" /> Day-by-Day &amp; Machine-Wise Production Log</h3>
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead><tr><th>Date</th><th>Machine</th><th>Operator</th><th>Operation</th><th>Hours</th><th>OK Qty</th><th>Reject</th><th>Notes</th></tr></thead>
                  <tbody>
                    {(p?.dailyEntries || []).map((e, idx) => (
                      <tr key={e._id || idx}>
                        <td>{e.date}</td>
                        <td><strong>{e.machineId?.name || 'Machine'}</strong></td>
                        <td>{e.operatorId?.name || '—'}</td>
                        <td>{e.operationName}</td>
                        <td>{e.hoursWorked || 0}h</td>
                        <td style={{ color: '#16a34a', fontWeight: 700 }}>{e.goodQty}</td>
                        <td style={{ color: e.rejectQty > 0 ? '#dc2626' : '#64748b' }}>{e.rejectQty || 0}</td>
                        <td style={{ fontSize: 12, color: '#64748b' }}>{e.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'materials' && (
            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginTop: 0 }}><Boxes size={17} color="#0284c7" /> Materials Required, Issued &amp; Wastage (BOM Rev {report.materialsAndWastage?.bomRevision || 'R1'})</h3>
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead><tr><th>Material / Component</th><th>Role</th><th>Wastage %</th><th>Planned + Wastage</th><th>Unit Cost</th><th>Est. Value</th></tr></thead>
                  <tbody>
                    {(report.materialsAndWastage?.bomMaterials || []).map((m, idx) => (
                      <tr key={idx}>
                        <td><strong>{m.name}</strong> <span className="mono">{m.sku}</span></td>
                        <td>{m.role}</td>
                        <td>{m.wastagePercent}%</td>
                        <td>{m.plannedWithWastageQty} {m.unit}</td>
                        <td>{inr(m.unitCost)}</td>
                        <td><strong>{inr(m.estimatedCost)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'manpower' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
              <div className="card" style={{ padding: 16 }}>
                <h3 style={{ marginTop: 0 }}><Users size={17} color="#2563eb" /> Worker Hours &amp; Salary Allocation</h3>
                <table className="table">
                  <thead><tr><th>Worker</th><th>Code</th><th>Hours</th><th>OK Output</th><th>Allocated Salary</th></tr></thead>
                  <tbody>
                    {(report.manpower || []).map((w, i) => (
                      <tr key={i}>
                        <td><strong>{w.name}</strong></td>
                        <td>{w.employeeCode}</td>
                        <td>{w.hours}h</td>
                        <td>{w.goodQty}</td>
                        <td><strong>{inr(w.labourCost)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card" style={{ padding: 16 }}>
                <h3 style={{ marginTop: 0 }}><Wrench size={17} color="#ea580c" /> Machine Operating Hours &amp; Breakdowns</h3>
                {(report.machinesAndDowntime?.machineBreakdown || []).map((m, i) => (
                  <div key={i} style={{ padding: 8, borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                    <strong>{m.name} ({m.code})</strong>: {m.hours}h · {m.goodQty} OK / {m.rejectQty} Rej · Op Cost {inr(m.operatingCost)}
                  </div>
                ))}
                {(report.machinesAndDowntime?.breakdowns || []).map((b, i) => (
                  <div key={i} style={{ marginTop: 8, padding: 8, background: '#fef2f2', borderRadius: 8, fontSize: 12.5, color: '#991b1b' }}>
                    <AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    <strong>{b.ticketNo}:</strong> {b.description} ({b.downtimeMinutes} min stopped)
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'quality' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
              <div className="card" style={{ padding: 16 }}>
                <h3 style={{ marginTop: 0 }}><ClipboardCheck size={17} color="#059669" /> Quality Control &amp; NCR History</h3>
                {(report.qualityControl?.inspectionsV2 || []).map((ins, i) => (
                  <div key={i} style={{ padding: 8, borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                    <strong>{ins.stage?.toUpperCase()}</strong> ({ins.lotNo}) · Checked: {ins.inspectedQty} | Rej: {ins.rejectedQty} · <strong style={{ color: ins.result === 'accept' ? '#16a34a' : '#dc2626' }}>{ins.result?.toUpperCase()}</strong>
                  </div>
                ))}
                {(report.qualityControl?.ncrs || []).map((n, i) => (
                  <div key={i} style={{ marginTop: 8, padding: 8, background: '#fffbeb', borderRadius: 8, fontSize: 12.5, color: '#92400e' }}>
                    <strong>{n.ncrNo}</strong> ({n.defectCode}): Qty {n.qty} · Disposition: {n.disposition}
                  </div>
                ))}
              </div>

              <div className="card" style={{ padding: 16 }}>
                <h3 style={{ marginTop: 0 }}><Truck size={17} color="#7c3aed" /> Job-Work Movements &amp; Dispatch</h3>
                {(report.jobWork?.movements || []).map((jw, i) => (
                  <div key={i} style={{ padding: 8, borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                    <strong>{jw.direction?.toUpperCase()}</strong> ({jw.documentNumber}): {jw.quantity} pcs — {jw.notes}
                  </div>
                ))}
                {(report.dispatchAndDelivery?.dispatches || []).map((d, i) => (
                  <div key={i} style={{ marginTop: 8, padding: 10, background: '#ecfdf5', borderRadius: 8, fontSize: 13, color: '#065f46' }}>
                    <strong>Dispatch {d.dispatchNumber}:</strong> {d.quantity} Nos. dispatched {d.dispatchedAt ? `on ${String(d.dispatchedAt).slice(0, 10)}` : ''}
                  </div>
                ))}
                {report.dispatchAndDelivery?.customerAckNote && (
                  <div style={{ marginTop: 8, fontSize: 12.5, color: '#334155' }}>
                    <strong>POD / Customer Ack:</strong> {report.dispatchAndDelivery.customerAckNote}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
