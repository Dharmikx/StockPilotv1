import React from 'react';
import { Copy, RotateCcw, FileText, ShieldCheck, Database, BookOpen } from 'lucide-react';

const BADGE_META = {
  live_erp: { label: 'Live ERP Data', icon: Database, color: '#047857', bg: '#dcfce7' },
  verified_doc: { label: 'Verified Documentation', icon: ShieldCheck, color: '#1d4ed8', bg: '#dbeafe' },
  general_knowledge: { label: 'General Engineering Knowledge', icon: BookOpen, color: '#475569', bg: '#f1f5f9' },
};

// Lightweight safe markdown renderer (no dangerouslySetInnerHTML!) supporting headings, lists, bold, inline code, fenced code blocks, and tables.
function renderMarkdown(text = '') {
  const blocks = String(text || '').split(/(```[\s\S]*?```)/g);
  return blocks.map((block, bIdx) => {
    if (block.startsWith('```') && block.endsWith('```')) {
      const inner = block.slice(3, -3).replace(/^[a-z0-9_-]+\n/i, '');
      return (
        <pre key={bIdx} style={{ background: '#0f172a', color: '#e2e8f0', padding: '10px 12px', borderRadius: 8, overflowX: 'auto', fontSize: 12, margin: '8px 0' }}>
          <code>{inner}</code>
        </pre>
      );
    }

    const lines = block.split('\n');
    const elements = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      // Markdown table detection
      if (line.trim().startsWith('|') && lines[i + 1]?.includes('---')) {
        const tableLines = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
          i += 1;
        }
        const [head, , ...body] = tableLines;
        if (head) {
          elements.push(
            <div key={`t-${bIdx}-${i}`} className="tablewrap" style={{ margin: '8px 0' }}>
              <table style={{ fontSize: 12 }}>
                <thead><tr>{head.map((h, hi) => <th key={hi}>{renderInline(h)}</th>)}</tr></thead>
                <tbody>{body.map((row, ri) => <tr key={ri}>{row.map((c, ci) => <td key={ci}>{renderInline(c)}</td>)}</tr>)}</tbody>
              </table>
            </div>,
          );
        }
        continue;
      }

      if (/^#{1,3}\s+/.test(line)) {
        elements.push(<strong key={`h-${bIdx}-${i}`} style={{ display: 'block', fontSize: 14, margin: '8px 0 4px' }}>{renderInline(line.replace(/^#{1,3}\s+/, ''))}</strong>);
      } else if (/^[-*•]\s+/.test(line.trim())) {
        elements.push(<div key={`l-${bIdx}-${i}`} style={{ paddingLeft: 12, margin: '2px 0' }}>• {renderInline(line.trim().replace(/^[-*•]\s+/, ''))}</div>);
      } else if (line.trim() === '---') {
        elements.push(<hr key={`hr-${bIdx}-${i}`} style={{ border: 'none', borderTop: '1px solid #cbd5e1', margin: '8px 0' }} />);
      } else if (line.trim()) {
        elements.push(<p key={`p-${bIdx}-${i}`} style={{ margin: '4px 0', lineHeight: 1.5 }}>{renderInline(line)}</p>);
      }
      i += 1;
    }
    return <React.Fragment key={bIdx}>{elements}</React.Fragment>;
  });
}

function renderInline(str = '') {
  const parts = String(str).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**')) return <strong key={idx}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('`') && p.endsWith('`')) return <code key={idx} style={{ background: '#e2e8f0', padding: '1px 5px', borderRadius: 4, fontSize: '0.9em' }}>{p.slice(1, -1)}</code>;
    return p;
  });
}

export default function ChatMessages({ messages = [], streaming, statusText, onRegenerate }) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {messages.map((m, idx) => {
        const isUser = m.role === 'user';
        const badge = !isUser && m.confidenceLabel ? BADGE_META[m.confidenceLabel] : null;
        const BadgeIcon = badge?.icon;
        const prevUser = isUser ? null : messages.slice(0, idx).reverse().find((x) => x.role === 'user');
        return (
          <div
            key={m._id || idx}
            style={{
              justifySelf: isUser ? 'end' : 'start',
              maxWidth: isUser ? '86%' : '96%',
              background: isUser ? '#2563eb' : '#f8fafc',
              color: isUser ? '#ffffff' : '#0f172a',
              border: isUser ? 'none' : '1px solid #e2e8f0',
              borderRadius: 12,
              padding: '10px 13px',
              fontSize: 13,
            }}
          >
            {badge && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: badge.color, background: badge.bg, padding: '2px 8px', borderRadius: 999, marginBottom: 6 }}>
                <BadgeIcon size={12} /> {badge.label}
              </div>
            )}
            <div>{isUser ? m.content : renderMarkdown(m.content || (m.streaming ? '…' : ''))}</div>

            {!isUser && m.citations?.length > 0 && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed #cbd5e1', display: 'grid', gap: 4 }}>
                <small style={{ fontWeight: 600, color: '#334155' }}>Sources:</small>
                {m.citations.map((c, ci) => (
                  <div key={ci} style={{ fontSize: 11, color: '#475569', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 8px' }}>
                    <FileText size={11} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                    <strong>{c.title}</strong> {c.revision ? `(${c.revision})` : ''} · p.{c.pageNumber} {c.section ? `· ${c.section}` : ''}
                    {c.scope === 'global' && <span className="pill" style={{ marginLeft: 6, fontSize: 10 }}>Global</span>}
                    {Array.isArray(c.imageUrls) && c.imageUrls.map((u, ui) => (
                      <img key={ui} src={u} alt={`${c.title} p.${c.pageNumber}`} style={{ display: 'block', maxWidth: '100%', borderRadius: 6, marginTop: 6 }} />
                    ))}
                  </div>
                ))}
              </div>
            )}

            {!isUser && !m.streaming && m.content && (
              <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="small"
                  style={{ fontSize: 11, padding: '2px 7px' }}
                  onClick={() => navigator.clipboard?.writeText(m.content).catch(() => {})}
                >
                  <Copy size={11} /> Copy
                </button>
                {prevUser && onRegenerate && (
                  <button
                    type="button"
                    className="small"
                    style={{ fontSize: 11, padding: '2px 7px' }}
                    disabled={streaming}
                    onClick={() => onRegenerate(prevUser.content)}
                  >
                    <RotateCcw size={11} /> Regenerate
                  </button>
                )}
                {m.latencyMs > 0 && <small style={{ marginLeft: 'auto', opacity: 0.6 }}>{(m.latencyMs / 1000).toFixed(1)}s</small>}
              </div>
            )}
          </div>
        );
      })}
      {streaming && statusText && (
        <div style={{ fontSize: 12, color: '#2563eb', fontWeight: 500, padding: '4px 2px' }}>
          {statusText}
        </div>
      )}
    </div>
  );
}
