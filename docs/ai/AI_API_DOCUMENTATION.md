# AI_API_DOCUMENTATION.md
## Factory Intelligence AI — REST & SSE Endpoint Reference

All endpoints are mounted under `/api/ai` in `server/src/app.js` and protected by the existing `auth` middleware (`sp_token` HttpOnly cookie + active organization + `featureFlags.factoryAI !== false`).

---

## 1. Health
- **`GET /api/ai/health`**
  - Returns `{ ok, enabled, configured, primaryProvider, modelFast, role }`.

## 2. Streaming Chat (SSE)
- **`POST /api/ai/chat`** *(Rate limit: 30 req/min per org+user; viewers blocked)*
  - Body: `{ conversationId?: string, message: string, moduleContext?: string, machineContext?: string }`
  - Response: `Content-Type: text/event-stream`
  - Events:
    - `meta`: `{ conversationId, routeTier, provider?, model? }`
    - `status`: `{ text }`
    - `tool_start`: `{ name }`
    - `tool_end`: `{ name, ok }`
    - `citations`: `{ citations: [{ documentId, title, revision, scope, pageNumber, section, excerpt, imageUrls, score }] }`
    - `token`: `{ text }`
    - `done`: `{ conversationId, messageId, confidenceLabel, toolCalls, usage, latencyMs }`
    - `error`: `{ message }`

## 3. Conversations (Owner-Isolated)
- **`GET /api/ai/conversations`** — Lists up to 50 active conversations for the current user & org.
- **`POST /api/ai/conversations`** — Body: `{ title?, moduleContext? }`. Creates a conversation.
- **`GET /api/ai/conversations/:id/messages`** — Returns conversation metadata + ordered messages (404 if owned by another user or org).
- **`DELETE /api/ai/conversations/:id`** — Soft-archives the user's conversation.

## 4. Knowledge Base (RAG: Org + Global Verified Manuals)
- **`GET /api/ai/knowledge`** — Lists approved manuals/SOPs visible to the user's role (`org` + `global`).
- **`POST /api/ai/knowledge`** *(multipart/form-data; max 10 MB; PDF/TXT/MD/DOCX; authorized manager/admin roles)*
  - Fields: `file`, `title?`, `documentType?`, `machineManufacturer?`, `machineModel?`, `controllerType?`, `controllerVersion?`, `department?`, `revision?`, `scope?` (`'org'` | `'global'` — `'global'` restricted to `owner`/`admin`).
  - Deduplicates via SHA-256 `fileHash`, archives to Cloudinary (if configured), chunks by page/heading, generates batched embeddings, stores in `KnowledgeChunk`.
- **`DELETE /api/ai/knowledge/:id`** — Deletes document, all chunks, and best-effort Cloudinary cleanup.

## 5. Usage & Quotas (`owner` / `admin` only)
- **`GET /api/ai/usage?month=YYYY-MM`** — Monthly rollup by category, total tokens, estimated USD cost, average latency, and active quota.
- **`PUT /api/ai/quota`** — Body: `{ enabled?, monthlyTokenLimit?, dailyUserRequestLimit?, maxConcurrentRequests? }`.

## 6. Human-in-the-Loop Action Proposals (Phase 6)
- **`GET /api/ai/actions`** — Lists proposed actions (org-wide for `owner`/`admin`, own for others).
- **`POST /api/ai/actions/propose`** — Body: `{ toolName, payload, conversationId? }`. Creates `pending_approval` record (no ERP mutation yet).
- **`POST /api/ai/actions/:id/resolve`** — Body: `{ decision: 'approve' | 'reject' }`. Re-checks role + Zod schema before executing existing ERP service and recording `AIActionLog`.
