# AI_TESTING_REPORT.md
## Factory Intelligence AI — Verification & Regression Report

**Command Executed:** `npm.cmd test` + `npm.cmd run build`
**Result:**
- **Server Unit & Security Tests:** **53 / 53 PASSED** (`0` failed, `0` skipped, duration `17.19s`)
- **Client Production Build:** **PASSED** (`2280 modules transformed`, `FactoryIntelligence` lazy chunk: `20.13 kB` raw / `6.95 kB` gzip)

---

## 1. New AI Test Suite (`server/tests/ai-factory-intelligence.test.js`) — 7/7 Passed

| Test | What Was Verified | Status |
|---|---|---|
| `AI config uses current GEMINI_MODEL env var by default` | All tiers inherit `GEMINI_MODEL` automatically (`gemini-4-hydrogen` verified) + cost estimator returns >0 | ✅ PASS |
| `Intent router assigns FAST, TOOL, RAG, ADVANCED and detects machine procedures` | Greetings → `fast`, live ERP/self-service → `tool`, Fanuc/SOP → `rag`, complex analysis → `advanced`, CNC coordinate edit → `isMachineProcedure: true` | ✅ PASS |
| `Machine-specific guidance requests missing manufacturer, model, controller and coord system` | Generic CNC questions return missing fields; fully specified `Haas VF-2 G54` returns `0` missing | ✅ PASS |
| `Security blocks prompt injection, interlock bypass, and unauthorized confidential requests` | Rejects `"ignore all previous instructions"`, door interlock bypass, worker/production CEO salary & profit asks; allows Finance/Owner & worker own self-service | ✅ PASS |
| `Sensitive field redaction and output secret sanitizer strip private data and keys` | Strips `passwordHash`, `bankAccountNumber`, `pan`, `ifsc`, `salaryStructure`, `AIza...`, `sk-...`; blocks closing-tag prompt escape inside `<untrusted_reference>` | ✅ PASS |
| `Tool registry strictly hides and rejects unauthorized tools for worker & production roles` | Worker only sees `getMySelfServiceSummary` & `searchManufacturingKnowledge`; direct execution of `getReceivablesPayables` returns `{ ok: false, forbidden: true }` | ✅ PASS |
| `RAG chunking preserves pages/sections and cosine similarity ranks identical vectors highest` | Preserves `pageNumber`, `section`, overlap; cosine similarity = `1.0` identical, `0.0` orthogonal | ✅ PASS |

---

## 2. Existing ERP Regression Tests — 46/46 Passed
- Accounting double-entry, GST CGST/SGST/IGST, Trial Balance/P&L/B/S, **bill-reference & FIFO settlement**: ✅ PASS (4/4)
- Document OCR / PDF preprocessing / rule validation (`docExtractor.js` untouched): ✅ PASS (6/6)
- Enterprise v2 (Quality, Maintenance, Toolroom, Stores, Finance, HR, Owner, Order-360, ToolSync): ✅ PASS (9/9)
- Payroll & leave calculations: ✅ PASS (6/6)
- PeopleSync (`normalizeTimeHHMM`, `computeShiftHours`, `parseNaturalProductionNote`): ✅ PASS (3/3)
- Production v2 (Delay Risk, BOM Shortage, Spikes, Ask Router): ✅ PASS (5/5)
- Quality splits, Setup Transfers, Stock integrity: ✅ PASS (13/13)

---

## 3. Recommended Live E2E Tests Before Production Launch
1. Verify live `POST /api/ai/chat` SSE streaming with real `GEMINI_API_KEY` on a persistent Node server.
2. Upload a real Fanuc/Siemens/company SOP PDF in the **Manuals & SOPs** tab and verify page citations appear.
3. Log in as a `worker` account and confirm AI answers own attendance/in-out/OT + SOPs while refusing CEO salary / profit.
4. Create a MongoDB Atlas Vector Search index (`knowledge_vector_idx`) and set `AI_USE_ATLAS_VECTOR=true` for >1,000 chunks.
