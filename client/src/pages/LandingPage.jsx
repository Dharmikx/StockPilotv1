import React, { useEffect, useState } from 'react';
import {
  Boxes,
  ArrowUpRight,
  ShieldCheck,
  Lock,
  Landmark,
  Factory,
  Users,
  Wrench,
  FileText,
  X,
  Play,
  CheckCircle2,
  Database,
} from 'lucide-react';
import FactoryScene3D from '../components/FactoryScene3D.jsx';
import SearchSelect from '../components/SearchSelect.jsx';

const POLICIES = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'Effective December 2026',
    sections: [
      {
        heading: '1. Organization Data Ownership',
        body: 'All manufacturing masters, supplier/customer ledgers, vouchers, employee attendance/payroll data, and uploaded PDF/invoice files remain strictly owned by your registered Organization tenant.',
      },
      {
        heading: '2. Document Capture Processing',
        body: 'Uploaded PDFs and bill photos are stored in your organization folder on Cloudinary and processed via server-side Gemini extraction only when initiated by an authorized user. Nothing is posted to accounting or inventory without manual user confirmation.',
      },
      {
        heading: '3. Authentication Cookies',
        body: 'StockPilot uses strictly necessary HttpOnly JWT session cookies (sp_token) for workspace authentication and does not run third-party advertising trackers.',
      },
    ],
  },
  security: {
    title: 'Data Security & Multi-Tenancy Policy',
    updated: 'Architecture Baseline v2',
    sections: [
      {
        heading: '1. Strict Tenant Isolation',
        body: 'Every MongoDB collection (Products, Stock, Vouchers, Ledgers, Employees, PayrollRuns, DocumentImports, ExtractionLearning) enforces organizationId filtering on both reads and writes derived strictly from your verified JWT session.',
      },
      {
        heading: '2. API Key & Credential Protection',
        body: 'All third-party credentials (GEMINI_API_KEY, CLOUDINARY_API_SECRET, MONGODB_URI, JWT_SECRET, SMTP credentials) reside solely in server environment variables and are never exposed in client bundles or browser responses.',
      },
      {
        heading: '3. Injection, CSRF & Integrity Controls',
        body: 'Express Helmet security headers, strict CORS origin allowlisting, recursive NoSQL query operator sanitization ($ / . stripping), bcrypt password hashing (cost 12), SHA-256 single-use verification tokens, and MongoDB ACID transactions protect financial & inventory integrity.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'Effective December 2026',
    sections: [
      {
        heading: '1. Authorized Company Access',
        body: 'Company owners register an organization and verify ownership email before receiving a six-letter joining code. Employee signups require owner/admin approval before gaining departmental permissions.',
      },
      {
        heading: '2. Accounting & Statutory Verification',
        body: 'StockPilot computes GST slabs, TDS sections, and trial balances automatically from user-verified entries. Authorized finance personnel are responsible for verifying AI-extracted bill fields prior to clicking Verify & Post.',
      },
    ],
  },
  audit: {
    title: 'Financial & Document Audit Policy',
    updated: 'Traceability Standard',
    sections: [
      {
        heading: '1. Non-Destructive Audit Trails',
        body: 'Double-entry vouchers, stock transfers, tool movements, and verified document imports generate immutable AuditLog and DocumentAuditLog entries linked to actor user IDs.',
      },
      {
        heading: '2. Idempotent ERP Posting',
        body: 'Document confirmation endpoints use atomic posting locks so duplicate requests or accidental double-clicks cannot generate duplicate Tally vouchers, stock movements, or material lots.',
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
}) {
  const autoOpenAuth = ['verify', 'reset'].includes(mode) || new URLSearchParams(window.location.search).has('auth');
  const [authOpen, setAuthOpen] = useState(autoOpenAuth);
  const [policyKey, setPolicyKey] = useState('');
  const [activeFeature, setActiveFeature] = useState('finance');
  const [showIntro, setShowIntro] = useState(() => {
    if (autoOpenAuth) return false;
    try {
      return sessionStorage.getItem('sp_intro_seen') !== '1';
    } catch {
      return true;
    }
  });
  const [introProgress, setIntroProgress] = useState(0);

  useEffect(() => {
    if (['verify', 'reset'].includes(mode)) {
      setAuthOpen(true);
      setShowIntro(false);
    }
  }, [mode]);

  useEffect(() => {
    if (!showIntro) return undefined;
    const t0 = performance.now();
    const timer = setInterval(() => {
      const pct = Math.min(100, Math.round(((performance.now() - t0) / 5400) * 100));
      setIntroProgress(pct);
    }, 60);
    return () => clearInterval(timer);
  }, [showIntro]);

  const finishIntro = () => {
    try {
      sessionStorage.setItem('sp_intro_seen', '1');
    } catch {}
    setShowIntro(false);
  };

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
      {/* 5–7s 3D CAD / Manufacturing Intro Sequence */}
      {showIntro && (
        <div className="lp-intro-overlay" role="dialog" aria-label="StockPilot 3D Intro">
          <FactoryScene3D variant="intro" onIntroComplete={finishIntro} />
          <div className="lp-intro-hud">
            <div className="lp-intro-top">
              <div className="lp-brand">
                <Boxes size={20} />
                <span>StockPilot ERP</span>
              </div>
              <button type="button" className="lp-intro-skip" onClick={finishIntro}>
                Skip Intro &rarr;
              </button>
            </div>
            <div className="lp-intro-center">
              <span className="lp-intro-tag">MANUFACTURING &amp; TALLY OPERATIONS ENGINE</span>
              <h2>Initializing Plant Digital Twin</h2>
              <p>Syncing Finance, BOM, Shopfloor Setups, QC &amp; Payroll</p>
            </div>
            <div className="lp-intro-bottom">
              <div className="lp-intro-bar">
                <div className="lp-intro-fill" style={{ width: `${introProgress}%` }} />
              </div>
              <span className="mono">{introProgress}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Architectural Shell */}
      <div className="lp-shell">
        {/* HERO SECTION (Rounded atmospheric dark/blue frame + top navbar + 3D stage + right stats + bottom notch CTA) */}
        <section className="lp-hero-wrap">
          <div className="lp-hero-card">
            <header className="lp-nav">
              <a href="#top" className="lp-brand">
                <Boxes size={22} />
                <span>StockPilot</span>
              </a>

              <nav className="lp-nav-links" aria-label="Primary">
                <a href="#modules">Modules</a>
                <a href="#workflow">Workflow</a>
                <a href="#security">Security</a>
                <a href="#policies">Policies</a>
              </nav>

              <div className="lp-nav-actions">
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
              <FactoryScene3D variant="hero" />

              <div className="lp-hero-overlay">
                <div className="lp-hero-head-row">
                  <div className="lp-hero-title-col">
                    <span className="lp-hero-kicker">Where</span>
                    <h1>FACTORY CONTROL BELONGS</h1>
                  </div>
                  <p className="lp-hero-sub">
                    Unify Tally-grade GST accounting, shop-floor production setups, HR payroll, and hybrid PDF capture in one isolated multi-company workspace.
                  </p>
                </div>

                <div className="lp-hero-mid-row">
                  <button
                    type="button"
                    className="lp-replay-btn"
                    onClick={() => {
                      setIntroProgress(0);
                      setShowIntro(true);
                    }}
                  >
                    <Play size={13} /> Replay 3D Intro
                  </button>

                  <div className="lp-hero-stats">
                    <div className="lp-stat-card">
                      <strong>9</strong>
                      <span>ERP Departments</span>
                    </div>
                    <div className="lp-stat-card">
                      <strong>ACID</strong>
                      <span>Tally &amp; Stock Sync</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Architectural Cutout Notch */}
            <div className="lp-hero-notch">
              <button type="button" className="lp-notch-cta" onClick={() => openAuth('login')}>
                <span>Open ERP Workspace</span>
                <span className="lp-pill-icon dark">
                  <ArrowUpRight size={14} />
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 2: SPLIT FEATURE STORY (50/50 like "Every Home Begins / vision of better living") */}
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
                <span className="mono" style={{ fontSize: 12, color: '#94a3b8' }}>Organization Isolated</span>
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

        {/* SECTION 3: "Built with Purpose" ASYMMETRIC BENTO GRID */}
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
            {/* Large Left Feature Showcase */}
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
                    <small>Data Store</small>
                    <strong>MongoDB ACID</strong>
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

            {/* Right 2x2 Bento Tiles */}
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

        {/* SECTION 4: SECURITY ARCHITECTURE & REAL POLICIES FOOTER */}
        <section className="lp-section lp-security" id="security">
          <div className="lp-security-box">
            <div>
              <span className="lp-hero-kicker dark">SECURITY &amp; GOVERNANCE</span>
              <h2>Engineered for Real-World Multi-Tenant Security</h2>
              <p className="muted">
                Every control listed below is enforced directly in StockPilot&rsquo;s Express API middleware and MongoDB layer—never relying on client UI hiding alone.
              </p>
            </div>
            <div className="lp-sec-grid">
              <div className="lp-sec-item">
                <ShieldCheck size={18} />
                <div>
                  <strong>Strict Tenant &amp; Role RBAC</strong>
                  <small>Every query enforces verified JWT `organizationId`, role permissions, and company feature flags.</small>
                </div>
              </div>
              <div className="lp-sec-item">
                <Lock size={18} />
                <div>
                  <strong>Cookie Auth &amp; Injection Guards</strong>
                  <small>HttpOnly SameSite cookies, bcrypt cost-12 hashes, Helmet headers &amp; recursive NoSQL operator sanitization.</small>
                </div>
              </div>
              <div className="lp-sec-item">
                <Database size={18} />
                <div>
                  <strong>Atomic Posting &amp; Stock Locks</strong>
                  <small>CAS stock transitions, double-entry validation, and atomic idempotent bill posting locks prevent duplicates.</small>
                </div>
              </div>
              <div className="lp-sec-item">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Server-Side Key Isolation</strong>
                  <small>Gemini, Cloudinary, MongoDB, JWT &amp; SMTP secrets live strictly on the server—zero secrets in frontend bundles.</small>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FOOTER + CLICKABLE POLICIES */}
        <footer className="lp-footer" id="policies">
          <div className="lp-footer-top">
            <div>
              <div className="lp-brand dark">
                <Boxes size={20} />
                <span>StockPilot ERP</span>
              </div>
              <p className="muted" style={{ marginTop: 8, maxWidth: 340 }}>
                Integrated Manufacturing, Tally Finance, HR Payroll &amp; Document Intelligence Platform.
              </p>
            </div>
            <div className="lp-policy-links">
              <button type="button" onClick={() => setPolicyKey('privacy')}>Privacy Policy</button>
              <button type="button" onClick={() => setPolicyKey('terms')}>Terms of Service</button>
              <button type="button" onClick={() => setPolicyKey('security')}>Security &amp; Multi-Tenancy</button>
              <button type="button" onClick={() => setPolicyKey('audit')}>Financial Audit Policy</button>
            </div>
          </div>
          <div className="lp-footer-bottom">
            <span>StockPilot Manufacturing ERP</span>
            <span>All modules require authenticated workspace access.</span>
          </div>
        </footer>
      </div>

      {/* AUTHENTICATION MODAL (Login / Create Company / Join Code / Verify / Reset) */}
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

      {/* POLICY DETAIL MODAL */}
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
