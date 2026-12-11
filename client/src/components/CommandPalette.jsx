import React, { useEffect, useRef, useState } from 'react';
import { Search, ArrowRight, X } from 'lucide-react';

export default function CommandPalette({ open, onClose, modules, onSelect }) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = modules
    .filter(
      (m) =>
        !q ||
        m.label.toLowerCase().includes(q) ||
        m.group.toLowerCase().includes(q) ||
        m.desc.toLowerCase().includes(q) ||
        m.keywords.toLowerCase().includes(q),
    )
    .slice(0, 14);

  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      onSelect(filtered[activeIdx]);
      onClose();
    }
  }

  return (
    <div className="cmd-backdrop" onClick={onClose}>
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        <div className="cmd-search">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            placeholder="Jump to any module (e.g. Tally, GST, Balance Sheet, Payroll, Gate Pass, BOM, QC)…"
          />
          <button type="button" className="cmd-close" onClick={onClose} aria-label="Close search">
            <X size={16} />
          </button>
        </div>
        <div className="cmd-results">
          {filtered.length === 0 ? (
            <div className="cmd-empty">No modules matched "{query}"</div>
          ) : (
            filtered.map((m, idx) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`cmd-item ${idx === activeIdx ? 'active' : ''}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onSelect(m);
                    onClose();
                  }}
                >
                  <span className="cmd-icon">
                    <Icon size={17} />
                  </span>
                  <span className="cmd-meta">
                    <strong>{m.label}</strong>
                    <small>
                      {m.group} · {m.desc}
                    </small>
                  </span>
                  <ArrowRight size={15} className="cmd-arrow" />
                </button>
              );
            })
          )}
        </div>
        <div className="cmd-footer">
          <span>↑↓ Navigate</span>
          <span>↵ Open module</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
