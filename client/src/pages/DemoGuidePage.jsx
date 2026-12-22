import React from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardList,
  Factory,
  Landmark,
  Package,
  ScanLine,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Truck,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';

const PLAYBOOK_STEPS = [
  {
    step: '01',
    title: 'Admin, Company Setup & Role Portals',
    badge: 'Administration',
    target: { page: 'Settings' },
    icon: Building2,
    summary: 'Start in minutes with Basic ISO mode or unlock Full Enterprise modules company-wide.',
    howTo: [
      'Register company once to get a 6-letter employee joining code.',
      'Open Team & Roles to assign Owner, Admin, HR, Finance, Production, QC, Store, or isolated Worker roles.',
      'Use Settings -> Company-Wide ERP Modules to turn Setup Operations, Job Work, Quality v2, Maintenance v2, Finance v2, or HR v2 ON/OFF for every employee.',
      'Open Executive Owner Cockpit v2 for unified 7-department plant KPIs, Needs Attention queue & Hindi/EN Voice Ask.',
    ],
  },
  {
    step: '02',
    title: 'Products, Custom Categories & Custom Units',
    badge: 'Masters',
    target: { page: 'Products' },
    icon: Package,
    summary: 'Keep built-in manufacturing categories & units or create your own on the fly.',
    howTo: [
      'Classify items as In-house Manufactured, Customer-Supplied, Raw Material, Consumable, Machine Spare, or your own custom category.',
      'Pick default units (pcs, kg, nos, box, meter) or click "+ New Unit" to add sheet, coil, pair, bottle, set, etc.',
      'Press Alt+C inside any Party, Product, Warehouse, Machine, or Ledger dropdown anywhere in the ERP to create records inline.',
    ],
  },
  {
    step: '03',
    title: 'Purchase Orders, Receiving (GRN) & Store Stock',
    badge: 'Procurement & Store',
    target: { page: 'Purchase Orders' },
    icon: ShoppingCart,
    summary: 'End-to-end vendor buying, partial GRN receipts, warehouse transfers, and audit stock ledger.',
    howTo: [
      'Raise Department Material Requisitions -> Approve Purchase Indents -> Convert to Supplier Purchase Orders.',
      'Use Goods Receiving (GRN) for partial/full receipts directly into chosen store warehouses.',
      'Track low stock against reorder points and inspect every stock adjustment or transfer in Inventory Stock Ledger.',
    ],
  },
  {
    step: '04',
    title: 'Manufacturing BOM & Work Order Planning',
    badge: 'Engineering & MRP',
    target: { page: 'Manufacturing BOM' },
    icon: ClipboardList,
    summary: 'Complete manufacturer BOM including raw bars, CNC inserts, endmills, collets & packing.',
    howTo: [
      'Select finished part SKU, add Raw Material / Packing / Sub-Component rows with wastage %.',
      'Define per-operation cycle times and required Carbide Inserts, Endmills, Collets, Holders, and Tool Life quantity.',
      'Release Work Orders and open Procurement Planning to check automatic material & tooling shortages per sales/job order.',
    ],
  },
  {
    step: '05',
    title: 'Fast Shopfloor Entry (v2), Delay Risk & Setups',
    badge: 'Shopfloor MES',
    target: { page: 'Production v2' },
    icon: Factory,
    summary: 'Mobile-first piece entry, handwritten photo/voice drafts, Red/Yellow delay warnings & BOM shortage alerts.',
    howTo: [
      'Open Fast Shopfloor & Risk (v2) on phone or desktop — remembers last machine & shift with big touch numbers.',
      'Upload handwritten production sheet photos or speak Hindi/English notes to review AI draft rows safely.',
      'Track Red/Yellow work order delays (7-day rate), Store-minus-WIP material shortages, and Ask Production in Hindi/EN.',
    ],
  },
  {
    step: '06',
    title: 'Toolroom & Vendor Regrind Control',
    badge: 'Tooling',
    target: { page: 'Toolroom' },
    icon: Wrench,
    summary: 'Urgency-ranked tool cribs with insert edge life, machine issues, worn returns & regrinds.',
    howTo: [
      'Register inserts, endmills, drills, and special tools with minimum reorder points.',
      'Tools below reorder point rise automatically to the top highlighted red for instant purchase action.',
      'Issue tools to operators/machines, collect worn tools, and track vendor regrind recovery vs scrap.',
    ],
  },
  {
    step: '07',
    title: 'Incoming Lot QC & Multi-Serial Inspections',
    badge: 'Quality Assurance',
    target: { page: 'Inspections' },
    icon: ShieldCheck,
    summary: 'Incoming material gates and tolerance-checked serial inspection reports before dispatch.',
    howTo: [
      'Define reusable Process Routings and stage-wise QC Tolerance Templates under Routings & QC Specs.',
      'Verify incoming vendor/customer Material Lots (Pass/Fail) before issuing stock to the floor.',
      'Log serial-wise inspection readings; only QC-approved OK quantities become eligible for outward Dispatch.',
    ],
  },
  {
    step: '08',
    title: 'Sales Orders, Job Work Custody & Dispatches',
    badge: 'Sales & Outbound',
    target: { page: 'Sales Orders' },
    icon: Truck,
    summary: 'Order fulfillment with per-unit pricing, customer material custody ledger & PDF printouts.',
    howTo: [
      'Book Sales Orders or Customer Job-Work Orders with automatic order amount calculation and pending balance tracking.',
      'Manage customer-supplied free-issue material inward/outward challans & scrap agreements separately from factory stock.',
      'Print branded Order PDFs and release QC-gated outward Dispatches.',
    ],
  },
  {
    step: '09',
    title: 'Tally-Grade Finance, GST Invoicing & Banking',
    badge: 'Finance & Accounting',
    target: { page: 'Finance & Tally', subTab: 'gateway' },
    icon: Landmark,
    summary: 'Complete double-entry books replacing external accounting software.',
    howTo: [
      'Post Contra, Payment, Receipt, Journal, Credit/Debit Note vouchers or create item-wise GST Tax Invoices with print-ready PDFs.',
      'Review live Trial Balance, Trading & P&L Account, Balance Sheet, Ratios, GSTR-1/2B/3B, HSN & TDS summaries.',
      'Reconcile Bank Statements (BRS), check Receivables/Payables Ageing, and monitor Cost Centres & Budgets.',
    ],
  },
  {
    step: '10',
    title: 'HR, Holidays, Prorated Payroll & Worker Portal',
    badge: 'Workforce',
    target: { page: 'HR & Admin', subTab: 'overview' },
    icon: Users,
    summary: 'Holiday-aware, joining-date-prorated payroll plus isolated Worker self-service access.',
    howTo: [
      'Configure shifts, paid Plant Holidays, and employee salary structures (Basic, HRA, Conveyance, PF/ESI/PT).',
      'Mark daily attendance & approve leaves; Payroll automatically prorates by joining date and adds general holidays.',
      'Operators/workers receive an isolated Worker Portal showing only their attendance, OT, payslips, leave requests & complaints.',
    ],
  },
  {
    step: '11',
    title: 'AI Bill & PDF Document Capture',
    badge: 'Automation',
    target: { page: 'AI PDF Import' },
    icon: ScanLine,
    summary: 'Upload PDFs or bill photos -> Verify extracted HSN, Qty & GST -> Post voucher & new masters.',
    howTo: [
      'Select document type (Purchase Bill, Sales Invoice, Sales Order, Material Inward) so seller vs buyer is matched properly.',
      'Verify side-by-side preview alongside auto-extracted party, HSN/SAC, quantity, unit, rate, and GST totals.',
      'Click Verify & Post to create missing Supplier/Product masters and balanced Tally Vouchers in one atomic click.',
    ],
  },
];

export default function DemoGuidePage({ onNavigate, onExitDemo }) {
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section
        className="panel"
        style={{
          background: 'linear-gradient(135deg, #0b1220 0%, #13223e 70%, #0f172a 100%)',
          color: '#f8fafc',
          border: '1px solid rgba(185, 194, 240, 0.22)',
          padding: 24,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 16, alignItems: 'center' }}>
          <div style={{ maxWidth: 740 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 11px', borderRadius: 99, background: 'rgba(53,214,245,0.14)', border: '1px solid rgba(53,214,245,0.32)', color: '#35D6F5', fontSize: 11, fontWeight: 700, letterSpacing: '0.14em', marginBottom: 10 }}>
              <Sparkles size={13} /> INTERACTIVE ERP PRODUCT GUIDE &middot; READ-ONLY DEMO WORKSPACE
            </div>
            <h2 style={{ fontSize: 'clamp(22px, 3vw, 30px)', marginBottom: 8, color: '#ffffff' }}>
              Welcome to StockPilot Live Demo — <span style={{ color: '#FF9F1C' }}>Apex Precision Components Pvt. Ltd.</span>
            </h2>
            <p style={{ color: '#cbd5e1', lineHeight: 1.6, fontSize: 14 }}>
              Explore every module of StockPilot pre-loaded with realistic manufacturing data—no signup required. All reports, Tally books, setup operations, BOMs, HR payroll, and GST PDF previews are interactive to view. Data saves/edits are disabled in demo mode and never touch any live customer database.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="primary"
              style={{ background: '#FF9F1C', color: '#0b1220', fontWeight: 700 }}
              onClick={() => onNavigate({ page: 'Dashboard' })}
            >
              Open Live Operations Dashboard <ArrowUpRight size={15} />
            </button>
            <button
              type="button"
              className="small"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#f8fafc', borderColor: 'rgba(255,255,255,0.28)' }}
              onClick={() => onNavigate({ page: 'Finance & Tally', subTab: 'statements' })}
            >
              View P&amp;L &amp; Balance Sheet
            </button>
            <button
              type="button"
              className="small"
              style={{ background: 'rgba(255,255,255,0.06)', color: '#e2e8f0', borderColor: 'rgba(255,255,255,0.22)' }}
              onClick={() => onExitDemo?.('register')}
            >
              Create Your Free Factory Workspace
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(185,194,240,0.16)', fontSize: 12, color: '#93c5fd' }}>
          <strong style={{ color: '#FF9F1C' }}>End-to-End Flow:</strong>
          {['1. Masters & Custom Units', '2. Sales / Job Order', '3. BOM & MRP', '4. PO -> GRN -> IQC', '5. Setup WIP -> Final QC', '6. GST Dispatch & PDF', '7. Tally & Prorated Payroll'].map((s, idx) => (
            <React.Fragment key={s}>
              {idx > 0 && <span style={{ opacity: 0.5 }}>&rarr;</span>}
              <span style={{ padding: '4px 9px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', color: '#e2e8f0' }}>{s}</span>
            </React.Fragment>
          ))}
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 14 }}>
        {PLAYBOOK_STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <section key={item.step} className="panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <span className="pill" style={{ background: '#eff6ff', color: '#1d4ed8', fontWeight: 700 }}>
                    STEP {item.step} &middot; {item.badge.toUpperCase()}
                  </span>
                  <span style={{ width: 32, height: 32, borderRadius: 8, background: '#0f172a', color: '#FF9F1C', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={16} />
                  </span>
                </div>
                <h3 style={{ marginBottom: 4 }}>{item.title}</h3>
                <p className="muted" style={{ fontSize: 13, marginBottom: 10 }}>{item.summary}</p>
                <div style={{ fontSize: 12.5, color: '#334155', display: 'grid', gap: 6 }}>
                  <strong style={{ fontSize: 11.5, letterSpacing: '0.06em', color: '#0f172a' }}>HOW TO CREATE &amp; OPERATE:</strong>
                  {item.howTo.map((line, i) => (
                    <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
                      <CheckCircle2 size={14} style={{ color: '#059669', flexShrink: 0, marginTop: 2 }} />
                      <span>{line}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ paddingTop: 8, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: 11.5 }}>Seeded live examples ready inside</span>
                <button
                  type="button"
                  className="small"
                  style={{ fontWeight: 700 }}
                  onClick={() => onNavigate(item.target)}
                >
                  Open Module <ArrowUpRight size={13} />
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
