/* =====================================================================
   Khalo — Kitchen Display System (KDS) with Timers & Station Routing
   ===================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const { esc, api, toast, stationName, formatTimeAgo } = window.Khalo;

  let activeStation = 'all';
  let tickets = [];
  let soundOn = true;

  try {
    const me = await api('/api/auth/me');
    if (!['kitchen', 'admin'].includes(me.user.role)) {
      window.location.href = '/login?next=/kitchen';
      return;
    }
    document.getElementById('kdsUserChip').textContent = `${me.user.name} (${me.user.role})`;
  } catch {
    window.location.href = '/login?next=/kitchen';
    return;
  }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  });

  document.getElementById('soundToggle').addEventListener('click', (e) => {
    soundOn = !soundOn;
    e.currentTarget.textContent = soundOn ? '🔔 Sound On' : '🔇 Muted';
  });

  function chime() {
    if (!soundOn) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = freq;
        g.gain.value = 0.09;
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.14);
        osc.stop(ctx.currentTime + i * 0.14 + 0.18);
      });
    } catch {}
  }

  document.querySelectorAll('.station-tab').forEach((btn) =>
    btn.addEventListener('click', () => {
      activeStation = btn.dataset.station;
      document.querySelectorAll('.station-tab').forEach((b) => b.classList.toggle('active', b.dataset.station === activeStation));
      loadTickets();
    })
  );

  async function loadTickets() {
    const data = await api(`/api/kitchen/tickets?station=${encodeURIComponent(activeStation)}`);
    tickets = data.tickets || [];
    render();
  }

  function render() {
    const grid = document.getElementById('kdsGrid');
    if (!tickets.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:3rem;background:#18130f;border:1px dashed #3c3027;border-radius:18px;color:#cbbcaf">
        <strong style="font-size:1.2rem;color:#fff;display:block;margin-bottom:0.35rem">Kitchen Clear!</strong>
        No active tickets for ${esc(activeStation === 'all' ? 'any station' : stationName(activeStation))}.
      </div>`;
      return;
    }

    grid.innerHTML = tickets
      .map((t) => {
        const started = t.accepted_at || t.created_at;
        const mins = Math.floor((Date.now() - new Date(started).getTime()) / 60000);
        const slaCls = t.status === 'ready' ? 'is-ready' : mins >= 15 ? 'sla-late' : mins >= 8 ? 'sla-warn' : '';
        const timerCls = mins >= 15 ? 'late' : mins >= 8 ? 'warn' : '';
        return `
        <article class="kds-ticket ${slaCls}">
          <div class="kds-head">
            <div>
              <strong class="mono" style="font-size:1.2rem;color:#fff">${esc(t.table_code)}</strong>
              <span class="mono" style="font-size:0.78rem;color:#cbbcaf;margin-left:0.4rem">${esc(t.order_code)}</span>
            </div>
            <span class="kds-timer ${timerCls}" data-timer-from="${esc(started)}">${formatTimeAgo(started)}</span>
          </div>
          ${t.allergy_note ? `<div class="kds-allergy">⚠ ALLERGY: ${esc(t.allergy_note)}</div>` : ''}
          <div class="kds-items">
            ${t.items
              .map(
                (it) => `
              <div class="kds-item-row ${it.item_status === 'ready' ? 'ready' : ''}">
                <div>
                  <div>
                    <span class="kds-qty">${it.quantity}</span>
                    <strong style="font-size:0.95rem">${esc(it.item_name)}</strong>
                    <span style="font-size:0.74rem;color:#ffbd73;margin-left:0.35rem">${esc(it.portion_choice === 'large' ? 'LARGE' : '')}</span>
                  </div>
                  <div style="font-size:0.74rem;color:#a89585;margin-top:0.18rem;padding-left:2rem">
                    ${esc(stationName(it.station))} ${it.item_notes ? `· <strong style="color:#fde68a">"${esc(it.item_notes)}"</strong>` : ''}
                  </div>
                </div>
                <button class="btn btn-sm ${it.item_status === 'ready' ? 'btn-success' : 'btn-glass'}" data-item-toggle="${it.id}" data-next="${it.item_status === 'ready' ? 'preparing' : 'ready'}">
                  ${it.item_status === 'ready' ? '✓' : 'Done'}
                </button>
              </div>`
              )
              .join('')}
          </div>
          <div class="kds-foot">
            <button class="btn btn-sm btn-glass" style="flex:1" data-ticket-act="${t.id}" data-status="preparing">Start Prep</button>
            <button class="btn btn-sm btn-success" style="flex:1" data-ticket-act="${t.id}" data-status="ready">Mark Ready</button>
          </div>
        </article>`;
      })
      .join('');

    grid.querySelectorAll('[data-item-toggle]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api(`/api/kitchen/items/${b.dataset.itemToggle}/status`, {
            method: 'PATCH',
            body: { status: b.dataset.next },
          });
          loadTickets();
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
    grid.querySelectorAll('[data-ticket-act]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api(`/api/kitchen/tickets/${b.dataset.ticketAct}/status`, {
            method: 'POST',
            body: { status: b.dataset.status, station: activeStation },
          });
          loadTickets();
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
  }

  // Tick every second for crisp live SLA timers
  setInterval(() => {
    document.querySelectorAll('[data-timer-from]').forEach((el) => {
      const from = el.dataset.timerFrom;
      el.textContent = formatTimeAgo(from);
      const mins = Math.floor((Date.now() - new Date(from).getTime()) / 60000);
      el.classList.toggle('late', mins >= 15);
      el.classList.toggle('warn', mins >= 8 && mins < 15);
    });
  }, 1000);

  // Socket.IO live tickets
  const socket = io();
  socket.on('connect', () => {
    socket.emit('join:kitchen');
    document.getElementById('kdsLiveState').textContent = 'LIVE';
  });
  socket.on('disconnect', () => {
    document.getElementById('kdsLiveState').textContent = 'RECONNECTING...';
  });
  socket.on('kds:new_ticket', (ticket) => {
    chime();
    toast(`New Kitchen Ticket: ${ticket.table_code} (${ticket.order_code})`, 'warn', 5000);
    loadTickets();
  });
  socket.on('kds:updated', () => loadTickets());

  await loadTickets();
});
