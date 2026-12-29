import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Search,
  Printer,
  ShieldCheck,
  Factory,
  Package,
  Truck,
  Layers,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  QrCode,
  ClipboardList,
} from 'lucide-react';
import MobileQRScanner, { extractTraceCode } from '../components/MobileQRScanner.jsx';

const fmtDate = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

function buildTraceUrl(code) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/trace/${encodeURIComponent(String(code || '').trim())}`;
}

export default function PartTraceabilityPage({ request, initialCode = '', recentBatches = [], recentLots = [] }) {
  const [inputCode, setInputCode] = useState(initialCode || '');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [trace, setTrace] = useState(null);
  const [qrImg, setQrImg] = useState('');
  const [stickerCount, setStickerCount] = useState(12);
  const [stickerStart, setStickerStart] = useState(1);
  const [printBusy, setPrintBusy] = useState(false);

  async function lookup(raw) {
    const clean = extractTraceCode(raw);
    if (!clean) return;
    setInputCode(clean);
    setBusy(true);
    setErr('');
    try {
      const data = await request(`/trace/${encodeURIComponent(clean)}`);
      setTrace(data);
      const url = buildTraceUrl(clean);
      const png = await QRCode.toDataURL(url, { width: 220, margin: 1, errorCorrectionLevel: 'M' });
      setQrImg(png);
    } catch (e) {
      setTrace(null);
      setQrImg('');
      setErr(e.message || 'Traceability record not found.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialCode) void lookup(initialCode);
  }, [initialCode]);

  async function printBatchTraveller() {
    if (!trace) return;
    setPrintBusy(true);
    try {
      const code = trace.batches?.[0]?.batchNumber || trace.query;
      const qr = await QRCode.toDataURL(buildTraceUrl(code), { width: 320, margin: 1, errorCorrectionLevel: 'H' });
      const setupsHtml = (trace.setups || [])
        .map((s, i) => `<tr><td>${i + 1}</td><td>${s.name}</td><td>${s.receivedQuantity}</td><td>${s.processedQuantity}</td><td></td><td></td></tr>`)
        .join('');
      const win = window.open('', '_blank', 'width=900,height=700');
      if (!win) return;
      win.document.write(`<!doctype html><html><head><title>Traveller · ${code}</title>
        <style>
          body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}
          .head{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #0b1220;padding-bottom:14px}
          .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0;font-size:13px}
          .box{border:1px solid #cbd5e1;border-radius:6px;padding:10px}
          table{width:100%;border-collapse:collapse;margin-top:14px;font-size:12.5px}
          th,td{border:1px solid #94a3b8;padding:8px;text-align:left}
          th{background:#f1f5f9}
          @media print{.noprint{display:none}}
        </style></head><body>
        <div class="noprint" style="margin-bottom:12px"><button onclick="window.print()" style="padding:8px 16px;font-weight:700">Print Job Traveller (A4)</button></div>
        <div class="head">
          <div>
            <h1 style="margin:0;font-size:22px">${trace.company?.name || 'StockPilot ERP'} — Job Traveller</h1>
            <p style="margin:4px 0 0;font-size:13px;color:#475569">Scan QR with any phone camera to view live history &amp; QC status</p>
            <h2 style="margin:10px 0 0;font-family:monospace">${code}</h2>
          </div>
          <img src="${qr}" width="130" height="130" alt="QR" />
        </div>
        <div class="grid">
          <div class="box"><strong>Product:</strong> ${trace.product?.name || '—'} (${trace.product?.sku || ''})</div>
          <div class="box"><strong>Customer / Order:</strong> ${trace.order?.customerName || '—'} · ${trace.order?.orderNumber || '—'} (${trace.order?.orderType || ''})</div>
          <div class="box"><strong>Drawing / Rev:</strong> ${trace.drawing ? `${trace.drawing.drawingNumber} Rev ${trace.drawing.revision}` : '—'}</div>
          <div class="box"><strong>Raw Material Lot:</strong> ${(trace.materialLots || []).map((l) => `${l.lotNumber} (${l.supplierName})`).join(', ') || '—'}</div>
          <div class="box"><strong>Planned Qty:</strong> ${trace.batches?.[0]?.plannedQuantity || trace.order?.orderedQty || '—'} ${trace.product?.unit || ''}</div>
          <div class="box"><strong>QC Approval:</strong> ${trace.latestApprovedQC ? `PASS · ${trace.latestApprovedQC.approvedByName}` : 'Pending Final QC'}</div>
        </div>
        <h3>Routing / Setup Checkpoints</h3>
        <table><thead><tr><th>#</th><th>Operation / Setup</th><th>Received</th><th>Done</th><th>Operator Sign</th><th>QC Sign</th></tr></thead>
        <tbody>${setupsHtml || '<tr><td>1</td><td>Production</td><td></td><td></td><td></td><td></td></tr>'}</tbody></table>
        <p style="margin-top:20px;font-size:11px;color:#64748b">URL: ${buildTraceUrl(code)}</p>
      </body></html>`);
      win.document.close();
    } finally {
      setPrintBusy(false);
    }
  }

  async function printSerialStickers() {
    if (!trace) return;
    setPrintBusy(true);
    try {
      const baseCode = trace.batches?.[0]?.batchNumber || trace.query;
      const count = Math.min(60, Math.max(1, Number(stickerCount) || 1));
      const start = Math.max(1, Number(stickerStart) || 1);
      const cards = [];
      for (let i = 0; i < count; i += 1) {
        const serial = `${baseCode}-${String(start + i).padStart(3, '0')}`;
        const qr = await QRCode.toDataURL(buildTraceUrl(serial), { width: 160, margin: 0, errorCorrectionLevel: 'M' });
        cards.push(
          `<div class="stk"><img src="${qr}" width="66" height="66" /><div><b>${serial}</b><small>${trace.product?.name || 'Part'}</small><small>${trace.order?.customerName || ''}</small><small>QC: ${trace.latestApprovedQC ? 'PASS' : 'PENDING'}</small></div></div>`,
        );
      }
      const win = window.open('', '_blank', 'width=900,height=700');
      if (!win) return;
      win.document.write(`<!doctype html><html><head><title>QR Stickers · ${baseCode}</title>
        <style>
          body{font-family:Arial,sans-serif;padding:14px;margin:0}
          .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
          .stk{border:1px dashed #64748b;border-radius:6px;padding:7px;display:flex;gap:8px;align-items:center;page-break-inside:avoid}
          .stk b{display:block;font-size:11px;font-family:monospace}
          .stk small{display:block;font-size:9.5px;color:#334155;line-height:1.25}
          @media print{.noprint{display:none}}
        </style></head><body>
        <div class="noprint" style="margin-bottom:10px"><button onclick="window.print()" style="padding:8px 14px;font-weight:700">Print ${count} QR Stickers</button> <small>Tip: Use PET oil-resistant label paper for machining parts.</small></div>
        <div class="grid">${cards.join('')}</div>
      </body></html>`);
      win.document.close();
    } finally {
      setPrintBusy(false);
    }
  }

  const qcPassed = Boolean(trace?.latestApprovedQC);

  return (
    <div className="sp-trace-wrap">
      {/* Scanner & Search Bar */}
      <section className="panel sp-trace-hero">
        <div className="sp-trace-hero-top">
          <div>
            <h3>Physical Part Scanner &amp; Digital Passport</h3>
            <p className="muted" style={{ margin: 0 }}>
              Scan any QR sticker with your phone camera (iOS &amp; Android) or type a <strong>Batch #</strong>, <strong>Serial #</strong>, <strong>Material Lot #</strong>, <strong>Order #</strong>, or <strong>Dispatch #</strong>.
            </p>
          </div>
          <button
            type="button"
            className="primary sp-trace-scan-btn"
            onClick={() => setScannerOpen(true)}
          >
            <Camera size={18} /> Scan QR with Camera
          </button>
        </div>

        <form
          className="sp-trace-search"
          onSubmit={(e) => {
            e.preventDefault();
            void lookup(inputCode);
          }}
        >
          <Search size={17} />
          <input
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            placeholder="Enter batch, serial, lot, order, or dispatch code (e.g. PMI-DEC-2026)…"
            aria-label="Traceability code"
          />
          <button type="submit" className="primary" disabled={busy || !inputCode.trim()}>
            {busy ? 'Searching…' : 'Trace'}
          </button>
        </form>

        {(recentBatches.length > 0 || recentLots.length > 0) && (
          <div className="sp-trace-quick">
            <small className="muted">Quick pick:</small>
            {recentBatches.slice(0, 5).map((b) => (
              <button key={b._id} type="button" className="small" onClick={() => void lookup(b.batchNumber)}>
                <QrCode size={12} /> {b.batchNumber}
              </button>
            ))}
            {recentLots.slice(0, 3).map((l) => (
              <button key={l._id} type="button" className="small" onClick={() => void lookup(l.lotNumber)}>
                {l.lotNumber}
              </button>
            ))}
          </div>
        )}
      </section>

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}

      {/* Full Digital Birth Certificate */}
      {trace && (
        <>
          {/* Summary Passport Header */}
          <section className="sp-paper sp-trace-passport">
            <div className="sp-trace-passport-main">
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
                  <span className="pill">{trace.matchedBy.toUpperCase()} MATCH</span>
                  <span className={`pill ${qcPassed ? 'pill-ok' : 'pill-warn'}`}>
                    {qcPassed ? 'QC APPROVED' : 'QC PENDING'}
                  </span>
                  {trace.dispatches?.length > 0 && <span className="pill pill-ok">DISPATCHED</span>}
                </div>
                <h2 style={{ margin: '0 0 4px', fontSize: 22 }}>
                  {trace.product?.name || 'Tracked Part'}{' '}
                  {trace.product?.sku && <small className="mono muted">({trace.product.sku})</small>}
                </h2>
                <p className="muted" style={{ margin: '0 0 10px' }}>
                  Code: <strong className="mono">{trace.query}</strong> · Customer:{' '}
                  <strong>{trace.order?.customerName || '—'}</strong> · Order:{' '}
                  <strong className="mono">{trace.order?.orderNumber || '—'}</strong>
                </p>
                {trace.latestApprovedQC && (
                  <div className="sp-trace-approved-note">
                    <ShieldCheck size={16} />
                    <span>
                      Approved by <strong>{trace.latestApprovedQC.approvedByName}</strong> · Report{' '}
                      <strong className="mono">{trace.latestApprovedQC.reportNumber || 'Final QC'}</strong> ·{' '}
                      {fmtDate(trace.latestApprovedQC.approvedAt)}
                    </span>
                  </div>
                )}
              </div>

              {qrImg && (
                <div className="sp-trace-qr-box">
                  <img src={qrImg} alt={`QR for ${trace.query}`} width={116} height={116} />
                  <small className="mono">{trace.batches?.[0]?.batchNumber || trace.query}</small>
                </div>
              )}
            </div>

            {/* Print Controls */}
            <div className="sp-trace-print-bar">
              <button type="button" className="btn" disabled={printBusy} onClick={printBatchTraveller}>
                <Printer size={15} /> Print A4 Job Traveller
              </button>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  Start #
                  <input type="number" min="1" value={stickerStart} onChange={(e) => setStickerStart(e.target.value)} style={{ width: 64, minHeight: 34, padding: '4px 8px' }} />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  Stickers
                  <input type="number" min="1" max="60" value={stickerCount} onChange={(e) => setStickerCount(e.target.value)} style={{ width: 64, minHeight: 34, padding: '4px 8px' }} />
                </label>
                <button type="button" className="primary" disabled={printBusy} onClick={printSerialStickers}>
                  <QrCode size={15} /> Print Serial QR Stickers
                </button>
              </div>
            </div>
          </section>

          {/* Serial-specific measurement readings (when scanned a single serialized unit) */}
          {trace.matchedSerial && (
            <section className="panel">
              <div className="section-heading">
                <h3>
                  Individual Serial Inspection · <span className="mono">{trace.matchedSerial.serialNumber}</span>
                </h3>
                <span className={`pill ${trace.matchedSerial.disposition === 'ok' ? 'pill-ok' : 'pill-danger'}`}>
                  {trace.matchedSerial.disposition}
                </span>
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Parameter</th><th>Nominal</th><th>Limits</th><th>Actual</th><th>Result</th></tr></thead>
                  <tbody>
                    {(trace.matchedSerial.measurements || []).map((m, i) => (
                      <tr key={i}>
                        <td><strong>{m.parameterName}</strong></td>
                        <td>{m.nominal ?? '—'}</td>
                        <td>{m.lowerTolerance} – {m.upperTolerance}</td>
                        <td className="num"><strong>{m.actualValue}</strong></td>
                        <td>
                          {m.result === 'pass'
                            ? <span className="pill pill-ok"><CheckCircle2 size={11} /> PASS</span>
                            : <span className="pill pill-danger"><XCircle size={11} /> FAIL</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 5-Stage Traceability Timeline */}
          <div className="sp-trace-grid">
            {/* 1. Origin */}
            <section className="panel">
              <h3><ClipboardList size={16} /> 1 · Order &amp; Origin</h3>
              {trace.order ? (
                <div className="sp-trace-kv">
                  <div><span>Order #</span><strong className="mono">{trace.order.orderNumber}</strong></div>
                  <div><span>Type</span><strong>{trace.order.orderType === 'jobwork' ? 'Customer Job Work' : 'Sales Order'}</strong></div>
                  <div><span>Customer</span><strong>{trace.order.customerName}</strong></div>
                  <div><span>Ordered Qty</span><strong>{trace.order.orderedQty} {trace.product?.unit || ''}</strong></div>
                  <div><span>Status</span><span className="pill">{trace.order.status}</span></div>
                  {trace.drawing && <div><span>Drawing / Rev</span><strong className="mono">{trace.drawing.drawingNumber} Rev {trace.drawing.revision}</strong></div>}
                </div>
              ) : (
                <p className="muted">No linked order record found.</p>
              )}
            </section>

            {/* 2. Raw Material */}
            <section className="panel">
              <h3><Package size={16} /> 2 · Raw Material &amp; Supplier</h3>
              {(trace.materialLots || []).length === 0 ? (
                <p className="muted">No material lots linked to this batch yet.</p>
              ) : (
                trace.materialLots.map((l) => (
                  <div key={l.lotNumber} className="sp-trace-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong className="mono">{l.lotNumber}</strong>
                      <span className={`pill ${l.qcStatus === 'pass' ? 'pill-ok' : l.qcStatus === 'fail' ? 'pill-danger' : 'pill-warn'}`}>IQC: {l.qcStatus}</span>
                    </div>
                    <div>{l.materialName} · Qty {l.quantity}</div>
                    <small className="muted">
                      Supplier: <b>{l.supplierName}</b>
                      {l.qcReviewedBy ? ` · QC by ${l.qcReviewedBy}` : ''}
                      {l.qcReviewedAt ? ` (${fmtDate(l.qcReviewedAt)})` : ''}
                    </small>
                  </div>
                ))
              )}
            </section>

            {/* 3. Production Setups */}
            <section className="panel">
              <h3><Layers size={16} /> 3 · Setup Progress</h3>
              {(trace.setups || []).length === 0 ? (
                <p className="muted">No routed setups linked to this batch.</p>
              ) : (
                trace.setups.map((s) => (
                  <div key={s.sequence} className="sp-trace-item">
                    <strong>{s.sequence + 1}. {s.name}</strong>
                    <small className="muted">Received {s.receivedQuantity} · Done {s.processedQuantity} · Transferred {s.transferredQuantity}</small>
                  </div>
                ))
              )}
            </section>

            {/* 4. Dispatches */}
            <section className="panel">
              <h3><Truck size={16} /> 4 · Dispatch &amp; Delivery</h3>
              {(trace.dispatches || []).length === 0 ? (
                <p className="muted">Not dispatched yet.</p>
              ) : (
                trace.dispatches.map((d) => (
                  <div key={d.dispatchNumber} className="sp-trace-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <strong className="mono">{d.dispatchNumber}</strong>
                      <span className="pill pill-ok">Qty {d.quantity}</span>
                    </div>
                    <small className="muted">
                      {fmtDate(d.dispatchedAt)}{d.vehicleNumber ? ` · Vehicle ${d.vehicleNumber}` : ''} · {d.status}
                    </small>
                  </div>
                ))
              )}
            </section>
          </div>

          {/* Machine & Operator Logs */}
          <section className="panel">
            <h3><Factory size={16} /> Who Manufactured It — Machine, Operator &amp; Shift Logs ({trace.productionRecords?.length || 0})</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Date</th><th>In / Out</th><th>Shift</th><th>Machine</th><th>Operator</th><th>OK</th><th>Reject</th><th>Rework</th></tr></thead>
                <tbody>
                  {(trace.productionRecords || []).map((r) => (
                    <tr key={r._id}>
                      <td>{r.recordDate || '—'}</td>
                      <td className="mono">{r.inTime || '—'} – {r.outTime || '—'}</td>
                      <td>{r.shift || '—'}</td>
                      <td>{r.machine}</td>
                      <td><strong>{r.operator}</strong></td>
                      <td className="num positive"><strong>{r.okQuantity}</strong></td>
                      <td className="num danger">{r.rejectedQuantity}</td>
                      <td className="num">{r.reworkQuantity}</td>
                    </tr>
                  ))}
                  {!(trace.productionRecords || []).length && <tr><td colSpan="8" className="muted">No shift production logs recorded yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          {/* QC Inspections & Approvers */}
          <section className="panel">
            <h3><ShieldCheck size={16} /> Who Approved Quality — QC Inspection History ({trace.inspections?.length || 0})</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Report #</th><th>Stage</th><th>OK / Rej / Rwk</th><th>Result</th><th>Inspector</th><th>Approved By</th><th>Approved At</th></tr></thead>
                <tbody>
                  {(trace.inspections || []).map((i) => (
                    <tr key={i._id}>
                      <td className="mono"><strong>{i.reportNumber || '—'}</strong></td>
                      <td>{i.inspectionType}</td>
                      <td className="num">{i.okQuantity} / {i.rejectedQuantity} / {i.reworkQuantity}</td>
                      <td><span className={`pill ${i.overallResult === 'pass' ? 'pill-ok' : 'pill-danger'}`}>{i.overallResult}</span></td>
                      <td>{i.inspectorName}</td>
                      <td><strong>{i.approvedByName || 'Pending'}</strong></td>
                      <td>{fmtDate(i.approvedAt)}</td>
                    </tr>
                  ))}
                  {!(trace.inspections || []).length && <tr><td colSpan="7" className="muted">No QC inspection reports recorded yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recall Impact Panel */}
          {trace.recallBatches?.length > 0 && (
            <section className="panel" style={{ borderColor: '#f59e0b' }}>
              <h3><AlertTriangle size={16} color="#d97706" /> Same Material Lot Impact ({trace.recallBatches.length} other batch(es))</h3>
              <p className="muted">If a defect comes from raw material, these other batches/customers used the same lot:</p>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Batch #</th><th>Order #</th><th>Customer</th><th>Planned Qty</th><th>Status</th></tr></thead>
                  <tbody>
                    {trace.recallBatches.map((rb) => (
                      <tr key={rb.batchNumber}>
                        <td className="mono"><button type="button" className="small" onClick={() => void lookup(rb.batchNumber)}>{rb.batchNumber}</button></td>
                        <td className="mono">{rb.orderNumber}</td>
                        <td>{rb.customerName}</td>
                        <td className="num">{rb.plannedQuantity}</td>
                        <td><span className="pill">{rb.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <MobileQRScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => void lookup(code)}
      />
    </div>
  );
}
