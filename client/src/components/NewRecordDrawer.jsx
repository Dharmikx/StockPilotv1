import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';

/**
 * Reusable "+ New" button + slide-over right-hand Side Drawer.
 * Keeps existing forms 100% intact (all refs, inputs, SearchSelect, Alt+C, validation, and API handlers)
 * while letting every ERP module show its live data table FIRST.
 */
export default function NewRecordDrawer({
  label = 'New',
  title = 'Create new record',
  subtitle = '',
  open: controlledOpen,
  onOpenChange,
  closeSignal = 0,
  hideTrigger = false,
  children,
}) {
  const [innerOpen, setInnerOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : innerOpen;

  const setOpen = (next) => {
    if (!isControlled) setInnerOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (closeSignal > 0 && open) {
      setOpen(false);
    }
  }, [closeSignal]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          className="primary sp-new-btn"
          onClick={() => setOpen(true)}
        >
          <Plus size={15} /> {label}
        </button>
      )}

      {open && (
        <div
          className="sp-drawer-backdrop"
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <aside
            className="sp-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="sp-drawer-head">
              <div>
                <h3>{title}</h3>
                {subtitle && <small className="muted">{subtitle}</small>}
              </div>
              <button
                type="button"
                className="sp-drawer-close"
                onClick={() => setOpen(false)}
                aria-label="Close drawer"
              >
                <X size={18} />
              </button>
            </header>
            <div className="sp-drawer-body">
              {typeof children === 'function' ? children({ close: () => setOpen(false) }) : children}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
