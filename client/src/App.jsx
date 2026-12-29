import React, { Suspense, useEffect, useMemo, useState } from 'react';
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
  Pencil,
  Trash2,
  Snowflake,
  Moon,
  Sun,
  LayoutGrid,
  Home,
  IndianRupee,
  Users,
  ShoppingCart,
  Factory,
  ShieldCheck,
  Wrench,
  Settings as SettingsIcon,
} from 'lucide-react';
import StockPilotMark from './components/intro/StockPilotMark.tsx';
import { ModuleBanner, StockPilotLimeMark } from './components/RedesignArt.jsx';
import AppLauncher from './components/AppLauncher.jsx';
import NewRecordDrawer from './components/NewRecordDrawer.jsx';
import './style.css';
import './redesign.css';
import { apiRequest as request } from './lib/api.js';
import { DOMAIN_GROUPS, FEATURE_META, MODULES, ROLE_LABELS, isModuleVisible } from './config/navigation.js';
import { getCategoryMap, getCategoryLabel, getStockUnits } from './lib/catalogOptions.js';
import SearchSelect from './components/SearchSelect.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import ExportBar from './components/ExportBar.jsx';
import EditRecordModal from './components/EditRecordModal.jsx';
import AmbientSnow from './components/AmbientSnow.jsx';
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

const FinanceSuite = React.lazy(() => import('./pages/FinanceSuite.jsx'));
const HRAdminSuite = React.lazy(() => import('./pages/HRAdminSuite.jsx'));
const WorkerPortal = React.lazy(() => import('./pages/WorkerPortal.jsx'));
const DashboardHub = React.lazy(() => import('./pages/DashboardHub.jsx'));
const DocumentImportPage = React.lazy(() => import('./pages/DocumentImportPage.jsx'));
const PartTraceabilityPage = React.lazy(() => import('./pages/PartTraceabilityPage.jsx'));
const LandingPage = React.lazy(() => import('./pages/LandingPage.jsx'));
const DemoGuidePage = React.lazy(() => import('./pages/DemoGuidePage.jsx'));
const ProductionV2Page = React.lazy(() => import('./features/production-v2/ProductionV2Page.jsx'));
const QualityV2Page = React.lazy(() => import('./features/quality-v2/QualityV2Page.jsx'));
const MaintenanceV2Page = React.lazy(() => import('./features/maintenance-v2/MaintenanceV2Page.jsx'));
const ToolroomV2Page = React.lazy(() => import('./features/toolroom-v2/ToolroomV2Page.jsx'));
const StoresV2Page = React.lazy(() => import('./features/stores-v2/StoresV2Page.jsx'));
const FinanceV2Page = React.lazy(() => import('./features/finance-v2/FinanceV2Page.jsx'));
const HRV2Page = React.lazy(() => import('./features/hr-v2/HRV2Page.jsx'));
const OwnerV2Page = React.lazy(() => import('./features/owner-v2/OwnerV2Page.jsx'));
const FactoryIntelligence = React.lazy(() => import('./features/ai-assistant/FactoryIntelligence.jsx'));

const PAGE_ENDPOINTS = {
  Products: ['products'],
  Warehouses: ['warehouses'],
  Suppliers: ['suppliers'],
  Inventory: ['products', 'warehouses', 'stock'],
  Transfers: ['products', 'warehouses'],
  'Purchase Orders': ['suppliers', 'warehouses', 'products', 'purchase-orders'],
  Receiving: ['products', 'purchase-orders', 'goods-receipts'],
  Movements: ['movements'],
  Customers: ['customers'],
  'Sales Orders': ['customers', 'products', 'salesorders/fulfillment', 'salesorders'],
  'Job Work Orders': ['customers', 'products', 'jobworkorders/fulfillment', 'jobworkorders'],
  'Material Inwards': ['jobworkorders', 'jobworkmovements'],
  'Material Outwards': ['jobworkorders', 'jobworkmovements'],
  'Production Batches': ['productionbatches', 'salesorders', 'jobworkorders', 'products', 'drawings', 'materiallots', 'processroutings'],
  'Production Records': ['productionrecords', 'productionbatches', 'processroutings', 'machines', 'operators', 'products'],
  'Setup Operations': ['productionbatches', 'processroutings', 'dispatch-readiness'],
  Machines: ['machines'],
  Operators: ['operators'],
  Drawings: ['drawings', 'products'],
  'Material Lots': ['materiallots', 'suppliers', 'salesorders', 'jobworkorders'],
  Inspections: ['inspections', 'productionbatches', 'qctemplates', 'processroutings'],
  Dispatches: ['dispatches', 'salesorders', 'productionbatches', 'dispatch-readiness', 'products', 'customers'],
  'Product Master': ['products', 'machines', 'processroutings', 'qctemplates'],
  Toolroom: ['toolitems', 'toolbalances', 'toolmovements', 'toolregrinds', 'machines', 'operators', 'suppliers', 'products', 'stock'],
  'Manufacturing BOM': ['manufacturingboms', 'products', 'suppliers', 'machines'],
  'Material Requisitions': ['materialrequisitions', 'products', 'suppliers'],
  'Material Indents': ['materialindents', 'materialrequisitions', 'products', 'suppliers', 'warehouses'],
  'Material Issues': ['materialissues', 'materialrequisitions', 'products', 'warehouses', 'employees/options', 'machines', 'operators'],
  'Work Orders': ['manufacturingworkorders', 'salesorders', 'jobworkorders', 'products', 'manufacturingboms', 'processroutings', 'productionbatches'],
  'Procurement Planning': ['procurement/requirements', 'products'],
  'Job Work Scrap': ['jobworkscrap', 'jobworkorders', 'productionbatches'],
  'Part Traceability': ['productionbatches', 'materiallots'],
  Team: ['team'],
  Settings: ['team'],
};

const money = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n || 0);
const date = (s) => (s ? new Date(s).toLocaleString() : '—');

function buildRouteHash(pageName, fTab = 'gateway', hTab = 'overview') {
  if (!pageName || pageName === 'Dashboard') return '#/';
  if (pageName === 'Finance & Tally') return `#/finance/${encodeURIComponent(fTab || 'gateway')}`;
  if (pageName === 'HR & Admin') return `#/hr/${encodeURIComponent(hTab || 'overview')}`;
  return `#/module/${encodeURIComponent(pageName)}`;
}

function parseRouteHash(hashStr = window.location.hash) {
  const clean = String(hashStr || '').replace(/^#\/?/, '');
  if (!clean) return { page: 'Dashboard', financeTab: 'gateway', hrTab: 'overview', traceCode: '' };
  const [prefix, arg] = clean.split('/');
  if (prefix === 'finance') return { page: 'Finance & Tally', financeTab: decodeURIComponent(arg || 'gateway'), hrTab: 'overview', traceCode: '' };
  if (prefix === 'hr') return { page: 'HR & Admin', financeTab: 'gateway', hrTab: decodeURIComponent(arg || 'overview'), traceCode: '' };
  if (prefix === 'trace' && arg) return { page: 'Part Traceability', financeTab: 'gateway', hrTab: 'overview', traceCode: decodeURIComponent(arg) };
  if (prefix === 'module' && arg) return { page: decodeURIComponent(arg), financeTab: 'gateway', hrTab: 'overview', traceCode: '' };
  return { page: 'Dashboard', financeTab: 'gateway', hrTab: 'overview', traceCode: '' };
}

export default function App() {
  const initialRoute = parseRouteHash();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(initialRoute.page);
  const [financeTab, setFinanceTab] = useState(initialRoute.financeTab);
  const [hrTab, setHrTab] = useState(initialRoute.hrTab);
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
  const [isDemo, setIsDemo] = useState(() => new URLSearchParams(window.location.search).has('demo'));
  const [demoReq, setDemoReq] = useState(null);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [prodCat, setProdCat] = useState('manufactured');
  const [addingUnit, setAddingUnit] = useState(false);
  const [newUnitInput, setNewUnitInput] = useState('');
  const [prodUnit, setProdUnit] = useState('pcs');
  const [basicEdit, setBasicEdit] = useState(null);
  const [poEdit, setPoEdit] = useState(null);
  const [snowOn, setSnowOn] = useState(() => {
    try {
      const saved = localStorage.getItem('sp_ambient_snow');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('sp_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [sideMini, setSideMini] = useState(() => {
    try {
      const saved = localStorage.getItem('sp_side_mini');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [drawerCloseSeq, setDrawerCloseSeq] = useState(0);
  const [traceCode, setTraceCode] = useState(initialRoute.traceCode || '');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try { localStorage.setItem('sp_theme', darkMode ? 'dark' : 'light'); } catch {}
  }, [darkMode]);

  const activeRequest = isDemo && demoReq ? demoReq : request;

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
      const result = await activeRequest('/notifications');
      setInbox(result.items || []);
      if (showPopup) {
        const unseen = (result.items || []).filter((x) => !x.readAt);
        if (unseen.length) setPopup(unseen[0]);
      }
    } catch (e) {
      console.warn('Notification refresh:', e.message);
    }
  };

  const loadPageData = async (targetPage = page, force = false) => {
    const eps = PAGE_ENDPOINTS[targetPage] || [];
    const list = force ? eps : eps.filter((ep) => data[ep] === undefined);
    if (!list.length) return;
    const results = await Promise.all(
      list.map((ep) => activeRequest('/' + ep).then((v) => [ep, v]).catch(() => [ep, { items: [] }])),
    );
    setData((prev) => ({ ...prev, ...Object.fromEntries(results) }));
  };

  const load = async (activeUser = user, targetPage = page) => {
    try {
      if (activeUser?.role === 'worker') {
        const companyRes = await activeRequest('/company').catch(() => ({}));
        setData((prev) => ({ ...prev, company: companyRes }));
        return;
      }
      const [bootPayload] = await Promise.all([
        activeRequest('/bootstrap?scope=core'),
        loadPageData(targetPage, true),
      ]);
      setData((prev) => ({ ...prev, ...bootPayload }));
    } catch (e) {
      setError(e.message);
    }
  };

  async function enterDemo(startPage = 'Demo Guide') {
    setLoading(true);
    setError('');
    try {
      const { createDemoRequest } = await import('./demo/demoRouter.js');
      const dReq = createDemoRequest((msg) => setError(msg));
      setDemoReq(() => dReq);
      setIsDemo(true);
      const [me, bootPayload, n, dashErp] = await Promise.all([
        dReq('/auth/me'),
        dReq('/bootstrap?scope=core'),
        dReq('/notifications'),
        dReq('/dashboard/erp'),
      ]);
      setUser({ ...me.user, isDemo: true });
      setData({ ...bootPayload, 'dashboard/erp': dashErp });
      setInbox(n.items || []);
      setPopup(null);
      setPage(startPage);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('demo', '1');
        window.history.replaceState({ spNav: true, page: startPage, financeTab: 'gateway', hrTab: 'overview' }, '', url.toString());
      } catch {}
    } finally {
      setLoading(false);
    }
  }

  function exitDemo(nextAuthMode = null) {
    setIsDemo(false);
    setDemoReq(null);
    setUser(null);
    setData({});
    setInbox([]);
    setPopup(null);
    setError('');
    setPage('Dashboard');
    try {
      const target = nextAuthMode ? '/?auth=1' : '/';
      window.history.replaceState({}, '', target);
    } catch {}
    if (nextAuthMode) setMode(nextAuthMode);
  }

  useEffect(() => {
    if (isDemo) {
      enterDemo('Demo Guide');
      return;
    }

    try {
      const snap = sessionStorage.getItem('sp_core_snap');
      if (snap) {
        const parsed = JSON.parse(snap);
        if (parsed.user) setUser(parsed.user);
        if (parsed.company) setData((prev) => ({ ...prev, company: parsed.company }));
      }
    } catch {}

    request('/auth/me')
      .then(async (r) => {
        setUser(r.user);
        const [bootPayload, n] = await Promise.all([
          request(r.user.role === 'worker' ? '/company' : '/bootstrap?scope=core'),
          request('/notifications').catch(() => ({ items: [] })),
        ]);
        const nextComp = r.user.role === 'worker' ? { company: bootPayload } : bootPayload;
        setData((prev) => ({ ...prev, ...nextComp }));
        try {
          sessionStorage.setItem('sp_core_snap', JSON.stringify({ user: r.user, company: nextComp.company }));
        } catch {}
        setInbox(n.items || []);
        setPopup((n.items || []).find((x) => !x.readAt) || null);
      })
      .catch(() => {
        try { sessionStorage.removeItem('sp_core_snap'); } catch {}
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    const onEntityCreated = (ev) => {
      const { entityType, doc } = ev.detail || {};
      const keyMap = {
        product: 'products',
        customer: 'customers',
        supplier: 'suppliers',
        warehouse: 'warehouses',
        machine: 'machines',
        operator: 'operators',
        tool: 'toolitems',
      };
      const k = keyMap[entityType];
      if (k && doc?._id) {
        setData((prev) => ({
          ...prev,
          [k]: {
            ...(prev[k] || {}),
            items: [doc, ...(prev[k]?.items || []).filter((x) => String(x._id) !== String(doc._id))],
            total: ((prev[k]?.total || 0) + 1),
          },
        }));
      }
    };
    const onCompanyUpdated = (ev) => {
      if (ev.detail) {
        setData((prev) => ({ ...prev, company: { company: ev.detail } }));
      }
    };
    window.addEventListener('sp-entity-created', onEntityCreated);
    window.addEventListener('sp-company-updated', onCompanyUpdated);
    return () => {
      window.removeEventListener('sp-entity-created', onEntityCreated);
      window.removeEventListener('sp-company-updated', onCompanyUpdated);
    };
  }, [user]);

  async function submit(path, body, method = 'POST') {
    setBusy(true);
    setError('');
    try {
      const res = await activeRequest(path, method, body);
      const cleanPath = path.replace(/^\//, '').split('?')[0];
      const parts = cleanPath.split('/');
      const rootKey = parts[0];
      const targetId = parts[1];
      const created = res?.purchaseOrder || (res?._id ? res : null);

      // Instant optimistic/confirmed local state updates (<10ms perceived latency)
      if (method === 'POST' && created && !path.includes('/receive') && !path.includes('/adjust') && !path.includes('/transfer')) {
        setData((prev) => {
          const cur = prev[rootKey];
          if (!cur?.items) return prev;
          return {
            ...prev,
            [rootKey]: { ...cur, items: [created, ...cur.items.filter((x) => String(x._id) !== String(created._id))], total: (cur.total || cur.items.length) + 1 },
          };
        });
      } else if (method === 'PATCH' && targetId && created) {
        setData((prev) => {
          const cur = prev[rootKey];
          if (!cur?.items) return prev;
          return {
            ...prev,
            [rootKey]: { ...cur, items: cur.items.map((x) => (String(x._id) === String(targetId) ? { ...x, ...created } : x)) },
          };
        });
      } else if (method === 'DELETE' && targetId) {
        setData((prev) => {
          const cur = prev[rootKey];
          if (!cur?.items) return prev;
          return {
            ...prev,
            [rootKey]: { ...cur, items: cur.items.filter((x) => String(x._id) !== String(targetId)), total: Math.max(0, (cur.total || cur.items.length) - 1) },
          };
        });
      }
      if (path === '/company/features' && res?.company) {
        setData((prev) => ({ ...prev, company: { company: res.company } }));
      }

      // Refresh ONLY affected endpoints (not all 8 page endpoints!)
      const affected = new Set([rootKey]);
      if (path.includes('/receive')) { affected.add('purchase-orders'); affected.add('goods-receipts'); affected.add('stock'); }
      if (rootKey === 'goods-receipts') { affected.add('purchase-orders'); affected.add('stock'); }
      if (rootKey === 'salesorders' || rootKey === 'dispatches') affected.add('salesorders/fulfillment');
      if (rootKey === 'jobworkorders' || rootKey === 'jobworkmovements') affected.add('jobworkorders/fulfillment');
      if (rootKey === 'productionrecords') affected.add('productionbatches');
      if (rootKey === 'materialissues') { affected.add('materialrequisitions'); affected.add('stock'); }
      if (rootKey === 'stock') { affected.add('stock'); affected.add('movements'); }
      if (rootKey === 'team') affected.add('team');

      const pageEps = PAGE_ENDPOINTS[page] || [];
      const toRefresh = pageEps.filter((ep) => affected.has(ep));
      if (toRefresh.length) {
        void Promise.all(
          toRefresh.map((ep) => activeRequest('/' + ep).then((v) => [ep, v]).catch(() => null)),
        ).then((pairs) => {
          const updates = Object.fromEntries(pairs.filter(Boolean));
          if (Object.keys(updates).length) setData((prev) => ({ ...prev, ...updates }));
        });
      }
      if (method === 'POST') {
        void refreshInbox();
        setDrawerCloseSeq((n) => n + 1);
      }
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
        await load(r.user);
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

  const featureFlags = data.company?.company?.featureFlags || {};
  const visibleModules = useMemo(() => MODULES.filter((m) => isModuleVisible(m, user, featureFlags)), [user, featureFlags]);

  // Strict route guard: never allow a user onto a module not permitted for their role or disabled in Settings.
  useEffect(() => {
    if (!user || user.role === 'worker') return;
    if (page !== 'Dashboard' && !visibleModules.some((m) => m.page === page)) {
      setPage('Dashboard');
    }
  }, [user, page, visibleModules]);

  // On-demand lazy fetch for only the active page's endpoints.
  useEffect(() => {
    if (!user || user.role === 'worker') return;
    if (page === 'Dashboard' && ['owner', 'admin', 'store_manager', 'store_supervisor', 'store_user'].includes(user.role)) {
      activeRequest('/dashboard').then((res) => setData((prev) => ({ ...prev, dashboard: res }))).catch(() => {});
    }
    void loadPageData(page, false);
  }, [user, page]);

  // SPA History API: keeps browser Back / mobile Back-Swipe inside StockPilot instead of closing the app.
  useEffect(() => {
    if (!user || user.role === 'worker') return;
    if (!window.history.state?.spNav) {
      const cur = parseRouteHash();
      window.history.replaceState({ spNav: true, page: 'Dashboard', financeTab: 'gateway', hrTab: 'overview' }, '', '#/');
      if (cur.page !== 'Dashboard') {
        window.history.pushState({ spNav: true, ...cur }, '', buildRouteHash(cur.page, cur.financeTab, cur.hrTab));
      }
    }
    const onPopState = (ev) => {
      const st = ev.state?.spNav ? ev.state : parseRouteHash();
      setPage(st.page || 'Dashboard');
      if (st.financeTab) setFinanceTab(st.financeTab);
      if (st.hrTab) setHrTab(st.hrTab);
      setError('');
      setMobileMenu(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user]);

  function pushRoute(nextPage, nextFinTab = financeTab, nextHrTab = hrTab) {
    const hash = buildRouteHash(nextPage, nextFinTab, nextHrTab);
    if (window.location.hash !== hash) {
      window.history.pushState(
        { spNav: true, page: nextPage, financeTab: nextFinTab, hrTab: nextHrTab },
        '',
        hash,
      );
    }
  }

  function openModule(mod) {
    if (!visibleModules.some((m) => m.page === mod.page)) return;
    const nextFin = mod.page === 'Finance & Tally' && mod.subTab ? mod.subTab : financeTab;
    const nextHr = mod.page === 'HR & Admin' && mod.subTab ? mod.subTab : hrTab;
    setPage(mod.page);
    if (mod.page === 'Finance & Tally' && mod.subTab) setFinanceTab(mod.subTab);
    if (mod.page === 'HR & Admin' && mod.subTab) setHrTab(mod.subTab);
    if (mod.traceCode !== undefined) setTraceCode(mod.traceCode);
    pushRoute(mod.page, nextFin, nextHr);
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
      <Suspense fallback={<div className="lp-root"><div className="lp-intro-overlay"><div className="lp-intro-center"><h2>Loading StockPilot…</h2></div></div></div>}>
        <LandingPage
          mode={mode}
          setMode={setMode}
          authSubmit={authSubmit}
          busy={busy}
          error={error}
          setError={setError}
          notice={notice}
          setNotice={setNotice}
          onEnterDemo={() => enterDemo('Demo Guide')}
        />
      </Suspense>
    );
  }

  const ownerAdmin = ['owner', 'admin'].includes(user.role);

  // Workers / Labourers / Machine Operators see ONLY their dedicated self-service portal.
  if (user.role === 'worker') {
    return (
      <div className="erp-shell" style={{ display: 'block' }}>
        <main className="erp-main" style={{ margin: '0 auto', maxWidth: 1280 }}>
          <header className="erp-topbar">
            <div className="erp-top-left">
              <div className="erp-brand-logo" style={{ color: '#0f172a' }}><Boxes size={22} /> <span>StockPilot · Worker Portal</span></div>
            </div>
            <div className="top-actions">
              <span className="tag">Worker / Operator</span>
              <button
                type="button"
                className="iconbtn"
                title={darkMode ? 'Light mode' : 'Dark mode'}
                aria-label="Toggle dark mode"
                onClick={() => setDarkMode((v) => !v)}
              >
                {darkMode ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              <button
                type="button"
                className="small"
                onClick={async () => {
                  try { await request('/auth/logout', 'POST'); } catch {}
                  setUser(null);
                  setData({});
                  setPage('Dashboard');
                }}
              >
                <LogOut size={15} /> Logout
              </button>
            </div>
          </header>
          <Suspense fallback={<section className="panel"><div className="skeleton" style={{ height: 220 }} /></section>}>
            <WorkerPortal request={request} user={user} company={data.company?.company} />
          </Suspense>
          <Suspense fallback={null}>
            <FactoryIntelligence request={request} user={user} currentPage="Worker Portal" enabled={data.company?.company?.featureFlags?.factoryAI !== false} />
          </Suspense>
          <footer>StockPilot Worker Self-Service Portal</footer>
        </main>
      </div>
    );
  }
  const isStore = ['store_user', 'store_supervisor', 'store_manager'].includes(user.role);
  const notificationPage = (n) => {
    const raw = n.kind === 'requisition' && isStore ? 'Material Issues' : n.targetPage;
    return visibleModules.some((m) => m.page === raw) ? raw : 'Dashboard';
  };
  const unread = inbox.filter((n) => !n.readAt).length;
  async function markRead(n) {
    try {
      await activeRequest('/notifications/' + n._id + '/read', 'PATCH');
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
  const canCreateBasic = page === 'Products' ? ownerAdmin || user.permissions?.canCreateProduct : page === 'Suppliers' ? ownerAdmin || user.permissions?.canCreateSupplier : ownerAdmin || isStore;
  const canEdit = ownerAdmin || isStore;
  const select = (items, label = 'Select') => <><option value="">{label}</option>{items.map((x) => <option key={x._id} value={x._id}>{x.name}{x.sku ? ' · ' + x.sku : ''}</option>)}</>;
  const fields = { Products: [['name', 'Product name'], ['sku', 'SKU'], ['reorderPoint', 'Reorder point', 'number']], Warehouses: [['name', 'Warehouse name'], ['code', 'Warehouse code'], ['location', 'Location']], Suppliers: [['name', 'Supplier name'], ['gstin', 'GSTIN'], ['state', 'State'], ['email', 'Email', 'email'], ['phone', 'Phone']] };

  async function createBasic(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    if (page === 'Products') {
      raw.reorderPoint = Number(raw.reorderPoint ?? 10);
      raw.category = prodCat || raw.category || 'manufactured';
      raw.unit = prodUnit || raw.unit || 'pcs';
    }
    if (await submit('/' + page.toLowerCase(), raw)) form.reset();
  }

  async function addCustomCategory() {
    if (!newCatInput.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await activeRequest('/company/categories', 'POST', { label: newCatInput.trim() });
      if (res?.company) setData((prev) => ({ ...prev, company: { company: res.company } }));
      if (res?.category?.key) setProdCat(res.category.key);
      setNewCatInput('');
      setAddingCat(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function addCustomUnit() {
    if (!newUnitInput.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await activeRequest('/company/units', 'POST', { unit: newUnitInput.trim().toLowerCase() });
      if (res?.company) setData((prev) => ({ ...prev, company: { company: res.company } }));
      if (res?.unit) setProdUnit(res.unit);
      setNewUnitInput('');
      setAddingUnit(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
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
    const body = { poNumber: f.poNumber?.trim() || undefined, supplierId: f.supplierId, warehouseId: f.warehouseId, lines: [{ productId: f.productId, quantity: Number(f.quantity), unitCost: Number(f.unitCost) }] };
    if (await submit('/purchase-orders', body)) e.currentTarget.reset();
  }
  async function receive(po) {
    const lines = po.lines.filter((x) => x.received < x.quantity).map((x) => ({ productId: String(x.productId), quantity: x.quantity - x.received }));
    if (lines.length && window.confirm('Receive all remaining items into inventory?')) await submit('/purchase-orders/' + po._id + '/receive', { lines });
  }

  const Form = ({ children, onSubmit, title }) => (
    <form className="sp-drawer-form" onSubmit={onSubmit}>
      <div className="form-grid">{children}</div>
      <button disabled={busy} className="primary" style={{ marginTop: 12, width: '100%' }}>
        <Plus size={16} />{busy ? 'Saving…' : (title || 'Save')}
      </button>
    </form>
  );

  const RAIL_ITEMS = [
    { id: 'apps', label: 'Apps', icon: LayoutGrid, action: () => setLauncherOpen(true) },
    { id: 'home', label: 'Home', icon: Home, group: 'Overview', page: 'Dashboard' },
    { id: 'finance', label: 'Finance', icon: IndianRupee, group: 'Finance & Tally', page: 'Finance & Tally', subTab: 'gateway' },
    { id: 'people', label: 'People', icon: Users, group: 'HR & Admin', page: 'HR & Admin', subTab: 'overview' },
    { id: 'sales', label: 'Sales', icon: ShoppingCart, group: 'Sales & Orders', page: 'Sales Orders' },
    { id: 'factory', label: 'Factory', icon: Factory, group: 'Production & Shopfloor', page: 'Production v2' },
    { id: 'quality', label: 'Quality', icon: ShieldCheck, group: 'Quality & Engineering', page: 'Quality v2' },
    { id: 'store', label: 'Store', icon: Boxes, group: 'Inventory & Store', page: 'Inventory' },
    { id: 'tools', label: 'Tools', icon: Wrench, group: 'Toolroom', page: 'Toolroom' },
    { id: 'admin', label: 'Admin', icon: SettingsIcon, group: 'Administration', page: 'Settings' },
  ].filter((ri) => ri.id === 'apps' || visibleModules.some((m) => m.group === ri.group || m.page === ri.page));

  const sideQuery = sideFilter.trim().toLowerCase();
  const pinnedModules = visibleModules.filter((m) => pinnedIds.includes(m.id));
  const currentMod = visibleModules.find(
    (m) =>
      m.page === page &&
      (m.page === 'Finance & Tally' ? m.subTab === financeTab : m.page === 'HR & Admin' ? m.subTab === hrTab : true),
  );

  return (
    <div className={`erp-shell ${sideMini ? 'mini' : ''}`}>
      <aside className={`erp-sidebar ${mobileMenu ? 'open' : ''}`}>
        <div className="erp-brand">
          <div className="erp-brand-logo">
            <span className="sp-brand-mark"><StockPilotLimeMark size={19} /></span>
            <span className="sp-brand-text">
              <span>StockPilot</span>
              <small>{visibleModules.length} modules</small>
            </span>
          </div>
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
          {sideMini ? (
            <div className="sp-rail">
              {RAIL_ITEMS.map((ri) => {
                const RIcon = ri.icon;
                const isActive = ri.group && currentMod?.group === ri.group;
                return (
                  <button
                    key={ri.id}
                    type="button"
                    className={`sp-rail-btn${isActive ? ' active' : ''}`}
                    title={ri.label}
                    onClick={() => {
                      if (ri.action) {
                        ri.action();
                        return;
                      }
                      const first = visibleModules.find((m) => m.page === ri.page) || visibleModules.find((m) => m.group === ri.group);
                      if (first) openModule(first);
                    }}
                  >
                    <span className="sp-rail-icon"><RIcon size={18} /></span>
                    <span className="sp-rail-label">{ri.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <button
                type="button"
                className="erp-nav-item"
                style={{ marginBottom: 6, background: 'rgba(124, 93, 250, 0.16)', color: '#c4b5fd', fontWeight: 700 }}
                onClick={() => setLauncherOpen(true)}
              >
                <LayoutGrid size={16} />
                <span>All modules</span>
              </button>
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
                  <span className="sp-grp-count">{grpMods.length}</span>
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
            </>
          )}
        </nav>

        <div className="erp-side-footer">
          <div className="avatar">{user.name?.slice(0, 2).toUpperCase()}</div>
          <div className="erp-user-meta">
            <strong>{user.name}</strong>
            <small>{user.role.replaceAll('_', ' ')}</small>
          </div>
          <button
            type="button"
            title={isDemo ? 'Exit Demo' : 'Logout'}
            onClick={async () => {
              if (isDemo) {
                exitDemo();
                return;
              }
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
            <button
              type="button"
              className="sp-top-btn"
              onClick={() => {
                if (window.innerWidth <= 820) {
                  setMobileMenu((v) => !v);
                } else {
                  setSideMini((v) => {
                    const next = !v;
                    try { localStorage.setItem('sp_side_mini', next ? '1' : '0'); } catch {}
                    return next;
                  });
                }
              }}
              aria-label="Toggle menu"
              title="Toggle sidebar"
            >
              <Menu size={17} />
            </button>
          </div>

          <button type="button" className="erp-cmd-trigger" onClick={() => setCmdOpen(true)}>
            <Search size={15} />
            <span>Search any module…</span>
            <kbd>Ctrl K</kbd>
          </button>

          <div className="top-actions">
            {visibleModules.some((m) => m.page === 'AI PDF Import') && (
              <button
                type="button"
                className="small pill-ai"
                style={{ borderRadius: 10, padding: '7px 12px', fontWeight: 600 }}
                onClick={() => openModule({ page: 'AI PDF Import' })}
              >
                Import Bill / PDF
              </button>
            )}
            <span className="tag">{user.role.replaceAll('_', ' ')}</span>
            <button
              type="button"
              className="iconbtn"
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle dark mode"
              onClick={() => setDarkMode((v) => !v)}
            >
              {darkMode ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              type="button"
              className="iconbtn"
              title={snowOn ? 'Hide ambient snow (move cursor over snow to wipe)' : 'Show ambient snow side-activity'}
              aria-label="Toggle ambient snow"
              onClick={() => {
                setSnowOn((v) => {
                  const next = !v;
                  try { localStorage.setItem('sp_ambient_snow', next ? '1' : '0'); } catch {}
                  return next;
                });
              }}
              style={snowOn ? { color: '#2563eb' } : undefined}
            >
              <Snowflake size={17} />
            </button>
            <button
              type="button"
              className="iconbtn"
              title="Notifications"
              onClick={async () => {
                const n = await activeRequest('/notifications').catch(() => ({ items: inbox }));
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
                if (!isDemo) {
                  const me = await activeRequest('/auth/me');
                  setUser(me.user);
                }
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
                    <button className="small" onClick={() => { openModule({ page: notificationPage(n) }); setInboxOpen(false); }}>Open module</button>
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
                <button className="primary" onClick={async () => { openModule({ page: notificationPage(popup) }); await markRead(popup); }}>Acknowledge &amp; open</button>
                <button className="small" onClick={() => markRead(popup)}>Dismiss</button>
              </div>
            </section>
          </div>
        )}

        {isDemo && (
          <div
            className="panel"
            style={{
              background: '#fffbeb',
              borderColor: '#f59e0b',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              padding: '10px 14px',
            }}
          >
            <div style={{ fontSize: 13, color: '#92400e' }}>
              <strong>LIVE READ-ONLY DEMO</strong> &middot; Exploring <b>Apex Precision Components Pvt. Ltd.</b> (seeded sample data only — edits are disabled and zero real databases are connected).
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="small" onClick={() => openModule({ page: 'Demo Guide' })}>
                Product Guide
              </button>
              <button type="button" className="small" onClick={() => exitDemo('register')}>
                Create Company
              </button>
              <button type="button" className="small" onClick={() => exitDemo()}>
                Exit Demo
              </button>
            </div>
          </div>
        )}

        {error && <div className="error banner" onClick={() => setError('')}>{error} <span>×</span></div>}

        {page !== 'Dashboard' && (
          <ModuleBanner
            moduleId={currentMod?.id || page}
            groupLabel={currentMod?.group || 'StockPilot ERP'}
            title={currentMod?.label || page}
            desc={currentMod?.desc || ''}
          />
        )}

        <Suspense fallback={<section className="panel"><div className="skeleton" style={{ height: 280 }} /></section>}>
        {page === 'Demo Guide' && isDemo && (
          <DemoGuidePage onNavigate={openModule} onExitDemo={(authMode) => exitDemo(authMode)} />
        )}

        {page === 'Dashboard' && (
          <DashboardHub
            user={user}
            request={activeRequest}
            onNavigate={openModule}
            visibleModules={visibleModules}
            pinnedIds={pinnedIds}
            onTogglePin={togglePin}
            onOpenSearch={() => setCmdOpen(true)}
            legacyDashboard={dashboard}
            unreadCount={unread}
          />
        )}

        {page === 'Finance & Tally' && (
          <FinanceSuite
            activeTab={financeTab}
            onTabChange={(nextTab) => {
              setFinanceTab(nextTab);
              pushRoute('Finance & Tally', nextTab, hrTab);
            }}
            request={activeRequest}
            products={products}
            featureFlags={featureFlags}
            company={data.company?.company}
          />
        )}

        {page === 'HR & Admin' && (
          <HRAdminSuite
            activeTab={hrTab}
            onTabChange={(nextTab) => {
              setHrTab(nextTab);
              pushRoute('HR & Admin', financeTab, nextTab);
            }}
            request={activeRequest}
            featureFlags={featureFlags}
            company={data.company?.company}
          />
        )}

        {page === 'AI PDF Import' && (
          <DocumentImportPage request={activeRequest} onNavigate={openModule} company={data.company?.company} demoMode={isDemo} />
        )}

        {page === 'Part Traceability' && (
          <PartTraceabilityPage
            request={activeRequest}
            initialCode={traceCode}
            recentBatches={data.productionbatches?.items || []}
            recentLots={data.materiallots?.items || []}
          />
        )}

        {page === 'Production v2' && (
          <ProductionV2Page request={activeRequest} user={user} demoMode={isDemo} />
        )}

        {page === 'Quality v2' && (
          <QualityV2Page request={activeRequest} user={user} demoMode={isDemo} />
        )}

        {page === 'Maintenance v2' && (
          <MaintenanceV2Page request={activeRequest} user={user} demoMode={isDemo} />
        )}

        {page === 'Toolroom v2' && (
          <ToolroomV2Page request={activeRequest} user={user} demoMode={isDemo} />
        )}

        {page === 'Stores v2' && (
          <StoresV2Page request={activeRequest} user={user} demoMode={isDemo} />
        )}

        {page === 'Finance v2' && (
          <FinanceV2Page request={activeRequest} user={user} demoMode={isDemo} />
        )}

        {page === 'HR v2' && (
          <HRV2Page request={activeRequest} user={user} demoMode={isDemo} />
        )}

        {page === 'Executive v2' && (
          <OwnerV2Page request={activeRequest} user={user} demoMode={isDemo} onNavigate={(p) => openModule({ page: p })} />
        )}
        </Suspense>

        {fields[page] && (
          <>
            <section className="panel">
              <div className="section-heading">
                <h3>{page} <span className="count">{data[page.toLowerCase()]?.total || 0}</span></h3>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <ExportBar
                    compact
                    company={data.company?.company}
                    filename={page.toLowerCase()}
                    title={`${page} Directory`}
                    sheetName={page}
                    headers={page === 'Products' ? ['Name', 'SKU', 'Category', 'Specification', 'Unit', 'Reorder', 'Status'] : page === 'Warehouses' ? ['Name', 'Code', 'Location'] : ['Name', 'Email', 'Phone']}
                    rows={(data[page.toLowerCase()]?.items || []).map((x) =>
                      page === 'Products'
                        ? [x.name, x.sku, getCategoryLabel(x.category, data.company?.company), x.description || '', x.unit, x.reorderPoint, x.active ? 'Active' : 'Inactive']
                        : page === 'Warehouses'
                          ? [x.name, x.code, x.location || '']
                          : [x.name, x.email || '', x.phone || ''],
                    )}
                  />
                  {canCreateBasic && (
                    <NewRecordDrawer
                      label={`New ${page.slice(0, -1)}`}
                      title={`Add ${page.slice(0, -1)}`}
                      subtitle={`Fill details to create a new ${page.slice(0, -1).toLowerCase()} record.`}
                      closeSignal={drawerCloseSeq}
                    >
                      <Form title={`Create ${page.slice(0, -1)}`} onSubmit={createBasic}>
                        {fields[page].map(([key, label, type]) => (
                          <label key={key}>{label}<input name={key} type={type || 'text'} min={type === 'number' ? 0 : undefined} defaultValue={key === 'reorderPoint' ? 10 : undefined} required={!['location', 'email', 'phone', 'gstin', 'state'].includes(key)} /></label>
                        ))}
                        {page === 'Products' && (
                          <>
                            <label>
                              Item category
                              <div style={{ display: 'flex', gap: 6 }}>
                                <select name="category" style={{ flex: 1 }} value={prodCat} onChange={(e) => setProdCat(e.target.value)}>
                                  {Object.entries(getCategoryMap(data.company?.company)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </select>
                                <button type="button" className="small" onClick={() => setAddingCat((v) => !v)} title="Create new category">+ New</button>
                              </div>
                              {addingCat && (
                                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                                  <input value={newCatInput} onChange={(e) => setNewCatInput(e.target.value)} placeholder="e.g. Castings / Fasteners" />
                                  <button type="button" className="small" disabled={busy || !newCatInput.trim()} onClick={addCustomCategory}>Add</button>
                                </div>
                              )}
                            </label>
                            <label>
                              Stock unit
                              <div style={{ display: 'flex', gap: 6 }}>
                                <select name="unit" style={{ flex: 1 }} value={prodUnit} onChange={(e) => setProdUnit(e.target.value)}>
                                  {getStockUnits(data.company?.company, [prodUnit]).map((u) => <option key={u} value={u}>{u}</option>)}
                                </select>
                                <button type="button" className="small" onClick={() => setAddingUnit((v) => !v)} title="Create new unit">+ New</button>
                              </div>
                              {addingUnit && (
                                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                                  <input value={newUnitInput} onChange={(e) => setNewUnitInput(e.target.value)} placeholder="e.g. pair, coil, sheet" />
                                  <button type="button" className="small" disabled={busy || !newUnitInput.trim()} onClick={addCustomUnit}>Add</button>
                                </div>
                              )}
                            </label>
                            <label>Specification / description<input name="description" maxLength={500} /></label>
                          </>
                        )}
                      </Form>
                    </NewRecordDrawer>
                  )}
                </div>
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr>{(page === 'Products' ? ['Name', 'SKU', 'Category', 'Specification', 'Unit', 'Reorder', 'Status'] : page === 'Warehouses' ? ['Name', 'Code', 'Location'] : ['Name', 'Email', 'Phone']).map((h) => <th key={h}>{h}</th>)}{canEdit && <th>Actions</th>}</tr></thead>
                  <tbody>
                    {(data[page.toLowerCase()]?.items || []).map((x) => (
                      <tr key={x._id}>
                        {(page === 'Products' ? [x.name, x.sku, getCategoryLabel(x.category, data.company?.company), x.description, x.unit, x.reorderPoint, x.active ? 'Active' : 'Inactive'] : page === 'Warehouses' ? [x.name, x.code, x.location] : [x.name, x.email, x.phone]).map((v, i) => <td key={i}>{v ?? '—'}</td>)}
                        {canEdit && (
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button type="button" className="small" onClick={() => setBasicEdit({ page, row: x })} title="Edit"><Pencil size={13} /></button>
                              <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} title="Delete" onClick={() => { if (window.confirm(`Delete "${x.name}"?`)) submit(`/${page.toLowerCase()}/${x._id}`, undefined, 'DELETE'); }}><Trash2 size={13} /></button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <EditRecordModal
              open={Boolean(basicEdit && basicEdit.page === page)}
              title={`Edit ${page.slice(0, -1)}`}
              fields={
                page === 'Products'
                  ? [
                      { name: 'name', label: 'Product name', required: true },
                      { name: 'unit', label: 'Unit', required: true },
                      { name: 'reorderPoint', label: 'Reorder point', type: 'number', min: 0 },
                      { name: 'category', label: 'Category', type: 'select', options: Object.entries(getCategoryMap(data.company?.company)).map(([value, label]) => ({ value, label })) },
                    ]
                  : page === 'Warehouses'
                    ? [
                        { name: 'name', label: 'Warehouse name', required: true },
                        { name: 'code', label: 'Code', required: true },
                        { name: 'location', label: 'Location', full: true },
                      ]
                    : [
                        { name: 'name', label: 'Supplier name', required: true },
                        { name: 'gstin', label: 'GSTIN' },
                        { name: 'state', label: 'State' },
                        { name: 'email', label: 'Email', type: 'email' },
                        { name: 'phone', label: 'Phone' },
                      ]
              }
              initial={basicEdit?.row || {}}
              busy={busy}
              onClose={() => setBasicEdit(null)}
              onSave={async (payload) => {
                if (await submit(`/${page.toLowerCase()}/${basicEdit.row._id}`, payload, 'PATCH')) setBasicEdit(null);
              }}
            />
          </>
        )}

        {page === 'Inventory' && (
          <section className="panel">
            <div className="section-heading">
              <h3>Stock balances <span className="count">{stock.length}</span></h3>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <ExportBar
                  compact
                  company={data.company?.company}
                  filename="inventory-stock-balances"
                  title="Inventory Stock Balances"
                  sheetName="Stock"
                  headers={['Product', 'SKU', 'Warehouse', 'On Hand', 'Reorder Point']}
                  rows={stock.map((x) => [x.productId?.name || '', x.productId?.sku || '', x.warehouseId?.name || '', x.quantity, x.productId?.reorderPoint ?? 0])}
                />
                {canEdit && (
                  <NewRecordDrawer label="Adjust Stock" title="Adjust inventory" subtitle="Update warehouse balance with audit reason." closeSignal={drawerCloseSeq}>
                    <Form title="Save Stock Adjustment" onSubmit={adjust}><label>Product<SearchSelect request={activeRequest} required name="productId">{select(products)}</SearchSelect></label><label>Warehouse<SearchSelect request={activeRequest} required name="warehouseId">{select(warehouses)}</SearchSelect></label><label>Change in quantity (+ or −)<input required name="delta" type="number" step="1" placeholder="e.g. 20 or -3" /></label><label>Reason<input required name="reason" placeholder="Opening stock / correction" /></label></Form>
                  </NewRecordDrawer>
                )}
              </div>
            </div>
            <div className="tablewrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Warehouse</th><th>On hand</th><th>Reorder point</th></tr></thead><tbody>{stock.map((x) => <tr key={x._id}><td>{x.productId?.name}</td><td>{x.productId?.sku}</td><td>{x.warehouseId?.name}</td><td className={x.quantity <= x.productId?.reorderPoint ? 'danger' : ''}>{x.quantity}</td><td>{x.productId?.reorderPoint}</td></tr>)}</tbody></table></div>
          </section>
        )}

        {page === 'Transfers' && (
          <section className="panel">
            <div className="section-heading">
              <div>
                <h3>Stock Transfers</h3>
                <p className="muted" style={{ margin: 0 }}>Both warehouse balances and audit ledger entries update in a single transaction.</p>
              </div>
              {canEdit && (
                <NewRecordDrawer label="New Transfer" title="Transfer between warehouses" closeSignal={drawerCloseSeq}>
                  <Form title="Execute Transfer" onSubmit={transfer}><label>Product<SearchSelect request={activeRequest} required name="productId">{select(products)}</SearchSelect></label><label>From warehouse<SearchSelect request={activeRequest} required name="fromWarehouseId">{select(warehouses)}</SearchSelect></label><label>To warehouse<SearchSelect request={activeRequest} required name="toWarehouseId">{select(warehouses)}</SearchSelect></label><label>Quantity<input required type="number" min="1" name="quantity" /></label></Form>
                </NewRecordDrawer>
              )}
            </div>
          </section>
        )}

        {page === 'Receiving' && (
          <section className="panel">
            <div className="section-heading">
              <div>
                <h3>Goods Receipt Notes (GRN Register · {(data['goods-receipts']?.items || []).length})</h3>
                <p className="muted" style={{ margin: 0 }}>Click <strong>Receive PO (GRN)</strong> to auto-load any open Purchase Order and inward stock.</p>
              </div>
              <NewRecordDrawer label="Receive PO (GRN)" title="Receive open Purchase Orders" subtitle="Product, pending qty, supplier, warehouse & rate auto-load." closeSignal={drawerCloseSeq}>
                <div style={{ display: 'grid', gap: 14 }}>
                  {orders.filter((po) => ['ordered', 'partial'].includes(po.status)).map((po) => (
                    <ReceivingForm key={po._id} po={po} products={products} busy={busy} submit={submit} />
                  ))}
                  {!orders.filter((po) => ['ordered', 'partial'].includes(po.status)).length && (
                    <p className="muted">No open Purchase Orders waiting for receiving right now.</p>
                  )}
                </div>
              </NewRecordDrawer>
            </div>
            <div className="tablewrap">
                <table>
                  <thead><tr><th>GRN #</th><th>Linked PO</th><th>Supplier</th><th>Items Received</th><th>Challan</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {(data['goods-receipts']?.items || []).map((g) => (
                      <tr key={g._id}>
                        <td className="mono"><strong>{g.grnNumber}</strong></td>
                        <td className="mono">{g.poNumber || 'Direct'}</td>
                        <td>{g.supplierName || '—'}</td>
                        <td>{(g.lines || []).map((l) => `${l.productName || 'Item'} (${l.quantity} × ₹${l.unitCost || 0})`).join(', ')}</td>
                        <td>{g.challanNumber || '—'}</td>
                        <td><span className="pill">{g.status}</span></td>
                        <td>
                          {canEdit && !g.voucherId && (
                            <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} onClick={() => { if (window.confirm(`Delete GRN ${g.grnNumber}? Stock and PO pending qty will be reversed.`)) submit(`/goods-receipts/${g._id}`, undefined, 'DELETE'); }}>
                              <Trash2 size={13} /> Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!(data['goods-receipts']?.items || []).length && <tr><td colSpan="7" className="muted">No GRNs recorded yet.</td></tr>}
                  </tbody>
                </table>
              </div>
          </section>
        )}

        {page === 'Purchase Orders' && (
          <>
            <section className="panel">
              <div className="section-heading">
                <h3>Purchase orders <span className="count">{orders.length}</span></h3>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <ExportBar
                    compact
                    company={data.company?.company}
                    filename="purchase-orders"
                    title="Purchase Orders Register"
                    sheetName="PurchaseOrders"
                    headers={['Order #', 'Supplier', 'Status', 'Line Items', 'Total Value', 'Created']}
                    rows={orders.map((po) => [po.poNumber || `PO-${po._id.slice(-6).toUpperCase()}`, po.supplierName || '', po.status, po.lines.length, po.lines.reduce((n, l) => n + l.quantity * l.unitCost, 0), date(po.createdAt)])}
                  />
                  {canEdit && (
                    <NewRecordDrawer label="New Purchase Order" title="Create purchase order" subtitle="PO number auto-generates if left blank." closeSignal={drawerCloseSeq}>
                      <Form title="Create Purchase Order" onSubmit={newOrder}><label>PO Number (auto if blank)<input name="poNumber" placeholder="Auto e.g. PO-2026-001" /></label><label>Supplier<SearchSelect request={activeRequest} required name="supplierId">{select(suppliers)}</SearchSelect></label><label>Receiving warehouse<SearchSelect request={activeRequest} required name="warehouseId">{select(warehouses)}</SearchSelect></label><label>Product<SearchSelect request={activeRequest} required name="productId" lookup="products">{select(products)}</SearchSelect></label><label>Quantity<input required name="quantity" type="number" min="1" /></label><label>Unit cost (₹)<input required name="unitCost" type="number" min="0" step="0.01" /></label></Form>
                    </NewRecordDrawer>
                  )}
                </div>
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Order</th><th>Supplier &amp; Items</th><th>Status</th><th>Value</th><th>Created</th><th>Action</th></tr></thead>
                  <tbody>
                    {orders.map((po) => (
                      <tr key={po._id}>
                        <td className="mono"><strong>{po.poNumber || `PO-${po._id.slice(-6).toUpperCase()}`}</strong></td>
                        <td>
                          {po.supplierName || 'Supplier'} → {po.warehouseName || 'Warehouse'}
                          <small style={{ display: 'block', opacity: 0.75 }}>
                            {(po.lines || []).map((l) => `${l.productName || 'Item'} (${l.received || 0}/${l.quantity} @ ₹${l.unitCost || 0})`).join(', ')}
                          </small>
                        </td>
                        <td><span className="pill">{po.status}</span></td>
                        <td className="num">{money(po.lines.reduce((n, l) => n + l.quantity * l.unitCost, 0))}</td>
                        <td>{date(po.createdAt)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {canEdit && po.status === 'draft' && <button className="small" onClick={() => submit('/purchase-orders/' + po._id + '/status', { status: 'ordered' }, 'PATCH')}>Submit order</button>}
                            {canEdit && ['ordered', 'partial'].includes(po.status) && <button className="small" onClick={() => receive(po)}>Receive (GRN)</button>}
                            {canEdit && (
                              <button type="button" className="small" onClick={() => setPoEdit(po)} title="Edit PO">
                                <Pencil size={13} />
                              </button>
                            )}
                            {canEdit && !(po.lines || []).some((l) => (l.received || 0) > 0) && (
                              <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} title="Delete PO" onClick={() => { if (window.confirm(`Delete ${po.poNumber || 'PO'}?`)) submit('/purchase-orders/' + po._id, undefined, 'DELETE'); }}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <EditRecordModal
              open={Boolean(poEdit)}
              title={`Edit ${poEdit?.poNumber || 'Purchase Order'}`}
              fields={[
                { name: 'poNumber', label: 'PO Number', required: true },
                { name: 'notes', label: 'Notes', type: 'textarea', full: true },
              ]}
              initial={poEdit || {}}
              busy={busy}
              onClose={() => setPoEdit(null)}
              onSave={async (payload) => {
                if (await submit('/purchase-orders/' + poEdit._id, payload, 'PATCH')) setPoEdit(null);
              }}
            />
          </>
        )}

        {page === 'Company' && (
          <section className="panel"><h3>Company identity</h3><p><b>{data.company?.company?.name}</b></p><p className="muted">{data.company?.company?.address}</p><p>Joining code: <strong className="mono">{['owner', 'admin'].includes(user.role) ? data.company?.company?.companyCode : 'Available from your company owner'}</strong></p></section>
        )}

        {page === 'Settings' && ownerAdmin && (
          <>
            <section className="panel">
              <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
                <div>
                  <h3>Company-Wide ERP Modules (Basic vs Advanced)</h3>
                  <p className="muted">Toggle advanced modules ON or OFF for the entire company. Disabling a module hides it and blocks access for all users in your organization.</p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="small"
                    disabled={busy}
                    onClick={() =>
                      submit(
                        '/company/features',
                        { setupOperations: false, jobWork: false, toolroom: false, planningChain: false, productMasterTemplates: false, financeAdvanced: false, hrAdvanced: false, productionV2: false, qualityV2: false, maintenanceV2: false, toolroomV2: false, storesV2: false, financeV2: false, hrV2: false, ownerV2: false },
                        'PATCH',
                      )
                    }
                  >
                    Standard ISO Manufacturer (Basic)
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      submit(
                        '/company/features',
                        { setupOperations: true, jobWork: true, toolroom: true, planningChain: true, productMasterTemplates: true, financeAdvanced: true, hrAdvanced: true, productionV2: true, qualityV2: true, maintenanceV2: true, toolroomV2: true, storesV2: true, financeV2: true, hrV2: true, ownerV2: true },
                        'PATCH',
                      )
                    }
                  >
                    Full Enterprise ERP (All On)
                  </button>
                </div>
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Advanced Module</th><th>Description</th><th>Company Status</th></tr></thead>
                  <tbody>
                    {FEATURE_META.map((f) => {
                      const enabled = featureFlags[f.key] !== false;
                      const nextPayload = FEATURE_META.reduce((acc, item) => {
                        acc[item.key] = item.key === f.key ? !enabled : featureFlags[item.key] !== false;
                        return acc;
                      }, {});
                      return (
                        <tr key={f.key}>
                          <td><strong>{f.label}</strong></td>
                          <td className="muted">{f.desc}</td>
                          <td>
                            <input
                              className="permission-switch"
                              type="checkbox"
                              aria-label={f.label}
                              checked={enabled}
                              disabled={busy}
                              onChange={() => submit('/company/features', nextPayload, 'PATCH')}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel"><h3>Employee creation permissions</h3><div className="tablewrap"><table><thead><tr><th>Employee</th><th>Role</th><th>Create product / item</th><th>Create supplier</th></tr></thead><tbody>{(data.team?.items || []).map((u) => <tr key={u._id}><td>{u.name}</td><td>{ROLE_LABELS[u.role] || u.role}</td>{['canCreateProduct', 'canCreateSupplier'].map((k) => <td key={k}><input className="permission-switch" type="checkbox" checked={['owner', 'admin'].includes(u.role) || u.permissions?.[k] === true} disabled={busy || ['owner', 'admin'].includes(u.role)} onChange={(e) => submit('/team/' + u._id + '/permissions', { canCreateProduct: u.permissions?.canCreateProduct === true, canCreateSupplier: u.permissions?.canCreateSupplier === true, [k]: e.target.checked }, 'PATCH')} /></td>)}</tr>)}</tbody></table></div></section>
          </>
        )}

        {page === 'Team' && (
          <section className="panel">
            <h3>Team permissions</h3>
            <p className="muted">Assign department roles or restrict labourers/operators to the Worker Self-Service Portal.</p>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Name</th><th>Email</th><th>Current role</th><th>Requested role</th><th>Action</th></tr></thead>
                <tbody>
                  {(data.team?.items || []).map((u) => (
                    <tr key={u._id}>
                      <td>{u.name}</td>
                      <td>{u.email}</td>
                      <td>{ROLE_LABELS[u.role] || u.role}</td>
                      <td>{ROLE_LABELS[u.requestedRole] || u.requestedRole || '—'}</td>
                      <td>
                        {['owner', 'admin'].includes(user.role) && u.role !== 'owner' ? (
                          <SearchSelect request={activeRequest} defaultValue={u.role} onChange={async (e) => { await submit('/team/' + u._id + '/role', { role: e.target.value }, 'PATCH'); await load(); }}>
                            {['viewer', 'worker', 'admin', 'hr_manager', 'hr_executive', 'finance_manager', 'accountant', 'production_manager', 'production_supervisor', 'production_user', 'quality_manager', 'qc_inspector', 'store_manager', 'store_supervisor', 'store_user'].map((r) => (
                              <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>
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

        {['Job Work Orders', 'Material Inwards', 'Material Outwards'].includes(page) && <JobWorkPage key={page} page={page} data={data} user={user} busy={busy} submit={submit} request={activeRequest} setError={setError} company={data.company?.company} />}
        {page === 'Inspections' && <SerialInspectionPage data={data} user={user} busy={busy} submit={submit} request={activeRequest} company={data.company?.company} onTrace={(code) => openModule({ page: 'Part Traceability', traceCode: code })} />}
        {page === 'Product Master' && <ProductMasterPage data={data} user={user} busy={busy} submit={submit} request={activeRequest} />}
        {page === 'Setup Operations' && <SetupOperationsPage data={data} user={user} busy={busy} submit={submit} request={activeRequest} />}
        {['Material Requisitions', 'Material Indents', 'Material Issues', 'Manufacturing BOM', 'Work Orders', 'Procurement Planning', 'Job Work Scrap'].includes(page) && <PlanningPage page={page} data={data} user={user} submit={submit} request={activeRequest} busy={busy} setError={setError} company={data.company?.company} />}
        {page === 'Toolroom' && <ToolroomPage data={data} user={user} busy={busy} submit={submit} request={activeRequest} company={data.company?.company} />}
        {['Customers', 'Machines', 'Operators', 'Material Lots', 'Drawings', 'Sales Orders', 'Production Batches', 'Production Records', 'Dispatches'].includes(page) && <ManufacturingPage key={page} page={page} data={data} user={user} busy={busy} submit={submit} request={activeRequest} setError={setError} company={data.company?.company} onTrace={(code) => openModule({ page: 'Part Traceability', traceCode: code })} />}
        {page === 'Movements' && (
          <section className="panel">
            <div className="section-heading">
              <h3>Inventory audit ledger</h3>
              <ExportBar
                compact
                company={data.company?.company}
                filename="inventory-audit-ledger"
                title="Inventory Stock Audit Ledger"
                sheetName="Movements"
                orientation="landscape"
                headers={['Date', 'Product', 'Warehouse', 'Type', 'Change', 'Balance', 'Reference']}
                rows={movements.map((m) => [date(m.createdAt), m.productId?.name || '', m.warehouseId?.name || '', m.type.replaceAll('_', ' '), m.delta, m.balance, m.reference || ''])}
              />
            </div>
            <div className="tablewrap"><table><thead><tr><th>Date</th><th>Product</th><th>Warehouse</th><th>Type</th><th>Change</th><th>Balance</th><th>Reference</th></tr></thead><tbody>{movements.map((m) => <tr key={m._id}><td>{date(m.createdAt)}</td><td>{m.productId?.name}</td><td>{m.warehouseId?.name}</td><td>{m.type.replaceAll('_', ' ')}</td><td className={m.delta < 0 ? 'danger' : 'positive'}>{m.delta > 0 ? '+' : ''}{m.delta}</td><td>{m.balance}</td><td>{m.reference}</td></tr>)}</tbody></table></div></section>
        )}

        <footer>StockPilot Manufacturing ERP · Tally Accounting, HR &amp; Payroll, Production &amp; Inventory</footer>
      </main>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} modules={visibleModules} onSelect={openModule} />
      <AppLauncher open={launcherOpen} onClose={() => setLauncherOpen(false)} modules={visibleModules} onSelect={openModule} />
      <AmbientSnow active={snowOn} busy={busy} />
      <Suspense fallback={null}>
        <FactoryIntelligence request={activeRequest} user={user} currentPage={page} enabled={featureFlags?.factoryAI !== false} onNavigate={openModule} />
      </Suspense>
    </div>
  );
}


