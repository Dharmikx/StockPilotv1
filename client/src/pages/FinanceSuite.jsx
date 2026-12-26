import React, { useEffect, useState } from 'react';
import {
  Landmark,
  Receipt,
  FileSpreadsheet,
  BookOpen,
  Scale,
  Calculator,
  Coins,
  Building2,
  RefreshCw,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Download,
  Printer,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import SearchSelect from '../components/SearchSelect.jsx';
import ExportBar from '../components/ExportBar.jsx';
import EditRecordModal from '../components/EditRecordModal.jsx';
import { generateTaxInvoicePDF } from '../lib/exportUtils.js';

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');
const todayISO = () => new Date().toISOString().slice(0, 10);

const FIN_TABS = [
  { id: 'gateway', label: 'Gateway of Tally', icon: Landmark },
  { id: 'vouchers', label: 'Vouchers & Day Book', icon: Receipt },
  { id: 'invoices', label: 'GST Tax Invoicing', icon: FileSpreadsheet },
  { id: 'masters', label: 'Ledgers & Groups', icon: BookOpen },
  { id: 'statements', label: 'Trial Balance, P&L & B/S', icon: Scale },
  { id: 'compliance', label: 'GST Returns & TDS', icon: Calculator },
  { id: 'banking', label: 'Banking, BRS & Ageing', icon: Coins },
  { id: 'costing', label: 'Cost Centres & Budgets', icon: Building2 },
];

export default function FinanceSuite({ activeTab = 'gateway', onTabChange, request, products = [], featureFlags = {}, company = null }) {
  const [tab, setTab] = useState(activeTab);
  const [boot, setBoot] = useState(null);
  const [lastInvoice, setLastInvoice] = useState(null);
  const [gstData, setGstData] = useState(null);
  const [tdsData, setTdsData] = useState(null);
  const [brsData, setBrsData] = useState(null);
  const [costData, setCostData] = useState([]);
  const [budgetData, setBudgetData] = useState([]);
  const [ledgerStmt, setLedgerStmt] = useState(null);
  const [selectedLedgerId, setSelectedLedgerId] = useState('');
  const [stmtMode, setStmtMode] = useState('trial');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [filteredStmt, setFilteredStmt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  // Voucher composer state
  const [vType, setVType] = useState('Payment');
  const [vDate, setVDate] = useState(todayISO());
  const [vRef, setVRef] = useState('');
  const [vNarration, setVNarration] = useState('');
  const [vOptional, setVOptional] = useState(false);
  const [vDayFilter, setVDayFilter] = useState('');
  const [vEntries, setVEntries] = useState([
    { ledgerId: '', type: 'Dr', amount: '', billType: 'On Account', billRef: '', costCentreId: '', instrumentNo: '' },
    { ledgerId: '', type: 'Cr', amount: '', billType: 'On Account', billRef: '', costCentreId: '', instrumentNo: '' },
  ]);

  // GST Item Invoice state
  const [invType, setInvType] = useState('Sales');
  const [invDate, setInvDate] = useState(todayISO());
  const [invParty, setInvParty] = useState('');
  const [invAcct, setInvAcct] = useState('');
  const [invGstType, setInvGstType] = useState('intra');
  const [invPlace, setInvPlace] = useState('');
  const [invRef, setInvRef] = useState('');
  const [invDue, setInvDue] = useState('');
  const [invTdsSec, setInvTdsSec] = useState('');
  const [invTdsAmt, setInvTdsAmt] = useState('0');
  const [invLines, setInvLines] = useState([
    { productId: '', description: '', hsnCode: '8483', quantity: 1, unit: 'pcs', rate: 0, discountPercent: 0, gstRate: 18 },
  ]);
  const [linkOpts, setLinkOpts] = useState({ purchaseOrders: [], goodsReceipts: [], salesOrders: [], dispatches: [] });
  const [linkedPoId, setLinkedPoId] = useState('');
  const [linkedGrnId, setLinkedGrnId] = useState('');
  const [linkedSoId, setLinkedSoId] = useState('');
  const [linkedDispId, setLinkedDispId] = useState('');
  const [editingVoucher, setEditingVoucher] = useState(null);

  // Ledger & Group creation state
  const [newLedger, setNewLedger] = useState({
    name: '',
    groupId: '',
    openingBalance: 0,
    openingType: 'Dr',
    gstin: '',
    state: '',
    gstRegistrationType: 'Regular',
    maintainBillByBill: false,
    bankName: '',
    bankAccountNumber: '',
    ifsc: '',
  });
  const [newGroup, setNewGroup] = useState({ name: '', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: false });
  const [newBudget, setNewBudget] = useState({ name: '', periodStart: todayISO(), periodEnd: todayISO(), groupId: '', amount: '' });

  useEffect(() => {
    setTab(activeTab);
  }, [activeTab]);

  async function loadTabReports(targetTab = tab, force = false) {
    const finAdv = featureFlags?.financeAdvanced !== false;
    const jobs = [];
    if ((targetTab === 'compliance' || targetTab === 'invoices') && (force || !gstData)) {
      jobs.push(request('/finance/reports/gst').then((r) => setGstData(r)));
    }
    if (targetTab === 'invoices' && (force || !linkOpts.purchaseOrders.length && !linkOpts.salesOrders.length)) {
      jobs.push(request('/finance/link-options').then((r) => setLinkOpts(r || { purchaseOrders: [], goodsReceipts: [], salesOrders: [], dispatches: [] })).catch(() => {}));
    }
    if (targetTab === 'compliance' && (force || !tdsData)) {
      jobs.push(request('/finance/reports/tds').then((r) => setTdsData(r)));
    }
    if (finAdv && targetTab === 'banking' && (force || !brsData)) {
      jobs.push(request('/finance/brs').then((r) => setBrsData(r)));
    }
    if (finAdv && targetTab === 'costing' && (force || !costData.length)) {
      jobs.push(
        request('/finance/reports/cost-centres').then((r) => setCostData(r?.items || [])),
        request('/finance/reports/budget-variance').then((r) => setBudgetData(r?.items || [])),
      );
    }
    if (jobs.length) await Promise.all(jobs);
  }

  async function loadAll(forceReports = true) {
    setBusy(true);
    setErr('');
    try {
      const b = await request('/finance/bootstrap');
      setBoot(b);
      if (!newLedger.groupId && b.groups?.length) {
        setNewLedger((prev) => ({ ...prev, groupId: b.groups[0]._id }));
      }
      if (!invAcct && b.ledgers?.length) {
        const salesL = b.ledgers.find((l) => l.name === 'Sales A/c');
        if (salesL) setInvAcct(salesL._id);
      }
      if (forceReports) {
        await loadTabReports(tab, true);
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadAll(true);
    const onEntityCreated = () => loadAll(false);
    window.addEventListener('sp-entity-created', onEntityCreated);
    return () => window.removeEventListener('sp-entity-created', onEntityCreated);
  }, []);

  useEffect(() => {
    loadTabReports(tab, false).catch(() => {});
  }, [tab]);

  function switchTab(next) {
    setTab(next);
    onTabChange?.(next);
  }

  async function postAction(fn, okMsg, { skipFullReload = false } = {}) {
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      await fn();
      if (okMsg) setNotice(okMsg);
      setBusy(false);
      if (!skipFullReload) {
        void loadAll(tab !== 'gateway' && tab !== 'vouchers' && tab !== 'masters' && tab !== 'statements');
      }
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  }

  const ledgers = boot?.ledgers || [];
  const groups = boot?.groups || [];
  const costCentres = boot?.costCentres || [];
  const vouchers = boot?.vouchers || [];
  const summary = filteredStmt || boot?.summary;
  const outstandings = filteredStmt?.outstandings || boot?.outstandings;

  const gstInvoicesList = (gstData?.vouchers?.length ? gstData.vouchers : vouchers.filter((v) => ['Sales', 'Purchase', 'Credit Note', 'Debit Note'].includes(v.voucherType)));
  const gstConsolidatedRows = (() => {
    let sumTaxable = 0, sumCgst = 0, sumSgst = 0, sumIgst = 0, sumTotal = 0;
    const body = gstInvoicesList.map((v) => {
      const lines = v.inventoryLines || [];
      const taxable = lines.reduce((s, l) => s + Number(l.taxableAmount || 0), 0);
      const cgst = lines.reduce((s, l) => s + Number(l.cgst || 0), 0);
      const sgst = lines.reduce((s, l) => s + Number(l.sgst || 0), 0);
      const igst = lines.reduce((s, l) => s + Number(l.igst || 0), 0);
      const tax = cgst + sgst + igst;
      const total = lines.reduce((s, l) => s + Number(l.total || 0), 0) || (v.entries || []).filter((e) => e.type === 'Dr').reduce((s, e) => s + e.amount, 0);
      sumTaxable += taxable;
      sumCgst += cgst;
      sumSgst += sgst;
      sumIgst += igst;
      sumTotal += total;
      return [
        fmtDate(v.date),
        v.voucherNumber,
        v.voucherType,
        v.partyLedgerId?.name || 'Party',
        v.partyLedgerId?.gstin || 'Unregistered',
        v.placeOfSupply || v.partyLedgerId?.state || '—',
        Math.round(taxable * 100) / 100,
        Math.round(cgst * 100) / 100,
        Math.round(sgst * 100) / 100,
        Math.round(igst * 100) / 100,
        Math.round(tax * 100) / 100,
        Math.round(total * 100) / 100,
        v.status || 'posted',
      ];
    });
    if (body.length) {
      body.push([
        'TOTAL',
        `${body.length} Invoices`,
        '',
        '',
        '',
        '',
        Math.round(sumTaxable * 100) / 100,
        Math.round(sumCgst * 100) / 100,
        Math.round(sumSgst * 100) / 100,
        Math.round(sumIgst * 100) / 100,
        Math.round((sumCgst + sumSgst + sumIgst) * 100) / 100,
        Math.round(sumTotal * 100) / 100,
        '',
      ]);
    }
    return body;
  })();

  const drTotal = vEntries.filter((e) => e.type === 'Dr').reduce((s, e) => s + Number(e.amount || 0), 0);
  const crTotal = vEntries.filter((e) => e.type === 'Cr').reduce((s, e) => s + Number(e.amount || 0), 0);
  const voucherBalanced = vOptional || vType === 'Memo' || (drTotal > 0 && Math.abs(drTotal - crTotal) < 0.01);

  const invTotals = invLines.reduce(
    (acc, l) => {
      const taxable = Number(l.quantity || 0) * Number(l.rate || 0) * (1 - Number(l.discountPercent || 0) / 100);
      const tax = invGstType === 'exempt' ? 0 : (taxable * Number(l.gstRate || 0)) / 100;
      return {
        taxable: acc.taxable + taxable,
        tax: acc.tax + tax,
        total: acc.total + taxable + tax,
      };
    },
    { taxable: 0, tax: 0, total: 0 },
  );

  const chartData = summary
    ? [
        { name: 'Sales', amount: summary.profitAndLoss.sales },
        { name: 'Direct Exp', amount: summary.profitAndLoss.purchases + summary.profitAndLoss.directExpenses },
        { name: 'Indirect Exp', amount: summary.profitAndLoss.indirectExpenses },
        { name: 'Net Profit', amount: Math.max(0, summary.profitAndLoss.netProfit) },
        { name: 'Receivables', amount: outstandings?.totalReceivable || 0 },
        { name: 'Payables', amount: outstandings?.totalPayable || 0 },
      ]
    : [];

  async function viewLedgerStatement(ledgerId) {
    if (!ledgerId) return;
    setSelectedLedgerId(ledgerId);
    setBusy(true);
    try {
      setLedgerStmt(await request(`/finance/reports/ledger/${ledgerId}`));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="suite-wrap">
      <section className="panel suite-header">
        <div>
          <span className="eyebrow">TALLY-GRADE ACCOUNTING &amp; STATUTORY COMPLIANCE</span>
          <h2>Finance, Accounting &amp; GST Suite</h2>
          <p className="muted">
            Double-entry vouchers, Chart of Accounts, GST Tax Invoicing, Trial Balance, Profit &amp; Loss, Balance Sheet, GSTR-1/2B/3B, TDS, BRS &amp; Cost Centres.
          </p>
        </div>
        <button type="button" className="small" onClick={loadAll} disabled={busy}>
          <RefreshCw size={14} /> Refresh Books
        </button>
      </section>

      <div className="suite-tabs" role="tablist">
        {FIN_TABS.filter((t) => featureFlags?.financeAdvanced !== false || !['banking', 'costing'].includes(t.id)).map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} type="button" className={tab === t.id ? 'active' : ''} onClick={() => switchTab(t.id)}>
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}
      {notice && <div className="success-message banner" onClick={() => setNotice('')}>{notice} <span>×</span></div>}

      {/* 1. GATEWAY OF TALLY */}
      {tab === 'gateway' && (
        <>
          <div className="metrics">
            <div className="metric">
              <span>Sales Turnover</span>
              <strong className="num">{money(summary?.profitAndLoss?.sales)}</strong>
              <small>Gross Profit: {money(summary?.profitAndLoss?.grossProfit)}</small>
            </div>
            <div className="metric">
              <span>Net Profit / (Loss)</span>
              <strong className={`num ${(summary?.profitAndLoss?.netProfit || 0) >= 0 ? 'positive' : 'danger'}`}>
                {money(summary?.profitAndLoss?.netProfit)}
              </strong>
              <small>Margin: {summary?.ratios?.netProfitMargin ?? '—'}%</small>
            </div>
            <div className="metric">
              <span>Cash &amp; Bank Balance</span>
              <strong className="num">{money(summary?.ratios?.cashAndBank)}</strong>
              <small>Working Capital: {money(summary?.ratios?.workingCapital)}</small>
            </div>
            <div className="metric">
              <span>Receivables / Payables</span>
              <strong className="num">{money(outstandings?.totalReceivable)}</strong>
              <small>Payables: {money(outstandings?.totalPayable)}</small>
            </div>
          </div>

          <div className="columns">
            <section className="panel">
              <h3>Tally Financial Overview</h3>
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => money(v)} />
                    <Bar dataKey="amount" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="panel">
              <h3>Gateway Shortcuts (Tally Keys)</h3>
              <div className="shortcut-grid">
                {[
                  ['F4 · Contra', () => { setVType('Contra'); switchTab('vouchers'); }],
                  ['F5 · Payment', () => { setVType('Payment'); switchTab('vouchers'); }],
                  ['F6 · Receipt', () => { setVType('Receipt'); switchTab('vouchers'); }],
                  ['F7 · Journal', () => { setVType('Journal'); switchTab('vouchers'); }],
                  ['F8 · GST Sales Invoice', () => { setInvType('Sales'); switchTab('invoices'); }],
                  ['F9 · GST Purchase Bill', () => { setInvType('Purchase'); switchTab('invoices'); }],
                  ['Trial Balance', () => { setStmtMode('trial'); switchTab('statements'); }],
                  ['Profit & Loss A/c', () => { setStmtMode('pl'); switchTab('statements'); }],
                  ['Balance Sheet', () => { setStmtMode('bs'); switchTab('statements'); }],
                  ['GSTR-3B & TDS', () => switchTab('compliance')],
                  ...(featureFlags?.financeAdvanced !== false
                    ? [
                        ['Bank Reconciliation', () => switchTab('banking')],
                        ['Cost Centres & Budgets', () => switchTab('costing')],
                      ]
                    : []),
                ].map(([label, fn]) => (
                  <button key={label} type="button" className="shortcut-btn" onClick={fn}>
                    {label}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {/* 2. VOUCHERS & DAY BOOK */}
      {tab === 'vouchers' && (
        <>
          <form
            className="panel form"
            onSubmit={(e) => {
              e.preventDefault();
              postAction(async () => {
                const created = await request('/finance/vouchers', 'POST', {
                  voucherType: vType,
                  date: vDate,
                  referenceNumber: vRef,
                  narration: vNarration,
                  isOptional: vOptional,
                  entries: vEntries.map((x) => ({
                    ledgerId: x.ledgerId,
                    type: x.type,
                    amount: Number(x.amount),
                    billType: x.billType,
                    billRef: x.billRef,
                    costCentreId: x.costCentreId || undefined,
                    instrumentNo: x.instrumentNo,
                  })),
                });
                if (created?._id) {
                  setBoot((prev) => prev ? { ...prev, vouchers: [created, ...(prev.vouchers || [])] } : prev);
                }
                setVNarration('');
                setVRef('');
                setVEntries([
                  { ledgerId: '', type: 'Dr', amount: '', billType: 'On Account', billRef: '', costCentreId: '', instrumentNo: '' },
                  { ledgerId: '', type: 'Cr', amount: '', billType: 'On Account', billRef: '', costCentreId: '', instrumentNo: '' },
                ]);
              }, `${vType} voucher posted to books.`);
            }}
          >
            <div className="section-heading">
              <h3>Create Accounting Voucher (Double-Entry)</h3>
              <span className={`pill ${voucherBalanced ? 'pill-ok' : 'pill-warn'}`}>
                {voucherBalanced ? `Balanced: ${money(drTotal)}` : `Dr ${money(drTotal)} ≠ Cr ${money(crTotal)}`}
              </span>
            </div>
            <div className="form-grid" style={{ marginTop: 14 }}>
              <label>
                Voucher Type
                <select value={vType} onChange={(e) => setVType(e.target.value)}>
                  {['Contra', 'Payment', 'Receipt', 'Journal', 'Sales', 'Purchase', 'Credit Note', 'Debit Note', 'Memo'].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Voucher Date
                <input type="date" required value={vDate} onChange={(e) => setVDate(e.target.value)} />
              </label>
              <label>
                Reference / Bill No
                <input value={vRef} onChange={(e) => setVRef(e.target.value)} placeholder="CHQ-104 / BILL-88" />
              </label>
            </div>

            <div className="tablewrap" style={{ marginBottom: 14 }}>
              <table>
                <thead>
                  <tr>
                    <th>Dr / Cr</th>
                    <th>Ledger Account</th>
                    <th>Amount (₹)</th>
                    <th>Bill Ref Type</th>
                    <th>Ref Name</th>
                    <th>Cost Centre</th>
                    <th>Cheque / UTR</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {vEntries.map((row, i) => (
                    <tr key={i}>
                      <td style={{ minWidth: 105 }}>
                        <select
                          value={row.type}
                          onChange={(e) =>
                            setVEntries((arr) => arr.map((x, idx) => (idx === i ? { ...x, type: e.target.value } : x)))
                          }
                        >
                          <option value="Dr">Dr</option>
                          <option value="Cr">Cr</option>
                        </select>
                      </td>
                      <td style={{ minWidth: 240 }}>
                        <SearchSelect
                          required
                          request={request}
                          createType="ledger"
                          createLabel="Ledger / Party"
                          createDefaults={{ groups }}
                          value={row.ledgerId}
                          onChange={(e) =>
                            setVEntries((arr) => arr.map((x, idx) => (idx === i ? { ...x, ledgerId: e.target.value } : x)))
                          }
                        >
                          <option value="">Select ledger</option>
                          {ledgers.map((l) => (
                            <option key={l._id} value={l._id}>
                              {l.name} ({l.groupId?.name})
                            </option>
                          ))}
                        </SearchSelect>
                      </td>
                      <td style={{ minWidth: 155 }}>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          value={row.amount}
                          onChange={(e) =>
                            setVEntries((arr) => arr.map((x, idx) => (idx === i ? { ...x, amount: e.target.value } : x)))
                          }
                        />
                      </td>
                      <td style={{ minWidth: 155 }}>
                        <select
                          value={row.billType}
                          onChange={(e) =>
                            setVEntries((arr) => arr.map((x, idx) => (idx === i ? { ...x, billType: e.target.value } : x)))
                          }
                        >
                          {['On Account', 'New Ref', 'Agst Ref', 'Advance'].map((b) => (
                            <option key={b}>{b}</option>
                          ))}
                        </select>
                      </td>
                      <td style={{ minWidth: 200 }}>
                        {(() => {
                          const openBills = row.ledgerId
                            ? [
                                ...(outstandings?.receivables || []),
                                ...(outstandings?.payables || []),
                              ].filter((b) => String(b.ledgerId) === String(row.ledgerId))
                            : [];
                          return (
                            <div style={{ display: 'grid', gap: 4 }}>
                              {openBills.length > 0 && (
                                <select
                                  aria-label="Select pending bill reference"
                                  value={openBills.some((b) => b.billRef === row.billRef) ? row.billRef : ''}
                                  onChange={(e) => {
                                    const refVal = e.target.value;
                                    const picked = openBills.find((b) => b.billRef === refVal);
                                    if (!picked) return;
                                    if (!vRef) setVRef(picked.billRef);
                                    setVEntries((arr) =>
                                      arr.map((x, idx) => {
                                        if (idx === i) {
                                          return {
                                            ...x,
                                            billType: 'Agst Ref',
                                            billRef: picked.billRef,
                                            amount: String(picked.pendingAmount),
                                          };
                                        }
                                        // Mirror amount to the opposite empty Dr/Cr row automatically (Tally-style)
                                        if (arr.length === 2 && x.type !== row.type && !x.amount) {
                                          return { ...x, amount: String(picked.pendingAmount) };
                                        }
                                        return x;
                                      }),
                                    );
                                  }}
                                  style={{ fontSize: 12, padding: '4px 6px', borderColor: '#3b82f6' }}
                                >
                                  <option value="">Pick pending bill ({openBills.length})…</option>
                                  {openBills.map((b) => (
                                    <option key={b.billRef} value={b.billRef}>
                                      {b.billRef} · {money(b.pendingAmount)}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <input
                                value={row.billRef}
                                placeholder="EXP-25/26-001"
                                onChange={(e) =>
                                  setVEntries((arr) => arr.map((x, idx) => (idx === i ? { ...x, billRef: e.target.value } : x)))
                                }
                              />
                            </div>
                          );
                        })()}
                      </td>
                      <td style={{ minWidth: 165 }}>
                        <select
                          value={row.costCentreId}
                          onChange={(e) =>
                            setVEntries((arr) => arr.map((x, idx) => (idx === i ? { ...x, costCentreId: e.target.value } : x)))
                          }
                        >
                          <option value="">None</option>
                          {costCentres.map((c) => (
                            <option key={c._id} value={c._id}>{c.name}</option>
                          ))}
                        </select>
                      </td>
                      <td style={{ minWidth: 160 }}>
                        <input
                          value={row.instrumentNo}
                          placeholder="UTR / Chq"
                          onChange={(e) =>
                            setVEntries((arr) => arr.map((x, idx) => (idx === i ? { ...x, instrumentNo: e.target.value } : x)))
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="small"
                          disabled={vEntries.length <= 2}
                          onClick={() => setVEntries((arr) => arr.filter((_, idx) => idx !== i))}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="form-grid">
              <label style={{ gridColumn: 'span 2' }}>
                Narration
                <input value={vNarration} onChange={(e) => setVNarration(e.target.value)} placeholder="Being payment made against..." />
              </label>
              <label style={{ alignSelf: 'end', display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" style={{ width: 18, minHeight: 18 }} checked={vOptional} onChange={(e) => setVOptional(e.target.checked)} />
                Optional / Memorandum Voucher
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="small"
                onClick={() =>
                  setVEntries((arr) => [
                    ...arr,
                    { ledgerId: '', type: drTotal > crTotal ? 'Cr' : 'Dr', amount: Math.abs(drTotal - crTotal) || '', billType: 'On Account', billRef: '', costCentreId: '', instrumentNo: '' },
                  ])
                }
              >
                + Add Line
              </button>
              <button className="primary" disabled={busy || !voucherBalanced}>
                <Plus size={16} /> Post {vType} Voucher
              </button>
            </div>
          </form>

          <section className="panel">
            <div className="section-heading" style={{ flexWrap: 'wrap' }}>
              <h3>Day Book ({vouchers.length} vouchers)</h3>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <ExportBar
                  compact
                  filename="DayBook_Vouchers"
                  title="Tally Day Book"
                  sheetName="DayBook"
                  company={company}
                  headers={['Date', 'Voucher No', 'Type', 'Particulars', 'Amount (INR)', 'Status', 'Narration']}
                  rows={vouchers
                    .filter((v) => !vDayFilter || v.voucherType === vDayFilter)
                    .map((v) => [
                      fmtDate(v.date),
                      v.voucherNumber,
                      v.voucherType,
                      (v.entries || []).map((e) => `${e.type} ${e.ledgerId?.name || 'Ledger'} ${e.amount}`).join(' | '),
                      (v.entries || []).filter((e) => e.type === 'Dr').reduce((s, e) => s + e.amount, 0),
                      v.status,
                      v.narration || '',
                    ])}
                />
                <select style={{ width: 200 }} value={vDayFilter} onChange={(e) => setVDayFilter(e.target.value)}>
                  <option value="">All Voucher Types</option>
                  {['Contra', 'Payment', 'Receipt', 'Journal', 'Sales', 'Purchase', 'Credit Note', 'Debit Note', 'Memo'].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="tablewrap" style={{ marginTop: 14 }}>
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Voucher No</th>
                    <th>Type</th>
                    <th>Particulars (Dr / Cr)</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {vouchers
                    .filter((v) => !vDayFilter || v.voucherType === vDayFilter)
                    .map((v) => {
                      const amt = (v.entries || []).filter((e) => e.type === 'Dr').reduce((s, e) => s + e.amount, 0);
                      return (
                        <tr key={v._id}>
                          <td>{fmtDate(v.date)}</td>
                          <td className="mono">{v.voucherNumber}</td>
                          <td><span className="pill">{v.voucherType}</span></td>
                          <td>
                            {(v.entries || []).map((e, idx) => (
                              <div key={idx}>
                                <strong>{e.type}</strong> {e.ledgerId?.name || 'Ledger'} — {money(e.amount)}
                              </div>
                            ))}
                            {v.narration && <small className="muted">{v.narration}</small>}
                          </td>
                          <td className="num"><strong>{money(amt)}</strong></td>
                          <td>{v.status === 'cancelled' ? <span className="danger">Cancelled</span> : v.isOptional ? 'Optional' : 'Posted'}</td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="small"
                                onClick={() =>
                                  generateTaxInvoicePDF({
                                    voucher: v,
                                    company,
                                    partyLedger: ledgers.find((l) => l._id === (v.partyLedgerId?._id || v.partyLedgerId)),
                                    mode: 'download',
                                  })
                                }
                              >
                                <Download size={12} /> PDF
                              </button>
                              <button
                                type="button"
                                className="small"
                                onClick={() =>
                                  generateTaxInvoicePDF({
                                    voucher: v,
                                    company,
                                    partyLedger: ledgers.find((l) => l._id === (v.partyLedgerId?._id || v.partyLedgerId)),
                                    mode: 'print',
                                  })
                                }
                              >
                                <Printer size={12} /> Print
                              </button>
                              {v.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  className="small"
                                  onClick={() => postAction(() => request(`/finance/vouchers/${v._id}/cancel`, 'PATCH'), 'Voucher cancelled.')}
                                >
                                  Cancel
                                </button>
                              )}
                              <button
                                type="button"
                                className="small"
                                onClick={() => setEditingVoucher({ ...v, date: v.date ? new Date(v.date).toISOString().slice(0, 10) : todayISO() })}
                                title="Edit voucher"
                              >
                                <Pencil size={12} /> Edit
                              </button>
                              <button
                                type="button"
                                className="small"
                                style={{ color: '#b91c1c' }}
                                onClick={() => {
                                  if (window.confirm(`Delete voucher ${v.voucherNumber}? Linked GRNs/Dispatches will be unlocked.`)) {
                                    postAction(async () => {
                                      await request(`/finance/vouchers/${v._id}`, 'DELETE');
                                      setBoot((prev) => prev ? { ...prev, vouchers: (prev.vouchers || []).filter((x) => x._id !== v._id) } : prev);
                                    }, `Voucher ${v.voucherNumber} deleted.`);
                                  }
                                }}
                                title="Delete voucher"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </section>
          <EditRecordModal
            open={Boolean(editingVoucher)}
            title={`Edit Voucher ${editingVoucher?.voucherNumber || ''}`}
            fields={[
              { name: 'voucherNumber', label: 'Voucher No', required: true },
              { name: 'date', label: 'Date', type: 'date', required: true },
              { name: 'referenceNumber', label: 'Reference / Bill No' },
              { name: 'placeOfSupply', label: 'Place of Supply' },
              { name: 'narration', label: 'Narration', type: 'textarea', full: true },
            ]}
            initial={editingVoucher || {}}
            busy={busy}
            onClose={() => setEditingVoucher(null)}
            onSave={async (payload) => {
              await postAction(async () => {
                const updated = await request(`/finance/vouchers/${editingVoucher._id}`, 'PATCH', payload);
                setBoot((prev) => prev ? { ...prev, vouchers: (prev.vouchers || []).map((x) => (x._id === editingVoucher._id ? updated : x)) } : prev);
                setEditingVoucher(null);
              }, 'Voucher updated.');
            }}
          />
        </>
      )}

      {/* 3. GST TAX INVOICING */}
      {tab === 'invoices' && (
        <>
        <form
          className="panel form"
          onSubmit={(e) => {
            e.preventDefault();
            postAction(async () => {
              const created = await request('/finance/vouchers/invoice', 'POST', {
                voucherType: invType,
                date: invDate,
                partyLedgerId: invParty,
                accountLedgerId: invAcct,
                gstType: invGstType,
                placeOfSupply: invPlace,
                referenceNumber: invRef,
                dueDate: invDue || undefined,
                tdsSection: invTdsSec,
                tdsAmount: Number(invTdsAmt || 0),
                linkedPurchaseOrderId: linkedPoId || undefined,
                linkedGrnIds: linkedGrnId ? [linkedGrnId] : [],
                linkedSalesOrderId: linkedSoId || undefined,
                linkedDispatchIds: linkedDispId ? [linkedDispId] : [],
                items: invLines.map((l) => ({
                  ...l,
                  productId: l.productId || undefined,
                  quantity: Number(l.quantity),
                  rate: Number(l.rate),
                  discountPercent: Number(l.discountPercent || 0),
                  gstRate: Number(l.gstRate || 0),
                })),
              });
              setLastInvoice(created);
              if (created?._id) {
                setBoot((prev) => prev ? { ...prev, vouchers: [created, ...(prev.vouchers || [])] } : prev);
              }
              setInvRef('');
              setInvTdsAmt('0');
              setLinkedPoId('');
              setLinkedGrnId('');
              setLinkedSoId('');
              setLinkedDispId('');
            }, `${invType} GST invoice posted & ready to print or download as PDF.`);
          }}
        >
          <div className="section-heading">
            <h3>Tally Item Invoice Builder (Auto CGST / SGST / IGST &amp; Bill-wise Posting)</h3>
            <strong className="num">Grand Total: {money(invTotals.total - Number(invTdsAmt || 0))}</strong>
          </div>

          {/* TALLY-STYLE ORDER / GRN / DISPATCH AUTO-FILL */}
          <div className="selected-product-info" style={{ marginTop: 12, padding: '12px 14px', display: 'grid', gap: 10 }}>
            <strong style={{ fontSize: 13 }}>
              {invType === 'Purchase' || invType === 'Debit Note'
                ? 'Link Purchase Order & GRN (auto-loads Supplier, Product, Qty & Rate)'
                : 'Link Sales Order & Dispatch (auto-loads Customer, Product, Qty & Rate)'}
            </strong>
            <div className="form-grid" style={{ margin: 0 }}>
              {invType === 'Purchase' || invType === 'Debit Note' ? (
                <>
                  <label>
                    Purchase Order (PO)
                    <select
                      value={linkedPoId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setLinkedPoId(pid);
                        setLinkedGrnId('');
                        const po = (linkOpts.purchaseOrders || []).find((x) => String(x._id) === String(pid));
                        if (!po) return;
                        if (po.partyLedgerId) setInvParty(String(po.partyLedgerId));
                        if (!invRef) setInvRef(po.poNumber || '');
                        if (po.lines?.length) {
                          setInvLines(
                            po.lines.map((l) => ({
                              productId: String(l.productId || ''),
                              description: l.productName || 'Item',
                              hsnCode: '8483',
                              quantity: Number(l.quantity || 1),
                              unit: l.productUnit || 'pcs',
                              rate: Number(l.unitCost || 0),
                              discountPercent: 0,
                              gstRate: 18,
                            })),
                          );
                        }
                      }}
                    >
                      <option value="">-- Optional: Select PO --</option>
                      {(linkOpts.purchaseOrders || []).map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.poNumber} · {p.supplierName || 'Supplier'} · {(p.lines || []).length} item(s)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    GRN (Goods Receipt)
                    <select
                      value={linkedGrnId}
                      onChange={(e) => {
                        const gid = e.target.value;
                        setLinkedGrnId(gid);
                        const grn = (linkOpts.goodsReceipts || []).find((x) => String(x._id) === String(gid));
                        if (!grn) return;
                        if (grn.purchaseOrderId) setLinkedPoId(String(grn.purchaseOrderId));
                        if (grn.partyLedgerId) setInvParty(String(grn.partyLedgerId));
                        setInvRef(grn.challanNumber || grn.grnNumber || invRef);
                        if (grn.lines?.length) {
                          setInvLines(
                            grn.lines.map((l) => ({
                              productId: String(l.productId || ''),
                              description: l.productName || 'Item',
                              hsnCode: '8483',
                              quantity: Number(l.quantity || 1),
                              unit: l.productUnit || 'pcs',
                              rate: Number(l.unitCost || 0),
                              discountPercent: 0,
                              gstRate: 18,
                            })),
                          );
                        }
                      }}
                    >
                      <option value="">-- Optional: Select GRN --</option>
                      {(linkOpts.goodsReceipts || [])
                        .filter((g) => !linkedPoId || String(g.purchaseOrderId) === String(linkedPoId))
                        .map((g) => (
                          <option key={g._id} value={g._id}>
                            {g.grnNumber}{g.poNumber ? ` (${g.poNumber})` : ''} · {g.supplierName || 'Supplier'} · {g.status}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Sales Order (SO)
                    <select
                      value={linkedSoId}
                      onChange={(e) => {
                        const sid = e.target.value;
                        setLinkedSoId(sid);
                        setLinkedDispId('');
                        const so = (linkOpts.salesOrders || []).find((x) => String(x._id) === String(sid));
                        if (!so) return;
                        if (so.partyLedgerId) setInvParty(String(so.partyLedgerId));
                        if (!invRef) setInvRef(so.orderNumber || '');
                        setInvLines([
                          {
                            productId: String(so.productId || ''),
                            description: so.productName || 'Item',
                            hsnCode: '8483',
                            quantity: Number(so.quantity || 1),
                            unit: so.productUnit || 'pcs',
                            rate: Number(so.unitPrice || 0),
                            discountPercent: 0,
                            gstRate: 18,
                          },
                        ]);
                      }}
                    >
                      <option value="">-- Optional: Select Sales Order --</option>
                      {(linkOpts.salesOrders || []).map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.orderNumber} · {s.customerName || 'Customer'} · {s.productName || 'Item'} ({s.quantity})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Dispatch Note
                    <select
                      value={linkedDispId}
                      onChange={(e) => {
                        const did = e.target.value;
                        setLinkedDispId(did);
                        const disp = (linkOpts.dispatches || []).find((x) => String(x._id) === String(did));
                        if (!disp) return;
                        if (disp.orderId) setLinkedSoId(String(disp.orderId));
                        if (disp.partyLedgerId) setInvParty(String(disp.partyLedgerId));
                        setInvRef(disp.dispatchNumber || invRef);
                        setInvLines([
                          {
                            productId: String(disp.productId || ''),
                            description: disp.productName || 'Item',
                            hsnCode: '8483',
                            quantity: Number(disp.quantity || 1),
                            unit: disp.productUnit || 'pcs',
                            rate: Number(disp.unitPrice || 0),
                            discountPercent: 0,
                            gstRate: 18,
                          },
                        ]);
                      }}
                    >
                      <option value="">-- Optional: Select Dispatch --</option>
                      {(linkOpts.dispatches || [])
                        .filter((d) => !linkedSoId || String(d.orderId) === String(linkedSoId))
                        .map((d) => (
                          <option key={d._id} value={d._id}>
                            {d.dispatchNumber}{d.orderNumber ? ` (${d.orderNumber})` : ''} · {d.productName || 'Item'} ({d.quantity}) · {d.status}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
            </div>
          </div>
          <div className="form-grid" style={{ marginTop: 14 }}>
            <label>
              Invoice Type
              <select value={invType} onChange={(e) => {
                const nextType = e.target.value;
                setInvType(nextType);
                setLinkedPoId('');
                setLinkedGrnId('');
                setLinkedSoId('');
                setLinkedDispId('');
                const acctName = nextType === 'Purchase' || nextType === 'Debit Note' ? 'Purchase A/c' : 'Sales A/c';
                const matchedAcct = ledgers.find((l) => l.name === acctName);
                if (matchedAcct) setInvAcct(matchedAcct._id);
              }}>
                <option value="Sales">F8 · Sales Tax Invoice</option>
                <option value="Purchase">F9 · Purchase Bill (ITC)</option>
                <option value="Credit Note">Alt+F6 · Credit Note</option>
                <option value="Debit Note">Alt+F5 · Debit Note</option>
              </select>
            </label>
            <label>
              Invoice Date
              <input type="date" required value={invDate} onChange={(e) => setInvDate(e.target.value)} />
            </label>
            <label>
              Invoice / Supplier Bill No
              <input value={invRef} onChange={(e) => setInvRef(e.target.value)} placeholder="Auto if blank" />
            </label>
            <label>
              Party A/c Name (Debtor / Creditor)
              <SearchSelect
                required
                name="partyLedgerId"
                request={request}
                createType="party"
                createLabel="Party (Customer / Supplier)"
                createDefaults={{
                  groups,
                  groupName: invType === 'Purchase' || invType === 'Credit Note' ? 'Sundry Creditors' : 'Sundry Debtors',
                }}
                value={invParty}
                onChange={(e) => setInvParty(e.target.value)}
              >
                <option value="">Select party ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name} ({l.groupId?.name})
                  </option>
                ))}
              </SearchSelect>
            </label>
            <label>
              Sales / Purchase Ledger
              <SearchSelect
                required
                name="accountLedgerId"
                request={request}
                createType="ledger"
                createLabel="Sales / Purchase Ledger"
                createDefaults={{
                  groups,
                  groupName: invType === 'Purchase' ? 'Purchase Accounts' : 'Sales Accounts',
                }}
                value={invAcct}
                onChange={(e) => setInvAcct(e.target.value)}
              >
                <option value="">Select account ledger</option>
                {ledgers.map((l) => (
                  <option key={l._id} value={l._id}>{l.name}</option>
                ))}
              </SearchSelect>
            </label>
            <label>
              Supply Tax Type
              <select value={invGstType} onChange={(e) => setInvGstType(e.target.value)}>
                <option value="intra">Intra-State (CGST + SGST)</option>
                <option value="inter">Inter-State (IGST)</option>
                <option value="exempt">Exempt / Zero GST</option>
              </select>
            </label>
            <label>
              Place of Supply (State)
              <input value={invPlace} onChange={(e) => setInvPlace(e.target.value)} placeholder="Gujarat / Maharashtra" />
            </label>
            <label>
              Payment Due Date
              <input type="date" value={invDue} onChange={(e) => setInvDue(e.target.value)} />
            </label>
            <label>
              TDS Section / Amount (₹)
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={invTdsSec} onChange={(e) => setInvTdsSec(e.target.value)} placeholder="194C" style={{ minWidth: 110, maxWidth: 140 }} />
                <input type="number" min="0" step="0.01" value={invTdsAmt} onChange={(e) => setInvTdsAmt(e.target.value)} />
              </div>
            </label>
          </div>

          <div className="tablewrap" style={{ marginBottom: 14 }}>
            <table>
              <thead>
                <tr>
                  <th>Product (Optional)</th>
                  <th>Item Description</th>
                  <th>HSN/SAC</th>
                  <th>Qty</th>
                  <th>Rate (₹)</th>
                  <th>Disc %</th>
                  <th>GST %</th>
                  <th>Line Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {invLines.map((l, i) => {
                  const sub = Number(l.quantity || 0) * Number(l.rate || 0) * (1 - Number(l.discountPercent || 0) / 100);
                  const lineTotal = sub * (1 + (invGstType === 'exempt' ? 0 : Number(l.gstRate || 0)) / 100);
                  return (
                    <tr key={i}>
                      <td style={{ minWidth: 220 }}>
                        <SearchSelect
                          name="productId"
                          request={request}
                          createType="product"
                          createLabel="Product / Item"
                          value={l.productId}
                          onChange={(e) => {
                            const p = products.find((x) => x._id === e.target.value);
                            setInvLines((arr) =>
                              arr.map((row, idx) =>
                                idx === i
                                  ? {
                                      ...row,
                                      productId: e.target.value,
                                      description: p ? p.name : row.description,
                                      unit: p?.unit || row.unit,
                                    }
                                  : row,
                              ),
                            );
                          }}
                          onQuickCreated={(p) =>
                            setInvLines((arr) =>
                              arr.map((row, idx) =>
                                idx === i ? { ...row, productId: p._id, description: p.name, unit: p.unit || row.unit } : row,
                              ),
                            )
                          }
                        >
                          <option value="">Custom item</option>
                          {products.map((p) => (
                            <option key={p._id} value={p._id}>{p.sku} · {p.name}</option>
                          ))}
                        </SearchSelect>
                      </td>
                      <td style={{ minWidth: 220 }}>
                        <input
                          required
                          value={l.description}
                          onChange={(e) => setInvLines((arr) => arr.map((r, idx) => (idx === i ? { ...r, description: e.target.value } : r)))}
                        />
                      </td>
                      <td style={{ minWidth: 130 }}>
                        <input
                          value={l.hsnCode}
                          onChange={(e) => setInvLines((arr) => arr.map((r, idx) => (idx === i ? { ...r, hsnCode: e.target.value } : r)))}
                        />
                      </td>
                      <td style={{ minWidth: 120 }}>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          value={l.quantity}
                          onChange={(e) => setInvLines((arr) => arr.map((r, idx) => (idx === i ? { ...r, quantity: e.target.value } : r)))}
                        />
                      </td>
                      <td style={{ minWidth: 145 }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={l.rate}
                          onChange={(e) => setInvLines((arr) => arr.map((r, idx) => (idx === i ? { ...r, rate: e.target.value } : r)))}
                        />
                      </td>
                      <td style={{ minWidth: 110 }}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={l.discountPercent}
                          onChange={(e) => setInvLines((arr) => arr.map((r, idx) => (idx === i ? { ...r, discountPercent: e.target.value } : r)))}
                        />
                      </td>
                      <td style={{ minWidth: 115 }}>
                        <select
                          value={l.gstRate}
                          onChange={(e) => setInvLines((arr) => arr.map((r, idx) => (idx === i ? { ...r, gstRate: e.target.value } : r)))}
                        >
                          {[0, 3, 4, 5, 12, 12.5, 18, 28].map((r) => (
                            <option key={r} value={r}>{r}%</option>
                          ))}
                        </select>
                      </td>
                      <td className="num"><strong>{money(lineTotal)}</strong></td>
                      <td>
                        <button
                          type="button"
                          className="small"
                          disabled={invLines.length === 1}
                          onClick={() => setInvLines((arr) => arr.filter((_, idx) => idx !== i))}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="small"
                onClick={() =>
                  setInvLines((arr) => [...arr, { productId: '', description: '', hsnCode: '8483', quantity: 1, unit: 'pcs', rate: 0, discountPercent: 0, gstRate: 18 }])
                }
              >
                + Add Item Row
              </button>
              <button className="primary" disabled={busy}>
                <CheckCircle2 size={16} /> Post GST {invType}
              </button>
            </div>
            <div className="muted num">
              Taxable: <b>{money(invTotals.taxable)}</b> · Tax: <b>{money(invTotals.tax)}</b> · Net Payable/Receivable: <b>{money(invTotals.total - Number(invTdsAmt || 0))}</b>
            </div>
          </div>
        </form>

        {lastInvoice && (
          <section className="panel success-message" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <strong>Invoice Ready: {lastInvoice.voucherNumber}</strong> · {lastInvoice.voucherType} ({fmtDate(lastInvoice.date)})
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="primary"
                onClick={() =>
                  generateTaxInvoicePDF({
                    voucher: lastInvoice,
                    company,
                    partyLedger: ledgers.find((l) => l._id === (lastInvoice.partyLedgerId?._id || lastInvoice.partyLedgerId)),
                    mode: 'download',
                  })
                }
              >
                <Download size={15} /> Download Invoice PDF
              </button>
              <button
                type="button"
                className="small"
                onClick={() =>
                  generateTaxInvoicePDF({
                    voucher: lastInvoice,
                    company,
                    partyLedger: ledgers.find((l) => l._id === (lastInvoice.partyLedgerId?._id || lastInvoice.partyLedgerId)),
                    mode: 'print',
                  })
                }
              >
                <Printer size={15} /> Print Invoice
              </button>
            </div>
          </section>
        )}

        <section className="panel">
          <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
            <div>
              <h3>Posted Tax Invoices &amp; Bills (Individual PDF or Consolidated GST Report)</h3>
              <p className="muted">Download/Print any single customer Tax Invoice PDF, or export the consolidated GST register with CGST, SGST &amp; IGST totals.</p>
            </div>
            <ExportBar
              compact
              filename="Consolidated_GST_Report"
              title="Consolidated GST Tax Invoices & Bills Register"
              subtitle={`Outward Tax: ${money((gstData?.outward?.cgst || 0) + (gstData?.outward?.sgst || 0) + (gstData?.outward?.igst || 0))} | ITC: ${money((gstData?.inward?.cgst || 0) + (gstData?.inward?.sgst || 0) + (gstData?.inward?.igst || 0))}`}
              sheetName="ConsolidatedGST"
              orientation="landscape"
              company={company}
              headers={['Date', 'Invoice No', 'Type', 'Party Name', 'Party GSTIN', 'Place of Supply', 'Taxable (INR)', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Grand Total', 'Status']}
              rows={gstConsolidatedRows}
            />
          </div>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Date</th><th>Invoice No</th><th>Type</th><th>Party</th><th>Items</th><th>Amount</th><th>PDF / Print</th></tr></thead>
              <tbody>
                {vouchers
                  .filter((v) => ['Sales', 'Purchase', 'Credit Note', 'Debit Note'].includes(v.voucherType))
                  .map((v) => {
                    const amt = (v.inventoryLines || []).reduce((s, l) => s + Number(l.total || 0), 0) || (v.entries || []).filter((e) => e.type === 'Dr').reduce((s, e) => s + e.amount, 0);
                    return (
                      <tr key={v._id}>
                        <td>{fmtDate(v.date)}</td>
                        <td className="mono">{v.voucherNumber}</td>
                        <td><span className="pill">{v.voucherType}</span></td>
                        <td><strong>{v.partyLedgerId?.name || 'Party'}</strong><small style={{ display: 'block' }}>{v.partyLedgerId?.gstin || '—'}</small></td>
                        <td>{v.inventoryLines?.length || v.entries?.length || 0}</td>
                        <td className="num"><strong>{money(amt)}</strong></td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="small"
                              onClick={() =>
                                generateTaxInvoicePDF({
                                  voucher: v,
                                  company,
                                  partyLedger: ledgers.find((l) => l._id === (v.partyLedgerId?._id || v.partyLedgerId)),
                                  mode: 'download',
                                })
                              }
                            >
                              <Download size={12} /> PDF
                            </button>
                            <button
                              type="button"
                              className="small"
                              onClick={() =>
                                generateTaxInvoicePDF({
                                  voucher: v,
                                  company,
                                  partyLedger: ledgers.find((l) => l._id === (v.partyLedgerId?._id || v.partyLedgerId)),
                                  mode: 'print',
                                })
                              }
                            >
                              <Printer size={12} /> Print
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
        </>
      )}

      {/* 4. LEDGERS & ACCOUNT GROUPS */}
      {tab === 'masters' && (
        <>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h3>Chart of Accounts — Ledgers ({ledgers.length}) &amp; Groups ({groups.length})</h3>
                <p className="muted">Sync your existing StockPilot Customers (Sundry Debtors) and Suppliers (Sundry Creditors) into Tally ledgers in one click.</p>
              </div>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() =>
                  postAction(async () => {
                    const r = await request('/finance/ledgers/sync-parties', 'POST');
                    setNotice(`Synced ${r.synced} customer/supplier ledgers.`);
                  })
                }
              >
                Sync Customers &amp; Suppliers
              </button>
            </div>
          </section>

          <div className="columns">
            <form
              className="panel form"
              onSubmit={(e) => {
                e.preventDefault();
                postAction(async () => {
                  await request('/finance/ledgers', 'POST', {
                    ...newLedger,
                    openingBalance: Number(newLedger.openingBalance || 0),
                  });
                  setNewLedger((p) => ({ ...p, name: '', openingBalance: 0, gstin: '', bankName: '', bankAccountNumber: '', ifsc: '' }));
                }, 'Ledger created.');
              }}
            >
              <h3>Create Ledger</h3>
              <div className="form-grid">
                <label>
                  Ledger Name
                  <input required value={newLedger.name} onChange={(e) => setNewLedger((p) => ({ ...p, name: e.target.value }))} placeholder="HDFC Bank / Electricity Exp" />
                </label>
                <label>
                  Under Group
                  <SearchSelect required value={newLedger.groupId} onChange={(e) => setNewLedger((p) => ({ ...p, groupId: e.target.value }))}>
                    {groups.map((g) => (
                      <option key={g._id} value={g._id}>
                        {g.name} ({g.nature})
                      </option>
                    ))}
                  </SearchSelect>
                </label>
                <label>
                  Opening Balance (₹)
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={newLedger.openingBalance}
                      onChange={(e) => setNewLedger((p) => ({ ...p, openingBalance: e.target.value }))}
                    />
                    <select style={{ width: 80 }} value={newLedger.openingType} onChange={(e) => setNewLedger((p) => ({ ...p, openingType: e.target.value }))}>
                      <option value="Dr">Dr</option>
                      <option value="Cr">Cr</option>
                    </select>
                  </div>
                </label>
                <label>
                  GSTIN (if party)
                  <input value={newLedger.gstin} onChange={(e) => setNewLedger((p) => ({ ...p, gstin: e.target.value }))} placeholder="24AAAAA0000A1Z5" />
                </label>
                <label>
                  State
                  <input value={newLedger.state} onChange={(e) => setNewLedger((p) => ({ ...p, state: e.target.value }))} />
                </label>
                <label>
                  Bank A/c / IFSC (if bank)
                  <input value={newLedger.bankAccountNumber} onChange={(e) => setNewLedger((p) => ({ ...p, bankAccountNumber: e.target.value }))} placeholder="A/c number" />
                </label>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <input
                  type="checkbox"
                  style={{ width: 18, minHeight: 18 }}
                  checked={newLedger.maintainBillByBill}
                  onChange={(e) => setNewLedger((p) => ({ ...p, maintainBillByBill: e.target.checked }))}
                />
                Maintain balances bill-by-bill (for Debtors/Creditors ageing)
              </label>
              <button className="primary" disabled={busy}><Plus size={16} /> Save Ledger</button>
            </form>

            <form
              className="panel form"
              onSubmit={(e) => {
                e.preventDefault();
                postAction(async () => {
                  await request('/finance/groups', 'POST', newGroup);
                  setNewGroup({ name: '', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: false });
                }, 'Account group created.');
              }}
            >
              <h3>Create Sub-Group</h3>
              <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                <label>
                  Group Name
                  <input required value={newGroup.name} onChange={(e) => setNewGroup((p) => ({ ...p, name: e.target.value }))} placeholder="CNC Consumables" />
                </label>
                <label>
                  Under Primary Group
                  <input value={newGroup.parentGroup} onChange={(e) => setNewGroup((p) => ({ ...p, parentGroup: e.target.value }))} />
                </label>
                <label>
                  Nature of Group
                  <select value={newGroup.nature} onChange={(e) => setNewGroup((p) => ({ ...p, nature: e.target.value }))}>
                    <option value="assets">Assets</option>
                    <option value="liabilities">Liabilities</option>
                    <option value="income">Income</option>
                    <option value="expenses">Expenses</option>
                  </select>
                </label>
              </div>
              <button className="primary" disabled={busy}><Plus size={16} /> Add Group</button>
            </form>
          </div>

          <section className="panel">
            <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
              <h3>Ledger Register (Click any ledger to view Account Book / Statement)</h3>
              <ExportBar
                compact
                filename="Ledger_Balances"
                title="Chart of Accounts - Ledger Register"
                sheetName="Ledgers"
                company={company}
                headers={['Ledger Name', 'Group', 'Nature', 'GSTIN', 'Closing Dr', 'Closing Cr']}
                rows={(summary?.trialBalance || []).map((row) => {
                  const l = ledgers.find((x) => x._id === row.ledgerId);
                  return [row.name, row.groupName, row.nature, l?.gstin || '—', row.closingDr || 0, row.closingCr || 0];
                })}
              />
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Ledger Name</th>
                    <th>Group</th>
                    <th>Nature</th>
                    <th>GSTIN</th>
                    <th>Closing Balance</th>
                    <th>Statement</th>
                  </tr>
                </thead>
                <tbody>
                  {(summary?.trialBalance || []).map((row) => {
                    const l = ledgers.find((x) => x._id === row.ledgerId);
                    return (
                      <tr key={row.ledgerId}>
                        <td><strong>{row.name}</strong></td>
                        <td>{row.groupName}</td>
                        <td style={{ textTransform: 'capitalize' }}>{row.nature}</td>
                        <td className="mono">{l?.gstin || '—'}</td>
                        <td className="num">
                          <strong>{money(row.closingDr || row.closingCr)}</strong> {row.closingDr > 0 ? 'Dr' : row.closingCr > 0 ? 'Cr' : ''}
                        </td>
                        <td>
                          <button type="button" className="small" onClick={() => viewLedgerStatement(row.ledgerId)}>
                            View Statement
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {ledgerStmt && (
            <section className="panel">
              <div className="section-heading" style={{ flexWrap: 'wrap' }}>
                <h3>
                  Ledger Book: {ledgerStmt.ledger?.name} (Opening: {money(ledgerStmt.openingBalance)} {ledgerStmt.openingType} · Closing: {money(ledgerStmt.closingBalance)} {ledgerStmt.closingType})
                </h3>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <ExportBar
                    compact
                    filename={`Ledger_${ledgerStmt.ledger?.name || 'Statement'}`}
                    title={`Ledger Account: ${ledgerStmt.ledger?.name || ''}`}
                    subtitle={`Opening: ${money(ledgerStmt.openingBalance)} ${ledgerStmt.openingType} | Closing: ${money(ledgerStmt.closingBalance)} ${ledgerStmt.closingType}`}
                    sheetName="LedgerStatement"
                    company={company}
                    headers={['Date', 'Voucher', 'Type', 'Particulars', 'Debit', 'Credit', 'Balance']}
                    rows={ledgerStmt.rows.map((r) => [
                      fmtDate(r.date),
                      r.voucherNumber,
                      r.voucherType,
                      r.particulars,
                      r.debit || 0,
                      r.credit || 0,
                      `${r.runningBalance} ${r.runningType}`,
                    ])}
                  />
                  <button type="button" className="small" onClick={() => setLedgerStmt(null)}>Close</button>
                </div>
              </div>
              <div className="tablewrap" style={{ marginTop: 12 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Voucher</th>
                      <th>Type</th>
                      <th>Particulars</th>
                      <th>Debit (₹)</th>
                      <th>Credit (₹)</th>
                      <th>Running Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerStmt.rows.map((r, idx) => (
                      <tr key={idx}>
                        <td>{fmtDate(r.date)}</td>
                        <td className="mono">{r.voucherNumber}</td>
                        <td>{r.voucherType}</td>
                        <td>{r.particulars}</td>
                        <td className="num">{r.debit ? money(r.debit) : '—'}</td>
                        <td className="num">{r.credit ? money(r.credit) : '—'}</td>
                        <td className="num"><strong>{money(r.runningBalance)} {r.runningType}</strong></td>
                      </tr>
                    ))}
                    {!ledgerStmt.rows.length && (
                      <tr><td colSpan="7" className="muted">No posted voucher movements for this ledger yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* 5. TRIAL BALANCE, P&L, BALANCE SHEET & RATIOS */}
      {tab === 'statements' && (
        <>
          <section className="panel">
            <div className="section-heading" style={{ flexWrap: 'wrap' }}>
              <div className="tool-tabs" style={{ marginTop: 0 }}>
                {[
                  ['trial', 'Trial Balance'],
                  ['pl', 'Profit & Loss A/c'],
                  ['bs', 'Balance Sheet'],
                  ['ratios', 'Ratio Analysis'],
                ].map(([k, lbl]) => (
                  <button key={k} type="button" className={stmtMode === k ? 'active' : ''} onClick={() => setStmtMode(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input type="date" style={{ width: 150 }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
                <span>to</span>
                <input type="date" style={{ width: 150 }} value={toDate} onChange={(e) => setToDate(e.target.value)} />
                <button
                  type="button"
                  className="small"
                  onClick={async () => {
                    const qs = new URLSearchParams();
                    if (fromDate) qs.set('fromDate', fromDate);
                    if (toDate) qs.set('toDate', toDate);
                    setFilteredStmt(await request('/finance/reports/statements?' + qs.toString()));
                  }}
                >
                  Apply Period
                </button>
                {filteredStmt && (
                  <button type="button" className="small" onClick={() => { setFromDate(''); setToDate(''); setFilteredStmt(null); }}>
                    Reset
                  </button>
                )}
              </div>
            </div>
          </section>

          {stmtMode === 'trial' && summary && (
            <section className="panel">
              <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
                <h3>
                  Trial Balance
                  <span className="pill" style={{ marginLeft: 10 }}>
                    Closing Dr {money(summary.totals.closingDr)} = Cr {money(summary.totals.closingCr)}
                  </span>
                </h3>
                <ExportBar
                  compact
                  filename="Trial_Balance"
                  title="Trial Balance"
                  sheetName="TrialBalance"
                  company={company}
                  orientation="landscape"
                  headers={['Ledger', 'Group', 'Opening Dr', 'Opening Cr', 'Period Dr', 'Period Cr', 'Closing Dr', 'Closing Cr']}
                  rows={summary.trialBalance.map((r) => [r.name, r.groupName, r.openingDr, r.openingCr, r.periodDebit, r.periodCredit, r.closingDr, r.closingCr])}
                />
              </div>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Ledger</th>
                      <th>Group</th>
                      <th>Opening Dr</th>
                      <th>Opening Cr</th>
                      <th>Period Debit</th>
                      <th>Period Credit</th>
                      <th>Closing Dr</th>
                      <th>Closing Cr</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.trialBalance.map((r) => (
                      <tr key={r.ledgerId}>
                        <td><strong>{r.name}</strong></td>
                        <td>{r.groupName}</td>
                        <td className="num">{r.openingDr ? money(r.openingDr) : '—'}</td>
                        <td className="num">{r.openingCr ? money(r.openingCr) : '—'}</td>
                        <td className="num">{r.periodDebit ? money(r.periodDebit) : '—'}</td>
                        <td className="num">{r.periodCredit ? money(r.periodCredit) : '—'}</td>
                        <td className="num"><strong>{r.closingDr ? money(r.closingDr) : '—'}</strong></td>
                        <td className="num"><strong>{r.closingCr ? money(r.closingCr) : '—'}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th colSpan="2">Grand Total</th>
                      <th className="num">{money(summary.totals.openingDr)}</th>
                      <th className="num">{money(summary.totals.openingCr)}</th>
                      <th className="num">{money(summary.totals.periodDr)}</th>
                      <th className="num">{money(summary.totals.periodCr)}</th>
                      <th className="num">{money(summary.totals.closingDr)}</th>
                      <th className="num">{money(summary.totals.closingCr)}</th>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {stmtMode === 'pl' && summary && (
            <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <ExportBar
                compact
                filename="Profit_and_Loss"
                title="Trading & Profit & Loss Account"
                sheetName="ProfitAndLoss"
                company={company}
                headers={['Particulars', 'Amount (INR)']}
                rows={[
                  ['Sales Accounts', summary.profitAndLoss.sales],
                  ['Direct Incomes', summary.profitAndLoss.directIncomes],
                  ['Purchase Accounts', summary.profitAndLoss.purchases],
                  ['Direct Expenses', summary.profitAndLoss.directExpenses],
                  ['Gross Profit', summary.profitAndLoss.grossProfit],
                  ['Indirect Incomes', summary.profitAndLoss.indirectIncomes],
                  ['Indirect Expenses', summary.profitAndLoss.indirectExpenses],
                  ['Net Profit / (Loss)', summary.profitAndLoss.netProfit],
                ]}
              />
            </div>
            <div className="columns">
              <section className="panel">
                <h3>Trading &amp; Profit &amp; Loss — Expenditure</h3>
                <div className="tablewrap">
                  <table>
                    <tbody>
                      <tr><td>Purchase Accounts</td><td className="num">{money(summary.profitAndLoss.purchases)}</td></tr>
                      <tr><td>Direct Expenses (Manufacturing / Wages)</td><td className="num">{money(summary.profitAndLoss.directExpenses)}</td></tr>
                      <tr><td><strong>Gross Profit c/o</strong></td><td className="num positive"><strong>{money(summary.profitAndLoss.grossProfit)}</strong></td></tr>
                      <tr><td>Indirect Expenses (Admin / Selling)</td><td className="num">{money(summary.profitAndLoss.indirectExpenses)}</td></tr>
                      <tr><td><strong>Net Profit</strong></td><td className={`num ${summary.profitAndLoss.netProfit >= 0 ? 'positive' : 'danger'}`}><strong>{money(summary.profitAndLoss.netProfit)}</strong></td></tr>
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <h3>Trading &amp; Profit &amp; Loss — Income</h3>
                <div className="tablewrap">
                  <table>
                    <tbody>
                      <tr><td>Sales Accounts</td><td className="num">{money(summary.profitAndLoss.sales)}</td></tr>
                      <tr><td>Direct Incomes</td><td className="num">{money(summary.profitAndLoss.directIncomes)}</td></tr>
                      <tr><td><strong>Gross Profit b/f</strong></td><td className="num">{money(summary.profitAndLoss.grossProfit)}</td></tr>
                      <tr><td>Indirect Incomes</td><td className="num">{money(summary.profitAndLoss.indirectIncomes)}</td></tr>
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
            </>
          )}

          {stmtMode === 'bs' && summary && (
            <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <ExportBar
                compact
                filename="Balance_Sheet"
                title="Balance Sheet"
                sheetName="BalanceSheet"
                company={company}
                headers={['Side', 'Account Group', 'Amount (INR)']}
                rows={[
                  ...summary.balanceSheet.liabilities.map((x) => ['Liability', x.groupName, x.amount]),
                  ['Liability', 'Profit & Loss A/c (Current Period)', summary.balanceSheet.netProfit],
                  ['Total', 'Total Liabilities', summary.balanceSheet.totalLiabilities],
                  ...summary.balanceSheet.assets.map((x) => ['Asset', x.groupName, x.amount]),
                  ['Total', 'Total Assets', summary.balanceSheet.totalAssets],
                ]}
              />
            </div>
            <div className="columns">
              <section className="panel">
                <h3>Liabilities &amp; Capital ({money(summary.balanceSheet.totalLiabilities)})</h3>
                <div className="tablewrap">
                  <table>
                    <thead><tr><th>Group</th><th>Amount (₹)</th></tr></thead>
                    <tbody>
                      {summary.balanceSheet.liabilities.map((x) => (
                        <tr key={x.groupName}><td>{x.groupName}</td><td className="num">{money(x.amount)}</td></tr>
                      ))}
                      <tr><td><strong>Profit &amp; Loss A/c (Current Period)</strong></td><td className="num"><strong>{money(summary.balanceSheet.netProfit)}</strong></td></tr>
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <h3>Assets ({money(summary.balanceSheet.totalAssets)})</h3>
                <div className="tablewrap">
                  <table>
                    <thead><tr><th>Group</th><th>Amount (₹)</th></tr></thead>
                    <tbody>
                      {summary.balanceSheet.assets.map((x) => (
                        <tr key={x.groupName}><td>{x.groupName}</td><td className="num">{money(x.amount)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {Math.abs(summary.balanceSheet.difference) > 0.01 && (
                  <p className="error" style={{ marginTop: 12 }}>
                    <AlertTriangle size={14} /> Difference in Opening Balances: {money(summary.balanceSheet.difference)}
                  </p>
                )}
              </section>
            </div>
            </>
          )}

          {stmtMode === 'ratios' && summary && (
            <div className="metrics">
              {[
                ['Current Ratio', summary.ratios.currentRatio ?? 'N/A', 'Current Assets / Current Liabilities'],
                ['Quick Ratio', summary.ratios.quickRatio ?? 'N/A', '(Cash + Bank + Debtors) / Current Liabilities'],
                ['Debt / Equity Ratio', summary.ratios.debtEquityRatio ?? 'N/A', 'Loans / Capital & Reserves'],
                ['Working Capital', money(summary.ratios.workingCapital), 'Current Assets - Current Liabilities'],
                ['Gross Profit %', summary.ratios.grossProfitMargin != null ? `${summary.ratios.grossProfitMargin}%` : 'N/A', 'Gross Profit / Sales'],
                ['Net Profit %', summary.ratios.netProfitMargin != null ? `${summary.ratios.netProfitMargin}%` : 'N/A', 'Net Profit / Sales'],
                ['Fixed Assets', money(summary.ratios.fixedAssets), 'Net Block'],
                ['Sundry Debtors', money(summary.ratios.sundryDebtors), 'Receivables Closing'],
              ].map(([title, val, sub]) => (
                <div className="metric" key={title}>
                  <span>{title}</span>
                  <strong className="num">{val}</strong>
                  <small>{sub}</small>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* 6. GST RETURNS & TDS */}
      {tab === 'compliance' && (
        <>
          <div className="metrics">
            <div className="metric">
              <span>GSTR-1 Output Tax</span>
              <strong className="num">{money((gstData?.outward?.cgst || 0) + (gstData?.outward?.sgst || 0) + (gstData?.outward?.igst || 0))}</strong>
              <small>{gstData?.outward?.count || 0} outward invoices · Taxable {money(gstData?.outward?.taxable)}</small>
            </div>
            <div className="metric">
              <span>GSTR-2B Input Tax Credit</span>
              <strong className="num positive">{money((gstData?.inward?.cgst || 0) + (gstData?.inward?.sgst || 0) + (gstData?.inward?.igst || 0))}</strong>
              <small>{gstData?.inward?.count || 0} purchase bills · Taxable {money(gstData?.inward?.taxable)}</small>
            </div>
            <div className="metric">
              <span>GSTR-3B Net GST Payable</span>
              <strong className="num">{money(gstData?.netPayable?.total)}</strong>
              <small>CGST {money(gstData?.netPayable?.cgst)} · SGST {money(gstData?.netPayable?.sgst)} · IGST {money(gstData?.netPayable?.igst)}</small>
            </div>
            <div className="metric">
              <span>Total TDS Deducted</span>
              <strong className="num">{money(tdsData?.totalTds)}</strong>
              <small>{tdsData?.sections?.length || 0} active TDS sections</small>
            </div>
          </div>

          <div className="columns">
            <section className="panel">
              <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
                <h3>HSN-Wise Summary (GSTR-1 / GSTR-2B)</h3>
                <ExportBar
                  compact
                  filename="GST_HSN_Summary"
                  title="GSTR HSN Summary"
                  sheetName="HSNSummary"
                  company={company}
                  headers={['HSN/SAC', 'GST Rate %', 'Qty', 'Taxable Value', 'Total Tax']}
                  rows={(gstData?.hsnSummary || []).map((h) => [h.hsnCode, h.gstRate, h.qty, h.taxable, h.tax])}
                />
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>HSN/SAC</th><th>GST Rate</th><th>Qty</th><th>Taxable Value</th><th>Total Tax</th></tr></thead>
                  <tbody>
                    {(gstData?.hsnSummary || []).map((h, idx) => (
                      <tr key={idx}>
                        <td className="mono">{h.hsnCode}</td>
                        <td>{h.gstRate}%</td>
                        <td className="num">{h.qty}</td>
                        <td className="num">{money(h.taxable)}</td>
                        <td className="num">{money(h.tax)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="panel">
              <h3>TDS Section Summary</h3>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>TDS Section</th><th>Deducted Amount (₹)</th></tr></thead>
                  <tbody>
                    {(tdsData?.sections || []).map((s) => (
                      <tr key={s.section}><td>{s.section}</td><td className="num">{money(s.amount)}</td></tr>
                    ))}
                    {!(tdsData?.sections || []).length && <tr><td colSpan="2" className="muted">No TDS deductions recorded yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
          <section className="panel" style={{ marginTop: 18 }}>
            <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
              <div>
                <h3>Consolidated GST Report (Sales, Purchase &amp; Notes Breakdown)</h3>
                <p className="muted">Complete consolidated GSTR invoice breakdown with CGST, SGST, IGST &amp; customer-ready individual invoice downloads.</p>
              </div>
              <ExportBar
                compact
                filename="Consolidated_GST_Return_Report"
                title="Consolidated GST Report (GSTR-1 / GSTR-2B)"
                subtitle={`Net GST Payable: ${money(gstData?.netPayable?.total)} (CGST ${money(gstData?.netPayable?.cgst)} | SGST ${money(gstData?.netPayable?.sgst)} | IGST ${money(gstData?.netPayable?.igst)})`}
                sheetName="GSTConsolidated"
                orientation="landscape"
                company={company}
                headers={['Date', 'Invoice No', 'Type', 'Party Name', 'Party GSTIN', 'Place of Supply', 'Taxable (INR)', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Grand Total', 'Status']}
                rows={gstConsolidatedRows}
              />
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Invoice No</th>
                    <th>Type</th>
                    <th>Party &amp; GSTIN</th>
                    <th>Taxable</th>
                    <th>CGST</th>
                    <th>SGST</th>
                    <th>IGST</th>
                    <th>Total</th>
                    <th>Invoice PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {gstInvoicesList.map((v) => {
                    const lines = v.inventoryLines || [];
                    const taxable = lines.reduce((s, l) => s + Number(l.taxableAmount || 0), 0);
                    const cgst = lines.reduce((s, l) => s + Number(l.cgst || 0), 0);
                    const sgst = lines.reduce((s, l) => s + Number(l.sgst || 0), 0);
                    const igst = lines.reduce((s, l) => s + Number(l.igst || 0), 0);
                    const total = lines.reduce((s, l) => s + Number(l.total || 0), 0);
                    return (
                      <tr key={v._id}>
                        <td>{fmtDate(v.date)}</td>
                        <td className="mono">{v.voucherNumber}</td>
                        <td><span className="pill">{v.voucherType}</span></td>
                        <td><strong>{v.partyLedgerId?.name || 'Party'}</strong><small style={{ display: 'block' }}>{v.partyLedgerId?.gstin || 'Unregistered'}</small></td>
                        <td className="num">{money(taxable)}</td>
                        <td className="num">{money(cgst)}</td>
                        <td className="num">{money(sgst)}</td>
                        <td className="num">{money(igst)}</td>
                        <td className="num"><strong>{money(total)}</strong></td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="small"
                              onClick={() => generateTaxInvoicePDF({ voucher: v, company, partyLedger: ledgers.find((l) => l._id === (v.partyLedgerId?._id || v.partyLedgerId)), mode: 'download' })}
                            >
                              <Download size={12} /> PDF
                            </button>
                            <button
                              type="button"
                              className="small"
                              onClick={() => generateTaxInvoicePDF({ voucher: v, company, partyLedger: ledgers.find((l) => l._id === (v.partyLedgerId?._id || v.partyLedgerId)), mode: 'print' })}
                            >
                              <Printer size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!gstInvoicesList.length && <tr><td colSpan="10" className="muted">No GST invoices posted yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* 7. BANKING, BRS & BILL AGEING */}
      {tab === 'banking' && (
        <>
          <section className="panel">
            <h3>Bank Reconciliation Statement (BRS)</h3>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr><th>Date</th><th>Voucher</th><th>Bank Ledger</th><th>Type</th><th>Amount</th><th>Cheque / UTR</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {(brsData?.entries || []).map((e) => (
                    <tr key={e.entryId}>
                      <td>{fmtDate(e.date)}</td>
                      <td className="mono">{e.voucherNumber}</td>
                      <td>{e.bankLedgerName}</td>
                      <td>{e.type}</td>
                      <td className="num">{money(e.amount)}</td>
                      <td className="mono">{e.instrumentNo || '—'}</td>
                      <td>{e.isReconciled ? <span className="positive">Reconciled ({fmtDate(e.bankDate)})</span> : <span className="danger">Uncleared</span>}</td>
                      <td>
                        <button
                          type="button"
                          className="small"
                          onClick={() =>
                            postAction(async () => {
                              await request('/finance/brs/reconcile', 'PATCH', {
                                voucherId: e.voucherId,
                                entryId: e.entryId,
                                isReconciled: !e.isReconciled,
                                bankDate: todayISO(),
                              });
                            }, e.isReconciled ? 'Marked uncleared.' : 'Bank entry reconciled.')
                          }
                        >
                          {e.isReconciled ? 'Unreconcile' : 'Mark Cleared'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!(brsData?.entries || []).length && <tr><td colSpan="8" className="muted">Post Payment, Receipt or Contra vouchers against a Bank ledger to reconcile here.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <div className="columns">
            <section className="panel">
              <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
                <h3>Bills Receivable Ageing ({money(outstandings?.totalReceivable)})</h3>
                <ExportBar
                  compact
                  filename="Bills_Receivable_Ageing"
                  title="Bills Receivable Ageing"
                  sheetName="Receivables"
                  company={company}
                  headers={['Party', 'Bill Ref', 'Due Date', 'Pending (INR)', 'Ageing Bucket']}
                  rows={(outstandings?.receivables || []).map((b) => [b.ledgerName, b.billRef, fmtDate(b.dueDate), b.pendingAmount, `${b.bucket} days`])}
                />
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Party</th><th>Bill Ref</th><th>Due Date</th><th>Pending</th><th>Ageing</th></tr></thead>
                  <tbody>
                    {(outstandings?.receivables || []).map((b, i) => (
                      <tr key={i}>
                        <td>{b.ledgerName}</td>
                        <td className="mono">{b.billRef}</td>
                        <td>{fmtDate(b.dueDate)}</td>
                        <td className="num"><strong>{money(b.pendingAmount)}</strong></td>
                        <td><span className="pill">{b.bucket} days</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
                <h3>Bills Payable Ageing ({money(outstandings?.totalPayable)})</h3>
                <ExportBar
                  compact
                  filename="Bills_Payable_Ageing"
                  title="Bills Payable Ageing"
                  sheetName="Payables"
                  company={company}
                  headers={['Supplier', 'Bill Ref', 'Due Date', 'Pending (INR)', 'Ageing Bucket']}
                  rows={(outstandings?.payables || []).map((b) => [b.ledgerName, b.billRef, fmtDate(b.dueDate), b.pendingAmount, `${b.bucket} days`])}
                />
              </div>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Supplier</th><th>Bill Ref</th><th>Due Date</th><th>Pending</th><th>Ageing</th></tr></thead>
                  <tbody>
                    {(outstandings?.payables || []).map((b, i) => (
                      <tr key={i}>
                        <td>{b.ledgerName}</td>
                        <td className="mono">{b.billRef}</td>
                        <td>{fmtDate(b.dueDate)}</td>
                        <td className="num"><strong>{money(b.pendingAmount)}</strong></td>
                        <td><span className="pill">{b.bucket} days</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}

      {/* 8. COST CENTRES & BUDGETS */}
      {tab === 'costing' && (
        <div className="columns">
          <section className="panel">
            <h3>Cost Centre Profit / Allocation</h3>
            <form
              style={{ display: 'flex', gap: 8, marginBottom: 14 }}
              onSubmit={(e) => {
                e.preventDefault();
                const name = new FormData(e.currentTarget).get('name');
                const form = e.currentTarget;
                postAction(async () => {
                  await request('/finance/cost-centres', 'POST', { name });
                  form.reset();
                }, 'Cost centre added.');
              }}
            >
              <input name="name" required placeholder="New Cost Centre (e.g. CNC-Line-2 / Job-104)" />
              <button className="primary" disabled={busy}>Add</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Cost Centre</th><th>Debit</th><th>Credit</th><th>Net</th></tr></thead>
                <tbody>
                  {costData.map((c) => (
                    <tr key={c._id}>
                      <td><strong>{c.name}</strong></td>
                      <td className="num">{money(c.debit)}</td>
                      <td className="num">{money(c.credit)}</td>
                      <td className="num">{money(c.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <h3>Budgets &amp; Variance Control</h3>
            <form
              className="form-grid"
              style={{ gridTemplateColumns: '1fr 1fr' }}
              onSubmit={(e) => {
                e.preventDefault();
                postAction(async () => {
                  await request('/finance/budgets', 'POST', {
                    name: newBudget.name,
                    periodStart: newBudget.periodStart,
                    periodEnd: newBudget.periodEnd,
                    entries: [{ targetType: 'group', groupId: newBudget.groupId, amount: Number(newBudget.amount) }],
                  });
                  setNewBudget({ name: '', periodStart: todayISO(), periodEnd: todayISO(), groupId: '', amount: '' });
                }, 'Budget saved.');
              }}
            >
              <input required placeholder="Budget Name (FY 2026-27)" value={newBudget.name} onChange={(e) => setNewBudget((p) => ({ ...p, name: e.target.value }))} />
              <select required value={newBudget.groupId} onChange={(e) => setNewBudget((p) => ({ ...p, groupId: e.target.value }))}>
                <option value="">Select Account Group</option>
                {groups.map((g) => <option key={g._id} value={g._id}>{g.name}</option>)}
              </select>
              <input type="date" required value={newBudget.periodStart} onChange={(e) => setNewBudget((p) => ({ ...p, periodStart: e.target.value }))} />
              <input type="date" required value={newBudget.periodEnd} onChange={(e) => setNewBudget((p) => ({ ...p, periodEnd: e.target.value }))} />
              <input type="number" min="1" required placeholder="Budget Amount (₹)" value={newBudget.amount} onChange={(e) => setNewBudget((p) => ({ ...p, amount: e.target.value }))} />
              <button className="primary" disabled={busy}>Save Budget</button>
            </form>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Budget</th><th>Target</th><th>Budgeted</th><th>Actual</th><th>Variance</th></tr></thead>
                <tbody>
                  {budgetData.flatMap((b) =>
                    (b.rows || []).map((r, i) => (
                      <tr key={b._id + '-' + i}>
                        <td>{b.name}</td>
                        <td>{r.targetName}</td>
                        <td className="num">{money(r.budgeted)}</td>
                        <td className="num">{money(r.actual)}</td>
                        <td className={`num ${r.variance >= 0 ? 'positive' : 'danger'}`}>{money(r.variance)}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
