import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE } from '../../lib/api.js';

export function useFactoryAI({ request, currentPage = 'Dashboard' }) {
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [streaming, setStreaming] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const startTimeRef = useRef(0);

  // Live thinking timer ticking every 100ms while waiting/streaming
  useEffect(() => {
    if (!streaming) return undefined;
    startTimeRef.current = Date.now();
    setElapsedMs(0);
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, [streaming]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await request('/ai/conversations');
      setConversations(res.items || []);
    } catch {}
  }, [request]);

  const openConversation = useCallback(async (id) => {
    if (!id) return;
    setError('');
    try {
      const res = await request(`/ai/conversations/${id}/messages`);
      setActiveId(id);
      setMessages(res.items || []);
    } catch (e) {
      setError(e.message);
    }
  }, [request]);

  const startNewChat = useCallback(() => {
    abortRef.current?.abort();
    setActiveId(null);
    setMessages([]);
    setError('');
    setStatusText('');
  }, []);

  const deleteConversation = useCallback(async (id) => {
    try {
      await request(`/ai/conversations/${id}`, 'DELETE');
      setConversations((prev) => prev.filter((c) => c._id !== id));
      if (activeId === id) startNewChat();
    } catch (e) {
      setError(e.message);
    }
  }, [request, activeId, startNewChat]);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
    setStatusText('');
  }, []);

  const sendMessage = useCallback(async (text, machineContext = null) => {
    const clean = String(text || '').trim();
    if (!clean || streaming) return;

    setError('');
    setStreaming(true);
    setStatusText('Thinking…');

    const tempUserId = `u-${Date.now()}`;
    const tempAsstId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { _id: tempUserId, role: 'user', content: clean },
      { _id: tempAsstId, role: 'assistant', content: '', citations: [], toolCalls: [], navLinks: [], streaming: true },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch(`${API_BASE}/ai/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: activeId || undefined,
          message: clean,
          moduleContext: currentPage,
          machineContext: machineContext || undefined,
        }),
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        const errJson = await resp.json().catch(() => ({}));
        throw new Error(errJson.error || `AI request failed (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let nextConvId = activeId;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          let payload = {};
          try { payload = JSON.parse(dataLine); } catch { continue; }

          if (eventName === 'meta' && payload.conversationId) {
            nextConvId = payload.conversationId;
            setActiveId(payload.conversationId);
          } else if (eventName === 'status') {
            setStatusText(payload.text || '');
          } else if (eventName === 'nav_links') {
            setMessages((prev) => prev.map((m) => (m._id === tempAsstId ? { ...m, navLinks: payload.navLinks || [] } : m)));
          } else if (eventName === 'tool_start') {
            setStatusText(`Checking ERP (${payload.name})…`);
          } else if (eventName === 'tool_end') {
            setStatusText('Synthesizing live ERP answer…');
          } else if (eventName === 'citations') {
            setMessages((prev) => prev.map((m) => (m._id === tempAsstId ? { ...m, citations: payload.citations || [] } : m)));
          } else if (eventName === 'token') {
            setStatusText('');
            setMessages((prev) => prev.map((m) => (m._id === tempAsstId ? { ...m, content: (m.content || '') + (payload.text || '') } : m)));
          } else if (eventName === 'done') {
            setMessages((prev) =>
              prev.map((m) =>
                m._id === tempAsstId
                  ? {
                      ...m,
                      _id: payload.messageId || tempAsstId,
                      streaming: false,
                      confidenceLabel: payload.confidenceLabel,
                      toolCalls: payload.toolCalls || m.toolCalls,
                      navLinks: payload.navLinks || m.navLinks,
                      latencyMs: payload.latencyMs,
                    }
                  : m,
              ),
            );
            if (nextConvId) void loadConversations();
          } else if (eventName === 'error') {
            throw new Error(payload.message || 'Streaming error');
          }
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        setError(e.message || 'Failed to reach Factory Intelligence.');
        setMessages((prev) => prev.map((m) => (m._id === tempAsstId && !m.content ? { ...m, content: `Error: ${e.message}`, streaming: false } : { ...m, streaming: false })));
      } else {
        setMessages((prev) => prev.map((m) => (m._id === tempAsstId ? { ...m, streaming: false } : m)));
      }
    } finally {
      setStreaming(false);
      setStatusText('');
      abortRef.current = null;
    }
  }, [activeId, currentPage, streaming, loadConversations]);

  return {
    conversations,
    activeId,
    messages,
    streaming,
    statusText,
    elapsedMs,
    error,
    setError,
    loadConversations,
    openConversation,
    startNewChat,
    deleteConversation,
    sendMessage,
    stopStreaming,
  };
}
