import { z } from 'zod';
import {
  Organization,
  User,
  SalesOrder,
  JobWorkOrder,
  PurchaseOrder,
  GoodsReceipt,
  Dispatch,
  Customer,
  Supplier,
  Operator,
  Product,
  Stock,
  ProductionBatch,
  ProductionRecord,
  ManufacturingWorkOrder,
  SetupExecution,
  Machine,
  Inspection,
  Employee,
  Shift,
  Attendance,
  LeaveRequest,
  PayrollRun,
  Announcement,
  AccountGroup,
  Ledger,
  Voucher,
  CostCategory,
  CostCentre,
  Currency,
} from '../../../models/index.js';
import { WorkOrderProgress, ProductionEntryV2 } from '../../production-v2/models.js';
import { InspectionNCR } from '../../quality-v2/models.js';
import { MachineBreakdown } from '../../maintenance-v2/models.js';
import { buildOrder360Trace } from '../../owner-v2/order360.service.js';
import { computeLedgerBalances, computeBillOutstandings, ensureTallyDefaults } from '../../../lib/accounting.js';
import { searchKnowledge } from '../services/rag.service.js';
import { redactSensitiveFields } from '../services/safety.service.js';
import { AIActionLog } from '../models/index.js';

const PROD_ROLES = ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user'];
const QUAL_ROLES = ['owner', 'admin', 'quality_manager', 'qc_inspector'];
const STORE_ROLES = ['owner', 'admin', 'store_manager', 'store_supervisor', 'store_user'];
const FIN_ROLES = ['owner', 'admin', 'finance_manager', 'accountant'];
const HR_ROLES = ['owner', 'admin', 'hr_manager', 'hr_executive'];
const ALL_NON_VIEWER = [...new Set([...PROD_ROLES, ...QUAL_ROLES, ...STORE_ROLES, ...FIN_ROLES, ...HR_ROLES, 'worker'])];

const MAX_TOOL_OUTPUT_CHARS = 14000;

export const TOOLS = [
  {
    name: 'getCompanyProfile',
    description: 'Get the authenticated user’s company/organization profile (name, address, phone, email, GST, factoryType, status, employee/user/machine/product counts, and joining code for Owner/Admin).',
    allowedRoles: ALL_NON_VIEWER,
    inputSchema: z.object({}),
    jsonSchema: { type: 'object', properties: {} },
    async execute({ organizationId, role }) {
      const [company, empCount, userCount, machineCount, productCount] = await Promise.all([
        Organization.findById(organizationId)
          .select('name gstNumber email address phone factoryType companyCode verified status featureFlags')
          .lean(),
        Employee.countDocuments({ organizationId, status: { $in: ['active', 'probation', 'on_notice'] } }),
        User.countDocuments({ organizationId }),
        Machine.countDocuments({ organizationId }),
        Product.countDocuments({ organizationId, active: true }),
      ]);
      if (!company) return { found: false, message: 'Company record not found.' };
      const isAdmin = ['owner', 'admin'].includes(role);
      return {
        found: true,
        company: {
          name: company.name,
          address: company.address,
          email: company.email,
          phone: company.phone || 'Not set',
          gstNumber: company.gstNumber || 'Not set',
          factoryType: company.factoryType,
          status: company.status,
          verified: company.verified,
          ...(isAdmin ? { joiningCode: company.companyCode || 'Not generated' } : {}),
        },
        counts: {
          activeEmployees: empCount,
          appUsers: userCount,
          machines: machineCount,
          activeProducts: productCount,
        },
      };
    },
  },
  {
    name: 'listEmployees',
    description: 'List employees in the company directory with code, name, department, designation, employment type, status, joining date, work location, shift, reporting manager, email, and phone. Use when user asks who works in the company, employee names/list/roster, or searches for an employee.',
    allowedRoles: [...HR_ROLES],
    inputSchema: z.object({
      search: z.string().max(80).optional(),
      department: z.string().max(60).optional(),
      status: z.enum(['all', 'active', 'probation', 'on_notice', 'exited']).optional(),
    }),
    jsonSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Optional filter by employee name, code, or designation' },
        department: { type: 'string', description: 'Optional department name filter' },
        status: { type: 'string', enum: ['all', 'active', 'probation', 'on_notice', 'exited'] },
      },
    },
    async execute({ organizationId }, args) {
      const filter = { organizationId };
      if (args.status && args.status !== 'all') filter.status = args.status;
      if (args.department) {
        const esc = args.department.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.department = { $regex: esc, $options: 'i' };
      }
      if (args.search) {
        const esc = args.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { name: { $regex: esc, $options: 'i' } },
          { employeeCode: { $regex: esc, $options: 'i' } },
          { designation: { $regex: esc, $options: 'i' } },
        ];
      }
      const [items, total] = await Promise.all([
        Employee.find(filter)
          .populate('shiftId', 'name startTime endTime')
          .populate('reportingManagerId', 'name employeeCode')
          .select('employeeCode name email phone department designation employmentType status dateOfJoining workLocation shiftId reportingManagerId userId operatorId')
          .sort({ employeeCode: 1 })
          .limit(60)
          .lean(),
        Employee.countDocuments(filter),
      ]);
      return {
        total,
        returned: items.length,
        employees: items.map((e) => ({
          employeeCode: e.employeeCode,
          name: e.name,
          department: e.department,
          designation: e.designation,
          employmentType: e.employmentType,
          status: e.status,
          dateOfJoining: e.dateOfJoining ? new Date(e.dateOfJoining).toISOString().slice(0, 10) : '',
          workLocation: e.workLocation || '',
          shift: e.shiftId ? `${e.shiftId.name} (${e.shiftId.startTime}-${e.shiftId.endTime})` : 'Default',
          reportingManager: e.reportingManagerId ? `${e.reportingManagerId.name} (${e.reportingManagerId.employeeCode})` : 'None',
          email: e.email || '',
          phone: e.phone || '',
          loginLinked: Boolean(e.userId),
          operatorLinked: Boolean(e.operatorId),
        })),
      };
    },
  },
  {
    name: 'listTeamUsers',
    description: 'List app login user accounts in the company with name, email, assigned role, and requested role (Owner/Admin only).',
    allowedRoles: ['owner', 'admin'],
    inputSchema: z.object({}),
    jsonSchema: { type: 'object', properties: {} },
    async execute({ organizationId }) {
      const users = await User.find({ organizationId })
        .select('name email role requestedRole emailVerified createdAt')
        .sort({ createdAt: -1 })
        .limit(80)
        .lean();
      return {
        total: users.length,
        users: users.map((u) => ({
          name: u.name,
          email: u.email,
          role: u.role,
          requestedRole: u.requestedRole,
          emailVerified: u.emailVerified,
        })),
      };
    },
  },
  {
    name: 'listCustomers',
    description: 'List or search company customers (name, code, state, GSTIN, phone, email).',
    allowedRoles: [...STORE_ROLES, ...FIN_ROLES, ...PROD_ROLES],
    inputSchema: z.object({ search: z.string().max(80).optional() }),
    jsonSchema: { type: 'object', properties: { search: { type: 'string' } } },
    async execute({ organizationId }, args) {
      const filter = { organizationId };
      if (args.search) {
        const esc = args.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [{ name: { $regex: esc, $options: 'i' } }, { customerCode: { $regex: esc, $options: 'i' } }];
      }
      const [items, total] = await Promise.all([
        Customer.find(filter).select('name customerCode state gstin phone email').sort({ name: 1 }).limit(50).lean(),
        Customer.countDocuments(filter),
      ]);
      return { total, customers: items };
    },
  },
  {
    name: 'listSuppliers',
    description: 'List or search company suppliers/vendors (name, state, GSTIN, phone, email).',
    allowedRoles: [...STORE_ROLES, ...FIN_ROLES],
    inputSchema: z.object({ search: z.string().max(80).optional() }),
    jsonSchema: { type: 'object', properties: { search: { type: 'string' } } },
    async execute({ organizationId }, args) {
      const filter = { organizationId };
      if (args.search) {
        const esc = args.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.name = { $regex: esc, $options: 'i' };
      }
      const [items, total] = await Promise.all([
        Supplier.find(filter).select('name state gstin phone email').sort({ name: 1 }).limit(50).lean(),
        Supplier.countDocuments(filter),
      ]);
      return { total, suppliers: items };
    },
  },
  {
    name: 'listMachinesAndOperators',
    description: 'List shopfloor machines (name, code, location) and operators (name, employee code, active status).',
    allowedRoles: [...PROD_ROLES, ...QUAL_ROLES, ...HR_ROLES],
    inputSchema: z.object({}),
    jsonSchema: { type: 'object', properties: {} },
    async execute({ organizationId }) {
      const [machines, operators] = await Promise.all([
        Machine.find({ organizationId }).select('name code location').sort({ code: 1 }).limit(80).lean(),
        Operator.find({ organizationId }).select('name employeeCode active').sort({ employeeCode: 1 }).limit(80).lean(),
      ]);
      return {
        machineCount: machines.length,
        machines,
        operatorCount: operators.length,
        operators,
      };
    },
  },
  {
    name: 'getProductionSummary',
    description: 'Get live production output (good, reject, scrap), open work orders, and delayed orders for a date (YYYY-MM-DD).',
    allowedRoles: [...PROD_ROLES, ...QUAL_ROLES, ...STORE_ROLES],
    inputSchema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
    jsonSchema: {
      type: 'object',
      properties: { date: { type: 'string', description: 'Optional YYYY-MM-DD date (defaults to today)' } },
    },
    async execute({ organizationId }, args) {
      const date = args.date || new Date().toISOString().slice(0, 10);
      const [v2Agg, legacyAgg, delayedWOs, openWOs] = await Promise.all([
        ProductionEntryV2.aggregate([
          { $match: { organizationId, date, isDeleted: false } },
          { $group: { _id: null, good: { $sum: '$goodQty' }, reject: { $sum: '$rejectQty' }, scrap: { $sum: '$scrapQty' }, entries: { $sum: 1 } } },
        ]),
        ProductionRecord.aggregate([
          { $match: { organizationId, recordDate: date } },
          { $group: { _id: null, ok: { $sum: '$okQuantity' }, reject: { $sum: '$rejectedQuantity' }, rework: { $sum: '$reworkQuantity' }, entries: { $sum: 1 } } },
        ]),
        WorkOrderProgress.find({ organizationId, risk: { $in: ['red', 'yellow'] } }).select('orderNumber plannedQty totalGoodQty risk dueDate reasons').limit(15).lean(),
        ManufacturingWorkOrder.countDocuments({ organizationId, status: { $nin: ['completed', 'cancelled'] } }),
      ]);
      const v2 = v2Agg[0] || { good: 0, reject: 0, scrap: 0, entries: 0 };
      const leg = legacyAgg[0] || { ok: 0, reject: 0, rework: 0, entries: 0 };
      return {
        date,
        fastShopfloor: v2,
        productionRecords: leg,
        openWorkOrders: openWOs,
        delayedOrAtRisk: delayedWOs,
      };
    },
  },
  {
    name: 'getMachineDowntime',
    description: 'Get open machine breakdowns and maintenance status across plant machines.',
    allowedRoles: [...PROD_ROLES, ...QUAL_ROLES],
    inputSchema: z.object({}),
    jsonSchema: { type: 'object', properties: {} },
    async execute({ organizationId }) {
      const [machines, openBreakdowns] = await Promise.all([
        Machine.find({ organizationId }).select('name code location').limit(100).lean(),
        MachineBreakdown.find({ organizationId, isDeleted: false, status: { $in: ['open', 'assigned', 'waiting_for_part'] } })
          .populate('machineId', 'name code')
          .select('ticketNo status issue reportedAt machineId')
          .limit(30)
          .lean(),
      ]);
      return {
        totalMachines: machines.length,
        openBreakdownsCount: openBreakdowns.length,
        openBreakdowns: openBreakdowns.map((b) => ({
          ticketNo: b.ticketNo,
          machine: b.machineId?.name || 'Machine',
          code: b.machineId?.code || '',
          status: b.status,
          issue: b.issue,
          reportedAt: b.reportedAt,
        })),
      };
    },
  },
  {
    name: 'getInventoryStatus',
    description: 'Get current warehouse inventory stock balances and low-stock alerts (optionally search by product name or SKU).',
    allowedRoles: [...STORE_ROLES, ...PROD_ROLES, ...FIN_ROLES],
    inputSchema: z.object({ search: z.string().max(80).optional(), lowStockOnly: z.boolean().optional() }),
    jsonSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Optional product name or SKU filter' },
        lowStockOnly: { type: 'boolean', description: 'Set true to return only items at or below reorder point' },
      },
    },
    async execute({ organizationId }, args) {
      const pFilter = { organizationId, active: true };
      if (args.search) {
        const esc = args.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        pFilter.$or = [{ name: { $regex: esc, $options: 'i' } }, { sku: { $regex: esc, $options: 'i' } }];
      }
      const products = await Product.find(pFilter).select('_id name sku unit reorderPoint category').limit(60).lean();
      const pids = products.map((p) => p._id);
      const stockAgg = pids.length
        ? await Stock.aggregate([
            { $match: { organizationId, productId: { $in: pids } } },
            { $group: { _id: '$productId', onHand: { $sum: '$quantity' } } },
          ])
        : [];
      const sMap = new Map(stockAgg.map((s) => [String(s._id), Number(s.onHand || 0)]));
      let items = products.map((p) => {
        const onHand = sMap.get(String(p._id)) || 0;
        const rp = Number(p.reorderPoint || 0);
        return { name: p.name, sku: p.sku, unit: p.unit, category: p.category, onHand, reorderPoint: rp, lowStock: onHand <= rp };
      });
      if (args.lowStockOnly) items = items.filter((i) => i.lowStock);
      return { count: items.length, items: items.slice(0, 40) };
    },
  },
  {
    name: 'getQualityReport',
    description: 'Get quality inspection summary, rejection counts, and open NCRs.',
    allowedRoles: [...QUAL_ROLES, ...PROD_ROLES],
    inputSchema: z.object({ days: z.number().int().min(1).max(90).optional() }),
    jsonSchema: {
      type: 'object',
      properties: { days: { type: 'number', description: 'Lookback window in days (default 7)' } },
    },
    async execute({ organizationId }, args) {
      const days = args.days || 7;
      const since = new Date(Date.now() - days * 86400000);
      const [inspections, openNCRs] = await Promise.all([
        Inspection.find({ organizationId, createdAt: { $gte: since } })
          .select('reportNumber inspectionType okQuantity rejectedQuantity reworkQuantity overallResult approvedAt')
          .sort({ createdAt: -1 })
          .limit(40)
          .lean(),
        InspectionNCR.find({ organizationId, status: 'open', isDeleted: false })
          .select('ncrNo defectCode qty status')
          .limit(20)
          .lean(),
      ]);
      const totals = inspections.reduce(
        (acc, x) => ({
          ok: acc.ok + Number(x.okQuantity || 0),
          rejected: acc.rejected + Number(x.rejectedQuantity || 0),
          rework: acc.rework + Number(x.reworkQuantity || 0),
        }),
        { ok: 0, rejected: 0, rework: 0 },
      );
      const denom = totals.ok + totals.rejected + totals.rework;
      return {
        windowDays: days,
        inspectionCount: inspections.length,
        totals,
        rejectionRatePct: denom > 0 ? Math.round((totals.rejected / denom) * 10000) / 100 : 0,
        openNCRsCount: openNCRs.length,
        openNCRs,
        recentInspections: inspections.slice(0, 12),
      };
    },
  },
  {
    name: 'getPendingOrders',
    description: 'Get open/pending Sales Orders, Job Work Orders, and Purchase Orders.',
    allowedRoles: [...STORE_ROLES, ...FIN_ROLES, ...PROD_ROLES],
    inputSchema: z.object({ kind: z.enum(['all', 'sales', 'jobwork', 'purchase']).optional() }),
    jsonSchema: {
      type: 'object',
      properties: { kind: { type: 'string', enum: ['all', 'sales', 'jobwork', 'purchase'] } },
    },
    async execute({ organizationId, role }, args) {
      const kind = args.kind || 'all';
      const showMoney = [...FIN_ROLES].includes(role);
      const out = {};
      if (kind === 'all' || kind === 'sales') {
        const sos = await SalesOrder.find({ organizationId, status: { $nin: ['completed', 'cancelled'] } })
          .populate('customerId', 'name')
          .populate('productId', 'name sku')
          .sort({ createdAt: -1 })
          .limit(25)
          .lean();
        out.salesOrders = sos.map((o) => ({
          orderNumber: o.orderNumber,
          customer: o.customerId?.name || '',
          product: o.productId?.name || '',
          sku: o.productId?.sku || '',
          qty: o.quantity,
          status: o.status,
          ...(showMoney ? { unitPrice: o.unitPrice, totalAmount: o.totalAmount } : {}),
        }));
      }
      if (kind === 'all' || kind === 'jobwork') {
        const jws = await JobWorkOrder.find({ organizationId, status: { $nin: ['completed', 'closed', 'cancelled'] } })
          .populate('customerId', 'name')
          .populate('productId', 'name sku')
          .sort({ createdAt: -1 })
          .limit(25)
          .lean();
        out.jobWorkOrders = jws.map((o) => ({
          orderNumber: o.orderNumber,
          customer: o.customerId?.name || '',
          product: o.productId?.name || '',
          qty: o.orderedQuantity,
          status: o.status,
        }));
      }
      if ((kind === 'all' || kind === 'purchase') && [...STORE_ROLES, ...FIN_ROLES].includes(role)) {
        const pos = await PurchaseOrder.find({ organizationId, status: { $in: ['draft', 'ordered', 'partial'] } })
          .populate('supplierId', 'name')
          .sort({ createdAt: -1 })
          .limit(25)
          .lean();
        out.purchaseOrders = pos.map((p) => ({
          poNumber: p.poNumber || `PO-${String(p._id).slice(-6).toUpperCase()}`,
          supplier: p.supplierId?.name || '',
          status: p.status,
          lineCount: p.lines?.length || 0,
        }));
      }
      return out;
    },
  },
  {
    name: 'getOrder360Cost',
    description: 'Analyze full manufacturing order traceability & actual cost (material, labour, machine, electricity, scrap, rejections, dispatch, net profit) using Order-360 engine. Search by orderNumber, customer name, or product name.',
    allowedRoles: [...FIN_ROLES],
    inputSchema: z.object({ query: z.string().trim().min(1).max(100) }),
    jsonSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Order number, customer name (e.g. PMI Engineering), or product name (e.g. Screw Jack)' } },
      required: ['query'],
    },
    async execute({ organizationId }, args) {
      const esc = args.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(esc, 'i');
      const [sales, jobs] = await Promise.all([
        SalesOrder.find({ organizationId }).populate('customerId', 'name').populate('productId', 'name sku').sort({ createdAt: -1 }).limit(80).lean(),
        JobWorkOrder.find({ organizationId }).populate('customerId', 'name').populate('productId', 'name sku').sort({ createdAt: -1 }).limit(80).lean(),
      ]);
      const matchFn = (o) => rx.test(o.orderNumber || '') || rx.test(o.customerId?.name || '') || rx.test(o.productId?.name || '');
      const hitSO = sales.find(matchFn);
      const hitJW = !hitSO ? jobs.find(matchFn) : null;
      const target = hitSO || hitJW;
      if (!target) return { found: false, message: `No Sales Order or Job Work Order matched "${args.query}".` };
      const orderType = hitSO ? 'sales' : 'jobwork';
      const trace = await buildOrder360Trace(organizationId, orderType, target._id);
      if (!trace) return { found: false, message: 'Order trace unavailable.' };
      return {
        found: true,
        orderType,
        orderNumber: trace.order?.orderNumber,
        customer: trace.order?.customerId?.name,
        product: trace.order?.productId?.name,
        costing: trace.costing,
        missingDataNotes: [
          ...(trace.costing?.labourCost === 0 ? ['Operator hourly rate or shift hours missing — labour cost may be ₹0 in ERP'] : []),
          ...(trace.costing?.machineOperatingCost === 0 ? ['Machine hourly rate not configured — machine cost may be ₹0'] : []),
          ...(trace.costing?.netMaterialCost === 0 ? ['No linked PO/material issue cost found for this order'] : []),
        ],
      };
    },
  },
  {
    name: 'getReceivablesPayables',
    description: 'Get live company receivables, payables, P&L summary (sales, expenses, gross profit, net profit), and cash/bank balance.',
    allowedRoles: [...FIN_ROLES],
    inputSchema: z.object({}),
    jsonSchema: { type: 'object', properties: {} },
    async execute({ organizationId }) {
      await ensureTallyDefaults(organizationId, { AccountGroup, Ledger, Currency, CostCategory, CostCentre });
      const [groups, ledgers, vouchers] = await Promise.all([
        AccountGroup.find({ organizationId }).lean(),
        Ledger.find({ organizationId }).lean(),
        Voucher.find({ organizationId, status: 'posted' }).lean(),
      ]);
      const report = computeLedgerBalances({ groups, ledgers, vouchers });
      const out = computeBillOutstandings({ ledgers, groups, vouchers });
      return {
        profitAndLoss: {
          sales: report.profitAndLoss.sales,
          purchases: report.profitAndLoss.purchases,
          directExpenses: report.profitAndLoss.directExpenses,
          indirectExpenses: report.profitAndLoss.indirectExpenses,
          grossProfit: report.profitAndLoss.grossProfit,
          netProfit: report.profitAndLoss.netProfit,
        },
        cashAndBank: report.ratios.cashAndBank,
        totalReceivable: out.totalReceivable,
        totalPayable: out.totalPayable,
        topReceivables: out.receivables.slice(0, 10),
        topPayables: out.payables.slice(0, 10),
      };
    },
  },
  {
    name: 'getAttendanceSummary',
    description: 'Get company-wide employee headcount and attendance summary for a date (HR/Owner only).',
    allowedRoles: [...HR_ROLES],
    inputSchema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
    jsonSchema: { type: 'object', properties: { date: { type: 'string' } } },
    async execute({ organizationId }, args) {
      const date = args.date || new Date().toISOString().slice(0, 10);
      const [totalEmployees, records, pendingLeaves] = await Promise.all([
        Employee.countDocuments({ organizationId, status: { $in: ['active', 'probation', 'on_notice'] } }),
        Attendance.find({ organizationId, date }).select('status overtimeHours').lean(),
        LeaveRequest.countDocuments({ organizationId, status: 'pending' }),
      ]);
      return {
        date,
        totalEmployees,
        present: records.filter((r) => ['present', 'on_duty'].includes(r.status)).length,
        halfDay: records.filter((r) => r.status === 'half_day').length,
        absent: records.filter((r) => r.status === 'absent').length,
        onLeave: records.filter((r) => r.status === 'on_leave').length,
        unmarked: Math.max(0, totalEmployees - records.length),
        totalOvertimeHours: Math.round(records.reduce((s, r) => s + Number(r.overtimeHours || 0), 0) * 100) / 100,
        pendingLeaves,
      };
    },
  },
  {
    name: 'getMySelfServiceSummary',
    description: 'Get the CURRENT logged-in user’s OWN personal attendance (with in/out time & OT), leave balances, latest payslip, and general notices. Never returns other employees’ data.',
    allowedRoles: ALL_NON_VIEWER,
    inputSchema: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
    jsonSchema: { type: 'object', properties: { month: { type: 'string', description: 'Optional YYYY-MM' } } },
    async execute({ organizationId, userId }, args) {
      const month = args.month || new Date().toISOString().slice(0, 7);
      const emp = await Employee.findOne({ organizationId, userId })
        .select('employeeCode name department designation leaveBalances salaryStructure')
        .lean();
      const notices = await Announcement.find({ organizationId }).sort({ pinned: -1, createdAt: -1 }).limit(5).select('title category content createdAt').lean();
      if (!emp) return { linked: false, message: 'Your user login is not linked to an Employee profile yet. Ask HR to link it.', notices };
      const [att, leaves, run] = await Promise.all([
        Attendance.find({ organizationId, employeeId: emp._id, date: { $regex: `^${month}` } })
          .select('date status checkIn checkOut overtimeHours source')
          .sort({ date: -1 })
          .limit(31)
          .lean(),
        LeaveRequest.find({ organizationId, employeeId: emp._id }).sort({ createdAt: -1 }).limit(10).select('leaveType fromDate toDate days status').lean(),
        PayrollRun.findOne({ organizationId, 'items.employeeId': emp._id }).sort({ year: -1, month: -1 }).lean(),
      ]);
      const mySlip = run?.items?.find((i) => String(i.employeeId) === String(emp._id)) || null;
      return {
        linked: true,
        month,
        employee: { code: emp.employeeCode, name: emp.name, department: emp.department, designation: emp.designation },
        leaveBalances: emp.leaveBalances,
        attendanceSummary: {
          presentDays: att.filter((a) => ['present', 'on_duty'].includes(a.status)).length,
          absentDays: att.filter((a) => a.status === 'absent').length,
          overtimeHours: Math.round(att.reduce((s, a) => s + Number(a.overtimeHours || 0), 0) * 100) / 100,
          recentRecords: att.slice(0, 10),
        },
        latestPayslip: mySlip ? { month: run.month, year: run.year, status: run.status, netPay: mySlip.netPay, grossPay: mySlip.grossPay, totalDeductions: mySlip.totalDeductions } : null,
        recentLeaves: leaves,
        notices,
      };
    },
  },
  {
    name: 'searchManufacturingKnowledge',
    description: 'Search approved company SOPs, CNC machine manuals, controller references, and global verified engineering documents.',
    allowedRoles: ALL_NON_VIEWER,
    inputSchema: z.object({ query: z.string().trim().min(2).max(200), controllerType: z.string().max(60).optional() }),
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        controllerType: { type: 'string', description: 'Optional e.g. Fanuc, Siemens, Haas' },
      },
      required: ['query'],
    },
    async execute({ organizationId, role }, args) {
      const hits = await searchKnowledge({ organizationId, role, query: args.query, controllerType: args.controllerType || '', topK: 5 });
      return { count: hits.length, results: hits.map((h) => ({ title: h.title, revision: h.revision, pageNumber: h.pageNumber, section: h.section, excerpt: h.excerpt, score: h.score })) };
    },
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export function getAuthorizedToolDefinitions(role) {
  return TOOLS.filter((t) => t.allowedRoles.includes(role)).map((t) => ({
    name: t.name,
    description: t.description,
    jsonSchema: t.jsonSchema,
  }));
}

export async function executeAuthorizedTool({ name, rawArgs = {}, user, conversationId = null }) {
  const started = Date.now();
  const tool = TOOL_MAP.get(name);
  if (!tool) {
    return { ok: false, error: `Unknown tool "${name}"` };
  }
  if (!tool.allowedRoles.includes(user.role)) {
    void AIActionLog.create({
      organizationId: user.organizationId,
      userId: user.id,
      userRole: user.role,
      conversationId,
      actionType: 'tool_denied',
      toolName: name,
      sanitizedArgs: redactSensitiveFields(rawArgs),
      status: 'denied',
      resultSummary: `Blocked unauthorized role "${user.role}"`,
      durationMs: Date.now() - started,
    }).catch(() => {});
    return { ok: false, forbidden: true, error: `Access denied: role "${user.role}" is not authorized to use ${name}.` };
  }

  const parsed = tool.inputSchema.safeParse(rawArgs || {});
  if (!parsed.success) {
    return { ok: false, error: `Invalid arguments: ${parsed.error.issues.map((i) => i.message).join('; ')}` };
  }

  try {
    const rawResult = await tool.execute(
      { organizationId: user.organizationId, userId: user.id, role: user.role },
      parsed.data,
    );
    const allowSalary = name === 'getMySelfServiceSummary' || HR_ROLES.includes(user.role);
    const safeResult = redactSensitiveFields(rawResult, { allowSalary });
    const serialized = JSON.stringify(safeResult);
    const compact = serialized.length > MAX_TOOL_OUTPUT_CHARS
      ? { truncated: true, preview: serialized.slice(0, MAX_TOOL_OUTPUT_CHARS) }
      : safeResult;

    void AIActionLog.create({
      organizationId: user.organizationId,
      userId: user.id,
      userRole: user.role,
      conversationId,
      actionType: 'tool_call',
      toolName: name,
      sanitizedArgs: parsed.data,
      status: 'ok',
      resultSummary: `Returned ${serialized.length} bytes`,
      durationMs: Date.now() - started,
    }).catch(() => {});

    return { ok: true, data: compact, durationMs: Date.now() - started };
  } catch (err) {
    void AIActionLog.create({
      organizationId: user.organizationId,
      userId: user.id,
      userRole: user.role,
      conversationId,
      actionType: 'tool_call',
      toolName: name,
      sanitizedArgs: parsed.data,
      status: 'error',
      resultSummary: String(err.message || 'Tool execution error').slice(0, 200),
      durationMs: Date.now() - started,
    }).catch(() => {});
    return { ok: false, error: 'Unable to retrieve data from ERP module.' };
  }
}
