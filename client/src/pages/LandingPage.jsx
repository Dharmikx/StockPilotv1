import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ShieldCheck,
  Lock,
  Landmark,
  Factory,
  Users,
  Wrench,
  FileText,
  X,
  CheckCircle2,
  ClipboardCheck,
  Boxes,
  Truck,
  ShoppingCart,
} from 'lucide-react';
import StockPilotMark from '../components/intro/StockPilotMark.tsx';
import SearchSelect from '../components/SearchSelect.jsx';

const HERO_STATIONS = [
  { id: 'procurement', label: 'PROCUREMENT', sub: 'POs & GRN Inward', icon: ShoppingCart },
  { id: 'inventory', label: 'INVENTORY', sub: 'Live Stock & Tooling', icon: Boxes },
  { id: 'production', label: 'PRODUCTION', sub: 'Setup WIP & BOM', icon: Factory },
  { id: 'quality', label: 'QUALITY', sub: 'Stage QC Gate', icon: ShieldCheck },
  { id: 'dispatch', label: 'DISPATCH', sub: 'GST Invoices & E-Way', icon: Truck },
  { id: 'finance_hr', label: 'FINANCE & HR', sub: 'Tally Books & Payroll', icon: Landmark },
];

const POLICIES = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'Effective December 2026',
    sections: [
      {
        heading: '1. Your Business Data Stays Strictly Yours',
        body: 'All manufacturing masters, party ledgers, financial vouchers, employee attendance/payroll records, and uploaded documents belong exclusively to your company. We collect operational information solely to run your workspace and keep it strictly private—we never sell, rent, trade, or share customer data for advertising or external commercial use.',
      },
      {
        heading: '2. Document & Invoice Confidentiality',
        body: 'Purchase bills, sales orders, and engineering documents uploaded by your team are processed only upon authorized user action to prepare review drafts. No financial or stock entry is finalized without explicit confirmation from your staff.',
      },
      {
        heading: '3. Essential Session Cookies',
        body: 'StockPilot uses only strictly necessary session cookies required for authenticated workspace access and does not deploy third-party ad tracking.',
      },
    ],
  },
  compliance: {
    title: 'Government & Statutory Compliance',
    updated: 'Applicable Regulatory Standards',
    sections: [
      {
        heading: '1. GST & Indirect Tax Alignment',
        body: 'StockPilot supports Goods and Services Tax (CGST, SGST, IGST) tax classification, HSN/SAC product summaries, Credit/Debit Notes, and GSTR-ready tax reporting aligned with Indian GST regulations.',
      },
      {
        heading: '2. Direct Tax (TDS) & Bookkeeping Standards',
        body: 'Supports Tax Deducted at Source (TDS) section tracking, double-entry books of account, Trial Balance, Profit & Loss, and non-destructive financial audit trails aligned with standard statutory accounting and audit retention rules.',
      },
      {
        heading: '3. Labour Welfare, PF, ESI & Payroll Compliance',
        body: 'Built-in statutory payroll schedules assist employers with Provident Fund (PF), Employees’ State Insurance (ESI), Professional Tax (PT), leave/overtime tracking, and holiday wage compliance under applicable labour regulations.',
      },
      {
        heading: '4. Data Protection & IT Act Principles',
        body: 'Operated in alignment with applicable Indian Information Technology & Digital Personal Data Protection (DPDP) principles—collecting only necessary operational business data, limiting access by employee role, and safeguarding company records from unauthorized disclosure.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'Effective December 2026',
    sections: [
      {
        heading: '1. Authorized Company Onboarding',
        body: 'Company owners register their business workspace and verify ownership email before activating their joining code. Employee accounts require owner or administrator approval before accessing departmental modules.',
      },
      {
        heading: '2. User Verification & Statutory Filing Responsibility',
        body: 'StockPilot assists your team by calculating GST slabs, TDS amounts, payroll deductions, and draft document fields. Authorized company personnel remain responsible for reviewing and confirming entries prior to posting and filing statutory returns.',
      },
    ],
  },
  confidentiality: {
    title: 'Data Confidentiality & Governance',
    updated: 'Business Assurance Standard',
    sections: [
      {
        heading: '1. Private Isolated Workspaces',
        body: 'Each participating manufacturing business operates inside its own private company workspace. Your operational pricing, supplier lists, BOM formulas, and employee records are never visible to other companies or used to train public models.',
      },
      {
        heading: '2. Non-Destructive Audit Accountability',
        body: 'Financial vouchers, inventory dispatches, QC approvals, payroll runs, and confirmed bill imports retain clear approval timestamps and user attribution for internal governance and external chartered accountant reviews.',
      },
    ],
  },
};

const BENTO_FEATURES = [
  {
    id: 'finance',
    title: 'Tally-Grade Finance & GST',
    tag: 'Accounting Core',
    summary: 'Double-entry vouchers, Trial Balance, P&L, Balance Sheet, GSTR-1/2B/3B, TDS, BRS & print-ready Tax Invoice PDFs.',
    icon: Landmark,
  },
  {
    id: 'production',
    title: 'Setup-Wise Production & BOM',
    tag: 'Shopfloor MES',
    summary: 'Versioned CNC/machining BOMs (raw material, inserts, endmills, collets), multi-setup WIP, rework & batch traceability.',
    icon: Factory,
  },
  {
    id: 'hr',
    title: 'HR, Shifts & Prorated Payroll',
    tag: 'Workforce',
    summary: 'Joining-date & holiday-aware payroll, PF/ESI/PT/TDS computation, salary advances, payslips & isolated Worker Portal.',
    icon: Users,
  },
  {
    id: 'toolroom',
    title: 'Toolroom, Regrinds & QC',
    tag: 'Quality & Tooling',
    summary: 'Insert/endmill balance ledger, vendor regrind tracking, reorder urgency ranking, and stage-wise QC tolerance reports.',
    icon: Wrench,
  },
  {
    id: 'capture',
    title: 'Hybrid Bill & PDF Capture',
    tag: 'Document Intelligence',
    summary: 'Native PDF text parser + vision OCR extracts party, HSN, qty & GST with math verification and zero auto-posting without review.',
    icon: FileText,
  },
];

export default function LandingPage({
  mode,
  setMode,
  authSubmit,
  busy,
  error,
  setError,
  notice,
  setNotice,
  onEnterDemo,
}) {
  const autoOpenAuth = ['verify', 'reset'].includes(mode) || new URLSearchParams(window.location.search).has('auth');
  const [authOpen, setAuthOpen] = useState(autoOpenAuth);
  const [policyKey, setPolicyKey] = useState('');
  const [activeFeature, setActiveFeature] = useState('finance');
  const [activeStation, setActiveStation] = useState('production');

  useEffect(() => {
    if (['verify', 'reset'].includes(mode)) {
      setAuthOpen(true);
    }
  }, [mode]);

  const openAuth = (targetMode = 'login') => {
    setMode(targetMode);
    setError('');
    setNotice('');
    setAuthOpen(true);
  };

  const currentPolicy = policyKey ? POLICIES[policyKey] : null;
  const activeBento = BENTO_FEATURES.find((f) => f.id === activeFeature) || BENTO_FEATURES[0];

  return (
    <div className="lp-root">
      <div className="lp-shell">
        <section className="lp-hero-wrap">
          <div className="lp-hero-card">
            <header className="lp-nav">
              <a href="#top" className="lp-brand">
                <StockPilotMark size={26} strokeWidth={7} />
                <span>Stock<span style={{ color: '#FF9F1C' }}>Pilot</span></span>
              </a>

              <nav className="lp-nav-links" aria-label="Primary">
                <a href="#modules">Modules</a>
                <a href="#workflow">Workflow</a>
                <a href="#security">Security</a>
                <a href="#policies">Policies</a>
              </nav>

              <div className="lp-nav-actions">
                <button type="button" className="lp-nav-link-btn" onClick={() => onEnterDemo?.()}>
                  Live Demo
                </button>
                <button type="button" className="lp-nav-link-btn" onClick={() => openAuth('register')}>
                  Create Company
                </button>
                <button type="button" className="lp-pill-cta" onClick={() => openAuth('login')}>
                  <span>Login / Portal</span>
                  <span className="lp-pill-icon">
                    <ArrowUpRight size={14} />
                  </span>
                </button>
              </div>
            </header>

            <div className="lp-hero-stage" id="top">
              <div className="lp-hero-blueprint" aria-hidden="true" />

              <div className="lp-hero-split">
                <div className="lp-hero-left">
                  <div className="lp-hero-badge">
                    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 1 L14.5 9.5 L23 12 L14.5 14.5 L12 23 L9.5 14.5 L1 12 L9.5 9.5 Z" fill="#35D6F5" />
                    </svg>
                    <span>ERP FOR MANUFACTURERS</span>
                  </div>

                  <h1>
                    Every factory line, <span className="lp-accent-amber">synced in one system.</span>
                  </h1>

                  <p className="lp-hero-sub">
                    Unify Tally-grade GST accounting, setup-wise shop-floor production, HR &amp; prorated payroll, and verified PDF bill capture inside one private company workspace.
                  </p>

                  <div className="lp-hero-cta-row">
                    <button type="button" className="lp-amber-cta" onClick={() => onEnterDemo?.()}>
                      <span>Explore Live ERP Demo (No Login)</span>
                      <span className="lp-pill-icon dark">
                        <ArrowUpRight size={14} />
                      </span>
                    </button>
                    <button type="button" className="lp-ghost-cta" onClick={() => openAuth('register')}>
                      Create Workspace
                    </button>
                    <button type="button" className="lp-ghost-cta" onClick={() => openAuth('employee')}>
                      Company Code
                    </button>
                  </div>

                  <div className="lp-hero-kpis">
                    <div className="lp-kpi-pill">
                      <strong>6</strong>
                      <span>Synced Factory Stages</span>
                    </div>
                    <div className="lp-kpi-pill">
                      <strong>Role RBAC</strong>
                      <span>Worker to Owner Portals</span>
                    </div>
                    <div className="lp-kpi-pill is-cyan">
                      <strong>Verified</strong>
                      <span>Human-Confirmed AI Bills</span>
                    </div>
                  </div>
                </div>

                <div className="lp-hero-right">
                  <div className="lp-schematic-board">
                    <div className="lp-schematic-topbar">
                      <span className="lp-board-title">FACTORY SYNC TOPOLOGY</span>
                      <span className="lp-board-status">
                        <i /> LIVE INTEGRATED FLOW
                      </span>
                    </div>

                    <div className="lp-hub-wrap">
                      <svg className="lp-hub-lines" viewBox="0 0 520 300" fill="none" aria-hidden="true">
                        {/* Blueprint guide axes */}
                        <line x1="20" y1="150" x2="500" y2="150" stroke="rgba(185,194,240,0.16)" strokeWidth="1" strokeDasharray="4 4" />
                        <line x1="260" y1="14" x2="260" y2="286" stroke="rgba(185,194,240,0.16)" strokeWidth="1" strokeDasharray="4 4" />
                        {/* Outer isometric ring */}
                        <circle cx="260" cy="150" r="82" stroke="rgba(53,214,245,0.22)" strokeWidth="1" strokeDasharray="5 5" />
                        {/* Left 3 station conduits -> center hub */}
                        <path className="lp-conduit" d="M 108 52 L 195 52 L 235 128" stroke="#FF9F1C" strokeWidth="1.5" />
                        <path className="lp-conduit" d="M 96 150 L 210 150" stroke="#FF9F1C" strokeWidth="1.5" />
                        <path className="lp-conduit" d="M 108 248 L 195 248 L 235 172" stroke="#35D6F5" strokeWidth="1.5" />
                        {/* Right 3 station conduits <- center hub */}
                        <path className="lp-conduit is-cyan" d="M 412 52 L 325 52 L 285 128" stroke="#35D6F5" strokeWidth="1.5" />
                        <path className="lp-conduit is-cyan" d="M 424 150 L 310 150" stroke="#FF9F1C" strokeWidth="1.5" />
                        <path className="lp-conduit is-cyan" d="M 412 248 L 325 248 L 285 172" stroke="#35D6F5" strokeWidth="1.5" />
                      </svg>

                      <div className="lp-hub-grid">
                        <div className="lp-node-col">
                          {HERO_STATIONS.slice(0, 3).map((st) => {
                            const Icon = st.icon;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                className={`lp-station-node ${activeStation === st.id ? 'is-active' : ''}`}
                                onClick={() => setActiveStation(st.id)}
                              >
                                <span className="lp-node-ico"><Icon size={15} /></span>
                                <span>
                                  <strong>{st.label}</strong>
                                  <small>{st.sub}</small>
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="lp-center-core">
                          <div className="lp-core-pulse" aria-hidden="true" />
                          <div className="lp-core-badge">
                            <StockPilotMark size={46} strokeWidth={6} />
                          </div>
                          <span className="lp-core-name">Stock<span>Pilot</span></span>
                          <small className="lp-core-tag">ONE SYNCED LEDGER</small>
                        </div>

                        <div className="lp-node-col">
                          {HERO_STATIONS.slice(3).map((st) => {
                            const Icon = st.icon;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                className={`lp-station-node ${activeStation === st.id ? 'is-active' : ''}`}
                                onClick={() => setActiveStation(st.id)}
                              >
                                <span className="lp-node-ico cyan"><Icon size={15} /></span>
                                <span>
                                  <strong>{st.label}</strong>
                                  <small>{st.sub}</small>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="lp-schematic-foot">
                      <span>PROCUREMENT</span>
                      <span>&rarr;</span>
                      <span>INVENTORY</span>
                      <span>&rarr;</span>
                      <span>PRODUCTION</span>
                      <span>&rarr;</span>
                      <span>QUALITY</span>
                      <span>&rarr;</span>
                      <span>DISPATCH</span>
                      <span>&rarr;</span>
                      <span>FINANCE &amp; HR</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lp-hero-notch">
              <button type="button" className="lp-notch-cta" onClick={() => onEnterDemo?.()}>
                <span>Try Live Read-Only ERP Demo</span>
                <span className="lp-pill-icon dark">
                  <ArrowUpRight size={14} />
                </span>
              </button>
            </div>
          </div>
        </section>

        <section className="lp-section lp-story" id="workflow">
          <div className="lp-story-left">
            <h2>
              Every Plant Runs
              <span>in unified precision</span>
            </h2>
            <p>
              Built specifically for job-workers and discrete manufacturers so Finance, Store, Production, Quality, and HR share a single live ledger—without double-entry spreadsheets or disconnected billing tools.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="lp-dark-pill" onClick={() => openAuth('register')}>
                Register Factory Workspace
                <span className="lp-pill-icon">
                  <ArrowUpRight size={14} />
                </span>
              </button>
              <button type="button" className="lp-outline-pill" onClick={() => openAuth('employee')}>
                Join with Company Code
              </button>
            </div>
          </div>

          <div className="lp-story-right">
            <div className="lp-schematic-card">
              <div className="lp-schematic-head">
                <span className="lp-tag-pill">REAL-TIME PLANT TRACEABILITY</span>
                <span className="mono" style={{ fontSize: 12, color: '#94a3b8' }}>Private Company Workspace</span>
              </div>
              <div className="lp-flow-steps">
                <div className="lp-flow-step">
                  <span className="lp-step-num">01</span>
                  <div>
                    <strong>Sales / Job-Work Order &rarr; BOM &amp; Tooling Plan</strong>
                    <small>Auto-calculates raw material, packing &amp; CNC insert requirements per part.</small>
                  </div>
                </div>
                <div className="lp-flow-step">
                  <span className="lp-step-num">02</span>
                  <div>
                    <strong>Setup-Wise Machining &rarr; Final QC Sign-Off</strong>
                    <small>Tracks OK, reject &amp; rework per setup; blocks dispatch until QC approves.</small>
                  </div>
                </div>
                <div className="lp-flow-step">
                  <span className="lp-step-num">03</span>
                  <div>
                    <strong>GST Tax Invoice &rarr; Verified Tally Double-Entry</strong>
                    <small>Generates print-ready Tax Invoices, GSTR-1/2B/3B summaries, and P&amp;L live.</small>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-section" id="modules">
          <div className="lp-bento-header">
            <h2>
              Built with <em>Purpose</em>
            </h2>
            <button type="button" className="lp-outline-pill" onClick={() => openAuth('login')}>
              Launch Full Suite &rarr;
            </button>
          </div>

          <div className="lp-bento-grid">
            <div className="lp-bento-feature">
              <div className="lp-bento-feature-top">
                <span className="lp-tag-pill">{activeBento.tag}</span>
                <h3>{activeBento.title}</h3>
                <p>{activeBento.summary}</p>
              </div>
              <div className="lp-bento-feature-visual">
                <div className="lp-mini-kpi-row">
                  <div>
                    <small>Access Scope</small>
                    <strong>Role &amp; Dept RBAC</strong>
                  </div>
                  <div>
                    <small>Data Privacy</small>
                    <strong>Private Company Vault</strong>
                  </div>
                </div>
                <button type="button" className="lp-pill-cta" onClick={() => openAuth('login')}>
                  <span>Sign In to Module</span>
                  <span className="lp-pill-icon">
                    <ArrowUpRight size={14} />
                  </span>
                </button>
              </div>
            </div>

            <div className="lp-bento-tiles">
              {BENTO_FEATURES.slice(1).map((item) => {
                const Icon = item.icon;
                const isSelected = activeFeature === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`lp-bento-tile ${isSelected ? 'is-active' : ''}`}
                    onClick={() => setActiveFeature(item.id)}
                  >
                    <div className="lp-tile-top">
                      <span className="lp-tile-icon">
                        <Icon size={18} />
                      </span>
                      <ArrowUpRight size={16} className="lp-tile-arrow" />
                    </div>
                    <div className="lp-tile-body">
                      <strong>{item.title}</strong>
                      <p>{item.summary}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="lp-section lp-security" id="security">
          <div className="lp-security-box">
            <div>
              <span className="lp-hero-kicker dark">PRIVACY &amp; STATUTORY COMPLIANCE</span>
              <h2>Your Factory Data Stays Strictly Confidential</h2>
              <p className="muted">
                StockPilot keeps every company&rsquo;s business data strictly private to that business while supporting standard statutory accounting, GST, TDS, and labour compliance workflows.
              </p>
            </div>
            <div className="lp-sec-grid">
              <div className="lp-sec-item">
                <Lock size={18} />
                <div>
                  <strong>Strict Data Confidentiality</strong>
                  <small>We collect only the operational data you enter to run your ERP and keep it completely to ourselves—never selling, renting, or sharing company records with third parties.</small>
                </div>
              </div>
              <div className="lp-sec-item">
                <ShieldCheck size={18} />
                <div>
                  <strong>Department &amp; Role Access Control</strong>
                  <small>Each employee sees only what their approved role requires—from operator self-service portals up to finance and owner controls.</small>
                </div>
              </div>
              <div className="lp-sec-item">
                <Landmark size={18} />
                <div>
                  <strong>GST, TDS &amp; Accounting Compliance</strong>
                  <small>Aligned with Indian GST invoicing rules (CGST/SGST/IGST, HSN/SAC), TDS reporting, and double-entry statutory bookkeeping audits.</small>
                </div>
              </div>
              <div className="lp-sec-item">
                <ClipboardCheck size={18} />
                <div>
                  <strong>Labour &amp; Statutory Payroll Readiness</strong>
                  <small>Supports Provident Fund (PF), ESIC, Professional Tax (PT), attendance &amp; holiday wage rules, and DPDP data-privacy practices.</small>
                </div>
              </div>
            </div>
          </div>
        </section>

        <footer className="lp-footer" id="policies">
          <div className="lp-footer-top">
            <div>
              <div className="lp-brand dark">
                <StockPilotMark size={24} strokeWidth={7} />
                <span>StockPilot ERP</span>
              </div>
              <p className="muted" style={{ marginTop: 8, maxWidth: 340 }}>
                Integrated Manufacturing, Tally Finance, HR Payroll &amp; Document Intelligence Platform.
              </p>
            </div>
            <div className="lp-policy-links">
              <button type="button" onClick={() => setPolicyKey('privacy')}>Privacy Policy</button>
              <button type="button" onClick={() => setPolicyKey('terms')}>Terms of Service</button>
              <button type="button" onClick={() => setPolicyKey('compliance')}>Government &amp; Statutory Compliance</button>
              <button type="button" onClick={() => setPolicyKey('confidentiality')}>Data Confidentiality Policy</button>
            </div>
          </div>
          <div className="lp-footer-bottom">
            <span>StockPilot Manufacturing ERP</span>
            <span>All modules require authenticated workspace access.</span>
          </div>
        </footer>
      </div>

      {authOpen && (
        <div className="lp-modal-backdrop" onClick={() => !busy && setAuthOpen(false)}>
          <div className="lp-auth-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lp-auth-modal-head">
              <div>
                <div className="eyebrow">STOCKPILOT WORKSPACE ACCESS</div>
                <h2>
                  {{
                    login: 'Sign in to workspace',
                    register: 'Create company workspace',
                    employee: 'Join with company code',
                    forgot: 'Reset your password',
                    resend: 'Resend verification email',
                    verify: 'Confirm your email',
                    reset: 'Set a new password',
                  }[mode]}
                </h2>
              </div>
              <button type="button" className="iconbtn" onClick={() => setAuthOpen(false)} aria-label="Close login dialog">
                <X size={18} />
              </button>
            </div>

            <p className="muted" style={{ marginBottom: 14 }}>
              {{
                login: 'Access your company dashboard, Tally books, production & HR modules.',
                register: 'Register your factory first. After owner email verification, receive your 6-letter joining code.',
                employee: 'Enter your verified company code to join an existing factory workspace.',
                forgot: 'We will email you a secure password reset link.',
                resend: 'Request a fresh email verification link.',
                verify: 'Confirm your email address to activate your workspace.',
                reset: 'Choose a strong password (minimum 10 characters).',
              }[mode]}
            </p>

            <form className="auth-form" style={{ maxWidth: '100%' }} onSubmit={authSubmit}>
              {mode === 'register' && (
                <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', marginBottom: 10 }}>
                  <label>Company name<input name="organization" required placeholder="Acme Industries" /></label>
                  <label>Company email<input name="companyEmail" type="email" required placeholder="office@company.com" /></label>
                  <label>GST number (optional)<input name="gstNumber" placeholder="24AAAAA0000A1Z5" /></label>
                  <label>Company address<input name="address" required minLength={5} placeholder="Factory address, city, state" /></label>
                  <label>Phone (optional)<input name="phone" /></label>
                  <label>Factory type
                    <SearchSelect name="factoryType">
                      <option value="manufacturer">In-house manufacturer</option>
                      <option value="job_worker">Job worker</option>
                    </SearchSelect>
                  </label>
                  <label>Full name<input name="name" required placeholder="Your name" /></label>
                  <label>Username<input name="username" required minLength={3} pattern="[a-zA-Z0-9_]{3,30}" placeholder="your_username" /></label>
                </div>
              )}

              {mode === 'employee' && (
                <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', marginBottom: 10 }}>
                  <label>Six-letter company code<input name="companyCode" required minLength={6} maxLength={6} placeholder="ABCDEF" /></label>
                  <label>Full name<input name="name" required /></label>
                  <label>Username<input name="username" required minLength={3} /></label>
                  <label>Requested department / role
                    <SearchSelect name="requestedRole" required>
                      <option value="worker">Worker / Labourer / Machine Operator</option>
                      <option value="production_supervisor">Production Supervisor</option>
                      <option value="production_manager">Production Manager</option>
                      <option value="production_user">Production User</option>
                      <option value="qc_inspector">QC Inspector</option>
                      <option value="quality_manager">Quality Manager</option>
                      <option value="store_supervisor">Store Supervisor</option>
                      <option value="store_manager">Store Manager</option>
                      <option value="store_user">Store / Toolroom</option>
                      <option value="finance_manager">Finance Manager</option>
                      <option value="accountant">Accountant</option>
                      <option value="hr_manager">HR Manager</option>
                      <option value="hr_executive">HR Executive</option>
                      <option value="viewer">Viewer</option>
                    </SearchSelect>
                  </label>
                </div>
              )}

              {['register', 'employee', 'forgot', 'resend'].includes(mode) && (
                <label style={{ marginBottom: 10 }}>Work email<input type="email" name="email" required placeholder="you@company.com" /></label>
              )}
              {mode === 'login' && (
                <label style={{ marginBottom: 10 }}>Email or username<input name="identifier" required placeholder="you@company.com or username" /></label>
              )}
              {['register', 'employee', 'login', 'reset'].includes(mode) && (
                <label style={{ marginBottom: 10 }}>
                  Password
                  <input type="password" name="password" required minLength={mode === 'login' ? 1 : 10} placeholder="At least 10 characters" />
                </label>
              )}

              {notice && <p className="success-message">{notice}</p>}
              {error && <p className="error">{error}</p>}

              <button disabled={busy} className="primary" style={{ width: '100%', marginTop: 6 }}>
                {busy
                  ? 'Please wait…'
                  : {
                      login: 'Sign in',
                      register: 'Register company',
                      employee: 'Join company',
                      forgot: 'Send reset link',
                      resend: 'Resend verification',
                      verify: 'Verify email',
                      reset: 'Update password',
                    }[mode]}
              </button>

              <div className="auth-links">
                <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setNotice(''); }}>
                  {mode === 'login' ? 'Create a workspace' : 'Back to sign in'}
                </button>
                {mode === 'login' && <button type="button" onClick={() => { setMode('employee'); setError(''); setNotice(''); }}>Join with company code</button>}
                {mode === 'login' && <button type="button" onClick={() => { setMode('forgot'); setError(''); }}>Forgot password?</button>}
                {mode === 'login' && <button type="button" onClick={() => { setMode('resend'); setError(''); }}>Resend verification</button>}
              </div>
            </form>
          </div>
        </div>
      )}

      {currentPolicy && (
        <div className="lp-modal-backdrop" onClick={() => setPolicyKey('')}>
          <div className="lp-auth-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lp-auth-modal-head">
              <div>
                <div className="eyebrow">{currentPolicy.updated}</div>
                <h2>{currentPolicy.title}</h2>
              </div>
              <button type="button" className="iconbtn" onClick={() => setPolicyKey('')} aria-label="Close policy">
                <X size={18} />
              </button>
            </div>
            <div style={{ display: 'grid', gap: 14, marginTop: 10 }}>
              {currentPolicy.sections.map((s) => (
                <div key={s.heading}>
                  <strong style={{ display: 'block', marginBottom: 4 }}>{s.heading}</strong>
                  <p className="muted" style={{ lineHeight: 1.55 }}>{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
