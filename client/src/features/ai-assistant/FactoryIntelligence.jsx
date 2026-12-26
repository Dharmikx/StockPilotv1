import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  X,
  Maximize2,
  Minimize2,
  Send,
  Square,
  Plus,
  History,
  BookOpen,
  Trash2,
  Compass,
  Database,
  Wrench,
  Cpu,
} from 'lucide-react';
import { useFactoryAI } from './useFactoryAI.js';
import ChatMessages from './components/ChatMessages.jsx';
import KnowledgeBasePanel from './components/KnowledgeBasePanel.jsx';
import WorkshopCanvas from './components/WorkshopCanvas.jsx';
import './fi-skin.css';

// Set to false to restore the previous Factory Intelligence UI exactly as before.
const CHAT_UI_V2 = true;

const PROMPT_GROUPS_BY_ROLE = {
  worker: [
    { group: 'My Self-Service', icon: Database, items: ['Show my attendance, in/out time & OT this month', 'What is my leave balance and latest payslip?'] },
    { group: 'Shopfloor Help', icon: Wrench, items: ['Explain safe CNC turning offset checks', 'How do I check my payslip and apply for leave?'] },
  ],
  production_user: [
    { group: 'Live Plant', icon: Database, items: ["What is today's production summary?", 'List all machines and operators'] },
    { group: 'Navigation & CNC', icon: Compass, items: ['How to create a work order and batch?', 'I want to change X coordinate in my CNC program. Guide me.'] },
  ],
  finance_manager: [
    { group: 'Live Books', icon: Database, items: ['What are our pending receivables and payables?', 'Analyze cost of our Screw Jack order'] },
    { group: 'ERP How-To', icon: Compass, items: ['How to create a GST sales invoice?', 'How to settle a bill with receipt voucher?'] },
  ],
  default: [
    { group: 'Live Company Data', icon: Database, items: ['Tell me about my company and joining code', 'List all employees in my company'] },
    { group: 'Exact ERP How-To', icon: Compass, items: ['How to add a new employee?', 'How to create Sales Order to Dispatch to Bill?'] },
    { group: 'Engineering & Shopfloor', icon: Wrench, items: ["What is today's production and low stock?", 'Explain GD&T flatness vs parallelism'] },
  ],
};

const WELCOME_CARDS_BY_ROLE = {
  worker: [
    { title: 'My attendance & OT', desc: 'In/out time & overtime this month', prompt: 'Show my attendance, in/out time & OT this month' },
    { title: 'Leave & latest payslip', desc: 'Check balances and recent salary slip', prompt: 'What is my leave balance and latest payslip?' },
    { title: 'CNC offset safety', desc: 'Safe turning offset verification steps', prompt: 'Explain safe CNC turning offset checks' },
    { title: 'How to apply for leave', desc: 'Step-by-step Worker Portal guide', prompt: 'How do I check my payslip and apply for leave?' },
  ],
  production_user: [
    { title: "Today's production", desc: 'Live output, rejections & open WOs', prompt: "What is today's production summary?" },
    { title: 'Machines & operators', desc: 'Active plant equipment and staff', prompt: 'List all machines and operators' },
    { title: 'Create work order', desc: 'Exact StockPilot click-by-click steps', prompt: 'How to create a work order and batch?' },
    { title: 'CNC program guide', desc: 'Safe X-coordinate change checklist', prompt: 'I want to change X coordinate in my CNC program. Guide me.' },
  ],
  finance_manager: [
    { title: 'Receivables & payables', desc: 'Live pending party balances & P&L', prompt: 'What are our pending receivables and payables?' },
    { title: 'Order cost analysis', desc: 'Full Screw Jack order margin check', prompt: 'Analyze cost of our Screw Jack order' },
    { title: 'GST sales invoice', desc: 'Exact F8 invoicing steps in ERP', prompt: 'How to create a GST sales invoice?' },
    { title: 'Settle bill voucher', desc: 'Match receipt against pending bill ref', prompt: 'How to settle a bill with receipt voucher?' },
  ],
  default: [
    { title: 'Company & joining code', desc: 'Live profile, GST & headcount', prompt: 'Tell me about my company and joining code' },
    { title: 'Employees in company', desc: 'List staff, departments & roles', prompt: 'List all employees in my company' },
    { title: 'How to add employee', desc: 'Exact StockPilot onboarding steps', prompt: 'How to add a new employee?' },
    { title: 'Production & low stock', desc: "Today's output and reorder alerts", prompt: "What is today's production and low stock?" },
  ],
};

export default function FactoryIntelligence({ request, user, currentPage = 'Dashboard', enabled = true, onNavigate }) {
  const [open, setOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [view, setView] = useState('chat'); // chat | history | knowledge
  const [canvasOn, setCanvasOn] = useState(true);
  const [input, setInput] = useState('');
  const endRef = useRef(null);
  const bodyRef = useRef(null);

  const ai = useFactoryAI({ request, currentPage });

  useEffect(() => {
    if (open) void ai.loadConversations();
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [ai.messages.length, ai.streaming]);

  if (!enabled || !user || user.role === 'viewer') return null;

  const groups = PROMPT_GROUPS_BY_ROLE[user.role] || PROMPT_GROUPS_BY_ROLE.default;
  const welcomeCards = WELCOME_CARDS_BY_ROLE[user.role] || WELCOME_CARDS_BY_ROLE.default;

  function handleSubmit(e) {
    e.preventDefault();
    if (!input.trim() || ai.streaming) return;
    const text = input;
    setInput('');
    setView('chat');
    void ai.sendMessage(text);
  }

  function handleNav(mod) {
    if (!onNavigate) return;
    onNavigate(mod);
    if (fullscreen) setFullscreen(false);
  }

  const panelPositionStyle = fullscreen
    ? { position: 'fixed', inset: 12, width: 'auto', height: 'auto', zIndex: 10050 }
    : { position: 'fixed', right: 12, bottom: 76, width: 'min(470px, calc(100vw - 24px))', height: 'min(660px, calc(100vh - 96px))', zIndex: 10050 };

  const panelStyle = CHAT_UI_V2
    ? panelPositionStyle
    : {
        ...panelPositionStyle,
        background: '#f8fafc',
        borderRadius: 18,
        border: '1px solid #cbd5e1',
        boxShadow: '0 24px 64px rgba(15, 23, 42, 0.28)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      };

  return (
    <>
      {!CHAT_UI_V2 && (
        <style>{`
          @keyframes fiPulse { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.35); opacity: 0.55; } }
          .fi-pulse-dot { width: 8px; height: 8px; border-radius: 999px; background: #2563eb; display: inline-block; animation: fiPulse 1.1s ease-in-out infinite; }
        `}</style>
      )}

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
          padding: '12px 17px',
          borderRadius: 999,
          border: '1px solid rgba(147, 197, 253, 0.35)',
          background: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: 13,
          cursor: 'pointer',
          boxShadow: '0 10px 30px rgba(37, 99, 235, 0.38)',
        }}
      >
        <Sparkles size={16} />
        <span>Factory Intelligence</span>
        {ai.streaming && (
          <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11, background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: 999 }}>
            {(ai.elapsedMs / 1000).toFixed(1)}s
          </span>
        )}
      </button>

      {open && (
        <section
          role="dialog"
          aria-label="Factory Intelligence Assistant"
          className={CHAT_UI_V2 ? `fi-v2${ai.streaming ? ' is-busy' : ''}` : undefined}
          style={panelStyle}
        >
          {/* Header */}
          <header
            className={CHAT_UI_V2 ? 'fi-head' : undefined}
            style={
              CHAT_UI_V2
                ? undefined
                : { padding: '11px 13px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, zIndex: 3 }
            }
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: CHAT_UI_V2 ? 12 : 9, minWidth: 0 }}>
              <div
                className={CHAT_UI_V2 ? 'fi-logo' : undefined}
                style={
                  CHAT_UI_V2
                    ? undefined
                    : { width: 32, height: 32, borderRadius: 10, background: 'linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%)', display: 'grid', placeItems: 'center', flexShrink: 0 }
                }
              >
                <Sparkles size={CHAT_UI_V2 ? 18 : 16} color="#ffffff" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className={CHAT_UI_V2 ? 'fi-title' : undefined} style={CHAT_UI_V2 ? undefined : { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700, lineHeight: 1.15 }}>
                  Factory Intelligence
                  {!CHAT_UI_V2 && (
                    <span style={{ width: 7, height: 7, borderRadius: 999, background: ai.streaming ? '#f59e0b' : '#22c55e' }} />
                  )}
                </div>
                <div
                  className={CHAT_UI_V2 ? 'fi-sub' : undefined}
                  style={
                    CHAT_UI_V2
                      ? undefined
                      : { color: '#94a3b8', fontSize: 10.5, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
                  }
                >
                  {CHAT_UI_V2 && <span className="fi-dot" />}
                  <span>
                    {currentPage} · {user.role.replaceAll('_', ' ')} {ai.streaming ? `· ${(ai.elapsedMs / 1000).toFixed(1)}s` : '· Live ERP'}
                  </span>
                </div>
              </div>
            </div>
            <div className={CHAT_UI_V2 ? 'fi-actions' : undefined} style={CHAT_UI_V2 ? undefined : { display: 'flex', gap: 4, flexShrink: 0 }}>
              {!CHAT_UI_V2 && (
                <button
                  type="button"
                  onClick={() => setCanvasOn((c) => !c)}
                  title={canvasOn ? 'Turn off CAD chip sweeper canvas' : 'Turn on CAD chip sweeper canvas'}
                  style={{ ...headerBtn, background: canvasOn ? 'rgba(37,99,235,0.45)' : 'rgba(255,255,255,0.1)' }}
                >
                  <Cpu size={14} />
                </button>
              )}
              <button type="button" className={CHAT_UI_V2 ? 'fi-icon' : undefined} onClick={ai.startNewChat} title="New chat" style={CHAT_UI_V2 ? undefined : headerBtn}><Plus size={15} /></button>
              <button type="button" className={CHAT_UI_V2 ? 'fi-icon' : undefined} onClick={() => setView(view === 'history' ? 'chat' : 'history')} title="History" style={CHAT_UI_V2 ? undefined : headerBtn}><History size={15} /></button>
              <button type="button" className={CHAT_UI_V2 ? 'fi-icon' : undefined} onClick={() => setView(view === 'knowledge' ? 'chat' : 'knowledge')} title="Manuals & SOPs" style={CHAT_UI_V2 ? undefined : headerBtn}><BookOpen size={15} /></button>
              <button type="button" className={CHAT_UI_V2 ? 'fi-icon' : undefined} onClick={() => setFullscreen((f) => !f)} title="Toggle fullscreen" style={CHAT_UI_V2 ? undefined : headerBtn}>{fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>
              <button type="button" className={CHAT_UI_V2 ? 'fi-icon' : undefined} onClick={() => setOpen(false)} title="Close" style={CHAT_UI_V2 ? undefined : headerBtn}><X size={16} /></button>
            </div>
          </header>

          {/* Body */}
          <div
            ref={bodyRef}
            className={CHAT_UI_V2 ? 'fi-body' : undefined}
            style={
              CHAT_UI_V2
                ? undefined
                : { flex: 1, overflowY: 'auto', padding: 14, position: 'relative', background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)' }
            }
          >
            {/* Hide floating particle background & X/Y Swept badge while CHAT_UI_V2 is on (code preserved). */}
            {!CHAT_UI_V2 && view === 'chat' && <WorkshopCanvas active={canvasOn} thinking={ai.streaming} containerRef={bodyRef} />}

            <div style={CHAT_UI_V2 ? { display: 'flex', flexDirection: 'column', gap: 14, flexShrink: 0, minHeight: '100%' } : { position: 'relative', zIndex: 2 }}>
              {ai.error && <div className="error banner" style={{ marginBottom: 10 }} onClick={() => ai.setError('')}>{ai.error} <span>×</span></div>}

              {view === 'history' && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>Your Conversations ({ai.conversations.length})</strong>
                  {ai.conversations.map((c) => (
                    <div key={c._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '9px 11px', border: '1px solid #e2e8f0', borderRadius: 10, background: ai.activeId === c._id ? '#eff6ff' : '#fff' }}>
                      <button
                        type="button"
                        style={{ flex: 1, textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                        onClick={() => { void ai.openConversation(c._id); setView('chat'); }}
                      >
                        <strong style={{ fontSize: 12.5, display: 'block' }}>{c.title}</strong>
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
                    CHAT_UI_V2 ? (
                      <div className="fi-welcome">
                        <h2>Factory Intelligence</h2>
                        <p>Live ERP answers, exact click-by-click guides, and CNC/engineering help for {currentPage}.</p>
                        <div className="fi-cards">
                          {welcomeCards.map((c) => (
                            <button
                              key={c.title}
                              type="button"
                              className="fi-card"
                              onClick={() => void ai.sendMessage(c.prompt)}
                            >
                              <strong>{c.title}</strong>
                              <small>{c.desc}</small>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 12, paddingTop: 6 }}>
                        <div style={{ background: 'rgba(255,255,255,0.88)', border: '1px solid #dbeafe', borderRadius: 14, padding: '12px 14px', backdropFilter: 'blur(4px)' }}>
                          <strong style={{ fontSize: 13.5, color: '#0f172a', display: 'block', marginBottom: 3 }}>
                            Ready for {currentPage}
                          </strong>
                          <p style={{ fontSize: 12, color: '#475569', margin: 0, lineHeight: 1.45 }}>
                            Ask for <strong>live ERP data</strong>, <strong>exact StockPilot click-by-click steps</strong>, or <strong>engineering help</strong>. Move your cursor or tap the grid to sweep CNC chips while waiting!
                          </p>
                        </div>

                        {groups.map((grp) => {
                          const GIcon = grp.icon;
                          return (
                            <div key={grp.group} style={{ display: 'grid', gap: 6 }}>
                              <small style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#475569' }}>
                                <GIcon size={12} color="#2563eb" /> {grp.group}
                              </small>
                              <div style={{ display: 'grid', gap: 5 }}>
                                {grp.items.map((q) => (
                                  <button
                                    key={q}
                                    type="button"
                                    onClick={() => void ai.sendMessage(q)}
                                    style={{
                                      textAlign: 'left',
                                      fontSize: 12.2,
                                      padding: '8px 11px',
                                      borderRadius: 10,
                                      border: '1px solid #cbd5e1',
                                      background: 'rgba(255,255,255,0.92)',
                                      cursor: 'pointer',
                                      color: '#0f172a',
                                      boxShadow: '0 2px 6px rgba(15,23,42,0.03)',
                                    }}
                                  >
                                    {q}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  )}
                  <ChatMessages
                    messages={ai.messages}
                    streaming={ai.streaming}
                    statusText={ai.statusText}
                    elapsedMs={ai.elapsedMs}
                    onRegenerate={(q) => void ai.sendMessage(q)}
                    onNavigate={handleNav}
                    chatUiV2={CHAT_UI_V2}
                    panelOpen={open}
                  />
                  <div ref={endRef} />
                </>
              )}
            </div>
          </div>

          {/* Composer */}
          {view === 'chat' && (
            <form
              onSubmit={handleSubmit}
              className={CHAT_UI_V2 ? 'fi-foot' : undefined}
              style={
                CHAT_UI_V2
                  ? undefined
                  : { padding: '10px 12px', borderTop: '1px solid #e2e8f0', display: 'flex', gap: 8, background: '#ffffff', zIndex: 3 }
              }
            >
              {CHAT_UI_V2 ? (
                <div className="fi-inputrow">
                  <input
                    className="fi-input"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask live data, exact ERP steps, or CNC help…"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setOpen(false);
                    }}
                  />
                  {ai.streaming ? (
                    <button type="button" className="fi-send" onClick={ai.stopStreaming} title="Stop generation">
                      <Square size={14} /> Stop
                    </button>
                  ) : (
                    <button type="submit" className="fi-send" disabled={!input.trim()} title="Send">
                      <Send size={15} />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask live data, exact ERP steps, or CNC help…"
                    style={{ flex: 1, fontSize: 13, padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#f8fafc' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setOpen(false);
                    }}
                  />
                  {ai.streaming ? (
                    <button type="button" className="small" onClick={ai.stopStreaming} title="Stop generation" style={{ borderRadius: 10, padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Square size={14} /> Stop
                    </button>
                  ) : (
                    <button type="submit" className="primary" style={{ padding: '0 15px', borderRadius: 10 }} disabled={!input.trim()} title="Send">
                      <Send size={15} />
                    </button>
                  )}
                </>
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
  borderRadius: 7,
  padding: 6,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
};
