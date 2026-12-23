import React, { useEffect, useState } from 'react';
import { X, Save } from 'lucide-react';

export default function EditRecordModal({ open, title, fields = [], initial = {}, busy = false, onClose, onSave }) {
  const [form, setForm] = useState({});

  useEffect(() => {
    if (open) {
      const next = {};
      for (const f of fields) {
        const val = initial?.[f.name];
        next[f.name] = val !== undefined && val !== null ? String(val) : (f.defaultValue ?? '');
      }
      setForm(next);
    }
  }, [open, initial]);

  if (!open) return null;

  function handleSubmit(e) {
    e.preventDefault();
    const payload = {};
    for (const f of fields) {
      const raw = form[f.name];
      if (raw === '' && !f.required) continue;
      if (f.type === 'number' || f.type === 'decimal') {
        payload[f.name] = Number(raw || 0);
      } else if (f.type === 'checkbox') {
        payload[f.name] = raw === 'true' || raw === true;
      } else {
        payload[f.name] = raw;
      }
    }
    onSave(payload);
  }

  return (
    <div
      className="workflow-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        className="panel form"
        style={{ width: 'min(620px, 94vw)', maxHeight: '88vh', overflowY: 'auto', margin: 0, boxShadow: '0 24px 60px rgba(15,23,42,0.28)' }}
        onSubmit={handleSubmit}
      >
        <div className="section-heading" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button type="button" className="iconbtn" onClick={onClose} aria-label="Close edit modal">
            <X size={18} />
          </button>
        </div>

        <div className="form-grid">
          {fields.map((f) => (
            <label key={f.name} style={f.full ? { gridColumn: '1 / -1' } : undefined}>
              {f.label}
              {f.type === 'select' ? (
                <select
                  required={f.required}
                  value={form[f.name] ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                >
                  {(f.options || []).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea
                  rows={3}
                  required={f.required}
                  value={form[f.name] ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                />
              ) : (
                <input
                  type={f.type === 'decimal' ? 'number' : f.type || 'text'}
                  step={f.type === 'decimal' ? 'any' : f.type === 'number' ? '1' : undefined}
                  min={f.min}
                  required={f.required}
                  value={form[f.name] ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                />
              )}
            </label>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button type="button" className="small" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={busy}>
            <Save size={15} /> {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
