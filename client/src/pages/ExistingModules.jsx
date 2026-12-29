import React, { useMemo, useState } from 'react';
import { Plus, Download, Printer, Pencil, Trash2, QrCode } from 'lucide-react';
import SearchSelect from '../components/SearchSelect.jsx';
import ExportBar from '../components/ExportBar.jsx';
import EditRecordModal from '../components/EditRecordModal.jsx';
import NewRecordDrawer from '../components/NewRecordDrawer.jsx';
import ManufacturingBOMBuilder from '../components/ManufacturingBOMBuilder.jsx';
import { exportTablePDF, generateOrderPDF } from '../lib/exportUtils.js';
import { getCategoryMap, getStockUnits } from '../lib/catalogOptions.js';

const isOid = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));
const resolveProd = (map, id, name, sku) => {
  if (name) return sku ? `${name} (${sku})` : name;
  const p = map?.get?.(String(id || ''));
  if (p) return p.sku ? `${p.name} (${p.sku})` : p.name;
  return id && !isOid(id) ? String(id) : 'Product item';
};

const money = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n || 0);
const date = (s) => (s ? new Date(s).toLocaleString() : '—');
// Closed orders (status completed/closed/cancelled OR fully delivered) stay visible in their own module
// tables, but are hidden from dropdowns/suggestions everywhere else and from the dashboard.
const isOrderClosed = (o) => {
  if (!o) return true;
  if (['completed', 'closed', 'cancelled'].includes(String(o.status || '').toLowerCase())) return true;
  if (o.isClosed === true) return true;
  if (o.remainingQuantity !== undefined && Number(o.remainingQuantity) <= 0) return true;
  return false;
};
const buildClosedOrderSet = (data) => {
  const closed = new Set();
  for (const list of [
    data?.['salesorders/fulfillment']?.items || [],
    data?.salesorders?.items || [],
    data?.['jobworkorders/fulfillment']?.items || [],
    data?.jobworkorders?.items || [],
  ]) {
    for (const o of list) if (isOrderClosed(o)) closed.add(String(o._id));
  }
  return closed;
};
const isBatchClosed = (b, closedSet) =>
  !b || ['dispatched', 'rejected'].includes(String(b.status || '').toLowerCase()) || closedSet.has(String(b.orderId || ''));
export const itemCategories = {
  unclassified: 'Unclassified / legacy',
  customer_owned: 'Customer-supplied material / component',
  manufactured: 'In-house manufactured product',
  raw_material: 'Raw material',
  stationery: 'Office stationery',
  machine_spare: 'Machine spare / equipment part',
  consumable: 'Consumable',
  miscellaneous: 'Miscellaneous',
};

const PROD_ROLES = ['owner', 'admin', 'production_user', 'production_supervisor', 'production_manager'];
const STORE_ROLES = ['owner', 'admin', 'store_user', 'store_supervisor', 'store_manager'];
const manufacturingConfig = {
  Customers: { endpoint: 'customers', roles: ['owner', 'admin', 'finance_manager', 'accountant'], fields: [['name', 'Customer name'], ['customerCode', 'Customer code', 'text', false], ['gstin', 'GSTIN', 'text', false], ['state', 'State', 'text', false], ['email', 'Email', 'email', false], ['phone', 'Phone', 'text', false]] },
  Operators: { endpoint: 'operators', roles: PROD_ROLES, fields: [['name', 'Operator name'], ['employeeCode', 'Employee code']] },
  Machines: { endpoint: 'machines', roles: PROD_ROLES, fields: [['name', 'Machine name'], ['code', 'Machine code'], ['location', 'Location', 'text', false]] },
  'Material Lots': { endpoint: 'materiallots', roles: STORE_ROLES, fields: [['lotNumber', 'Lot number'], ['materialName', 'Material name'], ['quantity', 'Quantity', 'number'], ['supplierId', 'Supplier', 'supplier', false], ['orderType', 'Linked order type', 'orderType'], ['orderId', 'Sales / jobwork order (N/A allowed)', 'linkedorder', false]] },
  Drawings: { endpoint: 'drawings', roles: ['owner', 'admin', 'quality_manager'], fields: [['productId', 'Product', 'product'], ['drawingNumber', 'Drawing number'], ['revision', 'First revision']] },
  'Sales Orders': { endpoint: 'salesorders', roles: ['owner', 'admin'], fields: [['orderNumber', 'Order number'], ['customerId', 'Customer', 'customer'], ['productId', 'Product', 'product'], ['quantity', 'Order quantity', 'number'], ['unitPrice', 'Rate per unit (₹)', 'decimal', false], ['orderType', 'Order type', 'salesType']] },
  'Production Batches': { endpoint: 'productionbatches', roles: PROD_ROLES, fields: [['batchNumber', 'Batch number'], ['orderType', 'Order type', 'batchOrderType'], ['orderId', 'Sales / jobwork order', 'allorders'], ['productId', 'Product', 'product'], ['plannedQuantity', 'Planned quantity', 'number'], ['drawingId', 'Drawing (optional)', 'drawing', false], ['drawingRevision', 'Drawing revision (optional)', 'text', false], ['materialLotIds', 'Approved material lots (optional)', 'lots', false], ['routingId', 'Routing (optional)', 'routing', false]] },
  'Production Records': { endpoint: 'productionrecords', roles: PROD_ROLES, fields: [['batchId', 'Production batch', 'batch'], ['setupStepId', 'Routing setup', 'setupstep', false], ['machineId', 'Machine (optional for manual setup)', 'machine', false], ['recordDate', 'Date *', 'date'], ['inTime', 'In Time (auto-marks attendance) *', 'time'], ['outTime', 'Out Time (auto-marks attendance) *', 'time'], ['quantity', 'Total produced', 'number'], ['okQuantity', 'OK quantity', 'number'], ['rejectedQuantity', 'Rejected quantity', 'number'], ['reworkQuantity', 'Rework quantity', 'number'], ['operatorId', 'Operator', 'operator'], ['shift', 'Shift', 'shift'], ['notes', 'Notes', 'text', false]] },
  Inspections: { endpoint: 'inspections', roles: ['owner', 'admin', 'quality_manager', 'qc_inspector'], fields: [['batchId', 'Production batch', 'batch'], ['inspectionType', 'Inspection type', 'inspectionType'], ['populationQuantity', 'Population quantity', 'number'], ['inspectedQuantity', 'Sample quantity', 'number'], ['okQuantity', 'OK quantity', 'number'], ['rejectedQuantity', 'Rejected quantity', 'number'], ['reworkQuantity', 'Rework quantity', 'number'], ['samplingMethod', 'Sampling method', 'text', false], ['parameterName', 'Parameter name'], ['lowerTolerance', 'Lower tolerance', 'decimal'], ['upperTolerance', 'Upper tolerance', 'decimal'], ['actualValue', 'Actual value', 'decimal']] },
  Dispatches: { endpoint: 'dispatches', roles: STORE_ROLES, fields: [['batchId', 'Production batch', 'batch'], ['dispatchNumber', 'Dispatch number'], ['quantity', 'Dispatch quantity', 'number']] },
};

export function ReceivingForm({ po, products, busy, submit }) {
  const remaining = po.lines.filter((l) => l.received < l.quantity);
  const [quantities, setQuantities] = useState(() =>
    Object.fromEntries(remaining.map((l) => [String(l.productId?._id || l.productId), String(l.quantity - l.received)])),
  );
  const [challanNumber, setChallanNumber] = useState('');
  const prodMap = useMemo(() => new Map((products || []).map((p) => [String(p._id), p])), [products]);
  const poLabel = po.poNumber || `PO-${po._id.slice(-6).toUpperCase()}`;
  async function receive(e) {
    e.preventDefault();
    const lines = remaining
      .map((l) => ({ productId: String(l.productId?._id || l.productId), quantity: Number(quantities[String(l.productId?._id || l.productId)] || 0) }))
      .filter((l) => l.quantity > 0);
    if (!lines.length) return;
    if (!window.confirm(`Create GRN & receive ${lines.reduce((s, l) => s + l.quantity, 0)} unit(s) against ${poLabel}?`)) return;
    if (await submit('/purchase-orders/' + po._id + '/receive', { lines, challanNumber })) {
      setQuantities({});
      setChallanNumber('');
    }
  }
  return (
    <form className="panel form" onSubmit={receive}>
      <div className="section-heading" style={{ marginBottom: 8 }}>
        <h3>{poLabel} · <span className="pill">{po.status}</span></h3>
        <span className="muted">{po.supplierName || 'Supplier'} → {po.warehouseName || 'Warehouse'}</span>
      </div>
      <div className="form-grid">
        <label>
          Supplier Challan / LR No (optional)
          <input value={challanNumber} onChange={(e) => setChallanNumber(e.target.value)} placeholder="DC-104" />
        </label>
        {remaining.map((l) => {
          const key = String(l.productId?._id || l.productId);
          const max = l.quantity - l.received;
          const pName = resolveProd(prodMap, key, l.productName, l.productSku);
          return (
            <label key={key}>
              {pName} · Pending {max} (Rate ₹{l.unitCost || 0})
              <input
                type="number"
                min="0"
                max={max}
                step="1"
                value={quantities[key] ?? ''}
                placeholder="Quantity to receive"
                onChange={(e) => setQuantities((q) => ({ ...q, [key]: e.target.value }))}
              />
            </label>
          );
        })}
      </div>
      <button className="primary" disabled={busy}>Create GRN &amp; Receive Goods</button>
    </form>
  );
}

export function ManufacturingPage({ page, data, user, busy, submit, request, setError, company = null, onTrace }) {
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [dispatchOrderId, setDispatchOrderId] = useState('');
  const [dispatchQty, setDispatchQty] = useState('');
  const [orderQty, setOrderQty] = useState('');
  const [orderRate, setOrderRate] = useState('');
  const [editing, setEditing] = useState(null);
  const [newOpen, setNewOpen] = useState(false);
  const cfg = manufacturingConfig[page];
  const items = page === 'Sales Orders' ? data['salesorders/fulfillment']?.items || data[cfg.endpoint]?.items || [] : data[cfg.endpoint]?.items || [];
  const closedOrderSet = useMemo(() => buildClosedOrderSet(data), [data]);
  const rawSales = data['salesorders/fulfillment']?.items || data.salesorders?.items || [];
  const rawJobs = data['jobworkorders/fulfillment']?.items || data.jobworkorders?.items || [];
  const lists = {
    supplier: data.suppliers?.items || [],
    product: data.products?.items || [],
    customer: data.customers?.items || [],
    machine: data.machines?.items || [],
    operator: data.operators?.items || [],
    salesorder: rawSales,
    openSalesOrders: rawSales.filter((o) => !isOrderClosed(o)),
    allorders: [...rawSales, ...rawJobs],
    openOrders: [...rawSales, ...rawJobs].filter((o) => !isOrderClosed(o)),
    batch: data.productionbatches?.items || [],
    openBatches: (data.productionbatches?.items || []).filter((b) => !isBatchClosed(b, closedOrderSet)),
    routing: data.processroutings?.items || [],
    setupstep: (data.processroutings?.items || []).flatMap((r) => r.steps.map((step) => ({ ...step, routingRevision: r.revision }))),
    drawing: data.drawings?.items || [],
    lots: (data.materiallots?.items || []).filter((x) => x.qcStatus === 'pass'),
  };
  const prodMap = useMemo(() => new Map(lists.product.map((p) => [String(p._id), p])), [lists.product]);
  const custMap = useMemo(() => new Map(lists.customer.map((c) => [String(c._id), c])), [lists.customer]);
  const names = {
    supplier: (x) => x.name,
    product: (x) => `${x.name} (${x.sku})`,
    customer: (x) => x.name,
    machine: (x) => x.name,
    operator: (x) => `${x.name} (${x.employeeCode})`,
    salesorder: (x) => `${x.orderNumber}${x.productName ? ' · ' + x.productName : ''}`,
    allorders: (x) => `${x.orderNumber}${x.productName ? ' · ' + x.productName : ''}`,
    batch: (x) => `${x.batchNumber}${x.productName ? ' · ' + x.productName : ''}`,
    routing: (x) => `${x.revision} · ${x.productSku || prodMap.get(String(x.productId))?.sku || ''}`,
    setupstep: (x) => `${x.name} (${x.routingRevision})`,
    drawing: (x) => `${x.drawingNumber} (${x.revisions?.map((r) => r.revision).join(', ')})`,
    lots: (x) => `${x.lotNumber} (${x.materialName})`,
  };
  const selectedBatch = lists.batch.find((b) => String(b._id) === String(selectedBatchId));
  const selectedProduct = lists.product.find((p) => String(p._id) === String(selectedBatch?.productId?._id || selectedBatch?.productId));
  const selectedRouting = lists.routing.find((r) => String(r._id) === String(selectedBatch?.routingId?._id || selectedBatch?.routingId));
  const productSetupSteps = page === 'Production Records' ? (selectedRouting?.steps || []).map((step) => ({ ...step, routingRevision: selectedRouting.revision })) : lists.setupstep;
  const dispatchSelectedSO = lists.salesorder.find((o) => String(o._id) === String(dispatchOrderId));
  const batchSelectedOrder = lists.allorders.find((o) => String(o._id) === String(selectedOrderId));
  const canCreate = cfg.roles.includes(user.role);
  const canModify = canCreate || ['owner', 'admin'].includes(user.role) || (page === 'Sales Orders' && STORE_ROLES.includes(user.role));

  function getEditFields() {
    if (page === 'Sales Orders') return [
      { name: 'orderNumber', label: 'Order number', required: true },
      { name: 'quantity', label: 'Quantity', type: 'number', min: 1, required: true },
      { name: 'unitPrice', label: 'Rate per unit (₹)', type: 'decimal', min: 0 },
      { name: 'status', label: 'Status', type: 'select', options: ['draft', 'confirmed', 'in_production', 'completed', 'cancelled'].map((s) => ({ value: s, label: s })) },
    ];
    if (page === 'Dispatches') return [
      { name: 'dispatchNumber', label: 'Dispatch number', required: true },
      { name: 'quantity', label: 'Quantity', type: 'number', min: 1, required: true },
      { name: 'vehicleNumber', label: 'Vehicle number' },
      { name: 'notes', label: 'Notes', type: 'textarea', full: true },
    ];
    if (page === 'Customers') return [
      { name: 'name', label: 'Customer name', required: true },
      { name: 'customerCode', label: 'Customer code' },
      { name: 'gstin', label: 'GSTIN' },
      { name: 'state', label: 'State' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'phone', label: 'Phone' },
    ];
    if (page === 'Machines') return [
      { name: 'name', label: 'Machine name', required: true },
      { name: 'code', label: 'Machine code', required: true },
      { name: 'location', label: 'Location' },
    ];
    if (page === 'Operators') return [
      { name: 'name', label: 'Operator name', required: true },
      { name: 'employeeCode', label: 'Employee code', required: true },
    ];
    if (page === 'Material Lots') return [
      { name: 'lotNumber', label: 'Lot number', required: true },
      { name: 'materialName', label: 'Material name', required: true },
      { name: 'quantity', label: 'Quantity', type: 'decimal', min: 0, required: true },
      { name: 'qcNotes', label: 'QC notes', type: 'textarea', full: true },
    ];
    if (page === 'Production Records') return [
      { name: 'recordDate', label: 'Date', type: 'date', required: true },
      { name: 'inTime', label: 'In Time', type: 'time', required: true },
      { name: 'outTime', label: 'Out Time', type: 'time', required: true },
      { name: 'quantity', label: 'Total produced', type: 'number', min: 0, required: true },
      { name: 'okQuantity', label: 'OK quantity', type: 'number', min: 0, required: true },
      { name: 'rejectedQuantity', label: 'Rejected quantity', type: 'number', min: 0, required: true },
      { name: 'reworkQuantity', label: 'Rework quantity', type: 'number', min: 0, required: true },
      { name: 'shift', label: 'Shift', required: true },
      { name: 'notes', label: 'Notes', type: 'textarea', full: true },
    ];
    return null;
  }
  const editFields = getEditFields();

  async function create(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form));
    for (const [key, , kind] of cfg.fields) {
      if (kind === 'number' || kind === 'decimal') d[key] = Number(d[key]);
      if (kind === 'lots') d[key] = d[key] ? [d[key]] : [];
      if ((d[key] === '' || d[key] === undefined) && kind !== 'lots') delete d[key];
    }
    if (page === 'Production Records') {
      const batch = lists.batch.find((x) => x._id === d.batchId);
      if (batch?.routingId && !d.setupStepId) { setError('Select a setup for routed production'); return; }
      if (!batch?.routingId) delete d.setupStepId;
    }
    if (page === 'Production Batches' && d.routingId) {
      const routing = lists.routing.find((x) => x._id === d.routingId);
      if (routing?.productId !== d.productId) { setError('Routing must belong to selected product'); return; }
    }
    if (page === 'Production Batches' && d.orderType === 'jobwork' && !lists.allorders.some((x) => x._id === d.orderId && x.orderedQuantity !== undefined)) {
      setError('Select a job work order for jobwork batch');
      return;
    }
    if (page === 'Material Lots') {
      if (d.orderType === 'na') delete d.orderId;
      else if (!d.orderId) { setError('Choose the linked sales/jobwork order'); return; }
      else if (!lists.allorders.some((x) => x._id === d.orderId && (d.orderType === 'jobwork' ? x.orderedQuantity !== undefined : x.orderedQuantity === undefined))) {
        setError('Order does not match selected order type');
        return;
      }
    }
    if (page === 'Inspections') {
      d.measurements = [{ parameterName: d.parameterName, lowerTolerance: d.lowerTolerance, upperTolerance: d.upperTolerance, actualValue: d.actualValue }];
      delete d.parameterName;
      delete d.lowerTolerance;
      delete d.upperTolerance;
      delete d.actualValue;
    }
    if (await submit('/' + cfg.endpoint, d)) {
      form.reset();
      setSelectedBatchId('');
      setOrderQty('');
      setOrderRate('');
      setNewOpen(false);
    }
  }
  async function action(path, body = {}, method = 'POST') { await submit(path, body, method); }
  const label = (x) => x.name || x.batchNumber || x.orderNumber || x.lotNumber || x.drawingNumber || x.dispatchNumber || x.code || x._id;

  return (
    <>
      {canCreate && (
        <NewRecordDrawer
          hideTrigger
          open={newOpen}
          onOpenChange={setNewOpen}
          title={page === 'Dispatches' ? 'Create Dispatch' : `Create ${page.slice(0, -1)}`}
          subtitle={`Enter details to add a new ${page.slice(0, -1).toLowerCase()} record.`}
        >
          {page === 'Dispatches' ? (
            <form
              className="sp-drawer-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = e.currentTarget;
                const d = Object.fromEntries(new FormData(f));
                d.quantity = Number(d.quantity || dispatchQty);
                if (!d.orderId) delete d.orderId;
                if (!d.batchId) delete d.batchId;
                if (await submit('/dispatches', d)) {
                  f.reset();
                  setDispatchOrderId('');
                  setDispatchQty('');
                  setNewOpen(false);
                }
              }}
            >
          <div className="form-grid">
            <label>
              Link Sales Order
              <SearchSelect
                request={request}
                lookup={false}
                name="orderId"
                value={dispatchOrderId}
                onChange={(e) => {
                  setDispatchOrderId(e.target.value);
                  const so = lists.salesorder.find((o) => String(o._id) === String(e.target.value));
                  if (so) setDispatchQty(String(so.remainingQuantity ?? so.quantity ?? ''));
                }}
              >
                <option value="">Select Sales Order (auto-fills product &amp; qty)</option>
                {lists.openSalesOrders.map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.orderNumber} · {o.productName || resolveProd(prodMap, o.productId)} · Qty {o.remainingQuantity ?? o.quantity}
                  </option>
                ))}
              </SearchSelect>
            </label>
            <label>
              Production Batch (optional — enforces final QC gate)
              <SearchSelect request={request} lookup={false} name="batchId">
                <option value="">Direct from Sales Order (no batch)</option>
                {lists.openBatches
                  .filter((b) => !dispatchOrderId || String(b.orderId) === String(dispatchOrderId))
                  .map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.batchNumber} · {b.productName || resolveProd(prodMap, b.productId)}
                    </option>
                  ))}
              </SearchSelect>
            </label>
            <label>
              Dispatch Number (auto if blank)
              <input name="dispatchNumber" placeholder="Auto e.g. DSP-2026-001" />
            </label>
            <label>
              Dispatch Quantity *
              <input
                name="quantity"
                type="number"
                min="1"
                required
                value={dispatchQty}
                onChange={(e) => setDispatchQty(e.target.value)}
              />
            </label>
            <label>
              Vehicle / LR Number
              <input name="vehicleNumber" placeholder="GJ-01-XX-1234" />
            </label>
            <label>
              Notes
              <input name="notes" placeholder="Packing list / transporter notes" />
            </label>
          </div>
          {dispatchSelectedSO && (
            <p className="selected-product-info" style={{ marginBottom: 14 }}>
              <strong>Auto-loaded from {dispatchSelectedSO.orderNumber}:</strong>{' '}
              {dispatchSelectedSO.customerName || custMap.get(String(dispatchSelectedSO.customerId))?.name || 'Customer'} ·{' '}
              {dispatchSelectedSO.productName || resolveProd(prodMap, dispatchSelectedSO.productId)} ·{' '}
              Ordered: {dispatchSelectedSO.quantity} · Rate: {money(dispatchSelectedSO.unitPrice || 0)}
            </p>
          )}
          <button className="primary" disabled={busy}><Plus size={16} /> {busy ? 'Saving…' : 'Create Dispatch'}</button>
            </form>
          ) : (
        <form className="sp-drawer-form" onSubmit={create}>
          <div className="form-grid">
            {cfg.fields.map(([key, title, kind = 'text', required = true]) => (
              <React.Fragment key={key}>
                <label>
                  {title}
                  {kind === 'orderType' ? (
                    <SearchSelect request={request} name={key} required>
                      <option value="na">N/A — dummy or unallocated lot</option>
                      <option value="sales">Sales order</option>
                      <option value="jobwork">Jobwork order</option>
                    </SearchSelect>
                  ) : kind === 'batchOrderType' ? (
                    <SearchSelect request={request} name={key}>
                      <option value="sales">Sales order</option>
                      <option value="jobwork">Job work order</option>
                    </SearchSelect>
                  ) : kind === 'salesType' ? (
                    <SearchSelect request={request} name={key}><option value="sales">In-house sales order</option></SearchSelect>
                  ) : kind === 'linkedorder' ? (
                    <SearchSelect request={request} name={key}>
                      <option value="">N/A — no order</option>
                      {lists.openOrders.map((x) => <option key={x._id} value={x._id}>{x.orderNumber} ({x.orderedQuantity !== undefined ? 'jobwork' : 'sales'})</option>)}
                    </SearchSelect>
                  ) : kind === 'shift' ? (
                    <SearchSelect request={request} name={key} required>
                      <option value="Day">Day</option><option value="Night">Night</option><option value="A">Shift A</option><option value="B">Shift B</option><option value="C">Shift C</option>
                    </SearchSelect>
                  ) : lists[kind] ? (
                    <SearchSelect
                      request={request}
                      name={key}
                      required={required}
                      value={page === 'Production Batches' && key === 'productId' && batchSelectedOrder ? String(batchSelectedOrder.productId) : undefined}
                      disabled={page === 'Production Records' && kind === 'setupstep' && !selectedBatch}
                      onChange={
                        page === 'Production Records' && kind === 'batch'
                          ? (e) => setSelectedBatchId(e.target.value)
                          : page === 'Production Batches' && key === 'orderId'
                            ? (e) => setSelectedOrderId(e.target.value)
                            : undefined
                      }
                    >
                      <option value="">Select {title.toLowerCase()}</option>
                      {(kind === 'setupstep' ? productSetupSteps : kind === 'batch' ? lists.openBatches : kind === 'allorders' ? lists.openOrders : lists[kind]).map((x) => <option key={x._id} value={x._id}>{names[kind](x)}</option>)}
                    </SearchSelect>
                  ) : kind === 'inspectionType' ? (
                    <SearchSelect request={request} name={key} required>
                      <option value="incoming">Incoming</option><option value="in_process">In-process</option><option value="final">Final</option>
                    </SearchSelect>
                  ) : (
                    <input
                      name={key}
                      required={required}
                      type={kind === 'decimal' || kind === 'number' ? 'number' : kind}
                      step={kind === 'decimal' ? 'any' : kind === 'number' ? '1' : undefined}
                      min={kind === 'number' || kind === 'decimal' ? 0 : undefined}
                      defaultValue={page === 'Production Records' && key === 'recordDate' ? new Date().toISOString().slice(0, 10) : undefined}
                      onChange={
                        page === 'Sales Orders' && key === 'quantity'
                          ? (e) => setOrderQty(e.target.value)
                          : page === 'Sales Orders' && key === 'unitPrice'
                            ? (e) => setOrderRate(e.target.value)
                            : undefined
                      }
                    />
                  )}
                </label>
                {page === 'Production Records' && key === 'batchId' && selectedBatch && (
                  <div className="selected-product-info" role="status">
                    <strong>Selected product:</strong> {selectedBatch.productName || selectedProduct?.name || 'Product'} <span>· Batch: {selectedBatch.batchNumber}</span>
                  </div>
                )}
                {page === 'Production Batches' && key === 'orderId' && batchSelectedOrder && (
                  <div className="selected-product-info" role="status">
                    <strong>Auto-loaded from {batchSelectedOrder.orderNumber}:</strong> {batchSelectedOrder.productName || resolveProd(prodMap, batchSelectedOrder.productId)} · Qty {batchSelectedOrder.quantity || batchSelectedOrder.orderedQuantity}
                  </div>
                )}
                {page === 'Production Records' && key === 'setupStepId' && selectedBatch && !selectedRouting && (
                  <p className="muted">This batch has no assigned routing; setup selection is optional.</p>
                )}
              </React.Fragment>
            ))}
          </div>
          {page === 'Sales Orders' && (Number(orderQty) > 0 || Number(orderRate) > 0) && (
            <p className="selected-product-info" style={{ marginBottom: 14 }}>
              <strong>Calculated Order Amount:</strong> {money(Number(orderQty || 0) * Number(orderRate || 0))} ({Number(orderQty || 0)} pcs × {money(Number(orderRate || 0))})
            </p>
          )}
          <button className="primary" disabled={busy}><Plus size={16} /> {busy ? 'Saving…' : 'Create record'}</button>
        </form>
          )}
        </NewRecordDrawer>
      )}
      <section className="panel">
        <div className="section-heading">
          <h3>{page} <span className="count">{data[cfg.endpoint]?.total ?? items.length}</span></h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <ExportBar
            compact
            company={company}
            filename={page.toLowerCase().replaceAll(' ', '-')}
            title={`${page} Register`}
            sheetName={page.slice(0, 28)}
            orientation="landscape"
            headers={
              page === 'Sales Orders'
                ? ['Order #', 'Customer', 'Product', 'Qty', 'Sent', 'Remaining', 'Rate', 'Total Value', 'Pending Value', 'Status']
                : ['Record', 'Status / Details', 'Created']
            }
            rows={
              page === 'Sales Orders'
                ? items.map((x) => {
                    const rem = x.remainingQuantity ?? x.quantity;
                    const rate = Number(x.unitPrice || 0);
                    return [
                      x.orderNumber,
                      lists.customer.find((c) => c._id === x.customerId)?.name || '',
                      lists.product.find((p) => p._id === x.productId)?.name || '',
                      x.quantity,
                      x.sentQuantity || 0,
                      rem,
                      rate,
                      x.totalAmount || x.quantity * rate,
                      rem * rate,
                      x.status,
                    ];
                  })
                : items.map((x) => [
                    label(x),
                    x.qcStatus || x.status || x.overallResult || x.customerCode || x.code || '',
                    date(x.createdAt),
                  ])
            }
          />
          {canCreate && (
            <button type="button" className="primary sp-new-btn" onClick={() => setNewOpen(true)}>
              <Plus size={15} /> New {page.slice(0, -1)}
            </button>
          )}
          </div>
        </div>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Record</th><th>Status / details</th><th>Created</th><th>Actions</th></tr></thead>
            <tbody>
              {items.map((x) => (
                <tr key={x._id}>
                  <td>
                    <strong>{label(x)}</strong>
                    {onTrace && ['Production Batches', 'Material Lots', 'Sales Orders', 'Dispatches'].includes(page) && (
                      <button
                        type="button"
                        className="small"
                        style={{ marginLeft: 8, padding: '2px 6px', fontSize: 11 }}
                        title="Open QR Code & Full Traceability"
                        onClick={() => onTrace(x.batchNumber || x.lotNumber || x.orderNumber || x.dispatchNumber)}
                      >
                        <QrCode size={11} /> QR
                      </button>
                    )}
                    <small style={{ display: 'block', opacity: 0.72 }}>
                      {page === 'Sales Orders' && `${x.customerName || custMap.get(String(x.customerId))?.name || 'Customer'} · ${x.productName || resolveProd(prodMap, x.productId)}`}
                      {page === 'Dispatches' && `${x.orderNumber ? 'SO: ' + x.orderNumber + ' · ' : ''}${x.productName || resolveProd(prodMap, x.productId)} · Qty ${x.quantity}`}
                      {page === 'Production Batches' && `${x.productName || resolveProd(prodMap, x.productId)}${x.orderNumber ? ' · ' + x.orderNumber : ''}`}
                      {page === 'Production Records' && `${x.batchNumber || ''}${x.productName ? ' · ' + x.productName : ''}`}
                      {page === 'Material Lots' && `${x.materialName || ''} · Qty ${x.quantity}`}
                      {page === 'Drawings' && `${x.productName || resolveProd(prodMap, x.productId)}`}
                      {page === 'Customers' && (x.customerCode || x.gstin || x.state || 'Customer')}
                      {page === 'Machines' && (x.code || x.location || 'Machine')}
                      {page === 'Operators' && (x.employeeCode || 'Operator')}
                    </small>
                  </td>
                  <td>
                    {x.qcStatus || x.status || x.overallResult || x.customerCode || x.code || x.revisions?.map((r) => r.revision).join(', ') || '—'}
                    {page === 'Sales Orders' && (
                      <small style={{ display: 'block' }}>
                        Qty: {x.quantity} · Sent: {x.sentQuantity || 0} · Remaining: {x.remainingQuantity ?? x.quantity} · Rate: {money(x.unitPrice || 0)} · Total: <b>{money(x.totalAmount || (x.quantity * (x.unitPrice || 0)))}</b> · Pending Value: <b className="danger">{money((x.remainingQuantity ?? x.quantity) * (x.unitPrice || 0))}</b>
                      </small>
                    )}
                    {page === 'Material Lots' && (
                      <small style={{ display: 'block' }}>
                        Order: {x.orderType === 'na' ? 'N/A' : `${x.orderType || 'N/A'} · ${lists.allorders.find((o) => o._id === x.orderId)?.orderNumber || '—'}`} · Notes: {x.qcNotes || 'Awaiting QC'}
                      </small>
                    )}
                    {['Production Batches', 'Production Records', 'Inspections'].includes(page) && (
                      <small style={{ display: 'block' }}>
                        OK: {x.okQuantity ?? (x.actualQuantityProduced ?? 0) - (x.rejectedQuantity || 0) - (x.reworkQuantity || 0)} · Rejected: {x.rejectedQuantity || 0} · Rework: {x.reworkQuantity || 0}
                        {x.shift ? ` · Shift: ${x.shift}` : ''}
                        {x.operatorName || x.operatorId ? ` · Operator: ${x.operatorName || lists.operator.find((o) => o._id === x.operatorId)?.name || 'Assigned'}` : ''}
                        {page === 'Production Records' && x.inTime && x.outTime ? ` · In ${x.inTime} / Out ${x.outTime} (${x.hoursWorked || 0}h${x.overtimeHours ? `, OT ${x.overtimeHours}h` : ''})` : ''}
                        {page === 'Production Records' && x.recordDate ? ` · ${x.recordDate}` : ''}
                        {page === 'Production Records' && x.attendanceSynced ? ' · ✓ Attendance Marked' : ''}
                      </small>
                    )}
                  </td>
                  <td>{date(x.createdAt)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {page === 'Material Lots' && x.qcStatus === 'pending' && ['owner', 'admin', 'quality_manager', 'qc_inspector'].includes(user.role) && (
                        <>
                          <button className="small" onClick={() => action(`/materiallots/${x._id}/qc`, { qcStatus: 'pass', qcNotes: window.prompt('QC notes', 'Incoming material accepted') || 'Accepted' })}>QC Pass</button>
                          <button className="small" onClick={() => action(`/materiallots/${x._id}/qc`, { qcStatus: 'fail', qcNotes: window.prompt('Reason for rejection', '') || 'Rejected' })}>QC Fail</button>
                        </>
                      )}
                      {page === 'Drawings' && canCreate && (
                        <button className="small" onClick={() => { const revision = window.prompt('New revision code'); if (revision) action(`/drawings/${x._id}/revisions`, { revision, notes: '' }); }}>Add revision</button>
                      )}
                      {page === 'Production Batches' && canCreate && !x.routingId && (
                        <button className="small" onClick={() => {
                          const produced = window.prompt('Actual produced quantity', String(x.actualQuantityProduced || 0)); if (produced === null) return;
                          const rejected = window.prompt('Rejected quantity', String(x.rejectedQuantity || 0)); if (rejected === null) return;
                          const rework = window.prompt('Rework quantity', String(x.reworkQuantity || 0)); if (rework === null) return;
                          action(`/productionbatches/${x._id}`, { actualQuantityProduced: Number(produced), rejectedQuantity: Number(rejected), reworkQuantity: Number(rework), status: 'qc_pending' }, 'PATCH');
                        }}>Update output</button>
                      )}
                      {page === 'Production Batches' && canCreate && x.reworkQuantity > 0 && (
                        <button className="small" onClick={() => {
                          const ok = window.prompt('Reworked parts now OK', '0'); if (ok === null) return;
                          const rejected = window.prompt('Reworked parts now rejected', '0'); if (rejected === null) return;
                          const notes = window.prompt('Rework disposition notes', 'Rework completed'); if (notes === null) return;
                          action(`/productionbatches/${x._id}/resolve-rework`, { recoveredOk: Number(ok), rejected: Number(rejected), notes });
                        }}>Resolve rework</button>
                      )}
                      {page === 'Production Batches' && (
                        <button className="small" onClick={async () => { try { const t = await request(`/batches/${x._id}/traceability`); window.alert(JSON.stringify(t, null, 2)); } catch (e) { setError(e.message); } }}>Traceability</button>
                      )}
                      {page === 'Inspections' && ['owner', 'admin', 'quality_manager'].includes(user.role) && !x.approvedAt && (
                        <button className="small" onClick={() => action(`/inspections/${x._id}/approve`)}>Approve QC</button>
                      )}
                      {page === 'Sales Orders' && (
                        <>
                          <button
                            type="button"
                            className="small"
                            onClick={() =>
                              generateOrderPDF({
                                order: x,
                                kind: 'Sales Order',
                                customerName: lists.customer.find((c) => c._id === x.customerId)?.name,
                                productName: lists.product.find((p) => p._id === x.productId)?.name,
                                company,
                                mode: 'download',
                              })
                            }
                          >
                            <Download size={13} /> PDF
                          </button>
                          <button
                            type="button"
                            className="small"
                            onClick={() =>
                              generateOrderPDF({
                                order: x,
                                kind: 'Sales Order',
                                customerName: lists.customer.find((c) => c._id === x.customerId)?.name,
                                productName: lists.product.find((p) => p._id === x.productId)?.name,
                                company,
                                mode: 'print',
                              })
                            }
                          >
                            <Printer size={13} />
                          </button>
                        </>
                      )}
                      {canModify && editFields && (
                        <button type="button" className="small" onClick={() => setEditing(x)} title="Edit record">
                          <Pencil size={13} /> Edit
                        </button>
                      )}
                      {canModify && (
                        <button
                          type="button"
                          className="small"
                          style={{ color: '#b91c1c' }}
                          disabled={busy}
                          title="Delete record"
                          onClick={() => {
                            if (window.confirm(`Delete "${label(x)}"? This cannot be undone.`)) {
                              action(`/${cfg.endpoint}/${x._id}`, undefined, 'DELETE');
                            }
                          }}
                        >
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
        {!items.length && <p className="muted">No records yet. Use the form above to create the first one.</p>}
      </section>
      <EditRecordModal
        open={Boolean(editing && editFields)}
        title={`Edit ${page.slice(0, -1)}`}
        fields={editFields || []}
        initial={editing || {}}
        busy={busy}
        onClose={() => setEditing(null)}
        onSave={async (payload) => {
          if (await submit(`/${cfg.endpoint}/${editing._id}`, payload, 'PATCH')) setEditing(null);
        }}
      />
    </>
  );
}

export function JobWorkPage({ page, data, user, busy, submit, request, setError, company = null }) {
  const jobs = data['jobworkorders/fulfillment']?.items || data.jobworkorders?.items || [];
  const openJobs = jobs.filter((j) => !isOrderClosed(j));
  const movements = data.jobworkmovements?.items || [];
  const customers = data.customers?.items || [];
  const products = data.products?.items || [];
  const canCreate = ['owner', 'admin'].includes(user.role);
  const canMove = STORE_ROLES.includes(user.role);
  const [balances, setBalances] = useState({});
  const [jwQty, setJwQty] = useState('');
  const [jwRate, setJwRate] = useState('');
  const [editing, setEditing] = useState(null);
  const [newOpen, setNewOpen] = useState(false);

  async function create(e) {
    e.preventDefault();
    const f = e.currentTarget;
    const d = Object.fromEntries(new FormData(f));
    if (page === 'Job Work Orders') {
      d.orderedQuantity = Number(d.orderedQuantity);
      d.unitPrice = Number(d.unitPrice || 0);
      if (await submit('/jobworkorders', d)) { f.reset(); setJwQty(''); setJwRate(''); setNewOpen(false); }
    } else {
      d.quantity = Number(d.quantity);
      d.direction = page === 'Material Inwards' ? 'inward' : 'outward';
      if (await submit('/jobworkmovements', d)) f.reset();
    }
  }
  async function balance(id) {
    try { const b = await request('/jobworkorders/' + id + '/balance'); setBalances((p) => ({ ...p, [id]: b })); } catch (e) { setError(e.message); }
  }

  return (
    <>
      {((page === 'Job Work Orders' && canCreate) || (page !== 'Job Work Orders' && canMove)) && (
        <NewRecordDrawer
          hideTrigger
          open={newOpen}
          onOpenChange={setNewOpen}
          title={page === 'Job Work Orders' ? 'Create customer job work order' : page === 'Material Inwards' ? 'Receive customer material' : 'Return processed material'}
        >
        <form className="sp-drawer-form" onSubmit={create}>
          <div className="form-grid">
            {page === 'Job Work Orders' ? (
              <>
                <label>Customer<SearchSelect request={request} required name="customerId"><option value="">Select customer</option>{customers.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</SearchSelect></label>
                <label>Product<SearchSelect request={request} required name="productId"><option value="">Select product</option>{products.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</SearchSelect></label>
                <label>Customer job work order number<input name="orderNumber" required /></label>
                <label>Ordered quantity<input name="orderedQuantity" type="number" min="1" required onChange={(e) => setJwQty(e.target.value)} /></label>
                <label>Rate per unit (₹)<input name="unitPrice" type="number" min="0" step="0.01" placeholder="0.00" onChange={(e) => setJwRate(e.target.value)} /></label>
                <label>Process description<input name="processDescription" placeholder="CNC turning / grinding / coating" /></label>
                <label>Notes<input name="notes" /></label>
                {(Number(jwQty) > 0 || Number(jwRate) > 0) && (
                  <div className="selected-product-info">
                    <strong>Calculated Job Work Amount:</strong> {money(Number(jwQty || 0) * Number(jwRate || 0))} ({Number(jwQty || 0)} pcs × {money(Number(jwRate || 0))})
                  </div>
                )}
              </>
            ) : (
              <>
                <label>Job work order<SearchSelect request={request} required name="jobWorkOrderId"><option value="">Select order</option>{openJobs.map((x) => <option key={x._id} value={x._id}>{x.orderNumber} · {x.remainingQuantity ?? x.orderedQuantity} pcs</option>)}</SearchSelect></label>
                <label>{page === 'Material Inwards' ? 'Customer delivery challan' : 'Return delivery challan'}<input name="documentNumber" required /></label>
                <label>Quantity<input type="number" min="1" required name="quantity" /></label>
                <label>Notes<input name="notes" placeholder="Material condition, vehicle, packaging" /></label>
              </>
            )}
          </div>
          <button className="primary" disabled={busy}><Plus size={16} /> Save {page === 'Job Work Orders' ? 'order' : 'movement'}</button>
        </form>
        </NewRecordDrawer>
      )}
      <section className="panel">
        <div className="section-heading">
          <h3>{page === 'Job Work Orders' ? 'Job work orders' : 'Customer material custody ledger'}</h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <ExportBar
            compact
            company={company}
            filename={page === 'Job Work Orders' ? 'job-work-orders' : 'customer-material-ledger'}
            title={page === 'Job Work Orders' ? 'Job Work Orders Register' : 'Customer Material Custody Ledger'}
            sheetName={page === 'Job Work Orders' ? 'JobWork' : 'Custody'}
            orientation="landscape"
            headers={
              page === 'Job Work Orders'
                ? ['Order #', 'Customer', 'Product', 'Ordered Qty', 'Sent Qty', 'Rate', 'Total Value', 'Pending Value', 'Status']
                : ['Challan', 'Order', 'Direction', 'Quantity', 'Date']
            }
            rows={
              page === 'Job Work Orders'
                ? jobs.map((x) => {
                    const rem = x.remainingQuantity ?? Math.max(0, x.orderedQuantity - (x.sentQuantity || 0));
                    const rate = Number(x.unitPrice || 0);
                    return [
                      x.orderNumber,
                      customers.find((c) => c._id === x.customerId)?.name || '',
                      products.find((p) => p._id === x.productId)?.name || '',
                      x.orderedQuantity,
                      x.sentQuantity || 0,
                      rate,
                      x.totalAmount || x.orderedQuantity * rate,
                      rem * rate,
                      x.status,
                    ];
                  })
                : movements
                    .filter((x) => x.direction === (page === 'Material Inwards' ? 'inward' : 'outward'))
                    .map((x) => [x.documentNumber, jobs.find((j) => j._id === x.jobWorkOrderId)?.orderNumber || '', x.direction, x.quantity, date(x.createdAt)])
            }
          />
          {((page === 'Job Work Orders' && canCreate) || (page !== 'Job Work Orders' && canMove)) && (
            <button type="button" className="primary sp-new-btn" onClick={() => setNewOpen(true)}>
              <Plus size={15} /> New {page === 'Job Work Orders' ? 'Order' : 'Entry'}
            </button>
          )}
          </div>
        </div>
        <div className="tablewrap">
          <table>
            <thead><tr>{(page === 'Job Work Orders' ? ['Order', 'Customer', 'Product', 'Ordered', 'Amount & Pending', 'Status', 'Balance'] : ['Challan', 'Order', 'Direction', 'Qty', 'Date']).map((x) => <th key={x}>{x}</th>)}</tr></thead>
            <tbody>
              {page === 'Job Work Orders'
                ? jobs.map((x) => {
                    const rem = x.remainingQuantity ?? Math.max(0, x.orderedQuantity - (x.sentQuantity || 0));
                    const rate = Number(x.unitPrice || 0);
                    return (
                    <tr key={x._id}>
                      <td>{x.orderNumber}</td>
                      <td>{customers.find((c) => c._id === x.customerId)?.name || '—'}</td>
                      <td>{products.find((p) => p._id === x.productId)?.name || '—'}</td>
                      <td>{x.orderedQuantity}</td>
                      <td>
                        Rate: {money(rate)} · Total: <b>{money(x.totalAmount || x.orderedQuantity * rate)}</b>
                        <small style={{ display: 'block' }} className="danger">Pending: {money(rem * rate)}</small>
                      </td>
                      <td>{x.status}<small style={{ display: 'block' }}>Sent: {x.sentQuantity || 0} / {x.orderedQuantity}</small></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <button className="small" type="button" onClick={() => balance(x._id)}>Check custody</button>
                          <button
                            type="button"
                            className="small"
                            onClick={() =>
                              generateOrderPDF({
                                order: x,
                                kind: 'Job Work Order',
                                customerName: customers.find((c) => c._id === x.customerId)?.name,
                                productName: products.find((p) => p._id === x.productId)?.name,
                                company,
                                mode: 'download',
                              })
                            }
                          >
                            <Download size={13} /> PDF
                          </button>
                          <button
                            type="button"
                            className="small"
                            onClick={() =>
                              generateOrderPDF({
                                order: x,
                                kind: 'Job Work Order',
                                customerName: customers.find((c) => c._id === x.customerId)?.name,
                                productName: products.find((p) => p._id === x.productId)?.name,
                                company,
                                mode: 'print',
                              })
                            }
                          >
                            <Printer size={13} />
                          </button>
                          {(canCreate || canMove) && (
                            <button type="button" className="small" onClick={() => setEditing(x)} title="Edit job work order">
                              <Pencil size={13} />
                            </button>
                          )}
                          {canCreate && (
                            <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} title="Delete job work order" onClick={() => { if (window.confirm(`Delete Job Work Order ${x.orderNumber}?`)) submit(`/jobworkorders/${x._id}`, undefined, 'DELETE'); }}>
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                        {balances[x._id] && <small style={{ display: 'block' }}>In: {balances[x._id].inward} · Out: {balances[x._id].outward} · On site: {balances[x._id].balance}</small>}
                      </td>
                    </tr>
                  );})
                : movements
                    .filter((x) => x.direction === (page === 'Material Inwards' ? 'inward' : 'outward'))
                    .map((x) => (
                      <tr key={x._id}><td>{x.documentNumber}</td><td>{jobs.find((j) => j._id === x.jobWorkOrderId)?.orderNumber || '—'}</td><td>{x.direction}</td><td>{x.quantity}</td><td>{date(x.createdAt)}</td></tr>
                    ))}
            </tbody>
          </table>
        </div>
      </section>
      <EditRecordModal
        open={Boolean(editing)}
        title="Edit Job Work Order"
        fields={[
          { name: 'orderNumber', label: 'Order number', required: true },
          { name: 'orderedQuantity', label: 'Ordered quantity', type: 'number', min: 1, required: true },
          { name: 'unitPrice', label: 'Rate per unit (₹)', type: 'decimal', min: 0 },
          { name: 'status', label: 'Status', type: 'select', options: ['open', 'in_progress', 'completed', 'closed', 'cancelled'].map((s) => ({ value: s, label: s })) },
          { name: 'processDescription', label: 'Process description', full: true },
          { name: 'notes', label: 'Notes', type: 'textarea', full: true },
        ]}
        initial={editing || {}}
        busy={busy}
        onClose={() => setEditing(null)}
        onSave={async (payload) => {
          if (await submit(`/jobworkorders/${editing._id}`, payload, 'PATCH')) setEditing(null);
        }}
      />
    </>
  );
}

export function SerialInspectionPage({ data, user, busy, submit, request, company = null, onTrace }) {
  const closedOrderSet = useMemo(() => buildClosedOrderSet(data), [data]);
  const batches = data.productionbatches?.items || [];
  const openBatches = batches.filter((b) => !isBatchClosed(b, closedOrderSet));
  const templates = data.qctemplates?.items || [];
  const routings = data.processroutings?.items || [];
  const [templateId, setTemplateId] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [setupStepId, setSetupStepId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [type, setType] = useState('final');
  const [report, setReport] = useState('');
  const [shift, setShift] = useState('Day');
  const [revision, setRevision] = useState('');
  const [specs, setSpecs] = useState([{ parameterName: 'Diameter', nominal: '', lowerTolerance: '', upperTolerance: '', instrument: 'DMM' }]);
  const [serials, setSerials] = useState([{ serialNumber: '', disposition: 'ok', values: [''] }]);
  const [message, setMessage] = useState('');
  const [viewReport, setViewReport] = useState(null);
  const [population, setPopulation] = useState('');
  const [accepted, setAccepted] = useState('');
  const [rejected, setRejected] = useState('0');
  const [rework, setRework] = useState('0');
  const selectedBatch = batches.find((b) => b._id === batchId);
  const routing = routings.find((r) => r._id === selectedBatch?.routingId);
  const applicable = templates.filter((t) => t.productId === selectedBatch?.productId && t.inspectionType === type && String(t.setupStepId || '') === String(setupStepId || ''));
  const applyTemplate = (id) => {
    setTemplateId(id);
    const t = templates.find((x) => x._id === id);
    if (t) {
      setSpecs(t.parameters.map((p) => ({ parameterName: p.parameterName, nominal: String(p.nominal), lowerTolerance: String(p.lowerTolerance), upperTolerance: String(p.upperTolerance), instrument: p.instrument })));
      setSerials((a) => a.map((s) => ({ ...s, values: t.parameters.map(() => '') })));
    }
  };
  const canCreate = ['owner', 'admin', 'quality_manager', 'qc_inspector'].includes(user.role);
  const setSpec = (i, k, v) => setSpecs((a) => a.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  const addSpec = () => { if (specs.length >= 30) return; setSpecs((a) => [...a, { parameterName: '', nominal: '', lowerTolerance: '', upperTolerance: '', instrument: '' }]); setSerials((a) => a.map((s) => ({ ...s, values: [...s.values, ''] }))); };
  const addSerials = (n) => { if (serials.length + n > 300) return; setSerials((a) => [...a, ...Array.from({ length: n }, () => ({ serialNumber: '', disposition: 'ok', values: specs.map(() => '') }))]); };
  const setSerial = (i, k, v, j) => setSerials((a) => a.map((s, index) => (index !== i ? s : k === 'value' ? { ...s, values: s.values.map((x, z) => (z === j ? v : x)) } : { ...s, [k]: v })));

  async function save(e) {
    e.preventDefault();
    setMessage('');
    if (!batchId || !report.trim()) { setMessage('Select batch and enter report number'); return; }
    const body = {
      batchId, setupStepId: setupStepId || undefined, qcTemplateId: templateId || undefined, inspectionType: type, reportNumber: report, shift, drawingRevision: revision,
      populationQuantity: Number(population || selectedBatch?.plannedQuantity || 0), okQuantity: Number(accepted), rejectedQuantity: Number(rejected), reworkQuantity: Number(rework),
      serialInspections: serials.map((s) => ({ serialNumber: s.serialNumber.trim(), disposition: s.disposition, measurements: specs.map((p, j) => ({ parameterName: p.parameterName, nominal: p.nominal === '' ? undefined : Number(p.nominal), lowerTolerance: Number(p.lowerTolerance), upperTolerance: Number(p.upperTolerance), instrument: p.instrument, actualValue: Number(s.values[j]) })) })),
    };
    if (!accepted.trim() || Number(accepted) + Number(rejected) + Number(rework) !== Number(population || selectedBatch?.plannedQuantity || 0)) { setMessage('Enter total OK, rejected and rework quantities summing to the inspected population'); return; }
    if (specs.some((p) => !p.parameterName || p.lowerTolerance === '' || p.upperTolerance === '') || serials.some((s) => !s.serialNumber || s.values.some((v) => v === ''))) { setMessage('Fill every serial, parameter tolerance and actual measurement'); return; }
    if (await submit('/inspections/serial-bulk', body)) { setMessage('Saved inspection report successfully'); setSerials([{ serialNumber: '', disposition: 'ok', values: specs.map(() => '') }]); setNewOpen(false); }
  }
  const inspections = data.inspections?.items || [];

  return (
    <>
      {canCreate && (
        <NewRecordDrawer
          hideTrigger
          open={newOpen}
          onOpenChange={setNewOpen}
          title="New inspection report"
          subtitle="Serial-wise measurements, tolerances & batch disposition."
        >
        <form className="sp-drawer-form" onSubmit={save}>
          <div className="form-grid">
            <label>Production batch<SearchSelect request={request} required value={batchId} onChange={(e) => { setBatchId(e.target.value); setTemplateId(''); setSetupStepId(''); }}><option value="">Select batch</option>{openBatches.map((b) => <option key={b._id} value={b._id}>{b.batchNumber}</option>)}</SearchSelect></label>
            <label>Inspection stage<SearchSelect request={request} value={type} onChange={(e) => { setType(e.target.value); setTemplateId(''); setSetupStepId(''); }}><option value="incoming">Incoming</option><option value="in_process">In-process</option><option value="final">Final</option></SearchSelect></label>
            <label>Report number<input required value={report} onChange={(e) => setReport(e.target.value)} /></label>
            <label>Shift<SearchSelect request={request} value={shift} onChange={(e) => setShift(e.target.value)}><option>Day</option><option>Night</option><option>A</option><option>B</option><option>C</option></SearchSelect></label>
            <label>Drawing revision<input value={revision} onChange={(e) => setRevision(e.target.value)} /></label>
          </div>
          <div className="form-grid">
            <label>Setup (for in-process QC)<SearchSelect request={request} value={setupStepId} onChange={(e) => { setSetupStepId(e.target.value); setTemplateId(''); }}><option value="">No setup / General QC</option>{routing?.steps.map((st) => <option key={st._id} value={st._id}>{st.name}</option>)}</SearchSelect></label>
            <label>Saved QC specification<SearchSelect request={request} value={templateId} onChange={(e) => applyTemplate(e.target.value)}><option value="">Manual / choose template</option>{applicable.map((t) => <option key={t._id} value={t._id}>Revision {t.revision} · {t.parameters.length} parameters</option>)}</SearchSelect></label>
          </div>
          <h3>Inspection parameters / drawing limits</h3>
          <div className="tablewrap"><table><thead><tr><th>Parameter</th><th>Nominal</th><th>Lower limit</th><th>Upper limit</th><th>Instrument</th><th></th></tr></thead><tbody>{specs.map((p, i) => <tr key={i}>{['parameterName', 'nominal', 'lowerTolerance', 'upperTolerance', 'instrument'].map((k) => <td key={k}><input style={{ minWidth: 95, width: 135 }} type={['nominal', 'lowerTolerance', 'upperTolerance'].includes(k) ? 'number' : 'text'} step="any" value={p[k]} disabled={!!templateId} onChange={(e) => setSpec(i, k, e.target.value)} /></td>)}<td><button type="button" className="small" disabled={specs.length === 1 || !!templateId} onClick={() => { setSpecs((a) => a.filter((_, j) => j !== i)); setSerials((a) => a.map((s) => ({ ...s, values: s.values.filter((_, j) => j !== i) }))); }}>Remove</button></td></tr>)}</tbody></table></div>
          {!templateId && <button type="button" className="small" onClick={addSpec}>+ Parameter</button>}
          <h3>Batch-level QC disposition</h3>
          <div className="form-grid"><label>Total batch population<input type="number" min="1" value={population} placeholder={String(selectedBatch?.plannedQuantity || '')} onChange={(e) => setPopulation(e.target.value)} /></label><label>Total OK / accepted<input type="number" min="0" value={accepted} onChange={(e) => setAccepted(e.target.value)} /></label><label>Total rejected<input type="number" min="0" value={rejected} onChange={(e) => setRejected(e.target.value)} /></label><label>Total rework<input type="number" min="0" value={rework} onChange={(e) => setRework(e.target.value)} /></label></div>
          <h3>Serial-wise measurements</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="small" onClick={() => addSerials(1)}>+ 1 serial</button><button type="button" className="small" onClick={() => addSerials(20)}>+ 20 serials</button><button type="button" className="small" onClick={() => addSerials(30)}>+ 30 serials</button></div>
          <div className="serial-grid"><table><thead><tr><th>Sr.</th><th>Serial number</th>{specs.map((p, i) => <th key={i}>{p.parameterName || `Parameter ${i + 1}`}</th>)}<th>Disposition</th><th></th></tr></thead><tbody>{serials.map((s, i) => <tr key={i}><td>{i + 1}</td><td><input required value={s.serialNumber} onChange={(e) => setSerial(i, 'serialNumber', e.target.value)} /></td>{specs.map((p, j) => <td key={j}><input required type="number" step="any" value={s.values[j] || ''} onChange={(e) => setSerial(i, 'value', e.target.value, j)} /></td>)}<td><SearchSelect request={request} value={s.disposition} onChange={(e) => setSerial(i, 'disposition', e.target.value)}><option value="ok">OK</option><option value="rework">Rework</option><option value="reject">Reject</option></SearchSelect></td><td><button type="button" className="small" disabled={serials.length === 1} onClick={() => setSerials((a) => a.filter((_, j) => j !== i))}>×</button></td></tr>)}</tbody></table></div>
          {message && <p>{message}</p>}<button className="primary" disabled={busy}>Save serial inspection report</button>
        </form>
        </NewRecordDrawer>
      )}
      <section className="panel">
        <div className="section-heading">
          <h3>Saved inspection reports ({inspections.length})</h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <ExportBar
            compact
            company={company}
            filename="qc-inspection-reports"
            title="Quality Inspection Summary Report"
            sheetName="Inspections"
            headers={['Report #', 'Stage', 'Serials', 'OK', 'Rejected', 'Rework', 'Result', 'Approval']}
            rows={inspections.map((x) => [
              x.reportNumber || x._id.slice(-8),
              x.inspectionType,
              x.serialInspections?.length || x.inspectedQuantity || 0,
              x.okQuantity,
              x.rejectedQuantity,
              x.reworkQuantity,
              x.overallResult,
              x.approvedAt ? 'Approved' : 'Pending',
            ])}
          />
          {canCreate && (
            <button type="button" className="primary sp-new-btn" onClick={() => setNewOpen(true)}>
              <Plus size={15} /> New Report
            </button>
          )}
          </div>
        </div>
        <div className="tablewrap"><table><thead><tr><th>Report</th><th>Stage</th><th>Serials</th><th>OK / Reject / Rework</th><th>Result</th><th>Approval</th></tr></thead><tbody>{inspections.map((x) => <tr key={x._id}><td>{x.reportNumber || x._id.slice(-8)}{onTrace && x.reportNumber && <button type="button" className="small" style={{ marginLeft: 6, padding: '2px 6px', fontSize: 11 }} onClick={() => onTrace(x.reportNumber)} title="Open QR & Traceability"><QrCode size={11} /></button>}</td><td>{x.inspectionType}</td><td>{x.serialInspections?.length || x.inspectedQuantity}</td><td>{x.okQuantity} / {x.rejectedQuantity} / {x.reworkQuantity}</td><td>{x.overallResult}</td><td><button className="small" type="button" onClick={() => setViewReport(x)}>View report</button> {x.approvedAt ? 'Approved' : ['owner', 'admin', 'quality_manager'].includes(user.role) ? <button className="small" type="button" onClick={() => submit('/inspections/' + x._id + '/approve', {})}>Approve</button> : 'Pending'}</td></tr>)}</tbody></table></div></section>
      {viewReport && (
        <section className="panel">
          <div className="section-heading">
            <h3>Inspection report · {viewReport.reportNumber || viewReport._id}</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <ExportBar
                compact
                company={company}
                filename={`qc-report-${viewReport.reportNumber || viewReport._id.slice(-6)}`}
                title={`Final QC Inspection Report · ${viewReport.reportNumber || ''}`}
                subtitle={`Stage: ${viewReport.inspectionType} | Shift: ${viewReport.shift || '—'} | Result: ${viewReport.overallResult}`}
                sheetName="Serials"
                orientation="landscape"
                headers={['Serial #', 'Parameter', 'Nominal', 'Lower', 'Upper', 'Actual', 'Instrument', 'Unit', 'Result']}
                rows={(viewReport.serialInspections || []).flatMap((serial) =>
                  serial.measurements.map((m, i) => [
                    serial.serialNumber,
                    m.parameterName,
                    m.nominal ?? '',
                    m.lowerTolerance,
                    m.upperTolerance,
                    m.actualValue,
                    m.instrument || '',
                    viewReport.qcTemplateSnapshot?.parameters?.[i]?.unit || 'mm',
                    `${m.result} / ${serial.disposition}`,
                  ]),
                )}
              />
              <button type="button" className="small" onClick={() => setViewReport(null)}>Close</button>
            </div>
          </div>
          <div className="tablewrap"><table><thead><tr><th>Serial</th><th>Parameter</th><th>Nominal</th><th>Lower</th><th>Upper</th><th>Actual</th><th>Instrument</th><th>Unit</th><th>Result</th></tr></thead><tbody>{(viewReport.serialInspections || []).flatMap((serial) => serial.measurements.map((m, i) => <tr key={serial.serialNumber + '-' + i}><td>{serial.serialNumber}</td><td>{m.parameterName}</td><td>{m.nominal ?? '—'}</td><td>{m.lowerTolerance}</td><td>{m.upperTolerance}</td><td>{m.actualValue}</td><td>{m.instrument || '—'}</td><td>{viewReport.qcTemplateSnapshot?.parameters?.[i]?.unit || 'mm'}</td><td>{m.result} / {serial.disposition}</td></tr>))}</tbody></table></div>
        </section>
      )}
    </>
  );
}

export function ProductMasterPage({ data, user, busy, submit, request }) {
  const products = data.products?.items || [], machines = data.machines?.items || [], routings = data.processroutings?.items || [], templates = data.qctemplates?.items || [];
  const company = data.company?.company || null;
  const categoryMap = useMemo(() => getCategoryMap(company), [company]);
  const [catFilter, setCatFilter] = useState('all');
  const [productId, setProductId] = useState(''), [selectedProdMeta, setSelectedProdMeta] = useState(null);
  const [revision, setRevision] = useState('A'), [steps, setSteps] = useState([{ name: 'CNC Machining', operationType: 'machining', machineId: '' }, { name: 'VDM / Deburring', operationType: 'vdm', machineId: '' }, { name: 'Final QC', operationType: 'qc', machineId: '' }]);
  const [stage, setStage] = useState('final'), [stepId, setStepId] = useState(''), [qcRevision, setQcRevision] = useState('A'), [params, setParams] = useState([{ parameterName: 'Diameter', nominal: '20', lowerTolerance: '19.95', upperTolerance: '20.05', instrument: 'Vernier', unit: 'mm' }]);
  const canRoute = PROD_ROLES.includes(user.role), canQC = ['owner', 'admin', 'quality_manager'].includes(user.role);
  const chosenRoutings = routings.filter((x) => String(x.productId) === String(productId));
  const filteredProducts = useMemo(
    () => (catFilter === 'all' ? products : products.filter((p) => String(p.category || '') === catFilter)),
    [products, catFilter],
  );
  const productLookup = catFilter === 'all' ? 'products' : `products?category=${encodeURIComponent(catFilter)}`;
  const update = (setter, i, k, v) => setter((a) => a.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  async function saveRouting(e) { e.preventDefault(); await submit('/processroutings', { productId, revision, steps: steps.map((s) => ({ ...s, machineId: s.machineId || null })) }); }
  async function saveQC(e) { e.preventDefault(); await submit('/qctemplates', { productId, inspectionType: stage, setupStepId: stage === 'in_process' && stepId ? stepId : null, revision: qcRevision, parameters: params.map((p) => ({ ...p, nominal: Number(p.nominal), lowerTolerance: Number(p.lowerTolerance), upperTolerance: Number(p.upperTolerance) })) }); }
  return (
    <>
      <section className="panel">
        <h3>Product Master · Routings &amp; QC specifications</h3>
        <p className="muted">Define product setups and inspection limits once. Search works across all 2,000+ products — filter by category below if needed.</p>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <label>
            Filter by Item Category
            <select
              value={catFilter}
              onChange={(e) => {
                setCatFilter(e.target.value);
                setProductId('');
                setSelectedProdMeta(null);
                setStepId('');
              }}
            >
              <option value="all">All Categories (Search all products)</option>
              <option value="manufactured">In-house manufactured products</option>
              <option value="customer_owned">Customer-supplied material / component</option>
              {Object.entries(categoryMap)
                .filter(([k]) => !['manufactured', 'customer_owned'].includes(k))
                .map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
            </select>
          </label>
          <label>
            Choose Product (type name or SKU)
            <SearchSelect
              key={productLookup}
              request={request}
              name="productId"
              lookup={productLookup}
              createType="product"
              createDefaults={{ category: catFilter !== 'all' ? catFilter : 'manufactured' }}
              value={productId}
              onChange={(e) => {
                const pid = e.target.value;
                setProductId(pid);
                setStepId('');
                const found = products.find((p) => String(p._id) === String(pid));
                setSelectedProdMeta(found || null);
              }}
            >
              <option value="">Type to search any product (e.g. Screw Jack)…</option>
              {filteredProducts.map((p) => (
                <option key={p._id} value={p._id}>{p.sku} · {p.name}</option>
              ))}
            </SearchSelect>
          </label>
        </div>
        {productId && selectedProdMeta && (
          <p className="selected-product-info" style={{ marginTop: 8 }}>
            <strong>Selected:</strong> {selectedProdMeta.name} ({selectedProdMeta.sku}) · {categoryMap[selectedProdMeta.category] || selectedProdMeta.category}
          </p>
        )}
      </section>
      {productId && (
        <>
          {canRoute && <form className="panel form" onSubmit={saveRouting}><h3>New routing revision</h3><label>Routing revision<input required value={revision} onChange={(e) => setRevision(e.target.value)} /></label><div className="tablewrap"><table><thead><tr><th>#</th><th>Setup</th><th>Type</th><th>Machine (optional)</th><th></th></tr></thead><tbody>{steps.map((st, i) => <tr key={i}><td>{i + 1}</td><td><input required value={st.name} onChange={(e) => update(setSteps, i, 'name', e.target.value)} /></td><td><SearchSelect request={request} value={st.operationType} onChange={(e) => update(setSteps, i, 'operationType', e.target.value)}>{['machining', 'vdm', 'qc', 'other'].map((t) => <option key={t}>{t}</option>)}</SearchSelect></td><td><SearchSelect request={request} value={st.machineId} onChange={(e) => update(setSteps, i, 'machineId', e.target.value)}><option value="">Manual / unassigned</option>{machines.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</SearchSelect></td><td><button className="small" type="button" disabled={steps.length === 1} onClick={() => setSteps((a) => a.filter((_, j) => i !== j))}>Remove</button></td></tr>)}</tbody></table></div><button type="button" className="small" onClick={() => setSteps((a) => [...a, { name: '', operationType: 'machining', machineId: '' }])}>+ Setup</button> <button className="primary" disabled={busy}>Save routing</button></form>}
          <section className="panel"><h3>Saved routings</h3>{chosenRoutings.map((r) => <div key={r._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}><span><b>Revision {r.revision}</b> · {r.steps.map((s) => s.name).join(' → ')} {r.locked ? '(in use; immutable)' : ''}</span>{canRoute && !r.locked && <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} onClick={() => { if (window.confirm(`Delete routing Rev ${r.revision}?`)) submit(`/processroutings/${r._id}`, undefined, 'DELETE'); }}>Delete</button>}</div>)}{!chosenRoutings.length && <p className="muted">No routings yet.</p>}</section>
          {canQC && <form className="panel form" onSubmit={saveQC}><h3>New QC specification template</h3><div className="form-grid"><label>Inspection stage<SearchSelect request={request} value={stage} onChange={(e) => setStage(e.target.value)}><option value="incoming">Incoming</option><option value="in_process">In-process</option><option value="final">Final</option></SearchSelect></label><label>Setup (optional)<SearchSelect request={request} disabled={stage !== 'in_process'} value={stepId} onChange={(e) => setStepId(e.target.value)}><option value="">General</option>{chosenRoutings.flatMap((r) => r.steps.map((st) => <option key={st._id} value={st._id}>{r.revision} · {st.name}</option>))}</SearchSelect></label><label>Template revision<input value={qcRevision} onChange={(e) => setQcRevision(e.target.value)} required /></label></div><div className="tablewrap"><table><thead><tr>{['Parameter', 'Nominal', 'Lower', 'Upper', 'Instrument', 'Unit', ''].map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{params.map((p, i) => <tr key={i}>{['parameterName', 'nominal', 'lowerTolerance', 'upperTolerance', 'instrument', 'unit'].map((k) => <td key={k}><input required style={{ minWidth: 90 }} type={['nominal', 'lowerTolerance', 'upperTolerance'].includes(k) ? 'number' : 'text'} step="any" value={p[k]} onChange={(e) => update(setParams, i, k, e.target.value)} /></td>)}<td><button className="small" type="button" disabled={params.length === 1} onClick={() => setParams((a) => a.filter((_, j) => i !== j))}>×</button></td></tr>)}</tbody></table></div><button className="small" type="button" onClick={() => setParams((a) => [...a, { parameterName: '', nominal: '', lowerTolerance: '', upperTolerance: '', instrument: '', unit: 'mm' }])}>+ Parameter</button> <button className="primary" disabled={busy}>Save QC template</button></form>}
          <section className="panel"><h3>Saved QC templates</h3>{templates.filter((t) => String(t.productId) === String(productId)).map((t) => <div key={t._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}><span><b>{t.inspectionType} · Revision {t.revision}</b> · {t.parameters.map((p) => `${p.parameterName} (${p.lowerTolerance}–${p.upperTolerance})`).join(', ')}</span>{canQC && !t.locked && <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} onClick={() => { if (window.confirm(`Delete QC template Rev ${t.revision}?`)) submit(`/qctemplates/${t._id}`, undefined, 'DELETE'); }}>Delete</button>}</div>)}</section>
        </>
      )}
    </>
  );
}

export function SetupOperationsPage({ data, user, busy, submit, request }) {
  const closedOrderSet = useMemo(() => buildClosedOrderSet(data), [data]);
  const batches = (data.productionbatches?.items || []).filter((b) => b.routingId && !isBatchClosed(b, closedOrderSet)), routings = data.processroutings?.items || [];
  const [batchId, setBatchId] = useState(''), [summary, setSummary] = useState(null), [quantity, setQuantity] = useState({});
  const readiness = (data['dispatch-readiness']?.items || []).find((x) => x.batchId === batchId);
  const batch = batches.find((b) => b._id === batchId), routing = routings.find((r) => r._id === batch?.routingId);
  async function refresh(id = batchId) { if (!id) return; try { setSummary(await request(`/setupexecutions/${id}/summary`)); } catch (e) { setSummary({ error: e.message }); } }
  const canTransfer = PROD_ROLES.includes(user.role);
  return (
    <>
      <section className="panel"><h3>Setup-wise production &amp; partial transfers</h3><p className="muted">Each setup processes received parts. Only its untransferred OK parts can move to the next setup.</p><label>Production batch<SearchSelect request={request} value={batchId} onChange={(e) => { setBatchId(e.target.value); setSummary(null); }}><option value="">Select routed batch</option>{batches.map((b) => <option key={b._id} value={b._id}>{b.batchNumber}</option>)}</SearchSelect></label><button type="button" className="small" style={{ marginTop: 10 }} onClick={() => refresh()}>Load / refresh setup quantities</button></section>
      {summary?.error && <section className="panel error">{summary.error}</section>}
      {summary?.steps?.map((st, i) => {
        const detail = routing?.steps.find((s) => s._id === st.setupStepId);
        return (
          <section className="panel" key={st._id}>
            <h3>Setup {i + 1} · {detail?.name || 'Operation'}</h3>
            {i === summary.steps.length - 1 && <p className="muted"><strong>Ready to dispatch: {readiness?.readyToDispatch ?? 0} pcs</strong> · QC-approved: {readiness?.approved ?? 0} · Already dispatched: {readiness?.dispatched ?? 0}</p>}
            <div className="metrics" style={{ marginBottom: 12 }}>{[['Received', st.receivedQuantity], ['Processed', st.processed], ['OK', st.ok], ['Rejected', st.rejected], ['Rework', st.rework], ['Transferred', st.transferredQuantity], ['Waiting', st.waiting], ['Ready to transfer', st.transferable]].map(([k, v]) => <div key={k} style={{ padding: 8, background: '#f3f6fc', borderRadius: 8 }}><small>{k}</small><b style={{ display: 'block' }}>{v}</b></div>)}</div>
            {canTransfer && st.rework > 0 && <button type="button" className="small" onClick={async () => { const recoveredOk = window.prompt('Rework recovered as OK (pieces)', '0'); if (recoveredOk === null) return; const rejected = window.prompt('Rework rejected (pieces)', '0'); if (rejected === null) return; const notes = window.prompt('Rework notes', 'Reworked and inspected'); if (notes === null) return; if (await submit('/setupreworks', { batchId, setupStepId: st.setupStepId, recoveredOk: Number(recoveredOk), rejected: Number(rejected), notes })) await refresh(); }}>Resolve setup rework</button>}
            {canTransfer && i < summary.steps.length - 1 && <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}><label>Transfer OK to next setup<input type="number" min="1" max={st.transferable} value={quantity[st.setupStepId] || ''} onChange={(e) => setQuantity((q) => ({ ...q, [st.setupStepId]: e.target.value }))} /></label><button className="primary" disabled={busy || st.transferable < 1} onClick={async () => { if (await submit('/setuptransfers', { batchId, fromSetupStepId: st.setupStepId, quantity: Number(quantity[st.setupStepId]) })) { setQuantity((q) => ({ ...q, [st.setupStepId]: '' })); await refresh(); } }}>Partial transfer →</button></div>}
          </section>
        );
      })}
    </>
  );
}

export function ToolroomPage({ data, user, busy, submit, request, company = null }) {
  const items = data.toolitems?.items || [], balances = data.toolbalances?.items || [], moves = data.toolmovements?.items || [], regrinds = data.toolregrinds?.items || [];
  const machines = data.machines?.items || [], operators = data.operators?.items || [], suppliers = data.suppliers?.items || [];
  const products = data.products?.items || [], stocks = data.stock?.items || [];
  const canEdit = STORE_ROLES.includes(user.role), canIssue = canEdit || PROD_ROLES.includes(user.role);
  const [tab, setTab] = useState('stock');
  const [linkedProdId, setLinkedProdId] = useState('');
  const [toolCode, setToolCode] = useState('');
  const [toolName, setToolName] = useState('');
  const [toolSubCat, setToolSubCat] = useState('endmill');
  const [toolUnit, setToolUnit] = useState('pcs');
  const [syncStock, setSyncStock] = useState(true);
  const [editingTool, setEditingTool] = useState(null);
  const [newToolOpen, setNewToolOpen] = useState(false);

  const stockByProduct = new Map();
  for (const s of stocks) {
    const pid = String(s.productId?._id || s.productId || '');
    if (pid) stockByProduct.set(pid, (stockByProduct.get(pid) || 0) + Number(s.quantity || 0));
  }
  const toolByProductId = new Map();
  for (const t of items) {
    const pid = String(t.productId?._id || t.productId || '');
    if (pid) toolByProductId.set(pid, t);
  }
  const balByToolId = new Map(balances.map((b) => [String(b.toolId?._id || b.toolId || ''), b]));
  const toolCategoryProducts = products.filter((p) => {
    const cat = String(p.category || '').toLowerCase();
    return cat === 'toolroom' || cat.includes('tool');
  });

  const guessSubCat = (n = '') => {
    const low = String(n).toLowerCase();
    if (/insert|cnmg|apmt|ccgt|tnmg|wnmg|mgmn|ser/.test(low)) return 'insert';
    if (/endmill|end mill/.test(low)) return 'endmill';
    if (/drill|tap|reamer/.test(low)) return 'drill';
    if (/chamfer/.test(low)) return 'chamfer';
    if (/collet|holder|fixture/.test(low)) return 'special';
    return 'other';
  };

  const onSelectLinkedProduct = (pid) => {
    setLinkedProdId(pid);
    const p = products.find((x) => String(x._id) === String(pid));
    const existing = toolByProductId.get(String(pid));
    if (existing) {
      setToolCode(existing.code || '');
      setToolName(existing.name || p?.name || '');
      setToolSubCat(existing.category || guessSubCat(p?.name));
      setToolUnit(existing.unit || p?.unit || 'pcs');
    } else if (p) {
      setToolCode(`TL-${String(p.sku || p.name).replace(/[^a-zA-Z0-9-]+/g, '').toUpperCase().slice(0, 20)}`);
      setToolName(p.name || '');
      setToolSubCat(guessSubCat(p.name));
      setToolUnit(p.unit || 'pcs');
    } else {
      setToolCode('');
      setToolName('');
    }
  };

  const name = (id) => items.find((t) => t._id === String(id))?.name || String(id || '—');
  const save = (path, method = 'POST') => async (e) => {
    e.preventDefault();
    const form = e.currentTarget, d = Object.fromEntries(new FormData(form));
    for (const k of ['quantity', 'sentQuantity', 'diameter', 'reorderPoint']) if (d[k] !== '' && d[k] !== undefined) d[k] = Number(d[k]); else delete d[k];
    for (const k of ['machineId', 'operatorId', 'supplierId', 'productId']) if (!d[k]) delete d[k];
    if (path === '/toolitems') d.syncCurrentStock = syncStock;
    if (await submit(path, d, method)) {
      form.reset();
      setLinkedProdId('');
      setToolCode('');
      setToolName('');
      setEditingTool(null);
      setNewToolOpen(false);
    }
  };
  const selector = (key, label, arr, getName) => <label>{label}<SearchSelect request={request} name={key} required><option value="">Select {label.toLowerCase()}</option>{arr.map((x) => <option key={x._id} value={x._id}>{getName(x)}</option>)}</SearchSelect></label>;
  return (
    <>
      <section className="panel"><div className="section-heading"><div><span className="eyebrow">TOOLROOM CONTROL</span><h3>Tools &amp; Tackles</h3><p className="muted">Unified with Products (`Toolroom Tool` category). Purchase receipts credit Toolroom automatically.</p></div></div><div className="tool-tabs">{[['stock', 'Stock & tools'], ['issue', 'Issue / return'], ['regrind', 'Regrinding'], ['history', 'History']].map(([key, title]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{title}</button>)}</div></section>
      {tab === 'stock' && <>{canEdit && (
          <NewRecordDrawer
            hideTrigger
            open={newToolOpen}
            onOpenChange={setNewToolOpen}
            title="Register New Tool"
            subtitle="Syncs automatically with Products (Toolroom Tool category)."
          >
          <form className="sp-drawer-form" onSubmit={save('/toolitems')}>
            <p className="muted" style={{ marginBottom: 10 }}>
              Every item added under <strong>Toolroom Tool</strong> in Products appears in Toolroom automatically, and every tool registered here also appears in Products.
            </p>
            <div className="form-grid">
              <label>
                Unified Product (Toolroom Category)
                <SearchSelect request={request} lookup={false} createType="product" createDefaults={{ category: 'toolroom' }} name="productId" value={linkedProdId} onChange={(e) => onSelectLinkedProduct(e.target.value)}>
                  <option value="">{toolCategoryProducts.length ? '-- Create New Tool Product OR Pick Existing --' : '-- Create New Tool (auto-adds to Products) --'}</option>
                  {toolCategoryProducts.map((p) => {
                    const synced = toolByProductId.get(String(p._id));
                    const avail = synced ? (balByToolId.get(String(synced._id))?.available ?? 0) : (stockByProduct.get(String(p._id)) || 0);
                    return (
                      <option key={p._id} value={p._id}>
                        {p.name} · {p.sku} ({synced ? `${synced.code} · Avail: ${avail}` : `Store: ${avail}`} {p.unit})
                      </option>
                    );
                  })}
                </SearchSelect>
              </label>
              <label>Internal tool code<input required name="code" value={toolCode} onChange={(e) => setToolCode(e.target.value)} placeholder="TL-EM-001" /></label>
              <label>Tool name<input required name="name" value={toolName} onChange={(e) => setToolName(e.target.value)} placeholder="Carbide endmill 10mm" /></label>
              <label>Tool sub-category<SearchSelect request={request} name="category" value={toolSubCat} onChange={(e) => setToolSubCat(e.target.value)}>{['insert', 'endmill', 'drill', 'chamfer', 'special', 'other'].map((x) => <option key={x} value={x}>{x}</option>)}</SearchSelect></label>
              <label>Grade<input name="grade" placeholder="e.g. GC4325 / KCPM15" /></label>
              <label>Coating<input name="coating" placeholder="e.g. TiAlN / AlTiN / CVD" /></label>
              <label>Manufacturer<input name="manufacturer" placeholder="e.g. Sandvik / Kennametal" /></label>
              <label>Manufacturer part code<input name="manufacturerCode" /></label>
              <label>Preferred Supplier<SearchSelect request={request} name="supplierId"><option value="">-- Optional Supplier --</option>{suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</SearchSelect></label>
              <label>Diameter (mm)<input name="diameter" type="number" min="0" step="any" /></label>
              <label>Stock unit<SearchSelect request={request} name="unit" value={toolUnit} onChange={(e) => setToolUnit(e.target.value)}>{getStockUnits(company, ['edges']).map((u) => <option key={u} value={u}>{u === 'pcs' ? 'Pieces (pcs)' : u === 'edges' ? 'Cutting edges (edges)' : u}</option>)}</SearchSelect></label>
              <label>Reorder point (min alert)<input name="reorderPoint" type="number" min="0" defaultValue="5" /></label>
            </div>
            {linkedProdId && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 13 }}>
                <input type="checkbox" style={{ width: 16, minHeight: 16 }} checked={syncStock} onChange={(e) => setSyncStock(e.target.checked)} />
                Import current Store stock ({stockByProduct.get(String(linkedProdId)) || 0} {toolUnit}) directly into Toolroom Available balance
              </label>
            )}
            <button className="primary" disabled={busy}><Plus size={16} /> Save &amp; Link Tool</button>
          </form>
          </NewRecordDrawer>
        )}
        {editingTool && canEdit && (
          <form className="panel form" onSubmit={save(`/toolitems/${editingTool._id}`, 'PATCH')}>
            <div className="section-heading">
              <h3>Edit Toolroom Specs: {editingTool.name}</h3>
              <button type="button" className="small" onClick={() => setEditingTool(null)}>Close</button>
            </div>
            <div className="form-grid">
              <label>Internal tool code<input required name="code" defaultValue={editingTool.code} /></label>
              <label>Tool sub-category<select name="category" defaultValue={editingTool.category}>{['insert', 'endmill', 'drill', 'chamfer', 'special', 'other'].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
              <label>Grade<input name="grade" defaultValue={editingTool.grade || ''} /></label>
              <label>Coating<input name="coating" defaultValue={editingTool.coating || ''} /></label>
              <label>Manufacturer<input name="manufacturer" defaultValue={editingTool.manufacturer || ''} /></label>
              <label>Preferred Supplier<select name="supplierId" defaultValue={editingTool.supplierId?._id || editingTool.supplierId || ''}><option value="">-- Optional --</option>{suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></label>
              <label>Reorder point<input name="reorderPoint" type="number" min="0" defaultValue={editingTool.reorderPoint ?? 5} /></label>
            </div>
            <button className="primary" disabled={busy}>Update Tool Specs</button>
          </form>
        )}<section className="panel"><div className="section-heading"><h3>Tool availability (Ranked by Reorder Urgency)</h3><div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><ExportBar compact company={company} filename="toolroom-stock" title="Toolroom Stock & Reorder Urgency Report" sheetName="ToolStock" headers={['Code', 'Tool Name', 'Category', 'Available', 'Reorder Point', 'Status', 'Issued', 'Worn', 'At Regrinder', 'Scrapped']} rows={[...balances].map((b) => { const rp = b.toolId?.reorderPoint ?? 5; const low = (b.available || 0) <= rp; return [b.toolId?.code || '', b.toolId?.name || name(b.toolId), b.toolId?.category || '', b.available || 0, rp, low ? 'REORDER URGENT' : 'OK', b.issued || 0, b.worn || 0, b.atRegrinder || 0, b.scrapped || 0]; })} />{canEdit && <button type="button" className="primary sp-new-btn" onClick={() => setNewToolOpen(true)}><Plus size={15} /> New Tool</button>}</div></div><div className="tablewrap"><table><thead><tr><th>Tool / code / specs</th><th>Available</th><th>Reorder Pt</th><th>Issued</th><th>Worn</th><th>At regrinder</th><th>Scrapped</th>{canEdit && <th>Specs</th>}</tr></thead><tbody>{[...balances].sort((a, b) => Number((a.available || 0) <= (a.toolId?.reorderPoint ?? 5)) === Number((b.available || 0) <= (b.toolId?.reorderPoint ?? 5)) ? (a.available || 0) - (b.available || 0) : Number((b.available || 0) <= (b.toolId?.reorderPoint ?? 5)) - Number((a.available || 0) <= (a.toolId?.reorderPoint ?? 5))).map((b) => { const rp = b.toolId?.reorderPoint ?? 5; const low = (b.available || 0) <= rp; return <tr key={b._id} className={low ? 'tool-row-critical' : ''}><td><strong>{b.toolId?.name || name(b.toolId)}</strong> {low && <span className="pill pill-danger">REORDER</span>} {b.toolId?.productId?.sku && <span className="pill">SKU: {b.toolId.productId.sku}</span>}<small style={{ display: 'block' }}>{b.toolId?.code} · {b.toolId?.category}{b.toolId?.grade ? ` · Grade: ${b.toolId.grade}` : ''}{b.toolId?.coating ? ` · Coating: ${b.toolId.coating}` : ''}{b.toolId?.supplierId?.name ? ` · Supplier: ${b.toolId.supplierId.name}` : ''}</small></td><td className={low ? 'danger num' : 'num'}><strong>{b.available || 0}</strong></td><td className="num">{rp}</td>{['issued', 'worn', 'atRegrinder', 'scrapped'].map((k) => <td className="num" key={k}>{b[k] || 0}</td>)}{canEdit && <td>{b.toolId?._id && <button type="button" className="small" onClick={() => setEditingTool(b.toolId)}>Edit</button>}</td>}</tr>; })}</tbody></table></div></section></>}
      {tab === 'issue' && canIssue && <form className="panel form" onSubmit={save('/toolmovements')}><h3>Purchase / issue / return / scrap</h3><div className="form-grid">{selector('toolId', 'Tool', items, (x) => `${x.code} · ${x.name}`)}<label>Transaction<SearchSelect request={request} name="type"><option value="purchase">Purchase / stock received</option><option value="issue">Issue to machine/operator</option><option value="return_usable">Return unused/usable</option><option value="return_worn">Return worn for regrinding</option><option value="scrap">Scrap worn tool</option></SearchSelect></label><label>Quantity<input type="number" min="1" required name="quantity" /></label><label>Machine<SearchSelect request={request} name="machineId"><option value="">Select when issuing/returning</option>{machines.map((x) => <option value={x._id} key={x._id}>{x.code} · {x.name}</option>)}</SearchSelect></label><label>Operator<SearchSelect request={request} name="operatorId"><option value="">Select when issuing/returning</option>{operators.map((x) => <option value={x._id} key={x._id}>{x.name}</option>)}</SearchSelect></label><label>Shift<SearchSelect request={request} name="shift"><option value="">Select shift</option>{['Day', 'Night', 'A', 'B', 'C'].map((x) => <option key={x}>{x}</option>)}</SearchSelect></label><label>Reference / bill<input name="reference" /></label><label>Notes<input name="notes" /></label></div><button className="primary" disabled={busy}>Record tool movement</button></form>}
      {tab === 'regrind' && <>{canEdit && <form className="panel form" onSubmit={save('/toolregrinds')}><h3>Send collected worn tools for regrinding</h3><div className="form-grid">{selector('toolId', 'Tool', items.filter((x) => ['endmill', 'drill', 'chamfer', 'special'].includes(x.category)), (x) => `${x.code} · ${x.name}`)}<label>Regrind batch reference<input name="reference" required placeholder="RG-2026-001" /></label><label>Send quantity<input type="number" name="sentQuantity" min="1" required /></label><label>Vendor<SearchSelect request={request} name="supplierId"><option value="">Not assigned</option>{suppliers.map((x) => <option value={x._id} key={x._id}>{x.name}</option>)}</SearchSelect></label><label>Notes<input name="notes" /></label></div><button className="primary" disabled={busy}>Send to regrinder</button></form>}<section className="panel"><h3>Regrind batches</h3><div className="tablewrap"><table><thead><tr><th>Batch</th><th>Tool</th><th>Sent</th><th>Recovered</th><th>Converted</th><th>Scrapped</th><th>Status</th><th>Action</th></tr></thead><tbody>{regrinds.map((r) => <tr key={r._id}><td>{r.reference}</td><td>{name(r.toolId)}</td><td>{r.sentQuantity}</td><td>{r.receivedQuantity}</td><td>{r.convertedQuantity}</td><td>{r.scrappedQuantity}</td><td>{r.status}</td><td>{canEdit && r.status !== 'closed' && <button className="small" onClick={async () => { const recovered = window.prompt('Recovered as original tool (qty)', '0'); if (recovered === null) return; const scrapped = window.prompt('Unrecoverable / scrap (qty)', '0'); if (scrapped === null) return; const converted = window.prompt('Converted to another tool type (qty)', '0'); if (converted === null) return; const target = Number(converted) > 0 ? window.prompt('Target tool ID from Tool Master') : ''; if (Number(converted) > 0 && !target) return; await submit(`/toolregrinds/${r._id}/resolve`, { recovered: Number(recovered), scrapped: Number(scrapped), converted: Number(converted), convertedToolId: target || undefined, notes: 'Vendor regrind disposition' }); }}>Record outcome</button>}</td></tr>)}</tbody></table></div></section></>}
      {tab === 'history' && <section className="panel"><div className="section-heading"><h3>Tool custody and movement history</h3><ExportBar compact company={company} filename="toolroom-movements" title="Toolroom Custody & Movement History" sheetName="ToolHistory" headers={['Date', 'Tool', 'Action', 'Qty', 'Machine', 'Operator', 'Shift', 'Reference']} rows={moves.map((x) => [date(x.createdAt), name(x.toolId), x.type, x.quantity, machines.find((m) => m._id === x.machineId)?.code || '', operators.find((o) => o._id === x.operatorId)?.name || '', x.shift || '', x.reference || ''])} /></div><div className="tablewrap"><table><thead><tr><th>Date</th><th>Tool</th><th>Action</th><th>Qty</th><th>Machine</th><th>Operator</th><th>Shift</th><th>Reference</th></tr></thead><tbody>{moves.map((x) => <tr key={x._id}><td>{date(x.createdAt)}</td><td>{name(x.toolId)}</td><td>{x.type}</td><td>{x.quantity}</td><td>{machines.find((m) => m._id === x.machineId)?.code || '—'}</td><td>{operators.find((o) => o._id === x.operatorId)?.name || '—'}</td><td>{x.shift || '—'}</td><td>{x.reference || '—'}</td></tr>)}</tbody></table></div></section>}
    </>
  );
}

export function PlanningPage({ page, data, user, submit, request, busy, setError, company = null }) {
  const [formVersion, setFormVersion] = useState(0);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [woOrderType, setWoOrderType] = useState('sales');
  const [woOrderId, setWoOrderId] = useState('');
  const [woProductId, setWoProductId] = useState('');
  const [woQty, setWoQty] = useState('');
  const [woBomId, setWoBomId] = useState('');
  const [woRoutingId, setWoRoutingId] = useState('');
  const [editing, setEditing] = useState(null);

  const products = data.products?.items || [], warehouses = data.warehouses?.items || [], suppliers = data.suppliers?.items || [];
  const prodMap = useMemo(() => new Map(products.map((p) => [String(p._id), p])), [products]);
  const boms = data.manufacturingboms?.items || [];
  const routings = data.processroutings?.items || [];

  if (page === 'Manufacturing BOM') {
    return <ManufacturingBOMBuilder data={data} submit={submit} request={request} busy={busy} setError={setError} company={company} />;
  }
  if (page === 'Procurement Planning') {
    const reqRows = data['procurement/requirements']?.items || [];
    return (
      <section className="panel">
        <h3>Order-driven procurement requirements</h3>
        <p className="muted">Indicative shortage per order. Stock is shared and not reserved; confirm available-to-promise before buying.</p>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Order</th><th>Material / SKU</th><th>Required</th><th>Available</th><th>Shortage</th></tr></thead>
            <tbody>
              {reqRows.map((r, i) => (
                <tr key={i}>
                  <td><strong>{r.orderNumber}</strong> <span className="pill">{r.orderType}</span></td>
                  <td><strong>{resolveProd(prodMap, r.productId, r.productName, r.productSku)}</strong></td>
                  <td className="num">{r.required} {r.productUnit || r.unit || ''}</td>
                  <td className="num">{r.available}</td>
                  <td className={`num ${r.shortage > 0 ? 'danger' : 'positive'}`}><strong>{r.shortage}</strong></td>
                </tr>
              ))}
              {!reqRows.length && <tr><td colSpan="5" className="muted">No open order shortages detected.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    );
  }
  const closedOrderSet = useMemo(() => buildClosedOrderSet(data), [data]);
  const requisitions = (data.materialrequisitions?.items || []).filter((r) => ['pending', 'partial', 'awaiting_procurement'].includes(r.status) && Number(r.issuedQuantity || 0) < Number(r.quantity));
  const rawSo = data['salesorders/fulfillment']?.items || data.salesorders?.items || [];
  const rawJw = data['jobworkorders/fulfillment']?.items || data.jobworkorders?.items || [];
  const orders = [...rawSo.map((x) => ({ ...x, orderType: 'sales' })), ...rawJw.map((x) => ({ ...x, orderType: 'jobwork' }))];
  const openOrders = orders.filter((o) => !isOrderClosed(o));
  const openJobOrders = rawJw.filter((j) => !isOrderClosed(j));
  const openBatches = (data.productionbatches?.items || []).filter((b) => !isBatchClosed(b, closedOrderSet));
  const endpoints = { 'Material Requisitions': 'materialrequisitions', 'Material Indents': 'materialindents', 'Material Issues': 'materialissues', 'Manufacturing BOM': 'manufacturingboms', 'Work Orders': 'manufacturingworkorders', 'Job Work Scrap': 'jobworkscrap' };
  const endpoint = endpoints[page], rows = data[endpoint]?.items || [];
  const filteredWoOrders = openOrders.filter((o) => o.orderType === woOrderType);
  const selectedWoOrder = orders.find((o) => String(o._id) === String(woOrderId));
  const onSelectWoOrder = (orderId) => {
    setWoOrderId(orderId);
    const ord = orders.find((o) => String(o._id) === String(orderId));
    if (!ord) {
      setWoProductId('');
      setWoQty('');
      setWoBomId('');
      setWoRoutingId('');
      return;
    }
    const pid = String(ord.productId?._id || ord.productId || '');
    setWoOrderType(ord.orderType);
    setWoProductId(pid);
    setWoQty(String(ord.quantity || ord.orderedQuantity || ''));
    const matchBom = boms.find((b) => String(b.productId?._id || b.productId) === pid);
    const matchRouting = routings.find((r) => String(r.productId?._id || r.productId) === pid);
    setWoBomId(matchBom ? String(matchBom._id) : '');
    setWoRoutingId(matchRouting ? String(matchRouting._id) : '');
  };
  const choice = (items, fn = (x) => x.name) => <><option value="">Select</option>{items.map((x) => <option key={x._id} value={x._id}>{fn(x)}</option>)}</>;
  const field = (name, label, type = 'text', required = true) => <label key={name}>{label}<input name={name} type={type} required={required} min={type === 'number' ? 0 : undefined} /></label>;
  const pick = (name, label, items, fn, required = true) => <label key={name}>{label}<SearchSelect request={request} key={name === 'requisitionId' ? items.map((x) => x._id).join(',') : name} name={name} required={required}>{choice(items, fn)}</SearchSelect></label>;

  async function create(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form));
    for (const k of ['quantity', 'unitCost', 'cycleMinutes', 'quantityPerUnit', 'wastagePercent']) if (k in d) d[k] = Number(d[k]);
    if (page === 'Material Requisitions') { if (!d.supplierId) delete d.supplierId; if (!d.requiredDate) delete d.requiredDate; }
    if (page === 'Material Indents') { for (const k of ['requisitionId', 'supplierId', 'warehouseId']) if (!d[k]) delete d[k]; }
    if (page === 'Material Issues') { for (const k of ['requisitionId', 'machineId', 'operatorId']) if (!d[k]) delete d[k]; }
    if (page === 'Work Orders') { for (const k of ['bomId', 'routingId', 'batchId', 'plannedStart', 'dueDate']) if (!d[k]) delete d[k]; }
    if (page === 'Job Work Scrap') { if (!d.batchId) delete d.batchId; }
    if (page === 'Manufacturing BOM') {
      const productId = d.materialProductId, perUnit = d.quantityPerUnit, opName = d.operationName;
      try {
        d.materials = d.materialsJson?.trim() ? JSON.parse(d.materialsJson) : productId ? [{ productId, quantityPerUnit: perUnit, wastagePercent: d.wastagePercent || 0 }] : [];
        d.operations = d.operationsJson?.trim() ? JSON.parse(d.operationsJson) : [{ name: opName, operationType: d.operationType, cycleMinutes: d.cycleMinutes || 0, resources: [] }];
      } catch { setError('BOM materials/operations JSON is invalid'); return; }
      delete d.materialsJson; delete d.operationsJson;
      for (const k of ['materialProductId', 'quantityPerUnit', 'wastagePercent', 'operationName', 'operationType', 'cycleMinutes']) delete d[k];
    }
    if (await submit('/' + endpoint, d)) { form.reset(); setFormVersion((v) => v + 1); setNewPlanOpen(false); }
  }
  async function previewBOM() {
    if (!selectedBom) return;
    try {
      const qty = Number(window.prompt('Order quantity for material requirements', '100'));
      if (!Number.isInteger(qty) || qty <= 0) return;
      setPreview(await request('/manufacturingboms/' + selectedBom + '/requirements?quantity=' + qty));
    } catch (e) { setError(e.message); }
  }

  return (
    <>
      <NewRecordDrawer
        hideTrigger
        open={newPlanOpen}
        onOpenChange={setNewPlanOpen}
        title={`Create ${page}`}
        subtitle="Linked to live StockPilot products, orders, inventory & authorization."
      >
      <form key={formVersion} className="sp-drawer-form" onSubmit={create}>
        <div className="form-grid">
          {page === 'Material Requisitions' && <>{field('number', 'Requisition number')}{field('department', 'Department')}{pick('productId', 'Requested item', products, (x) => x.name + ' · ' + x.sku)}{field('quantity', 'Requested quantity', 'number')}{field('requiredDate', 'Required date', 'date', false)}{field('purpose', 'Purpose')}{pick('supplierId', 'Suggested supplier (optional)', suppliers, (x) => x.name, false)}</>}
          {page === 'Material Indents' && <>{field('number', 'Indent number')}{pick('requisitionId', 'Against requisition (optional)', requisitions, (x) => `${x.number} · ${x.quantity - (x.issuedQuantity || 0)} remaining`, false)}{pick('productId', 'Item', products, (x) => x.name + ' · ' + x.sku)}{field('quantity', 'Purchase quantity', 'number')}{pick('supplierId', 'Suggested supplier', suppliers, (x) => x.name, false)}{pick('warehouseId', 'Warehouse', warehouses, (x) => x.name, false)}</>}
          {page === 'Material Issues' && <>{field('number', 'Issue slip number')}{pick('requisitionId', 'Against requisition (optional)', requisitions, (x) => `${x.number} · ${x.quantity - (x.issuedQuantity || 0)} remaining`, false)}{pick('productId', 'Stock item', products, (x) => x.name + ' · ' + x.sku)}{pick('warehouseId', 'Issuing warehouse', warehouses, (x) => x.name)}{field('quantity', 'Issue quantity', 'number')}{pick('issuedTo', 'Issue to employee', data['employees/options']?.items || [], (x) => x.name)}{field('shift', 'Shift', 'text', false)}</>}
          {page === 'Manufacturing BOM' && <>{pick('productId', 'Finished product', products, (x) => x.name + ' · ' + x.sku)}{field('revision', 'BOM revision')}{pick('materialProductId', 'Material SKU (optional)', products, (x) => x.name + ' · ' + x.sku, false)}{field('quantityPerUnit', 'Material per finished part', 'number', false)}{field('wastagePercent', 'Wastage %', 'number', false)}{field('operationName', 'First operation name')}<label>Operation type<SearchSelect request={request} name="operationType"><option value="machining">Machining</option><option value="manual">Manual</option><option value="qc">QC</option><option value="other">Other</option></SearchSelect></label>{field('cycleMinutes', 'Cycle minutes', 'number', false)}<label>Full materials JSON (optional)<textarea name="materialsJson" rows="3" placeholder='[ {"productId":"...","quantityPerUnit":2,"wastagePercent":5} ]' /></label><label>Full operations JSON (optional)<textarea name="operationsJson" rows="5" placeholder='[ {"name":"CNC","operationType":"machining","cycleMinutes":3} ]' /></label></>}
          {page === 'Work Orders' && (
            <>
              {field('number', 'Manufacturing work order number')}
              <label>
                Order type
                <select
                  name="orderType"
                  value={woOrderType}
                  onChange={(e) => {
                    setWoOrderType(e.target.value);
                    setWoOrderId('');
                    setWoProductId('');
                    setWoQty('');
                    setWoBomId('');
                    setWoRoutingId('');
                  }}
                >
                  <option value="sales">Sales Order</option>
                  <option value="jobwork">Job Work Order</option>
                </select>
              </label>
              <label>
                Linked order (auto-loads product, qty, BOM &amp; routing)
                <SearchSelect
                  request={request}
                  lookup={false}
                  name="orderId"
                  required
                  value={woOrderId}
                  onChange={(e) => onSelectWoOrder(e.target.value)}
                >
                  <option value="">Select {woOrderType === 'sales' ? 'Sales Order' : 'Job Work Order'}</option>
                  {filteredWoOrders.map((x) => (
                    <option key={x._id} value={x._id}>
                      {x.orderNumber} · {x.productName || resolveProd(prodMap, x.productId)} · Qty {x.quantity || x.orderedQuantity}
                    </option>
                  ))}
                </SearchSelect>
              </label>
              <label>
                Finished product (auto-filled from order)
                <SearchSelect
                  request={request}
                  name="productId"
                  lookup="products"
                  required
                  value={woProductId}
                  onChange={(e) => setWoProductId(e.target.value)}
                >
                  <option value="">Select product</option>
                  {selectedWoOrder && !products.some((p) => String(p._id) === String(selectedWoOrder.productId)) && (
                    <option value={String(selectedWoOrder.productId)}>
                      {selectedWoOrder.productName || 'Order Product'}{selectedWoOrder.productSku ? ` · ${selectedWoOrder.productSku}` : ''}
                    </option>
                  )}
                  {products.map((x) => (
                    <option key={x._id} value={x._id}>{x.name} · {x.sku}</option>
                  ))}
                </SearchSelect>
              </label>
              <label>
                Work order quantity
                <input name="quantity" type="number" min="1" required value={woQty} onChange={(e) => setWoQty(e.target.value)} />
              </label>
              <label>
                BOM revision (auto-matched)
                <select name="bomId" value={woBomId} onChange={(e) => setWoBomId(e.target.value)}>
                  <option value="">None / Select BOM</option>
                  {boms
                    .filter((b) => !woProductId || String(b.productId) === String(woProductId))
                    .map((b) => (
                      <option key={b._id} value={b._id}>Rev {b.revision} · {b.productName || resolveProd(prodMap, b.productId)}</option>
                    ))}
                </select>
              </label>
              <label>
                Process routing (auto-matched)
                <select name="routingId" value={woRoutingId} onChange={(e) => setWoRoutingId(e.target.value)}>
                  <option value="">None / Select Routing</option>
                  {routings
                    .filter((r) => !woProductId || String(r.productId) === String(woProductId))
                    .map((r) => (
                      <option key={r._id} value={r._id}>Rev {r.revision} · {r.productName || resolveProd(prodMap, r.productId)}</option>
                    ))}
                </select>
              </label>
              {field('plannedStart', 'Planned start', 'date', false)}
              {field('dueDate', 'Due date', 'date', false)}
            </>
          )}
          {page === 'Job Work Scrap' && <>{pick('jobWorkOrderId', 'Job Work Order', openJobOrders, (x) => x.orderNumber)}{pick('batchId', 'Batch (optional)', openBatches, (x) => x.batchNumber, false)}{field('materialDescription', 'Scrap description')}{field('quantity', 'Scrap quantity', 'number')}<label>Unit<SearchSelect request={request} name="unit"><option>kg</option><option>pcs</option><option>gram</option><option>meter</option></SearchSelect></label><label>Scrap type<SearchSelect request={request} name="source"><option value="chips">Machining chips</option><option value="offcuts">Offcuts</option><option value="rejected_parts">Rejected parts</option><option value="other">Other</option></SearchSelect></label><label>Owner<SearchSelect request={request} name="ownership"><option value="customer">Customer-owned</option><option value="factory">Factory-owned by agreement</option></SearchSelect></label>{field('agreementReference', 'Ownership agreement reference', 'text', false)}</>}
        </div>
        <button className="primary" disabled={busy} type="submit">Save {page}</button>
      </form>
      </NewRecordDrawer>
      {page === 'Manufacturing BOM' && <section className="panel"><h3>Material planning by order quantity</h3><SearchSelect request={request} value={selectedBom} onChange={(e) => setSelectedBom(e.target.value)}>{choice(rows, (x) => x.revision + ' · ' + (products.find((p) => p._id === x.productId)?.name || ''))}</SearchSelect><button className="small" style={{ marginTop: 10 }} onClick={previewBOM} disabled={!selectedBom}>Calculate requirements</button>{preview && <div className="tablewrap" style={{ marginTop: 12 }}><table><thead><tr><th>Material</th><th>Required</th><th>Available</th><th>To procure</th></tr></thead><tbody>{preview.requirements.map((r, i) => <tr key={i}><td>{products.find((p) => p._id === r.productId)?.name || r.productId}</td><td>{r.required}</td><td>{r.available}</td><td>{r.shortage}</td></tr>)}</tbody></table></div>}</section>}
      <section className="panel">
        <div className="section-heading">
          <h3>Saved records ({rows.length})</h3>
          <button type="button" className="primary sp-new-btn" onClick={() => setNewPlanOpen(true)}>
            <Plus size={15} /> New {page}
          </button>
        </div>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Reference</th><th>Product / Order / Status</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id}>
                  <td><strong>{r.number || r.revision || r.materialDescription}</strong></td>
                  <td>
                    {r.orderNumber ? `${r.orderNumber} · ` : ''}
                    {r.productName ? `${r.productName} · ` : ''}
                    {r.quantity != null ? `Qty ${r.quantity} · ` : ''}
                    <span className="pill">{r.status || 'saved'}</span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {page === 'Material Requisitions' && ['pending', 'awaiting_procurement'].includes(r.status) && STORE_ROLES.includes(user.role) && <button className="small" onClick={() => submit('/materialrequisitions/' + r._id + '/cancel', {}, 'PATCH')}>Cancel</button>}
                      {page === 'Material Indents' && r.status === 'pending' && ['owner', 'admin'].includes(user.role) && <><button className="small" onClick={() => submit('/materialindents/' + r._id + '/decision', { status: 'approved' }, 'PATCH')}>Approve</button><button className="small" onClick={() => submit('/materialindents/' + r._id + '/decision', { status: 'rejected' }, 'PATCH')}>Reject</button></>}
                      {page === 'Material Indents' && r.status === 'approved' && ['owner', 'admin'].includes(user.role) && <button className="small" onClick={async () => { const supplierId = window.prompt('Supplier ID', r.supplierId || ''); const warehouseId = window.prompt('Warehouse ID', r.warehouseId || ''); const unitCost = Number(window.prompt('Unit cost', '0')); if (supplierId && warehouseId) await submit('/materialindents/' + r._id + '/generate-po', { supplierId, warehouseId, unitCost }); }}>Generate PO</button>}
                      {['Material Requisitions', 'Material Indents', 'Work Orders'].includes(page) && (
                        <button type="button" className="small" onClick={() => setEditing(r)} title="Edit record"><Pencil size={13} /> Edit</button>
                      )}
                      {endpoint && (
                        <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} title="Delete record" onClick={() => { if (window.confirm(`Delete "${r.number || r.revision || r.materialDescription}"?`)) submit(`/${endpoint}/${r._id}`, undefined, 'DELETE'); }}>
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
        open={Boolean(editing)}
        title={`Edit ${page.slice(0, -1)}`}
        fields={
          page === 'Work Orders'
            ? [
                { name: 'number', label: 'Work Order #', required: true },
                { name: 'quantity', label: 'Quantity', type: 'number', min: 1, required: true },
                { name: 'status', label: 'Status', type: 'select', options: ['planned', 'released', 'running', 'completed', 'cancelled'].map((s) => ({ value: s, label: s })) },
                { name: 'notes', label: 'Notes', type: 'textarea', full: true },
              ]
            : page === 'Material Requisitions'
              ? [
                  { name: 'number', label: 'Requisition #', required: true },
                  { name: 'department', label: 'Department', required: true },
                  { name: 'quantity', label: 'Quantity', type: 'number', min: 1, required: true },
                  { name: 'purpose', label: 'Purpose', type: 'textarea', full: true },
                ]
              : [
                  { name: 'number', label: 'Indent #', required: true },
                  { name: 'quantity', label: 'Quantity', type: 'number', min: 1, required: true },
                  { name: 'notes', label: 'Notes', type: 'textarea', full: true },
                ]
        }
        initial={editing || {}}
        busy={busy}
        onClose={() => setEditing(null)}
        onSave={async (payload) => {
          if (await submit(`/${endpoint}/${editing._id}`, payload, 'PATCH')) setEditing(null);
        }}
      />
    </>
  );
}
