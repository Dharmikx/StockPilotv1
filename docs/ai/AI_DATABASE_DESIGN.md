# AI_DATABASE_DESIGN.md
## Factory Intelligence — Additive MongoDB Collections & Indexes

> **Critical Rule:** **Zero changes** to existing StockPilot collections (`Product`, `SalesOrder`, `PurchaseOrder`, `GoodsReceipt`, `Dispatch`, `ProductionBatch`, `ProductionRecord`, `ManufacturingWorkOrder`, `Voucher`, `Employee`, `Attendance`, `PayrollRun`, etc.). All collections below are **brand new and additive**.

---

## 1. New Collections

### 1.1 `Conversation` (`conversations`)
Stores user-owned chat threads scoped per tenant.

| Field | Type | Notes |
|---|---|---|
| `organizationId` | `ObjectId` (ref `Organization`, required) | Strict tenant isolation |
| `userId` | `ObjectId` (ref `User`, required) | Strict ownership check |
| `title` | `String` (max 120) | Auto-generated from first message |
| `moduleContext` | `String` | e.g. `'Dashboard'`, `'Production Records'`, `'Finance & Tally'` |
| `machineContextId` | `ObjectId` (nullable, ref `Machine`) | Optional active machine for CNC guidance |
| `messageCount` | `Number` | Default `0` |
| `lastMessageAt` | `Date` | For fast sidebar sorting |
| `archived` | `Boolean` | Soft-hide flag |
| `timestamps` | `createdAt`, `updatedAt` | Mongoose timestamps |

**Indexes:**
- `{ organizationId: 1, userId: 1, archived: 1, lastMessageAt: -1 }`

---

### 1.2 `Message` (`messages`)
Individual chat messages belonging to a `Conversation`.

| Field | Type | Notes |
|---|---|---|
| `organizationId` | `ObjectId` (required) | Tenant isolation |
| `conversationId` | `ObjectId` (ref `Conversation`, required) | Parent thread |
| `userId` | `ObjectId` (required) | Owner |
| `role` | `Enum`: `'user' \| 'assistant' \| 'system'` | Message sender |
| `content` | `String` | Markdown text (max 32 KB) |
| `routeTier` | `Enum`: `'fast' \| 'advanced' \| 'rag' \| 'tool' \| 'none'` | Routing telemetry |
| `provider` | `String` | `'gemini' \| 'openai' \| 'fallback'` |
| `model` | `String` | Exact model ID used |
| `citations` | `Array<{ documentId, title, revision, pageNumber, section, excerpt, imageUrl? }>` | RAG source references |
| `toolCalls` | `Array<{ name, status, summary, durationMs }>` | Safe summaries only (no raw secrets) |
| `confidenceLabel` | `Enum`: `'verified_doc' \| 'live_erp' \| 'general_knowledge' \| 'inference' \| 'unverified'` | Source honesty badge |
| `usage` | `{ inputTokens, outputTokens, estimatedCostUsd }` | Per-message accounting |
| `latencyMs` | `Number` | Total response time |
| `timestamps` | `createdAt`, `updatedAt` | Mongoose timestamps |

**Indexes:**
- `{ organizationId: 1, conversationId: 1, createdAt: 1 }`
- `{ organizationId: 1, userId: 1, createdAt: -1 }`

---

### 1.3 `AIUsage` (`aiusages`)
Compact per-request ledger for billing, quotas, and analytics.

| Field | Type | Notes |
|---|---|---|
| `organizationId` | `ObjectId` (required) | Tenant isolation |
| `userId` | `ObjectId` (required) | User attribution |
| `monthKey` | `String` (`YYYY-MM`) | Fast monthly rollups |
| `dateKey` | `String` (`YYYY-MM-DD`) | Daily analytics |
| `category` | `Enum`: `'chat_fast' \| 'chat_advanced' \| 'chat_rag' \| 'chat_tool' \| 'embedding' \| 'action'` | Usage bucket |
| `provider` | `String` | `'gemini' \| 'openai'` |
| `model` | `String` | Model name |
| `inputTokens` | `Number` | Prompt tokens |
| `outputTokens` | `Number` | Completion tokens |
| `embeddingTokens` | `Number` | Embedding tokens |
| `estimatedCostUsd` | `Number` | Computed from configurable pricing table |
| `durationMs` | `Number` | Latency |
| `status` | `Enum`: `'ok' \| 'error' \| 'aborted' \| 'rate_limited'` | Health metric |
| `createdAt` | `Date` | Timestamp |

**Indexes:**
- `{ organizationId: 1, monthKey: 1, category: 1 }`
- `{ organizationId: 1, userId: 1, dateKey: -1 }`
- `{ createdAt: -1 }` (for global ops monitoring)

---

### 1.4 `AIQuotaConfig` (`aiquotaconfigs`)
Configurable per-company AI limits (independent of ERP subscription billing; ready for future add-on plans).

| Field | Type | Notes |
|---|---|---|
| `organizationId` | `ObjectId` (unique) | One config per tenant |
| `enabled` | `Boolean` | Default `true` |
| `monthlyTokenLimit` | `Number` | Default `2_000_000` (configurable) |
| `dailyUserRequestLimit` | `Number` | Default `150` |
| `maxConcurrentRequests` | `Number` | Default `5` |
| `allowedProviders` | `[String]` | Default `['gemini', 'openai']` |
| `updatedBy` | `ObjectId` (ref `User`) | Admin/Owner audit |

**Indexes:**
- `{ organizationId: 1 }` (unique)

---

### 1.5 `KnowledgeDocument` (`knowledgedocuments`)
Metadata record for uploaded manufacturing manuals, SOPs, standards, and machine guides.

| Field | Type | Notes |
|---|---|---|
| `organizationId` | `ObjectId` (nullable for global verified docs) | Tenant isolation |
| `scope` | `Enum`: `'org' \| 'global'` | Separates company docs from global verified standards |
| `title` | `String` (required) | Human-readable manual title |
| `documentType` | `Enum`: `'manual' \| 'sop' \| 'drawing_spec' \| 'quality_std' \| 'maintenance_guide' \| 'controller_ref' \| 'other'` | Category |
| `machineManufacturer` | `String` | e.g. `'Haas'`, `'LMW'`, `'Fanuc'` |
| `machineModel` | `String` | e.g. `'VF-2'`, `'Smarturn'` |
| `controllerType` | `String` | e.g. `'Fanuc'`, `'Siemens SINUMERIK'`, `'Mitsubishi'`, `'Haas'` |
| `controllerVersion` | `String` | e.g. `'0i-TF'`, `'828D'` |
| `department` | `String` | e.g. `'Production'`, `'Quality'`, `'Maintenance'` |
| `accessRoles` | `[String]` | Explicit roles allowed to retrieve chunks |
| `revision` | `String` | e.g. `'Rev A'` |
| `approvalStatus` | `Enum`: `'pending' \| 'approved' \| 'deprecated'` | Only `'approved'` chunks returned to users |
| `ingestionStatus` | `Enum`: `'queued' \| 'processing' \| 'ready' \| 'failed'` | Async pipeline state |
| `ingestionError` | `String` | Last error message if failed |
| `cloudinaryUrl` / `cloudinaryPublicId` | `String` | Original file archive |
| `fileHash` | `String` | SHA-256 deduplication |
| `mimeType` / `fileSize` / `pageCount` / `chunkCount` | Mixed | File metadata |
| `uploadedBy` | `ObjectId` (ref `User`) | Audit |

**Indexes:**
- `{ organizationId: 1, scope: 1, approvalStatus: 1, documentType: 1 }`
- `{ organizationId: 1, fileHash: 1 }`
- `{ scope: 1, controllerType: 1, machineManufacturer: 1, approvalStatus: 1 }`

---

### 1.6 `KnowledgeChunk` (`knowledgechunks`)
Chunked text + vector embeddings for semantic retrieval.

| Field | Type | Notes |
|---|---|---|
| `organizationId` | `ObjectId` (nullable for `scope: 'global'`) | Pre-filtered tenant isolation |
| `documentId` | `ObjectId` (ref `KnowledgeDocument`, required) | Parent doc |
| `scope` | `Enum`: `'org' \| 'global'` | Mirrors parent |
| `chunkIndex` | `Number` | Sequence inside doc |
| `text` | `String` | Cleaned text (~800 tokens) |
| `pageNumber` | `Number` | Citation page reference |
| `section` | `String` | Detected heading/section |
| `imageUrls` | `[String]` | Genuine diagrams extracted from manual (if any) |
| `embedding` | `[Number]` | 768-dim (Gemini `text-embedding-004`) or 1536-dim (configurable) |
| `embeddingModel` | `String` | Prevents mixing incompatible vectors |
| `controllerType` / `machineManufacturer` / `department` / `accessRoles` / `approvalStatus` | Denormalized metadata | Required for MongoDB Atlas `$vectorSearch` pre-filtering |

**Indexes:**
- `{ organizationId: 1, documentId: 1, chunkIndex: 1 }`
- `{ organizationId: 1, approvalStatus: 1, controllerType: 1 }`
- **MongoDB Atlas Vector Search Index (`knowledge_vector_idx`):** vector field `embedding` (`cosine`), filter fields: `organizationId`, `scope`, `approvalStatus`, `controllerType`, `machineManufacturer`, `department`, `accessRoles`.

---

### 1.7 `AIActionLog` (`aiactionlogs`)
Immutable audit trail + Phase 6 confirmation workflow queue.

| Field | Type | Notes |
|---|---|---|
| `organizationId` | `ObjectId` (required) | Tenant isolation |
| `userId` | `ObjectId` (required) | Initiating user |
| `userRole` | `String` | Role snapshot |
| `conversationId` | `ObjectId` (nullable) | Related chat |
| `actionType` | `Enum`: `'tool_call' \| 'tool_denied' \| 'rag_upload' \| 'rag_delete' \| 'action_proposed' \| 'action_approved' \| 'action_rejected' \| 'action_executed'` | Event type |
| `toolName` | `String` | Controlled registry name |
| `sanitizedArgs` | `Mixed` | Redacted inputs |
| `proposalPayload` | `Mixed` | Phase 6 preview shown to user |
| `status` | `Enum`: `'ok' \| 'denied' \| 'error' \| 'pending_approval' \| 'approved' \| 'rejected' \| 'executed'` | Lifecycle |
| `approvedBy` | `ObjectId` (nullable) | Approver (Phase 6) |
| `resultSummary` | `String` | Short human-readable outcome |
| `durationMs` | `Number` | Latency |
| `createdAt` | `Date` | Timestamp |

**Indexes:**
- `{ organizationId: 1, createdAt: -1 }`
- `{ organizationId: 1, userId: 1, actionType: 1, createdAt: -1 }`
- `{ organizationId: 1, status: 1 }` (for pending Phase 6 approvals)
