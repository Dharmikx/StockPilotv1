import {
  DEMO_COMPANY,
  DEMO_USER,
  DEMO_WAREHOUSES,
  DEMO_SUPPLIERS,
  DEMO_CUSTOMERS,
  DEMO_PRODUCTS,
  DEMO_STOCK,
  DEMO_MOVEMENTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_SALES_ORDERS,
  DEMO_JOBWORK_ORDERS,
  DEMO_JOBWORK_MOVEMENTS,
  DEMO_JOBWORK_SCRAP,
  DEMO_MACHINES,
  DEMO_OPERATORS,
  DEMO_DRAWINGS,
  DEMO_MATERIAL_LOTS,
  DEMO_ROUTINGS,
  DEMO_QC_TEMPLATES,
  DEMO_BATCHES,
  DEMO_PRODUCTION_RECORDS,
  DEMO_SETUP_EXECUTIONS,
  DEMO_INSPECTIONS,
  DEMO_DISPATCHES,
  DEMO_TOOL_ITEMS,
  DEMO_TOOL_BALANCES,
  DEMO_TOOL_MOVEMENTS,
  DEMO_TOOL_REGRINDS,
  DEMO_BOMS,
  DEMO_WORK_ORDERS,
  DEMO_REQUISITIONS,
  DEMO_INDENTS,
  DEMO_ISSUES,
  DEMO_PROCUREMENT_REQ,
  DEMO_FIN_GROUPS,
  DEMO_LEDGERS,
  DEMO_COST_CATEGORIES,
  DEMO_COST_CENTRES,
  DEMO_VOUCHERS,
  DEMO_FIN_SUMMARY,
  DEMO_OUTSTANDINGS,
  DEMO_FIN_BUDGETS,
  DEMO_SHIFTS,
  DEMO_EMPLOYEES,
  DEMO_HOLIDAYS,
  DEMO_ATTENDANCE,
  DEMO_LEAVES,
  DEMO_PAYROLL_RUNS,
  DEMO_DOCUMENT_IMPORTS,
  DEMO_DASHBOARD_ERP,
  DEMO_LEGACY_DASHBOARD,
  DEMO_NOTIFICATIONS,
  DEMO_TEAM,
} from './demoData.js';

function filterList(items, queryStr) {
  if (!queryStr) return items;
  const q = queryStr.toLowerCase();
  return items.filter((item) =>
    ['name', 'sku', 'code', 'number', 'orderNumber', 'batchNumber', 'lotNumber', 'drawingNumber', 'employeeCode', 'voucherNumber']
      .some((k) => item?.[k] && String(item[k]).toLowerCase().includes(q)),
  );
}

const listResp = (items, queryStr) => {
  const filtered = filterList(items, queryStr);
  return { items: filtered, total: filtered.length, page: 1, pages: 1 };
};

export function createDemoRequest(onWriteBlocked) {
  return async function demoRequest(path, method = 'GET', body) {
    const cleanMethod = String(method || 'GET').toUpperCase();
    const [rawPath, rawQuery] = String(path || '').split('?');

    // Pure read-only AI Q&A endpoints are allowed in Demo Mode against seeded data (ZERO DB calls)
    if (cleanMethod === 'POST' && rawPath === '/v2/owner/ask') {
      const q = String(body?.question || '').toLowerCase();
      if (/break|down|machine|kharab/.test(q)) return { ok: true, data: { intent: 'open_breakdowns', answer: '1 machine breakdown ticket currently open (CNC-01 coolant pressure alarm).' } };
      if (/reject|ncr|quality/.test(q)) return { ok: true, data: { intent: 'today_quality', answer: '1 open NCR (NCR-2026-004) and 1 gauge due calibration within 15 days.' } };
      if (/die|mould|tool|stroke/.test(q)) return { ok: true, data: { intent: 'tool_service_due', answer: '1 die (DIE-401 Progressive Flange Blanking Die) is at 84% of stroke service limit (8,400 / 10,000).' } };
      if (/present|attendance|staff|haazri/.test(q)) return { ok: true, data: { intent: 'today_attendance', answer: 'Attendance today: 18 present out of 20 active employees.' } };
      if (/sale|purchase|cash|finance/.test(q)) return { ok: true, data: { intent: 'today_finance', answer: 'Today posted vouchers: Sales INR 1,85,000, Purchase INR 62,000.' } };
      return { ok: true, data: { intent: 'today_production', answer: 'Today: 307 good pieces produced, 3 rejected (0.97%), 1 delay log on MWO-2026-031.' } };
    }
    if (cleanMethod === 'POST' && rawPath === '/v2/production/ai/ask') {
      const q = String(body?.question || '').toLowerCase();
      if (q.includes('delay') || q.includes('late') || q.includes('risk')) {
        return {
          ok: true,
          data: {
            intent: 'delayed_work_orders',
            answer: '1 open work order (MWO-2026-031) currently shows a Red Delay Risk due to tight finish date and raw blank shortage.',
            rows: [{ orderNumber: 'MWO-2026-031', product: 'Precision Drive Flange 42CrMo4', plannedQty: 200, completedGoodQty: 145, risk: 'red', expectedFinish: '2026-12-26', dueDate: '2026-12-24', reasons: 'Slow operation (Setup 2: VMC PCD Drilling); Material short (1 SKU)' }],
          },
        };
      }
      if (q.includes('reject') || q.includes('scrap') || q.includes('kharab')) {
        return {
          ok: true,
          data: {
            intent: 'rejection_by_machine',
            answer: '1 rejection spike detected on CNC-01 (Tool Wear / Finish chatter: 6.2% vs 2.1% 30d avg).',
            rows: [{ machine: 'Mazak QuickTurn 250 CNC (CNC-01)', goodQty: 162, rejectQty: 11, scrapQty: 3 }],
          },
        };
      }
      if (q.includes('short') || q.includes('material') || q.includes('stock')) {
        return {
          ok: true,
          data: {
            intent: 'material_shortages',
            answer: '1 material shortage detected on MWO-2026-031: 5-Ply Export Corrugated Box (400x300) is short by 2 units against remaining quantity.',
            rows: [{ workOrder: 'MWO-2026-031', productName: 'EN19 Forged Flange Blank', required: 204, stockAvailable: 220, short: 0 }],
          },
        };
      }
      return {
        ok: true,
        data: {
          intent: 'today_output_by_machine',
          answer: 'Today: 307 OK pieces recorded across 2 CNC/VMC machines (CNC-01: 162 pcs, VMC-02: 145 pcs).',
          rows: [
            { machine: 'Mazak QuickTurn 250 CNC (CNC-01)', goodQty: 162, rejectQty: 2, scrapQty: 1, entries: 1 },
            { machine: 'Haas VF-2SS 3-Axis VMC (VMC-02)', goodQty: 145, rejectQty: 1, scrapQty: 1, entries: 1 },
          ],
        },
      };
    }

    // Strict Read-Only Sandbox Guarantee: ZERO mutations allowed and ZERO network calls made.
    if (cleanMethod !== 'GET') {
      const msg = 'Read-Only Live Demo: Creating, editing, or deleting records is disabled in demo mode. Create your own free company workspace to save live changes.';
      onWriteBlocked?.(msg);
      throw new Error(msg);
    }
    const params = new URLSearchParams(rawQuery || '');
    const q = params.get('q') || '';

    if (rawPath === '/auth/me') return { user: DEMO_USER };
    if (rawPath === '/company') return { company: DEMO_COMPANY };
    if (rawPath === '/notifications') return { items: DEMO_NOTIFICATIONS, unread: 1 };
    if (rawPath === '/dashboard/erp') return DEMO_DASHBOARD_ERP;
    if (rawPath === '/dashboard') return DEMO_LEGACY_DASHBOARD;

    if (rawPath === '/bootstrap') {
      return {
        company: { company: DEMO_COMPANY },
        dashboard: DEMO_LEGACY_DASHBOARD,
        products: listResp(DEMO_PRODUCTS),
        warehouses: listResp(DEMO_WAREHOUSES),
        suppliers: listResp(DEMO_SUPPLIERS),
        stock: listResp(DEMO_STOCK),
        'purchase-orders': listResp(DEMO_PURCHASE_ORDERS),
        movements: listResp(DEMO_MOVEMENTS),
        team: listResp(DEMO_TEAM),
      };
    }

    const simpleCollections = {
      '/products': DEMO_PRODUCTS,
      '/warehouses': DEMO_WAREHOUSES,
      '/suppliers': DEMO_SUPPLIERS,
      '/customers': DEMO_CUSTOMERS,
      '/stock': DEMO_STOCK,
      '/movements': DEMO_MOVEMENTS,
      '/purchase-orders': DEMO_PURCHASE_ORDERS,
      '/salesorders': DEMO_SALES_ORDERS,
      '/salesorders/fulfillment': DEMO_SALES_ORDERS,
      '/jobworkorders': DEMO_JOBWORK_ORDERS,
      '/jobworkorders/fulfillment': DEMO_JOBWORK_ORDERS,
      '/jobworkmovements': DEMO_JOBWORK_MOVEMENTS,
      '/jobworkscrap': DEMO_JOBWORK_SCRAP,
      '/machines': DEMO_MACHINES,
      '/operators': DEMO_OPERATORS,
      '/drawings': DEMO_DRAWINGS,
      '/materiallots': DEMO_MATERIAL_LOTS,
      '/processroutings': DEMO_ROUTINGS,
      '/qctemplates': DEMO_QC_TEMPLATES,
      '/productionbatches': DEMO_BATCHES,
      '/productionrecords': DEMO_PRODUCTION_RECORDS,
      '/inspections': DEMO_INSPECTIONS,
      '/dispatches': DEMO_DISPATCHES,
      '/toolitems': DEMO_TOOL_ITEMS,
      '/toolbalances': DEMO_TOOL_BALANCES,
      '/toolmovements': DEMO_TOOL_MOVEMENTS,
      '/toolregrinds': DEMO_TOOL_REGRINDS,
      '/manufacturingboms': DEMO_BOMS,
      '/manufacturingworkorders': DEMO_WORK_ORDERS,
      '/materialrequisitions': DEMO_REQUISITIONS,
      '/materialindents': DEMO_INDENTS,
      '/materialissues': DEMO_ISSUES,
      '/procurement/requirements': DEMO_PROCUREMENT_REQ,
      '/team': DEMO_TEAM,
      '/employees/options': DEMO_TEAM,
    };

    if (simpleCollections[rawPath]) {
      return listResp(simpleCollections[rawPath], q);
    }

    if (rawPath === '/dispatch-readiness') {
      return {
        items: DEMO_BATCHES.map((b) => ({
          batchId: b._id,
          batchNumber: b.batchNumber,
          productId: b.productId,
          okQuantity: b.actualQuantityProduced,
          dispatchedQuantity: b._id === DEMO_BATCHES[0]._id ? 100 : 40,
          remainingDispatchable: b._id === DEMO_BATCHES[0]._id ? 45 : 0,
          approvedFinalQC: true,
        })),
      };
    }

    if (rawPath.startsWith('/setupexecutions/')) {
      const batchId = rawPath.split('/')[2];
      return { items: DEMO_SETUP_EXECUTIONS.filter((s) => s.batchId === batchId) };
    }

    if (rawPath.startsWith('/jobworkorders/') && rawPath.endsWith('/balance')) {
      return { inward: 200, outward: 90, balance: 110 };
    }

    if (rawPath.startsWith('/batches/') && rawPath.endsWith('/traceability')) {
      return {
        batch: DEMO_BATCHES[0],
        order: DEMO_SALES_ORDERS[0],
        lots: [DEMO_MATERIAL_LOTS[0]],
        inspections: DEMO_INSPECTIONS,
        dispatches: [DEMO_DISPATCHES[0]],
      };
    }

    // --- FINANCE ROUTES ---
    if (rawPath === '/finance/bootstrap') {
      return {
        groups: DEMO_FIN_GROUPS,
        ledgers: DEMO_LEDGERS,
        costCategories: DEMO_COST_CATEGORIES,
        costCentres: DEMO_COST_CENTRES,
        currencies: [{ _id: '65d000000000000000002090', code: 'INR', symbol: '₹', name: 'Indian Rupee', exchangeRate: 1, isBase: true }],
        budgets: DEMO_FIN_BUDGETS,
        vouchers: DEMO_VOUCHERS,
        summary: DEMO_FIN_SUMMARY,
        outstandings: DEMO_OUTSTANDINGS,
      };
    }
    if (rawPath === '/finance/groups') return { items: DEMO_FIN_GROUPS };
    if (rawPath === '/finance/ledgers') return { items: DEMO_LEDGERS };
    if (rawPath === '/finance/vouchers') return { items: DEMO_VOUCHERS };
    if (rawPath === '/finance/reports/statements') return { ...DEMO_FIN_SUMMARY, outstandings: DEMO_OUTSTANDINGS };
    if (rawPath.startsWith('/finance/reports/ledger/')) {
      const lid = rawPath.split('/').pop();
      const ledger = DEMO_LEDGERS.find((l) => l._id === lid) || DEMO_LEDGERS[0];
      const tbRow = DEMO_FIN_SUMMARY.trialBalance.find((t) => t.ledgerId === ledger._id) || {};
      const rows = DEMO_VOUCHERS.flatMap((v) =>
        (v.entries || [])
          .filter((e) => String(e.ledgerId?._id || e.ledgerId) === ledger._id)
          .map((e) => ({
            voucherId: v._id,
            date: v.date,
            voucherNumber: v.voucherNumber,
            voucherType: v.voucherType,
            particulars: v.narration || v.voucherType,
            narration: v.narration,
            debit: e.type === 'Dr' ? e.amount : 0,
            credit: e.type === 'Cr' ? e.amount : 0,
            runningBalance: Math.abs(tbRow.closingSigned || e.amount),
            runningType: (tbRow.closingSigned ?? 0) >= 0 ? 'Dr' : 'Cr',
          })),
      );
      return {
        ledger,
        openingBalance: ledger.openingBalance || 0,
        openingType: ledger.openingType || 'Dr',
        closingBalance: Math.abs(tbRow.closingSigned || 0),
        closingType: (tbRow.closingSigned ?? 0) >= 0 ? 'Dr' : 'Cr',
        rows,
      };
    }
    if (rawPath === '/finance/reports/gst') {
      return {
        outward: { taxable: 408000, cgst: 15660, sgst: 15660, igst: 42120, total: 481440, count: 2 },
        inward: { taxable: 177000, cgst: 6390, sgst: 6390, igst: 19080, total: 208860, count: 2 },
        netPayable: { cgst: 9270, sgst: 9270, igst: 23040, total: 41580 },
        hsnSummary: [
          { hsnCode: '87089900', gstRate: 18, qty: 300, taxable: 234000, tax: 42120 },
          { hsnCode: '84819090', gstRate: 18, qty: 120, taxable: 174000, tax: 31320 },
          { hsnCode: '72283029', gstRate: 18, qty: 500, taxable: 71000, tax: 12780 },
        ],
        vouchers: DEMO_VOUCHERS.filter((v) => ['Sales', 'Purchase'].includes(v.voucherType)),
      };
    }
    if (rawPath === '/finance/reports/tds') {
      return {
        totalTds: 1060,
        sections: [{ section: '194C', amount: 1060 }],
        vouchers: DEMO_VOUCHERS.filter((v) => (v.tdsAmount || 0) > 0),
      };
    }
    if (rawPath === '/finance/reports/cost-centres') {
      return {
        items: [
          { ...DEMO_COST_CENTRES[0], debit: 105500, credit: 234000, net: -128500 },
          { ...DEMO_COST_CENTRES[1], debit: 0, credit: 174000, net: -174000 },
          { ...DEMO_COST_CENTRES[2], debit: 0, credit: 0, net: 0 },
        ],
      };
    }
    if (rawPath === '/finance/reports/budget-variance') {
      return {
        items: [
          {
            ...DEMO_FIN_BUDGETS[0],
            rows: [{ targetType: 'group', targetName: 'Direct Expenses', budgeted: 300000, actual: 34500, variance: 265500 }],
          },
        ],
      };
    }
    if (rawPath === '/finance/brs') {
      const bankEntries = [];
      for (const v of DEMO_VOUCHERS) {
        for (const e of v.entries || []) {
          if (String(e.ledgerId?._id) === '65d000000000000000002103') {
            bankEntries.push({
              voucherId: v._id,
              entryId: e._id,
              voucherNumber: v.voucherNumber,
              voucherType: v.voucherType,
              date: v.date,
              bankLedgerName: 'HDFC Bank Current A/c',
              type: e.type,
              amount: e.amount,
              instrumentNo: e.instrumentNo || '',
              instrumentDate: e.instrumentDate || null,
              bankDate: e.bankDate || null,
              isReconciled: Boolean(e.isReconciled),
              narration: v.narration,
            });
          }
        }
      }
      return {
        bankLedgers: [DEMO_LEDGERS[2]],
        entries: bankEntries,
      };
    }

    // --- HR ROUTES ---
    if (rawPath === '/hr/bootstrap') {
      return {
        isHRAdmin: true,
        departments: [
          { _id: '65d000000000000000003011', name: 'Production' },
          { _id: '65d000000000000000003012', name: 'Quality' },
          { _id: '65d000000000000000003013', name: 'Store' },
          { _id: '65d000000000000000003014', name: 'Finance' },
        ],
        shifts: DEMO_SHIFTS,
        employees: DEMO_EMPLOYEES,
        holidays: DEMO_HOLIDAYS,
        announcements: [
          { _id: '65d000000000000000003601', title: 'ISO 9001:2015 Surveillance Audit Notice', body: 'All setup rework & final serial QC logs must be up to date by Friday.', pinned: true, createdAt: new Date().toISOString() },
        ],
        assets: [
          { _id: '65d000000000000000003701', assetCode: 'AST-MIC-04', name: 'Mitutoyo Digital Vernier 300mm', category: 'Instrument', assignedTo: DEMO_EMPLOYEES[2], status: 'assigned' },
        ],
        stats: {
          totalEmployees: DEMO_EMPLOYEES.length,
          activeEmployees: DEMO_EMPLOYEES.length,
          presentToday: 5,
          pendingLeaves: 1,
          openTickets: 1,
          activeVisitors: 1,
        },
      };
    }
    if (rawPath === '/hr/users') return { items: DEMO_TEAM };
    if (rawPath === '/hr/attendance') return { items: DEMO_ATTENDANCE };
    if (rawPath === '/hr/leaves') return { items: DEMO_LEAVES };
    if (rawPath === '/hr/payroll') return { items: DEMO_PAYROLL_RUNS };
    if (rawPath === '/hr/advances') return { items: [{ _id: '65d000000000000000003801', employeeId: DEMO_EMPLOYEES[0], amount: 5000, balance: 2500, reason: 'Medical advance', status: 'active' }] };
    if (rawPath === '/hr/expenses') return { items: [{ _id: '65d000000000000000003811', employeeId: DEMO_EMPLOYEES[2], category: 'Travel', amount: 1450, description: 'Vendor QC visit Rajkot', status: 'approved' }] };
    if (rawPath === '/hr/performance') return { items: [{ _id: '65d000000000000000003821', employeeId: DEMO_EMPLOYEES[0], cycle: 'Q3 2026', rating: 4.6, goalsSummary: 'Zero tool breakage across 2,000 parts' }] };
    if (rawPath === '/hr/trainings') return { items: [{ _id: '65d000000000000000003831', title: 'GD&T & Air Gauge Calibration', trainer: 'Neha Shah', date: new Date().toISOString().slice(0, 10), status: 'completed', attendeesCount: 6 }] };
    if (rawPath === '/hr/gate-passes') return { items: [{ _id: '65d000000000000000003841', visitorName: 'S. Kulkarni', company: 'Kulkarni Forgings', purpose: 'Blank inspection delivery', checkInAt: new Date().toISOString(), status: 'in' }] };
    if (rawPath === '/hr/tickets') return { items: [{ _id: '65d000000000000000003851', subject: 'Request Safety Shoes Pair (Size 9)', category: 'Safety', status: 'open', createdAt: new Date().toISOString() }] };

    // --- DOCUMENT IMPORT ROUTES ---
    if (rawPath === '/documents') {
      return {
        items: DEMO_DOCUMENT_IMPORTS,
        learnings: [
          { _id: '65d000000000000000004101', vendorName: 'Bharat Alloy Steels Pvt. Ltd.', preferredDocType: 'purchase_bill', correctionCount: 4, itemAliases: [{ rawDesc: 'EN24 Bright Bar 95', sku: 'RM-EN24-95' }] },
        ],
        suppliers: DEMO_SUPPLIERS,
        customers: DEMO_CUSTOMERS,
        products: DEMO_PRODUCTS,
        warehouses: DEMO_WAREHOUSES,
        ledgers: DEMO_LEDGERS,
        configured: { cloudinary: true, gemini: true },
      };
    }
    if (rawPath.startsWith('/documents/')) {
      return { document: DEMO_DOCUMENT_IMPORTS[0], jobs: [] };
    }

    // --- PRODUCTION v2 DEMO ROUTES ---
    if (rawPath === '/v2/production/context') {
      return {
        ok: true,
        data: {
          workOrders: [
            {
              ...DEMO_WORK_ORDERS[0],
              productId: DEMO_PRODUCTS[0],
              operations: [
                { operationId: '65d000000000000000000881', operationName: 'Setup 1: CNC OD/ID Turning', sequence: 0 },
                { operationId: '65d000000000000000000882', operationName: 'Setup 2: VMC PCD Drilling', sequence: 1 },
                { operationId: '65d000000000000000000883', operationName: 'Setup 3: Final CMM / Bore QC', sequence: 2 },
              ],
            },
          ],
          machines: DEMO_MACHINES,
          operators: DEMO_OPERATORS,
          rejectionReasons: [
            { code: 'none', label: 'No Rejection' },
            { code: 'dimensional_oversize', label: 'Dimensional — Oversize' },
            { code: 'surface_finish', label: 'Poor Surface Finish / chatter' },
            { code: 'tool_breakage', label: 'Tool Wear / Breakage' },
            { code: 'material_defect', label: 'Raw Material Blowhole / Crack' },
          ],
          thresholdPct: 5,
        },
      };
    }
    if (rawPath === '/v2/production/entries') {
      const today = new Date().toISOString().slice(0, 10);
      return {
        ok: true,
        nextCursor: null,
        data: {
          entries: [
            { _id: 'pv2-1', workOrderId: DEMO_WORK_ORDERS[0], operationName: 'Setup 2: VMC PCD Drilling', machineId: DEMO_MACHINES[1], date: today, shift: 'Day', goodQty: 145, rejectQty: 1, scrapQty: 1, reasonCode: 'surface_finish', source: 'manual', version: 1 },
            { _id: 'pv2-2', workOrderId: DEMO_WORK_ORDERS[0], operationName: 'Setup 1: CNC OD/ID Turning', machineId: DEMO_MACHINES[0], date: today, shift: 'Day', goodQty: 162, rejectQty: 2, scrapQty: 1, reasonCode: 'tool_breakage', source: 'photo_ai', version: 1 },
          ],
        },
      };
    }
    if (rawPath === '/v2/production/dashboard') {
      return {
        ok: true,
        data: {
          summary: { red: 1, yellow: 0, green: 0, unknown: 0, totalOpen: 1 },
          rejectionSpikes: [
            { kind: 'rejection_spike', severity: 'yellow', message: 'Mazak QuickTurn 250 CNC (Setup 1: Turning) rejection 6.2% vs 2.1% 30d avg' },
          ],
          orders: [
            {
              workOrderId: DEMO_WORK_ORDERS[0]._id,
              orderNumber: 'MWO-2026-031',
              product: DEMO_PRODUCTS[0],
              plannedQty: 200,
              totalGoodQty: 145,
              totalRejectQty: 3,
              dueDate: new Date(Date.now() + 2 * 86400000).toISOString(),
              expectedFinish: new Date(Date.now() + 5 * 86400000).toISOString(),
              risk: 'red',
              reasons: ['Slow operation (Setup 2: VMC PCD Drilling)', 'Material short (1 SKU)'],
              flags: [{ message: 'EN19 Forged Flange Blank issued 9.5% above BOM allowance' }],
              operations: [
                { operationName: 'Setup 1: CNC OD/ID Turning', goodQty: 162, rejectQty: 2, dailyRate: 54, daysNeeded: 0.7, lastEntryDate: new Date().toISOString().slice(0, 10) },
                { operationName: 'Setup 2: VMC PCD Drilling', goodQty: 145, rejectQty: 1, dailyRate: 29, daysNeeded: 1.9, lastEntryDate: new Date().toISOString().slice(0, 10) },
              ],
            },
          ],
        },
      };
    }
    if (rawPath.startsWith('/v2/production/workorders/') && rawPath.endsWith('/material-check')) {
      return {
        ok: true,
        data: {
          workOrder: DEMO_WORK_ORDERS[0],
          hasBom: true,
          shortage: {
            remainingQty: 55,
            shortageCount: 1,
            lines: [
              { productId: DEMO_PRODUCTS[4]._id, productName: 'EN19 Forged Flange Blank', sku: 'FB-EN19-90', unit: 'nos', bomQtyPerUnit: 1, wastagePercent: 2, required: 56.1, stockAvailable: 220, alreadyIssuedWip: 180, short: 16.1, isShort: true },
              { productId: DEMO_PRODUCTS[6]._id, productName: 'Anti-Rust VCI Poly Bag 6x8', sku: 'PK-VCI-068', unit: 'pcs', bomQtyPerUnit: 1, wastagePercent: 0, required: 55, stockAvailable: 850, alreadyIssuedWip: 0, short: 0, isShort: false },
            ],
          },
          consumptionAlerts: [{ message: 'EN19 Forged Flange Blank issued 9.5% above BOM expected qty' }],
        },
      };
    }
    if (rawPath === '/v2/production/ai/drafts') {
      return {
        ok: true,
        data: {
          drafts: [
            {
              _id: 'pv2-draft-1',
              type: 'photo',
              extractedRows: [
                {
                  rawWorkOrder: 'MWO-2026-031',
                  workOrderId: DEMO_WORK_ORDERS[0]._id,
                  operationName: 'Setup 2: VMC PCD Drilling',
                  rawMachine: 'VMC-02',
                  machineId: DEMO_MACHINES[1]._id,
                  goodQty: 48,
                  rejectQty: 2,
                  scrapQty: 0,
                  reasonCode: 'surface_finish',
                  unclearFields: ['goodQty'],
                },
              ],
            },
          ],
        },
      };
    }

    // --- 7 NEW ENTERPRISE v2 MODULES (DEMO READ-ONLY MOCKS) ---
    if (rawPath === '/v2/quality/context') return { ok: true, data: { items: DEMO_PRODUCTS, workOrders: DEMO_WORK_ORDERS, plans: [{ _id: 'qp-1', stage: 'in_process', operationName: 'Setup 1 OD Turning', itemId: DEMO_PRODUCTS[0]._id, parameters: [{ name: 'OD Bearing Journal', min: 49.98, max: 50.02, unit: 'mm' }] }], gauges: [{ _id: 'qg-1', code: 'MIC-012', name: 'Outside Micrometer 25-50mm', nextDue: '2026-12-28' }] } };
    if (rawPath === '/v2/quality/inspections') return { ok: true, data: { inspections: [{ _id: 'qi-1', lotNo: 'LOT-2026-08', stage: 'in_process', inspectedQty: 20, rejectedQty: 1, result: 'reject', itemId: DEMO_PRODUCTS[0] }] } };
    if (rawPath === '/v2/quality/ncrs') return { ok: true, data: { ncrs: [{ _id: 'qncr-1', ncrNo: 'NCR-2026-004', lotNo: 'LOT-2026-08', defectCode: 'OUT_OF_TOLERANCE', qty: 1, status: 'open', disposition: 'pending', itemId: DEMO_PRODUCTS[0] }] } };
    if (rawPath === '/v2/quality/capas') return { ok: true, data: { capas: [{ _id: 'qca-1', capaNo: 'CAPA-101', rootCause: 'Insert wear after 85 pcs causing OD oversize' }] } };
    if (rawPath === '/v2/quality/dashboard') return { ok: true, data: { repeatDefects: [{ defectCode: 'SURFACE_FINISH', itemName: DEMO_PRODUCTS[0].name, count: 3 }], pareto: [{ defectCode: 'SURFACE_FINISH', qty: 5 }, { defectCode: 'OD_OVERSIZE', qty: 2 }], gaugeAlerts: [] } };
    if (rawPath.startsWith('/v2/quality/trace/')) return { ok: true, data: { materialLots: [DEMO_MATERIAL_LOTS[0]], batches: [DEMO_BATCHES[0]], productionEntries: [{ _id: 'pe-1' }], inspections: [{ _id: 'qi-1', lotNo: 'LOT-2026-08', result: 'accept' }], ncrs: [], dispatches: [DEMO_DISPATCHES[0]] } };

    if (rawPath === '/v2/maintenance/breakdowns') return { ok: true, data: { breakdowns: [{ _id: 'bk-1', ticketNo: 'BD-202611', machineId: DEMO_MACHINES[0], description: 'Coolant pressure drop alarm', status: 'assigned', priority: 'high' }] } };
    if (rawPath === '/v2/maintenance/pm-plans') return { ok: true, data: { plans: [{ _id: 'pm-1', title: 'Monthly Spindle Runout & Lubrication', machineId: DEMO_MACHINES[0], everyDays: 30, nextDue: '2026-12-27' }] } };
    if (rawPath === '/v2/maintenance/dashboard') return { ok: true, data: { repeatFaults: [], machineStats: [{ machineId: DEMO_MACHINES[0]._id, machineName: DEMO_MACHINES[0].name, code: DEMO_MACHINES[0].code, breakdownsMonth: 2, downtimeMinutes: 90, mttrMinutes: 45, mtbfMinutes: 14310 }] } };

    if (rawPath === '/v2/toolroom/tools') return { ok: true, data: { tools: [{ _id: 'die-1', code: 'DIE-401', name: 'Progressive Flange Blanking Die', type: 'die', status: 'available', strokesSinceService: 8400, serviceLimit: 10000, totalStrokes: 48400, nextAlert: 'warning_80' }] } };

    if (rawPath === '/v2/stores/summary') {
      return {
        ok: true,
        data: {
          belowReorderCount: 1,
          slowOrDeadCount: 1,
          holdsCount: 1,
          items: DEMO_PRODUCTS.map((p, idx) => ({
            productId: p._id,
            name: p.name,
            sku: p.sku,
            category: p.category,
            unit: p.unit || 'pcs',
            onHand: 120 - idx * 15,
            heldQty: idx === 0 ? 20 : 0,
            available: 100 - idx * 15,
            reorderPoint: 30,
            belowReorder: 100 - idx * 15 <= 30,
            abcClass: idx === 0 ? 'A' : idx === 1 ? 'B' : 'C',
            movementClass: idx === 4 ? 'slow_90d' : 'active',
          })),
        },
      };
    }
    if (rawPath === '/v2/stores/holds') return { ok: true, data: [{ _id: 'sh-1', lotNo: 'LOT-RAW-901', productId: DEMO_PRODUCTS[4], qty: 20, holdStatus: 'on_hold' }] };
    if (rawPath === '/v2/stores/counts') return { ok: true, data: [{ _id: 'sc-1', countNo: 'CNT-DEMO-1', warehouseId: DEMO_WAREHOUSES[0], status: 'draft', lines: [{ productName: DEMO_PRODUCTS[0].name, systemQty: 120, countedQty: 118, variance: -2 }] }] };

    if (rawPath === '/v2/finance/three-way-match') return { ok: true, data: [{ _id: 'twm-1', status: 'mismatch', poAmountPaise: 5000000, billedAmountPaise: 5250000, differences: ['Billed amount (52500) exceeds PO amount (50000)'] }] };
    if (rawPath === '/v2/finance/msme-tracker') return { ok: true, data: { profiles: [], alerts: [{ voucherId: 'mv-1', supplierName: 'Shree Alloy Steel Traders', voucherNumber: 'PUR-0014', dueDate: '2026-12-26', daysLeft: 4, overdue: false }] } };
    if (rawPath === '/v2/finance/cashflow-forecast') return { ok: true, data: { horizonDays: 30, expectedInflow: 685000, expectedOutflow: 410000, netProjected: 275000 } };
    if (rawPath === '/v2/finance/gstr2b') return { ok: true, data: [{ _id: 'g2b-1', invoiceNo: 'SAS/26-27/109', matchStatus: 'matched', note: 'ITC verified' }] };
    if (rawPath === '/v2/finance/bank-imports') return { ok: true, data: [{ _id: 'bi-1', filename: 'hdfc-dec.csv', rows: [{}], balanceMatches: true }] };

    if (rawPath === '/v2/hr/attendance-flags') return { ok: true, data: [{ _id: 'hf-1', employeeId: { name: 'Ramesh Patel' }, date: '2026-12-21', type: 'missing_checkout', details: 'Checked in 08:55, missing check-out' }] };
    if (rawPath === '/v2/hr/pre-payroll-check') return { ok: true, data: { month: 12, year: 2026, runStatus: 'draft', warnings: [{ employeeName: 'Hitesh Patel', severity: 'high', reason: 'Missing Bank Account or IFSC code' }] } };
    if (rawPath === '/v2/hr/skills') return { ok: true, data: [{ _id: 'hs-1', employeeId: { name: 'Ramesh Patel' }, operationName: 'Setup 1: CNC OD/ID Turning', level: 'L4_trainer' }] };
    if (rawPath === '/v2/hr/roster') return { ok: true, data: [{ _id: 'hr-1', date: '2026-12-22', employeeId: { name: 'Ramesh Patel' }, shiftId: { name: 'Day Shift' } }] };

    if (rawPath === '/v2/owner/today') {
      return {
        ok: true,
        data: {
          summary: {
            date: new Date().toISOString().slice(0, 10),
            production: { goodQty: 307, rejectQty: 3, rejectRatePct: 0.97, delaysToday: 1 },
            quality: { openNCRs: 1, gaugesDueSoon: 1 },
            maintenance: { openBreakdowns: 1 },
            toolroom: { toolsServiceDue: 1 },
            stores: { pendingSalesOrders: 2, pendingPurchaseOrders: 2 },
            hr: { presentToday: 18, activeEmployees: 20 },
            finance: { salesToday: 185000, purchaseToday: 62000, vouchersPostedToday: 4 },
          },
          alerts: [
            { _id: 'oa-1', targetPage: 'Maintenance v2', status: 'open', message: '1 machine breakdown ticket currently open (CNC-01 coolant drop)' },
            { _id: 'oa-2', targetPage: 'Toolroom v2', status: 'open', message: '1 die/mould reached >=80% stroke service limit (DIE-401)' },
            { _id: 'oa-3', targetPage: 'Quality v2', status: 'open', message: '1 open Quality NCR waiting disposition (NCR-2026-004)' },
          ],
          digestText: 'StockPilot Daily Digest\n• Production: 307 good pcs | 3 reject (0.97%)\n• Workforce: 18/20 present today\n• Maintenance: 1 open breakdown\n• Quality & Tooling: 1 open NCR, 1 die at 84% life\n• Orders & Finance: 2 open Sales Orders | INR 1,85,000 billed today',
        },
      };
    }

    return { items: [], total: 0 };
  };
}
