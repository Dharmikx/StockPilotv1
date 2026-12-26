# AI_ARCHITECTURE_AUDIT.md
## StockPilot ERP — Current Architecture Audit (Source-Grounded)

> **Status:** Pre-implementation audit (Phase 0). **No existing source code or MongoDB schemas were modified.**

---

## 1. Repository & Stack Summary

| Layer | Actual Implementation | Key Files |
|---|---|---|
| **Runtime & Module System** | Node.js ESM (`"type": "module"`), JavaScript only (no TypeScript on backend; two `.tsx` intro components on frontend) | `package.json`, `server/package.json`, `client/package.json` |
| **Backend Framework** | Express `4.21.2` with `helmet`, `compression`, `cors`, `cookie-parser`, `express-rate-limit`, `zod`, `multer` | `server/src/app.js`, `server/src/index.js` |
| **Database** | MongoDB + Mongoose `8.9.5` (replica-set transactions via `session.withTransaction`) | `server/src/lib/db.js`, `server/src/lib/operations.js` |
| **Auth & RBAC** | HttpOnly JWT cookie (`sp_token`), `sessionVersion` revocation, L1/Redis auth cache (`auth:<userId>`), `permit(...roles)`, `permitCreate(key)`, strict `organizationId` scoping | `server/src/middleware/auth.js`, `server/src/routes/api.js` |
| **Caching Layer** | Multi-tier L1 LRU (`MAX_L1 = 12000`) + optional Upstash Redis REST (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), non-blocking writes, 800 ms AbortSignal timeout, singleflight coalescing, synchronous org-version bump | `server/src/lib/cache.js` |
| **Frontend** | React `18.3.1` + Vite `6.4.6`, lazy-loaded module suites, `recharts`, `lucide-react`, `jspdf`, `xlsx`, hash-based SPA navigation (`#/module/...`) | `client/src/App.jsx`, `client/src/config/navigation.js`, `client/src/lib/api.js` |
| **File Storage** | Cloudinary REST upload/destroy (PDF/images) | `server/src/lib/cloudinary.js` |
| **Current Hosting** | Client on Vercel (`client/vercel.json` rewrites `/api/:path*` to separate Vercel backend `stock-pilotv1-fkic.vercel.app`) + persistent Node server mode (`server/src/index.js`) | `client/vercel.json`, `server/vercel.json` |
| **Tests** | Node built-in test runner (`node --test tests/*.test.js`), **46/46 passing** | `server/tests/*.test.js` |

---

## 2. Existing Backend Structure (Actual)

```text
server/
  index.js                        # Serverless entry re-exporting src/app.js
  src/
    app.js                        # Express app, Helmet, CORS, rate limiters, /api mounting
    index.js                      # Standalone HTTP server entry (non-Vercel)
    middleware/
      auth.js                     # JWT verification, L1/Redis auth + featureFlags cache, permit()
    lib/
      accounting.js               # Double-entry, GST invoice math, Trial Balance/P&L/B/S, bill outstandings
      cache.js                    # L1 LRU + optional Upstash Redis REST + singleflight
      cloudinary.js               # Signed Cloudinary upload/delete
      db.js                       # Cached Mongoose connector (pool 10 Vercel / 50 persistent)
      docExtractor.js             # Existing Gemini invoice/bill OCR pipeline (MUST BE PRESERVED)
      docPreprocess.js            # Magic-byte validation, SHA-256 hash, PDF text layer via unpdf
      enrich.js                   # O(N) batched $in hash-map join helper
      errors.js                   # HttpError, bad(), asyncRoute()
      mail.js                     # Verification & reset emails (SMTP)
      operations.js               # owned(), moveStock(), transaction(), validId()
      payroll.js                  # Leave days, payslip calculation, HR defaults
      peopleSync.js               # In/Out hours, OT calc, Production->Attendance sync, Operator<->Employee<->User
      quality.js                  # OK/reject/rework split & dispatchable math
      routing.js                  # Setup transfer math
      sequence.js                 # Atomic SequenceCounter generator
      stock.js                    # Integer stock & PO total helpers
      toolSync.js                 # Toolroom <-> Product sync
    models/
      index.js                    # Core ERP, Production, Quality, Toolroom, Planning, Documents, SequenceCounter
      finance.js                  # AccountGroup, Ledger, CostCategory, CostCentre, FinanceBudget, Currency, Voucher
      hr.js                       # Department, Shift, Employee, Attendance, Holiday, LeaveRequest, PayrollRun, ...
    routes/
      api.js                      # Auth, Company, Team, Masters, PO, SO, JobWork, Batches, Production, QC, Toolroom, Planning, Dashboard
      crud.js                     # /products/lookup, GoodsReceipt (GRN), audited PATCH/DELETE endpoints
      documents.js                # AI PDF/Image invoice extraction & posting pipeline
      finance.js                  # Tally bootstrap, link-options, vouchers, GST invoices, statements, BRS, TDS
      hr.js                       # Worker portal, employees, attendance, leaves, payroll, admin
    modules/
      production-v2/              # Fast shopfloor entry, setup transfer, delay risk, AI photo/voice draft, Ask Production
      quality-v2/                 # Tolerance inspection, NCR, lot trace, gauges, CAPA, AI drafts
      maintenance-v2/             # Breakdowns, PM checklists, MTTR/MTBF, AI draft
      toolroom-v2/                # Dies/moulds, stroke counter
      stores-v2/                  # IQC holds, ABC/slow-dead, counts, reorder
      finance-v2/                 # 3-way match, bank CSV, GSTR-2B, MSME 45d, Tally XML
      hr-v2/                      # Attendance flags, pre-payroll guards, skill matrix, AI notice draft
      owner-v2/                   # Unified Factory Today, Order-360 costing, strict Ask ERP
```

---

## 3. Existing AI Implementations Found (MUST Preserve & Not Break)

| Module | File | Current Provider / Method | Status |
|---|---|---|---|
| **Invoice / Bill OCR Extraction** | `server/src/lib/docExtractor.js` + `server/src/routes/documents.js` | `@google/genai` (`^3.11.1`) using `GEMINI_API_KEY` + `unpdf` text layer + structured JSON schema + self-learning `ExtractionLearning` | **Sacred — keep intact** |
| **Production v2 Photo/Voice Draft & Ask** | `server/src/modules/production-v2/services/ai.service.js` | `@google/genai` with model candidate list + deterministic Hinglish/English fallback (`parseNaturalProductionNote`, `fallbackClassifyQuestion`) | Preserve; Factory Intelligence can reuse read services |
| **Owner v2 Ask ERP** | `server/src/modules/owner-v2/routes.js` | Deterministic regex intent whitelist (`classifyOwnerQuestionIntent`) + `buildOwnerSummary` | Preserve; Factory Intelligence reuses `buildOwnerSummary` & `buildOrder360Trace` |
| **Quality v2 / HR v2 / Maintenance v2 AI Helpers** | `quality-v2/routes.js`, `hr-v2/routes.js`, `maintenance-v2/routes.js` | Inline `@google/genai` calls for drafting CAPA / notices / breakdown tickets | Preserve; do not break |

**Key Observation:** `@google/genai` (`^3.11.1`) and `unpdf` (`^3.1.0`) and `multer` (`^2.5.0`) are already installed! **We do not need heavy new dependencies** for Phase 1–2.

---

## 4. Existing Authentication, RBAC & Multi-Tenant Model

All roles in `server/src/models/index.js`:
- **Executive:** `owner`, `admin`
- **HR:** `hr_manager`, `hr_executive`
- **Finance:** `finance_manager`, `accountant`
- **Production:** `production_manager`, `production_supervisor`, `production_user`
- **Quality:** `quality_manager`, `qc_inspector`
- **Stores:** `store_manager`, `store_supervisor`, `store_user`
- **Self-Service / Read-Only:** `worker`, `viewer`

**Existing Middleware Strengths:**
- `auth` verifies HttpOnly JWT cookie (`sp_token`), checks `sessionVersion` against DB/cache, attaches `req.user = { id, organizationId, role, permissions }` and `req.featureFlags`.
- `worker` role is explicitly blocked in `api.js` from everything except `/notifications`, `/company`, `/hr/worker-portal`, `/hr/leaves`, `/hr/tickets`, `/hr/announcements`.
- `viewer` role is blocked except `/bootstrap`, `/notifications`, `/company`.
- All AI endpoints mounted under `/api/ai` in `server/src/app.js` MUST pass through `auth` (never trust `organizationId` or `role` from request body or LLM).

**Existing Gaps / Risks Relevant to AI:**
1. **`worker` route whitelist:** Currently `/api/v2/*` routers sit in `app.js` *before* `api.js`'s `worker` restriction middleware. Our new `/api/ai` router must enforce its own strict role/permission checks per tool and endpoint (never rely solely on `api.js` middleware!).
2. **Duplicate AI rate limiter:** `app.js` has one in-memory `express-rate-limit` covering AI/OCR routes (60 req / 10 min). Under serverless Vercel, in-memory rate limits reset per instance; multi-tenant AI chat needs **Redis/DB-backed per-user and per-org limits** + **token quotas**.
3. **Inline `@google/genai` duplication:** Five modules instantiate `GoogleGenAI` directly without shared token/cost accounting, concurrency caps, or provider abstraction. The new `server/src/modules/ai/` layer will centralize this for Factory Intelligence without disturbing existing callers.
4. **No background job queue yet:** There is no BullMQ/Redis worker or SQS in the repo. Document ingestion (chunking + embeddings) on Vercel serverless must either run in small bounded batches or via a lightweight standalone worker process / Node cron when deployed outside Vercel.
5. **Client-to-API proxy hop on Vercel:** `client/vercel.json` rewrites `/api/:path*` to `stock-pilotv1-fkic.vercel.app`, which can buffer or time out SSE streaming! Moving the frontend to Cloudflare Pages (direct `VITE_API_URL`) and running the Node backend on a persistent host (VPS/Render/Railway/Fly.io in Mumbai `ap-south-1`) solves both **SSE streaming** and **cold starts**.
6. **Existing schema warning:** Mongoose prints a duplicate index warning on `LeaveRequest` (`{organizationId:1, employeeId:1, createdAt:-1}`). Existing schemas will NOT be altered by the AI module.
