# AI_COST_AND_SCALABILITY.md
## Factory Intelligence — Hosting, Cost Controls & Scaling Analysis

---

## 1. Current Vercel Deployment Assessment

| Capability | Vercel Serverless (Current) | Persistent Node.js Server (VPS / Railway / Render / Fly.io) |
|---|---|---|
| **SSE Streaming (`POST /api/ai/chat`)** | ⚠️ Hobby/Pro function timeouts & `client/vercel.json` rewrite proxy can buffer or cut streams mid-response | ✅ Native unbuffered HTTP/1.1 & HTTP/2 streaming, zero proxy hop |
| **Background PDF/Manual Ingestion (RAG)** | ❌ Serverless kills work after response returns (no persistent worker) | ✅ Async in-process queue (or separate worker container) + Redis/BullMQ when scaling |
| **L1 LRU Cache (`server/src/lib/cache.js`)** | ⚠️ Cold-starts lose L1 cache constantly | ✅ Warm L1 cache (<1 ms hits) shared across all concurrent users |
| **MongoDB Connection Pool** | `maxPoolSize: 10` per short-lived container | `maxPoolSize: 50` warm persistent pool |
| **Rate Limits & Concurrency Guards** | ⚠️ In-memory resets per instance (requires Upstash Redis) | ✅ Works in-memory on single node; Upstash Redis for multi-instance horizontal scale |

**Recommended Minimal Deployment (No Microservice Rewrite):**
- **Frontend:** **Cloudflare Pages** (global CDN, free tier, instant static Vite delivery) pointing `VITE_API_URL` directly at your API domain (eliminates the extra Vercel rewrite hop!).
- **Backend API:** **Single persistent Node.js server** in the **same cloud region as MongoDB Atlas** (e.g., Mumbai `ap-south-1`).
- **Cache / Rate Limit / Concurrency (Multi-instance 10k+ users):** **Upstash Redis** (already integrated in `server/src/lib/cache.js`!).
- **Optional Dedicated Worker (Phase 3 at scale):** Same codebase started with `WORKER_MODE=true` to process queued `KnowledgeDocument` ingestion jobs without touching API latency.

---

## 2. Token & Cost Control Architecture

1. **Smart Model Routing:** ~70% of routine shopfloor/greeting/simple ERP queries route to the **FAST / TOOL** tier instead of expensive reasoning models.
2. **Strict Context Budgeting:**
   - Never dump full ERP collections into prompts.
   - Tool responses capped at compact JSON summaries (≤ 16 KB per tool).
   - Conversation history truncated to last **10 turns** + compact rolling summary for long threads.
   - RAG retrieves top **5–6 relevant chunks** (~4,000 tokens max), never full 200-page manuals.
3. **Embedding Batching & Deduplication:**
   - SHA-256 `fileHash` prevents re-embedding duplicate PDFs inside an organization.
   - Chunks embedded in batches of 50 with retry + exponential backoff.
4. **Disconnect Cancellation:**
   - If the user closes the chat or clicks Stop, `req.on('close')` aborts the upstream provider call immediately.
5. **Per-Company Quotas (`AIQuotaConfig`):**
   - Configurable `monthlyTokenLimit`, `dailyUserRequestLimit`, and `maxConcurrentRequests` tracked in `AIUsage`.
   - Independent from ERP subscription billing so AI add-on tiers can be launched later without touching billing tables.

---

## 3. Infrastructure Estimates (Illustrative Scaling Tiers)

| Scale Tier | Active Companies / Users | Hosting Recommendation | Cache & Vector Store | Typical Bottleneck |
|---|---|---|---|---|
| **Launch (0–100 orgs)** | ~500 users | 1 persistent Node server (2 vCPU / 4 GB RAM) + Cloudflare Pages | L1 LRU + MongoDB Atlas M10 (Atlas Vector Search or cosine fallback) | Provider API RPM |
| **Growth (100–500 orgs)** | ~5,000 users | 2–3 Node API instances + 1 background ingestion worker + Cloudflare Pages | Upstash Redis (shared rate-limit/cache/concurrency) + MongoDB Atlas M30 | PDF ingestion bursts |
| **Scale (1,000+ orgs)** | 10,000+ users | Horizontally scaled API + BullMQ/Redis workers + CDN | Redis Cluster + MongoDB Atlas M50+ w/ dedicated Vector Search nodes | Token budget & vector index RAM |

*Note: Exact AI API dollar spend depends on provider pricing at deployment time, configured model names in `server/.env`, and per-company token usage limits.*

---

## 4. Environment Variables Required (Preview)

```env
# Existing (preserved unchanged)
GEMINI_API_KEY=...
GEMINI_MODEL=...
MONGODB_URI=...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
UPSTASH_REDIS_REST_URL=...       # Optional, recommended for multi-instance scale
UPSTASH_REDIS_REST_TOKEN=...

# New — Factory Intelligence AI (all optional with safe defaults)
AI_ENABLED=true
AI_PRIMARY_PROVIDER=gemini       # gemini | openai
AI_FALLBACK_PROVIDER=            # optional: openai | gemini
AI_MODEL_FAST=gemini-2.5-flash
AI_MODEL_ADVANCED=gemini-2.5-pro
AI_MODEL_RAG=gemini-2.5-flash
AI_MODEL_TOOL=gemini-2.5-flash
AI_EMBED_MODEL=text-embedding-004
OPENAI_API_KEY=                  # Optional fallback provider
OPENAI_BASE_URL=https://api.openai.com/v1
AI_DEFAULT_MONTHLY_TOKENS=2000000
AI_MAX_CONCURRENT_PER_ORG=5
AI_REQUEST_TIMEOUT_MS=25000
```
