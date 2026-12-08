# StockPilot — Product Master, Setup Routing & QC Templates

## What's added
- Product Master browser page: create ordered, versioned routings and reusable Incoming / In-process (per setup) / Final QC templates.
- Production Batch optional routing link; creates setup execution rows and locks the routing version.
- Production Records: routed batches require a setup ID; input quantity is enforced against transferred/received setup quantity. Manual VDM/QC setups do not require a machine.
- Setup Operations browser page: shows received, processed, OK, rejected, pending rework, waiting and transferred quantities; supports partial transfer and setup rework resolution.
- Dashboard: setup-wise quantity table.
- Inspections: select a saved template; its tolerances and instrument auto-populate; only serial actual values need entry. Backend validates template values and preserves specification snapshot.
- Legacy Production Records now automatically update batch totals; routed batch totals reflect the final setup, not a sum of intermediate OK quantities.

## Browser testing sequence
1. Register company and create Customer, Product, Machine and Operator.
2. Product Master → choose Product → create Routing revision A with CNC, VMC, VDM, Final QC.
3. Product Master → save Incoming, In-process (CNC/VMC) and Final QC templates.
4. Create Job Work Order → Material Inward → Material Lot QC pass (if applicable).
5. Production Batches → create batch selecting Routing A.
6. Production Records → record CNC 20 OK of the 100 received (select setup, operator, shift, machine).
7. Setup Operations → select batch → Load → transfer 20 OK to VMC.
8. Production Records → VMC process those 20. Transfer accepted parts to VDM, then Final QC.
9. Inspections → choose batch, inspection stage, optional setup and saved QC template; add serial rows and enter actual measurements.
10. Review Dashboard and batch summary; final QC approval remains mandatory for dispatch.

## Verification and limitations
- JavaScript backend syntax checks pass; 13 Node built-in unit tests pass.
- Frontend production build NOT verified: package installation timed out in this environment.
- No live MongoDB/Atlas transaction integration or browser E2E test was run.
- Setup record writes and transfers require a replica-set MongoDB deployment (e.g. Atlas) for transactions.
- The routing quantity engine is an initial implementation. It does not implement serial-by-serial identity transfer, QC disposition automatically updating setup production quantities, or a complete WIP reservation model.
- Job work customer material custody remains separate from purchased stock; first setup initial input is planned batch quantity, not automatically capped by recorded material inwards.
- Existing legacy batch records remain accessible; historical manually-entered totals may need reconciliation when adding new records.
- The existing list API defaults to 25 items per page; the current frontend does not paginate all modules.
- Concurrent setup rework resolution and final-batch aggregation require stronger transaction coordination before commercial launch.
- Existing Dispatch/Outward endpoints require additional concurrency hardening and production validation before real-customer use.

**Do not treat this ZIP as production-certified without a successful client build, authenticated API tests, tenant-isolation checks, migration tests and concurrent inventory/dispatch tests in your target environment.**
