/* =====================================================================
   Khalo — Staff Floor Map & One-Tap Accept-to-Kitchen Controller
   ===================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const { esc, money, api, toast, stationName } = window.Khalo;

  let tables = [];
  let orders = [];
  let requests = [];

  try {
    const me = await api('/api/auth/me');
    if (!['staff', 'admin'].includes(me.user.role)) {
      window.location.href = '/login?next=/staff';
      return;
    }
    document.getElementById('staffUserChip').textContent = `${me.user.name} (${me.user.role})`;
  } catch {
    window.location.href = '/login?next=/staff';
    return;
  }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  });

  function playAlertBeep(freq = 720) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => osc.stop(), 180);
    } catch {}
  }

  async function loadFloor() {
    const data = await api('/api/staff/floor');
    tables = data.tables || [];
    orders = data.orders || [];
    requests = data.requests || [];
    renderAll();
  }

  function renderAll() {
    renderFloor();
    renderHelp();
    renderOrders();
  }

  function statusLabel(s) {
    return (
      {
        available: 'Free',
        occupied: 'Seated',
        order_pending: 'New Order!',
        preparing: 'In Kitchen',
        ready: 'Ready!',
        bill_requested: 'Cash Bill',
        help_requested: 'Help Alert!',
      }[s] || s
    );
  }

  function renderFloor() {
    const container = document.getElementById('floorZones');
    const sections = ['Indoor AC', 'Courtyard', 'Rooftop'];
    const html = sections
      .map((sec) => {
        const list = tables.filter((t) => t.section === sec);
        if (!list.length) return '';
        return `
          <div class="zone-block">
            <h3 class="zone-title">${esc(sec)} (${list.length})</h3>
            <div class="floor-grid">
              ${list
                .map((t) => {
                  const tblOrders = orders.filter((o) => o.table_code === t.table_code && o.status !== 'cancelled' && o.status !== 'paid');
                  return `
                  <button class="table-node st-${esc(t.status)}" data-table-action="${esc(t.table_code)}" title="Click to toggle Free/Occupied">
                    <strong>${esc(t.table_code)}</strong>
                    <small>${esc(t.label)} · ${t.capacity} seats</small>
                    ${tblOrders.length ? `<small style="font-weight:700;color:#1c1510">${tblOrders.length} active order${tblOrders.length > 1 ? 's' : ''}</small>` : ''}
                    <span class="t-status">${esc(statusLabel(t.status))}</span>
                  </button>`;
                })
                .join('')}
            </div>
          </div>`;
      })
      .join('');
    container.innerHTML = html || '<p style="color:var(--text-muted)">No tables configured.</p>';

    container.querySelectorAll('[data-table-action]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const code = btn.dataset.tableAction;
        const tbl = tables.find((t) => t.table_code === code);
        if (!tbl) return;
        const next = tbl.status === 'available' ? 'occupied' : 'available';
        try {
          await api(`/api/staff/tables/${encodeURIComponent(code)}/status`, {
            method: 'PATCH',
            body: { status: next },
          });
          tbl.status = next;
          renderFloor();
          toast(`${code} marked ${statusLabel(next)}`, 'info');
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
  }

  function renderHelp() {
    document.getElementById('helpCount').textContent = requests.length;
    const box = document.getElementById('helpQueue');
    if (!requests.length) {
      box.innerHTML = '<p style="color:var(--text-muted);font-size:0.86rem;margin:0">No open waiter calls.</p>';
      return;
    }
    const reasonText = {
      water: '💧 Drinking Water',
      cutlery: '🍴 Cutlery & Tissue',
      bill: '🧾 Bring Bill',
      allergy_help: '⚠ Allergy Question',
      assistance: '👋 Assistance',
    };
    box.innerHTML = requests
      .map(
        (r) => `
      <div class="alert-card">
        <div>
          <strong class="mono">${esc(r.table_code)}</strong> · ${reasonText[r.reason] || esc(r.reason)}
          ${r.message ? `<div style="font-size:0.78rem;color:#7f1d1d">"${esc(r.message)}"</div>` : ''}
        </div>
        <button class="btn btn-success btn-sm" data-resolve="${r.id}">Done</button>
      </div>`
      )
      .join('');
    box.querySelectorAll('[data-resolve]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api(`/api/staff/requests/${b.dataset.resolve}/resolve`, { method: 'POST' });
          requests = requests.filter((x) => x.id !== Number(b.dataset.resolve));
          renderAll();
          toast('Help request resolved', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
  }

  function renderOrders() {
    const visible = orders.filter((o) => !['paid', 'cancelled'].includes(o.status));
    document.getElementById('orderCount').textContent = visible.length;
    const box = document.getElementById('ordersQueue');
    if (!visible.length) {
      box.innerHTML = '<p style="color:var(--text-muted);font-size:0.86rem;margin:0">No active orders right now.</p>';
      return;
    }

    box.innerHTML = visible
      .map(
        (o) => `
      <article class="staff-order-card ${esc(o.status)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.45rem">
          <div>
            <strong class="mono">${esc(o.table_code)}</strong> · <span class="mono" style="font-size:0.82rem">${esc(o.order_code)}</span>
          </div>
          <span class="chip ${o.status === 'pending' ? 'chip-saffron' : o.status === 'ready' ? 'chip-green' : 'chip-amber'}">${esc(o.status.toUpperCase())}</span>
        </div>
        ${o.allergy_note ? `<div style="background:#fef2f2;color:#991b1b;padding:0.35rem 0.55rem;border-radius:8px;font-size:0.78rem;font-weight:700;margin-bottom:0.45rem">⚠ ALLERGY: ${esc(o.allergy_note)}</div>` : ''}
        <div style="font-size:0.84rem;margin-bottom:0.5rem">
          ${o.items.map((it) => `<div><strong>${it.quantity}×</strong> ${esc(it.item_name)} <small style="color:var(--text-muted)">(${esc(stationName(it.station))})</small></div>`).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.45rem;flex-wrap:wrap">
          <strong>${money(o.total_amount)} ${o.payment_status === 'cash_requested' ? '· CASH' : ''}</strong>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap">
            ${
              o.status === 'pending'
                ? `<button class="btn btn-primary btn-sm" data-accept="${o.id}">✓ Accept &amp; Send to Kitchen</button>
                   <button class="btn btn-ghost btn-sm" data-cancel="${o.id}">Cancel</button>`
                : ''
            }
            ${o.status === 'ready' ? `<button class="btn btn-success btn-sm" data-served="${o.id}">Mark Served</button>` : ''}
            ${o.payment_status === 'cash_requested' ? `<button class="btn btn-dark btn-sm" data-cash="${o.id}">Confirm Cash Paid</button>` : ''}
          </div>
        </div>
      </article>`
      )
      .join('');

    box.querySelectorAll('[data-accept]').forEach((b) =>
      b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const res = await api(`/api/staff/orders/${b.dataset.accept}/accept`, { method: 'POST' });
          toast(res.message || 'Sent to kitchen!', 'success');
          await loadFloor();
        } catch (err) {
          toast(err.message, 'error');
          b.disabled = false;
        }
      })
    );
    box.querySelectorAll('[data-cancel]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Cancel this order?')) return;
        try {
          await api(`/api/staff/orders/${b.dataset.cancel}/cancel`, { method: 'POST' });
          toast('Order cancelled', 'info');
          await loadFloor();
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
    box.querySelectorAll('[data-served]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api(`/api/staff/orders/${b.dataset.served}/served`, { method: 'POST' });
          toast('Order marked served!', 'success');
          await loadFloor();
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
    box.querySelectorAll('[data-cash]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api(`/api/staff/orders/${b.dataset.cash}/confirm-cash`, { method: 'POST' });
          toast('Demo cash payment confirmed!', 'success');
          await loadFloor();
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
  }

  // Real-time Socket.IO
  const socket = io();
  socket.on('connect', () => {
    socket.emit('join:staff');
    document.getElementById('liveState').textContent = 'LIVE';
  });
  socket.on('disconnect', () => {
    document.getElementById('liveState').textContent = 'RECONNECTING...';
  });
  socket.on('order:new', (order) => {
    playAlertBeep(880);
    toast(`NEW ORDER ${order.order_code} from ${order.table_code}!`, 'warn', 5000);
    loadFloor();
  });
  socket.on('order:updated', () => loadFloor());
  socket.on('floor:updated', ({ table_code, status }) => {
    const t = tables.find((x) => x.table_code === table_code);
    if (t) {
      t.status = status;
      renderFloor();
    } else {
      loadFloor();
    }
  });
  socket.on('waiter:called', (req) => {
    playAlertBeep(1040);
    toast(`WAIT! Table ${req.table_code} needs help (${req.reason})`, 'error', 6000);
    loadFloor();
  });
  socket.on('waiter:resolved', () => loadFloor());

  await loadFloor();
});
