# StockPilot — Manufacturing Planning and Procurement Workflow Update

Based on StockPilot-Production-Record-API-Stability-Patch.zip. Existing routes/models remain intact.

## Implemented
- Department card navigation, with owner/admin department rail, employee role-scoped cards, back navigation.
- Material requisition, material indent with admin approval, generate linked purchase order, material issue with optional requisition and transactional stock decrement. Notifications on requisition, indent and issue.
- Manufacturing BOM version, multiple materials and machining/manual/QC operations, resource list (tools/holders/collets/fixtures/consumables); quantity-based material requirement calculator.
- Procurement planning page shows requirements for open sales and job-work orders with a BOM. Stock is shared; shortages per order are **not reservations**. For job work, customer-owned material must be handled separately.
- Manufacturing Work Order linked to sales/job-work order, BOM, routing, optional batch.
- Job Work Scrap ledger; factory ownership requires an explicit agreement reference. Customer scrap is NOT automatically assigned to the factory.
- Existing dashboard invalid-batch exception now fails closed to zero dispatchable, logging affected batch; actual dispatch endpoint keeps strict validation.

## Not yet complete / must not be misrepresented
- Frontend production build and MongoDB E2E tests not run: dependency installation unavailable offline.
- No automatic allocation/reservation of shared inventory across multiple orders.
- BOM requirements currently reflect total ordered quantity, not unfulfilled order balance, so use as indicative planning only.
- No automatic generation of indent or PO from BOM shortage; users initiate these.
- Toolroom issues/regrinding remain their existing specialized ledger; they are not yet reconciled with Material Issue stock.
- Multi-operation BOM entry is available via structured JSON in the UI, not a visual operation builder.
- No contractual/legal verification of customer scrap ownership; agreement reference is recorded but must be checked.
- Real-time task delivery currently persists notifications, but does not push instantly via sockets/SSE.
- Manufacturing Work Orders are planning records, not automatic shop-floor execution gates.
- Existing 500/ECONNREFUSED problems require actual environment logs and live testing; no zero-error guarantee.

## Validation
- Backend JS syntax: `node --check server/src/routes/api.js`, `node --check server/src/models/index.js`.
- Existing 13 Node unit tests passed; these tests do not cover new database routes.
- `npm install --offline` in client failed due to missing cached Vite dependencies; frontend build unverified.

## Suggested pilot acceptance tests
1. Register QC requisition for pen, store receives it, issues partial quantity and checks stock.
2. Raise shortage indent, approve as admin, generate PO, receive goods, issue remainder.
3. Create Part A BOM with five machining, one manual, one QC operation and holder/collet/tool resources; calculate 100 and 500 part requirements.
4. Create linked work order and verify product/order mismatch rejected.
5. Record job-work scrap as customer-owned; attempt factory-owned without agreement (must reject).
6. Test role restrictions and two simultaneous issues against same stock balance.
7. Regression test existing production, QC, tool regrind and dispatch flows.
