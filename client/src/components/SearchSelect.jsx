import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.js';
import QuickCreateModal from './QuickCreateModal.jsx';

const CREATE_MAP = {
  productId: 'product',
  materialProductId: 'product',
  supplierId: 'supplier',
  customerId: 'customer',
  warehouseId: 'warehouse',
  fromWarehouseId: 'warehouse',
  toWarehouseId: 'warehouse',
  machineId: 'machine',
  operatorId: 'operator',
  toolId: 'tool',
  employeeId: 'employee',
  issuedTo: 'employee',
  partyLedgerId: 'party',
  accountLedgerId: 'ledger',
  ledgerId: 'ledger',
};

const CREATE_LABELS = {
  party: 'Party / Customer / Supplier',
  ledger: 'Ledger',
  customer: 'Customer',
  supplier: 'Supplier',
  product: 'Product / Item',
  warehouse: 'Warehouse',
  machine: 'Machine',
  operator: 'Operator',
  employee: 'Employee',
  tool: 'Tool',
};

export default function SearchSelect({
  children,
  lookup,
  request,
  createType,
  createLabel,
  createDefaults,
  allowCreate = true,
  onQuickCreated,
  ...props
}) {
  const fetchFn = request || apiRequest;
  const options = React.Children.toArray(children).flatMap((x) =>
    x.type === React.Fragment ? React.Children.toArray(x.props.children) : [x],
  );
  const label = (x) => React.Children.toArray(x.props.children).join('');
  const val = (x) => String(x.props.value ?? label(x));
  const lookupPaths = {
    productId: 'products',
    materialProductId: 'products',
    supplierId: 'suppliers',
    customerId: 'customers',
    warehouseId: 'warehouses',
    fromWarehouseId: 'warehouses',
    toWarehouseId: 'warehouses',
    machineId: 'machines',
    operatorId: 'operators',
    jobWorkOrderId: 'jobworkorders',
    requisitionId: 'materialrequisitions?open=1',
  };
  const path = lookup === false ? null : lookup || lookupPaths[props.name];
  const resolvedCreateType = allowCreate === false ? null : createType || CREATE_MAP[props.name] || null;
  const resolvedCreateLabel = createLabel || (resolvedCreateType ? CREATE_LABELS[resolvedCreateType] : 'Record');

  const [chosen, setChosen] = useState(String(props.defaultValue ?? (options[0] ? val(options[0]) : '')));
  const [cached, setCached] = useState(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [qcOpen, setQcOpen] = useState(false);
  const [qcInitialName, setQcInitialName] = useState('');
  const [remote, setRemote] = useState([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const input = React.useRef(null);
  const root = React.useRef(null);
  const uid = React.useId();
  const active = String(props.value ?? chosen);

  const extra = remote
    .filter((x) => !options.some((o) => val(o) === String(x._id)))
    .map((x) => (
      <option key={x._id} value={x._id}>
        {[x.sku, x.name || x.number || x.orderNumber || x.poNumber || x.grnNumber || x.dispatchNumber || x.code].filter(Boolean).join(' · ') || x.employeeCode || x.groupId?.name || 'Item'}
        {x.quantity != null && path?.startsWith('materialrequisitions')
          ? ' · ' + (x.quantity - (x.issuedQuantity || 0)) + ' remaining'
          : ''}
      </option>
    ));

  // If lookup includes a filter (e.g. products?category=manufactured), trust server results when open
  const hasFilterQuery = Boolean(path && path.includes('category='));
  const filteredLocal = hasFilterQuery
    ? options.filter((x) => !val(x))
    : options.filter((x) => !val(x) || label(x).toLowerCase().includes(query.toLowerCase()));
  const all = [...options, ...extra];
  const selected = all.find((x) => val(x) === active) || (cached && val(cached) === active ? cached : null);
  const shown = [...filteredLocal, ...extra];

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const reset = () => {
      setChosen(String(props.defaultValue ?? (options[0] ? val(options[0]) : '')));
      setCached(null);
      setQuery('');
      setOpen(false);
    };
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, []);

  useEffect(() => {
    setFailed(false);
    setHighlight(0);
    if (!path || !open || props.disabled) {
      setSearching(false);
      return;
    }
    let live = true;
    const qTrim = query.trim();
    const isProduct = path === 'products' || path.startsWith('products?');
    const baseEndpoint = isProduct ? path.replace(/^products/, 'products/lookup') : path;
    const sep = baseEndpoint.includes('?') ? '&' : '?';
    const limitParam = isProduct && !qTrim ? '&limit=100' : isProduct ? '&limit=60' : '';
    const delay = qTrim ? 160 : 0;
    setSearching(true);
    const timer = setTimeout(() => {
      fetchFn('/' + baseEndpoint + sep + 'q=' + encodeURIComponent(qTrim) + limitParam)
        .then((r) => {
          if (live) setRemote(r.items || []);
        })
        .catch(() => {
          if (live) setFailed(true);
        })
        .finally(() => {
          if (live) setSearching(false);
        });
    }, delay);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, query, open, props.disabled]);

  const searchable = !!path || !!resolvedCreateType || options.length > 6 || options.some((x) => /^[a-f0-9]{24}$/i.test(val(x)));
  if (!searchable) return <select {...props}>{children}</select>;

  function choose(x) {
    input.current?.setCustomValidity('');
    const value = val(x);
    setChosen(value);
    setCached(x);
    setOpen(false);
    setQuery('');
    props.onChange?.({ target: { value, name: props.name }, currentTarget: { value, name: props.name } });
  }

  function openQuickCreate() {
    if (!resolvedCreateType || props.disabled) return;
    setQcInitialName(query.trim());
    setOpen(false);
    setQcOpen(true);
  }

  function handleCreated(doc) {
    const textLabel = [doc.name || doc.code, doc.sku || doc.employeeCode || doc.customerCode || doc.groupId?.name]
      .filter(Boolean)
      .join(' · ');
    const synthetic = <option key={doc._id} value={doc._id}>{textLabel || doc.name}</option>;
    setRemote((prev) => [doc, ...prev.filter((p) => String(p._id) !== String(doc._id))]);
    choose(synthetic);
    onQuickCreated?.(doc);
    setTimeout(() => input.current?.focus(), 40);
  }

  return (
    <div
      ref={root}
      className="sp-combo"
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget)) {
          setOpen(false);
          setQuery('');
        }
      }}
    >
      <input type="hidden" name={props.name} value={active} disabled={props.disabled} />
      <input
        ref={input}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={uid}
        aria-activedescendant={open && shown[highlight] ? uid + '-' + highlight : undefined}
        aria-label={props['aria-label'] || 'Search and select'}
        autoComplete="off"
        disabled={props.disabled}
        required={props.required && !active}
        onInvalid={(e) => {
          if (!active) e.target.setCustomValidity('Select an option from the list');
        }}
        value={open ? query : selected && active ? label(selected) : ''}
        placeholder={
          selected && active
            ? label(selected)
            : resolvedCreateType
              ? `Search or Alt+C to create ${resolvedCreateLabel.toLowerCase()}…`
              : 'Type to search or select…'
        }
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
        onChange={(e) => {
          e.target.setCustomValidity(props.required && !active ? 'Select an option from the list' : '');
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (resolvedCreateType && e.altKey && (e.key === 'c' || e.key === 'C' || e.code === 'KeyC')) {
            e.preventDefault();
            e.stopPropagation();
            openQuickCreate();
            return;
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setHighlight((i) => Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
          } else if (e.key === 'Enter' && open) {
            e.preventDefault();
            if (shown[highlight]) choose(shown[highlight]);
            else if (resolvedCreateType && query.trim()) openQuickCreate();
          } else if (e.key === 'Escape') {
            setOpen(false);
            setQuery('');
          }
        }}
      />
      <button
        type="button"
        className="sp-combo-arrow"
        aria-label="Toggle options"
        disabled={props.disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) setOpen(false);
          else {
            input.current?.focus();
            setOpen(true);
          }
        }}
      >
        ⌄
      </button>
      {open && (
        <div id={uid} role="listbox" className="sp-combo-list">
          {shown.map((x, i) => (
            <button
              type="button"
              role="option"
              aria-selected={val(x) === active}
              id={uid + '-' + i}
              key={val(x) + '-' + i}
              className={i === highlight ? 'highlight' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(x)}
            >
              {label(x)}
            </button>
          ))}
          {searching && <small style={{ display: 'block', padding: '6px 10px', opacity: 0.7 }}>Searching…</small>}
          {!searching && !shown.length && <small>No matching options</small>}
          {failed && <small>Search unavailable. Try again.</small>}
          {resolvedCreateType && !props.disabled && (
            <button
              type="button"
              className="sp-combo-create"
              onMouseDown={(e) => e.preventDefault()}
              onClick={openQuickCreate}
            >
              <span>
                + Create {query.trim() ? `"${query.trim()}"` : `New ${resolvedCreateLabel}`}
              </span>
              <kbd>Alt+C</kbd>
            </button>
          )}
        </div>
      )}
      {resolvedCreateType && (
        <QuickCreateModal
          open={qcOpen}
          entityType={resolvedCreateType}
          initialName={qcInitialName}
          defaults={createDefaults}
          request={fetchFn}
          onClose={() => setQcOpen(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
}
