import React, { useEffect, useState } from 'react';

export default function SearchSelect({ children, lookup, request, ...props }) {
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
  const [chosen, setChosen] = useState(String(props.defaultValue ?? (options[0] ? val(options[0]) : '')));
  const [cached, setCached] = useState(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState([]);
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
        {[x.name || x.number || x.orderNumber || x.code, x.sku || x.employeeCode].filter(Boolean).join(' · ')}
        {x.quantity != null && path?.startsWith('materialrequisitions')
          ? ' · ' + (x.quantity - (x.issuedQuantity || 0)) + ' remaining'
          : ''}
      </option>
    ));

  const all = [...options, ...extra];
  const selected = all.find((x) => val(x) === active) || (cached && val(cached) === active ? cached : null);
  const shown = [...options.filter((x) => !val(x) || label(x).toLowerCase().includes(query.toLowerCase())), ...extra];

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
    setRemote([]);
    setFailed(false);
    setHighlight(0);
    if (!path || !open || props.disabled || !request) return;
    let live = true;
    const timer = setTimeout(() => {
      request('/' + path + (path.includes('?') ? '&' : '?') + 'q=' + encodeURIComponent(query.trim()))
        .then((r) => {
          if (live) setRemote(r.items || []);
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, query, open, props.disabled]);

  const searchable = !!path || options.length > 6 || options.some((x) => /^[a-f0-9]{24}$/i.test(val(x)));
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
        placeholder={selected && active ? label(selected) : 'Type to search or select…'}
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
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setHighlight((i) => Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
          } else if (e.key === 'Enter' && open) {
            e.preventDefault();
            if (shown[highlight]) choose(shown[highlight]);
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
          {!shown.length && <small>No matching options</small>}
          {failed && <small>Search unavailable. Try again.</small>}
        </div>
      )}
    </div>
  );
}
