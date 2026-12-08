# Demo patch — November 21, 2026

- Auth-only request limiter; bulk workspace GETs no longer exhaust a global 250/15min quota. Keep authentication throttled.
- Dashboard initial load uses skeleton cards; API data is fetched in groups of five to reduce MongoDB connection bursts.
- Form conversion preserves numeric 0 for rejected/rework quantities.
- Serial inspection: sample serials remain individually recorded; separate population OK/reject/rework quantities are validated and stored. Total must equal population; no automatic approval. QC manager must review and approve.
- Saved reports have a persistent View report action with serial/parameter/nominal/limits/actual/instrument/unit/result.
- Dispatch and setup readiness use approved final QC accepted count, bounded by production accepted quantity and less already dispatched.
- Existing reports keep their stored quantities; no migration rewrites old inspections.

## Limits / mandatory validation
- Frontend build could not be verified due to npm dependency installation timeout.
- No live MongoDB or browser E2E tests were possible in this environment.
- The ECONNRESET is a connection-level symptom; cannot guarantee elimination without backend crash logs and MongoDB health checks.
- Concurrency-safe dispatch/outward reservations and sampling-plan enforcement are not implemented. Do not use this build for unverified live customer production data.
