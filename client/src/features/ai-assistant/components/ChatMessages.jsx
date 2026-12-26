import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  RotateCcw,
  FileText,
  ShieldCheck,
  Database,
  BookOpen,
  ArrowUpRight,
  Clock,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { mountQCGame } from '../qcGame.js';

const BADGE_META = {
  live_erp: { label: 'Live ERP Data', icon: Database, color: '#047857', bg: '#dcfce7' },
  verified_doc: { label: 'Verified Documentation', icon: ShieldCheck, color: '#1d4ed8', bg: '#dbeafe' },
  general_knowledge: { label: 'General Knowledge & Guide', icon: BookOpen, color: '#475569', bg: '#f1f5f9' },
};

// Mounts the optional "Spot the defect" conveyor inside the loading box only if loading lasts > 1.5s.
function LoadingMiniBox({ active, statusText, elapsedMs, panelOpen }) {
  const miniRef = useRef(null);

  useEffect(() => {
    const el = miniRef.current;
    if (!active || !panelOpen || !el) return undefined;

    let instance = null;
    const timer = window.setTimeout(() => {
      if (miniRef.current) {
        instance = mountQCGame(miniRef.current);
      }
    }, 1500);

    return () => {
      window.clearTimeout(timer);
      if (instance) {
        instance.destroy();
        instance = null;
      }
      if (el) el.innerHTML = '';
    };
  }, [active, panelOpen]);

  return (
    <>
      <div className="fi-load">
        <span className="fi-spin" />
        <span>{statusText || 'Thinking…'}</span>
        <span className="fi-time">{(elapsedMs / 1000).toFixed(1)}s</span>
      </div>
      <div className="fi-track" />
      <div className="fi-mini" ref={miniRef} />
    </>
  );
}

// Lightweight safe markdown renderer (no dangerouslySetInnerHTML!)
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
      if (line.trim().startsWith('|') && lines[i + 1]?.includes('---')) {
        const tableLines = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
          i += 1;
        }
        const [head, , ...body] = tableLines;
        if (head) {
          elements.push(
            <div key={`t-${bIdx}-${i}`} className="tablewrap" style={{ margin: '8px 0', borderRadius: 8, border: '1px solid #e2e8f0' }}>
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
        elements.push(<strong key={`h-${bIdx}-${i}`} style={{ display: 'block', fontSize: 13.5, margin: '9px 0 4px', color: '#0f172a' }}>{renderInline(line.replace(/^#{1,3}\s+/, ''))}</strong>);
      } else if (/^\d+\.\s+/.test(line.trim())) {
        const num = line.trim().match(/^(\d+\.)/)?.[1];
        elements.push(
          <div key={`ol-${bIdx}-${i}`} style={{ display: 'flex', gap: 6, margin: '3px 0', lineHeight: 1.5 }}>
            <strong style={{ color: '#2563eb', fontSize: 12, minWidth: 18 }}>{num}</strong>
            <span>{renderInline(line.trim().replace(/^\d+\.\s+/, ''))}</span>
          </div>,
        );
      } else if (/^[-*•]\s+/.test(line.trim())) {
        elements.push(<div key={`l-${bIdx}-${i}`} style={{ paddingLeft: 12, margin: '2px 0', lineHeight: 1.48 }}>• {renderInline(line.trim().replace(/^[-*•]\s+/, ''))}</div>);
      } else if (line.trim() === '---') {
        elements.push(<hr key={`hr-${bIdx}-${i}`} style={{ border: 'none', borderTop: '1px solid #cbd5e1', margin: '8px 0' }} />);
      } else if (line.trim()) {
        elements.push(<p key={`p-${bIdx}-${i}`} style={{ margin: '4px 0', lineHeight: 1.52 }}>{renderInline(line)}</p>);
      }
      i += 1;
    }
    return <React.Fragment key={bIdx}>{elements}</React.Fragment>;
  });
}

function renderInline(str = '') {
  const parts = String(str).split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**')) return <strong key={idx}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={idx} style={{ color: '#475569' }}>{p.slice(1, -1)}</em>;
    if (p.startsWith('`') && p.endsWith('`')) return <code key={idx} style={{ background: '#e2e8f0', color: '#0f172a', padding: '1px 5px', borderRadius: 4, fontSize: '0.88em' }}>{p.slice(1, -1)}</code>;
    return p;
  });
}

export default function ChatMessages({
  messages = [],
  streaming,
  statusText,
  elapsedMs = 0,
  onRegenerate,
  onNavigate,
  chatUiV2 = false,
  panelOpen = true,
}) {
  const [copiedKey, setCopiedKey] = useState('');
  const [openSources, setOpenSources] = useState({});

  function handleCopy(key, text) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? '' : cur)), 1500);
  }

  return (
    <div style={chatUiV2 ? { display: 'flex', flexDirection: 'column', gap: 14 } : { display: 'grid', gap: 12, position: 'relative', zIndex: 2 }}>
      {messages.map((m, idx) => {
        const isUser = m.role === 'user';
        const msgKey = String(m._id || idx);
        const badge = !isUser && m.confidenceLabel ? BADGE_META[m.confidenceLabel] : null;
        const BadgeIcon = badge?.icon;
        const prevUser = isUser ? null : messages.slice(0, idx).reverse().find((x) => x.role === 'user');
        const showLiveThinking = !isUser && m.streaming && !m.content;
        const srcExpanded = Boolean(openSources[msgKey]);

        const bubbleClass = chatUiV2 ? (isUser ? 'fi-user' : 'fi-bot') : undefined;
        const bubbleStyle = chatUiV2
          ? undefined
          : {
              justifySelf: isUser ? 'end' : 'start',
              maxWidth: isUser ? '86%' : '97%',
              background: isUser ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)' : 'rgba(255, 255, 255, 0.94)',
              color: isUser ? '#ffffff' : '#0f172a',
              border: isUser ? 'none' : '1px solid #dbe2ea',
              borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
              padding: '10px 13px',
              fontSize: 13,
              boxShadow: isUser ? '0 6px 16px rgba(37, 99, 235, 0.22)' : '0 4px 14px rgba(15, 23, 42, 0.05)',
              backdropFilter: isUser ? undefined : 'blur(4px)',
            };

        return (
          <div key={msgKey} className={bubbleClass} style={bubbleStyle}>
            {badge && (
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 700, color: badge.color, background: badge.bg, padding: '2px 8px', borderRadius: 999 }}>
                  <BadgeIcon size={11} /> {badge.label}
                </span>
                {Array.isArray(m.toolCalls) && m.toolCalls.length > 0 && m.toolCalls.map((tc, ti) => (
                  <span
                    key={ti}
                    title={`${tc.name} (${tc.durationMs || 0}ms)`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, color: tc.status === 'ok' ? '#047857' : '#b91c1c', background: tc.status === 'ok' ? '#ecfdf5' : '#fef2f2', border: '1px solid #e2e8f0', padding: '1px 6px', borderRadius: 999 }}
                  >
                    {tc.status === 'ok' ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                    {tc.name}
                  </span>
                ))}
              </div>
            )}

            {showLiveThinking ? (
              chatUiV2 ? (
                <LoadingMiniBox
                  active={Boolean(streaming && m.streaming && !m.content)}
                  statusText={statusText}
                  elapsedMs={elapsedMs}
                  panelOpen={panelOpen}
                />
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#2563eb', fontWeight: 600, fontSize: 12.5 }}>
                  <span className="fi-pulse-dot" />
                  <span>{statusText || 'Thinking…'}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontFamily: 'ui-monospace, monospace', fontSize: 11, background: '#eff6ff', border: '1px solid #bfdbfe', padding: '1px 6px', borderRadius: 999, color: '#1d4ed8' }}>
                    <Clock size={10} /> {(elapsedMs / 1000).toFixed(1)}s
                  </span>
                </div>
              )
            ) : (
              <div>{isUser ? m.content : renderMarkdown(m.content)}</div>
            )}

            {/* Interactive direct navigation chips to StockPilot modules */}
            {!isUser && !m.streaming && Array.isArray(m.navLinks) && m.navLinks.length > 0 && onNavigate && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 9, paddingTop: 8, borderTop: '1px dashed #cbd5e1' }}>
                {m.navLinks.map((nl, ni) => (
                  <button
                    key={ni}
                    type="button"
                    onClick={() => onNavigate({ id: nl.navId, page: nl.page, subTab: nl.subTab || undefined, label: nl.label })}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: '#1d4ed8',
                      background: '#eff6ff',
                      border: '1px solid #93c5fd',
                      borderRadius: 999,
                      padding: '4px 10px',
                      cursor: 'pointer',
                    }}
                  >
                    Open {nl.label} <ArrowUpRight size={12} />
                  </button>
                ))}
              </div>
            )}

            {/* Collapsible RAG citations */}
            {!isUser && m.citations?.length > 0 && (
              <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed #cbd5e1' }}>
                <button
                  type="button"
                  onClick={() => setOpenSources((s) => ({ ...s, [msgKey]: !s[msgKey] }))}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: '#334155' }}
                >
                  <FileText size={11} /> Sources ({m.citations.length}) {srcExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                {srcExpanded && (
                  <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                    {m.citations.map((c, ci) => (
                      <div key={ci} style={{ fontSize: 11, color: '#475569', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 8px' }}>
                        <strong>{c.title}</strong> {c.revision ? `(${c.revision})` : ''} · p.{c.pageNumber} {c.section ? `· ${c.section}` : ''}
                        {c.scope === 'global' && <span className="pill" style={{ marginLeft: 6, fontSize: 10 }}>Global</span>}
                        {Array.isArray(c.imageUrls) && c.imageUrls.map((u, ui) => (
                          <img key={ui} src={u} alt={`${c.title} p.${c.pageNumber}`} style={{ display: 'block', maxWidth: '100%', borderRadius: 6, marginTop: 6 }} />
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!isUser && !m.streaming && m.content && (
              <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="small"
                  style={{ fontSize: 11, padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  onClick={() => handleCopy(msgKey, m.content)}
                >
                  {copiedKey === msgKey ? <Check size={11} color="#047857" /> : <Copy size={11} />}
                  {copiedKey === msgKey ? 'Copied!' : 'Copy'}
                </button>
                {prevUser && onRegenerate && (
                  <button
                    type="button"
                    className="small"
                    style={{ fontSize: 11, padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    disabled={streaming}
                    onClick={() => onRegenerate(prevUser.content)}
                  >
                    <RotateCcw size={11} /> Regenerate
                  </button>
                )}
                {m.latencyMs > 0 && (
                  <small style={{ marginLeft: 'auto', opacity: 0.65, fontFamily: 'ui-monospace, monospace', fontSize: 10.5 }}>
                    <Clock size={10} style={{ verticalAlign: 'middle', marginRight: 2 }} />
                    {(m.latencyMs / 1000).toFixed(1)}s
                  </small>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Show live streaming status bar when tokens have started or tool runs between updates */}
      {streaming && statusText && messages.some((m) => m.streaming && m.content) && (
        <div
          className={chatUiV2 ? 'fi-load' : undefined}
          style={
            chatUiV2
              ? { fontSize: 12, padding: '2px 4px' }
              : { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#1d4ed8', fontWeight: 600, padding: '3px 9px', background: 'rgba(239, 246, 255, 0.92)', border: '1px solid #bfdbfe', borderRadius: 999, justifySelf: 'start' }
          }
        >
          <span className={chatUiV2 ? 'fi-spin' : 'fi-pulse-dot'} />
          <span>{statusText}</span>
          <span className={chatUiV2 ? 'fi-time' : undefined} style={chatUiV2 ? undefined : { fontFamily: 'ui-monospace, monospace' }}>{(elapsedMs / 1000).toFixed(1)}s</span>
        </div>
      )}
    </div>
  );
}
