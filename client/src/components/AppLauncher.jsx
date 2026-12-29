import React, { useEffect, useRef, useState } from 'react';
import { X, Search } from 'lucide-react';
import { DOMAIN_GROUPS } from '../config/navigation.js';

const GROUP_COLORS = {
  Overview: '#7c5dfa',
  'Finance & Tally': '#18a895',
  'HR & Admin': '#f59e0b',
  'Sales & Orders': '#2457f5',
  'Production & Shopfloor': '#6366f1',
  'Quality & Engineering': '#e11d48',
  'Inventory & Store': '#0284c7',
  Toolroom: '#d97706',
  Administration: '#4f46e5',
};

export default function AppLauncher({ open, onClose, modules = [], onSelect }) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();

  return (
    <div className="sp-launcher-backdrop" role="dialog" aria-modal="true" aria-label="All modules">
      <div className="sp-launcher-sheet">
        <div className="sp-launcher-head">
          <h2>All modules</h2>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} /> Close
          </button>
        </div>

        <div className="sp-launcher-search">
          <Search size={17} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search modules…"
            aria-label="Search modules"
          />
        </div>

        <div className="sp-launcher-scroll">
          {DOMAIN_GROUPS.map((grp) => {
            const list = modules.filter(
              (m) =>
                m.group === grp.id &&
                (!q ||
                  m.label.toLowerCase().includes(q) ||
                  m.group.toLowerCase().includes(q) ||
                  (m.keywords || '').toLowerCase().includes(q)),
            );
            if (!list.length) return null;
            const bg = GROUP_COLORS[grp.id] || '#2457f5';
            return (
              <div key={grp.id} className="sp-launcher-group">
                <h4>{grp.label}</h4>
                <div className="sp-launcher-grid">
                  {list.map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className="sp-launcher-tile"
                        onClick={() => {
                          onSelect(m);
                          onClose();
                        }}
                      >
                        <span className="sp-launcher-icon" style={{ background: bg }}>
                          <Icon size={24} color="#fff" />
                        </span>
                        <span className="sp-launcher-label">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
