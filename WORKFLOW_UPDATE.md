# Job work and serial QC update

## Job work
1. Create customer and product.
2. Job Work Orders: create order against customer and product, quantity, process and reference.
3. Material Inwards: record customer challan and quantities (cumulative receipt cannot exceed order).
4. Material Lots: select Jobwork order type and the matching order; perform incoming QC.
5. Production Batches: select Jobwork order type and the matching order; attach approved material lot.
6. Production Records: record machine, operator, shift, OK, reject, rework.
7. Inspections: create a serial-wise final QC report and approve a passing report.
8. Material Outwards: return up to cumulative inward quantity and QC-approved production quantity; check custody balance on Job Work Orders page.

## Inspection report
- The first two pages of the supplied scanned report were used as a layout reference: part/drawing information, parameter, tolerance, instrument, serial columns, actual observations and sign-off.
- Add 20 or 30 serial rows in one click, add parameter columns, enter actual observations for each serial, choose OK/Reject/Rework.
- Each report is stored with a serialInspections array. An out-of-tolerance measurement cannot be marked OK. Serial numbers cannot be duplicated within a report or previously recorded for the same batch/stage.
- Saved reports show stage, count, result, and approval action.

## Known limitations before production
- The supplied document is a scan; the system does not OCR or import the PDF. Values must be entered manually.
- Jobwork custody is tracked by order quantity, not by raw-material weight/lot conversion; inward/outward operations do not update owned stock.
- Outward currently uses aggregate approved batch output and does not reserve quantity atomically for simultaneous requests; stress/concurrency testing and transaction-backed reservations are required before deployment.
- The app lists up to 25 records per endpoint. Pagination UI is not yet implemented.
- Database integration tests and frontend production build are not verified in this environment. Do not treat as production certified.
