# AI_SYSTEM_DESIGN.md
## Factory Intelligence — Modular AI Manufacturing Intelligence Architecture

> Integrates **around** StockPilot ERP as an isolated module (`server/src/modules/ai/` + `client/src/features/ai-assistant/`). Zero changes to existing ERP schemas or business logic.

---

## 1. High-Level Architecture

```mermaid
flowchart LR
  UI["Floating Factory Intelligence UI\n(React + SSE Reader)"] -->|"POST /api/ai/chat (SSE)\nHttpOnly sp_token"| GW["AI Gateway Router\n(auth + RateLimit + OrgGuard)"]
  GW --> INT["Intent & Complexity Router\n(modelRouter.service.js)"]
  INT -->|"Fast / General Q"| P1["Provider Layer\n(Gemini / OpenAI / Fallback)"]
  INT -->|"Technical / SOP / Manual"| RAG["Manufacturing RAG\n(rag.service.js + Vector Search)"]
  INT -->|"Live ERP / Order-360"| TOOLS["Permission-Checked Tool Registry\n(tools/*.tool.js)"]
  TOOLS -->|"Reuses existing services\n(buildOwnerSummary, buildOrder360Trace,\ncomputeLedgerBalances, etc.)"| DB[("MongoDB\n(Existing ERP + New AI Collections)")]
  RAG -->|"Org-scoped + Global Verified"| VDB[("KnowledgeChunk\n(Atlas Vector Search / Cosine Fallback)")]
  RAG --> P1
  TOOLS --> P1
  P1 -->|"Token & Cost Telemetry"| USE[("AIUsage + AIActionLog")]
  P1 -->|"SSE token stream + citations"| UI
```

---

## 2. Exact Proposed Folder Structure

### Backend (`server/src/modules/ai/`) — JavaScript ESM Only
```text
server/src/modules/ai/
  config/
    ai.config.js               # Env-driven provider keys, model names, quotas, pricing table, safety flags
  providers/
    base.provider.js           # Shared interface: generate(), stream(), embed(), health()
    gemini.provider.js         # @google/genai adapter (streaming SSE, tool calling, text-embedding-004)
    openai.provider.js         # Optional OpenAI-compatible adapter (fetch-based, zero extra SDK bloat)
  models/
    index.js                   # Conversation, Message, AIUsage, KnowledgeDocument, KnowledgeChunk, AIActionLog, AIQuotaConfig
  middleware/
    aiAuth.js                  # Enforces auth, active org, feature flag (factoryAI), worker restrictions, per-org/user quota
    aiRateLimit.js             # Sliding-window rate limit (L1 + Upstash Redis when configured)
  services/
    modelRouter.service.js     # Routes FAST / ADVANCED / RAG / TOOL tiers + fallback + timeout + backoff
    intent.service.js          # Hybrid classifier: deterministic keywords + fast LLM JSON intent
    context.service.js         # Builds minimal prompt context (role, module hint, recent turns, citations, redaction)
    chat.service.js            # Orchestrates SSE streaming, tool loop (max 3 hops), persistence, cancellation
    usage.service.js           # Token, latency, provider, estimated USD/INR cost accounting
    rag.service.js             # Upload validation, PDF/DOCX/TXT extraction, chunking, batched embeddings, Atlas Vector Search + JS cosine fallback
    safety.service.js          # Machine-specific guidance guardrails, missing-details check, prompt-injection defense
    agent.service.js           # Phase 6: Proposal -> Permission Check -> User Preview/Confirm -> Audit Log -> Execute
  tools/
    registry.js                # Controlled tool registry (Zod input schema + allowedRoles + fieldFilter + audit logger)
    production.tools.js        # getProductionSummary, getDelayedWorkOrders, getMachineDowntime, getSetupBalances
    inventory.tools.js         # getInventoryStatus, getLowStockAlerts, getMaterialConsumption, getPendingPOs
    quality.tools.js           # getQualityReport, getOpenNCRs, getInspectionSummary, getRejectionReasons
    orders.tools.js            # getOrderDetails, getPendingOrders, getOrder360Cost (reuses owner-v2/order360.service.js)
    finance.tools.js           # getReceivablesPayables, getProfitSummary, getVoucherSummary (strict finance/owner roles)
    hr.tools.js                # getAttendanceSummary, getMySelfServiceSummary (worker gets ONLY own data!)
    knowledge.tools.js         # searchManuals, searchSOPs
  routes.js                    # Express router mounted at /api/ai
```

### Frontend (`client/src/features/ai-assistant/`) — React JSX Only
```text
client/src/features/ai-assistant/
  FactoryIntelligence.jsx      # Floating trigger button + expandable drawer + full-screen workspace
  components/
    ChatMessages.jsx           # Safe markdown renderer, tables, code blocks, citations, verified manual images
    ConversationSidebar.jsx    # New chat, history list, rename/delete (owner-checked)
    ToolConfirmationCard.jsx   # Phase 6 preview/approve card for proposed actions
    KnowledgeBasePanel.jsx     # Upload/manage PDF/TXT manuals & SOPs (admin/engineering/quality roles)
  useFactoryAI.js              # SSE streaming hook, AbortController cancellation, context detection, regenerate
```

---

## 3. Model Routing Strategy (Env-Configurable, Never Hardcoded)

| Route Tier | When Selected | Env Variable | Example Default | Max Output Tokens |
|---|---|---|---|---|
| **FAST** | Greetings, definitions, short summaries, simple manufacturing terms | `AI_MODEL_FAST` | `gemini-2.5-flash-lite` / `gemini-2.5-flash` | 1024 |
| **ADVANCED** | Complex engineering reasoning, root cause analysis, multi-order reports, troubleshooting | `AI_MODEL_ADVANCED` | `gemini-2.5-pro` / configurable | 4096 |
| **RAG** | Technical manuals, CNC controller steps, SOPs, standards, machine alarms | `AI_MODEL_RAG` | `gemini-2.5-flash` | 2048 |
| **TOOL** | Live ERP queries (production, stock, QC, orders, receivables, attendance) | `AI_MODEL_TOOL` | `gemini-2.5-flash` | 2048 |
| **EMBED** | Document chunking & semantic retrieval | `AI_EMBED_MODEL` | `text-embedding-004` | N/A |

Fallback chain: `primary provider (Gemini)` → retry with exponential backoff (429/5xx, max 2 retries) → `secondary provider (OpenAI-compatible)` if `OPENAI_API_KEY` is configured → graceful degraded message (never crashes ERP).

---

## 4. Machine-Specific Safety & Guidance Protocol

Before answering any machine/controller procedure (e.g., *"Change X coordinate in CNC program"*):
1. `safety.service.js` checks whether the prompt or active ERP machine context provides:
   - **Manufacturer** (e.g., Haas, Fanuc, Siemens, DMG, LMW)
   - **Model** & **Controller + Version** (e.g., Fanuc 0i-TF, Siemens SINUMERIK 828D)
   - **Operation / Coordinate System** (G54–G59, wear offset vs geometry offset vs program edit)
2. If missing, the AI **asks for those exact details** instead of guessing controller menus/keys.
3. Structured output always includes:
   - Problem understanding & missing info check
   - Technical explanation & source citations (document name, page, section)
   - Verified step-by-step guidance (only from retrieved manuals — **never fabricated button names**)
   - **Safety precautions** (program backup, E-stop awareness, never bypass interlocks, never edit a running cycle without approved safe procedure)
   - Verification (single-block / dry run / graphics simulation / qualified engineer sign-off).
4. **Honesty badges:** clearly separates `Verified Documentation`, `General Engineering Knowledge`, `Inference`, and `Unverified / Consult Engineer`.

---

## 5. Manufacturing Knowledge Engine (RAG)

```text
Upload PDF/DOCX/TXT (multer, max 10 MB, magic-byte check)
  -> Store raw file in Cloudinary (org-scoped folder: stockpilot/ai-knowledge/<orgId>/)
  -> Create KnowledgeDocument (status: 'queued')
  -> Background Extraction (unpdf for PDF, XML/zip-safe reader for DOCX, UTF-8 for TXT)
  -> Clean & Split (semantic chunks ~800 tokens, 120-token overlap, preserving pageNumber & heading)
  -> Batch Embeddings (e.g. 50 chunks/batch, retry/backoff)
  -> Store in KnowledgeChunk with metadata (orgId, visibility: 'org'|'global', machineMfr, controller, revision, approvalStatus, accessRoles)
  -> Mark KnowledgeDocument (status: 'ready')
```

**Retrieval:**
- **Primary:** MongoDB Atlas Vector Search (`$vectorSearch` on `KnowledgeChunk.embedding` with mandatory pre-filter `{ organizationId: { $in: [req.user.organizationId, GLOBAL_ORG_ID] }, accessRoles: req.user.role, approvalStatus: 'approved' }`).
- **Local/Non-Atlas Fallback:** Filtered candidate scan (metadata-matched chunks only, capped at 500) + fast JS cosine similarity + keyword boost.
- **Citations:** Every chunk returns `{ documentId, title, revision, pageNumber, section, excerpt }`. Verified manual images extracted/archived in Cloudinary can be referenced by signed URL only if the user is authorized for that document.

---

## 6. Streaming & Concurrency

- **Endpoint:** `POST /api/ai/chat` returns `Content-Type: text/event-stream` with events:
  - `meta` (`conversationId`, `routeTier`, `model`)
  - `tool_start` / `tool_end` (human-readable status, e.g. *"Checking open Work Orders…"*)
  - `token` (incremental text delta)
  - `citations` (source list)
  - `proposal` (Phase 6 confirmable action preview)
  - `done` (`messageId`, `usage`, `latencyMs`)
  - `error` (safe message, never stack traces or secrets)
- **Cancellation:** Client disconnect (`req.on('close')`) aborts the upstream provider `AbortController` immediately to save tokens!
- **Per-org concurrency semaphore:** Prevents one company from exhausting shared provider RPM/TPM (configurable via `AI_MAX_CONCURRENT_PER_ORG`, default `5`).

---

## 7. Files to Create vs Existing Files to Modify

### Exact Existing Files Requiring Minimal, Non-Breaking Edits
| File | Exact Minimal Change | Impact on Existing ERP |
|---|---|---|
| `server/src/app.js` | Mount `app.use('/api/ai', auth, aiRouter)` (1 import + 1 line) | **Zero impact** on existing routes |
| `server/src/models/index.js` | Add `factoryAI: { type: Boolean, default: true }` inside `featureFlagsSchema` (backward compatible default `true`) | **Zero breaking change** |
| `client/src/config/navigation.js` | Add `factoryAI` entry in `FEATURE_META` so Owners can toggle AI on/off in Settings | **Zero breaking change** |
| `client/src/App.jsx` | Lazy-load `<FactoryIntelligence />` floating button (passes current `page`, `user`, `request`, `featureFlags`) | **Zero impact** on initial bundle or existing pages |
| `server/.env.example` | Document new optional AI env vars | Docs only |

> **Zero edits** to `docExtractor.js`, `documents.js`, `api.js`, `crud.js`, `finance.js`, `hr.js`, `accounting.js`, `peopleSync.js`, or any existing ERP MongoDB collection schema!
