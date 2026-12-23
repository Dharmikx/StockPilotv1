import React, { useState } from 'react';
import { Plus, Trash2, Wrench, Package, Calculator, Layers } from 'lucide-react';
import SearchSelect from './SearchSelect.jsx';
import ExportBar from './ExportBar.jsx';
import { getStockUnits } from '../lib/catalogOptions.js';

const MATERIAL_ROLES = [
  ['raw_material', 'Raw Material (Bar / Sheet / Casting)'],
  ['packing_material', 'Packing Material (Box / VCI Bag / Label)'],
  ['consumable', 'Shopfloor Consumable (Coolant / Oil / Emery)'],
  ['sub_component', 'Sub-Component / Hardware (Bolt / Bearing)'],
  ['other', 'Other Material'],
];

const TOOL_KINDS = [
  ['insert', 'Carbide Insert'],
  ['endmill', 'Endmill'],
  ['drill', 'Drill / Tap / Reamer'],
  ['collet', 'Collet (ER / Sleeve)'],
  ['holder', 'Tool Holder / Boring Bar'],
  ['fixture', 'Fixture / Soft Jaws / Jig'],
  ['gauge', 'Inspection Gauge'],
  ['consumable', 'Coolant / Cutting Oil'],
  ['packing', 'Packing Tool / Strapping'],
  ['tool', 'General Tool'],
  ['other', 'Other'],
];

const KIND_LABELS = Object.fromEntries(TOOL_KINDS);
const ROLE_LABELS = Object.fromEntries(MATERIAL_ROLES);

const emptyMaterial = (role = 'raw_material') => ({
  productId: '',
  role,
  quantityPerUnit: role === 'packing_material' ? 1 : 1,
  unit: role === 'raw_material' ? 'kg' : 'pcs',
  wastagePercent: role === 'raw_material' ? 5 : 0,
  supplierId: '',
  notes: '',
});

const emptyResource = (kind = 'insert') => ({
  productId: '',
  kind,
  name: '',
  quantity: 1,
  toolLifeQty: 0,
  notes: '',
});

const emptyOperation = (name = 'OP-10 CNC Machining', operationType = 'machining') => ({
  name,
  operationType,
  machineId: '',
  cycleMinutes: 2,
  notes: '',
  resources: [emptyResource('collet'), emptyResource('insert')],
});

export default function ManufacturingBOMBuilder({ data, submit, request, busy, setError, company = null }) {
  const products = data.products?.items || [];
  const suppliers = data.suppliers?.items || [];
  const machines = data.machines?.items || [];
  const boms = data.manufacturingboms?.items || [];

  const productMap = React.useMemo(() => new Map(products.map((p) => [String(p._id), p])), [products]);
  const machineMap = React.useMemo(() => new Map(machines.map((m) => [String(m._id), m])), [machines]);
  const isOid = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));

  const [productId, setProductId] = useState('');
  const [revision, setRevision] = useState('A');
  const [notes, setNotes] = useState('');
  const [materials, setMaterials] = useState([emptyMaterial('raw_material'), emptyMaterial('packing_material')]);
  const [operations, setOperations] = useState([emptyOperation('OP-10 CNC Machining', 'machining')]);

  const [selectedBomId, setSelectedBomId] = useState('');
  const [mrpQty, setMrpQty] = useState('100');
  const [preview, setPreview] = useState(null);
  const [viewBom, setViewBom] = useState(null);

  const productName = (idOrObj, fallbackName, fallbackSku) => {
    if (fallbackName) return fallbackSku ? `${fallbackName} (${fallbackSku})` : fallbackName;
    if (idOrObj && typeof idOrObj === 'object' && idOrObj.name) {
      return idOrObj.sku ? `${idOrObj.name} (${idOrObj.sku})` : idOrObj.name;
    }
    const p = productMap.get(String(idOrObj || ''));
    if (p) return p.sku ? `${p.name} (${p.sku})` : p.name;
    if (!idOrObj || isOid(idOrObj)) return 'Product item';
    return String(idOrObj);
  };
  const machineName = (id) => machineMap.get(String(id))?.name || 'Manual / Any';

  const updateMat = (idx, key, val) =>
    setMaterials((arr) => arr.map((row, i) => (i === idx ? { ...row, [key]: val } : row)));

  const updateOp = (opIdx, key, val) =>
    setOperations((arr) => arr.map((op, i) => (i === opIdx ? { ...op, [key]: val } : op)));

  const updateRes = (opIdx, resIdx, key, val) =>
    setOperations((arr) =>
      arr.map((op, i) =>
        i !== opIdx
          ? op
          : {
              ...op,
              resources: op.resources.map((r, j) => (j === resIdx ? { ...r, [key]: val } : r)),
            },
      ),
    );

  const selectResProduct = (opIdx, resIdx, pid) =>
    setOperations((arr) =>
      arr.map((op, i) => {
        if (i !== opIdx) return op;
        const p = products.find((x) => String(x._id) === String(pid));
        return {
          ...op,
          resources: op.resources.map((r, j) => {
            if (j !== resIdx) return r;
            const prevProd = products.find((x) => String(x._id) === String(r.productId));
            const prevAuto = prevProd ? `${prevProd.sku} · ${prevProd.name}` : '';
            const shouldFill = !r.name.trim() || r.name === prevAuto;
            return {
              ...r,
              productId: pid,
              name: p && shouldFill ? `${p.sku} · ${p.name}` : r.name,
            };
          }),
        };
      }),
    );

  async function saveBOM(e) {
    e.preventDefault();
    if (!productId) {
      setError('Select the finished manufactured product.');
      return;
    }
    const cleanMaterials = materials
      .filter((m) => m.productId)
      .map((m) => ({
        productId: m.productId,
        role: m.role || 'raw_material',
        quantityPerUnit: Number(m.quantityPerUnit || 0),
        unit: m.unit || 'pcs',
        wastagePercent: Number(m.wastagePercent || 0),
        supplierId: m.supplierId || undefined,
        notes: (m.notes || '').trim(),
      }));

    const cleanOps = operations
      .filter((op) => op.name.trim())
      .map((op) => ({
        name: op.name.trim(),
        operationType: op.operationType || 'machining',
        machineId: op.machineId || undefined,
        cycleMinutes: Number(op.cycleMinutes || 0),
        notes: (op.notes || '').trim(),
        resources: (op.resources || [])
          .filter((r) => r.name.trim() || r.productId)
          .map((r) => ({
            productId: r.productId || undefined,
            kind: r.kind || 'insert',
            name: r.name.trim() || products.find((p) => String(p._id) === String(r.productId))?.name || 'Resource',
            quantity: Number(r.quantity || 1),
            toolLifeQty: Number(r.toolLifeQty || 0),
            notes: (r.notes || '').trim(),
          })),
      }));

    if (!cleanOps.length) {
      setError('Add at least one manufacturing operation.');
      return;
    }

    const ok = await submit('/manufacturingboms', {
      productId,
      revision: revision.trim() || 'A',
      notes: notes.trim(),
      materials: cleanMaterials,
      operations: cleanOps,
    });

    if (ok) {
      setRevision('B');
      setNotes('');
      setMaterials([emptyMaterial('raw_material'), emptyMaterial('packing_material')]);
      setOperations([emptyOperation('OP-10 CNC Machining', 'machining')]);
    }
  }

  async function calculateMRP() {
    if (!selectedBomId) return;
    const qty = Number(mrpQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setError('Enter a valid positive order quantity');
      return;
    }
    try {
      setPreview(await request(`/manufacturingboms/${selectedBomId}/requirements?quantity=${qty}`));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <section className="panel">
        <span className="eyebrow">PRECISION MANUFACTURING BILL OF MATERIALS</span>
        <h3>Manufacturing BOM (Materials, Packing, Operations, Collets, Inserts &amp; Endmills)</h3>
        <p className="muted">
          Define every raw material, packing box/VCI bag, shopfloor setup operation, collet, carbide insert, endmill, tool holder, fixture, and gauge required per finished part.
        </p>
      </section>

      <form className="panel form" onSubmit={saveBOM}>
        <div className="section-heading" style={{ marginBottom: 12 }}>
          <h3>Create Manufacturing BOM Revision</h3>
          <span className="muted">Tip: Press <b>Alt+C</b> inside any Product, Supplier, or Machine box to create it inline.</span>
        </div>

        <div className="form-grid">
          <label>
            Finished Product *
            <SearchSelect request={request} name="productId" required value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Select finished product</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>{p.sku} · {p.name}</option>
              ))}
            </SearchSelect>
          </label>
          <label>
            BOM Revision *
            <input required value={revision} onChange={(e) => setRevision(e.target.value)} placeholder="A" />
          </label>
          <label>
            Engineering / Process Notes
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Drawing ref, tolerance or special packing notes" />
          </label>
        </div>

        {/* 1. RAW MATERIALS, PACKING & CONSUMABLES */}
        <div style={{ marginTop: 18 }}>
          <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
            <h4><Package size={16} /> 1. Raw Materials, Packing Material &amp; Consumables</h4>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="small" onClick={() => setMaterials((a) => [...a, emptyMaterial('raw_material')])}>+ Raw Material</button>
              <button type="button" className="small" onClick={() => setMaterials((a) => [...a, emptyMaterial('packing_material')])}>+ Packing Material</button>
              <button type="button" className="small" onClick={() => setMaterials((a) => [...a, emptyMaterial('consumable')])}>+ Coolant / Consumable</button>
              <button type="button" className="small" onClick={() => setMaterials((a) => [...a, emptyMaterial('sub_component')])}>+ Hardware / Sub-Part</button>
            </div>
          </div>

          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Role / Category</th>
                  <th>Stock Item / SKU</th>
                  <th>Qty / Unit</th>
                  <th>Unit</th>
                  <th>Wastage %</th>
                  <th>Supplier (Opt.)</th>
                  <th>Spec / Packing Note</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {materials.map((m, idx) => (
                  <tr key={idx}>
                    <td style={{ minWidth: 165 }}>
                      <select value={m.role} onChange={(e) => updateMat(idx, 'role', e.target.value)}>
                        {MATERIAL_ROLES.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                      </select>
                    </td>
                    <td style={{ minWidth: 210 }}>
                      <SearchSelect
                        request={request}
                        name="productId"
                        createType="product"
                        createDefaults={{ category: m.role === 'raw_material' ? 'raw_material' : m.role === 'consumable' ? 'consumable' : 'miscellaneous' }}
                        value={m.productId}
                        onChange={(e) => {
                          const p = products.find((x) => String(x._id) === String(e.target.value));
                          updateMat(idx, 'productId', e.target.value);
                          if (p?.unit) updateMat(idx, 'unit', p.unit);
                        }}
                      >
                        <option value="">Select item (or Alt+C)</option>
                        {products.map((p) => (
                          <option key={p._id} value={p._id}>{p.sku} · {p.name}</option>
                        ))}
                      </SearchSelect>
                    </td>
                    <td style={{ minWidth: 120 }}>
                      <input type="number" min="0" step="any" value={m.quantityPerUnit} onChange={(e) => updateMat(idx, 'quantityPerUnit', e.target.value)} />
                    </td>
                    <td style={{ minWidth: 115 }}>
                      <select value={m.unit} onChange={(e) => updateMat(idx, 'unit', e.target.value)}>
                        {getStockUnits(company, [m.unit]).map((u) => <option key={u}>{u}</option>)}
                      </select>
                    </td>
                    <td style={{ minWidth: 115 }}>
                      <input type="number" min="0" max="100" step="0.5" value={m.wastagePercent} onChange={(e) => updateMat(idx, 'wastagePercent', e.target.value)} />
                    </td>
                    <td style={{ minWidth: 160 }}>
                      <SearchSelect request={request} name="supplierId" value={m.supplierId} onChange={(e) => updateMat(idx, 'supplierId', e.target.value)}>
                        <option value="">Any supplier</option>
                        {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                      </SearchSelect>
                    </td>
                    <td style={{ minWidth: 150 }}>
                      <input value={m.notes} onChange={(e) => updateMat(idx, 'notes', e.target.value)} placeholder="e.g. VCI polybag + 5-ply box" />
                    </td>
                    <td>
                      <button type="button" className="small" onClick={() => setMaterials((arr) => arr.filter((_, j) => j !== idx))} title="Remove row">
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
                {!materials.length && <tr><td colSpan="8" className="muted">No materials added yet. Click a button above to add raw or packing materials.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. OPERATIONS, COLLETS, INSERTS, ENDMILLS & TOOLING */}
        <div style={{ marginTop: 22 }}>
          <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
            <h4><Wrench size={16} /> 2. Operations, Tooling, Collets, Inserts, Endmills &amp; Workholding</h4>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="small"
                onClick={() => setOperations((arr) => [...arr, emptyOperation(`OP-${(arr.length + 1) * 10} Machining`, 'machining')])}
              >
                + Add Machining Setup
              </button>
              <button
                type="button"
                className="small"
                onClick={() =>
                  setOperations((arr) => [
                    ...arr,
                    { name: `OP-${(arr.length + 1) * 10} Final Inspection & Packing`, operationType: 'packing', machineId: '', cycleMinutes: 1, notes: 'Dip in rust preventive & pack', resources: [emptyResource('gauge'), emptyResource('packing')] },
                  ])
                }
              >
                + Add QC / Packing Op
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 14 }}>
            {operations.map((op, opIdx) => (
              <div key={opIdx} className="panel" style={{ margin: 0, background: '#f8fafc', border: '1px solid #cbd5e1' }}>
                <div className="section-heading" style={{ marginBottom: 10 }}>
                  <strong><Layers size={14} /> Setup / Operation #{opIdx + 1}</strong>
                  {operations.length > 1 && (
                    <button type="button" className="small" onClick={() => setOperations((arr) => arr.filter((_, j) => j !== opIdx))}>
                      Remove Operation
                    </button>
                  )}
                </div>

                <div className="form-grid" style={{ marginBottom: 10 }}>
                  <label>
                    Operation Name *
                    <input required value={op.name} onChange={(e) => updateOp(opIdx, 'name', e.target.value)} placeholder="OP-10 CNC Turning" />
                  </label>
                  <label>
                    Operation Type
                    <select value={op.operationType} onChange={(e) => updateOp(opIdx, 'operationType', e.target.value)}>
                      <option value="machining">Machining (CNC / VMC / Lathe)</option>
                      <option value="manual">Manual / Assembly / Deburring</option>
                      <option value="qc">Quality Check / Inspection</option>
                      <option value="packing">Cleaning &amp; Packing</option>
                      <option value="other">Other Process</option>
                    </select>
                  </label>
                  <label>
                    Machine (Optional)
                    <SearchSelect request={request} name="machineId" value={op.machineId} onChange={(e) => updateOp(opIdx, 'machineId', e.target.value)}>
                      <option value="">Any / Manual</option>
                      {machines.map((m) => <option key={m._id} value={m._id}>{m.code} · {m.name}</option>)}
                    </SearchSelect>
                  </label>
                  <label>
                    Cycle Time (Minutes)
                    <input type="number" min="0" step="0.1" value={op.cycleMinutes} onChange={(e) => updateOp(opIdx, 'cycleMinutes', e.target.value)} />
                  </label>
                  <label>
                    Setup Notes / Program #
                    <input value={op.notes} onChange={(e) => updateOp(opIdx, 'notes', e.target.value)} placeholder="Prog O1024 · 1200 RPM" />
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                  <small><b>Required Tooling, Collets, Inserts, Endmills &amp; Fixtures for this Operation:</b></small>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="small" onClick={() => updateOp(opIdx, 'resources', [...op.resources, emptyResource('insert')])}>+ Insert</button>
                    <button type="button" className="small" onClick={() => updateOp(opIdx, 'resources', [...op.resources, emptyResource('endmill')])}>+ Endmill</button>
                    <button type="button" className="small" onClick={() => updateOp(opIdx, 'resources', [...op.resources, emptyResource('collet')])}>+ Collet</button>
                    <button type="button" className="small" onClick={() => updateOp(opIdx, 'resources', [...op.resources, emptyResource('holder')])}>+ Holder / Fixture</button>
                    <button type="button" className="small" onClick={() => updateOp(opIdx, 'resources', [...op.resources, emptyResource('drill')])}>+ Drill / Tap / Gauge</button>
                  </div>
                </div>

                <div className="tablewrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Resource Type</th>
                        <th>Linked Product / Item</th>
                        <th>Name / Size / Spec *</th>
                        <th>Qty / Setup</th>
                        <th>Tool Life (Pcs)</th>
                        <th>Note</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {op.resources.map((r, resIdx) => (
                        <tr key={resIdx}>
                          <td style={{ minWidth: 155 }}>
                            <select value={r.kind} onChange={(e) => updateRes(opIdx, resIdx, 'kind', e.target.value)}>
                              {TOOL_KINDS.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                            </select>
                          </td>
                          <td style={{ minWidth: 215 }}>
                            <SearchSelect
                              request={request}
                              name="productId"
                              createType="product"
                              createDefaults={{ category: ['insert', 'endmill', 'drill'].includes(r.kind) ? 'toolroom' : ['fixture', 'gauge'].includes(r.kind) ? 'machine_spare' : 'miscellaneous' }}
                              value={r.productId}
                              onChange={(e) => selectResProduct(opIdx, resIdx, e.target.value)}
                            >
                              <option value="">Select Product / Item (or Alt+C)</option>
                              {products.map((p) => <option key={p._id} value={p._id}>{p.sku} · {p.name}</option>)}
                            </SearchSelect>
                          </td>
                          <td style={{ minWidth: 190 }}>
                            <input
                              value={r.name}
                              onChange={(e) => updateRes(opIdx, resIdx, 'name', e.target.value)}
                              placeholder="e.g. ER32-16mm Collet / CNMG120408"
                            />
                          </td>
                          <td style={{ minWidth: 120 }}>
                            <input type="number" min="0" step="any" value={r.quantity} onChange={(e) => updateRes(opIdx, resIdx, 'quantity', e.target.value)} />
                          </td>
                          <td style={{ minWidth: 130 }}>
                            <input type="number" min="0" value={r.toolLifeQty} onChange={(e) => updateRes(opIdx, resIdx, 'toolLifeQty', e.target.value)} placeholder="e.g. 200" />
                          </td>
                          <td style={{ minWidth: 165 }}>
                            <input value={r.notes} onChange={(e) => updateRes(opIdx, resIdx, 'notes', e.target.value)} placeholder="Holder T01 / pocket 3" />
                          </td>
                          <td>
                            <button
                              type="button"
                              className="small"
                              onClick={() => updateOp(opIdx, 'resources', op.resources.filter((_, j) => j !== resIdx))}
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!op.resources.length && <tr><td colSpan="7" className="muted">No inserts, collets, or tools added to this operation yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>

        <button className="primary" style={{ marginTop: 16 }} disabled={busy}>
          <Plus size={16} /> Save Complete Manufacturing BOM
        </button>
      </form>

      {/* BOM MATERIAL, PACKING & TOOLING MRP CALCULATOR */}
      <section className="panel">
        <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          <div>
            <h3><Calculator size={16} /> BOM Material, Packing &amp; Tooling Requirement Calculator</h3>
            <p className="muted">Check raw material + packing stock shortages AND inserts, endmills, and collets needed against Toolroom availability.</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ minWidth: 300 }}>
            Select BOM Revision
            <SearchSelect request={request} lookup={false} value={selectedBomId} onChange={(e) => setSelectedBomId(e.target.value)}>
              <option value="">Choose Manufacturing BOM</option>
              {boms.map((b) => (
                <option key={b._id} value={b._id}>Rev {b.revision} · {productName(b.productId, b.productName, b.productSku)}</option>
              ))}
            </SearchSelect>
          </label>
          <label style={{ width: 150 }}>
            Order Quantity (pcs)
            <input type="number" min="1" value={mrpQty} onChange={(e) => setMrpQty(e.target.value)} />
          </label>
          <button type="button" className="primary" onClick={calculateMRP} disabled={!selectedBomId}>
            Calculate Requirements
          </button>
        </div>

        {preview && (
          <div style={{ display: 'grid', gap: 16, marginTop: 14 }}>
            <div className="tablewrap">
              <h4 style={{ marginBottom: 8 }}>Materials &amp; Packing Requirements</h4>
              <table>
                <thead><tr><th>Role</th><th>Material / Packing Item</th><th>Required</th><th>In Stock</th><th>To Procure</th></tr></thead>
                <tbody>
                  {(preview.requirements || []).map((r, i) => (
                    <tr key={i}>
                      <td><span className="pill">{ROLE_LABELS[r.role] ? r.role.replaceAll('_', ' ') : 'Material'}</span></td>
                      <td><strong>{productName(r.productId, r.productName, r.productSku)}</strong></td>
                      <td className="num">{r.required} {r.unit}</td>
                      <td className="num">{r.available}</td>
                      <td className={`num ${r.shortage > 0 ? 'danger' : 'positive'}`}><strong>{r.shortage}</strong></td>
                    </tr>
                  ))}
                  {!(preview.requirements || []).length && <tr><td colSpan="5" className="muted">No materials listed on this BOM.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="tablewrap">
              <h4 style={{ marginBottom: 8 }}>Tooling, Collets, Inserts &amp; Fixtures</h4>
              <table>
                <thead><tr><th>Operation</th><th>Type</th><th>Tool / Collet / Insert / Fixture</th><th>Needed</th><th>Stock / Toolroom Avail</th><th>Shortage</th></tr></thead>
                <tbody>
                  {(preview.toolRequirements || []).map((t, i) => (
                    <tr key={i}>
                      <td>{t.operationName}</td>
                      <td><span className="pill">{KIND_LABELS[t.kind] || t.kind}</span></td>
                      <td><strong>{t.name || productName(t.productId, t.productName, t.productSku)}</strong></td>
                      <td className="num">{t.required}</td>
                      <td className="num">{t.available == null ? 'Custom' : t.available}</td>
                      <td className={`num ${t.shortage > 0 ? 'danger' : ''}`}><strong>{t.shortage == null ? '—' : t.shortage}</strong></td>
                    </tr>
                  ))}
                  {!(preview.toolRequirements || []).length && <tr><td colSpan="6" className="muted">No tooling/collets listed on this BOM.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* SAVED BOMS REGISTER */}
      <section className="panel">
        <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          <h3>Saved Manufacturing BOMs ({boms.length})</h3>
          <ExportBar
            compact
            company={company}
            filename="manufacturing-boms-register"
            title="Manufacturing Bills of Materials Summary"
            sheetName="BOMs"
            headers={['Product', 'Revision', 'Materials / Packing Items', 'Operations', 'Collets / Inserts / Tools']}
            rows={boms.map((b) => [
              productName(b.productId, b.productName, b.productSku),
              b.revision,
              (b.materials || []).map((m) => `${productName(m.productId, m.productName, m.productSku)} (${m.quantityPerUnit} ${m.unit || 'pcs'})`).join('; '),
              (b.operations || []).map((o) => o.name).join(' -> '),
              (b.operations || []).flatMap((o) => (o.resources || []).map((r) => `${KIND_LABELS[r.kind] || r.kind}: ${r.name}`)).join('; '),
            ])}
          />
        </div>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Product</th><th>Rev</th><th>Materials &amp; Packing</th><th>Operations &amp; Tooling (Collets/Inserts/Endmills)</th><th>Details</th></tr></thead>
            <tbody>
              {boms.map((b) => {
                const resCount = (b.operations || []).reduce((s, o) => s + (o.resources?.length || 0), 0);
                return (
                  <tr key={b._id}>
                    <td><strong>{productName(b.productId, b.productName, b.productSku)}</strong>{b.notes && <small style={{ display: 'block' }}>{b.notes}</small>}</td>
                    <td className="mono"><span className="pill">{b.revision}</span></td>
                    <td>{(b.materials || []).length} items</td>
                    <td>{(b.operations || []).length} ops · <b>{resCount} tools/collets/inserts</b></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="small" onClick={() => setViewBom(b)}>Inspect &amp; Export</button>
                        {!b.locked && (
                          <button type="button" className="small" style={{ color: '#b91c1c' }} disabled={busy} onClick={() => { if (window.confirm(`Delete BOM Rev ${b.revision} for ${productName(b.productId, b.productName, b.productSku)}?`)) submit(`/manufacturingboms/${b._id}`, undefined, 'DELETE'); }}>Delete</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!boms.length && <tr><td colSpan="5" className="muted">No manufacturing BOMs created yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {viewBom && (
        <section className="panel">
          <div className="section-heading" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
            <h3>BOM Specification — {productName(viewBom.productId, viewBom.productName, viewBom.productSku)} (Rev {viewBom.revision})</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <ExportBar
                compact
                company={company}
                filename={`BOM_${productName(viewBom.productId, viewBom.productName, viewBom.productSku).replace(/[^a-zA-Z0-9]/g, '_')}_Rev_${viewBom.revision}`}
                title={`Manufacturing BOM — ${productName(viewBom.productId, viewBom.productName, viewBom.productSku)} (Rev ${viewBom.revision})`}
                sheetName={`BOM_Rev_${viewBom.revision}`}
                headers={['Section', 'Category / Role', 'Item / Spec / Operation', 'Quantity / Cycle', 'Unit / Tool Life', 'Machine / Notes']}
                rows={[
                  ...(viewBom.materials || []).map((m) => [
                    'Material / Packing',
                    ROLE_LABELS[m.role] || m.role || 'Raw Material',
                    productName(m.productId, m.productName, m.productSku),
                    m.quantityPerUnit,
                    `${m.unit || 'pcs'} (+${m.wastagePercent || 0}% waste)`,
                    m.notes || '',
                  ]),
                  ...(viewBom.operations || []).flatMap((op) => [
                    ['Operation', op.operationType, op.name, `${op.cycleMinutes || 0} min`, 'Cycle Time', `${machineName(op.machineId)} ${op.notes || ''}`.trim()],
                    ...(op.resources || []).map((r) => [
                      `Op Tooling (${op.name})`,
                      KIND_LABELS[r.kind] || r.kind,
                      r.name,
                      r.quantity,
                      r.toolLifeQty ? `${r.toolLifeQty} pcs/life` : 'Per setup',
                      r.notes || '',
                    ]),
                  ]),
                ]}
              />
              <button type="button" className="small" onClick={() => setViewBom(null)}>Close</button>
            </div>
          </div>
          <div className="columns">
            <div className="tablewrap">
              <table>
                <thead><tr><th>Role</th><th>Material / Packing SKU</th><th>Qty</th><th>Wastage</th><th>Notes</th></tr></thead>
                <tbody>
                  {(viewBom.materials || []).map((m, i) => (
                    <tr key={i}><td>{ROLE_LABELS[m.role] || m.role || 'Raw'}</td><td>{productName(m.productId, m.productName, m.productSku)}</td><td className="num">{m.quantityPerUnit} {m.unit || 'pcs'}</td><td className="num">{m.wastagePercent || 0}%</td><td>{m.notes || '—'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="tablewrap">
              <table>
                <thead><tr><th>Operation</th><th>Type</th><th>Resource / Collet / Insert / Endmill</th><th>Qty</th><th>Tool Life</th></tr></thead>
                <tbody>
                  {(viewBom.operations || []).flatMap((op, i) =>
                    (op.resources || []).length
                      ? op.resources.map((r, j) => (
                          <tr key={`${i}-${j}`}><td>{op.name} ({machineName(op.machineId)})</td><td><span className="pill">{KIND_LABELS[r.kind] || r.kind}</span></td><td><strong>{r.name}</strong></td><td className="num">{r.quantity}</td><td className="num">{r.toolLifeQty || '—'}</td></tr>
                        ))
                      : [<tr key={i}><td>{op.name} ({machineName(op.machineId)})</td><td>{op.operationType}</td><td colSpan="3" className="muted">No tools attached</td></tr>],
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
