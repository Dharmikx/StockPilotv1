import React, { useEffect, useState } from 'react';
import {
  ScanLine,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileText,
  ExternalLink,
  Trash2,
  RefreshCw,
  Building2,
  Package,
} from 'lucide-react';
import { API_BASE } from '../lib/api.js';
import SearchSelect from '../components/SearchSelect.jsx';

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');

const DOC_TYPES = [
  ['purchase_bill', 'Purchase Bill / Vendor Tax Invoice (Tally F9)', 'Use this when a supplier sends you a TAX INVOICE / SALES INVOICE — posts as our Purchase Voucher.'],
  ['material_inward', 'Material Inward Challan (IQC Lot)', 'Records incoming material lots for Quality inspection without booking a purchase voucher.'],
  ['sales_order', 'Customer Sales Order (Customer PO)', 'Creates confirmed Sales Order(s) with quantity, rate & pending value.'],
  ['sales_invoice', 'Our Sales Tax Invoice (Tally F8)', 'Posts an outward Sales Tax Invoice voucher for a customer.'],
];

export default function DocumentImportPage({ request, onNavigate }) {
  const [state, setState] = useState(null);
  const [file, setFile] = useState(null);
  const [preDocType, setPreDocType] = useState('purchase_bill');
  const [activeDoc, setActiveDoc] = useState(null);
  const [draft, setDraft] = useState(null);
  const [receiveStock, setReceiveStock] = useState(false);
  const [warehouseId, setWarehouseId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [postResult, setPostResult] = useState(null);

  async function loadAll() {
    setBusy(true);
    setErr('');
    try {
      const res = await request('/documents');
      setState(res);
      if (!warehouseId && res.warehouses?.length) setWarehouseId(res.warehouses[0]._id);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleExtract(e) {
    e.preventDefault();
    if (!file) {
      setErr('Choose a PDF, JPG, PNG, or WEBP invoice/order/challan file first.');
      return;
    }
    setBusy(true);
    setErr('');
    setNotice('');
    setPostResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('userDocumentType', preDocType);

      const response = await fetch(`${API_BASE}/documents/extract`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const raw = await response.text();
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        throw Error(`Upload returned non-JSON (${response.status}): ${raw.slice(0, 120)}`);
      }
      if (!response.ok) throw Error(payload.error || `Extraction failed (${response.status})`);

      setActiveDoc(payload.document);
      setDraft(payload.extracted);
      setFile(null);
      setNotice('Document archived on Cloudinary & extracted with Gemini AI. Please verify before saving.');
      await loadAll();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(e) {
    e.preventDefault();
    if (!activeDoc || !draft) return;
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      const payload = {
        userDocumentType: draft.userDocumentType,
        documentNumber: draft.documentNumber,
        referenceNumber: draft.referenceNumber || '',
        date: draft.date,
        dueDate: draft.dueDate || '',
        gstType: draft.gstType || 'intra',
        placeOfSupply: draft.placeOfSupply || '',
        notes: draft.notes || '',
        receiveStock: draft.userDocumentType === 'purchase_bill' ? receiveStock : false,
        warehouseId: receiveStock ? warehouseId : '',
        party: {
          name: draft.party?.name || '',
          gstin: draft.party?.gstin || '',
          state: draft.party?.state || '',
          address: draft.party?.address || '',
          phone: draft.party?.phone || '',
          email: draft.party?.email || '',
          createParty: Boolean(draft.party?.createParty),
          supplierId: draft.party?.supplierId || '',
          customerId: draft.party?.customerId || '',
          ledgerId: draft.party?.ledgerId || '',
        },
        items: (draft.items || []).map((it) => ({
          rawDescription: it.rawDescription || it.description,
          description: it.description,
          productId: it.productId || '',
          createProduct: Boolean(it.createProduct && !it.productId),
          suggestedSku: it.suggestedSku || '',
          newProductCategory: it.newProductCategory || 'raw_material',
          hsnCode: it.hsnCode || '',
          quantity: Number(it.quantity || 1),
          unit: it.unit || 'pcs',
          rate: Number(it.rate || 0),
          discountPercent: Number(it.discountPercent || 0),
          gstRate: Number(it.gstRate || 0),
        })),
      };

      const res = await request(`/documents/${activeDoc._id}/confirm`, 'POST', payload);
      setPostResult(res);
      setActiveDoc(null);
      setDraft(null);
      setNotice(`Verified & saved: ${res.linkedRecordLabel}. AI self-learning memory updated for this party.`);
      window.dispatchEvent(new CustomEvent('sp-entity-created', { detail: { entityType: 'document_import', doc: res } }));
      await loadAll();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const updateItem = (idx, key, val) =>
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, [key]: val } : it)),
    }));

  const suppliers = state?.suppliers || [];
  const customers = state?.customers || [];
  const products = state?.products || [];
  const warehouses = state?.warehouses || [];
  const imports = state?.items || [];
  const learnings = state?.learnings || [];
  const isInbound = ['purchase_bill', 'material_inward'].includes(draft?.userDocumentType);
  const partyPool = isInbound ? suppliers : customers;

  const liveTotals = (draft?.items || []).reduce(
    (acc, it) => {
      const sub = Number(it.quantity || 0) * Number(it.rate || 0) * (1 - Number(it.discountPercent || 0) / 100);
      const tax = draft?.gstType === 'exempt' ? 0 : (sub * Number(it.gstRate || 0)) / 100;
      return { taxable: acc.taxable + sub, tax: acc.tax + tax, grand: acc.grand + sub + tax };
    },
    { taxable: 0, tax: 0, grand: 0 },
  );

  return (
    <div className="suite-wrap">
      <section className="panel suite-header">
        <div>
          <span className="eyebrow">GEMINI MULTIMODAL AI · CLOUDINARY ARCHIVE · SELF-LEARNING ERP</span>
          <h2><ScanLine size={22} /> Smart PDF / Invoice AI Extraction &amp; Auto-Posting</h2>
          <p className="muted">
            Upload any supplier bill, Tally/Zoho/Busy/Marg PDF, sales order, or delivery challan. AI extracts line items, checks your masters, asks before creating missing suppliers/products, and learns your format preferences over time.
          </p>
        </div>
        <button type="button" className="small" onClick={loadAll} disabled={busy}>
          <RefreshCw size={14} /> Refresh
        </button>
      </section>

      {state?.configured && (!state.configured.cloudinary || !state.configured.gemini) && (
        <div className="banner" style={{ background: '#fffbeb', border: '1px solid #f59e0b', color: '#92400e', borderRadius: 12, padding: '12px 16px' }}>
          <AlertTriangle size={16} />{' '}
          <strong>Server API Keys Required:</strong>{' '}
          {!state.configured.gemini && 'Add GEMINI_API_KEY '}
          {!state.configured.cloudinary && 'and CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET '}
          in <code>server/.env</code> (or Vercel Env Vars) to activate live upload &amp; extraction.
        </div>
      )}

      {err && <div className="error banner" onClick={() => setErr('')}>{err} <span>×</span></div>}
      {notice && <div className="success-message banner" onClick={() => setNotice('')}>{notice} <span>×</span></div>}

      {postResult && (
        <section className="panel doc-alert-card doc-alert-ok">
          <div className="section-heading">
            <div>
              <h3><CheckCircle2 size={18} /> Saved to ERP: {postResult.linkedRecordLabel}</h3>
              <p className="muted">
                {postResult.createdSupplier && `Created Supplier "${postResult.createdSupplier.name}" + synced Tally Ledger. `}
                {postResult.createdCustomer && `Created Customer "${postResult.createdCustomer.name}" + synced Tally Ledger. `}
                {postResult.createdProducts?.length > 0 && `Created ${postResult.createdProducts.length} new Product(s). `}
                Original file archived in Cloudinary.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {postResult.linkedRecordType === 'Voucher' && (
                <button type="button" className="primary" onClick={() => onNavigate?.({ page: 'Finance & Tally', subTab: 'invoices' })}>
                  Open in Finance Invoices
                </button>
              )}
              {postResult.linkedRecordType === 'SalesOrder' && (
                <button type="button" className="primary" onClick={() => onNavigate?.({ page: 'Sales Orders' })}>
                  Open Sales Orders
                </button>
              )}
              {postResult.linkedRecordType === 'MaterialLot' && (
                <button type="button" className="primary" onClick={() => onNavigate?.({ page: 'Material Lots' })}>
                  Open Material Lots
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* STEP 1: UPLOAD & USER DOCUMENT TYPE PREFERENCE */}
      <form className="panel form" onSubmit={handleExtract}>
        <div className="section-heading" style={{ marginBottom: 12 }}>
          <h3><Upload size={17} /> Step 1 — Upload PDF / Image &amp; Choose Your Document Type</h3>
          <span className="pill pill-ai"><Sparkles size={13} /> Supports Tally, Busy, Marg, Zoho, SAP &amp; Scanned Bills</span>
        </div>

        <div className="form-grid">
          <label style={{ gridColumn: 'span 2' }}>
            What is this PDF for YOUR company? (User preference takes priority over PDF header) *
            <select value={preDocType} onChange={(e) => setPreDocType(e.target.value)}>
              {DOC_TYPES.map(([val, lbl]) => (
                <option key={val} value={val}>{lbl}</option>
              ))}
            </select>
            <small className="muted" style={{ display: 'block', marginTop: 4 }}>
              {DOC_TYPES.find((x) => x[0] === preDocType)?.[2]}
            </small>
          </label>
          <label>
            Upload PDF or Invoice Photo (Max 4 MB) *
            <input
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
        </div>

        <button className="primary" disabled={busy || !file}>
          <Sparkles size={16} /> {busy ? 'Uploading to Cloudinary & Extracting with Gemini AI…' : 'Upload & Extract Data'}
        </button>
      </form>

      {/* STEP 2: SIDE-BY-SIDE VERIFICATION & CONFIRMATION WORKBENCH */}
      {activeDoc && draft && (
        <section className="panel">
          <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 14 }}>
            <div>
              <span className="eyebrow">STEP 2 — VERIFY EXTRACTED DATA &amp; CONFIRM MASTER CREATION</span>
              <h3>Review: {activeDoc.originalFilename}</h3>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="pill">PDF Header: <b>{draft.detectedHeader}</b></span>
              <span className="pill">Format: {draft.softwareDetected}</span>
              {draft.learnedApplied && <span className="pill pill-learned"><Sparkles size={12} /> Self-Learning Applied ✓</span>}
              <button type="button" className="small" onClick={() => { setActiveDoc(null); setDraft(null); }}>Close</button>
            </div>
          </div>

          <div className="doc-studio-grid">
            {/* LEFT: LIVE CLOUDINARY PREVIEW */}
            <div className="doc-preview-box">
              <div className="section-heading" style={{ marginBottom: 8 }}>
                <strong><FileText size={15} /> Original Uploaded File (Cloudinary)</strong>
                {activeDoc.cloudinaryUrl && (
                  <a href={activeDoc.cloudinaryUrl} target="_blank" rel="noreferrer" className="dash-link-btn" style={{ textDecoration: 'none' }}>
                    Open Full <ExternalLink size={13} />
                  </a>
                )}
              </div>
              {activeDoc.mimeType === 'application/pdf' ? (
                <iframe title="Uploaded PDF Preview" src={activeDoc.cloudinaryUrl} className="doc-preview-frame" />
              ) : (
                <img src={activeDoc.cloudinaryUrl} alt="Uploaded invoice" className="doc-preview-img" />
              )}
            </div>

            {/* RIGHT: VERIFICATION FORM */}
            <form onSubmit={handleConfirm} style={{ display: 'grid', gap: 14 }}>
              {/* User Document Type Confirmation */}
              <div className="doc-alert-card" style={{ background: '#eff6ff', borderColor: '#93c5fd' }}>
                <label style={{ margin: 0 }}>
                  <strong>Save This Document Into Which ERP Module? (Your Choice First)</strong>
                  <select
                    style={{ marginTop: 6 }}
                    value={draft.userDocumentType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setDraft((p) => ({
                        ...p,
                        userDocumentType: nextType,
                        partyKind: ['purchase_bill', 'material_inward'].includes(nextType) ? 'supplier' : 'customer',
                      }));
                    }}
                  >
                    {DOC_TYPES.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                  </select>
                </label>
              </div>

              {/* Missing Supplier / Customer Confirmation Prompt */}
              <div className={`doc-alert-card ${draft.party?.matched ? 'doc-alert-ok' : 'doc-alert-warn'}`}>
                <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
                  <strong>
                    <Building2 size={15} />{' '}
                    {draft.party?.matched
                      ? `Matched Existing ${isInbound ? 'Supplier' : 'Customer'}: ${draft.party.name} ✓`
                      : `${isInbound ? 'Supplier' : 'Customer'} "${draft.party?.name || 'Unknown'}" Not Found — Create New ${isInbound ? 'Supplier' : 'Customer'}?`}
                  </strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`small ${draft.party?.createParty ? 'active-chip' : ''}`}
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          party: { ...p.party, createParty: true, supplierId: '', customerId: '', ledgerId: '' },
                        }))
                      }
                    >
                      Yes, Create Automatically
                    </button>
                    <button
                      type="button"
                      className={`small ${!draft.party?.createParty ? 'active-chip' : ''}`}
                      onClick={() => setDraft((p) => ({ ...p, party: { ...p.party, createParty: false } }))}
                    >
                      Use / Link Existing
                    </button>
                  </div>
                </div>

                {!draft.party?.createParty ? (
                  <label>
                    Select Existing {isInbound ? 'Supplier' : 'Customer'}
                    <SearchSelect
                      request={request}
                      value={isInbound ? draft.party?.supplierId || '' : draft.party?.customerId || ''}
                      onChange={(e) => {
                        const hit = partyPool.find((x) => String(x._id) === String(e.target.value));
                        setDraft((p) => ({
                          ...p,
                          party: {
                            ...p.party,
                            name: hit?.name || p.party.name,
                            gstin: hit?.gstin || p.party.gstin,
                            state: hit?.state || p.party.state,
                            matched: Boolean(hit),
                            supplierId: isInbound ? e.target.value : '',
                            customerId: !isInbound ? e.target.value : '',
                            createParty: false,
                          },
                        }));
                      }}
                    >
                      <option value="">Choose {isInbound ? 'supplier' : 'customer'}</option>
                      {partyPool.map((p) => (
                        <option key={p._id} value={p._id}>{p.name} {p.gstin ? `(${p.gstin})` : ''}</option>
                      ))}
                    </SearchSelect>
                  </label>
                ) : (
                  <div className="form-grid" style={{ marginTop: 8 }}>
                    <label>{isInbound ? 'New Supplier Name *' : 'New Customer Name *'}<input required value={draft.party?.name || ''} onChange={(e) => setDraft((p) => ({ ...p, party: { ...p.party, name: e.target.value } }))} /></label>
                    <label>GSTIN<input value={draft.party?.gstin || ''} onChange={(e) => setDraft((p) => ({ ...p, party: { ...p.party, gstin: e.target.value.toUpperCase() } }))} /></label>
                    <label>State<input value={draft.party?.state || ''} onChange={(e) => setDraft((p) => ({ ...p, party: { ...p.party, state: e.target.value } }))} /></label>
                    <label>Phone<input value={draft.party?.phone || ''} onChange={(e) => setDraft((p) => ({ ...p, party: { ...p.party, phone: e.target.value } }))} /></label>
                  </div>
                )}
              </div>

              {/* Document Header Metadata */}
              <div className="form-grid">
                <label>Document / Invoice No *<input required value={draft.documentNumber || ''} onChange={(e) => setDraft((p) => ({ ...p, documentNumber: e.target.value }))} /></label>
                <label>Date *<input type="date" required value={draft.date || ''} onChange={(e) => setDraft((p) => ({ ...p, date: e.target.value }))} /></label>
                <label>Supply Tax Type
                  <select value={draft.gstType || 'intra'} onChange={(e) => setDraft((p) => ({ ...p, gstType: e.target.value }))}>
                    <option value="intra">Intra-State (CGST + SGST)</option>
                    <option value="inter">Inter-State (IGST)</option>
                    <option value="exempt">Exempt / Zero Tax</option>
                  </select>
                </label>
                <label>Place of Supply<input value={draft.placeOfSupply || ''} onChange={(e) => setDraft((p) => ({ ...p, placeOfSupply: e.target.value }))} /></label>
                <label>Ref / PO / Challan No<input value={draft.referenceNumber || ''} onChange={(e) => setDraft((p) => ({ ...p, referenceNumber: e.target.value }))} /></label>
                {draft.userDocumentType === 'purchase_bill' && (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input type="checkbox" style={{ width: 16, minHeight: 16 }} checked={receiveStock} onChange={(e) => setReceiveStock(e.target.checked)} />
                      Also Receive Into Warehouse Stock
                    </span>
                    {receiveStock && (
                      <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required>
                        <option value="">Select warehouse</option>
                        {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
                      </select>
                    )}
                  </label>
                )}
              </div>

              {/* Line Items & Missing Product Prompt */}
              <div>
                <h4 style={{ marginBottom: 8 }}><Package size={15} /> Verified Line Items &amp; Product Matching</h4>
                <div className="tablewrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Extracted Item &amp; ERP Product Match</th>
                        <th>HSN</th>
                        <th>Qty</th>
                        <th>Unit</th>
                        <th>Rate</th>
                        <th>GST %</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(draft.items || []).map((it, idx) => (
                        <tr key={idx} className={!it.productId && it.createProduct ? 'doc-row-new' : ''}>
                          <td style={{ minWidth: 250 }}>
                            <div style={{ display: 'grid', gap: 5 }}>
                              <input
                                required
                                value={it.description}
                                onChange={(e) => updateItem(idx, 'description', e.target.value)}
                              />
                              {it.serialOrNotes && <small className="muted">Notes/Serials: {it.serialOrNotes}</small>}
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                {it.productId ? (
                                  <span className={`pill ${it.learnedAlias ? 'pill-learned' : 'pill-ok'}`}>
                                    {it.learnedAlias ? 'Learned Alias ✓' : 'Matched Product ✓'}
                                  </span>
                                ) : (
                                  <span className="pill pill-warn">New Product — Create?</span>
                                )}
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                                  <input
                                    type="checkbox"
                                    style={{ width: 15, minHeight: 15 }}
                                    checked={Boolean(it.createProduct && !it.productId)}
                                    onChange={(e) => {
                                      updateItem(idx, 'createProduct', e.target.checked);
                                      if (e.target.checked) updateItem(idx, 'productId', '');
                                    }}
                                  />
                                  Yes, Create SKU
                                </label>
                              </div>
                              {!it.createProduct || it.productId ? (
                                <SearchSelect
                                  request={request}
                                  value={it.productId || ''}
                                  onChange={(e) => {
                                    const p = products.find((x) => String(x._id) === String(e.target.value));
                                    updateItem(idx, 'productId', e.target.value);
                                    updateItem(idx, 'createProduct', !e.target.value);
                                    if (p) {
                                      updateItem(idx, 'description', p.name);
                                      updateItem(idx, 'unit', p.unit || it.unit);
                                    }
                                  }}
                                >
                                  <option value="">Map to existing product…</option>
                                  {products.map((p) => <option key={p._id} value={p._id}>{p.sku} · {p.name}</option>)}
                                </SearchSelect>
                              ) : (
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <input
                                    style={{ width: 110 }}
                                    placeholder="New SKU"
                                    value={it.suggestedSku || ''}
                                    onChange={(e) => updateItem(idx, 'suggestedSku', e.target.value.toUpperCase())}
                                  />
                                  <select
                                    style={{ width: 135 }}
                                    value={it.newProductCategory || 'raw_material'}
                                    onChange={(e) => updateItem(idx, 'newProductCategory', e.target.value)}
                                  >
                                    <option value="raw_material">Raw material</option>
                                    <option value="manufactured">Manufactured</option>
                                    <option value="customer_owned">Customer supplied</option>
                                    <option value="consumable">Consumable</option>
                                    <option value="machine_spare">Machine spare</option>
                                    <option value="miscellaneous">Miscellaneous</option>
                                  </select>
                                </div>
                              )}
                            </div>
                          </td>
                          <td style={{ width: 80 }}><input value={it.hsnCode || ''} onChange={(e) => updateItem(idx, 'hsnCode', e.target.value)} /></td>
                          <td style={{ width: 75 }}><input type="number" step="any" min="0.01" value={it.quantity} onChange={(e) => updateItem(idx, 'quantity', e.target.value)} /></td>
                          <td style={{ width: 75 }}>
                            <select value={it.unit || 'pcs'} onChange={(e) => updateItem(idx, 'unit', e.target.value)}>
                              {['pcs', 'kg', 'box', 'meter'].map((u) => <option key={u}>{u}</option>)}
                            </select>
                          </td>
                          <td style={{ width: 95 }}><input type="number" step="0.01" min="0" value={it.rate} onChange={(e) => updateItem(idx, 'rate', e.target.value)} /></td>
                          <td style={{ width: 75 }}>
                            <select value={it.gstRate} onChange={(e) => updateItem(idx, 'gstRate', Number(e.target.value))}>
                              {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                            </select>
                          </td>
                          <td className="num">
                            <strong>
                              {money(
                                Number(it.quantity || 0) *
                                  Number(it.rate || 0) *
                                  (1 - Number(it.discountPercent || 0) / 100) *
                                  (1 + (draft.gstType === 'exempt' ? 0 : Number(it.gstRate || 0)) / 100),
                              )}
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="dash-highlight-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <span>Verified Total (Taxable {money(liveTotals.taxable)} + Tax {money(liveTotals.tax)})</span>
                  <strong className="num">{money(liveTotals.grand)}</strong>
                </div>
                <button type="submit" className="primary" disabled={busy}>
                  <CheckCircle2 size={16} /> {busy ? 'Saving & Teaching AI…' : 'Yes, Verify & Create in ERP'}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* STEP 3: ARCHIVE & SELF-LEARNING VENDOR MEMORY */}
      <div className="columns">
        <section className="panel">
          <h3>Recent PDF Imports &amp; Cloudinary Archive ({imports.length})</h3>
          <div className="tablewrap">
            <table>
              <thead><tr><th>File &amp; Header</th><th>Saved As</th><th>Linked Record</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {imports.map((imp) => (
                  <tr key={imp._id}>
                    <td>
                      <strong>{imp.originalFilename}</strong>
                      <small style={{ display: 'block' }}>Header: {imp.detectedHeader || '—'} · {fmtDate(imp.createdAt)}</small>
                    </td>
                    <td>{imp.userDocumentType?.replaceAll('_', ' ')}</td>
                    <td>{imp.linkedRecordLabel || '—'}</td>
                    <td><span className={`pill ${imp.status === 'posted' ? 'pill-ok' : 'pill-warn'}`}>{imp.status.replaceAll('_', ' ')}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {imp.cloudinaryUrl && (
                          <a href={imp.cloudinaryUrl} target="_blank" rel="noreferrer" className="small" style={{ textDecoration: 'none' }}>
                            PDF <ExternalLink size={12} />
                          </a>
                        )}
                        {imp.status === 'pending_review' && imp.verifiedData && (
                          <button type="button" className="small" onClick={() => { setActiveDoc(imp); setDraft(imp.verifiedData); }}>
                            Resume Verify
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!imports.length && <tr><td colSpan="5" className="muted">No PDFs uploaded yet. Upload your first invoice above!</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <h3><Sparkles size={16} /> Self-Learning Vendor Memory ({learnings.length})</h3>
          <p className="muted" style={{ marginBottom: 10 }}>
            Automatically learns your preferred module (e.g. Purchase Bill vs Sales Invoice) and item SKU mappings after every verified upload.
          </p>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Vendor / GSTIN</th><th>Preferred Save Type</th><th>Learned SKUs</th><th>Runs</th><th></th></tr></thead>
              <tbody>
                {learnings.map((l) => (
                  <tr key={l._id}>
                    <td><strong>{l.vendorName}</strong><small style={{ display: 'block' }}>{l.vendorGstin || l.softwareHint || '—'}</small></td>
                    <td><span className="pill pill-learned">{l.preferredDocType?.replaceAll('_', ' ')}</span></td>
                    <td>{(l.itemAliases || []).length} items</td>
                    <td className="num">{l.correctionCount || 1}</td>
                    <td>
                      <button
                        type="button"
                        className="small"
                        title="Forget learned rule"
                        onClick={async () => {
                          await request(`/documents/learning/${l._id}`, 'DELETE');
                          await loadAll();
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
                {!learnings.length && <tr><td colSpan="5" className="muted">AI memory grows automatically after your first confirmed PDF import.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
