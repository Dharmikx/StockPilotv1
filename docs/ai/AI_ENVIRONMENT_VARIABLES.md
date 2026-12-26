# AI_ENVIRONMENT_VARIABLES.md
## Factory Intelligence AI — Environment Variable Reference

Add these to `server/.env` (never expose API keys to `client/.env` or `VITE_*`).

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | Yes (for live AI) | — | Primary Google Gemini API key (shared safely with existing PDF OCR) |
| `GEMINI_MODEL` | Yes (recommended) | `gemini-2.5-flash` | Existing ERP model — used automatically by all Factory Intelligence tiers unless overridden |
| `AI_ENABLED` | No | `true` | Global server kill-switch for `/api/ai/*` |
| `AI_PRIMARY_PROVIDER` | No | `gemini` | `gemini` or `openai` |
| `AI_FALLBACK_PROVIDER` | No | auto if key set | Optional secondary fallback provider (`openai` or `gemini`) |
| `AI_MODEL_FAST` | No | `GEMINI_MODEL` | Model override for greetings, definitions, short replies |
| `AI_MODEL_ADVANCED` | No | `GEMINI_MODEL` | Model override for complex engineering & analytics |
| `AI_MODEL_RAG` | No | `GEMINI_MODEL` | Model override for manuals/SOPs/controller answers |
| `AI_MODEL_TOOL` | No | `GEMINI_MODEL` | Model override for live ERP tool calling |
| `AI_EMBED_MODEL` | No | `text-embedding-004` | Embedding model for RAG chunking & queries |
| `AI_USE_ATLAS_VECTOR` | No | `false` | Set `true` on MongoDB Atlas after creating `knowledge_vector_idx` |
| `AI_VECTOR_INDEX` | No | `knowledge_vector_idx` | Atlas Vector Search index name |
| `OPENAI_API_KEY` | No | — | Optional OpenAI-compatible fallback key |
| `OPENAI_BASE_URL` | No | `https://api.openai.com/v1` | Optional OpenAI-compatible base URL |
| `AI_MAX_TOKENS_FAST` | No | `1024` | Max output tokens (FAST tier) |
| `AI_MAX_TOKENS_ADVANCED` | No | `4096` | Max output tokens (ADVANCED tier) |
| `AI_MAX_TOKENS_RAG` | No | `2048` | Max output tokens (RAG tier) |
| `AI_MAX_TOKENS_TOOL` | No | `2048` | Max output tokens (TOOL tier) |
| `AI_DEFAULT_MONTHLY_TOKENS` | No | `2000000` | Default per-company monthly token quota |
| `AI_DEFAULT_DAILY_USER_REQUESTS` | No | `150` | Default daily AI chat limit per user |
| `AI_MAX_CONCURRENT_PER_ORG` | No | `5` | Max simultaneous streaming AI calls per org |
| `AI_REQUEST_TIMEOUT_MS` | No | `25000` | Upstream LLM timeout in milliseconds |
