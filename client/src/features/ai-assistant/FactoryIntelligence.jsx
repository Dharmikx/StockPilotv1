import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Maximize2, Minimize2, Send, Square, Plus, History, BookOpen, Trash2 } from 'lucide-react';
import { useFactoryAI } from './useFactoryAI.js';
import ChatMessages from './components/ChatMessages.jsx';
import KnowledgeBasePanel from './components/KnowledgeBasePanel.jsx';

const SUGGESTIONS_BY_ROLE = {
  worker: [
    'Show my attendance, in/out time & OT this month',
    'What is my leave balance and latest payslip?',
    'Explain safe CNC turning offset checks',
  ],
  production_user: [
    "What is today's production summary?",
    'Which machines have open breakdowns?',
    'I want to change X coordinate in my CNC program. Guide me.',
  ],
  finance_manager: [
    'What are our pending receivables and payables?',
    'Analyze profit & loss summary',
    'Analyze cost of our Screw Jack order',
  ],
  default: [
    "What is today's production and pending orders?",
    'Which materials are running low in stock?',
    'Explain GD&T flatness vs parallelism with tolerance check',
  ],
};

export default function FactoryIntelligence({ request, user, currentPage = 'Dashboard', enabled = true }) {
  const [open, setOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [view, setView] = useState('chat'); // chat | history | knowledge
  const [input, setInput] = useState('');
  const endRef = useRef(null);

  const ai = useFactoryAI({ request, currentPage });

  useEffect(() => {
    if (open) void ai.loadConversations();
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [ai.messages.length, ai.streaming]);

  if (!enabled || !user || user.role === 'viewer') return null;

  const suggestions = SUGGESTIONS_BY_ROLE[user.role] || SUGGESTIONS_BY_ROLE.default;

  function handleSubmit(e) {
    e.preventDefault();
    if (!input.trim() || ai.streaming) return;
    const text = input;
    setInput('');
    setView('chat');
    void ai.sendMessage(text);
  }

  const panelStyle = fullscreen
    ? { position: 'fixed', inset: 14, width: 'auto', height: 'auto', zIndex: 10050 }
    : { position: 'fixed', right: 20, bottom: 78, width: 'min(440px, calc(100vw - 24px))', height: 'min(620px, calc(100vh - 108px))', zIndex: 10050 };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open Factory Intelligence AI"
        title="Factory Intelligence AI"
        style={{
          position: 'fixed',
          right: 20,
          bottom: 20,
          zIndex: 10040,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '12px 16px',
          borderRadius: 999,
          border: 'none',
          background: 'linear-gradient(135deg, #0f172a 0%, #2563eb 100%)',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: 13,
          cursor: 'pointer',
          boxShadow: '0 10px 30px rgba(37, 99, 235, 0.35)',
        }}
      >
        <Sparkles size={17} />
        <span>Factory Intelligence</span>
      </button>

      {open && (
        <section
          role="dialog"
          aria-label="Factory Intelligence Assistant"
          style={{
            ...panelStyle,
            background: '#ffffff',
            borderRadius: 16,
            border: '1px solid #cbd5e1',
            boxShadow: '0 24px 64px rgba(15, 23, 42, 0.25)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <header style={{ padding: '12px 14px', background: '#0f172a', color: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <Sparkles size={16} color="#93c5fd" />
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', fontSize: 14, lineHeight: 1.1 }}>Factory Intelligence</strong>
                <small style={{ color: '#94a3b8', fontSize: 11 }}>{currentPage} · {user.role.replaceAll('_', ' ')}</small>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" onClick={ai.startNewChat} title="New chat" style={headerBtn}><Plus size={15} /></button>
              <button type="button" onClick={() => setView(view === 'history' ? 'chat' : 'history')} title="History" style={headerBtn}><History size={15} /></button>
              <button type="button" onClick={() => setView(view === 'knowledge' ? 'chat' : 'knowledge')} title="Manuals & SOPs" style={headerBtn}><BookOpen size={15} /></button>
              <button type="button" onClick={() => setFullscreen((f) => !f)} title="Toggle fullscreen" style={headerBtn}>{fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
              <button type="button" onClick={() => setOpen(false)} title="Close" style={headerBtn}><X size={16} /></button>
            </div>
          </header>

          {/* Body */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 14 }}>
            {ai.error && <div className="error banner" style={{ marginBottom: 10 }} onClick={() => ai.setError('')}>{ai.error} <span>×</span></div>}

            {view === 'history' && (
              <div style={{ display: 'grid', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>Your Conversations ({ai.conversations.length})</strong>
                {ai.conversations.map((c) => (
                  <div key={c._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 8, background: ai.activeId === c._id ? '#eff6ff' : '#fff' }}>
                    <button
                      type="button"
                      style={{ flex: 1, textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                      onClick={() => { void ai.openConversation(c._id); setView('chat'); }}
                    >
                      <strong style={{ fontSize: 12, display: 'block' }}>{c.title}</strong>
                      <small style={{ color: '#64748b' }}>{c.moduleContext} · {c.messageCount} msgs</small>
                    </button>
                    <button type="button" className="small" style={{ color: '#b91c1c' }} onClick={() => ai.deleteConversation(c._id)}><Trash2 size={12} /></button>
                  </div>
                ))}
                {!ai.conversations.length && <p className="muted" style={{ fontSize: 12 }}>No conversations yet.</p>}
              </div>
            )}

            {view === 'knowledge' && <KnowledgeBasePanel request={request} user={user} />}

            {view === 'chat' && (
              <>
                {!ai.messages.length && (
                  <div style={{ display: 'grid', gap: 10, paddingTop: 10 }}>
                    <p style={{ fontSize: 13, color: '#475569', margin: 0 }}>
                      Ask about <strong>live ERP data</strong>, <strong>manufacturing engineering</strong>, <strong>CNC manuals &amp; SOPs</strong>, or your <strong>authorized reports</strong>.
                    </p>
                    <div style={{ display: 'grid', gap: 6 }}>
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void ai.sendMessage(s)}
                          style={{ textAlign: 'left', fontSize: 12, padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', color: '#1e293b' }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <ChatMessages
                  messages={ai.messages}
                  streaming={ai.streaming}
                  statusText={ai.statusText}
                  onRegenerate={(q) => void ai.sendMessage(q)}
                />
                <div ref={endRef} />
              </>
            )}
          </div>

          {/* Composer */}
          {view === 'chat' && (
            <form onSubmit={handleSubmit} style={{ padding: 10, borderTop: '1px solid #e2e8f0', display: 'flex', gap: 8, background: '#f8fafc' }}>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Factory Intelligence…"
                style={{ flex: 1, fontSize: 13, padding: '9px 11px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false);
                }}
              />
              {ai.streaming ? (
                <button type="button" className="small" onClick={ai.stopStreaming} title="Stop"><Square size={15} /></button>
              ) : (
                <button type="submit" className="primary" style={{ padding: '0 14px' }} disabled={!input.trim()} title="Send"><Send size={15} /></button>
              )}
            </form>
          )}
        </section>
      )}
    </>
  );
}

const headerBtn = {
  background: 'rgba(255,255,255,0.1)',
  color: '#f8fafc',
  border: 'none',
  borderRadius: 6,
  padding: 6,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
};
