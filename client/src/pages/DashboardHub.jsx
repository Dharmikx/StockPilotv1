import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, AlertTriangle, Star, ArrowUpRight } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { FactoryStreet } from '../components/RedesignArt.jsx';
import IsometricShopFloor from '../components/IsometricShopFloor.jsx';
import TodayTodoList from '../components/TodayTodoList.jsx';

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(n || 0));

const SHADOW_TOOL_SHAPES = [
  ['Turning insert', 'M50 12L86 50 50 88 14 50Z'],
  ['Thread insert', 'M50 14L88 82H12Z'],
  ['Cut-off insert', 'M26 14h48l-14 72H40z'],
  ['Milling insert', 'M18 18h64v64H18z'],
  ['Boring insert', 'M50 10l34 20v40L50 90 16 70V30z'],
  ['Endmill', 'M38 8h24v30l4 6v42L50 96 34 86V44l4-6z'],
  ['Drill', 'M42 6h16v72L50 94 42 78z'],
];

export default function DashboardHub({
  user,
  request,
  onNavigate,
  visibleModules = [],
  pinnedIds = [],
  onTogglePin,
  onOpenSearch,
  legacyDashboard = {},
  unreadCount = 0,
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
  const jump = (page, subTab) => onNavigate({ page, subTab });
  const pinnedModules = visibleModules.filter((m) => pinnedIds.includes(m.id));

  const hrHour = new Date().getHours();
  const greeting = `Good ${hrHour < 12 ? 'morning' : hrHour < 17 ? 'afternoon' : 'evening'}, ${user.name.split(' ')[0]}`;

  const finChart = fin
    ? [
        { name: 'Sales', val: fin.sales },
        { name: 'Expenses', val: fin.expenses },
        { name: 'Receivable', val: fin.receivables },
        { name: 'Payable', val: fin.payables },
      ]
    : [];

  const filteredOrders = (orders?.items || []).filter((i) => orderFilter === 'All' || i.kind === orderFilter);
  const activeBatch = prod?.setupBreakdown?.[0] || null;
  const criticalTools = (tool?.rankedTools || []).filter((t) => t.isCritical);

  return (
    <div className="dash-wrap">
      <div className="sp-dash-head">
        <div>
          <span className="eyebrow">
            {['owner', 'admin'].includes(user.role)
              ? 'OVERVIEW · LIVE FACTORY COMMAND CENTER'
              : `OVERVIEW · ${user.role.replaceAll('_', ' ').toUpperCase()}`}
          </span>
          <h2>{greeting}</h2>
          <p>Live pulse from your plant — tap any zone of the factory below to open its module.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {visibleModules.some((m) => m.page === 'AI PDF Import') && (
            <button type="button" className="small" onClick={() => jump('AI PDF Import')}>
              Import Bill / PDF
            </button>
          )}
          <button type="button" className="small" onClick={onOpenSearch}>
            <Search size={14} /> Find Module
          </button>
          <button type="button" className="primary" onClick={loadErp} disabled={busy}>
            <RefreshCw size={14} /> {busy ? 'Updating…' : 'Refresh Live'}
          </button>
        </div>
      </div>

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}

      {/* Top Row: Easy-to-render 3D Isometric Shop Floor + Today's Live To-Do List */}
      <div className="sp-g2" style={{ marginBottom: 16, alignItems: 'stretch' }}>
        {sections.includes('production') && prod ? (
          <IsometricShopFloor prod={prod} onOpenModule={(p) => jump(p)} />
        ) : (
          <div style={{ display: 'grid' }}>
            <FactoryStreet
              sections={sections}
              prod={prod}
              hr={hr}
              fin={fin}
              tool={tool}
              orders={orders}
              onJump={jump}
            />
          </div>
        )}
        <TodayTodoList
          user={user}
          erp={erp}
          lowStock={legacyDashboard.lowStock || []}
          unreadCount={unreadCount}
          onJump={jump}
        />
      </div>

      {/* Illustrated live Factory Street (when production isometric is shown above) */}
      {sections.includes('production') && prod && (
        <>
          <FactoryStreet
            sections={sections}
            prod={prod}
            hr={hr}
            fin={fin}
            tool={tool}
            orders={orders}
            onJump={jump}
          />
          <p className="muted" style={{ margin: '6px 2px 16px', fontSize: 12 }}>
            Tap any building (Shift Gate, Shop Floor, Dispatch Dock, Tool Shed, or Accounts) to jump straight in. Locked buildings indicate role-restricted modules.
          </p>
        </>
      )}

      {/* Row 1: Job Card (Production) + Order Tickets (Pending Orders) */}
      <div className="sp-g2">
        {sections.includes('production') && prod && (
          <section className="sp-paper">
            <div className="sp-ch">
              <div>
                <h2>
                  {activeBatch ? `Job card · ${activeBatch.productName}` : 'Production job card'}
                </h2>
                <small className="muted">
                  Final today: <b>{prod.finalMadeToday} nos</b> · In store: <b>{prod.inStore} nos</b> · On machine: <b>{prod.onMachine} nos</b>
                </small>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {activeBatch && <span className="sp-stamp">{activeBatch.batchNumber}</span>}
                {prod.setupMode && (
                  <button type="button" className="small" onClick={() => setProdTab(showSetup ? 'basic' : 'setup')}>
                    {showSetup ? 'Basic View' : 'Setup View'}
                  </button>
                )}
                <button type="button" className="small" onClick={() => jump('Production Records')}>
                  Open <ArrowUpRight size={13} />
                </button>
              </div>
            </div>

            {showSetup && activeBatch ? (
              <div className="sp-route">
                {(activeBatch.setups || []).slice(0, 4).map((st, i) => (
                  <button key={i} type="button" onClick={() => jump('Setup Operations')}>
                    <i>{i + 1}</i>
                    <span>{st.name}</span>
                    <b>{st.completed}</b>
                    <small>nos done{st.waiting > 0 ? ` · ${st.waiting} waiting` : ''}</small>
                  </button>
                ))}
              </div>
            ) : showSetup ? (
              <p className="muted" style={{ padding: '18px 0' }}>No routed active batches right now. Start a batch in Production Batches.</p>
            ) : (
              <div className="tablewrap" style={{ marginTop: 8 }}>
                <table className="dash-mini-table">
                  <thead><tr><th>Product</th><th>Made Today</th><th>On Machine</th><th>In Store</th></tr></thead>
                  <tbody>
                    {(prod.basicBreakdown || []).map((r) => (
                      <tr key={r.sku}>
                        <td><strong>{r.productName}</strong></td>
                        <td className="num positive">{r.madeToday}</td>
                        <td className="num">{r.onMachine}</td>
                        <td className="num"><strong>{r.inStore}</strong></td>
                      </tr>
                    ))}
                    {!(prod.basicBreakdown || []).length && (
                      <tr><td colSpan="4" className="muted">Record production or stock to see product totals here.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div className="dash-card-foot" style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed var(--sp-line)' }}>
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

        {sections.includes('pendingOrders') && orders && (
          <section className="sp-stack">
            <div className="sp-paper" style={{ padding: '12px 14px' }}>
              <div className="sp-ch" style={{ marginBottom: 6 }}>
                <h3>Pending orders · {money(orders.totalPendingAmount)}</h3>
                <div style={{ display: 'flex', gap: 4 }}>
                  {['All', 'Sales', 'Job Work'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`small ${orderFilter === f ? 'active-chip' : ''}`}
                      style={{ padding: '3px 8px', fontSize: 11.5 }}
                      onClick={() => setOrderFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              <small className="muted">
                {orders.totalPendingQty} pcs remaining · Sales {money(orders.salesPendingAmount)} · Job Work {money(orders.jobWorkPendingAmount)}
              </small>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="sp-paper">
                <p className="muted" style={{ margin: 0 }}>No pending sales or job-work orders to deliver.</p>
              </div>
            ) : (
              filteredOrders.slice(0, 4).map((o) => {
                const delivered = Math.max(0, Number(o.orderedQty || 0) - Number(o.remainingQty || 0));
                const pct = o.orderedQty > 0 ? Math.round((delivered / o.orderedQty) * 100) : 0;
                return (
                  <button
                    key={o._id}
                    type="button"
                    className="sp-ticket"
                    onClick={() => jump(o.kind === 'Sales' ? 'Sales Orders' : 'Job Work Orders')}
                  >
                    <span>
                      <small>{o.kind} · {o.orderNumber}</small>
                      <b>{o.customerName}</b>
                      <small>{o.productName}</small>
                      <span className="sp-meter"><i style={{ width: `${pct}%` }} /></span>
                      <small>{pct}% delivered · {o.remainingQty} / {o.orderedQty} left</small>
                    </span>
                    <strong>{money(o.pendingAmount)}</strong>
                  </button>
                );
              })
            )}
          </section>
        )}
      </div>

      {/* Row 2: Tool Shadow Pegboard + HR Punch Cards */}
      <div className="sp-g2" style={{ marginTop: 14 }}>
        {sections.includes('toolroom') && tool && (
          <section className="sp-peg">
            <div className="sp-ch">
              <h2>Shadow board</h2>
              <span className="sp-stamp">{tool.belowReorderCount} missing / low</span>
            </div>
            <p className="sp-peg-desc" style={{ margin: '0 0 8px' }}>
              Empty outlines highlight tools at or below reorder point. In store: <b>{tool.totalAvailable}</b> · Issued: <b>{tool.totalIssued}</b>
            </p>
            <div className="sp-hooks">
              {SHADOW_TOOL_SHAPES.map(([label, d]) => (
                <button key={label} type="button" onClick={() => jump('Toolroom')}>
                  <svg viewBox="0 0 100 100"><path d={d} /></svg>
                  {label}
                </button>
              ))}
            </div>
            {criticalTools.length > 0 && (
              <div style={{ marginTop: 12, background: 'rgba(255,255,255,0.92)', borderRadius: 6, padding: 10, border: '1.5px solid #0b1220' }}>
                <strong style={{ fontSize: 12, color: '#c81e43', display: 'block', marginBottom: 6 }}>
                  Urgent reorder list ({criticalTools.length})
                </strong>
                <div style={{ display: 'grid', gap: 4 }}>
                  {criticalTools.slice(0, 5).map((t) => (
                    <div key={t._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#0b1220' }}>
                      <span><b>{t.name}</b> ({t.available}/{t.reorderPoint})</span>
                      <span style={{ color: '#c81e43', fontWeight: 700 }}>{t.shortage} short</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {sections.includes('hr') && hr && (
          <section className="sp-paper">
            <div className="sp-ch">
              <div>
                <h2>Punch cards</h2>
                <small className="muted">Present {hr.presentToday} · Absent {hr.absentToday} · Unmarked {hr.unmarkedToday}</small>
              </div>
              <button type="button" className="small" onClick={() => jump('HR & Admin', 'attendance')}>Mark</button>
            </div>
            <div className="sp-cards">
              <div className="sp-punch in"><b>Present</b><small>{hr.presentToday} staff</small></div>
              <div className="sp-punch out"><b>Absent</b><small>{hr.absentToday} staff</small></div>
              <div className="sp-punch"><b>On Leave</b><small>{hr.onLeaveToday} staff</small></div>
              <div className="sp-punch"><b>Unmarked</b><small>{hr.unmarkedToday} staff</small></div>
            </div>
            <div className="sp-leader" style={{ marginTop: 10 }}>
              <span>Payroll accrued (as of {hr.asOfDate})</span><i /><b>{money(hr.accruedPayrollToday)}</b>
            </div>
            <div className="sp-meter" style={{ marginTop: 4 }}>
              <i
                style={{
                  width: `${hr.totalEmployees > 0 ? Math.min(100, (hr.presentToday / hr.totalEmployees) * 100) : 0}%`,
                  background: '#067a57',
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
              <button type="button" className="small" onClick={() => jump('HR & Admin', 'attendance')}>Attendance</button>
              <button type="button" className="small" onClick={() => jump('HR & Admin', 'payroll')}>Payroll</button>
            </div>
          </section>
        )}
      </div>

      {/* Row 3: Tally Passbook (Finance) */}
      {sections.includes('finance') && fin && (
        <section className="sp-paper" style={{ marginTop: 14 }}>
          <div className="sp-ch">
            <div>
              <h2>Passbook &amp; Financial Snapshot</h2>
              <small className="muted">Double-entry live balances from Tally Finance</small>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="sp-stamp">Tally</span>
              <button type="button" className="small" onClick={() => jump('Finance & Tally', 'gateway')}>Open</button>
            </div>
          </div>
          <div className="sp-g2" style={{ alignItems: 'center' }}>
            <div>
              <div className="sp-leader"><span>Sales</span><i /><b>{money(fin.sales)}</b></div>
              <div className="sp-leader"><span>Expenses</span><i /><b>{money(fin.expenses)}</b></div>
              <div className="sp-leader"><span>Net Profit</span><i /><b className={fin.netProfit >= 0 ? 'positive' : 'danger'}>{money(fin.netProfit)}</b></div>
              <div className="sp-leader"><span>Receivable (Debtors)</span><i /><b>{money(fin.receivables)}</b></div>
              <div className="sp-leader"><span>Payable (Creditors)</span><i /><b>{money(fin.payables)}</b></div>
              <div className="sp-leader"><span>Cash &amp; Bank</span><i /><b>{money(fin.cashAndBank)}</b></div>
            </div>
            <div style={{ width: '100%', height: 170 }}>
              <ResponsiveContainer>
                <BarChart data={finChart}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis hide />
                  <Tooltip formatter={(v) => money(v)} />
                  <Bar dataKey="val" fill="#2457f5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            <button type="button" className="small" onClick={() => jump('Finance & Tally', 'statements')}>P&amp;L / B/S</button>
            <button type="button" className="small" onClick={() => jump('Finance & Tally', 'vouchers')}>Vouchers</button>
            <button type="button" className="small" onClick={() => jump('Finance & Tally', 'invoices')}>GST Invoices</button>
          </div>
        </section>
      )}

      {/* Low Stock Alerts */}
      {legacyDashboard.lowStock?.length > 0 && (['owner', 'admin'].includes(user.role) || user.role.startsWith('store')) && (
        <section className="sp-paper" style={{ marginTop: 14 }}>
          <div className="sp-ch">
            <h3><AlertTriangle size={16} className="danger" style={{ verticalAlign: 'middle', marginRight: 6 }} />Warehouse Low Stock Alerts ({legacyDashboard.lowStock.length})</h3>
            <button type="button" className="small" onClick={() => jump('Inventory')}>Open Stock</button>
          </div>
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

      {/* Pinned Quick-Access Modules */}
      {pinnedModules.length > 0 && (
        <section className="panel" style={{ marginTop: 14 }}>
          <div className="section-heading" style={{ marginBottom: 12 }}>
            <h3><Star size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />My Pinned Modules</h3>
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
