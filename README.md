# StockPilot — Inventory & Warehouse Operations

Full-stack MERN inventory system with responsive React UI, multi-tenant Express API, MongoDB transactional stock ledger, purchase order receiving, warehouse transfers, stock alerts, and session cookies.

## Features
- Organization registration and sign-in; JWT in HTTP-only cookies
- Tenant-scoped products, suppliers and warehouses
- Inventory adjustments, inter-warehouse transfers and immutable movement ledger
- Purchase orders: draft → ordered → partial/received, with transactional receiving
- Low-stock dashboard, current balances and recent activity
- Input validation (Zod), rate limiting, Helmet, centralized error responses, unique indexes
- Automated unit tests for quantity invariants and purchase-order totals

## Local setup
Requirements: Node.js 20+, MongoDB **replica set** (MongoDB Atlas cluster works), npm.

```bash
npm install
npm run install:all
cp server/.env.example server/.env
cp client/.env.example client/.env
npm run dev
```

Edit `server/.env`: set a real MongoDB connection string and a strong random `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Open http://localhost:5173. Create an organization, then create warehouses, products, suppliers, adjust inventory and issue purchase orders.

**Transactions require a replica set.** Standalone MongoDB without replication will reject registration and stock operations. For local development use Atlas or run `mongod --replSet rs0` and initialize `rs.initiate()`.

## Deployment
1. Push repository to GitHub; `.env` files are ignored.
2. Deploy `server` as a Vercel project; add `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN` (your web origin), `NODE_ENV=production`. Ensure MongoDB Atlas network access allows your deployment.
3. Deploy `client` as a second Vercel project, root directory `client` and Vite build. Replace `REPLACE-WITH-API-DOMAIN` in `client/vercel.json` with the actual API hostname, commit and redeploy.
4. The frontend uses same-origin `/api` rewrites. Cookies remain first-party on the frontend domain. Use HTTPS. Verify `/api/health` from the frontend URL.
5. Future `git push` triggers Vercel redeploys.

## API overview
All routes prefixed `/api`. Authentication: `POST /auth/register`, `/auth/login`, `/auth/logout`, `GET /auth/me`. Protected: `GET/POST /products`, `PATCH /products/:id`, `GET/POST /warehouses`, `GET/POST /suppliers`, `GET /stock`, `POST /stock/adjust`, `POST /stock/transfer`, `GET /movements`, `GET/POST /purchase-orders`, `PATCH /purchase-orders/:id/status`, `POST /purchase-orders/:id/receive`, `GET /dashboard`.

### Example adjustment
```json
{"productId":"<mongo id>","warehouseId":"<mongo id>","delta":12,"reason":"Opening inventory"}
```

### Example purchase order
```json
{"supplierId":"<mongo id>","warehouseId":"<mongo id>","lines":[{"productId":"<mongo id>","quantity":25,"unitCost":49.5}]}
```

## Design and operational limitations
- All stock writes use MongoDB transactions and atomic quantity comparison. Concurrent conflicting transactions can return an error; clients should retry intentionally, not blindly.
- `Stock` holds current balances and `Movement` is the audit ledger. Stock cannot go negative.
- Current UI creates one-line purchase orders; API supports multiple lines. Receiving UI receives all remaining lines; API supports partial receipts.
- Unit quantities are integers. Currency is represented as JavaScript numbers in this starter; for strict accounting use integer minor units or Decimal128.
- Login currently looks up matching email addresses across organizations; enforce organization-specific login for shared-email multi-tenant deployments.
- No email verification, password reset, MFA, invitation flow, distributed rate limiting, background workers or Redis. Do not claim those features exist.
- Production security review needed before handling sensitive business data: CSRF protection, request logging, access reviews, monitoring, backups, and integration tests with a real replica set.

## Tests
`npm test` runs built-in Node tests. `npm run build` builds the frontend. These tests cover arithmetic invariants, not end-to-end deployment.

## Resume summary
**StockPilot — Multi-Tenant Inventory Management Platform:** Built a MERN inventory application with organization-isolated data, transactional stock transfers, purchase-order receiving, audit trails, role-based permissions and low-stock dashboards.


## Email verification and password recovery (Google Gmail SMTP)

StockPilot requires email verification before first login. Login accepts **email or globally unique username** plus password. Registration sends a one-time verification link (24 hours); forgot-password sends a one-time reset link (30 minutes). Tokens are random and stored hashed in MongoDB; passwords use bcrypt.

1. Enable **2-Step Verification** on the Google Account used to send messages.
2. Visit https://myaccount.google.com/apppasswords and create an **App password** for StockPilot. App passwords may be unavailable for certain managed or security-key-only accounts.
3. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=youraddress@gmail.com`, `SMTP_PASS=the-16-character-app-password`, and `MAIL_FROM=StockPilot <youraddress@gmail.com>` in `server/.env`. Never commit it.
4. Set `APP_URL=http://localhost:5173` locally and to the actual frontend HTTPS URL on deployment. The link in the email points to `/verify-email?token=...` or `/reset-password?token=...`.
5. For Vercel, configure the same SMTP values under backend project environment settings, and redeploy. For commercial production sending, consider a dedicated transactional email provider due to Gmail delivery quotas and restrictions.

**Deployment:** SPA fallback routing must serve `index.html` for verification/reset paths. Use the existing Vercel frontend rewrite configuration. Backend and frontend should preferably share a first-party site or use same-origin API rewrites to keep cookie authentication reliable.

**Security notes:** Public registration/resend/reset endpoints need stronger distributed rate limits, email sending quotas, abuse monitoring, and CSRF review before real customer rollout. Google SMTP can fail or throttle; a 503 is returned if signup email sending fails and users can request another email. Do not market this as audited production security.


## FactoryOS-inspired expansion (November 2026)

This release adds manufacturing data models and APIs inspired by the supplied FactoryOS reference. **It is not a complete implementation of FactoryOS's AI/OCR/RAG, document storage, serial tracking, complaint investigation, or quality evidence workflows.** These are separate, substantial systems that require integration work and validation before they can be sold to factories.

### Company onboarding and email modes

1. Owner registers company name, company email, address, optional GST/phone, factory type, and their own account using `POST /api/auth/register`.
2. In `NODE_ENV=development`, the API terminal prints a one-time verification URL. No SMTP delivery occurs. Paste the URL into the browser to verify the owner. Never use development mode in production.
3. Verification activates the company and creates a unique six-uppercase-letter joining code. The verification API returns the code and the Company page shows it to owners/admins.
4. Employees use `POST /api/auth/register-employee` with the code and their own name/username/email/password. A valid, verified company code is mandatory. They verify their email and initially receive `viewer` permissions.
5. Owner/admin assigns operational roles using the Team page or `PATCH /api/team/:id/role`. The owner account cannot be demoted.
6. In `NODE_ENV=production`, SMTP_USER and SMTP_PASS are mandatory and verification/reset emails are sent via Nodemailer. Password reset follows the same development/production split.

Company email is contact metadata; the **owner's email** is the address that must be verified to activate the company.

### Manufacturing API additions

All paths below are prefixed with `/api` and require an authenticated, verified user unless stated otherwise.

| Path | Operations | Roles for writes |
|---|---|---|
| `/company` | GET | authenticated |
| `/team` | GET; `/:id/role` PATCH | owner/admin |
| `/customers` | GET, POST | owner/admin |
| `/machines` | GET, POST | owner/admin/production_user |
| `/materiallots` | GET, POST; `/:id/qc` POST | store / quality |
| `/drawings` | GET, POST; `/:id/revisions` POST | owner/admin/quality_manager |
| `/salesorders` | GET, POST | owner/admin |
| `/productionbatches` | GET, POST; `/:id` PATCH | owner/admin/production_user |
| `/productionrecords` | GET, POST | owner/admin/production_user |
| `/inspections` | GET, POST; `/:id/approve` POST | QC roles |
| `/dispatches` | GET, POST | owner/admin/store_user |
| `/auditlogs` | GET | authenticated (restrict before commercial launch) |
| `/batches/:id/traceability` | GET | authenticated |

Manufacturing APIs use organization-scoped queries, ownership checks for referenced entities, drawing revision snapshots, material incoming QC gating, deterministic dimensional tolerance evaluation, final QC approval gating for dispatch, and audit events for new manufacturing records. Production quantities are entered manually via `PATCH /api/productionbatches/:id`.

The expanded frontend includes Company and Team administration, plus read-only tables for new manufacturing modules. **Creation forms for those additional modules are not yet built**; use API clients for those operations. The existing inventory UI remains available.

### Limitations before commercial deployment

- No actual OCR, AI extraction, RAG, complaint investigation, document uploads, serial genealogy, or background workers in this release.
- Not fully tested against a live MongoDB replica set, nor against Gmail SMTP in production.
- Do not use for real manufacturing QC release decisions without comprehensive integration tests, authorization review, stock/dispatch reconciliation, and backups.
- A six-letter code is a joining identifier, not a security credential. New employees get viewer-only permissions until approved.
- The registration endpoint should receive tighter per-IP/email rate limits and anti-abuse measures before public commercial launch.

## Browser-first manufacturing workflow (November upgrade)
The workspace now includes create forms for Customers, Machines, Material Lots, Drawings, Sales Orders, Production Batches, Production Records, Inspections and Dispatches. It also exposes material QC pass/fail, drawing revisions, production output update, inspection approval, and batch traceability from the browser. Existing API endpoints and inventory features remain in place.

**Test order:** Register owner → verify email → login → create customer, machine, product, supplier and warehouse → material lot → incoming QC pass → drawing → sales order → production batch → production record → update produced/rejected → final inspection → approve → dispatch → traceability. Role permissions still apply. Some secondary interactions use native browser prompts; a polished multi-step production UI and concurrency/security integration tests remain to be completed.

**Company registration troubleshooting:** If the frontend shows an unexpected response, inspect DevTools > Network > `/api/auth/register` and the backend terminal. A non-JSON response may mean the Vite proxy or backend failed. `ECONNREFUSED` can be a database or mail connectivity issue. Registration currently uses a MongoDB transaction, which requires MongoDB Atlas or a replica set (not a standalone MongoDB instance). Development mode (`NODE_ENV=development`) prints verification links to the backend terminal; production requires SMTP credentials. If registration saved the company but verification delivery failed, use Resend verification rather than creating a duplicate company. The app now reports API status and response excerpts when it receives non-JSON responses.

**Verification:** Backend JavaScript syntax was checked. A full frontend build and live MongoDB/SMTP integration tests have not been verified in this environment. Do not use this package for real customer inventory until those checks pass.


## November manufacturing browser workflow update

- Receiving page: submit purchase orders first, then receive partial or full quantities through the browser. Uses existing transactional receiving API.
- Material lots: link to a Sales Order or Jobwork Order, or select N/A for unallocated/dummy lots. Sales and jobwork orders share the SalesOrder model, distinguished by `orderType`. Existing orders default to `sales`.
- Material QC: decision can only move from pending to pass/fail once; the notes are displayed afterward.
- Operators: create operator records under Operators. Owner, admin and production_user (production head permission group) can create them.
- Production records: machine, operator, shift, total, OK, rejected, rework quantities. OK+rejected+rework must equal total.
- Production batches: total produced, rejected, rework; derived OK = total - rejected - rework. Rework resolution can move pending rework to OK or rejected without increasing total produced.
- Inspections: incoming/in-process/final browser forms include OK, rejected and rework counts. Measurement tolerances are calculated on the server. An inspection with nonzero rejected or rework is not an overall pass.
- Dispatch: only produced minus rejected minus pending rework is eligible, and an approved passing final inspection is required.

### IMPORTANT before customer release

The source syntax and ZIP were checked, but **frontend build, live MongoDB integration, end-to-end flows, concurrency, and security tests have not been verified** in this environment. Do not treat this package as production-certified. Resolve the previously reported `ECONNRESET` purchase order issue using backend logs and test with an Atlas replica set before shipping.

The UI is still a development-oriented MVP, including prompt dialogs for some actions. No AI/document processing has been implemented in this upgrade.
