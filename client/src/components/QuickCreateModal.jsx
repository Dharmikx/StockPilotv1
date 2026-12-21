import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { getCategoryMap, getStockUnits } from '../lib/catalogOptions.js';

const TITLES = {
  party: 'Create Party / Ledger (Alt+C)',
  ledger: 'Create Tally Ledger (Alt+C)',
  customer: 'Create Customer (Alt+C)',
  supplier: 'Create Supplier (Alt+C)',
  product: 'Create Product / Item (Alt+C)',
  warehouse: 'Create Warehouse (Alt+C)',
  machine: 'Create Machine (Alt+C)',
  operator: 'Create Operator (Alt+C)',
  employee: 'Create Employee (Alt+C)',
  tool: 'Create Tool Master (Alt+C)',
};

const makeCode = (name, prefix) => {
  const clean = String(name || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `${clean || prefix}-${rand}`;
};

export default function QuickCreateModal({
  open,
  entityType,
  initialName = '',
  defaults = {},
  request = apiRequest,
  company = null,
  onClose,
  onCreated,
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [groups, setGroups] = useState(defaults.groups || []);
  const [form, setForm] = useState({});
  const [customComp, setCustomComp] = useState(company);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState('');
  const [addingUnit, setAddingUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');

  const isPartyOrLedger = entityType === 'party' || entityType === 'ledger';

  useEffect(() => {
    if (!open) return;
    setErr('');
    const init = {
      name: initialName || '',
      code:
        entityType === 'customer' || entityType === 'product' || entityType === 'warehouse' || entityType === 'machine' || entityType === 'operator' || entityType === 'employee' || entityType === 'tool'
          ? makeCode(initialName, entityType.slice(0, 3).toUpperCase())
          : '',
      email: '',
      phone: '',
      gstin: '',
      state: '',
      address: '',
      unit: 'pcs',
      category: entityType === 'tool' ? 'insert' : defaults.category || 'manufactured',
      reorderPoint: entityType === 'tool' ? 5 : 10,
      description: '',
      location: '',
      groupId: defaults.groupId || '',
      openingBalance: 0,
      openingType: defaults.openingType || 'Dr',
      maintainBillByBill: entityType === 'party',
      department: 'Production',
      designation: 'Operator',
      basic: 15000,
      hra: 3000,
      dateOfJoining: new Date().toISOString().slice(0, 10),
      manufacturer: '',
      diameter: '',
    };
    setForm(init);

    if (isPartyOrLedger) {
      if (defaults.groups?.length) {
        setGroups(defaults.groups);
        const preferred =
          defaults.groups.find((g) => g.name === defaults.groupName) ||
          defaults.groups.find((g) => g.name === 'Sundry Debtors') ||
          defaults.groups[0];
        if (preferred) {
          const isCreditor = preferred.nature === 'liabilities' || preferred.nature === 'income';
          setForm((f) => ({
            ...f,
            groupId: f.groupId || preferred._id,
            openingType: isCreditor ? 'Cr' : 'Dr',
            maintainBillByBill: ['Sundry Debtors', 'Sundry Creditors'].includes(preferred.name),
          }));
        }
      } else {
        request('/finance/groups')
          .then((r) => {
            const list = r.items || [];
            setGroups(list);
            const preferred =
              list.find((g) => g.name === defaults.groupName) ||
              list.find((g) => g.name === 'Sundry Debtors') ||
              list[0];
            if (preferred) {
              const isCreditor = preferred.nature === 'liabilities' || preferred.nature === 'income';
              setForm((f) => ({
                ...f,
                groupId: f.groupId || preferred._id,
                openingType: isCreditor ? 'Cr' : 'Dr',
                maintainBillByBill: ['Sundry Debtors', 'Sundry Creditors'].includes(preferred.name),
              }));
            }
          })
          .catch(() => {});
      }
    }
  }, [open, entityType, initialName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    setCustomComp(company);
  }, [company]);

  if (!open) return null;

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  async function saveNewCategory() {
    if (!newCatLabel.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const r = await request('/company/categories', 'POST', { label: newCatLabel.trim() });
      if (r?.company) {
        setCustomComp(r.company);
        window.dispatchEvent(new CustomEvent('sp-company-updated', { detail: r.company }));
      }
      if (r?.category?.key) set('category', r.category.key);
      setNewCatLabel('');
      setAddingCat(false);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveNewUnit() {
    if (!newUnitName.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const r = await request('/company/units', 'POST', { unit: newUnitName.trim().toLowerCase() });
      if (r?.company) {
        setCustomComp(r.company);
        window.dispatchEvent(new CustomEvent('sp-company-updated', { detail: r.company }));
      }
      if (r?.unit) set('unit', r.unit);
      setNewUnitName('');
      setAddingUnit(false);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setErr('');
    try {
      let doc = null;
      if (isPartyOrLedger) {
        doc = await request('/finance/ledgers', 'POST', {
          name: form.name.trim(),
          groupId: form.groupId,
          openingBalance: Number(form.openingBalance || 0),
          openingType: form.openingType,
          gstin: (form.gstin || '').trim(),
          state: (form.state || '').trim(),
          address: (form.address || '').trim(),
          email: (form.email || '').trim(),
          phone: (form.phone || '').trim(),
          maintainBillByBill: Boolean(form.maintainBillByBill),
          gstRegistrationType: form.gstin ? 'Regular' : 'Unregistered',
        });
      } else if (entityType === 'customer') {
        doc = await request('/customers', 'POST', {
          name: form.name.trim(),
          customerCode: (form.code || makeCode(form.name, 'CUST')).trim(),
          email: (form.email || '').trim(),
          phone: (form.phone || '').trim(),
          gstin: (form.gstin || '').trim(),
          state: (form.state || '').trim(),
          address: (form.address || '').trim(),
        });
      } else if (entityType === 'supplier') {
        doc = await request('/suppliers', 'POST', {
          name: form.name.trim(),
          email: (form.email || '').trim(),
          phone: (form.phone || '').trim(),
          gstin: (form.gstin || '').trim(),
          state: (form.state || '').trim(),
          address: (form.address || '').trim(),
        });
      } else if (entityType === 'product') {
        doc = await request('/products', 'POST', {
          name: form.name.trim(),
          sku: (form.code || makeCode(form.name, 'SKU')).trim().toUpperCase(),
          category: form.category || 'manufactured',
          unit: form.unit || 'pcs',
          reorderPoint: Number(form.reorderPoint || 0),
          description: (form.description || '').trim(),
        });
      } else if (entityType === 'warehouse') {
        doc = await request('/warehouses', 'POST', {
          name: form.name.trim(),
          code: (form.code || makeCode(form.name, 'WH')).trim().toUpperCase(),
          location: (form.location || '').trim(),
        });
      } else if (entityType === 'machine') {
        doc = await request('/machines', 'POST', {
          name: form.name.trim(),
          code: (form.code || makeCode(form.name, 'MCH')).trim(),
          location: (form.location || '').trim(),
        });
      } else if (entityType === 'operator') {
        doc = await request('/operators', 'POST', {
          name: form.name.trim(),
          employeeCode: (form.code || makeCode(form.name, 'OP')).trim(),
        });
      } else if (entityType === 'tool') {
        doc = await request('/toolitems', 'POST', {
          code: (form.code || makeCode(form.name, 'TL')).trim(),
          name: form.name.trim(),
          category: form.category || 'insert',
          manufacturer: (form.manufacturer || '').trim(),
          diameter: form.diameter !== '' ? Number(form.diameter) : undefined,
          unit: form.unit || 'pcs',
          reorderPoint: Number(form.reorderPoint || 5),
        });
      } else if (entityType === 'employee') {
        doc = await request('/hr/employees', 'POST', {
          employeeCode: (form.code || makeCode(form.name, 'EMP')).trim(),
          name: form.name.trim(),
          department: form.department || 'Production',
          designation: form.designation || 'Operator',
          dateOfJoining: form.dateOfJoining || new Date().toISOString().slice(0, 10),
          email: (form.email || '').trim(),
          phone: (form.phone || '').trim(),
          salaryStructure: {
            basic: Number(form.basic || 0),
            hra: Number(form.hra || 0),
          },
        });
      }

      if (doc) {
        window.dispatchEvent(new CustomEvent('sp-entity-created', { detail: { entityType, doc } }));
        onCreated?.(doc);
        onClose();
      }
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="sp-qc-backdrop" role="dialog" aria-modal="true" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="panel sp-qc-modal" onSubmit={submit}>
        <div className="section-heading" style={{ marginBottom: 12 }}>
          <div>
            <span className="eyebrow">INLINE MASTER CREATION</span>
            <h3 style={{ margin: '2px 0 0' }}>{TITLES[entityType] || 'Create Master (Alt+C)'}</h3>
          </div>
          <button type="button" className="small" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        {err && <div className="error banner" style={{ marginBottom: 12 }}>{err}</div>}

        <div className="form-grid">
          <label>
            {isPartyOrLedger ? 'Party / Ledger Name *' : 'Name *'}
            <input
              autoFocus
              required
              value={form.name || ''}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Enter full name"
            />
          </label>

          {isPartyOrLedger && (
            <>
              <label>
                Under Group *
                <select
                  required
                  value={form.groupId || ''}
                  onChange={(e) => {
                    const g = groups.find((x) => x._id === e.target.value);
                    setForm((p) => ({
                      ...p,
                      groupId: e.target.value,
                      openingType: g && ['liabilities', 'income'].includes(g.nature) ? 'Cr' : 'Dr',
                      maintainBillByBill: g ? ['Sundry Debtors', 'Sundry Creditors'].includes(g.name) : p.maintainBillByBill,
                    }));
                  }}
                >
                  <option value="">Select Tally group</option>
                  {groups.map((g) => (
                    <option key={g._id} value={g._id}>
                      {g.name} ({g.nature})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                GSTIN (if applicable)
                <input value={form.gstin || ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} placeholder="24AAAAA0000A1Z5" />
              </label>
              <label>
                State / Place of Supply
                <input value={form.state || ''} onChange={(e) => set('state', e.target.value)} placeholder="Gujarat" />
              </label>
              <label>
                Phone (syncs Customer/Supplier)
                <input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} placeholder="Phone" />
              </label>
              <label>
                Email (syncs Customer/Supplier)
                <input type="email" value={form.email || ''} onChange={(e) => set('email', e.target.value)} placeholder="email@company.com" />
              </label>
              <label>
                Opening Balance (₹)
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type="number" min="0" step="0.01" value={form.openingBalance ?? 0} onChange={(e) => set('openingBalance', e.target.value)} />
                  <select style={{ width: 78 }} value={form.openingType || 'Dr'} onChange={(e) => set('openingType', e.target.value)}>
                    <option value="Dr">Dr</option>
                    <option value="Cr">Cr</option>
                  </select>
                </div>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end' }}>
                <input
                  type="checkbox"
                  style={{ width: 18, minHeight: 18 }}
                  checked={Boolean(form.maintainBillByBill)}
                  onChange={(e) => set('maintainBillByBill', e.target.checked)}
                />
                Bill-by-bill tracking
              </label>
            </>
          )}

          {entityType === 'customer' && (
            <>
              <label>
                Customer Code *
                <input required value={form.code || ''} onChange={(e) => set('code', e.target.value)} placeholder="CUST-001" />
              </label>
              <label>
                GSTIN
                <input value={form.gstin || ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} placeholder="24AAAAA0000A1Z5" />
              </label>
              <label>
                State
                <input value={form.state || ''} onChange={(e) => set('state', e.target.value)} placeholder="Gujarat" />
              </label>
              <label>
                Email
                <input type="email" value={form.email || ''} onChange={(e) => set('email', e.target.value)} />
              </label>
              <label>
                Phone
                <input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} />
              </label>
            </>
          )}

          {entityType === 'supplier' && (
            <>
              <label>
                GSTIN
                <input value={form.gstin || ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} placeholder="24AAAAA0000A1Z5" />
              </label>
              <label>
                State
                <input value={form.state || ''} onChange={(e) => set('state', e.target.value)} placeholder="Gujarat" />
              </label>
              <label>
                Email
                <input type="email" value={form.email || ''} onChange={(e) => set('email', e.target.value)} />
              </label>
              <label>
                Phone
                <input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} />
              </label>
            </>
          )}

          {entityType === 'product' && (
            <>
              <label>
                SKU / Part Code *
                <input required value={form.code || ''} onChange={(e) => set('code', e.target.value.toUpperCase())} />
              </label>
              <label>
                Item Category
                <div style={{ display: 'flex', gap: 6 }}>
                  <select style={{ flex: 1 }} value={form.category || 'manufactured'} onChange={(e) => set('category', e.target.value)}>
                    {Object.entries(getCategoryMap(customComp)).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <button type="button" className="small" onClick={() => setAddingCat((v) => !v)} title="Create new item category">+ New</button>
                </div>
                {addingCat && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <input value={newCatLabel} onChange={(e) => setNewCatLabel(e.target.value)} placeholder="e.g. Forgings / Fasteners" />
                    <button type="button" className="small" disabled={busy || !newCatLabel.trim()} onClick={saveNewCategory}>Add</button>
                  </div>
                )}
              </label>
              <label>
                Stock Unit
                <div style={{ display: 'flex', gap: 6 }}>
                  <select style={{ flex: 1 }} value={form.unit || 'pcs'} onChange={(e) => set('unit', e.target.value)}>
                    {getStockUnits(customComp, [form.unit]).map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                  <button type="button" className="small" onClick={() => setAddingUnit((v) => !v)} title="Create new stock unit">+ New</button>
                </div>
                {addingUnit && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <input value={newUnitName} onChange={(e) => setNewUnitName(e.target.value)} placeholder="e.g. sheet, coil, pair" />
                    <button type="button" className="small" disabled={busy || !newUnitName.trim()} onClick={saveNewUnit}>Add</button>
                  </div>
                )}
              </label>
              <label>
                Reorder Point
                <input type="number" min="0" value={form.reorderPoint ?? 10} onChange={(e) => set('reorderPoint', e.target.value)} />
              </label>
              <label>
                Specification / Description
                <input value={form.description || ''} onChange={(e) => set('description', e.target.value)} />
              </label>
            </>
          )}

          {(entityType === 'warehouse' || entityType === 'machine') && (
            <>
              <label>
                Code *
                <input required value={form.code || ''} onChange={(e) => set('code', e.target.value)} />
              </label>
              <label>
                Location
                <input value={form.location || ''} onChange={(e) => set('location', e.target.value)} />
              </label>
            </>
          )}

          {entityType === 'operator' && (
            <label>
              Employee Code *
              <input required value={form.code || ''} onChange={(e) => set('code', e.target.value)} />
            </label>
          )}

          {entityType === 'tool' && (
            <>
              <label>
                Internal Tool Code *
                <input required value={form.code || ''} onChange={(e) => set('code', e.target.value)} />
              </label>
              <label>
                Category
                <select value={form.category || 'insert'} onChange={(e) => set('category', e.target.value)}>
                  {['insert', 'endmill', 'drill', 'chamfer', 'special', 'other'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Manufacturer
                <input value={form.manufacturer || ''} onChange={(e) => set('manufacturer', e.target.value)} />
              </label>
              <label>
                Diameter (mm)
                <input type="number" min="0" step="any" value={form.diameter || ''} onChange={(e) => set('diameter', e.target.value)} />
              </label>
              <label>
                Reorder Point
                <input type="number" min="0" value={form.reorderPoint ?? 5} onChange={(e) => set('reorderPoint', e.target.value)} />
              </label>
            </>
          )}

          {entityType === 'employee' && (
            <>
              <label>
                Employee Code *
                <input required value={form.code || ''} onChange={(e) => set('code', e.target.value)} />
              </label>
              <label>
                Department
                <input value={form.department || ''} onChange={(e) => set('department', e.target.value)} />
              </label>
              <label>
                Designation
                <input value={form.designation || ''} onChange={(e) => set('designation', e.target.value)} />
              </label>
              <label>
                Date of Joining
                <input type="date" value={form.dateOfJoining || ''} onChange={(e) => set('dateOfJoining', e.target.value)} />
              </label>
              <label>
                Basic Pay (₹)
                <input type="number" min="0" value={form.basic ?? 0} onChange={(e) => set('basic', e.target.value)} />
              </label>
              <label>
                Email / Phone
                <input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} placeholder="Mobile number" />
              </label>
            </>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
          <button type="button" className="small" onClick={onClose}>Cancel (Esc)</button>
          <button type="submit" className="primary" disabled={busy}>
            <Plus size={15} /> {busy ? 'Creating…' : 'Create & Select'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
