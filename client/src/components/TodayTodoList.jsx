import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, ArrowUpRight, Plus, Trash2, ListTodo } from 'lucide-react';

const todayKey = () => new Date().toISOString().slice(0, 10);

export default function TodayTodoList({ user, erp, lowStock = [], unreadCount = 0, onJump }) {
  const storageDone = `sp_todo_done_${user?.id || 'u'}_${todayKey()}`;
  const storageCustom = `sp_todo_custom_${user?.id || 'u'}_${todayKey()}`;

  const [doneMap, setDoneMap] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageDone) || '{}'); } catch { return {}; }
  });
  const [custom, setCustom] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageCustom) || '[]'); } catch { return []; }
  });
  const [newTask, setNewTask] = useState('');

  useEffect(() => {
    try { localStorage.setItem(storageDone, JSON.stringify(doneMap)); } catch {}
  }, [doneMap, storageDone]);

  useEffect(() => {
    try { localStorage.setItem(storageCustom, JSON.stringify(custom)); } catch {}
  }, [custom, storageCustom]);

  // Build real, role-scoped live tasks from ERP numbers (zero fake tasks!)
  const liveTasks = useMemo(() => {
    const list = [];
    const sections = erp?.sections || [];
    const hr = erp?.hr;
    const prod = erp?.production;
    const tool = erp?.toolroom;
    const orders = erp?.pendingOrders;

    if (sections.includes('hr') && hr?.unmarkedToday > 0) {
      list.push({
        id: 'hr_att',
        title: `Mark attendance for ${hr.unmarkedToday} unmarked staff`,
        meta: 'HR & Admin',
        tone: 'warn',
        page: 'HR & Admin',
        subTab: 'attendance',
      });
    }
    if (sections.includes('production') && prod?.qualitySummary?.pendingLotQC > 0) {
      list.push({
        id: 'qc_lots',
        title: `Complete incoming QC for ${prod.qualitySummary.pendingLotQC} material lot(s)`,
        meta: 'Quality',
        tone: 'bad',
        page: 'Material Lots',
      });
    }
    if (sections.includes('production') && prod?.qualitySummary?.pendingApprovals > 0) {
      list.push({
        id: 'qc_approvals',
        title: `Approve ${prod.qualitySummary.pendingApprovals} inspection report(s)`,
        meta: 'Quality',
        tone: 'warn',
        page: 'Inspections',
      });
    }
    if (sections.includes('production') && prod?.onMachine > 0) {
      list.push({
        id: 'prod_wip',
        title: `Track / transfer ${prod.onMachine} pcs currently on machine`,
        meta: 'Production',
        tone: 'blue',
        page: prod.setupMode ? 'Setup Operations' : 'Production Records',
      });
    }
    if (sections.includes('toolroom') && tool?.belowReorderCount > 0) {
      list.push({
        id: 'tool_reorder',
        title: `Reorder ${tool.belowReorderCount} critical/low tool(s)`,
        meta: 'Toolroom',
        tone: 'bad',
        page: 'Toolroom',
      });
    }
    if (sections.includes('pendingOrders') && (orders?.salesPendingCount > 0 || orders?.jobWorkPendingCount > 0)) {
      const total = (orders.salesPendingCount || 0) + (orders.jobWorkPendingCount || 0);
      list.push({
        id: 'orders_due',
        title: `Follow up ${total} open order(s) (${orders.totalPendingQty} pcs pending)`,
        meta: 'Sales & Dispatch',
        tone: 'warn',
        page: 'Sales Orders',
      });
    }
    if (lowStock.length > 0 && (['owner', 'admin'].includes(user?.role) || user?.role?.startsWith('store'))) {
      list.push({
        id: 'store_low',
        title: `Review ${lowStock.length} low-stock item(s) in store`,
        meta: 'Inventory',
        tone: 'bad',
        page: 'Inventory',
      });
    }
    if (unreadCount > 0) {
      list.push({
        id: 'inbox_unread',
        title: `Check ${unreadCount} unread workflow alert(s)`,
        meta: 'Notifications',
        tone: 'blue',
      });
    }
    return list;
  }, [erp, lowStock, unreadCount, user?.role]);

  const allItems = [...liveTasks, ...custom.map((c) => ({ ...c, isCustom: true }))];
  const doneCount = allItems.filter((t) => doneMap[t.id]).length;

  function addPersonal(e) {
    e.preventDefault();
    const text = newTask.trim();
    if (!text) return;
    setCustom((prev) => [...prev, { id: `c-${Date.now()}`, title: text, meta: 'Personal', tone: 'blue' }]);
    setNewTask('');
  }

  return (
    <section className="sp-paper sp-todo-card">
      <div className="sp-ch">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ListTodo size={18} color="var(--sp-blue)" />
          <div>
            <h2>Today&apos;s To-Do</h2>
            <small className="muted">{doneCount} of {allItems.length} done · {todayKey()}</small>
          </div>
        </div>
        <span className="sp-stamp" style={{ color: doneCount === allItems.length && allItems.length > 0 ? 'var(--sp-ok)' : 'var(--sp-blue)' }}>
          {allItems.length === 0 ? 'All clear' : `${allItems.length - doneCount} left`}
        </span>
      </div>

      <div className="sp-todo-list">
        {allItems.length === 0 ? (
          <p className="muted" style={{ margin: '8px 0' }}>Nothing urgent pending from live ERP data right now. Add a personal reminder below!</p>
        ) : (
          allItems.map((t) => {
            const done = Boolean(doneMap[t.id]);
            return (
              <div key={t.id} className={`sp-todo-row${done ? ' is-done' : ''}`}>
                <button
                  type="button"
                  className="sp-todo-check"
                  aria-label={done ? 'Mark incomplete' : 'Mark complete'}
                  onClick={() => setDoneMap((m) => ({ ...m, [t.id]: !m[t.id] }))}
                >
                  {done ? <CheckCircle2 size={18} color="var(--sp-ok)" /> : <Circle size={18} color="var(--sp-mute)" />}
                </button>
                <div className="sp-todo-text">
                  <strong>{t.title}</strong>
                  <small className={`sp-todo-tag tone-${t.tone || 'blue'}`}>{t.meta}</small>
                </div>
                {t.page && (
                  <button
                    type="button"
                    className="small"
                    style={{ padding: '4px 8px', fontSize: 11.5 }}
                    onClick={() => onJump(t.page, t.subTab)}
                  >
                    Open <ArrowUpRight size={12} />
                  </button>
                )}
                {t.isCustom && (
                  <button
                    type="button"
                    className="small"
                    style={{ padding: '4px 7px', color: 'var(--sp-bad)' }}
                    aria-label="Remove task"
                    onClick={() => setCustom((prev) => prev.filter((x) => x.id !== t.id))}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={addPersonal} className="sp-todo-add">
        <input
          value={newTask}
          onChange={(e) => setNewTask(e.target.value)}
          placeholder="Add a personal task for today…"
          aria-label="Add a personal task"
        />
        <button type="submit" className="primary" disabled={!newTask.trim()} style={{ padding: '0 12px', minHeight: 38 }}>
          <Plus size={15} />
        </button>
      </form>
    </section>
  );
}
