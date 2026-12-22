import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Check, Copy, Mic, Printer, RefreshCw, Send, Sparkles } from 'lucide-react';

export default function OwnerV2Page({ request, onNavigate }) {
  const [summary, setSummary] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [digestText, setDigestText] = useState('');
  const [question, setQuestion] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const loadToday = async () => {
    try {
      setErr('');
      const res = await request('/v2/owner/today');
      setSummary(res?.data?.summary || null);
      setAlerts(res?.data?.alerts || []);
      setDigestText(res?.data?.digestText || '');
    } catch (e) {
      setErr(e.message || 'Failed to load Executive Command Center');
    }
  };

  useEffect(() => {
    loadToday();
  }, []);

  const ackAlert = async (id) => {
    setBusy(true);
    try {
      await request(`/v2/owner/alerts/${id}/ack`, 'PATCH', {});
      await loadToday();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const askErp = async (e) => {
    if (e) e.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const res = await request('/v2/owner/ask', 'POST', { question });
      setAskAnswer(res?.data?.answer || '');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const startVoiceMic = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return setErr('Voice mic not supported in this browser; please type your question.');
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    setListening(true);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || '';
      setQuestion(spoken);
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const copyDigest = async () => {
    try {
      await navigator.clipboard.writeText(digestText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={22} color="#0f172a" /> Executive Owner Cockpit v2
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            Live Factory Today view across Production, Quality, Maintenance, Toolroom, Stores, HR & Finance
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm" onClick={copyDigest}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy Digest'}</button>
          <button className="btn btn-sm" onClick={() => window.print()}><Printer size={14} /> Print</button>
          <button className="btn btn-sm" onClick={loadToday} disabled={busy}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      {err && <div className="alert alert-danger" style={{ marginBottom: 10 }}>{err}</div>}

      {/* O4/O5: Safe Voice / Hindi / Hinglish / EN Ask ERP */}
      <form className="card" onSubmit={askErp} style={{ padding: 16, marginBottom: 14, background: '#0b1220', color: '#fff' }}>
        <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={15} color="#35D6F5" /> Ask StockPilot (English / Hindi / Hinglish · Read-Only Verified Queries)
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 240, background: '#1e293b', color: '#fff', borderColor: '#334155' }}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Aaj kitna production hua? / Which machines are down? / Pending sales orders?"
          />
          <button type="button" className="btn btn-sm" onClick={startVoiceMic}>
            <Mic size={15} color={listening ? '#ef4444' : '#0f172a'} /> {listening ? 'Listening...' : 'Voice'}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Send size={14} /> Ask
          </button>
        </div>
        {askAnswer && (
          <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: 'rgba(53,214,245,0.12)', border: '1px solid rgba(53,214,245,0.3)', fontSize: 14 }}>
            {askAnswer}
          </div>
        )}
      </form>

      {/* O1: 7-Department KPI Cards */}
      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginBottom: 14 }}>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: '#64748b' }}>Production Today</div>
            <strong style={{ fontSize: 20 }}>{summary.production?.goodQty || 0} pcs</strong>
            <div style={{ fontSize: 12, color: '#dc2626' }}>Reject: {summary.production?.rejectQty || 0} ({summary.production?.rejectRatePct || 0}%)</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: '#64748b' }}>Maintenance & Breakdowns</div>
            <strong style={{ fontSize: 20, color: summary.maintenance?.openBreakdowns > 0 ? '#dc2626' : '#16a34a' }}>{summary.maintenance?.openBreakdowns || 0} open</strong>
            <div style={{ fontSize: 12, color: '#64748b' }}>Tool service due: {summary.toolroom?.toolsServiceDue || 0}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: '#64748b' }}>Quality & Calibration</div>
            <strong style={{ fontSize: 20 }}>{summary.quality?.openNCRs || 0} NCR(s)</strong>
            <div style={{ fontSize: 12, color: '#64748b' }}>Gauges due ≤15d: {summary.quality?.gaugesDueSoon || 0}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: '#64748b' }}>Workforce Today</div>
            <strong style={{ fontSize: 20 }}>{summary.hr?.presentToday || 0} / {summary.hr?.activeEmployees || 0}</strong>
            <div style={{ fontSize: 12, color: '#64748b' }}>Pending SO: {summary.stores?.pendingSalesOrders || 0} | PO: {summary.stores?.pendingPurchaseOrders || 0}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: '#64748b' }}>Finance Today</div>
            <strong style={{ fontSize: 20, color: '#16a34a' }}>₹{(summary.finance?.salesToday || 0).toLocaleString('en-IN')}</strong>
            <div style={{ fontSize: 12, color: '#64748b' }}>Purchase: ₹{(summary.finance?.purchaseToday || 0).toLocaleString('en-IN')}</div>
          </div>
        </div>
      )}

      {/* O2 & O3: Needs Attention Queue + Daily Digest */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}><AlertTriangle size={17} color="#ea580c" /> Needs Attention Queue ({alerts.length})</h3>
          {alerts.map((a) => (
            <div key={a._id} style={{ padding: 10, borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{a.message}</div>
                <div style={{ fontSize: 12, color: '#64748b' }}>{a.targetPage} · {a.status.toUpperCase()}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {onNavigate && <button className="btn btn-sm" onClick={() => onNavigate(a.targetPage)}>Open</button>}
                {a.status === 'open' && <button className="btn btn-sm btn-primary" onClick={() => ackAlert(a._id)}>Ack</button>}
              </div>
            </div>
          ))}
          {!alerts.length && <div style={{ fontSize: 13, color: '#16a34a' }}>All plant exceptions acknowledged.</div>}
        </div>

        <div className="card" style={{ padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>Daily WhatsApp / Email Digest</h3>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13, background: '#f8fafc', padding: 12, borderRadius: 8, margin: 0 }}>
            {digestText || 'Generating summary...'}
          </pre>
        </div>
      </div>
    </div>
  );
}
