# AI_DEPLOYMENT_GUIDE.md
## Factory Intelligence AI — Deployment & Operations Guide

---

## 1. Recommended Production Topology (Fastest & SSE-Safe)

| Component | Recommended Host | Why |
|---|---|---|
| **Frontend (React + Vite)** | **Cloudflare Pages** | Free global CDN, instant static delivery; set `VITE_API_URL` directly to API origin to remove Vercel proxy hop. |
| **Backend API (`server/src/index.js`)** | **Persistent Node.js Server** (VPS / Railway / Render / Fly.io in Mumbai `ap-south-1`) | Unbuffered SSE streaming, warm L1 LRU cache (<1 ms hits), persistent MongoDB pool (`maxPoolSize: 50`). |
| **Database** | **MongoDB Atlas** (`ap-south-1`) | Supports replica-set transactions AND optional Atlas Vector Search (`knowledge_vector_idx`). |
| **Shared Cache & Rate Limits (Multi-Instance)** | **Upstash Redis** (already integrated in `server/src/lib/cache.js`) | Shared across multiple API instances with 800 ms timeout and non-blocking writes. |
| **File Storage** | **Cloudinary** (already integrated) | Stores uploaded manuals/SOPs under `stockpilot/ai-knowledge/<orgId>/` and `global/`. |

---

## 2. Optional MongoDB Atlas Vector Search Index

When `AI_USE_ATLAS_VECTOR=true`, create a Vector Search index named **`knowledge_vector_idx`** on collection **`knowledgechunks`**:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    { "type": "filter", "path": "organizationId" },
    { "type": "filter", "path": "scope" },
    { "type": "filter", "path": "approvalStatus" },
    { "type": "filter", "path": "controllerType" },
    { "type": "filter", "path": "machineManufacturer" },
    { "type": "filter", "path": "accessRoles" }
  ]
}
```

When `AI_USE_ATLAS_VECTOR=false` (default), retrieval automatically uses the tenant-isolated JS cosine + keyword hybrid fallback so local MongoDB and non-Vector-Search deployments work out of the box.

---

## 3. Existing ERP Feature Toggle
Owners can enable or disable Factory Intelligence anytime in **Settings & Module Toggles** (`factoryAI`). Disabling it hides the floating button and returns `403` on `/api/ai/*` without affecting any ERP module.

---

## 4. Known Limitations
- **DOCX extraction:** Best accuracy comes from PDF or TXT manuals; complex embedded tables/images inside DOCX should be converted to PDF before upload.
- **In-memory concurrency semaphore:** `orgActiveCounts` in `usage.service.js` is per-process. For horizontally scaled multi-instance clusters, move active counters to Upstash Redis.
- **Background ingestion:** On persistent Node servers, uploads complete asynchronously cleanly; avoid large 10 MB PDF uploads on short-timeout serverless hosts.
