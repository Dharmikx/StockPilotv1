import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Trash2,
  Plus,
  Building2,
  Package,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { API_BASE } from '../lib/api.js';
import { getCategoryMap, getStockUnits } from '../lib/catalogOptions.js';

const DOC_TYPES = [
  { id: 'purchase_bill', label: 'Purchase Bill', short: 'Purchase' },
  { id: 'sales_invoice', label: 'Sales Invoice', short: 'Sales Inv' },
  { id: 'sales_order', label: 'Sales Order', short: 'Sales Order' },
  { id: 'material_inward', label: 'Material Inward Challan', short: 'Inward Challan' },
];

const PRODUCT_CATEGORIES = [
  ['raw_material', 'Raw Material'],
  ['manufactured', 'Manufactured Part'],
  ['customer_owned', 'Customer Supplied Material'],
  ['consumable', 'Consumable / Coolant / Oil'],
  ['machine_spare', 'Machine Spare'],
  ['miscellaneous', 'Tooling / Packaging / Misc'],
  ['stationery', 'Office Stationery'],
];

const BASE_TAX_RATES = [0, 3, 4, 5, 12, 12.5, 18, 28];
const BASE_UNITS = ['pcs', 'nos', 'box', 'kg', 'gram', 'meter', 'set', 'liter'];

const money = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n) || 0);

const toDateInput = (val) => {
  if (!val) return new Date().toISOString().slice(0, 10);
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
};

function buildReviewState(doc, extractedOverride) {
  // Match exact backend DocumentImport schema fields: verifiedData + rawExtraction (fallback to legacy aliases if ever present)
  const m = extractedOverride || doc?.verifiedData || doc?.matchedDraft || {};
  const r = doc?.rawExtraction || doc?.extractedRaw || {};
  const userDocType = m.userDocumentType || doc?.userDocumentType || 'purchase_bill';
  const partySrc = m.party || {};

  const isInbound = ['purchase_bill', 'material_inward'].includes(userDocType);
  const hasMatch = isInbound ? Boolean(partySrc.supplierId) : Boolean(partySrc.customerId);

  const sourceItems = m.items?.length ? m.items : r.items || [];
  const items = sourceItems.map((it) => {
    const qty = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
    const rate = Number(it.rate) >= 0 ? Number(it.rate) : 0;
    const gstRate = Number.isFinite(Number(it.gstRate)) && Number(it.gstRate) >= 0 ? Number(it.gstRate) : 0;
    return {
      rawDescription: it.rawDescription || it.description || '',
      description: it.description || it.rawDescription || '',
      productId: it.productId || '',
      createProduct: typeof it.createProduct === 'boolean' ? it.createProduct : !it.productId,
      suggestedSku: it.suggestedSku || '',
      newProductCategory: it.newProductCategory || (isInbound ? 'raw_material' : 'manufactured'),
      hsnCode: it.hsnCode || '',
      quantity: qty,
      unit: (it.unit || 'pcs').toLowerCase(),
      rate,
      discountPercent: Number(it.discountPercent || 0),
      gstRate,
      sourceQuote: it.sourceQuote || '',
      serialOrNotes: it.serialOrNotes || '',
      matchConfidence: it.matchConfidence || (it.productId ? 'exact' : 'new'),
    };
  });

  return {
    userDocumentType: userDocType,
    documentNumber: m.documentNumber || r.documentNumber || `DOC-${Date.now().toString().slice(-6)}`,
    referenceNumber: m.referenceNumber || r.referenceNumber || '',
    date: toDateInput(m.date || r.date),
    dueDate: m.dueDate || r.dueDate ? toDateInput(m.dueDate || r.dueDate) : '',
    gstType: m.gstType || 'intra',
    placeOfSupply: m.placeOfSupply || r.placeOfSupply || '',
    notes: m.notes || r.notes || '',
    receiveStock: userDocType === 'purchase_bill',
    warehouseId: m.warehouseId || '',
    party: {
      name: partySrc.name || r.seller?.name || r.buyer?.name || '',
      gstin: partySrc.gstin || r.seller?.gstin || r.buyer?.gstin || '',
      state: partySrc.state || r.seller?.state || r.buyer?.state || '',
      address: partySrc.address || r.seller?.address || '',
      phone: partySrc.phone || r.seller?.phone || '',
      email: partySrc.email || r.seller?.email || '',
      createParty: typeof partySrc.createParty === 'boolean' ? partySrc.createParty : !hasMatch,
      supplierId: partySrc.supplierId || '',
      customerId: partySrc.customerId || '',
      ledgerId: partySrc.ledgerId || '',
    },
    items: items.length
      ? items
      : [
          {
            rawDescription: '',
            description: '',
            productId: '',
            createProduct: true,
            suggestedSku: '',
            newProductCategory: 'raw_material',
            hsnCode: '',
            quantity: 1,
            unit: 'pcs',
            rate: 0,
            discountPercent: 0,
            gstRate: 18,
            sourceQuote: '',
            serialOrNotes: '',
            matchConfidence: 'new',
          },
        ],
  };
}

export default function DocumentImportPage({ request, onNavigate, company = null, demoMode = false }) {
  const [state, setState] = useState({
    items: [],
    learnings: [],
    suppliers: [],
    customers: [],
    products: [],
    warehouses: [],
    ledgers: [],
    configured: { cloudinary: false, gemini: false },
  });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [posting, setPosting] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [uploadAsType, setUploadAsType] = useState('purchase_bill');
  const [activeDoc, setActiveDoc] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [banner, setBanner] = useState(null);

  const loadData = async (selectId = null, extractedOverride = null) => {
    setLoading(true);
    try {
      const res = await request('/documents');
      setState(res);

      if (selectId === '__NONE__') return;

      const target = selectId
        ? res.items.find((x) => x._id === selectId)
        : activeDoc
        ? res.items.find((x) => x._id === activeDoc._id)
        : res.items.find((x) => x.status === 'pending_review');

      if (target && (!activeDoc || selectId || target._id === activeDoc._id)) {
        setActiveDoc(target);
        if (extractedOverride || target.status !== 'posted') {
          const nextForm = buildReviewState(target, extractedOverride);
          if (res.warehouses?.length && !nextForm.warehouseId) {
            nextForm.warehouseId = res.warehouses[0]._id;
          }
          setForm(nextForm);
        }
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleExtract = async (e) => {
    e.preventDefault();
    if (demoMode) {
      setError('Read-Only Live Demo: new document uploads are disabled here. Inspect the seeded Tax Invoice review draft below, or create a free workspace to scan live PDFs.');
      return;
    }
    if (!selectedFiles.length) {
      setError('Select at least one PDF or invoice image (JPG, PNG, WEBP) first.');
      return;
    }
    setError('');
    setNotice('');
    setBanner(null);
    setUploading(true);

    let lastDoc = null;
    let lastExtracted = null;
    let successCount = 0;

    try {
      for (let i = 0; i < selectedFiles.length; i += 1) {
        const file = selectedFiles[i];
        setUploadProgress(`Processing ${i + 1} of ${selectedFiles.length}: ${file.name}…`);

        const fd = new FormData();
        fd.append('file', file);
        fd.append('userDocumentType', uploadAsType);

        const resp = await fetch(`${API_BASE}/documents/extract`, {
          method: 'POST',
          credentials: 'include',
          body: fd,
        });
        const text = await resp.text();
        let payload;
        try {
          payload = JSON.parse(text);
        } catch {
          throw new Error(`Upload failed (${resp.status}): ${text.slice(0, 120)}`);
        }
        if (!resp.ok) {
          throw new Error(`${file.name}: ${payload.error || payload.message || `Extraction failed (${resp.status})`}`);
        }

        lastDoc = payload.document;
        lastExtracted = payload.extracted;
        successCount += 1;
      }

      if (lastDoc) {
        setActiveDoc(lastDoc);
        const review = buildReviewState(lastDoc, lastExtracted);
        if (state.warehouses?.length && !review.warehouseId) {
          review.warehouseId = state.warehouses[0]._id;
        }
        setForm(review);
        setSelectedFiles([]);
        // Pass lastExtracted directly so loadData preserves the full fresh draft cleanly
        await loadData(lastDoc._id, lastExtracted);
        if (successCount > 1) {
          setNotice(`${successCount} documents uploaded and extracted. Review each item below before posting.`);
        }
      }
    } catch (err) {
      setError(err.message);
      if (lastDoc) {
        await loadData(lastDoc._id, lastExtracted);
      }
    } finally {
      setUploading(false);
      setUploadProgress('');
    }
  };

  const handleRetryExtract = async () => {
    if (!activeDoc || activeDoc.status === 'posted') return;
    setError('');
    setNotice('');
    setRetrying(true);
    try {
      const payload = await request(`/documents/${activeDoc._id}/retry`, 'POST');
      setActiveDoc(payload.document);
      const review = buildReviewState(payload.document, payload.extracted);
      if (state.warehouses?.length && !review.warehouseId) {
        review.warehouseId = state.warehouses[0]._id;
      }
      setForm(review);
      await loadData(payload.document._id, payload.extracted);
      setNotice('Re-extraction completed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setRetrying(false);
    }
  };

  const handleDocTypeSwitch = (nextType) => {
    if (!form) return;
    const isInbound = ['purchase_bill', 'material_inward'].includes(nextType);
    const hasExisting = isInbound ? Boolean(form.party.supplierId) : Boolean(form.party.customerId);
    setForm((prev) => ({
      ...prev,
      userDocumentType: nextType,
      receiveStock: nextType === 'purchase_bill' ? prev.receiveStock : false,
      party: {
        ...prev.party,
        createParty: !hasExisting,
      },
    }));
  };

  const updateItem = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    }));
  };

  const totals = useMemo(() => {
    if (!form) return { taxable: 0, tax: 0, grand: 0 };
    return form.items.reduce(
      (acc, it) => {
        const sub = Number(it.quantity || 0) * Number(it.rate || 0) * (1 - Number(it.discountPercent || 0) / 100);
        const tax = form.gstType === 'exempt' ? 0 : (sub * Number(it.gstRate || 0)) / 100;
        return {
          taxable: acc.taxable + sub,
          tax: acc.tax + tax,
          grand: acc.grand + sub + tax,
        };
      },
      { taxable: 0, tax: 0, grand: 0 },
    );
  }, [form]);

  const handleConfirmPost = async (e) => {
    e.preventDefault();
    if (!activeDoc || !form || posting) return;
    setError('');
    setNotice('');
    setPosting(true);
    try {
      const payload = {
        ...form,
        idempotencyKey: `${activeDoc._id}:${form.documentNumber}`,
        items: form.items.map((it) => ({
          ...it,
          quantity: Number(it.quantity || 1),
          rate: Number(it.rate || 0),
          discountPercent: Number(it.discountPercent || 0),
          gstRate: Number(it.gstRate || 0),
        })),
      };
      const res = await request(`/documents/${activeDoc._id}/confirm`, 'POST', payload);
      setBanner({
        label: res.linkedRecordLabel,
        type: res.linkedRecordType,
        createdSupplier: res.createdSupplier?.name,
        createdCustomer: res.createdCustomer?.name,
        createdProducts: (res.createdProducts || []).map((p) => p.name),
      });
      setActiveDoc(res.document);
      await loadData(res.document._id);
    } catch (err) {
      setError(err.message);
    } finally {
      setPosting(false);
    }
  };

  const handleDeleteDoc = async (id) => {
    if (!id || deletingId) return;
    setError('');
    setNotice('');
    setDeletingId(id);
    try {
      const res = await request(`/documents/${id}`, 'DELETE');
      const remaining = state.items.filter((x) => x._id !== id);
      setState((prev) => ({ ...prev, items: remaining }));
      if (activeDoc?._id === id) {
        const nextDoc = remaining.find((x) => x.status === 'pending_review') || null;
        setActiveDoc(nextDoc);
        setForm(nextDoc ? buildReviewState(nextDoc) : null);
      }
      setNotice(
        res.archivedPostedEntry
          ? 'Removed from capture list (posted accounting voucher/order in ERP was kept untouched).'
          : 'Document capture deleted cleanly.',
      );
      await loadData('__NONE__');
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId('');
    }
  };

  const handleDeleteLearning = async (id) => {
    setError('');
    try {
      await request(`/documents/learning/${id}`, 'DELETE');
      setState((prev) => ({ ...prev, learnings: prev.learnings.filter((l) => l._id !== id) }));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelectRow = async (docRow) => {
    setError('');
    setNotice('');
    setActiveDoc(docRow);
    setForm(buildReviewState(docRow));
    // Fetch full document details (including full rawExtraction.items if needed)
    try {
      const detail = await request(`/documents/${docRow._id}`);
      if (detail?.document) {
        setActiveDoc(detail.document);
        const review = buildReviewState(detail.document);
        if (state.warehouses?.length && !review.warehouseId) {
          review.warehouseId = state.warehouses[0]._id;
        }
        setForm(review);
      }
    } catch {
      // Keep local list snapshot if fetch fails
    }
  };

  const isInboundMode = form ? ['purchase_bill', 'material_inward'].includes(form.userDocumentType) : true;
  const partyOptions = isInboundMode ? state.suppliers : state.customers;
  const partyMatched = isInboundMode ? Boolean(form?.party.supplierId) : Boolean(form?.party.customerId);
  const currentDocTypeObj = DOC_TYPES.find((d) => d.id === form?.userDocumentType) || DOC_TYPES[0];
  const rawGrandTotal = Number(activeDoc?.rawExtraction?.grandTotal || activeDoc?.verifiedData?.grandTotal || 0);
  const isPdfDoc =
    activeDoc?.mimeType === 'application/pdf' ||
    String(activeDoc?.originalFilename || '').toLowerCase().endsWith('.pdf') ||
    String(activeDoc?.cloudinaryUrl || '').toLowerCase().endsWith('.pdf');
  const checks = activeDoc?.validationSummary?.checks || [];

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {/* Clean Upload Bar */}
      <section className="panel">
        <div className="section-heading" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={18} /> Bill &amp; Document Capture
            </h3>
            <p className="muted">
              1. Upload invoice PDF or photo &rarr; 2. Hybrid text + OCR extracts party, HSN, qty &amp; GST &rarr; 3. Verify and post safely.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className={`pill ${state.configured?.gemini ? 'pill-ok' : 'pill-warn'}`}>
              OCR Reader: {state.configured?.gemini ? 'Ready' : 'Key Missing'}
            </span>
            <span className={`pill ${state.configured?.cloudinary ? 'pill-ok' : 'pill-warn'}`}>
              File Vault: {state.configured?.cloudinary ? 'Cloudinary Ready' : 'Not Configured'}
            </span>
            <button type="button" className="small" onClick={() => loadData()} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        <form onSubmit={handleExtract} style={{ display: 'grid', gap: 14 }}>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', alignItems: 'end', marginBottom: 0 }}>
            <label>
              Save Document As (Your Preference)
              <select value={uploadAsType} onChange={(e) => setUploadAsType(e.target.value)}>
                {DOC_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <small className="muted">
                Vendor bills printed as "Tax Invoice" are usually saved as your <b>Purchase Bill</b>.
              </small>
            </label>

            <label>
              Attach Bill PDF(s) or Image(s) (Max 4 MB each)
              <input
                type="file"
                multiple
                accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
              />
              <small className="muted">
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} file(s) selected: ${selectedFiles.map((f) => f.name).join(', ')}`
                  : 'Digital PDFs extract fast via native text layer; scanned PDFs & photos use vision OCR.'}
              </small>
            </label>

            <div style={{ display: 'flex', alignItems: 'center' }}>
              <button type="submit" className="primary" style={{ width: '100%' }} disabled={uploading || !selectedFiles.length}>
                <Upload size={16} />{' '}
                {uploading
                  ? uploadProgress || 'Reading Document…'
                  : `Upload & Read${selectedFiles.length > 1 ? ` (${selectedFiles.length})` : ''} as ${DOC_TYPES.find((t) => t.id === uploadAsType)?.short}`}
              </button>
            </div>
          </div>
        </form>
      </section>

      {error && (
        <div className="error banner" style={{ marginBottom: 0 }} onClick={() => setError('')}>
          <span>{error}</span>
          <span>&times;</span>
        </div>
      )}

      {notice && (
        <div className="doc-notice-bar is-ok" style={{ marginBottom: 0 }} onClick={() => setNotice('')}>
          <span>{notice}</span>
          <span style={{ cursor: 'pointer' }}>&times;</span>
        </div>
      )}

      {banner && (
        <section className="panel doc-notice-bar is-ok" style={{ marginBottom: 0 }}>
          <div>
            <strong>
              <CheckCircle2 size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Posted {banner.label}
            </strong>
            <div className="muted" style={{ marginTop: 4 }}>
              {banner.createdSupplier && `New Supplier created: ${banner.createdSupplier}. `}
              {banner.createdCustomer && `New Customer created: ${banner.createdCustomer}. `}
              {banner.createdProducts?.length > 0 && `New Items created: ${banner.createdProducts.join(', ')}.`}
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              className="small"
              onClick={() =>
                onNavigate(
                  banner.type === 'sales_order'
                    ? { page: 'Sales Orders' }
                    : banner.type === 'material_inward'
                    ? { page: 'Material Inwards' }
                    : { page: 'Finance & Tally', subTab: 'gst' },
                )
              }
            >
              Open Module &rarr;
            </button>
          )}
        </section>
      )}

      {/* Verification & Posting Workbench */}
      {activeDoc && form && (
        <section className="panel">
          <div className="section-heading" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <div>
              <h3 style={{ marginBottom: 2 }}>
                Verify Extracted Details &mdash; {activeDoc.originalFilename || 'Document'}
              </h3>
              <span className="muted">
                Header: <b>{activeDoc.detectedHeader || 'Invoice'}</b> &middot; Saving to:{' '}
                <b>{currentDocTypeObj.label}</b>
                {activeDoc.preprocessSummary?.extractedWith && (
                  <> &middot; Mode: <span className="mono">{activeDoc.preprocessSummary.extractedWith}</span></>
                )}
                {activeDoc.timingsMs?.total ? (
                  <> &middot; Processed in <b>{(activeDoc.timingsMs.total / 1000).toFixed(1)}s</b></>
                ) : null}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className={`pill ${activeDoc.status === 'posted' ? 'pill-ok' : 'pill-warn'}`}>
                {activeDoc.status === 'posted' ? 'Posted to ERP' : 'Pending Verification'}
              </span>
              {activeDoc.validationSummary?.overallState && (
                <span className={`pill ${activeDoc.validationSummary.overallState === 'VERIFIED' ? 'pill-ok' : 'pill-warn'}`}>
                  {activeDoc.validationSummary.overallState === 'VERIFIED' ? 'Checks Passed' : 'Needs Review'}
                </span>
              )}
              {activeDoc.status !== 'posted' && (
                <button type="button" className="small" onClick={handleRetryExtract} disabled={retrying}>
                  <RotateCcw size={13} /> {retrying ? 'Re-Scanning…' : 'Re-Scan'}
                </button>
              )}
              {activeDoc.cloudinaryUrl && (
                <a className="small" href={activeDoc.cloudinaryUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={13} /> Open Stored File
                </a>
              )}
              <button
                type="button"
                className="small"
                disabled={deletingId === activeDoc._id}
                onClick={() => handleDeleteDoc(activeDoc._id)}
                title="Remove this capture"
              >
                <Trash2 size={13} /> {deletingId === activeDoc._id ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>

          {checks.length > 0 && activeDoc.status !== 'posted' && (
            <div className="doc-notice-bar is-warn" style={{ marginBottom: 14 }}>
              <div style={{ display: 'grid', gap: 4 }}>
                <strong style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={14} /> Automated Verification Notes ({checks.length})
                </strong>
                {checks.map((c, idx) => (
                  <div key={idx} className="muted" style={{ fontSize: 12 }}>
                    &bull; {c.message}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="doc-studio-grid">
            {/* Left: Original File Viewer */}
            <div className="doc-preview-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: 13 }}>Source Document</strong>
                <span className="muted" style={{ fontSize: 12 }}>
                  {(Number(activeDoc.fileSize || 0) / 1024).toFixed(0)} KB
                  {activeDoc.preprocessSummary?.pageCount ? ` · ${activeDoc.preprocessSummary.pageCount} pg` : ''}
                </span>
              </div>
              {activeDoc.cloudinaryUrl ? (
                isPdfDoc ? (
                  <iframe title="Uploaded Bill PDF" src={activeDoc.cloudinaryUrl} className="doc-preview-frame" />
                ) : (
                  <img src={activeDoc.cloudinaryUrl} alt={activeDoc.originalFilename} className="doc-preview-img" />
                )
              ) : (
                <div className="muted" style={{ padding: 24, textAlign: 'center' }}>Preview not available</div>
              )}

              {activeDoc.status === 'posted' && activeDoc.linkedRecordLabel && (
                <div className="doc-notice-bar is-ok" style={{ marginTop: 12 }}>
                  <span>
                    Posted as <strong>{activeDoc.linkedRecordLabel}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* Right: Editable Accounting Fields */}
            <form onSubmit={handleConfirmPost} style={{ display: 'grid', gap: 16 }}>
              {/* Target Module Switcher */}
              <div className="doc-notice-bar">
                <div>
                  <strong style={{ fontSize: 13 }}>Destination Module</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Confirm where this entry should be recorded (your choice overrides printed headers).
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {DOC_TYPES.map((dt) => {
                    const selected = form.userDocumentType === dt.id;
                    return (
                      <button
                        key={dt.id}
                        type="button"
                        disabled={activeDoc.status === 'posted'}
                        className={selected ? 'primary' : 'small'}
                        style={{ minHeight: 34, padding: '6px 12px' }}
                        onClick={() => handleDocTypeSwitch(dt.id)}
                      >
                        {dt.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Party Resolution Box */}
              <div className={`doc-notice-bar ${partyMatched ? 'is-ok' : 'is-warn'}`}>
                <div style={{ flex: '1 1 280px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                    <Building2 size={15} />
                    <strong>
                      {isInboundMode ? 'Supplier / Vendor' : 'Customer / Buyer'}: {form.party.name || 'Not Detected'}
                    </strong>
                    {form.party.gstin && <span className="pill">GSTIN: {form.party.gstin}</span>}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {partyMatched
                      ? `Matched with existing ${isInboundMode ? 'Supplier' : 'Customer'} record.`
                      : form.party.createParty
                      ? `Not found in your ${isInboundMode ? 'Suppliers' : 'Customers'}. Will create automatically when you post.`
                      : `Select an existing ${isInboundMode ? 'Supplier' : 'Customer'} from your master below.`}
                  </div>
                  {activeDoc.verifiedData?.evidence?.partyQuote && (
                    <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>
                      Evidence: {activeDoc.verifiedData.evidence.partyQuote}
                    </div>
                  )}
                </div>

                {activeDoc.status !== 'posted' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {!partyMatched && (
                      <>
                        <button
                          type="button"
                          className={form.party.createParty ? 'primary' : 'small'}
                          style={{ minHeight: 34, padding: '6px 12px' }}
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              party: { ...p.party, createParty: true, supplierId: '', customerId: '' },
                            }))
                          }
                        >
                          Yes, Create Party
                        </button>
                        <button
                          type="button"
                          className={!form.party.createParty ? 'primary' : 'small'}
                          style={{ minHeight: 34, padding: '6px 12px' }}
                          onClick={() =>
                            setForm((p) => ({ ...p, party: { ...p.party, createParty: false } }))
                          }
                        >
                          Link Existing
                        </button>
                      </>
                    )}
                    <select
                      style={{ minWidth: 210, maxWidth: 260 }}
                      value={isInboundMode ? form.party.supplierId : form.party.customerId}
                      onChange={(e) => {
                        const val = e.target.value;
                        const picked = partyOptions.find((x) => x._id === val);
                        setForm((p) => ({
                          ...p,
                          party: {
                            ...p.party,
                            [isInboundMode ? 'supplierId' : 'customerId']: val,
                            createParty: !val,
                            name: picked ? picked.name : p.party.name,
                            gstin: picked?.gstin || p.party.gstin,
                            state: picked?.state || p.party.state,
                          },
                        }));
                      }}
                    >
                      <option value="">-- Create New: {form.party.name || 'Party'} --</option>
                      {partyOptions.map((x) => (
                        <option key={x._id} value={x._id}>
                          {x.name} {x.gstin ? `(${x.gstin})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Header Fields */}
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', marginBottom: 0 }}>
                <label>
                  Party Name *
                  <input
                    required
                    disabled={activeDoc.status === 'posted'}
                    value={form.party.name}
                    onChange={(e) => setForm((p) => ({ ...p, party: { ...p.party, name: e.target.value } }))}
                  />
                </label>
                <label>
                  Party GSTIN / TAX ID
                  <input
                    disabled={activeDoc.status === 'posted'}
                    value={form.party.gstin}
                    placeholder="Optional"
                    onChange={(e) => setForm((p) => ({ ...p, party: { ...p.party, gstin: e.target.value.toUpperCase() } }))}
                  />
                </label>
                <label>
                  Invoice / Bill No *
                  <input
                    required
                    disabled={activeDoc.status === 'posted'}
                    value={form.documentNumber}
                    onChange={(e) => setForm((p) => ({ ...p, documentNumber: e.target.value }))}
                  />
                </label>
                <label>
                  Bill Date *
                  <input
                    type="date"
                    required
                    disabled={activeDoc.status === 'posted'}
                    value={form.date}
                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                  />
                </label>
                <label>
                  Order / PO / Challan Ref
                  <input
                    disabled={activeDoc.status === 'posted'}
                    value={form.referenceNumber}
                    onChange={(e) => setForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                  />
                </label>
                <label>
                  Tax Mode
                  <select
                    disabled={activeDoc.status === 'posted'}
                    value={form.gstType}
                    onChange={(e) => setForm((p) => ({ ...p, gstType: e.target.value }))}
                  >
                    <option value="intra">Intra-State (CGST + SGST / VAT)</option>
                    <option value="inter">Inter-State (IGST)</option>
                    <option value="exempt">Exempt / No Tax</option>
                  </select>
                </label>
              </div>

              {form.userDocumentType === 'purchase_bill' && activeDoc.status !== 'posted' && (
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', padding: '8px 12px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                    <input
                      type="checkbox"
                      style={{ width: 16, minHeight: 16 }}
                      checked={form.receiveStock}
                      onChange={(e) => setForm((p) => ({ ...p, receiveStock: e.target.checked }))}
                    />
                    Also add billed quantities into warehouse stock
                  </label>
                  {form.receiveStock && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                      Warehouse
                      <select
                        style={{ minWidth: 180 }}
                        value={form.warehouseId}
                        onChange={(e) => setForm((p) => ({ ...p, warehouseId: e.target.value }))}
                      >
                        <option value="">Default Warehouse</option>
                        {state.warehouses.map((w) => (
                          <option key={w._id} value={w._id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}

              {/* Line Items as Spacious Responsive Cards */}
              <div style={{ display: 'grid', gap: 12 }}>
                <div className="section-heading" style={{ marginBottom: 0 }}>
                  <strong style={{ fontSize: 14 }}>
                    <Package size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                    Line Items ({form.items.length})
                  </strong>
                  {activeDoc.status !== 'posted' && (
                    <button
                      type="button"
                      className="small"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          items: [
                            ...p.items,
                            {
                              rawDescription: '',
                              description: '',
                              productId: '',
                              createProduct: true,
                              suggestedSku: '',
                              newProductCategory: 'raw_material',
                              hsnCode: '',
                              quantity: 1,
                              unit: 'pcs',
                              rate: 0,
                              discountPercent: 0,
                              gstRate: 18,
                              sourceQuote: '',
                              serialOrNotes: '',
                              matchConfidence: 'new',
                            },
                          ],
                        }))
                      }
                    >
                      <Plus size={14} /> Add Line Item
                    </button>
                  )}
                </div>

                {form.items.map((it, idx) => {
                  const sub = Number(it.quantity || 0) * Number(it.rate || 0) * (1 - Number(it.discountPercent || 0) / 100);
                  const taxAmt = form.gstType === 'exempt' ? 0 : (sub * Number(it.gstRate || 0)) / 100;
                  const lineTotal = sub + taxAmt;
                  const unitOptions = getStockUnits(company, [it.unit]);
                  const categoryOptions = Object.entries(getCategoryMap(company));
                  const taxRateNum = Number(it.gstRate || 0);
                  const taxOptions = BASE_TAX_RATES.includes(taxRateNum)
                    ? BASE_TAX_RATES
                    : [...BASE_TAX_RATES, taxRateNum].sort((a, b) => a - b);

                  return (
                    <div key={idx} className={`doc-line-card ${!it.productId ? 'is-new' : ''}`}>
                      {/* Item Title + Product Link Row */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="count">#{idx + 1}</span>
                          {it.productId ? (
                            <span className="pill pill-ok">Matched Existing Product</span>
                          ) : (
                            <span className="pill pill-warn">
                              {it.createProduct ? 'New Product — Will Create on Post' : 'Unlinked Custom Line'}
                            </span>
                          )}
                          {it.sourceQuote && (
                            <span className="mono muted" style={{ fontSize: 11 }}>
                              Source: {it.sourceQuote}
                            </span>
                          )}
                        </div>
                        {activeDoc.status !== 'posted' && form.items.length > 1 && (
                          <button
                            type="button"
                            className="small"
                            onClick={() =>
                              setForm((p) => ({ ...p, items: p.items.filter((_, j) => j !== idx) }))
                            }
                          >
                            <Trash2 size={13} /> Remove
                          </button>
                        )}
                      </div>

                      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', marginBottom: 0 }}>
                        <label>
                          Item Name / Description *
                          <input
                            required
                            disabled={activeDoc.status === 'posted'}
                            value={it.description}
                            onChange={(e) => updateItem(idx, { description: e.target.value })}
                          />
                        </label>

                        <label>
                          Product Master Match
                          <select
                            disabled={activeDoc.status === 'posted'}
                            value={it.productId}
                            onChange={(e) => {
                              const pid = e.target.value;
                              const prod = state.products.find((p) => p._id === pid);
                              updateItem(idx, {
                                productId: pid,
                                createProduct: !pid,
                                unit: prod?.unit || it.unit,
                              });
                            }}
                          >
                            <option value="">Not in master &mdash; Handle below</option>
                            {state.products.map((p) => (
                              <option key={p._id} value={p._id}>
                                {p.sku} &middot; {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {!it.productId && activeDoc.status !== 'posted' && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '8px 10px', background: '#fffbeb', borderRadius: 8, border: '1px solid #fde68a' }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: '#92400e' }}>
                            "{it.description || 'This item'}" is missing from Product Master:
                          </span>
                          <button
                            type="button"
                            className={it.createProduct ? 'primary' : 'small'}
                            style={{ minHeight: 32, padding: '4px 10px' }}
                            onClick={() => updateItem(idx, { createProduct: true })}
                          >
                            Yes, Create Product
                          </button>
                          <button
                            type="button"
                            className={!it.createProduct ? 'primary' : 'small'}
                            style={{ minHeight: 32, padding: '4px 10px' }}
                            onClick={() => updateItem(idx, { createProduct: false })}
                          >
                            Skip (One-Time Line)
                          </button>
                          {it.createProduct && (
                            <>
                              <select
                                style={{ width: 'auto', minWidth: 185 }}
                                value={it.newProductCategory}
                                onChange={(e) => updateItem(idx, { newProductCategory: e.target.value })}
                              >
                                {categoryOptions.map(([k, lbl]) => (
                                  <option key={k} value={k}>
                                    {lbl}
                                  </option>
                                ))}
                              </select>
                              <input
                                style={{ width: 'auto', minWidth: 150 }}
                                placeholder="Auto SKU (Optional)"
                                value={it.suggestedSku}
                                onChange={(e) => updateItem(idx, { suggestedSku: e.target.value })}
                              />
                            </>
                          )}
                        </div>
                      )}

                      {/* Spacious 6-field numeric grid: HSN, Qty, Unit, Rate, Disc %, GST % */}
                      <div className="doc-fields-grid">
                        <label>
                          HSN / SAC
                          <input
                            disabled={activeDoc.status === 'posted'}
                            value={it.hsnCode}
                            placeholder="e.g. 8483"
                            onChange={(e) => updateItem(idx, { hsnCode: e.target.value })}
                          />
                        </label>
                        <label>
                          Quantity *
                          <input
                            type="number"
                            min="0.001"
                            step="any"
                            required
                            disabled={activeDoc.status === 'posted'}
                            value={it.quantity}
                            onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                          />
                        </label>
                        <label>
                          Unit
                          <select
                            disabled={activeDoc.status === 'posted'}
                            value={it.unit}
                            onChange={(e) => updateItem(idx, { unit: e.target.value })}
                          >
                            {unitOptions.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Rate (₹) *
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            disabled={activeDoc.status === 'posted'}
                            value={it.rate}
                            onChange={(e) => updateItem(idx, { rate: e.target.value })}
                          />
                        </label>
                        <label>
                          Disc %
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            disabled={activeDoc.status === 'posted'}
                            value={it.discountPercent}
                            onChange={(e) => updateItem(idx, { discountPercent: e.target.value })}
                          />
                        </label>
                        <label>
                          GST / VAT %
                          <select
                            disabled={activeDoc.status === 'posted'}
                            value={taxRateNum}
                            onChange={(e) => updateItem(idx, { gstRate: Number(e.target.value) })}
                          >
                            {taxOptions.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 6, borderTop: '1px solid #f1f5f9', fontSize: 13 }}>
                        <span className="muted">
                          Taxable: <b>{money(sub)}</b> &nbsp;|&nbsp; Tax ({taxRateNum}%): <b>{money(taxAmt)}</b>
                        </span>
                        <strong>Line Total: {money(lineTotal)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Verification Totals & Confirm Action */}
              <div className="doc-notice-bar" style={{ background: '#f8fafc', borderColor: '#cbd5e1' }}>
                <div>
                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14 }}>
                    <span>
                      Subtotal: <b>{money(totals.taxable)}</b>
                    </span>
                    <span>
                      Tax Total: <b>{money(totals.tax)}</b>
                    </span>
                    <span>
                      Computed Total: <strong>{money(totals.grand)}</strong>
                    </span>
                    {rawGrandTotal > 0 && Math.abs(rawGrandTotal - totals.grand) > 2 && (
                      <span style={{ color: '#b45309', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <AlertTriangle size={14} /> Document Total printed: {money(rawGrandTotal)}
                      </span>
                    )}
                  </div>
                </div>

                {activeDoc.status !== 'posted' && (
                  <button type="submit" className="primary" disabled={posting}>
                    <CheckCircle2 size={16} /> {posting ? 'Posting…' : `Verify & Post ${currentDocTypeObj.label}`}
                  </button>
                )}
              </div>
            </form>
          </div>
        </section>
      )}

      {/* Recent Document Captures */}
      <section className="panel">
        <h3 style={{ marginBottom: 10 }}>Recent Document Uploads ({state.items.length})</h3>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>File</th>
                <th>Party Detected</th>
                <th>Saved As</th>
                <th>Total</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((d) => {
                const partyName = d.verifiedData?.party?.name || d.rawExtraction?.seller?.name || d.rawExtraction?.buyer?.name || '—';
                const totalVal = d.verifiedData?.grandTotal || d.rawExtraction?.grandTotal || 0;
                return (
                  <tr key={d._id}>
                    <td>{new Date(d.createdAt).toLocaleDateString()}</td>
                    <td>
                      <strong>{d.originalFilename}</strong>
                    </td>
                    <td>{partyName}</td>
                    <td>{DOC_TYPES.find((t) => t.id === d.userDocumentType)?.short || d.userDocumentType}</td>
                    <td className="num">{money(totalVal)}</td>
                    <td>
                      <span className={`pill ${d.status === 'posted' ? 'pill-ok' : 'pill-warn'}`}>
                        {d.linkedRecordLabel || (d.status === 'posted' ? 'Posted' : 'Needs Review')}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="small"
                          onClick={() => handleSelectRow(d)}
                        >
                          {d.status === 'posted' ? 'View' : 'Review & Post'}
                        </button>
                        <button
                          type="button"
                          className="small"
                          disabled={deletingId === d._id}
                          onClick={() => handleDeleteDoc(d._id)}
                          title="Delete capture"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!state.items.length && (
                <tr>
                  <td colSpan="7" className="muted">
                    No bills or documents uploaded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Saved Vendor / Product Memory Rules */}
      {state.learnings?.length > 0 && (
        <section className="panel">
          <div style={{ marginBottom: 10 }}>
            <h3>Saved Vendor &amp; Product Mappings ({state.learnings.length})</h3>
            <p className="muted">
              Remembered vendor defaults, document types, and item name links saved from your verified posts.
            </p>
          </div>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Vendor Key</th>
                  <th>Default Type</th>
                  <th>Linked Master</th>
                  <th>Item Aliases</th>
                  <th>Posts</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {state.learnings.map((l) => (
                  <tr key={l._id}>
                    <td className="mono">{l.vendorName || l.vendorKey}</td>
                    <td>{DOC_TYPES.find((t) => t.id === l.preferredDocType)?.short || l.preferredDocType}</td>
                    <td>{l.supplierId ? 'Linked Supplier' : l.customerId ? 'Linked Customer' : '—'}</td>
                    <td>{(l.itemAliases || []).length} items</td>
                    <td>{l.correctionCount || 1}</td>
                    <td>
                      <button type="button" className="small" onClick={() => handleDeleteLearning(l._id)} title="Remove mapping">
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
