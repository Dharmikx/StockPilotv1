import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ClipboardCheck,
  Copy,
  Cpu,
  Factory,
  IndianRupee,
  Layers,
  Mic,
  Printer,
  RefreshCw,
  Send,
  Sparkles,
  Users,
  Wrench,
} from 'lucide-react';
import Order360Panel from './Order360Panel.jsx';

export default function OwnerV2Page({ request, onNavigate }) {
  const [view, setView] = useState('today');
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
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '6px 12px 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div className="sp-v2-head">
          <div className="sp-icon-badge" style={{ background: 'linear-gradient(135deg, #0b1220, #1e3a8a)', color: '#35d6f5' }}>
            <Cpu size={21} strokeWidth={2.2} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 21 }}>Executive Owner Cockpit v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              Factory Today command view, Voice Ask ERP &amp; Complete Order-360° Lifecycle Costing
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className={`btn btn-sm ${view === 'today' ? 'btn-primary' : ''}`} onClick={() => setView('today')}>
            <Activity size={14} /> Factory Today
          </button>
          <button className={`btn btn-sm ${view === 'order360' ? 'btn-primary' : ''}`} onClick={() => setView('order360')}>
            <Layers size={14} /> Order-360° Lifecycle
          </button>
          {view === 'today' && (
            <>
              <button className="btn btn-sm" onClick={copyDigest}>{copied ? <Check size={14} color="#16a34a" /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy Digest'}</button>
              <button className="btn btn-sm" onClick={() => window.print()}><Printer size={14} /> Print</button>
              <button className="btn btn-sm" onClick={loadToday} disabled={busy}><RefreshCw size={14} /> Refresh</button>
            </>
          )}
        </div>
      </div>

      {view === 'order360' ? (
        <Order360Panel request={request} />
      ) : (
        <>
          {err && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{err}</div>}

          {/* Upgraded Ask StockPilot Voice + AI Prompt Bar */}
          <form className="sp-ask-shell" onSubmit={askErp} style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 12.5, fontWeight: 700, color: '#bae6fd', letterSpacing: '0.02em' }}>
              <span className="sp-icon-sm" style={{ width: 26, height: 26, background: 'rgba(53,214,245,0.18)', color: '#35d6f5', borderRadius: 7 }}>
                <Sparkles size={14} />
              </span>
              ASK STOCKPILOT · ENGLISH / HINDI / HINGLISH · READ-ONLY VERIFIED QUERIES
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="sp-ask-input"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. Aaj kitna production hua? / Kaunse machine kharab hai? / Pending orders?"
              />
              <button type="button" className={`sp-voice-btn ${listening ? 'listening' : ''}`} onClick={startVoiceMic}>
                <Mic size={17} strokeWidth={2.3} />
                <span>{listening ? 'Listening...' : 'Speak'}</span>
              </button>
              <button type="submit" className="sp-ask-submit" disabled={busy}>
                <Send size={15} strokeWidth={2.4} />
                <span>Ask ERP</span>
              </button>
            </div>
            {askAnswer && (
              <div style={{ marginTop: 12, padding: '11px 14px', borderRadius: 10, background: 'rgba(53,214,245,0.12)', border: '1px solid rgba(53,214,245,0.34)', color: '#f0f9ff', fontSize: 14, lineHeight: 1.5 }}>
                {askAnswer}
              </div>
            )}
          </form>

          {/* 7-Department Executive KPI Grid with Vibrant Icon Badges */}
          {summary && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 16 }}>
              <div className="card" style={{ padding: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Production Today</span>
                  <span className="sp-icon-sm" style={{ background: '#eff6ff', color: '#2563eb' }}><Factory size={16} /></span>
                </div>
                <strong style={{ fontSize: 22, display: 'block', marginTop: 6 }}>{summary.production?.goodQty || 0} pcs</strong>
                <div style={{ fontSize: 12, color: '#dc2626' }}>Reject: {summary.production?.rejectQty || 0} ({summary.production?.rejectRatePct || 0}%)</div>
              </div>
              <div className="card" style={{ padding: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Maintenance &amp; Tooling</span>
                  <span className="sp-icon-sm" style={{ background: '#fff7ed', color: '#ea580c' }}><Wrench size={16} /></span>
                </div>
                <strong style={{ fontSize: 22, display: 'block', marginTop: 6, color: summary.maintenance?.openBreakdowns > 0 ? '#dc2626' : '#16a34a' }}>{summary.maintenance?.openBreakdowns || 0} open</strong>
                <div style={{ fontSize: 12, color: '#64748b' }}>Tool service due: {summary.toolroom?.toolsServiceDue || 0}</div>
              </div>
              <div className="card" style={{ padding: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Quality &amp; Calibration</span>
                  <span className="sp-icon-sm" style={{ background: '#ecfdf5', color: '#059669' }}><ClipboardCheck size={16} /></span>
                </div>
                <strong style={{ fontSize: 22, display: 'block', marginTop: 6 }}>{summary.quality?.openNCRs || 0} NCR(s)</strong>
                <div style={{ fontSize: 12, color: '#64748b' }}>Gauges due ≤15d: {summary.quality?.gaugesDueSoon || 0}</div>
              </div>
              <div className="card" style={{ padding: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Workforce Today</span>
                  <span className="sp-icon-sm" style={{ background: '#f5f3ff', color: '#7c3aed' }}><Users size={16} /></span>
                </div>
                <strong style={{ fontSize: 22, display: 'block', marginTop: 6 }}>{summary.hr?.presentToday || 0} / {summary.hr?.activeEmployees || 0}</strong>
                <div style={{ fontSize: 12, color: '#64748b' }}>Pending SO: {summary.stores?.pendingSalesOrders || 0} | PO: {summary.stores?.pendingPurchaseOrders || 0}</div>
              </div>
              <div className="card" style={{ padding: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Finance Today</span>
                  <span className="sp-icon-sm" style={{ background: '#f0fdf4', color: '#16a34a' }}><IndianRupee size={16} /></span>
                </div>
                <strong style={{ fontSize: 22, display: 'block', marginTop: 6, color: '#16a34a' }}>₹{(summary.finance?.salesToday || 0).toLocaleString('en-IN')}</strong>
                <div style={{ fontSize: 12, color: '#64748b' }}>Purchase: ₹{(summary.finance?.purchaseToday || 0).toLocaleString('en-IN')}</div>
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="sp-icon-sm" style={{ background: '#fff7ed', color: '#ea580c' }}><AlertTriangle size={16} /></span>
                Needs Attention Queue ({alerts.length})
              </h3>
              {alerts.map((a) => (
                <div key={a._id} style={{ padding: '10px 0', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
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
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13, background: '#f8fafc', border: '1px solid #e2e8f0', padding: 12, borderRadius: 10, margin: 0, lineHeight: 1.55 }}>
                {digestText || 'Generating summary...'}
              </pre>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
