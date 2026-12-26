import React, { useEffect, useState } from 'react';
import { Upload, Trash2, BookOpen } from 'lucide-react';
import { API_BASE } from '../../../lib/api.js';

export default function KnowledgeBasePanel({ request, user }) {
  const [docs, setDocs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState('sop');
  const [manufacturer, setManufacturer] = useState('');
  const [controller, setController] = useState('');
  const [scope, setScope] = useState('org');

  const canUpload = ['owner', 'admin', 'production_manager', 'production_supervisor', 'quality_manager', 'store_manager', 'hr_manager'].includes(user?.role);

  async function load() {
    try {
      const r = await request('/ai/knowledge');
      setDocs(r.items || []);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function uploadDoc(e) {
    e.preventDefault();
    if (!file) { setErr('Choose a PDF, TXT, MD, or DOCX manual first.'); return; }
    setBusy(true); setErr(''); setOk('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (title.trim()) fd.append('title', title.trim());
      fd.append('documentType', docType);
      fd.append('machineManufacturer', manufacturer.trim());
      fd.append('controllerType', controller.trim());
      fd.append('scope', scope);
      const resp = await fetch(`${API_BASE}/ai/knowledge`, { method: 'POST', credentials: 'include', body: fd });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Upload failed');
      setOk(json.duplicate ? 'Document already indexed in Knowledge Base.' : `Indexed "${json.document?.title}" (${json.document?.chunkCount || 0} chunks).`);
      setFile(null); setTitle(''); setManufacturer(''); setController('');
      await load();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}
      {ok && <div className="success-message banner" onClick={() => setOk('')}>{ok} <span>×</span></div>}

      {canUpload && (
        <form className="form" style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0', display: 'grid', gap: 8 }} onSubmit={uploadDoc}>
          <strong style={{ fontSize: 13 }}><Upload size={14} style={{ verticalAlign: 'middle' }} /> Upload Manual / SOP (PDF, TXT, MD, DOCX)</strong>
          <input type="file" accept=".pdf,.txt,.md,.docx" onChange={(e) => setFile(e.target.files?.[0] || null)} required />
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (e.g. Fanuc 0i-TF Work Offset SOP)" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <select value={docType} onChange={(e) => setDocType(e.target.value)}>
              <option value="sop">Company SOP</option>
              <option value="manual">Machine Manual</option>
              <option value="controller_ref">Controller Ref</option>
              <option value="quality_std">Quality Standard</option>
              <option value="maintenance_guide">Maintenance Guide</option>
            </select>
            <input value={controller} onChange={(e) => setController(e.target.value)} placeholder="Controller (Fanuc/Siemens)" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer (Haas/LMW)" />
            {['owner', 'admin'].includes(user?.role) && (
              <select value={scope} onChange={(e) => setScope(e.target.value)}>
                <option value="org">Company Only</option>
                <option value="global">Global Verified</option>
              </select>
            )}
          </div>
          <button type="submit" className="primary small" disabled={busy}>{busy ? 'Indexing…' : 'Upload & Index for AI'}</button>
        </form>
      )}

      <div style={{ display: 'grid', gap: 8 }}>
        <strong style={{ fontSize: 12, color: '#475569' }}><BookOpen size={13} style={{ verticalAlign: 'middle' }} /> Indexed Knowledge ({docs.length})</strong>
        {docs.map((d) => (
          <div key={d._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 12 }}>
            <div>
              <strong>{d.title}</strong> <span className="pill" style={{ fontSize: 10 }}>{d.scope === 'global' ? 'Global' : 'Company'}</span>
              <small style={{ display: 'block', color: '#64748b' }}>{d.documentType} · {d.controllerType || 'General'} · {d.chunkCount || 0} chunks · {d.ingestionStatus}</small>
            </div>
            {canUpload && (d.scope === 'org' || ['owner', 'admin'].includes(user?.role)) && (
              <button
                type="button"
                className="small"
                style={{ color: '#b91c1c' }}
                onClick={async () => {
                  if (!window.confirm(`Delete "${d.title}" from AI Knowledge Base?`)) return;
                  await request(`/ai/knowledge/${d._id}`, 'DELETE');
                  await load();
                }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))}
        {!docs.length && <p className="muted" style={{ fontSize: 12 }}>No manuals or SOPs uploaded yet.</p>}
      </div>
    </div>
  );
}
