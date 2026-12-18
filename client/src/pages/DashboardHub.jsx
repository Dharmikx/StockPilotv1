import React, { useEffect, useState } from 'react';
import {
  Factory,
  Users,
  Landmark,
  Wrench,
  ClipboardList,
  RefreshCw,
  ArrowUpRight,
  AlertTriangle,
  Star,
  Search,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(n || 0));

export default function DashboardHub({
  user,
  request,
  onNavigate,
  visibleModules = [],
  pinnedIds = [],
  onTogglePin,
  onOpenSearch,
  legacyDashboard = {},
}) {
  const [erp, setErp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [prodTab, setProdTab] = useState('auto');
  const [orderFilter, setOrderFilter] = useState('All');

  async function loadErp() {
    setBusy(true);
    setErr('');
    try {
      setErp(await request('/dashboard/erp'));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadErp();
  }, []);

  const sections = erp?.sections || [];
  const prod = erp?.production;
  const hr = erp?.hr;
  const fin = erp?.finance;
  const tool = erp?.toolroom;
  const orders = erp?.pendingOrders;

  const showSetup = prodTab === 'auto' ? Boolean(prod?.setupMode) : prodTab === 'setup';
  const singleMode = sections.length === 1;

  const jump = (page, subTab) => onNavigate({ page, subTab });
  const pinnedModules = visibleModules.filter((m) => pinnedIds.includes(m.id));

  const finChart = fin
    ? [
        { name: 'Sales', val: fin.sales },
        { name: 'Expenses', val: fin.expenses },
        { name: 'Receivable', val: fin.receivables },
        { name: 'Payable', val: fin.payables },
      ]
    : [];

  return (
    <div className="dash-wrap">
      <div className="dash-banner">
        <div>
          <span className="eyebrow" style={{ color: '#93c5fd' }}>
            {['owner', 'admin'].includes(user.role)
              ? 'EXECUTIVE MANUFACTURING COMMAND CENTER'
              : `${user.role.replaceAll('_', ' ').toUpperCase()} DASHBOARD`}
          </span>
          <h2>Welcome back, {user.name.split(' ')[0]}</h2>
          <p>
            Live factory pulse scoped to your role. Click any card action to jump straight into operations, or press <b>Ctrl+K</b> to search modules.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {visibleModules.some((m) => m.page === 'AI PDF Import') && (
            <button type="button" className="welcome-cta" style={{ background: '#0f172a', color: '#f8fafc', border: '1px solid #334155' }} onClick={() => jump('AI PDF Import')}>
              Import Bill / PDF
            </button>
          )}
          <button type="button" className="welcome-cta" onClick={onOpenSearch}>
            <Search size={15} /> Find Module
          </button>
          <button type="button" className="dash-refresh-btn" onClick={loadErp} disabled={busy}>
            <RefreshCw size={15} /> {busy ? 'Updating…' : 'Refresh Live'}
          </button>
        </div>
      </div>

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}

      {/* MAIN INTERACTIVE DASHBOARD GRID (matches user layout: Production, HR, Finance / ToolRoom, Pending Orders) */}
      <div className={`dash-grid ${singleMode ? 'dash-grid-single' : ''}`}>
        {/* 1. PRODUCTION WIDGET */}
        {sections.includes('production') && prod && (
          <section className="dash-card">
            <div className="dash-card-head">
              <div className="dash-card-title">
                <span className="dash-icon dash-icon-blue"><Factory size={18} /></span>
                <div>
                  <h3>Production</h3>
                  <small>{prod.setupMode ? 'Setup-wise & final output' : 'Basic manufacturing output'}</small>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {prod.setupMode && (
                  <button
                    type="button"
                    className="small"
                    onClick={() => setProdTab(showSetup ? 'basic' : 'setup')}
                  >
                    {showSetup ? 'Basic View' : 'Setup View'}
                  </button>
                )}
                <button type="button" className="dash-link-btn" onClick={() => jump('Production Records')}>
                  Open <ArrowUpRight size={14} />
                </button>
              </div>
            </div>

            <div className="dash-kpi-row">
              <div className="dash-kpi">
                <span>Final Made Today</span>
                <strong className="num positive">{prod.finalMadeToday} <small>nos</small></strong>
              </div>
              <div className="dash-kpi">
                <span>In Store</span>
                <strong className="num">{prod.inStore} <small>nos</small></strong>
              </div>
              <div className="dash-kpi">
                <span>On Machine</span>
                <strong className="num dash-amber">{prod.onMachine} <small>nos</small></strong>
              </div>
            </div>

            {showSetup ? (
              <div className="dash-list">
                <div className="dash-list-label">Setup-Wise Progress (Click to transfer / inspect)</div>
                {(prod.setupBreakdown || []).length === 0 ? (
                  <p className="muted">No routed active batches right now.</p>
                ) : (
                  prod.setupBreakdown.map((b) => (
                    <div
                      key={b.batchId}
                      className="dash-row-btn"
                      onClick={() => jump('Setup Operations')}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="dash-row-top">
                        <strong>{b.productName}</strong>
                        <span className="mono">{b.batchNumber}</span>
                      </div>
                      <div className="dash-setup-chips">
                        {b.setups.map((st, idx) => (
                          <span key={idx} className="dash-chip">
                            {st.name}: <b>{st.completed}</b> nos done {st.waiting > 0 ? `(${st.waiting} on machine)` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="dash-list">
                <div className="dash-list-label">Product Breakdown (Today / Machine / Store)</div>
                {(prod.basicBreakdown || []).length === 0 ? (
                  <p className="muted">Record production or stock to see product totals here.</p>
                ) : (
                  <div className="tablewrap">
                    <table className="dash-mini-table">
                      <thead><tr><th>Product</th><th>Made Today</th><th>On Machine</th><th>In Store</th></tr></thead>
                      <tbody>
                        {prod.basicBreakdown.map((r) => (
                          <tr key={r.sku}>
                            <td><strong>{r.productName}</strong></td>
                            <td className="num positive">{r.madeToday}</td>
                            <td className="num">{r.onMachine}</td>
                            <td className="num"><strong>{r.inStore}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="dash-card-foot">
              <span className="muted">
                QC Pending: <b>{prod.qualitySummary?.pendingLotQC ?? 0}</b> lots · <b>{prod.qualitySummary?.pendingApprovals ?? 0}</b> approvals
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="small" onClick={() => jump('Production Batches')}>Batches</button>
                {prod.setupMode && <button type="button" className="small" onClick={() => jump('Setup Operations')}>Setups</button>}
              </div>
            </div>
          </section>
        )}

        {/* 2. HR WIDGET */}
        {sections.includes('hr') && hr && (
          <section className="dash-card">
            <div className="dash-card-head">
              <div className="dash-card-title">
                <span className="dash-icon dash-icon-emerald"><Users size={18} /></span>
                <div>
                  <h3>HR &amp; Workforce</h3>
                  <small>Live attendance &amp; month-to-date payroll</small>
                </div>
              </div>
              <button type="button" className="dash-link-btn" onClick={() => jump('HR & Admin', 'overview')}>
                Open <ArrowUpRight size={14} />
              </button>
            </div>

            <div className="dash-kpi-row">
              <div className="dash-kpi">
                <span>Present Today</span>
                <strong className="num positive">{hr.presentToday}</strong>
              </div>
              <div className="dash-kpi">
                <span>Absent Today</span>
                <strong className="num danger">{hr.absentToday}</strong>
              </div>
              <div className="dash-kpi">
                <span>Total Staff</span>
                <strong className="num">{hr.totalEmployees}</strong>
              </div>
            </div>

            <div className="dash-highlight-box">
              <div>
                <span>Current Payroll Accrued (As of {hr.asOfDate})</span>
                <strong className="num">{money(hr.accruedPayrollToday)}</strong>
                <small>
                  {hr.latestRunNetPay != null
                    ? `Finalized Payroll Run: ${money(hr.latestRunNetPay)} (${hr.latestRunStatus})`
                    : `Unmarked today: ${hr.unmarkedToday} · On leave: ${hr.onLeaveToday}`}
                </small>
              </div>
            </div>

            <div className="dash-progress-wrap">
              <div className="dash-progress-label">
                <span>Today&apos;s Attendance Coverage</span>
                <b>{hr.totalEmployees > 0 ? Math.round((hr.presentToday / hr.totalEmployees) * 100) : 0}%</b>
              </div>
              <div className="dash-progress-track">
                <div
                  className="dash-progress-fill dash-fill-green"
                  style={{ width: `${hr.totalEmployees > 0 ? Math.min(100, (hr.presentToday / hr.totalEmployees) * 100) : 0}%` }}
                />
              </div>
            </div>

            <div className="dash-card-foot">
              <span className="muted">Leave &amp; Shift sync active</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="small" onClick={() => jump('HR & Admin', 'attendance')}>Attendance</button>
                <button type="button" className="small" onClick={() => jump('HR & Admin', 'payroll')}>Payroll</button>
              </div>
            </div>
          </section>
        )}

        {/* 3. FINANCE WIDGET */}
        {sections.includes('finance') && fin && (
          <section className="dash-card">
            <div className="dash-card-head">
              <div className="dash-card-title">
                <span className="dash-icon dash-icon-indigo"><Landmark size={18} /></span>
                <div>
                  <h3>Finance (Tally)</h3>
                  <small>P&amp;L, Budget, Receivables &amp; Payables</small>
                </div>
              </div>
              <button type="button" className="dash-link-btn" onClick={() => jump('Finance & Tally', 'gateway')}>
                Open <ArrowUpRight size={14} />
              </button>
            </div>

            <div className="dash-kpi-grid2">
              <div className="dash-kpi">
                <span>Profit &amp; Loss (Net)</span>
                <strong className={`num ${fin.netProfit >= 0 ? 'positive' : 'danger'}`}>{money(fin.netProfit)}</strong>
                <small>Sales {money(fin.sales)} · Exp {money(fin.expenses)}</small>
              </div>
              <div className="dash-kpi">
                <span>Budget</span>
                <strong className="num">{money(fin.totalBudgeted)}</strong>
                <small>Variance: {money(fin.budgetVariance)}</small>
              </div>
              <div className="dash-kpi">
                <span>Current Receivables</span>
                <strong className="num positive">{money(fin.receivables)}</strong>
                <small>Sundry Debtors</small>
              </div>
              <div className="dash-kpi">
                <span>Current Payables</span>
                <strong className="num danger">{money(fin.payables)}</strong>
                <small>Sundry Creditors</small>
              </div>
            </div>

            <div style={{ width: '100%', height: 130, marginTop: 8 }}>
              <ResponsiveContainer>
                <BarChart data={finChart}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis hide />
                  <Tooltip formatter={(v) => money(v)} />
                  <Bar dataKey="val" fill="#2563eb" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="dash-card-foot">
              <span className="muted">Cash &amp; Bank: <b>{money(fin.cashAndBank)}</b></span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="small" onClick={() => jump('Finance & Tally', 'statements')}>P&amp;L / B/S</button>
                <button type="button" className="small" onClick={() => jump('Finance & Tally', 'vouchers')}>Vouchers</button>
              </div>
            </div>
          </section>
        )}

        {/* 4. TOOLROOM WIDGET */}
        {sections.includes('toolroom') && tool && (
          <section className="dash-card">
            <div className="dash-card-head">
              <div className="dash-card-title">
                <span className="dash-icon dash-icon-amber"><Wrench size={18} /></span>
                <div>
                  <h3>ToolRoom</h3>
                  <small>Company tools ranked by reorder urgency</small>
                </div>
              </div>
              <button type="button" className="dash-link-btn" onClick={() => jump('Toolroom')}>
                Open <ArrowUpRight size={14} />
              </button>
            </div>

            <div className="dash-kpi-row">
              <div className="dash-kpi">
                <span>Tools in Store</span>
                <strong className="num">{tool.totalAvailable}</strong>
              </div>
              <div className="dash-kpi">
                <span>Issued</span>
                <strong className="num">{tool.totalIssued}</strong>
              </div>
              <div className={`dash-kpi ${tool.belowReorderCount > 0 ? 'dash-kpi-alert' : ''}`}>
                <span>Below Reorder</span>
                <strong className={`num ${tool.belowReorderCount > 0 ? 'danger' : ''}`}>{tool.belowReorderCount}</strong>
              </div>
            </div>

            <div className="dash-list">
              <div className="dash-list-label">Urgency Ranking (Critical Red Items First)</div>
              {(tool.rankedTools || []).length === 0 ? (
                <p className="muted">No tools registered yet. Add inserts, endmills, or laser tools in Toolroom.</p>
              ) : (
                <div className="tablewrap">
                  <table className="dash-mini-table">
                    <thead><tr><th>Tool</th><th>Avail</th><th>Min</th><th>Status</th></tr></thead>
                    <tbody>
                      {tool.rankedTools.slice(0, 7).map((t) => (
                        <tr
                          key={t._id}
                          className={t.isCritical ? 'tool-row-critical' : ''}
                          style={{ cursor: 'pointer' }}
                          onClick={() => jump(t.itemKind === 'store_item' ? 'Inventory' : 'Toolroom')}
                        >
                          <td>
                            <strong>{t.name}</strong>
                            <small style={{ display: 'block' }}>{t.code} · {t.category === 'stationery' ? 'office stationery' : t.category}</small>
                          </td>
                          <td className="num"><strong>{t.available}</strong></td>
                          <td className="num">{t.reorderPoint}</td>
                          <td>
                            {t.isCritical ? (
                              <span className="pill pill-danger">REORDER ({t.shortage} short)</span>
                            ) : (
                              <span className="pill pill-ok">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="dash-card-foot">
              <span className="muted">{tool.distinctTools} active tool types · {tool.totalWorn} worn</span>
              <button type="button" className="small" onClick={() => jump('Toolroom')}>Manage Tools</button>
            </div>
          </section>
        )}

        {/* 5. PENDING SALES ORDER / JOB ORDER WIDGET */}
        {sections.includes('pendingOrders') && orders && (
          <section className="dash-card">
            <div className="dash-card-head">
              <div className="dash-card-title">
                <span className="dash-icon dash-icon-rose"><ClipboardList size={18} /></span>
                <div>
                  <h3>Pending Sales / Job Orders</h3>
                  <small>Pending delivery value &amp; remaining pieces</small>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {['All', 'Sales', 'Job Work'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`small ${orderFilter === f ? 'active-chip' : ''}`}
                    onClick={() => setOrderFilter(f)}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="dash-highlight-box dash-highlight-blue">
              <div>
                <span>Total Pending Delivery Value</span>
                <strong className="num">{money(orders.totalPendingAmount)}</strong>
                <small>
                  Sales Pending: <b>{money(orders.salesPendingAmount)}</b> ({orders.salesPendingCount}) · Job Work Pending: <b>{money(orders.jobWorkPendingAmount)}</b> ({orders.jobWorkPendingCount})
                </small>
              </div>
            </div>

            <div className="dash-list">
              <div className="dash-list-label">Top Pending Orders ({orders.totalPendingQty} pcs remaining)</div>
              {(orders.items || []).filter((i) => orderFilter === 'All' || i.kind === orderFilter).length === 0 ? (
                <p className="muted">No pending sales or job-work orders to deliver.</p>
              ) : (
                <div className="tablewrap">
                  <table className="dash-mini-table">
                    <thead><tr><th>Order</th><th>Customer / Part</th><th>Pending Qty</th><th>Pending ₹</th></tr></thead>
                    <tbody>
                      {orders.items
                        .filter((i) => orderFilter === 'All' || i.kind === orderFilter)
                        .slice(0, 7)
                        .map((o) => (
                          <tr
                            key={o._id}
                            style={{ cursor: 'pointer' }}
                            onClick={() => jump(o.kind === 'Sales' ? 'Sales Orders' : 'Job Work Orders')}
                          >
                            <td>
                              <strong>{o.orderNumber}</strong>
                              <span className="pill" style={{ marginLeft: 6 }}>{o.kind}</span>
                            </td>
                            <td>
                              {o.customerName}
                              <small style={{ display: 'block' }}>{o.productName}</small>
                            </td>
                            <td className="num">{o.remainingQty} / {o.orderedQty}</td>
                            <td className="num danger"><strong>{money(o.pendingAmount)}</strong></td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="dash-card-foot">
              <span className="muted">Calculated from Rate × Remaining Qty</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="small" onClick={() => jump('Sales Orders')}>Sales Orders</button>
                <button type="button" className="small" onClick={() => jump('Job Work Orders')}>Job Work</button>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* LOW STOCK ALERTS (only if store/admin) */}
      {(legacyDashboard.lowStock?.length > 0 && (['owner', 'admin'].includes(user.role) || user.role.startsWith('store'))) && (
        <section className="panel" style={{ marginTop: 20 }}>
          <h3><AlertTriangle size={17} className="danger" /> Warehouse Low Stock Alerts ({legacyDashboard.lowStock.length})</h3>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Product</th><th>Warehouse</th><th>On Hand</th><th>Reorder Threshold</th></tr></thead>
              <tbody>
                {legacyDashboard.lowStock.slice(0, 6).map((x) => (
                  <tr key={x._id} className="tool-row-critical">
                    <td><strong>{x.productId?.name}</strong></td>
                    <td>{x.warehouseId?.name}</td>
                    <td className="danger num"><strong>{x.quantity}</strong></td>
                    <td className="num">{x.productId?.reorderPoint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* PINNED QUICK-ACCESS MODULES FOR THIS USER'S ROLE */}
      {pinnedModules.length > 0 && (
        <section className="panel" style={{ marginTop: 20 }}>
          <div className="section-heading" style={{ marginBottom: 12 }}>
            <h3><Star size={16} /> My Pinned Modules</h3>
            <span className="muted">Available modules for your role ({visibleModules.length - 1})</span>
          </div>
          <div className="hub-grid">
            {pinnedModules.map((m) => {
              const Icon = m.icon;
              return (
                <div key={m.id} className="hub-card" onClick={() => onNavigate(m)} role="button" tabIndex={0}>
                  <div className="hub-card-top">
                    <span className="hub-icon"><Icon size={18} /></span>
                    <button type="button" className="pin-btn pinned" title="Unpin" onClick={(e) => onTogglePin(m.id, e)}>
                      <Star size={14} fill="currentColor" />
                    </button>
                  </div>
                  <strong>{m.label}</strong>
                  <small>{m.desc}</small>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
