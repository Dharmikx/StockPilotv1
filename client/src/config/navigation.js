import {
  LayoutDashboard,
  Landmark,
  BookOpen,
  Receipt,
  FileSpreadsheet,
  Scale,
  Building2,
  Coins,
  Calculator,
  Users,
  CalendarCheck,
  Clock,
  Wallet,
  Award,
  Briefcase,
  Megaphone,
  Boxes,
  Package,
  Warehouse,
  Truck,
  ClipboardList,
  ArrowLeftRight,
  History,
  Wrench,
  Factory,
  Cpu,
  UserCheck,
  Layers,
  FileText,
  CheckCircle2,
  ShieldCheck,
  Settings,
  UserCog,
  GitBranch,
  ScanLine,
  Recycle,
} from 'lucide-react';

export const DOMAIN_GROUPS = [
  { id: 'Overview', label: 'Overview' },
  { id: 'Finance & Tally', label: 'Finance & Tally' },
  { id: 'HR & Admin', label: 'HR & Admin' },
  { id: 'Sales & Orders', label: 'Sales & Orders' },
  { id: 'Production & Shopfloor', label: 'Production' },
  { id: 'Quality & Engineering', label: 'Quality & Engg' },
  { id: 'Inventory & Store', label: 'Inventory & Store' },
  { id: 'Toolroom', label: 'Toolroom' },
  { id: 'Administration', label: 'Admin & Access' },
];

export const FEATURE_META = [
  { key: 'factoryAI', label: 'Factory Intelligence AI Assistant', desc: 'Unified floating AI chatbot for live ERP data, manufacturing engineering, manuals/SOPs (RAG), and role-scoped insights.' },
  { key: 'ownerV2', label: 'Executive Owner Cockpit v2 (Factory Today & Voice Ask)', desc: 'Unified plant today view, Needs Attention queue, daily digest & safe Hindi/English voice Q&A.' },
  { key: 'setupOperations', label: 'Setup-wise Operations & WIP Transfers', desc: 'Multi-setup routing execution, setup rework, and partial transfers between machines.' },
  { key: 'productionV2', label: 'Production Control v2 (Fast Mobile Entry & Delay Risk)', desc: 'Mobile fast entry, photo/voice AI drafts, 7-day delay risk alerts, BOM shortage & safe Q&A.' },
  { key: 'qualityV2', label: 'Quality Control v2 (Tolerance, NCR, Lot Trace & CAPA)', desc: 'Live red reading tolerances, 1-tap NCR disposition, end-to-end lot trace, gauge calibration & 8D CAPA.' },
  { key: 'maintenanceV2', label: 'Machine Maintenance v2 (Breakdowns, PM, MTTR & MTBF)', desc: 'QR breakdown tickets, preventive maintenance checklists, spare consumption & repeat-fault alerts.' },
  { key: 'storesV2', label: 'Stores & Warehouse Control v2 (IQC Holds, ABC & Counts)', desc: 'Available vs IQC-held stock, lead-time reorder, ABC & 90/180d slow/dead analysis, cycle counts.' },
  { key: 'financeV2', label: 'Finance Controls v2 (3-Way Match, Bank CSV, GSTR-2B & MSME)', desc: 'PO-GRN-Bill 3-way match, paise-exact bank import, GSTR-2B ITC check, MSME 45d due tracker & Tally XML.' },
  { key: 'hrV2', label: 'HR & Workforce v2 (Flags, Pre-Payroll, Skills & Notice AI)', desc: 'Missing punch/OT flags, >30% payroll anomaly guard, L1-L4 skill matrix, leave-safe roster & notice drafter.' },
  { key: 'toolroomV2', label: 'Dies, Moulds & Stroke Control v2', desc: 'Register dies/moulds with automatic stroke counting from Production v2 & 80%/100% service warnings.' },
  { key: 'jobWork', label: 'Customer Job-Work & Custody Ledger', desc: 'Job-work orders, customer-owned material inward/outward challans, and scrap tracking.' },
  { key: 'toolroom', label: 'Toolroom & Regrinding Control', desc: 'Inserts/endmills stock, machine issue/return, and vendor regrind tracking.' },
  { key: 'planningChain', label: 'Requisitions, Indents, Issues & MRP', desc: 'Material requisitions, purchase indents, issue slips, BOMs, work orders, and procurement planning.' },
  { key: 'productMasterTemplates', label: 'Product Master (Routings & QC Specs)', desc: 'Versioned process routings and reusable stage-wise QC tolerance templates.' },
  { key: 'financeAdvanced', label: 'Advanced Tally (BRS, Cost Centres & Budgets)', desc: 'Bank reconciliation, bills ageing, cost centres, budget variance, and multi-currency.' },
  { key: 'hrAdvanced', label: 'Advanced HR & Plant Admin', desc: 'Performance appraisals, training certifications, company assets, and visitor gate passes.' },
];

export const MODULES = [
  {
    id: 'Demo Guide',
    page: 'Demo Guide',
    demoOnly: true,
    label: 'Product Guide & Tour',
    group: 'Overview',
    icon: BookOpen,
    desc: 'Interactive guide explaining every StockPilot module & live data tour',
    keywords: 'demo tour guide overview manual how to start',
  },
  {
    id: 'Dashboard',
    page: 'Dashboard',
    label: 'Operations Hub',
    group: 'Overview',
    icon: LayoutDashboard,
    desc: 'KPI overview, quick launch, low stock & department hub',
    keywords: 'home overview dashboard summary charts kpi',
  },
  {
    id: 'Executive v2',
    page: 'Executive v2',
    featureFlag: 'ownerV2',
    label: 'Owner Cockpit & Voice Ask',
    group: 'Overview',
    icon: Cpu,
    desc: '7-department factory today summary, Needs Attention queue & Hindi/EN Ask ERP',
    keywords: 'owner executive today alerts voice ask digest summary',
  },

  // --- FINANCE & TALLY ---
  {
    id: 'Finance:gateway',
    page: 'Finance & Tally',
    subTab: 'gateway',
    label: 'Tally Gateway & Charts',
    group: 'Finance & Tally',
    icon: Landmark,
    desc: 'Financial KPIs, P&L trends, cash position & quick shortcuts',
    keywords: 'tally finance accounting dashboard gateway overview',
  },
  {
    id: 'Finance:vouchers',
    page: 'Finance & Tally',
    subTab: 'vouchers',
    label: 'Vouchers & Day Book',
    group: 'Finance & Tally',
    icon: Receipt,
    desc: 'F4 Contra, F5 Payment, F6 Receipt, F7 Journal, F8 Sales, F9 Purchase',
    keywords: 'voucher contra payment receipt journal sales purchase credit debit note memo daybook f4 f5 f6 f7 f8 f9',
  },
  {
    id: 'Finance:invoices',
    page: 'Finance & Tally',
    subTab: 'invoices',
    label: 'GST Tax Invoicing',
    group: 'Finance & Tally',
    icon: FileSpreadsheet,
    desc: 'Itemized GST invoices (CGST/SGST/IGST), HSN & auto ledger posting',
    keywords: 'gst invoice billing tax hsn cgst sgst igst sales purchase',
  },
  {
    id: 'DocumentImport',
    page: 'AI PDF Import',
    label: 'Bill & Document Capture',
    group: 'Finance & Tally',
    icon: ScanLine,
    desc: 'Upload PDF or invoice image -> Review details -> Create Supplier, Product & Bill',
    keywords: 'ai pdf ocr import scan tally invoice purchase bill challan sales order cloudinary gemini capture',
  },
  {
    id: 'Finance:masters',
    page: 'Finance & Tally',
    subTab: 'masters',
    label: 'Ledgers & Account Groups',
    group: 'Finance & Tally',
    icon: BookOpen,
    desc: 'Chart of accounts, party sync, ledger statements & opening balances',
    keywords: 'ledger group chart accounts debtors creditors opening balance statement',
  },
  {
    id: 'Finance:statements',
    page: 'Finance & Tally',
    subTab: 'statements',
    label: 'Trial Balance, P&L & B/S',
    group: 'Finance & Tally',
    icon: Scale,
    desc: 'Live Trial Balance, Trading & P&L Account, Balance Sheet & Ratios',
    keywords: 'trial balance profit loss p&l balance sheet ratio analysis financial statements',
  },
  {
    id: 'Finance:compliance',
    page: 'Finance & Tally',
    subTab: 'compliance',
    label: 'GST Returns & TDS',
    group: 'Finance & Tally',
    icon: Calculator,
    desc: 'GSTR-1 outward, GSTR-2B ITC, GSTR-3B net payable, HSN & TDS summary',
    keywords: 'gstr1 gstr2b gstr3b gst return tds 194c 194j compliance tax',
  },
  {
    id: 'Finance:banking',
    page: 'Finance & Tally',
    subTab: 'banking',
    featureFlag: 'financeAdvanced',
    label: 'Banking, BRS & Ageing',
    group: 'Finance & Tally',
    icon: Coins,
    desc: 'Bank reconciliation (BRS), cash flow, bills receivable & payable ageing',
    keywords: 'bank reconciliation brs cheque outstanding receivable payable ageing cash flow',
  },
  {
    id: 'Finance:costing',
    page: 'Finance & Tally',
    subTab: 'costing',
    featureFlag: 'financeAdvanced',
    label: 'Cost Centres & Budgets',
    group: 'Finance & Tally',
    icon: Building2,
    desc: 'Cost categories, department/job costing, budgets & multi-currency',
    keywords: 'cost centre budget variance currency usd eur',
  },
  {
    id: 'Finance v2',
    page: 'Finance v2',
    featureFlag: 'financeV2',
    label: '3-Way Match, 2B & MSME (v2)',
    group: 'Finance & Tally',
    icon: ShieldCheck,
    desc: 'PO-GRN-Bill 3-way match, Bank CSV paise check, GSTR-2B ITC, MSME 45d & Tally XML',
    keywords: '3-way match gstr2b bank import msme 43bh tally xml cashflow',
  },

  // --- HR & ADMIN ---
  {
    id: 'HR:overview',
    page: 'HR & Admin',
    subTab: 'overview',
    label: 'HR & Admin Hub',
    group: 'HR & Admin',
    icon: Users,
    desc: 'Headcount, live attendance, leave approvals, visitors & circulars',
    keywords: 'hr human resources admin overview people workforce',
  },
  {
    id: 'HR:directory',
    page: 'HR & Admin',
    subTab: 'directory',
    label: 'Employees & Org Chart',
    group: 'HR & Admin',
    icon: UserCheck,
    desc: 'Staff profiles, onboarding checklist, operator sync & reporting tree',
    keywords: 'employee directory staff org chart onboarding department shift',
  },
  {
    id: 'HR:attendance',
    page: 'HR & Admin',
    subTab: 'attendance',
    label: 'Attendance, Shifts & Holidays',
    group: 'HR & Admin',
    icon: Clock,
    desc: 'Shift rosters, daily/bulk attendance, overtime & holiday calendar',
    keywords: 'attendance shift overtime holiday punch biometric calendar',
  },
  {
    id: 'HR:leaves',
    page: 'HR & Admin',
    subTab: 'leaves',
    label: 'Leave Management',
    group: 'HR & Admin',
    icon: CalendarCheck,
    desc: 'CL/SL/EL/Comp-off balances, leave applications & approvals',
    keywords: 'leave cl sl el lop approval time off vacation',
  },
  {
    id: 'HR:payroll',
    page: 'HR & Admin',
    subTab: 'payroll',
    label: 'Payroll, PF/ESI & Payslips',
    group: 'HR & Admin',
    icon: Wallet,
    desc: 'Monthly payroll run, PF/ESI/PT/TDS, payslips & Tally JV posting',
    keywords: 'payroll salary payslip pf esi pt tds advance loan bonus',
  },
  {
    id: 'HR:expenses',
    page: 'HR & Admin',
    subTab: 'expenses',
    label: 'Expenses & Advances',
    group: 'HR & Admin',
    icon: Receipt,
    desc: 'Travel/conveyance claims, salary advances & EMI recovery tracking',
    keywords: 'expense reimbursement claim travel advance loan recovery',
  },
  {
    id: 'HR:performance',
    page: 'HR & Admin',
    subTab: 'performance',
    featureFlag: 'hrAdvanced',
    label: 'Performance & Training',
    group: 'HR & Admin',
    icon: Award,
    desc: 'Appraisals, KPI ratings, safety & ISO skill certifications',
    keywords: 'performance appraisal review kpi training safety iso certification',
  },
  {
    id: 'HR:admin',
    page: 'HR & Admin',
    subTab: 'admin',
    featureFlag: 'hrAdvanced',
    label: 'Assets & Gate Pass',
    group: 'HR & Admin',
    icon: Briefcase,
    desc: 'Company laptops/PPE/vehicle allocation & factory visitor gate passes',
    keywords: 'asset laptop ppe vehicle visitor gate pass security factory',
  },
  {
    id: 'HR:notices',
    page: 'HR & Admin',
    subTab: 'notices',
    label: 'Notices & Helpdesk',
    group: 'HR & Admin',
    icon: Megaphone,
    desc: 'Company announcements, policy circulars & employee support tickets',
    keywords: 'announcement notice policy circular helpdesk ticket support complaint',
  },
  {
    id: 'HR v2',
    page: 'HR v2',
    featureFlag: 'hrV2',
    label: 'Flags, Pre-Payroll & Skills (v2)',
    group: 'HR & Admin',
    icon: UserCheck,
    desc: 'Attendance exception flags, >30% payroll anomaly guard, L1-L4 skills & AI notice drafter',
    keywords: 'attendance flags pre-payroll skill matrix shift roster notice drafter',
  },

  // --- SALES & ORDERS ---
  { id: 'Customers', page: 'Customers', label: 'Customers', group: 'Sales & Orders', icon: Users, desc: 'Customer master & codes', keywords: 'customer client buyer' },
  { id: 'Sales Orders', page: 'Sales Orders', label: 'Sales Orders', group: 'Sales & Orders', icon: ClipboardList, desc: 'In-house customer sales orders & fulfillment', keywords: 'sales order so fulfillment' },
  { id: 'Job Work Orders', page: 'Job Work Orders', featureFlag: 'jobWork', label: 'Job Work Orders', group: 'Sales & Orders', icon: Factory, desc: 'Customer-owned material job orders', keywords: 'job work subcontract customer material' },
  { id: 'Dispatches', page: 'Dispatches', label: 'Dispatches', group: 'Sales & Orders', icon: Truck, desc: 'QC-gated outward customer dispatches', keywords: 'dispatch shipment delivery' },
  { id: 'Material Outwards', page: 'Material Outwards', featureFlag: 'jobWork', label: 'Material Outwards', group: 'Sales & Orders', icon: Truck, desc: 'Return processed job-work material', keywords: 'outward challan job work return' },

  // --- PRODUCTION & SHOPFLOOR ---
  { id: 'Work Orders', page: 'Work Orders', featureFlag: 'planningChain', label: 'Work Orders', group: 'Production & Shopfloor', icon: ClipboardList, desc: 'Manufacturing work orders linked to BOM & routing', keywords: 'work order mwo production plan' },
  { id: 'Production v2', page: 'Production v2', featureFlag: 'productionV2', label: 'Fast Shopfloor & Risk (v2)', group: 'Production & Shopfloor', icon: Factory, desc: 'Fast mobile entry, photo/voice AI drafts, delay warnings & BOM shortage alerts', keywords: 'fast entry mobile photo voice delay risk shortage rejection spike ask production' },
  { id: 'Maintenance v2', page: 'Maintenance v2', featureFlag: 'maintenanceV2', label: 'Machine Breakdowns & PM (v2)', group: 'Production & Shopfloor', icon: Wrench, desc: 'QR breakdown tickets, PM checklists, spare parts issue, MTTR & MTBF', keywords: 'maintenance breakdown pm checklist mttr mtbf spare machine down' },
  { id: 'Production Batches', page: 'Production Batches', label: 'Production Batches', group: 'Production & Shopfloor', icon: Boxes, desc: 'Batch planning, drawings, lots & traceability', keywords: 'batch lot traceability' },
  { id: 'Setup Operations', page: 'Setup Operations', featureFlag: 'setupOperations', label: 'Setup Operations', group: 'Production & Shopfloor', icon: GitBranch, desc: 'Setup-wise WIP, rework & partial transfers', keywords: 'setup transfer wip rework operation' },
  { id: 'Production Records', page: 'Production Records', label: 'Production Records', group: 'Production & Shopfloor', icon: History, desc: 'Shift-wise OK, reject & rework logs', keywords: 'daily production log shift output' },
  { id: 'Machines', page: 'Machines', label: 'Machines', group: 'Production & Shopfloor', icon: Cpu, desc: 'CNC, VMC & shopfloor machine master', keywords: 'machine cnc vmc equipment' },
  { id: 'Operators', page: 'Operators', label: 'Operators', group: 'Production & Shopfloor', icon: UserCheck, desc: 'Shopfloor machine operator master', keywords: 'operator machinist worker' },

  // --- QUALITY & ENGINEERING ---
  { id: 'Products', page: 'Products', label: 'Products / SKUs', group: 'Quality & Engineering', icon: Package, desc: 'Finished goods, raw materials & SKU master', keywords: 'product item sku raw material' },
  { id: 'Product Master', page: 'Product Master', featureFlag: 'productMasterTemplates', label: 'Routings & QC Specs', group: 'Quality & Engineering', icon: Layers, desc: 'Process routings & stage QC tolerance templates', keywords: 'routing process qc specification tolerance' },
  { id: 'Manufacturing BOM', page: 'Manufacturing BOM', featureFlag: 'planningChain', label: 'Manufacturing BOM', group: 'Quality & Engineering', icon: FileText, desc: 'Versioned bill of materials & operations', keywords: 'bom bill of materials recipe' },
  { id: 'Drawings', page: 'Drawings', label: 'Drawings & Revisions', group: 'Quality & Engineering', icon: ScanLine, desc: 'Engineering drawings & revision history', keywords: 'drawing cad revision' },
  { id: 'Material Lots', page: 'Material Lots', label: 'Material Lots (IQC)', group: 'Quality & Engineering', icon: Boxes, desc: 'Incoming material lot QC pass/fail', keywords: 'material lot incoming qc' },
  { id: 'Inspections', page: 'Inspections', label: 'Inspections (Serial QC)', group: 'Quality & Engineering', icon: CheckCircle2, desc: 'Multi-serial inspection reports & QC approval', keywords: 'inspection serial qc report' },
  { id: 'Quality v2', page: 'Quality v2', featureFlag: 'qualityV2', label: 'Quality Control, NCR & CAPA (v2)', group: 'Quality & Engineering', icon: CheckCircle2, desc: 'Live red reading tolerances, 1-tap NCR, lot traceability, gauges & 8D CAPA', keywords: 'quality ncr capa calibration gauge traceability pareto repeat defect' },
  { id: 'Part Traceability', page: 'Part Traceability', label: 'Part Traceability & QR', group: 'Quality & Engineering', icon: ScanLine, desc: 'Scan QR with mobile camera or enter batch/serial/lot code to see full part birth certificate & print QR stickers', keywords: 'qr barcode scan scanner trace traceability serial batch lot birth certificate passport sticker label recall' },

  // --- INVENTORY & STORE ---
  { id: 'Inventory', page: 'Inventory', label: 'Stock Balances', group: 'Inventory & Store', icon: Boxes, desc: 'Live warehouse stock & manual adjustments', keywords: 'inventory stock balance adjust' },
  { id: 'Stores v2', page: 'Stores v2', featureFlag: 'storesV2', label: 'IQC Holds, ABC & Counts (v2)', group: 'Inventory & Store', icon: Boxes, desc: 'Available vs IQC-held stock, lead-time reorder, ABC/slow-dead & cycle counts', keywords: 'stores iqc hold abc slow dead reorder cycle count' },
  { id: 'Warehouses', page: 'Warehouses', label: 'Warehouses', group: 'Inventory & Store', icon: Warehouse, desc: 'Storage locations & plant stores', keywords: 'warehouse store location' },
  { id: 'Suppliers', page: 'Suppliers', label: 'Suppliers', group: 'Inventory & Store', icon: Truck, desc: 'Vendor & raw material supplier master', keywords: 'supplier vendor' },
  { id: 'Purchase Orders', page: 'Purchase Orders', label: 'Purchase Orders', group: 'Inventory & Store', icon: ClipboardList, desc: 'Create & submit supplier POs', keywords: 'purchase order po buying' },
  { id: 'Receiving', page: 'Receiving', label: 'Goods Receiving (GRN)', group: 'Inventory & Store', icon: Truck, desc: 'Receive PO items into warehouse stock', keywords: 'receiving grn goods receipt' },
  { id: 'Transfers', page: 'Transfers', label: 'Stock Transfers', group: 'Inventory & Store', icon: ArrowLeftRight, desc: 'Inter-warehouse transactional stock transfers', keywords: 'transfer warehouse move' },
  { id: 'Movements', page: 'Movements', label: 'Stock Ledger', group: 'Inventory & Store', icon: History, desc: 'Immutable inventory audit ledger', keywords: 'movements ledger audit stock history' },
  { id: 'Material Requisitions', page: 'Material Requisitions', featureFlag: 'planningChain', label: 'Material Requisitions', group: 'Inventory & Store', icon: ClipboardList, desc: 'Department material requests', keywords: 'requisition mrf request' },
  { id: 'Material Indents', page: 'Material Indents', featureFlag: 'planningChain', label: 'Material Indents', group: 'Inventory & Store', icon: ClipboardList, desc: 'Procurement indents & PO conversion', keywords: 'indent procurement approval' },
  { id: 'Material Issues', page: 'Material Issues', featureFlag: 'planningChain', label: 'Material Issues', group: 'Inventory & Store', icon: Boxes, desc: 'Issue stocked materials to employees/machines', keywords: 'issue slip store issue' },
  { id: 'Procurement Planning', page: 'Procurement Planning', featureFlag: 'planningChain', label: 'Procurement Planning', group: 'Inventory & Store', icon: ClipboardList, desc: 'Order-driven BOM shortage overview', keywords: 'mrp shortage procurement planning' },
  { id: 'Material Inwards', page: 'Material Inwards', featureFlag: 'jobWork', label: 'Job Work Inwards', group: 'Inventory & Store', icon: Truck, desc: 'Customer-owned material inward custody', keywords: 'inward challan job work' },
  { id: 'Job Work Scrap', page: 'Job Work Scrap', featureFlag: 'jobWork', label: 'Job Work Scrap', group: 'Inventory & Store', icon: Recycle, desc: 'Chips, offcuts & scrap ownership ledger', keywords: 'scrap chips offcuts' },

  // --- TOOLROOM ---
  { id: 'Toolroom', page: 'Toolroom', featureFlag: 'toolroom', label: 'Tools & Regrinding', group: 'Toolroom', icon: Wrench, desc: 'Inserts, endmills, machine issues & regrind tracking', keywords: 'toolroom tools inserts endmill regrind' },
  { id: 'Toolroom v2', page: 'Toolroom v2', featureFlag: 'toolroomV2', label: 'Dies, Moulds & Strokes (v2)', group: 'Toolroom', icon: Wrench, desc: 'Die/mould register with auto Production v2 stroke counting & 80%/100% service warnings', keywords: 'die mould fixture stroke counter service warning tool life' },

  // --- ADMINISTRATION ---
  { id: 'Company', page: 'Company', label: 'Company & Joining Code', group: 'Administration', icon: Building2, desc: 'Organization identity & employee joining code', keywords: 'company code profile organization' },
  { id: 'Team', page: 'Team', label: 'Team & Roles', group: 'Administration', icon: UserCog, desc: 'Approve roles & manage factory users', keywords: 'team users roles approve' },
  { id: 'Settings', page: 'Settings', label: 'Settings & Module Toggles', group: 'Administration', icon: Settings, desc: 'Enable/disable advanced ERP modules & permissions', keywords: 'settings permissions feature flags basic advanced' },
];

const prodPages = ['Dashboard', 'Machines', 'Operators', 'Setup Operations', 'Production v2', 'Maintenance v2', 'Production Batches', 'Production Records', 'Material Requisitions', 'Manufacturing BOM', 'Work Orders', 'Part Traceability'];
const storePages = ['Dashboard', 'AI PDF Import', 'Products', 'Warehouses', 'Suppliers', 'Inventory', 'Stores v2', 'Purchase Orders', 'Receiving', 'Transfers', 'Movements', 'Material Lots', 'Sales Orders', 'Job Work Orders', 'Material Inwards', 'Material Outwards', 'Dispatches', 'Toolroom', 'Toolroom v2', 'Material Requisitions', 'Material Indents', 'Material Issues', 'Procurement Planning', 'Job Work Scrap', 'Part Traceability'];
const qualityPages = ['Dashboard', 'Drawings', 'Product Master', 'Manufacturing BOM', 'Material Lots', 'Inspections', 'Quality v2', 'Part Traceability'];

// Strict department-wise visibility: HR sees HR only, Production sees Production only, Quality sees Quality only, Workers see only Worker Portal.
export const ROLE_ALLOWED_PAGES = {
  production_manager: prodPages,
  production_supervisor: prodPages,
  production_user: prodPages,
  quality_manager: qualityPages,
  qc_inspector: ['Dashboard', 'Drawings', 'Material Lots', 'Inspections', 'Quality v2', 'Part Traceability'],
  store_manager: storePages,
  store_supervisor: storePages,
  store_user: storePages,
  finance_manager: ['Dashboard', 'Finance & Tally', 'Finance v2', 'AI PDF Import', 'Sales Orders', 'Purchase Orders', 'Customers', 'Suppliers', 'Part Traceability'],
  accountant: ['Dashboard', 'Finance & Tally', 'Finance v2', 'AI PDF Import', 'Sales Orders', 'Purchase Orders', 'Customers', 'Suppliers', 'Part Traceability'],
  hr_manager: ['Dashboard', 'HR & Admin', 'HR v2'],
  hr_executive: ['Dashboard', 'HR & Admin', 'HR v2'],
  worker: [],
  viewer: ['Dashboard'],
};

export const HR_ADMIN_ROLES = ['owner', 'admin', 'hr_manager', 'hr_executive'];
export const FINANCE_ROLES = ['owner', 'admin', 'finance_manager', 'accountant'];

export function isModuleVisible(mod, user, featureFlags = {}) {
  if (!user) return false;
  if (user.role === 'worker') return false;
  if (mod.demoOnly && !user.isDemo) return false;

  // Company-wide advanced module toggles apply to EVERYONE (including owner/admin)
  if (mod.featureFlag && featureFlags?.[mod.featureFlag] === false) {
    return false;
  }

  if (['owner', 'admin'].includes(user.role)) return true;

  const allowed = ROLE_ALLOWED_PAGES[user.role];
  const hasPage =
    !allowed ||
    allowed.includes(mod.page) ||
    (mod.page === 'Suppliers' && user.permissions?.canCreateSupplier) ||
    (mod.page === 'Products' && user.permissions?.canCreateProduct);

  return hasPage;
}

export const ROLE_LABELS = {
  owner: 'Owner',
  admin: 'Admin',
  hr_manager: 'HR Manager',
  hr_executive: 'HR Executive',
  finance_manager: 'Finance Manager',
  accountant: 'Accountant',
  production_manager: 'Production Manager',
  production_supervisor: 'Production Supervisor',
  production_user: 'Production User (Supervisor)',
  quality_manager: 'Quality Manager',
  qc_inspector: 'QC Inspector',
  store_manager: 'Store Manager',
  store_supervisor: 'Store Supervisor',
  store_user: 'Store User',
  worker: 'Worker / Labourer / Machine Operator',
  viewer: 'Viewer (Pending Approval)',
};
