# AI_IMPLEMENTATION_ROADMAP.md
## Factory Intelligence — Phased Delivery & Verification Plan

Each phase is independently testable and ships safely without disrupting existing StockPilot ERP modules.

---

## Phase 0 — Architecture Audit (CURRENT — COMPLETE)
- [x] Full codebase audit of Express backend, Mongoose models, auth/RBAC, caching, Gemini PDF OCR, v2 modules, React frontend, and Vercel deployment.
- [x] Six pre-implementation design docs written under `docs/ai/`.
- [ ] **GATE:** Owner approval to proceed to Phase 1.

---

## Phase 1 — AI Foundation (Provider Layer + SSE Streaming + History + Usage)
**Deliverables:**
- `server/src/modules/ai/config/ai.config.js`
- `server/src/modules/ai/providers/{base,gemini,openai}.provider.js`
- `server/src/modules/ai/models/index.js` (`Conversation`, `Message`, `AIUsage`, `AIQuotaConfig`, `AIActionLog`)
- `server/src/modules/ai/services/{modelRouter,intent,context,usage,chat}.service.js`
- `server/src/modules/ai/middleware/{aiAuth,aiRateLimit}.js`
- `server/src/modules/ai/routes.js` (`POST /api/ai/chat` SSE, `GET/POST/DELETE /api/ai/conversations`, `GET /api/ai/usage`)
- Mount `/api/ai` in `server/src/app.js` + add `factoryAI` feature flag.
- Frontend floating assistant shell (`FactoryIntelligence.jsx`, `useFactoryAI.js`, `ChatMessages.jsx`, `ConversationSidebar.jsx`) with streaming Markdown, tables, code blocks, copy, regenerate, cancel, full-screen toggle, mobile layout.

**Exit Criteria:**
- Authenticated user can chat with streaming SSE; history persists; tokens/costs log to `AIUsage`; provider fallback & timeout work; existing 46 tests + Vite build pass.

---

## Phase 2 — Security Hardening & Tool Registry Skeleton
**Deliverables:**
- `server/src/modules/ai/tools/registry.js` (RBAC filter + Zod input validation + sensitive-field redaction + `AIActionLog`).
- `server/src/modules/ai/services/safety.service.js` (prompt-injection framing, machine-safety checks, output secret sanitizer).
- Comprehensive security tests (`server/tests/ai-security.test.js`):
  - Logged-out / invalid JWT rejected.
  - Operator / worker denied salary, profit, bank details.
  - Production role denied restricted finance/HR data.
  - Company A cannot read Company B conversations, usage, or ERP records.
  - Prompt injection cannot invoke unauthorized tools.
  - Conversation ownership isolation enforced.

**Exit Criteria:** 100% security tests green before connecting live ERP tools or RAG uploads.

---

## Phase 3 — Manufacturing Knowledge Engine (RAG)
**Deliverables:**
- `KnowledgeDocument` + `KnowledgeChunk` models & Atlas Vector Search index definition (plus non-Atlas cosine fallback).
- `server/src/modules/ai/services/rag.service.js`: upload validation (magic bytes, SHA-256 dedupe, 10 MB), Cloudinary archive, PDF (`unpdf`) / DOCX / TXT extraction, chunking, batched embeddings, metadata indexing, approval status filtering.
- `server/src/modules/ai/tools/knowledge.tools.js` (`searchManuals`, `searchSOPs`).
- Knowledge Base management tab inside `FactoryIntelligence` UI (for authorized roles).
- Citation rendering (document title, revision, page number, section) + honesty badge (`Verified Documentation` vs `General Engineering Knowledge`).

**Exit Criteria:** Uploaded sample CNC/SOP PDF is ingested, retrieved with citations, tenant-isolated, and answers distinguish verified manual content from general knowledge.

---

## Phase 4 — Live ERP Data Intelligence (Read-Only Tools)
**Deliverables:**
- Reuse existing ERP services/aggregations (zero duplicate business logic!):
  - `production.tools.js` (live today output, setup balances, machine downtime, delay risks)
  - `inventory.tools.js` (stock balances, low stock, consumption, open POs/GRNs)
  - `quality.tools.js` (inspections, NCRs, rejection rate, defect Pareto)
  - `orders.tools.js` (SO/PO/JW details, pending orders, **Order-360 Costing** via `owner-v2/order360.service.js`)
  - `finance.tools.js` (receivables/payables via `computeBillOutstandings`, P&L/voucher summaries via `computeLedgerBalances`)
  - `hr.tools.js` (attendance summary for HR/Owner; **self-service own-only** for `worker`)
- Integration tests verifying actual DB numbers, missing-data disclosure (never fabricating actual cost), and RBAC enforcement across all tools.

**Exit Criteria:** Answering *"Analyze PMI Engineering Screw Jack 100 pcs order cost"* returns exact ERP-backed material/labour/machine/QC/scrap figures and explicitly flags any missing inputs.

---

## Phase 5 — Machine-Specific Guidance, Diagrams & Context Awareness
**Deliverables:**
- Active module context awareness in floating widget (e.g., inside `Production Records`, `Inspections`, `Finance & Tally`, `Inventory`) — strictly filtered by permissions.
- Machine-specific interactive clarification flow (manufacturer, model, controller + version, coordinate system) using existing `Machine` records.
- Extracted genuine manual diagram/image display inside chat citations (no fake generated screenshots).
- Enhanced formatted analytics tables & CSV/report export button in chat responses.

**Exit Criteria:** Asking *"How do I change X coordinate in my CNC program?"* prompts for missing machine/controller info, then gives cited, safety-guarded step-by-step guidance.

---

## Phase 6 — Controlled AI Agent Actions (Human-in-the-Loop)
**Deliverables:**
- `server/src/modules/ai/services/agent.service.js`.
- Read-to-draft workflows: draft Purchase Request/Indent, draft Production Plan suggestion, generate shift/daily management summary PDF, maintenance reminders.
- `ToolConfirmationCard.jsx` preview/confirm UI: **no DB write ever occurs until an authorized user explicitly clicks Approve**, backend re-validates role + schema, executes existing ERP service, and records `AIActionLog`.

**Exit Criteria:** Full approval workflow audited end-to-end; zero autonomous voucher/payroll/stock mutations possible.
