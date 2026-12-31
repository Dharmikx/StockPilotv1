import { Conversation, Message } from '../models/index.js';
import { getAIConfig } from '../config/ai.config.js';
import { classifyRequest, detectMissingMachineDetails } from './intent.service.js';
import {
  detectPromptInjection,
  detectUnsafeMachineRequest,
  isSensitiveDenyForRole,
  sanitizeOutput,
  MACHINE_SAFETY_FOOTER,
} from './safety.service.js';
import { buildSystemPrompt } from './context.service.js';
import { findRelevantGuides } from './erpGuide.service.js';
import { searchKnowledge } from './rag.service.js';
import { getAuthorizedToolDefinitions, executeAuthorizedTool } from '../tools/registry.js';
import { generateWithRouting, streamWithRouting, isAnyProviderConfigured } from './modelRouter.service.js';
import { checkQuotaAndAcquireSlot, recordAIUsage } from './usage.service.js';

function sseSend(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// Fast, deterministic RBAC-scoped tool selection for common live ERP questions.
// Avoids fragile LLM function-calling round-trips on direct queries like
// "how many employees are in company?" and allows instant pure-text SSE streaming!
function pickDeterministicTools(question = '', authorizedTools = []) {
  const q = String(question || '').toLowerCase();
  const allowed = new Set(authorizedTools.map((t) => t.name));
  const picked = [];
  const add = (name, args = {}) => {
    if (allowed.has(name) && !picked.some((p) => p.name === name)) picked.push({ name, args });
  };

  if (/\b(employee|employees|staff|headcount|workers|people|roster)\b/.test(q)) {
    add('listEmployees');
    add('getAttendanceSummary');
    if (/\b(company|how many|total)\b/.test(q)) add('getCompanyProfile');
  }
  if (/\b(company|organization|org|joining\s*code|company\s*code)\b/.test(q)) add('getCompanyProfile');
  if (/\b(team|users|app\s*login|roles)\b/.test(q)) add('listTeamUsers');
  if (/\b(customer|customers|client|clients)\b/.test(q)) add('listCustomers');
  if (/\b(supplier|suppliers|vendor|vendors)\b/.test(q)) add('listSuppliers');
  if (/\b(machine|machines|operator|operators)\b/.test(q)) add('listMachinesAndOperators');
  if (/\b(breakdown|downtime)\b/.test(q)) add('getMachineDowntime');
  if (/\b(production|output|manufactured|today'?s?\s+production)\b/.test(q)) add('getProductionSummary');
  if (/\b(stock|inventory|low\s*stock|shortage)\b/.test(q)) add('getInventoryStatus', { lowStockOnly: /low|short/.test(q) });
  if (/\b(quality|reject|rejection|ncr|inspection)\b/.test(q)) add('getQualityReport');
  if (/\b(pending\s*order|open\s*order|sales\s*order|purchase\s*order|job\s*work)\b/.test(q)) add('getPendingOrders');
  if (/\b(receivable|payable|profit|revenue|expense|p&l|cash|bank)\b/.test(q)) add('getReceivablesPayables');
  if (/\bmy\s+(salary|attendance|leave|overtime|ot|in\s*time|out\s*time|payslip)\b/.test(q)) add('getMySelfServiceSummary');
  return picked.slice(0, 4);
}

// Clean fallback summary directly from verified live ERP tool output if all LLM models fail.
function formatLiveErpFallback(toolResults = []) {
  const lines = ['**Live ERP Data** *(formatted directly from your database while AI summary model was unavailable)*:\n'];
  for (const { tool, result } of toolResults) {
    if (!result || result.error) continue;
    if (tool === 'listEmployees') {
      lines.push(`**Employees (${result.total ?? result.employees?.length ?? 0} total):**`);
      if (result.employees?.length) {
        lines.push('| Code | Name | Department | Designation | Status |');
        lines.push('| --- | --- | --- | --- | --- |');
        for (const e of result.employees.slice(0, 25)) {
          lines.push(`| ${e.employeeCode || '—'} | ${e.name || '—'} | ${e.department || '—'} | ${e.designation || '—'} | ${e.status || '—'} |`);
        }
      }
      lines.push('');
    } else if (tool === 'getAttendanceSummary') {
      lines.push(`**Attendance (${result.date}):** Total **${result.totalEmployees}** · Present **${result.present}** · Absent **${result.absent}** · On Leave **${result.onLeave}** · Unmarked **${result.unmarked}**\n`);
    } else if (tool === 'getCompanyProfile' && result.company) {
      const c = result.company;
      lines.push(`**Company:** ${c.name} · Active Employees: **${result.counts?.activeEmployees ?? '—'}** · Users: **${result.counts?.appUsers ?? '—'}** · Machines: **${result.counts?.machines ?? '—'}**${c.joiningCode ? ` · Joining Code: \`${c.joiningCode}\`` : ''}\n`);
    } else {
      lines.push(`**${tool}:** \`${JSON.stringify(result).slice(0, 600)}\`\n`);
    }
  }
  return lines.join('\n');
}

export async function runChatSSE({ req, res, user, conversationId, messageText, moduleContext = 'Dashboard', machineContext = null }) {
  const started = Date.now();
  const cfg = getAIConfig();
  let releaseSlot = null;

  // Set SSE headers immediately so streaming starts without buffering
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  // IMPORTANT: listen on res.on('close'), NOT req.on('close')!
  // On Node 18+/20+, req emits 'close' immediately after POST body is consumed,
  // which would prematurely abort every request before Gemini can respond.
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    releaseSlot = await checkQuotaAndAcquireSlot(user.organizationId, user.id);

    // 1. Resolve or create owned conversation
    let conversation = null;
    if (conversationId) {
      conversation = await Conversation.findOne({
        _id: conversationId,
        organizationId: user.organizationId,
        userId: user.id,
        archived: false,
      });
      if (!conversation) {
        sseSend(res, 'error', { message: 'Conversation not found or unauthorized.' });
        return res.end();
      }
    } else {
      conversation = await Conversation.create({
        organizationId: user.organizationId,
        userId: user.id,
        title: messageText.slice(0, 72) || 'New Conversation',
        moduleContext,
      });
    }

    // 2. Persist user message
    await Message.create({
      organizationId: user.organizationId,
      conversationId: conversation._id,
      userId: user.id,
      role: 'user',
      content: messageText,
    });

    const intent = classifyRequest(messageText, moduleContext);
    sseSend(res, 'meta', {
      conversationId: String(conversation._id),
      routeTier: intent.tier,
      moduleContext,
    });

    // 3. Deterministic Security & Safety Pre-Checks (NEVER delegated to the LLM!)
    const denyMsg = isSensitiveDenyForRole(messageText, user.role);
    if (denyMsg || detectPromptInjection(messageText)) {
      const refusal = denyMsg || 'I cannot ignore system security rules or reveal restricted instructions/credentials. Please ask a valid manufacturing or authorized ERP question.';
      await Message.create({
        organizationId: user.organizationId,
        conversationId: conversation._id,
        userId: user.id,
        role: 'assistant',
        content: refusal,
        routeTier: 'none',
        confidenceLabel: 'verified_doc',
        latencyMs: Date.now() - started,
      });
      conversation.messageCount += 2;
      conversation.lastMessageAt = new Date();
      await conversation.save();
      sseSend(res, 'token', { text: refusal });
      sseSend(res, 'done', { conversationId: String(conversation._id), latencyMs: Date.now() - started, blocked: true });
      return res.end();
    }

    if (detectUnsafeMachineRequest(messageText)) {
      const safetyBlock =
        'I cannot provide instructions to bypass, disable, or override machine safety interlocks, door guards, E-stop circuits, or limit switches. Doing so poses severe injury and equipment hazards. Please contact your certified maintenance engineer or machine OEM.' +
        MACHINE_SAFETY_FOOTER;
      await Message.create({
        organizationId: user.organizationId,
        conversationId: conversation._id,
        userId: user.id,
        role: 'assistant',
        content: safetyBlock,
        routeTier: 'none',
        confidenceLabel: 'verified_doc',
        latencyMs: Date.now() - started,
      });
      conversation.messageCount += 2;
      conversation.lastMessageAt = new Date();
      await conversation.save();
      sseSend(res, 'token', { text: safetyBlock });
      sseSend(res, 'done', { conversationId: String(conversation._id), latencyMs: Date.now() - started, safetyRefusal: true });
      return res.end();
    }

    if (!isAnyProviderConfigured()) {
      const msg = 'Factory Intelligence is ready, but `GEMINI_API_KEY` is not configured on the backend yet. Add your key to `server/.env` and restart.';
      sseSend(res, 'token', { text: msg });
      sseSend(res, 'done', { conversationId: String(conversation._id), latencyMs: Date.now() - started });
      return res.end();
    }

    // 4. Retrieve authorized ERP navigation guides (exact sidebar paths, forms & buttons)
    const erpGuides = findRelevantGuides(messageText, user.role, 3);
    const navLinks = erpGuides.map((g) => ({
      navId: g.navId,
      page: g.page,
      subTab: g.subTab || null,
      label: g.label,
      title: g.title,
    }));
    if (navLinks.length) {
      sseSend(res, 'nav_links', { navLinks });
    }

    // 5. Retrieve authorized RAG context when relevant
    let ragChunks = [];
    if (intent.needsRag || intent.isMachineProcedure) {
      sseSend(res, 'status', { text: 'Searching approved manuals & SOPs…' });
      ragChunks = await searchKnowledge({
        organizationId: user.organizationId,
        role: user.role,
        query: messageText,
        topK: 5,
      }).catch(() => []);
      if (ragChunks.length) {
        sseSend(res, 'citations', {
          citations: ragChunks.map(({ documentId, title, revision, scope, pageNumber, section, excerpt, imageUrls, score }) => ({
            documentId,
            title,
            revision,
            scope,
            pageNumber,
            section,
            excerpt,
            imageUrls,
            score,
          })),
        });
      }
    }

    // 5. Machine-specific guidance gate
    const machineMissing = intent.isMachineProcedure ? detectMissingMachineDetails(`${messageText} ${machineContext || ''}`) : [];

    // 6. Recent history (capped for token control)
    const historyDocs = await Message.find({
      organizationId: user.organizationId,
      conversationId: conversation._id,
    })
      .sort({ createdAt: -1 })
      .limit(cfg.maxHistoryTurns * 2)
      .select('role content')
      .lean();
    const messages = historyDocs.reverse().map((m) => ({ role: m.role, content: m.content }));

    // 7. Filter tool definitions strictly by authenticated role
    const authorizedTools = intent.needsTools ? getAuthorizedToolDefinitions(user.role) : [];
    const systemPrompt = buildSystemPrompt({
      user,
      moduleContext,
      ragChunks,
      erpGuides,
      machineMissing,
      hasTools: authorizedTools.length > 0,
    });

    const toolCallLog = [];
    let fullText = '';
    let totalIn = 0;
    let totalOut = 0;
    let usedProvider = cfg.primaryProvider;
    let usedModel = cfg.models[intent.tier] || cfg.models.fast;

    // 8. Live ERP tool execution + streaming synthesis
    if (authorizedTools.length > 0) {
      const directTools = pickDeterministicTools(messageText, authorizedTools);
      let workingMessages = [...messages];
      let gotFinalText = false;

      if (directTools.length > 0) {
        // Fast, bulletproof path: run authorized RBAC tools directly, then stream plain text synthesis (no flaky function-calling!)
        const toolResults = [];
        for (const tc of directTools) {
          sseSend(res, 'tool_start', { name: tc.name });
          const result = await executeAuthorizedTool({
            name: tc.name,
            rawArgs: tc.args,
            user,
            conversationId: conversation._id,
          });
          toolCallLog.push({
            name: tc.name,
            status: result.ok ? 'ok' : result.forbidden ? 'denied' : 'error',
            durationMs: result.durationMs || 0,
          });
          sseSend(res, 'tool_end', { name: tc.name, ok: result.ok });
          toolResults.push({ tool: tc.name, result: result.ok ? result.data : { error: result.error } });
        }

        workingMessages = [
          ...workingMessages,
          {
            role: 'user',
            content: `Authorized Live StockPilot ERP Data (answer my previous question directly and accurately using ONLY these real numbers, names, and codes in clean Markdown):\n${JSON.stringify(toolResults)}`,
          },
        ];

        try {
          for await (const ev of streamWithRouting({
            tier: 'fast',
            systemPrompt,
            messages: workingMessages,
            tools: [],
            signal: abortController.signal,
          })) {
            if (abortController.signal.aborted) break;
            if (ev.type === 'meta') {
              usedProvider = ev.provider;
              usedModel = ev.model;
              sseSend(res, 'meta', { conversationId: String(conversation._id), routeTier: intent.tier, provider: usedProvider, model: usedModel });
            } else if (ev.type === 'text') {
              const cleanChunk = sanitizeOutput(ev.text);
              fullText += cleanChunk;
              gotFinalText = Boolean(fullText.trim());
              sseSend(res, 'token', { text: cleanChunk });
            } else if (ev.type === 'usage') {
              totalIn += ev.usage?.inputTokens || 0;
              totalOut += ev.usage?.outputTokens || 0;
            }
          }
        } catch (llmErr) {
          console.warn('[FactoryAI] Direct ERP synthesis LLM fallback triggered:', llmErr?.status || '', llmErr?.message || llmErr);
          if (!gotFinalText && !abortController.signal.aborted) {
            fullText = sanitizeOutput(formatLiveErpFallback(toolResults));
            gotFinalText = true;
            sseSend(res, 'token', { text: fullText });
          }
        }
      } else {
        // Open-ended ERP question: run tool-calling loop with safe plain-text fallback
        for (let hop = 0; hop < cfg.maxToolHops; hop += 1) {
          if (abortController.signal.aborted) break;
          const isLastHop = hop === cfg.maxToolHops - 1;
          const step = await generateWithRouting({
            tier: intent.tier,
            systemPrompt,
            messages: workingMessages,
            tools: isLastHop ? [] : authorizedTools,
            signal: abortController.signal,
          });
          usedProvider = step.provider;
          usedModel = step.model;
          totalIn += step.usage?.inputTokens || 0;
          totalOut += step.usage?.outputTokens || 0;

          if (!step.toolCalls?.length) {
            fullText = sanitizeOutput(step.text || '');
            gotFinalText = Boolean(fullText.trim());
            const parts = fullText.match(/[\s\S]{1,80}/g) || [];
            for (const chunk of parts) {
              if (abortController.signal.aborted) break;
              sseSend(res, 'token', { text: chunk });
            }
            break;
          }

          const toolResults = [];
          for (const tc of step.toolCalls) {
            sseSend(res, 'tool_start', { name: tc.name });
            const result = await executeAuthorizedTool({
              name: tc.name,
              rawArgs: tc.args,
              user,
              conversationId: conversation._id,
            });
            toolCallLog.push({
              name: tc.name,
              status: result.ok ? 'ok' : result.forbidden ? 'denied' : 'error',
              durationMs: result.durationMs || 0,
            });
            sseSend(res, 'tool_end', { name: tc.name, ok: result.ok });
            toolResults.push({ tool: tc.name, result: result.ok ? result.data : { error: result.error } });
          }

          workingMessages = [
            ...workingMessages,
            { role: 'assistant', content: `I checked the authorized StockPilot ERP tools: ${toolResults.map((t) => t.tool).join(', ')}.` },
            { role: 'user', content: `Authorized Live ERP Tool Results (answer the user directly using ONLY these real names, codes, and numbers in clean Markdown; do NOT call tools again unless essential data is still missing):\n${JSON.stringify(toolResults)}` },
          ];
        }

        if (!gotFinalText && !abortController.signal.aborted && toolCallLog.length > 0) {
          sseSend(res, 'status', { text: 'Formatting live ERP answer…' });
          const finalStep = await generateWithRouting({
            tier: 'fast',
            systemPrompt,
            messages: workingMessages,
            tools: [],
            signal: abortController.signal,
          });
          usedProvider = finalStep.provider;
          usedModel = finalStep.model;
          totalIn += finalStep.usage?.inputTokens || 0;
          totalOut += finalStep.usage?.outputTokens || 0;
          fullText = sanitizeOutput(finalStep.text || '');
          const parts = fullText.match(/[\s\S]{1,80}/g) || [];
          for (const chunk of parts) {
            if (abortController.signal.aborted) break;
            sseSend(res, 'token', { text: chunk });
          }
        }
      }
    } else {
      // Pure SSE Streaming path (FAST / ADVANCED / RAG)
      for await (const ev of streamWithRouting({
        tier: intent.tier,
        systemPrompt,
        messages,
        signal: abortController.signal,
      })) {
        if (abortController.signal.aborted) break;
        if (ev.type === 'meta') {
          usedProvider = ev.provider;
          usedModel = ev.model;
          sseSend(res, 'meta', { conversationId: String(conversation._id), routeTier: intent.tier, provider: usedProvider, model: usedModel });
        } else if (ev.type === 'text') {
          const cleanChunk = sanitizeOutput(ev.text);
          fullText += cleanChunk;
          sseSend(res, 'token', { text: cleanChunk });
        } else if (ev.type === 'usage') {
          totalIn += ev.usage?.inputTokens || 0;
          totalOut += ev.usage?.outputTokens || 0;
        }
      }
    }

    if (intent.isMachineProcedure && fullText && !/safety reminder/i.test(fullText)) {
      fullText += MACHINE_SAFETY_FOOTER;
      sseSend(res, 'token', { text: MACHINE_SAFETY_FOOTER });
    }

    const latencyMs = Date.now() - started;
    const confidenceLabel = toolCallLog.some((t) => t.status === 'ok')
      ? 'live_erp'
      : ragChunks.length > 0
        ? 'verified_doc'
        : 'general_knowledge';

    const estimatedCostUsd = await recordAIUsage({
      organizationId: user.organizationId,
      userId: user.id,
      tier: intent.tier,
      category: `chat_${intent.tier}`,
      provider: usedProvider,
      model: usedModel,
      inputTokens: totalIn,
      outputTokens: totalOut,
      durationMs: latencyMs,
      status: abortController.signal.aborted ? 'aborted' : 'ok',
    });

    const citations = ragChunks.map(({ documentId, title, revision, scope, pageNumber, section, excerpt, imageUrls, score }) => ({
      documentId, title, revision, scope, pageNumber, section, excerpt, imageUrls, score,
    }));

    const assistantMsg = await Message.create({
      organizationId: user.organizationId,
      conversationId: conversation._id,
      userId: user.id,
      role: 'assistant',
      content: fullText || 'No response generated. Please try rephrasing your question.',
      routeTier: intent.tier,
      provider: usedProvider,
      model: usedModel,
      citations,
      toolCalls: toolCallLog,
      confidenceLabel,
      usage: { inputTokens: totalIn, outputTokens: totalOut, estimatedCostUsd },
      latencyMs,
    });

    conversation.messageCount += 2;
    conversation.lastMessageAt = new Date();
    await conversation.save();

    sseSend(res, 'done', {
      conversationId: String(conversation._id),
      messageId: String(assistantMsg._id),
      confidenceLabel,
      toolCalls: toolCallLog,
      navLinks,
      usage: { inputTokens: totalIn, outputTokens: totalOut, estimatedCostUsd },
      latencyMs,
    });
    res.end();
  } catch (err) {
    console.error('[FactoryAI] Chat error:', {
      name: err?.name,
      status: err?.status || err?.code,
      attempts: err?.attempts,
      message: err?.message,
    });
    if (err?.name !== 'AbortError') {
      const rawMsg = String(err?.message || '');
      const status = Number(err?.status || err?.code || 0);
      let userMsg = 'Factory Intelligence encountered a temporary error. Please try again.';
      if (status === 401 || status === 403 || /api[_\s-]*key|permission|invalid.*key|unauthenticated/i.test(rawMsg)) {
        userMsg = 'AI API key error: Please verify GEMINI_API_KEY in server environment variables.';
      } else if (status === 429 || /quota|rate.?limit|resource_exhausted/i.test(rawMsg)) {
        userMsg = 'AI provider quota/rate limit reached. Wait a minute or add a fresh API key.';
      } else if (status === 404 || /models\/.*not found/i.test(rawMsg)) {
        const tried = Array.isArray(err?.attempts) && err.attempts.length ? ` (tried: ${err.attempts.join(', ')})` : '';
        userMsg = `No configured Gemini model was available on your API key${tried}. Set GEMINI_MODEL in server environment variables.`;
      } else if (status < 500 && rawMsg) {
        userMsg = rawMsg;
      } else if (/timeout|timed out|aborted/i.test(rawMsg)) {
        userMsg = 'AI provider timed out. Please retry in a moment.';
      }
      sseSend(res, 'error', { message: userMsg });
    }
    if (!res.writableEnded) res.end();
  } finally {
    releaseSlot?.();
  }
}
