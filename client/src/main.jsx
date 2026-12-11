import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Boxes,
  LogOut,
  Plus,
  AlertTriangle,
  Menu,
  RefreshCw,
  Bell,
  Search,
  Star,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import './style.css';
import { DOMAIN_GROUPS, MODULES, isModuleVisible } from './config/navigation.js';
import SearchSelect from './components/SearchSelect.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import FinanceSuite from './pages/FinanceSuite.jsx';
import HRAdminSuite from './pages/HRAdminSuite.jsx';
import {
  ReceivingForm,
  ManufacturingPage,
  JobWorkPage,
  SerialInspectionPage,
  ProductMasterPage,
  SetupOperationsPage,
  ToolroomPage,
  PlanningPage,
  itemCategories,
} from './pages/ExistingModules.jsx';

const base = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API = `${base}/api`;

async function request(path, method = 'GET', body) {
  const response = await fetch(API + path, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw Error(`API returned non-JSON (${response.status}). Check backend URL, MongoDB and Vite proxy. Response: ${raw.slice(0, 120)}`);
  }
  if (!response.ok) {
    throw Error(typeof data.error === 'string' ? data.error : data.error?.message || data.message || `Request failed (${response.status})`);
  }
  return data;
}

const money = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n || 0);
const date = (s) => (s ? new Date(s).toLocaleString() : '—');

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('Dashboard');
  const [financeTab, setFinanceTab] = useState('gateway');
  const [hrTab, setHrTab] = useState('overview');
  const [data, setData] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [sideFilter, setSideFilter] = useState('');
  const [hubDomain, setHubDomain] = useState('All');
  const [collapsed, setCollapsed] = useState({});
  const [pinnedIds, setPinnedIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('sp_pinned_modules') || '["Finance:vouchers","Finance:statements","HR:payroll","HR:attendance","Production Batches","Inventory"]');
    } catch {
      return [];
    }
  });
  const [mode, setMode] = useState(
    window.location.pathname === '/verify-email' ? 'verify' : window.location.pathname === '/reset-password' ? 'reset' : 'login',
  );
  const [notice, setNotice] = useState('');
  const [inbox, setInbox] = useState([]);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [popup, setPopup] = useState(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const refreshInbox = async (showPopup = false) => {
    if (!user && !showPopup) return;
    try {
      const result = await request('/notifications');
      setInbox(result.items || []);
      if (showPopup) {
        const unseen = (result.items || []).filter((x) => !x.readAt);
        if (unseen.length) setPopup(unseen[0]);
      }
    } catch (e) {
      console.warn('Notification refresh:', e.message);
    }
  };

  const load = async () => {
    try {
      const endpoints = [
        'dashboard', 'products', 'warehouses', 'suppliers', 'stock', 'movements', 'purchase-orders',
        'operators', 'company', 'team', 'customers', 'machines', 'materiallots', 'drawings',
        'salesorders', 'jobworkorders', 'jobworkmovements', 'productionbatches', 'productionrecords',
        'inspections', 'dispatches', 'processroutings', 'qctemplates', 'setupexecutions',
        'setuptransfers', 'setupreworks', 'dispatch-readiness', 'toolitems', 'toolbalances',
        'toolmovements', 'toolregrinds', 'salesorders/fulfillment', 'jobworkorders/fulfillment',
        'materialrequisitions', 'materialindents', 'materialissues', 'manufacturingboms',
        'manufacturingworkorders', 'jobworkscrap', 'employees/options', 'procurement/requirements',
      ];
      for (let i = 0; i < endpoints.length; i += 6) {
        const results = await Promise.all(
          endpoints.slice(i, i + 6).map((x) => request('/' + x).then((v) => [x, v]).catch(() => [x, {}])),
        );
        setData((prev) => ({ ...prev, ...Object.fromEntries(results) }));
      }
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    request('/auth/me')
      .then(async (r) => {
        setUser(r.user);
        await load();
        const n = await request('/notifications').catch(() => ({ items: [] }));
        setInbox(n.items || []);
        setPopup((n.items || []).find((x) => !x.readAt) || null);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function submit(path, body, method = 'POST') {
    setBusy(true);
    setError('');
    try {
      await request(path, method, body);
      await load();
      await refreshInbox();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function authSubmit(e) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      const endpoint =
        mode === 'register' ? 'register' : mode === 'employee' ? 'register-employee' : mode === 'login' ? 'login' : mode === 'forgot' ? 'forgot-password' : mode === 'resend' ? 'resend-verification' : mode === 'verify' ? 'verify-email' : 'reset-password';
      if (mode === 'login') d.identifier = d.identifier?.trim();
      if (['verify', 'reset'].includes(mode)) d.token = new URLSearchParams(window.location.search).get('token');
      const r = await request('/auth/' + endpoint, 'POST', d);
      if (r.user) {
        setUser(r.user);
        await load();
        const n = await request('/notifications').catch(() => ({ items: [] }));
        setInbox(n.items || []);
        setPopup((n.items || []).find((x) => !x.readAt) || null);
      } else {
        setNotice(r.companyCode ? `${r.message} Your company code: ${r.companyCode}` : r.message || 'Request completed');
        setMode('login');
        window.history.replaceState({}, '', '/');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const visibleModules = useMemo(() => MODULES.filter((m) => isModuleVisible(m, user)), [user]);

  function openModule(mod) {
    setPage(mod.page);
    if (mod.page === 'Finance & Tally' && mod.subTab) setFinanceTab(mod.subTab);
    if (mod.page === 'HR & Admin' && mod.subTab) setHrTab(mod.subTab);
    setError('');
    setMobileMenu(false);
  }

  function togglePin(idVal, e) {
    e.stopPropagation();
    setPinnedIds((prev) => {
      const next = prev.includes(idVal) ? prev.filter((x) => x !== idVal) : [...prev, idVal];
      localStorage.setItem('sp_pinned_modules', JSON.stringify(next));
      return next;
    });
  }

  if (loading) {
    return (
      <div className="erp-shell">
        <aside className="erp-sidebar"><div className="erp-brand"><div className="erp-brand-logo">StockPilot ERP</div></div>{Array.from({ length: 9 }, (_, i) => <div key={i} className="skeleton" style={{ height: 28, margin: '16px 20px' }} />)}</aside>
        <main className="erp-main"><div className="skeleton" style={{ height: 45, width: '45%', marginBottom: 25 }} /><div className="metrics">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton" style={{ height: 115 }} />)}</div><div className="skeleton" style={{ height: 280, marginTop: 25 }} /></main>
      </div>
    );
  }

  if (!user) {
    return (
      <main className="auth">
        <div className="auth-info">
          <div className="hero-glow" />
          <div className="hero-grid" />
          <div className="logo"><Boxes size={34} /> StockPilot ERP <span className="logo-dot">●</span></div>
          <div className="hero-content">
            <div className="hero-badge">● COMPLETE MANUFACTURING ERP</div>
            <h1>Finance, HR &amp;<br />Shopfloor.<br /><em>Perfectly in sync.</em></h1>
            <p>Full-stack manufacturing ERP with Tally-grade Accounting &amp; GST, HR &amp; Payroll, Production Routing, Quality Control, Toolroom &amp; Inventory.</p>
            <div className="hero-visual">
              <div className="hero-visual-top"><span>UNIFIED FACTORY COMMAND</span><span className="pulse-dot">● All modules active</span></div>
              <div className="hero-bars">{[42, 70, 55, 86, 64, 94, 73, 100, 82, 92].map((v, i) => <div key={i} style={{ height: v + '%', animationDelay: i * 0.12 + 's' }} />)}</div>
              <div className="hero-visual-bottom"><span>Tally Finance · HR Payroll · MES</span><strong>Real-time sync</strong></div>
            </div>
            <div className="auth-stats"><span>Tally Accounting &amp; GST</span><span>HR, Attendance &amp; Payroll</span><span>MES &amp; Quality Control</span></div>
          </div>
        </div>
        <div className="auth-side">
          <form className="auth-form" onSubmit={authSubmit}>
            <div className="eyebrow">WELCOME TO STOCKPILOT ERP</div>
            <h2>{{ login: 'Welcome back', register: 'Register your company', employee: 'Join your company', forgot: 'Reset your password', resend: 'Verify your account', verify: 'Confirm your email', reset: 'Set a new password' }[mode]}</h2>
            <p className="muted">{{ login: 'Your manufacturing, finance, and HR operations in one place.', register: 'Register your factory first. After owner email verification, receive your six-letter joining code.', employee: 'Enter your verified company code to join an existing workspace.', forgot: 'We will email you a secure password reset link.', resend: 'Request a new verification link.', verify: 'Confirm your email address to activate your workspace.', reset: 'Choose a strong new password.' }[mode]}</p>
            {mode === 'register' && (
              <>
                <label>Company name<input name="organization" required placeholder="Acme Industries" /></label>
                <label>Company email<input name="companyEmail" type="email" required placeholder="office@company.com" /></label>
                <label>GST number (optional)<input name="gstNumber" placeholder="24AAAAA0000A1Z5" /></label>
                <label>Company address<input name="address" required minLength={5} placeholder="Factory address, city, state" /></label>
                <label>Phone (optional)<input name="phone" /></label>
                <label>Factory type<SearchSelect name="factoryType"><option value="manufacturer">In-house manufacturer</option><option value="job_worker">Job worker</option></SearchSelect></label>
                <label>Full name<input name="name" required placeholder="Your name" /></label>
                <label>Username<input name="username" required minLength={3} pattern="[a-zA-Z0-9_]{3,30}" placeholder="your_username" /></label>
              </>
            )}
            {mode === 'employee' && (
              <>
                <label>Six-letter company code<input name="companyCode" required minLength={6} maxLength={6} placeholder="ABCDEF" /></label>
                <label>Full name<input name="name" required /></label>
                <label>Username<input name="username" required minLength={3} /></label>
                <label>Requested department / role
                  <SearchSelect name="requestedRole" required>
                    <option value="production_user">Production</option>
                    <option value="qc_inspector">QC Inspector</option>
                    <option value="quality_manager">Quality Manager</option>
                    <option value="store_user">Store / Toolroom</option>
                    <option value="finance_manager">Finance Manager</option>
                    <option value="accountant">Accountant</option>
                    <option value="hr_manager">HR Manager</option>
                    <option value="hr_executive">HR Executive</option>
                    <option value="viewer">Viewer</option>
                  </SearchSelect>
                </label>
                <p className="muted">Your selected role requires owner/admin approval.</p>
              </>
            )}
            {['register', 'employee', 'forgot', 'resend'].includes(mode) && <label>Work email<input type="email" name="email" required placeholder="you@company.com" /></label>}
            {mode === 'login' && <label>Email or username<input name="identifier" required placeholder="you@company.com or username" /></label>}
            {['register', 'employee', 'login', 'reset'].includes(mode) && <label>Password<input type="password" name="password" required minLength={mode === 'login' ? 1 : 10} placeholder="At least 10 characters" /></label>}
            {notice && <p className="success-message">{notice}</p>}
            {error && <p className="error">{error}</p>}
            <button disabled={busy} className="primary">{busy ? 'Please wait…' : { login: 'Sign in', register: 'Register company', employee: 'Join company', forgot: 'Send reset link', resend: 'Resend verification', verify: 'Verify email', reset: 'Update password' }[mode]}</button>
            <div className="auth-links">
              <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setNotice(''); }}>{mode === 'login' ? 'Create a workspace' : 'Back to sign in'}</button>
              {mode === 'login' && <button type="button" onClick={() => { setMode('employee'); setError(''); setNotice(''); }}>Join with company code</button>}
              {mode === 'login' && <button type="button" onClick={() => { setMode('forgot'); setError(''); }}>Forgot password?</button>}
              {mode === 'login' && <button type="button" onClick={() => { setMode('resend'); setError(''); }}>Resend verification</button>}
            </div>
          </form>
          <p className="auth-footer">SECURE OPERATIONS · VERIFIED EMAIL ACCESS</p>
        </div>
      </main>
    );
  }

  const ownerAdmin = ['owner', 'admin'].includes(user.role);
  const notificationPage = (n) => (n.kind === 'requisition' && user.role === 'store_user' ? 'Material Issues' : n.targetPage);
  const unread = inbox.filter((n) => !n.readAt).length;
  async function markRead(n) {
    try {
      await request('/notifications/' + n._id + '/read', 'PATCH');
      setInbox((old) => old.map((x) => (x._id === n._id ? { ...x, readAt: new Date().toISOString() } : x)));
      setPopup(null);
    } catch (e) {
      setError(e.message);
    }
  }

  const products = data.products?.items || [];
  const warehouses = data.warehouses?.items || [];
  const suppliers = data.suppliers?.items || [];
  const stock = data.stock?.items || [];
  const orders = data['purchase-orders']?.items || [];
  const movements = data.movements?.items || [];
  const dashboard = data.dashboard || {};
  const canCreateBasic = page === 'Products' ? ownerAdmin || user.permissions?.canCreateProduct : page === 'Suppliers' ? ownerAdmin || user.permissions?.canCreateSupplier : ownerAdmin || user.role === 'store_user';
  const canEdit = ['owner', 'admin', 'store_user'].includes(user.role);
  const select = (items, label = 'Select') => <><option value="">{label}</option>{items.map((x) => <option key={x._id} value={x._id}>{x.name}{x.sku ? ' · ' + x.sku : ''}</option>)}</>;
  const fields = { Products: [['name', 'Product name'], ['sku', 'SKU'], ['reorderPoint', 'Reorder point', 'number']], Warehouses: [['name', 'Warehouse name'], ['code', 'Warehouse code'], ['location', 'Location']], Suppliers: [['name', 'Supplier name'], ['email', 'Email', 'email'], ['phone', 'Phone']] };

  async function createBasic(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    if (page === 'Products') raw.reorderPoint = Number(raw.reorderPoint ?? 10);
    if (await submit('/' + page.toLowerCase(), raw)) form.reset();
  }
  async function adjust(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    f.delta = Number(f.delta);
    if (await submit('/stock/adjust', f)) e.currentTarget.reset();
  }
  async function transfer(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    f.quantity = Number(f.quantity);
    if (await submit('/stock/transfer', f)) e.currentTarget.reset();
  }
  async function newOrder(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const body = { supplierId: f.supplierId, warehouseId: f.warehouseId, lines: [{ productId: f.productId, quantity: Number(f.quantity), unitCost: Number(f.unitCost) }] };
    if (await submit('/purchase-orders', body)) e.currentTarget.reset();
  }
  async function receive(po) {
    const lines = po.lines.filter((x) => x.received < x.quantity).map((x) => ({ productId: String(x.productId), quantity: x.quantity - x.received }));
    if (lines.length && window.confirm('Receive all remaining items into inventory?')) await submit('/purchase-orders/' + po._id + '/receive', { lines });
  }

  const Form = ({ children, onSubmit, title }) => (
    <form className="panel form" onSubmit={onSubmit}>
      <h3>{title}</h3>
      <div className="form-grid">{children}</div>
      <button disabled={busy} className="primary"><Plus size={16} />{busy ? 'Saving…' : 'Submit'}</button>
    </form>
  );

  const sideQuery = sideFilter.trim().toLowerCase();
  const pinnedModules = visibleModules.filter((m) => pinnedIds.includes(m.id));
  const currentMod = visibleModules.find(
    (m) =>
      m.page === page &&
      (m.page === 'Finance & Tally' ? m.subTab === financeTab : m.page === 'HR & Admin' ? m.subTab === hrTab : true),
  );

  return (
    <div className="erp-shell">
      <aside className={`erp-sidebar ${mobileMenu ? 'open' : ''}`}>
        <div className="erp-brand">
          <div className="erp-brand-logo"><Boxes size={22} /> <span>StockPilot ERP</span></div>
          <button type="button" className="erp-mobile-close" onClick={() => setMobileMenu(false)}><X size={18} /></button>
        </div>

        <div className="erp-side-search">
          <Search size={14} />
          <input
            value={sideFilter}
            onChange={(e) => setSideFilter(e.target.value)}
            placeholder="Filter modules…"
            aria-label="Filter navigation modules"
          />
          {sideFilter && <button type="button" onClick={() => setSideFilter('')}>×</button>}
        </div>

        <nav className="erp-nav">
          {DOMAIN_GROUPS.map((grp) => {
            const grpMods = visibleModules.filter(
              (m) =>
                m.group === grp.id &&
                (!sideQuery || m.label.toLowerCase().includes(sideQuery) || m.keywords.toLowerCase().includes(sideQuery) || m.group.toLowerCase().includes(sideQuery)),
            );
            if (!grpMods.length) return null;
            const isCollapsed = !sideQuery && collapsed[grp.id];
            return (
              <div key={grp.id} className="erp-nav-section">
                <button
                  type="button"
                  className="erp-nav-header"
                  onClick={() => setCollapsed((p) => ({ ...p, [grp.id]: !p[grp.id] }))}
                >
                  <span>{grp.label}</span>
                  {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </button>
                {!isCollapsed &&
                  grpMods.map((m) => {
                    const Icon = m.icon;
                    const isActive =
                      page === m.page &&
                      (m.page === 'Finance & Tally' ? financeTab === m.subTab : m.page === 'HR & Admin' ? hrTab === m.subTab : true);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`erp-nav-item ${isActive ? 'active' : ''}`}
                        onClick={() => openModule(m)}
                      >
                        <Icon size={16} />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
              </div>
            );
          })}
        </nav>

        <div className="erp-side-footer">
          <div className="avatar">{user.name?.slice(0, 2).toUpperCase()}</div>
          <div className="erp-user-meta">
            <strong>{user.name}</strong>
            <small>{user.role.replaceAll('_', ' ')}</small>
          </div>
          <button
            type="button"
            title="Logout"
            onClick={async () => {
              try { await request('/auth/logout', 'POST'); } catch {}
              setUser(null);
              setData({});
              setPage('Dashboard');
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {mobileMenu && <div className="erp-backdrop" onClick={() => setMobileMenu(false)} />}

      <main className="erp-main">
        <header className="erp-topbar">
          <div className="erp-top-left">
            <button type="button" className="hamburger" onClick={() => setMobileMenu(true)} aria-label="Open menu">
              <Menu size={18} />
            </button>
            <div>
              <div className="eyebrow">{currentMod ? currentMod.group.toUpperCase() : 'MANUFACTURING ERP'}</div>
              <h1>{currentMod?.label || page}</h1>
            </div>
          </div>

          <button type="button" className="erp-cmd-trigger" onClick={() => setCmdOpen(true)}>
            <Search size={15} />
            <span>Search any module, Tally voucher, GST, Payroll, Gate Pass…</span>
            <kbd>Ctrl K</kbd>
          </button>

          <div className="top-actions">
            <span className="tag">{user.role.replaceAll('_', ' ')}</span>
            <button
              type="button"
              className="iconbtn"
              title="Notifications"
              onClick={async () => {
                const n = await request('/notifications').catch(() => ({ items: inbox }));
                setInbox(n.items || []);
                setInboxOpen((v) => !v);
              }}
            >
              <Bell size={18} />
              {unread > 0 && <span className="notification-count">{unread}</span>}
            </button>
            <button
              type="button"
              className="iconbtn"
              title="Refresh workspace"
              onClick={async () => {
                await load();
                await refreshInbox();
                const me = await request('/auth/me');
                setUser(me.user);
              }}
            >
              <RefreshCw size={18} />
            </button>
          </div>
        </header>

        {inboxOpen && (
          <section className="notification-panel">
            <h3>Workflow inbox · {unread} unread</h3>
            {inbox.length === 0 ? (
              <p>No notifications yet.</p>
            ) : (
              inbox.map((n) => (
                <div className={'notification-item ' + (!n.readAt ? 'unread' : '')} key={n._id}>
                  <strong>{n.title}</strong>
                  <p>{n.message}</p>
                  {n.stock && <p className="sp-stock-note">{n.stock.name} · Current stock: {n.stock.available} {n.stock.unit}</p>}
                  <small>{date(n.createdAt)}</small>
                  <div>
                    <button className="small" onClick={() => { setPage(notificationPage(n)); setInboxOpen(false); }}>Open module</button>
                    {!n.readAt && <button className="small" onClick={() => markRead(n)}>Mark read</button>}
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {popup && (
          <div className="workflow-backdrop">
            <section className="workflow-dialog">
              <Bell size={30} />
              <h2>{popup.title}</h2>
              <p>{popup.message}</p>
              <small>{date(popup.createdAt)}</small>
              <div className="workflow-actions">
                <button className="primary" onClick={async () => { setPage(notificationPage(popup)); await markRead(popup); }}>Acknowledge &amp; open</button>
                <button className="small" onClick={() => markRead(popup)}>Dismiss</button>
              </div>
            </section>
          </div>
        )}

        {error && <div className="error banner" onClick={() => setError('')}>{error} <span>×</span></div>}

        {page === 'Dashboard' && (
          <>
            <div className="welcome">
              <div>
                <span className="eyebrow" style={{ color: '#93c5fd' }}>MANUFACTURING ERP COMMAND CENTER</span>
                <h2>Welcome back, {user.name.split(' ')[0]}.</h2>
                <p>Use the categorized sidebar, pinned modules below, or press <b>Ctrl+K</b> to jump directly to any Finance, HR, Production, Quality, or Store module.</p>
              </div>
              <button type="button" className="welcome-cta" onClick={() => setCmdOpen(true)}>
                <Search size={16} /> Quick Find Module
              </button>
            </div>

            <div className="metrics">
              <div className="metric"><span>Active Products</span><strong className="num">{dashboard.products ?? 0}</strong><small>Catalog SKUs</small></div>
              <div className="metric"><span>Warehouses</span><strong className="num">{dashboard.warehouses ?? 0}</strong><small>Storage plants</small></div>
              <div className="metric"><span>Units in Stock</span><strong className="num">{dashboard.totalUnits ?? 0}</strong><small>Whole units on hand</small></div>
              <div className="metric"><span>Open Purchase Orders</span><strong className="num">{dashboard.openOrders ?? 0}</strong><small>Awaiting receipt</small></div>
            </div>

            {pinnedModules.length > 0 && (
              <section className="panel">
                <div className="section-heading" style={{ marginBottom: 14 }}>
                  <h3><Star size={16} /> Pinned Quick-Access Modules</h3>
                  <span className="muted">Click ☆ on any card below to pin/unpin</span>
                </div>
                <div className="hub-grid">
                  {pinnedModules.map((m) => {
                    const Icon = m.icon;
                    return (
                      <div key={m.id} className="hub-card" onClick={() => openModule(m)} role="button" tabIndex={0}>
                        <div className="hub-card-top">
                          <span className="hub-icon"><Icon size={20} /></span>
                          <button type="button" className="pin-btn pinned" title="Unpin" onClick={(e) => togglePin(m.id, e)}><Star size={14} fill="currentColor" /></button>
                        </div>
                        <strong>{m.label}</strong>
                        <small>{m.desc}</small>
                        <span className="hub-badge">{m.group}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="panel">
              <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
                <h3>All ERP Modules by Department</h3>
                <div className="tool-tabs" style={{ marginTop: 0 }}>
                  {['All', ...DOMAIN_GROUPS.filter((g) => g.id !== 'Overview').map((g) => g.id)].map((d) => (
                    <button key={d} type="button" className={hubDomain === d ? 'active' : ''} onClick={() => setHubDomain(d)}>{d}</button>
                  ))}
                </div>
              </div>
              <div className="hub-grid">
                {visibleModules
                  .filter((m) => m.id !== 'Dashboard' && (hubDomain === 'All' || m.group === hubDomain))
                  .map((m) => {
                    const Icon = m.icon;
                    const isPinned = pinnedIds.includes(m.id);
                    return (
                      <div key={m.id} className="hub-card" onClick={() => openModule(m)} role="button" tabIndex={0}>
                        <div className="hub-card-top">
                          <span className="hub-icon"><Icon size={20} /></span>
                          <button type="button" className={`pin-btn ${isPinned ? 'pinned' : ''}`} title="Pin module" onClick={(e) => togglePin(m.id, e)}>
                            <Star size={14} fill={isPinned ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                        <strong>{m.label}</strong>
                        <small>{m.desc}</small>
                        <span className="hub-badge">{m.group}</span>
                      </div>
                    );
                  })}
              </div>
            </section>

            <div className="columns">
              <section className="panel">
                <h3><AlertTriangle size={18} /> Low stock alerts</h3>
                {dashboard.lowStock?.length ? (
                  <div className="tablewrap"><table><thead><tr><th>Product</th><th>Warehouse</th><th>On hand</th><th>Threshold</th></tr></thead><tbody>{dashboard.lowStock.map((x) => <tr key={x._id}><td>{x.productId?.name}</td><td>{x.warehouseId?.name}</td><td><span className="danger">{x.quantity}</span></td><td>{x.productId?.reorderPoint}</td></tr>)}</tbody></table></div>
                ) : (
                  <p className="muted">No low-stock alerts in stocked warehouse locations.</p>
                )}
              </section>
              <section className="panel">
                <h3>Recent inventory activity</h3>
                {dashboard.recentMovements?.length ? (
                  dashboard.recentMovements.map((x) => (
                    <div className="activity" key={x._id}><span className="activity-dot" /><div><b>{x.productId?.name || 'Product'}</b><small>{x.type.replaceAll('_', ' ')} · {date(x.createdAt)}</small></div><strong className={x.delta < 0 ? 'danger' : 'positive'}>{x.delta > 0 ? '+' : ''}{x.delta}</strong></div>
                  ))
                ) : (
                  <p className="muted">Stock movements will appear here.</p>
                )}
              </section>
            </div>
          </>
        )}

        {page === 'Finance & Tally' && (
          <FinanceSuite activeTab={financeTab} onTabChange={setFinanceTab} request={request} products={products} />
        )}

        {page === 'HR & Admin' && (
          <HRAdminSuite activeTab={hrTab} onTabChange={setHrTab} request={request} />
        )}

        {fields[page] && (
          <>
            {canCreateBasic && (
              <Form title={'Add ' + page.slice(0, -1).toLowerCase()} onSubmit={createBasic}>
                {fields[page].map(([key, label, type]) => (
                  <label key={key}>{label}<input name={key} type={type || 'text'} min={type === 'number' ? 0 : undefined} defaultValue={key === 'reorderPoint' ? 10 : undefined} required={key !== 'location' && key !== 'email' && key !== 'phone'} /></label>
                ))}
                {page === 'Products' && (
                  <>
                    <label>Item category<SearchSelect request={request} name="category">{Object.entries(itemCategories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SearchSelect></label>
                    <label>Stock unit<SearchSelect request={request} name="unit">{['pcs', 'kg', 'box', 'meter'].map((u) => <option key={u}>{u}</option>)}</SearchSelect></label>
                    <label>Specification / description<input name="description" maxLength={500} /></label>
                  </>
                )}
              </Form>
            )}
            <section className="panel">
              <h3>{page} <span className="count">{data[page.toLowerCase()]?.total || 0}</span></h3>
              <div className="tablewrap">
                <table>
                  <thead><tr>{(page === 'Products' ? ['Name', 'SKU', 'Category', 'Specification', 'Unit', 'Reorder', 'Status'] : page === 'Warehouses' ? ['Name', 'Code', 'Location'] : ['Name', 'Email', 'Phone']).map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>{(data[page.toLowerCase()]?.items || []).map((x) => <tr key={x._id}>{(page === 'Products' ? [x.name, x.sku, itemCategories[x.category] || 'Unclassified', x.description, x.unit, x.reorderPoint, x.active ? 'Active' : 'Inactive'] : page === 'Warehouses' ? [x.name, x.code, x.location] : [x.name, x.email, x.phone]).map((v, i) => <td key={i}>{v ?? '—'}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {page === 'Inventory' && (
          <>
            {canEdit && <Form title="Adjust inventory" onSubmit={adjust}><label>Product<SearchSelect request={request} required name="productId">{select(products)}</SearchSelect></label><label>Warehouse<SearchSelect request={request} required name="warehouseId">{select(warehouses)}</SearchSelect></label><label>Change in quantity (+ or −)<input required name="delta" type="number" step="1" placeholder="e.g. 20 or -3" /></label><label>Reason<input required name="reason" placeholder="Opening stock / correction" /></label></Form>}
            <section className="panel"><h3>Stock balances</h3><div className="tablewrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Warehouse</th><th>On hand</th><th>Reorder point</th></tr></thead><tbody>{stock.map((x) => <tr key={x._id}><td>{x.productId?.name}</td><td>{x.productId?.sku}</td><td>{x.warehouseId?.name}</td><td className={x.quantity <= x.productId?.reorderPoint ? 'danger' : ''}>{x.quantity}</td><td>{x.productId?.reorderPoint}</td></tr>)}</tbody></table></div></section>
          </>
        )}

        {page === 'Transfers' && (
          <>
            {canEdit && <Form title="Transfer between warehouses" onSubmit={transfer}><label>Product<SearchSelect request={request} required name="productId">{select(products)}</SearchSelect></label><label>From warehouse<SearchSelect request={request} required name="fromWarehouseId">{select(warehouses)}</SearchSelect></label><label>To warehouse<SearchSelect request={request} required name="toWarehouseId">{select(warehouses)}</SearchSelect></label><label>Quantity<input required type="number" min="1" name="quantity" /></label></Form>}
            <section className="panel"><h3>How transfers work</h3><p className="muted">Both warehouse balances and audit ledger entries are updated in a single database transaction.</p></section>
          </>
        )}

        {page === 'Receiving' && (
          <>
            <section className="panel"><h3>Goods receiving</h3><p className="muted">Receive purchase order lines partially or fully.</p></section>
            {orders.filter((po) => ['ordered', 'partial'].includes(po.status)).map((po) => <ReceivingForm key={po._id} po={po} products={products} busy={busy} submit={submit} />)}
          </>
        )}

        {page === 'Purchase Orders' && (
          <>
            {canEdit && <Form title="Create purchase order" onSubmit={newOrder}><label>Supplier<SearchSelect request={request} required name="supplierId">{select(suppliers)}</SearchSelect></label><label>Receiving warehouse<SearchSelect request={request} required name="warehouseId">{select(warehouses)}</SearchSelect></label><label>Product<SearchSelect request={request} required name="productId">{select(products)}</SearchSelect></label><label>Quantity<input required name="quantity" type="number" min="1" /></label><label>Unit cost (₹)<input required name="unitCost" type="number" min="0" step="0.01" /></label></Form>}
            <section className="panel"><h3>Purchase orders</h3><div className="tablewrap"><table><thead><tr><th>Order</th><th>Status</th><th>Items</th><th>Value</th><th>Created</th><th>Action</th></tr></thead><tbody>{orders.map((po) => <tr key={po._id}><td className="mono">{po._id.slice(-8).toUpperCase()}</td><td><span className="pill">{po.status}</span></td><td>{po.lines.length}</td><td>{money(po.lines.reduce((n, l) => n + l.quantity * l.unitCost, 0))}</td><td>{date(po.createdAt)}</td><td>{canEdit && po.status === 'draft' ? <button className="small" onClick={() => submit('/purchase-orders/' + po._id + '/status', { status: 'ordered' }, 'PATCH')}>Submit order</button> : canEdit && ['ordered', 'partial'].includes(po.status) ? <button className="small" onClick={() => receive(po)}>Receive remaining</button> : '—'}</td></tr>)}</tbody></table></div></section>
          </>
        )}

        {page === 'Company' && (
          <section className="panel"><h3>Company identity</h3><p><b>{data.company?.company?.name}</b></p><p className="muted">{data.company?.company?.address}</p><p>Joining code: <strong className="mono">{['owner', 'admin'].includes(user.role) ? data.company?.company?.companyCode : 'Available from your company owner'}</strong></p></section>
        )}

        {page === 'Settings' && ownerAdmin && (
          <section className="panel"><h3>Employee creation permissions</h3><div className="tablewrap"><table><thead><tr><th>Employee</th><th>Role</th><th>Create product / item</th><th>Create supplier</th></tr></thead><tbody>{(data.team?.items || []).map((u) => <tr key={u._id}><td>{u.name}</td><td>{u.role}</td>{['canCreateProduct', 'canCreateSupplier'].map((k) => <td key={k}><input className="permission-switch" type="checkbox" checked={['owner', 'admin'].includes(u.role) || u.permissions?.[k] === true} disabled={busy || ['owner', 'admin'].includes(u.role)} onChange={(e) => submit('/team/' + u._id + '/permissions', { canCreateProduct: u.permissions?.canCreateProduct === true, canCreateSupplier: u.permissions?.canCreateSupplier === true, [k]: e.target.checked }, 'PATCH')} /></td>)}</tr>)}</tbody></table></div></section>
        )}

        {page === 'Team' && (
          <section className="panel">
            <h3>Team permissions</h3>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Name</th><th>Email</th><th>Current role</th><th>Requested role</th><th>Action</th></tr></thead>
                <tbody>
                  {(data.team?.items || []).map((u) => (
                    <tr key={u._id}>
                      <td>{u.name}</td>
                      <td>{u.email}</td>
                      <td>{u.role}</td>
                      <td>{u.requestedRole || '—'}</td>
                      <td>
                        {['owner', 'admin'].includes(user.role) && u.role !== 'owner' ? (
                          <SearchSelect request={request} defaultValue={u.role} onChange={async (e) => { await submit('/team/' + u._id + '/role', { role: e.target.value }, 'PATCH'); await load(); }}>
                            {['viewer', 'admin', 'finance_manager', 'accountant', 'hr_manager', 'hr_executive', 'quality_manager', 'qc_inspector', 'production_user', 'store_user'].map((r) => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </SearchSelect>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {['Job Work Orders', 'Material Inwards', 'Material Outwards'].includes(page) && <JobWorkPage key={page} page={page} data={data} user={user} busy={busy} submit={submit} request={request} setError={setError} />}
        {page === 'Inspections' && <SerialInspectionPage data={data} user={user} busy={busy} submit={submit} request={request} />}
        {page === 'Product Master' && <ProductMasterPage data={data} user={user} busy={busy} submit={submit} request={request} />}
        {page === 'Setup Operations' && <SetupOperationsPage data={data} user={user} busy={busy} submit={submit} request={request} />}
        {['Material Requisitions', 'Material Indents', 'Material Issues', 'Manufacturing BOM', 'Work Orders', 'Procurement Planning', 'Job Work Scrap'].includes(page) && <PlanningPage page={page} data={data} user={user} submit={submit} request={request} busy={busy} setError={setError} />}
        {page === 'Toolroom' && <ToolroomPage data={data} user={user} busy={busy} submit={submit} request={request} />}
        {['Customers', 'Machines', 'Operators', 'Material Lots', 'Drawings', 'Sales Orders', 'Production Batches', 'Production Records', 'Dispatches'].includes(page) && <ManufacturingPage key={page} page={page} data={data} user={user} busy={busy} submit={submit} request={request} setError={setError} />}
        {page === 'Movements' && (
          <section className="panel"><h3>Inventory audit ledger</h3><div className="tablewrap"><table><thead><tr><th>Date</th><th>Product</th><th>Warehouse</th><th>Type</th><th>Change</th><th>Balance</th><th>Reference</th></tr></thead><tbody>{movements.map((m) => <tr key={m._id}><td>{date(m.createdAt)}</td><td>{m.productId?.name}</td><td>{m.warehouseId?.name}</td><td>{m.type.replaceAll('_', ' ')}</td><td className={m.delta < 0 ? 'danger' : 'positive'}>{m.delta > 0 ? '+' : ''}{m.delta}</td><td>{m.balance}</td><td>{m.reference}</td></tr>)}</tbody></table></div></section>
        )}

        <footer>StockPilot Manufacturing ERP · Tally Accounting, HR &amp; Payroll, Production &amp; Inventory</footer>
      </main>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} modules={visibleModules} onSelect={openModule} />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
