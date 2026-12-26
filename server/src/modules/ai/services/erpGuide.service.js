// Source-code-verified StockPilot ERP Navigation & How-To Guide.
// Every sidebar group, module label, tab name, form heading, field name, and button
// matches the actual React source in client/src/config/navigation.js and client/src/pages/*.jsx.

export const ERP_GUIDES = [
  {
    id: 'add_employee',
    title: 'Add / Onboard Employee',
    navId: 'HR:directory',
    page: 'HR & Admin',
    subTab: 'directory',
    label: 'Employees & Org Chart',
    allowedRoles: ['owner', 'admin', 'hr_manager', 'hr_executive'],
    keywords: 'add employee onboard employee new staff create employee employee directory org chart sync operator hire worker register staff employee code joining date',
    path: 'Sidebar → HR & Admin → Employees & Org Chart',
    steps: [
      'Open **HR & Admin → Employees & Org Chart** in the left sidebar.',
      '*(Optional shortcut)* To import existing shopfloor Operators or verified App Users automatically, click **Sync Operators & App Users** at the top right.',
      'Otherwise, scroll to the **Onboard New Employee** form and fill required fields: **Employee Code** (e.g., `EMP-101`), **Full Name**, **Department** (default `Production`), **Designation** (default `CNC Operator`), and **Date of Joining**.',
      'Optional fields: **Work Email**, **Phone**, **Link App Login (for Worker Portal / Self-Service)**, **Employment Type** (`Permanent`/`Contract`/`Apprentice`/`Trainee`), **Assigned Shift**, **Reporting Manager**, salary breakup (**Basic**, **HRA**, **Conveyance**, **Special Allowance**, **PF %**, **Prof. Tax / TDS**), and **PAN / UAN / Bank / IFSC / Work Location**.',
      'Click **+ Add Employee**. The employee immediately appears in **Staff Roster & Reporting Hierarchy** below, where you can select them to update onboarding checklist items, joining date, or linked login.',
      '*(If the worker also needs to log into StockPilot)* Ask them to register using your company’s 6-letter **Joining Code**, then open **Admin & Access → Team & Roles** to set their role (e.g., `Worker / Labourer / Machine Operator`).',
    ],
  },
  {
    id: 'company_joining_code',
    title: 'View Company Profile & Joining Code',
    navId: 'Company',
    page: 'Company',
    label: 'Company & Joining Code',
    allowedRoles: ['owner', 'admin', 'hr_manager', 'hr_executive', 'finance_manager', 'accountant', 'production_manager', 'production_supervisor', 'production_user', 'quality_manager', 'qc_inspector', 'store_manager', 'store_supervisor', 'store_user'],
    keywords: 'company joining code company code invite employee organization identity gst profile company details',
    path: 'Sidebar → Admin & Access → Company & Joining Code',
    steps: [
      'Open **Admin & Access → Company & Joining Code** in the left sidebar.',
      'You will see your **Company Name**, **Address**, and (for **Owner / Admin**) the 6-letter **Joining Code** employees use to join your organization during sign-up.',
      'After an employee signs up with that code, open **Admin & Access → Team & Roles** to approve and assign their department role.',
    ],
  },
  {
    id: 'manage_team_roles',
    title: 'Approve Users & Assign Team Roles',
    navId: 'Team',
    page: 'Team',
    label: 'Team & Roles',
    allowedRoles: ['owner', 'admin'],
    keywords: 'team roles approve user assign role permissions pending viewer access restrict worker admin manager',
    path: 'Sidebar → Admin & Access → Team & Roles',
    steps: [
      'Open **Admin & Access → Team & Roles**.',
      'In the **Team permissions** table, find the user (new sign-ups start as `Viewer (Pending Approval)`).',
      'Use the **Action** dropdown in their row to assign their role: `Worker`, `HR Manager/Executive`, `Finance Manager/Accountant`, `Production Manager/Supervisor/User`, `Quality Manager/QC Inspector`, `Store Manager/Supervisor/User`, or `Admin`.',
      'To allow a non-admin user to create Products or Suppliers, open **Admin & Access → Settings & Module Toggles → Employee creation permissions** and toggle the switches.',
    ],
  },
  {
    id: 'toggle_modules',
    title: 'Enable / Disable ERP Modules & Feature Flags',
    navId: 'Settings',
    page: 'Settings',
    label: 'Settings & Module Toggles',
    allowedRoles: ['owner', 'admin'],
    keywords: 'settings feature flags enable disable module basic advanced toggle factory ai enterprise',
    path: 'Sidebar → Admin & Access → Settings & Module Toggles',
    steps: [
      'Open **Admin & Access → Settings & Module Toggles** (Owner/Admin only).',
      'Under **Company-Wide ERP Modules (Basic vs Advanced)**, click **Standard ISO Manufacturer (Basic)** or **Full Enterprise ERP (All On)**, or toggle individual modules like `Factory Intelligence AI`, `Production Control v2`, `Quality Control v2`, `Finance Controls v2`, or `HR & Workforce v2`.',
      'Toggling a module OFF immediately hides it and blocks access for all users in your organization.',
    ],
  },
  {
    id: 'attendance_payroll',
    title: 'Mark Attendance, Shifts & Run Payroll',
    navId: 'HR:attendance',
    page: 'HR & Admin',
    subTab: 'attendance',
    label: 'Attendance, Shifts & Holidays',
    allowedRoles: ['owner', 'admin', 'hr_manager', 'hr_executive'],
    keywords: 'attendance shift mark present overtime payroll salary run payslip holiday leave approve',
    path: 'Sidebar → HR & Admin → Attendance, Shifts & Holidays / Payroll, PF/ESI & Payslips',
    steps: [
      '**Attendance:** Open **HR & Admin → Attendance, Shifts & Holidays**, pick the date, and mark daily/bulk status & overtime. *(Note: logging In/Out time in Production Records auto-syncs operator attendance & OT for that date!)*',
      '**Leaves:** Open **HR & Admin → Leave Management** to approve/reject pending CL/SL/EL/Comp-off requests.',
      '**Payroll:** Open **HR & Admin → Payroll, PF/ESI & Payslips**, choose Month & Year, run monthly payroll (prorated by joining date, holidays, PF/ESI/PT/TDS & advance EMIs), then download/print payslips or post the JV to Tally Finance.',
      '**HR Checks (v2):** Open **HR & Admin → Flags, Pre-Payroll & Skills (v2)** for missing-punch flags and >30% payroll anomaly checks.',
    ],
  },
  {
    id: 'tally_vouchers',
    title: 'Create Voucher (Contra, Payment, Receipt, Journal) & Settle Bills',
    navId: 'Finance:vouchers',
    page: 'Finance & Tally',
    subTab: 'vouchers',
    label: 'Vouchers & Day Book',
    allowedRoles: ['owner', 'admin', 'finance_manager', 'accountant'],
    keywords: 'voucher payment receipt contra journal f4 f5 f6 f7 day book settle bill receivable payable bill reference',
    path: 'Sidebar → Finance & Tally → Vouchers & Day Book',
    steps: [
      'Open **Finance & Tally → Vouchers & Day Book** (or click quick shortcuts `F4 Contra`, `F5 Payment`, `F6 Receipt`, `F7 Journal` from **Tally Gateway & Charts**).',
      'Select the **Voucher Type**, date, and Debit/Credit ledgers (press `Alt+C` in a ledger dropdown to create a new ledger inline).',
      'For **Receipt / Payment** against an invoice, choose **Bill Ref Type → Against Ref**, pick the pending bill reference from the dropdown (so it deducts from Receivables/Payables automatically), and enter the amount.',
      'Save/post the voucher. To edit or delete later, use the Day Book row actions.',
    ],
  },
  {
    id: 'gst_invoice',
    title: 'Create GST Sales Invoice or Purchase Bill',
    navId: 'Finance:invoices',
    page: 'Finance & Tally',
    subTab: 'invoices',
    label: 'GST Tax Invoicing',
    allowedRoles: ['owner', 'admin', 'finance_manager', 'accountant'],
    keywords: 'gst invoice sales invoice purchase bill f8 f9 credit note debit note tax billing hsn cgst sgst igst',
    path: 'Sidebar → Finance & Tally → GST Tax Invoicing',
    steps: [
      'Open **Finance & Tally → GST Tax Invoicing**.',
      'Choose type: **F8 · Sales Tax Invoice**, **F9 · Purchase Bill (ITC)**, **Alt+F6 · Credit Note**, or **Alt+F5 · Debit Note**.',
      'Select the linked **Sales Order / Dispatch** (for Sales) or **Purchase Order / GRN** (for Purchase) so items, quantity, and rates auto-load without retyping.',
      'Verify HSN, GST rate (CGST/SGST/IGST), and party details, then save to auto-post ledger entries and download/print the PDF.',
    ],
  },
  {
    id: 'ai_pdf_import',
    title: 'Import Bill / Invoice PDF with AI OCR',
    navId: 'DocumentImport',
    page: 'AI PDF Import',
    label: 'Bill & Document Capture',
    allowedRoles: ['owner', 'admin', 'finance_manager', 'accountant', 'store_manager', 'store_supervisor', 'store_user'],
    keywords: 'import pdf ocr upload bill scan invoice document capture gemini extract',
    path: 'Sidebar → Finance & Tally → Bill & Document Capture (or top-bar "Import Bill / PDF")',
    steps: [
      'Click **Import Bill / PDF** in the top header or open **Finance & Tally → Bill & Document Capture**.',
      'Upload the supplier bill PDF or invoice photo.',
      'Review the extracted Supplier, Product, HSN, Quantity, Rate, and GST fields.',
      'Confirm to create any missing Supplier/Product and post the Purchase Bill cleanly.',
    ],
  },
  {
    id: 'purchase_to_bill',
    title: 'Purchase Flow (PO → GRN → Purchase Bill)',
    navId: 'Purchase Orders',
    page: 'Purchase Orders',
    label: 'Purchase Orders',
    allowedRoles: ['owner', 'admin', 'store_manager', 'store_supervisor', 'store_user', 'finance_manager', 'accountant'],
    keywords: 'purchase order po grn goods receiving inward material supplier buy procurement indent',
    path: 'Sidebar → Inventory & Store → Purchase Orders → Goods Receiving (GRN)',
    steps: [
      '*(Optional)* Raise **Material Requisitions → Material Indents** first, then convert to a PO.',
      'Open **Inventory & Store → Purchase Orders**, select Supplier & Warehouse, add line items & unit costs, and create/submit the PO.',
      'When material arrives, open **Inventory & Store → Goods Receiving (GRN)** and select the **Purchase Order** — products & ordered quantities auto-load. Enter received qty and save to update stock.',
      'Finally, open **Finance & Tally → GST Tax Invoicing → F9 Purchase Bill**, link the PO/GRN, and post the bill.',
    ],
  },
  {
    id: 'sales_to_dispatch',
    title: 'Sales Flow (Sales Order → Dispatch → Sales Bill)',
    navId: 'Sales Orders',
    page: 'Sales Orders',
    label: 'Sales Orders',
    allowedRoles: ['owner', 'admin', 'store_manager', 'store_supervisor', 'store_user', 'finance_manager', 'accountant'],
    keywords: 'sales order so dispatch delivery shipment customer order create sales',
    path: 'Sidebar → Sales & Orders → Sales Orders → Dispatches',
    steps: [
      'Open **Sales & Orders → Sales Orders**, pick Customer & Product (SKU), enter Quantity & Unit Price, and create the Sales Order.',
      'For manufacturing, link a **Work Order / Production Batch** and finish QC inspections (**Quality & Engg → Inspections**).',
      'Open **Sales & Orders → Dispatches**, select the **Sales Order** in **Create Dispatch** — product, qty & rate auto-fill. Save to record outward shipment.',
      'Open **Finance & Tally → GST Tax Invoicing → F8 Sales Tax Invoice**, link the Sales Order / Dispatch, and post the GST bill.',
    ],
  },
  {
    id: 'production_flow',
    title: 'Production Flow (Work Orders, Batches, Fast Shopfloor & Records)',
    navId: 'Production v2',
    page: 'Production v2',
    label: 'Fast Shopfloor & Risk (v2)',
    allowedRoles: ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user'],
    keywords: 'production batch work order fast shopfloor setup transfer record in out time machine operator manufacturing',
    path: 'Sidebar → Production → Work Orders / Production Batches / Fast Shopfloor & Risk (v2) / Production Records',
    steps: [
      '**Work Order:** Open **Production → Work Orders**, link a Sales/Job-Work Order — product, qty, BOM & routing auto-load.',
      '**Batch:** Open **Production → Production Batches** to assign drawing revision, material lot & routing revision.',
      '**Fast Shopfloor (v2):** Open **Production → Fast Shopfloor & Risk (v2)** for quick mobile output entry, voice/photo drafts, delay risk alerts, and **setup-to-setup (`-/+`) WIP transfers** linked to Work Orders & Batches.',
      '**Production Records:** Open **Production → Production Records** to log shift output with mandatory **Date, In Time, Out Time** (which automatically syncs operator **Attendance & OT** in HR).',
    ],
  },
  {
    id: 'bom_and_routing',
    title: 'Create Product, Routing Spec & Manufacturing BOM',
    navId: 'Manufacturing BOM',
    page: 'Manufacturing BOM',
    label: 'Manufacturing BOM',
    allowedRoles: ['owner', 'admin', 'production_manager', 'production_supervisor', 'production_user', 'quality_manager', 'store_manager'],
    keywords: 'bom bill of materials routing spec qc template create product sku raw material tooling inserts',
    path: 'Sidebar → Quality & Engg → Products / SKUs → Routings & QC Specs → Manufacturing BOM',
    steps: [
      'Open **Quality & Engg → Products / SKUs** to create the item (choose category like *In-house Manufactured*, *Customer-Supplied*, *Raw Material*, or add a custom category/unit).',
      'Open **Quality & Engg → Routings & QC Specs**, search for the product (supports 2,000+ searchable SKUs filtered by category), add revision & setup steps (**New routing revision**), and save.',
      'Open **Quality & Engg → Manufacturing BOM**, link the product, add raw materials/sub-components/consumables with wastage % and tooling inserts, and save. Use **BOM Material, Packing & Tooling Requirement Calculator** to check shortages.',
    ],
  },
  {
    id: 'quality_inspection',
    title: 'Incoming Lot QC, Multi-Serial Inspections & NCR',
    navId: 'Inspections',
    page: 'Inspections',
    label: 'Inspections (Serial QC)',
    allowedRoles: ['owner', 'admin', 'quality_manager', 'qc_inspector'],
    keywords: 'quality inspection iqc material lot ncr capa serial qc tolerance drawing pass fail reject',
    path: 'Sidebar → Quality & Engg → Material Lots (IQC) / Inspections (Serial QC) / Quality Control v2',
    steps: [
      'Check incoming vendor/customer lots in **Quality & Engg → Material Lots (IQC)** (mark Pass/Fail).',
      'Open **Quality & Engg → Inspections (Serial QC)**, fill **New inspection report** with batch, drawing revision, parameters/tolerances, and serial-wise actual observations, then approve OK/Reject/Rework.',
      'For live red tolerance alerts, 1-tap NCR, lot traceability, gauge calibration & 8D CAPA, open **Quality & Engg → Quality Control, NCR & CAPA (v2)**.',
    ],
  },
  {
    id: 'worker_self_service',
    title: 'Worker Self-Service (Attendance, OT, Payslips & Leave)',
    navId: 'Dashboard',
    page: 'Worker Portal',
    label: 'Worker Portal',
    allowedRoles: ['worker'],
    keywords: 'worker portal my attendance my salary payslip apply leave in out time overtime ot notice',
    path: 'Worker Self-Service Portal (auto-shown after login for Worker role)',
    steps: [
      'Your **Worker Portal** shows your **Attendance** (Date, Status, In Time, Out Time, O.T. Hours & Source), **Leave Balances**, **Latest Payslip**, and **Company Notices**.',
      'To request leave, submit from the **Apply Leave** section — HR/Owner receives the request for approval.',
      'If data says *not linked yet*, ask HR to link your app login under **HR & Admin → Employees & Org Chart → Link App Login**.',
    ],
  },
];

const STOP = new Set(['the', 'and', 'for', 'with', 'how', 'can', 'where', 'what', 'this', 'that', 'from', 'into', 'your', 'please', 'erp', 'stockpilot', 'want', 'need', 'show', 'tell', 'give']);

export function findRelevantGuides(query = '', role = 'viewer', limit = 3) {
  const q = String(query || '').toLowerCase();
  const tokens = [...new Set(q.split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !STOP.has(t)))];
  if (!tokens.length) return [];

  const scored = ERP_GUIDES
    .filter((g) => g.allowedRoles.includes(role))
    .map((g) => {
      const hay = `${g.title} ${g.label} ${g.path} ${g.keywords} ${g.steps.join(' ')}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (g.keywords.includes(tok)) score += 3;
        if (g.title.toLowerCase().includes(tok)) score += 4;
        if (hay.includes(tok)) score += 1;
      }
      // Exact phrase boosts
      if (q.includes('add employee') || q.includes('new employee') || q.includes('onboard')) {
        if (g.id === 'add_employee') score += 10;
      }
      if (q.includes('joining code') || q.includes('company code')) {
        if (g.id === 'company_joining_code') score += 10;
      }
      if (q.includes('voucher') || q.includes('receipt') || q.includes('payment') || q.includes('contra')) {
        if (g.id === 'tally_vouchers') score += 8;
      }
      if (q.includes('invoice') || q.includes('gst bill') || q.includes('sales bill') || q.includes('purchase bill')) {
        if (g.id === 'gst_invoice') score += 8;
      }
      if (q.includes('grn') || q.includes('purchase order')) {
        if (g.id === 'purchase_to_bill') score += 8;
      }
      if (q.includes('sales order') || q.includes('dispatch')) {
        if (g.id === 'sales_to_dispatch') score += 8;
      }
      if (q.includes('bom') || q.includes('routing')) {
        if (g.id === 'bom_and_routing') score += 8;
      }
      if (q.includes('pdf') || q.includes('ocr') || q.includes('scan bill')) {
        if (g.id === 'ai_pdf_import') score += 8;
      }
      if (q.includes('role') || q.includes('approve user') || q.includes('permission')) {
        if (g.id === 'manage_team_roles') score += 8;
      }
      return { guide: g, score };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map((x) => x.guide);
}
