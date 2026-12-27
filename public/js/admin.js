/* =====================================================================
   Khalo — Admin Dashboard, Menu/Deals/Tables CRUD, QR Generator & Settings
   ===================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const { esc, money, api, toast, stationName } = window.Khalo;

  let activeTab = 'dashboard';
  let categories = [];

  try {
    const me = await api('/api/auth/me');
    if (me.user.role !== 'admin') {
      window.location.href = '/login?next=/admin';
      return;
    }
    document.getElementById('adminUserChip').textContent = `${me.user.name} (Admin)`;
  } catch {
    window.location.href = '/login?next=/admin';
    return;
  }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  });

  document.querySelectorAll('.admin-tab').forEach((b) =>
    b.addEventListener('click', () => {
      activeTab = b.dataset.tab;
      document.querySelectorAll('.admin-tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === activeTab));
      renderTab();
    })
  );

  function openModal(html) {
    const host = document.getElementById('opsModalHost');
    host.innerHTML = `<div class="ops-modal-backdrop" id="opsBackdrop"><div class="ops-modal">${html}</div></div>`;
    host.querySelector('#opsBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'opsBackdrop') closeModal();
    });
    host.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
    return host;
  }
  function closeModal() {
    document.getElementById('opsModalHost').innerHTML = '';
  }

  async function renderTab() {
    const el = document.getElementById('adminContent');
    el.innerHTML = '<div class="panel">Loading...</div>';
    try {
      if (activeTab === 'dashboard') await renderDashboard(el);
      else if (activeTab === 'menu') await renderMenu(el);
      else if (activeTab === 'deals') await renderDeals(el);
      else if (activeTab === 'tables') await renderTables(el);
      else if (activeTab === 'settings') await renderSettings(el);
    } catch (err) {
      el.innerHTML = `<div class="panel" style="color:#b91c1c">${esc(err.message)}</div>`;
    }
  }

  // ---------- 1. SALES DASHBOARD ----------
  async function renderDashboard(el) {
    const d = await api('/api/admin/dashboard');
    const maxRev = Math.max(1, ...d.hourly.map((h) => h.revenue));
    const bars = d.hourly.length
      ? d.hourly
          .map((h) => {
            const pct = Math.max(8, Math.round((h.revenue / maxRev) * 100));
            return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
              <div style="font-size:0.7rem;color:var(--text-muted)">${money(h.revenue)}</div>
              <div style="width:100%;max-width:44px;height:140px;display:flex;align-items:flex-end;background:var(--paper-100);border-radius:10px;overflow:hidden">
                <div style="width:100%;height:${pct}%;background:linear-gradient(180deg,#ff8c3a,#c2410c);border-radius:8px 8px 0 0"></div>
              </div>
              <div class="mono" style="font-size:0.72rem">${String(h.hr).padStart(2, '0')}h</div>
            </div>`;
          })
          .join('')
      : '<div style="color:var(--text-muted);font-size:0.86rem">Place a demo order to populate today\'s hourly sales chart!</div>';

    el.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><small>Today's Gross Orders</small><strong>${money(d.today.gross_order_value)}</strong></div>
        <div class="kpi-card"><small>Demo Paid Revenue</small><strong>${money(d.today.revenue_paid)}</strong></div>
        <div class="kpi-card"><small>Orders Today</small><strong>${d.today.total_orders}</strong></div>
        <div class="kpi-card"><small>Avg Order Value</small><strong>${money(d.today.avg_order_value)}</strong></div>
        <div class="kpi-card"><small>Avg Guest Rating</small><strong>${d.reviews_summary.avg_rating || '—'} ★</strong></div>
        <div class="kpi-card"><small>Tic-Tac-Toe Played</small><strong>${d.games_played}</strong></div>
      </div>

      <div class="admin-two-col">
        <div class="panel">
          <h3>Today's Hourly Sales</h3>
          <div style="display:flex;gap:0.65rem;align-items:flex-end;min-height:185px;padding-top:0.5rem">${bars}</div>
        </div>
        <div class="panel">
          <h3>Top Ordered Dishes</h3>
          ${
            d.top_dishes.length
              ? d.top_dishes
                  .map(
                    (dish) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:0.5rem 0;border-bottom:1px solid var(--paper-100);font-size:0.86rem">
                      <span style="display:flex;align-items:center;gap:0.45rem"><span class="diet-mark ${dish.is_veg ? '' : 'nonveg'}"></span>${esc(dish.item_name)}</span>
                      <span><strong>${dish.qty} sold</strong> · ${money(dish.revenue)}</span>
                    </div>`
                  )
                  .join('')
              : '<p style="color:var(--text-muted);font-size:0.86rem;margin:0">No orders yet.</p>'
          }
        </div>
      </div>

      <div class="admin-two-col">
        <div class="panel data-table-wrap">
          <h3>Recent Orders</h3>
          <table class="data-table">
            <thead><tr><th>Order</th><th>Table</th><th>Status</th><th>Payment</th><th>Total</th></tr></thead>
            <tbody>
              ${
                d.recent_orders.length
                  ? d.recent_orders
                      .map(
                        (o) => `<tr>
                          <td class="mono">${esc(o.order_code)}</td>
                          <td class="mono">${esc(o.table_code)}</td>
                          <td><span class="chip chip-saffron">${esc(o.status)}</span></td>
                          <td>${esc(o.payment_method || o.payment_status)}</td>
                          <td><strong>${money(o.total_amount)}</strong></td>
                        </tr>`
                      )
                      .join('')
                  : '<tr><td colspan="5" style="color:var(--text-muted)">No orders placed yet.</td></tr>'
              }
            </tbody>
          </table>
        </div>

        <div class="panel">
          <h3>Recent Guest Reviews</h3>
          ${
            d.reviews.length
              ? d.reviews
                  .map(
                    (r) => `<div style="padding:0.55rem 0;border-bottom:1px solid var(--paper-100);font-size:0.84rem">
                      <div style="display:flex;justify-content:space-between"><strong>${esc(r.guest_name || 'Guest')} (${esc(r.table_code)})</strong><span style="color:#d97706">${'★'.repeat(r.rating)}</span></div>
                      ${r.comment ? `<div style="color:var(--text-body);margin-top:0.18rem">"${esc(r.comment)}"</div>` : ''}
                    </div>`
                  )
                  .join('')
              : '<p style="color:var(--text-muted);font-size:0.86rem;margin:0">No reviews submitted yet.</p>'
          }
        </div>
      </div>
    `;
  }

  // ---------- 2. MENU MANAGER ----------
  async function renderMenu(el) {
    const data = await api('/api/admin/menu');
    categories = data.categories;
    el.innerHTML = `
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem;margin-bottom:0.85rem">
          <h2 style="margin:0">Menu Items (${data.menu.length})</h2>
          <button class="btn btn-primary btn-sm" id="addMenuBtn">+ Add New Dish</button>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>Dish</th><th>Category</th><th>Station</th><th>Price</th><th>Spice / Allergens</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${data.menu
                .map(
                  (m) => `<tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:0.45rem">
                        <span class="diet-mark ${m.is_veg ? '' : 'nonveg'}"></span>
                        <strong>${esc(m.name)}</strong>
                      </div>
                    </td>
                    <td>${esc(m.category_name)}</td>
                    <td>${esc(stationName(m.station))}</td>
                    <td><strong>${money(m.price)}</strong>${m.large_price ? ` <small style="color:var(--text-muted)">/ ${money(m.large_price)}</small>` : ''}</td>
                    <td><small>L${m.spice_level} · ${m.allergens.length ? esc(m.allergens.join(', ')) : 'None'}</small></td>
                    <td><span class="chip ${m.is_available ? 'chip-green' : 'chip-red'}">${m.is_available ? 'Live' : 'Sold Out'}</span></td>
                    <td style="white-space:nowrap">
                      <button class="btn btn-ghost btn-sm" data-edit-menu="${m.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-menu="${m.id}">Del</button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    el.querySelector('#addMenuBtn').addEventListener('click', () => openMenuForm(null));
    el.querySelectorAll('[data-edit-menu]').forEach((b) =>
      b.addEventListener('click', () => openMenuForm(data.menu.find((x) => x.id === Number(b.dataset.editMenu))))
    );
    el.querySelectorAll('[data-del-menu]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this dish? (If ordered before, it will be marked unavailable.)')) return;
        try {
          const res = await api(`/api/admin/menu/${b.dataset.delMenu}`, { method: 'DELETE' });
          toast(res.message || 'Dish removed!', 'success');
          renderMenu(el);
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
  }

  function openMenuForm(item) {
    const isEdit = Boolean(item);
    const allAllergens = ['peanuts', 'dairy', 'gluten', 'nuts', 'shellfish', 'soy', 'egg', 'sesame'];
    const allTastes = ['spicy', 'tangy', 'smoky', 'comfort', 'sweet', 'light'];
    const host = openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.8rem">
        <h2 style="margin:0;font-family:var(--font-display)">${isEdit ? 'Edit Dish' : 'Add New Dish'}</h2>
        <button class="btn btn-ghost btn-sm" data-close>Close</button>
      </div>
      <form id="menuForm">
        <div class="form-grid-2">
          <div class="field"><label>Dish Name *</label><input name="name" required value="${esc(item?.name || '')}" /></div>
          <div class="field"><label>Marathi Name</label><input name="marathi_name" value="${esc(item?.marathi_name || '')}" /></div>
          <div class="field"><label>Category *</label>
            <select name="category_id">${categories.map((c) => `<option value="${c.id}" ${item?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          </div>
          <div class="field"><label>Kitchen Station</label>
            <select name="station">${['tandoor', 'curry', 'chaat', 'bar', 'dessert'].map((s) => `<option value="${s}" ${item?.station === s ? 'selected' : ''}>${esc(stationName(s))}</option>`).join('')}</select>
          </div>
          <div class="field"><label>Regular Price (₹) *</label><input name="price" type="number" step="0.01" min="1" required value="${item?.price ?? ''}" /></div>
          <div class="field"><label>Large Price (₹, optional)</label><input name="large_price" type="number" step="0.01" value="${item?.large_price ?? ''}" /></div>
          <div class="field"><label>Portion Label</label><input name="portion_label" value="${esc(item?.portion_label || 'Regular')}" /></div>
          <div class="field"><label>Spice Level (0–3)</label><input name="spice_level" type="number" min="0" max="3" value="${item?.spice_level ?? 1}" /></div>
        </div>
        <div class="field"><label>Description</label><textarea name="description" rows="2">${esc(item?.description || '')}</textarea></div>
        <div class="field"><label>Allergens</label>
          <div style="display:flex;flex-wrap:wrap;gap:0.55rem">
            ${allAllergens.map((a) => `<label style="font-weight:500;display:flex;align-items:center;gap:0.25rem"><input type="checkbox" name="allergens" value="${a}" ${item?.allergens?.includes(a) ? 'checked' : ''} style="width:auto"/> ${a}</label>`).join('')}
          </div>
        </div>
        <div class="field"><label>Taste Tags (used by Khalo AI)</label>
          <div style="display:flex;flex-wrap:wrap;gap:0.55rem">
            ${allTastes.map((t) => `<label style="font-weight:500;display:flex;align-items:center;gap:0.25rem"><input type="checkbox" name="taste_tags" value="${t}" ${item?.taste_tags?.includes(t) ? 'checked' : ''} style="width:auto"/> ${t}</label>`).join('')}
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:1rem;margin-bottom:0.9rem;font-size:0.86rem">
          <label><input type="checkbox" name="is_veg" ${item ? (item.is_veg ? 'checked' : '') : 'checked'} style="width:auto"/> Veg</label>
          <label><input type="checkbox" name="is_available" ${item ? (item.is_available ? 'checked' : '') : 'checked'} style="width:auto"/> Available</label>
          <label><input type="checkbox" name="is_bestseller" ${item?.is_bestseller ? 'checked' : ''} style="width:auto"/> Bestseller</label>
          <label><input type="checkbox" name="is_chefs_pick" ${item?.is_chefs_pick ? 'checked' : ''} style="width:auto"/> Chef's Pick</label>
        </div>
        <button class="btn btn-primary btn-block" type="submit">${isEdit ? 'Save Changes' : 'Create Dish'}</button>
      </form>
    `);

    host.querySelector('#menuForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = {
        name: fd.get('name'),
        marathi_name: fd.get('marathi_name'),
        category_id: Number(fd.get('category_id')),
        station: fd.get('station'),
        price: Number(fd.get('price')),
        large_price: fd.get('large_price') || null,
        portion_label: fd.get('portion_label'),
        spice_level: Number(fd.get('spice_level')),
        description: fd.get('description'),
        allergens: fd.getAll('allergens'),
        taste_tags: fd.getAll('taste_tags'),
        is_veg: fd.has('is_veg'),
        is_available: fd.has('is_available'),
        is_bestseller: fd.has('is_bestseller'),
        is_chefs_pick: fd.has('is_chefs_pick'),
        illustration_key: item?.illustration_key || fd.get('station'),
        image_url: item?.image_url || null,
      };
      try {
        await api(isEdit ? `/api/admin/menu/${item.id}` : '/api/admin/menu', {
          method: isEdit ? 'PUT' : 'POST',
          body,
        });
        toast(isEdit ? 'Dish updated!' : 'Dish created!', 'success');
        closeModal();
        renderTab();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  // ---------- 3. DEALS & COUPONS ----------
  async function renderDeals(el) {
    const data = await api('/api/admin/deals');
    el.innerHTML = `
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.85rem">
          <h2 style="margin:0">Deals &amp; Promo Codes</h2>
          <button class="btn btn-primary btn-sm" id="addDealBtn">+ Create Deal</button>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>Code</th><th>Title</th><th>Discount</th><th>Min Order</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${data.deals
                .map(
                  (d) => `<tr>
                    <td class="mono"><strong>${esc(d.code)}</strong></td>
                    <td>${esc(d.title)}${d.veg_only ? ' <span class="chip chip-green">Veg Only</span>' : ''}</td>
                    <td>${d.discount_type === 'percent' ? `${d.discount_value}%` : money(d.discount_value)}</td>
                    <td>${money(d.min_order_amount)}</td>
                    <td><span class="chip ${d.is_active ? 'chip-green' : 'chip-muted'}">${d.is_active ? 'Active' : 'Paused'}</span></td>
                    <td style="white-space:nowrap">
                      <button class="btn btn-ghost btn-sm" data-toggle-deal="${d.id}">${d.is_active ? 'Pause' : 'Enable'}</button>
                      <button class="btn btn-danger btn-sm" data-del-deal="${d.id}">Del</button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    el.querySelector('#addDealBtn').addEventListener('click', () => {
      const host = openModal(`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.8rem">
          <h2 style="margin:0;font-family:var(--font-display)">Create Deal</h2>
          <button class="btn btn-ghost btn-sm" data-close>Close</button>
        </div>
        <form id="dealForm">
          <div class="form-grid-2">
            <div class="field"><label>Promo Code *</label><input name="code" required placeholder="KHALO20" style="text-transform:uppercase" /></div>
            <div class="field"><label>Badge Label</label><input name="badge_text" placeholder="20% OFF" /></div>
            <div class="field"><label>Discount Type</label><select name="discount_type"><option value="percent">Percent (%)</option><option value="flat">Flat (₹)</option></select></div>
            <div class="field"><label>Discount Value *</label><input name="discount_value" type="number" required min="1" /></div>
            <div class="field"><label>Min Order (₹)</label><input name="min_order_amount" type="number" value="299" /></div>
            <div class="field"><label>Max Discount (₹)</label><input name="max_discount_amount" type="number" placeholder="Optional" /></div>
          </div>
          <div class="field"><label>Title *</label><input name="title" required placeholder="Weekend Pune Special" /></div>
          <div class="field"><label>Description</label><input name="description" placeholder="Save on dine-in orders above ₹299" /></div>
          <div class="field"><label><input type="checkbox" name="veg_only" style="width:auto" /> Veg-Only Orders</label></div>
          <button class="btn btn-primary btn-block" type="submit">Save Deal</button>
        </form>
      `);
      host.querySelector('#dealForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api('/api/admin/deals', {
            method: 'POST',
            body: {
              code: fd.get('code'),
              badge_text: fd.get('badge_text'),
              discount_type: fd.get('discount_type'),
              discount_value: Number(fd.get('discount_value')),
              min_order_amount: Number(fd.get('min_order_amount')) || 0,
              max_discount_amount: fd.get('max_discount_amount') ? Number(fd.get('max_discount_amount')) : null,
              title: fd.get('title'),
              description: fd.get('description'),
              veg_only: fd.has('veg_only'),
            },
          });
          toast('Deal created!', 'success');
          closeModal();
          renderDeals(el);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    el.querySelectorAll('[data-toggle-deal]').forEach((b) =>
      b.addEventListener('click', async () => {
        await api(`/api/admin/deals/${b.dataset.toggleDeal}/toggle`, { method: 'PATCH' });
        renderDeals(el);
      })
    );
    el.querySelectorAll('[data-del-deal]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this promo deal?')) return;
        await api(`/api/admin/deals/${b.dataset.delDeal}`, { method: 'DELETE' });
        renderDeals(el);
      })
    );
  }

  // ---------- 4. TABLES & REAL QR CODE GENERATOR ----------
  async function renderTables(el) {
    const data = await api('/api/admin/tables');
    const baseUrl = data.suggested_base_url || window.location.origin;

    el.innerHTML = `
      <div class="panel no-print" style="margin-bottom:1rem">
        <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:0.75rem">
          <div style="flex:1;min-width:240px">
            <h2 style="margin:0 0 0.35rem">Tables &amp; Scannable QR Generator</h2>
            <label style="font-size:0.76rem;font-weight:700;color:var(--text-muted)">Base URL inside QR codes (use your PC's Wi-Fi IP so phones on the same Wi-Fi scan directly!)</label>
            <input id="qrBaseUrl" value="${esc(baseUrl)}" style="width:100%;max-width:420px;padding:0.5rem 0.75rem;border-radius:10px;border:1px solid var(--paper-200);margin-top:0.25rem;font-family:var(--font-mono)" />
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
            <button class="btn btn-primary btn-sm" id="addTableBtn">+ Add Table</button>
            <button class="btn btn-dark btn-sm" id="genAllQrBtn">Generate All QR Cards</button>
            <button class="btn btn-ghost btn-sm" onclick="window.print()">Print QR Cards</button>
          </div>
        </div>
      </div>
      <div class="qr-grid" id="qrGrid">
        ${data.tables
          .map(
            (t) => `
          <div class="qr-card" id="qr-card-${esc(t.table_code)}">
            <strong class="mono" style="font-size:1.15rem">${esc(t.table_code)}</strong>
            <div style="font-size:0.78rem;color:var(--text-muted)">${esc(t.label)} · ${esc(t.section)} (${t.capacity})</div>
            <div class="qr-slot" data-qr-code="${esc(t.table_code)}" style="min-height:176px;display:grid;place-items:center;color:var(--text-muted);font-size:0.78rem">
              Click "Generate QR"
            </div>
            <div class="no-print" style="display:flex;gap:0.4rem;justify-content:center;flex-wrap:wrap">
              <button class="btn btn-primary btn-sm" data-gen-qr="${esc(t.table_code)}">QR</button>
              <a class="btn btn-ghost btn-sm" href="/order?table=${encodeURIComponent(t.table_code)}" target="_blank">Open ↗</a>
              <button class="btn btn-danger btn-sm" data-del-table="${t.id}">Del</button>
            </div>
          </div>`
          )
          .join('')}
      </div>
    `;

    async function loadQr(code) {
      const base = el.querySelector('#qrBaseUrl').value.trim();
      const slot = el.querySelector(`[data-qr-code="${code}"]`);
      if (!slot) return;
      slot.textContent = 'Generating...';
      try {
        const res = await api(`/api/admin/tables/${encodeURIComponent(code)}/qr?baseUrl=${encodeURIComponent(base)}`);
        slot.innerHTML = `<img src="${res.dataUrl}" alt="QR Code for ${esc(code)}" /><div class="mono" style="font-size:0.65rem;word-break:break-all;color:#555">${esc(res.url)}</div>`;
      } catch (err) {
        slot.textContent = err.message;
      }
    }

    el.querySelectorAll('[data-gen-qr]').forEach((b) => b.addEventListener('click', () => loadQr(b.dataset.genQr)));
    el.querySelector('#genAllQrBtn').addEventListener('click', async () => {
      for (const t of data.tables) await loadQr(t.table_code);
      toast('All table QR codes generated!', 'success');
    });
    el.querySelectorAll('[data-del-table]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this table?')) return;
        try {
          await api(`/api/admin/tables/${b.dataset.delTable}`, { method: 'DELETE' });
          renderTables(el);
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
    el.querySelector('#addTableBtn').addEventListener('click', () => {
      const host = openModal(`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.8rem">
          <h2 style="margin:0;font-family:var(--font-display)">Add Dining Table</h2>
          <button class="btn btn-ghost btn-sm" data-close>Close</button>
        </div>
        <form id="tableForm">
          <div class="form-grid-2">
            <div class="field"><label>Table Code *</label><input name="table_code" required placeholder="T13" /></div>
            <div class="field"><label>Capacity</label><input name="capacity" type="number" min="1" max="20" value="4" /></div>
            <div class="field"><label>Display Label</label><input name="label" placeholder="Table 13 · Terrace" /></div>
            <div class="field"><label>Zone</label><select name="section"><option>Indoor AC</option><option>Courtyard</option><option>Rooftop</option></select></div>
          </div>
          <button class="btn btn-primary btn-block" type="submit">Add Table</button>
        </form>
      `);
      host.querySelector('#tableForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api('/api/admin/tables', {
            method: 'POST',
            body: {
              table_code: fd.get('table_code'),
              label: fd.get('label'),
              section: fd.get('section'),
              capacity: Number(fd.get('capacity')) || 4,
            },
          });
          toast('Table added!', 'success');
          closeModal();
          renderTables(el);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    // Auto-generate first 3 QR codes immediately for instant preview
    for (const t of data.tables.slice(0, 3)) loadQr(t.table_code);
  }

  // ---------- 5. SETTINGS & WI-FI ----------
  async function renderSettings(el) {
    const { settings: s } = await api('/api/admin/settings');
    el.innerHTML = `
      <form class="panel" id="settingsForm" style="max-width:780px">
        <h2>Restaurant, GST, Rewards &amp; Guest Wi-Fi Settings</h2>
        <div class="form-grid-2">
          <div class="field"><label>Restaurant Name</label><input name="restaurant_name" value="${esc(s.restaurant_name)}" /></div>
          <div class="field"><label>Tagline</label><input name="tagline" value="${esc(s.tagline)}" /></div>
          <div class="field"><label>Phone</label><input name="phone" value="${esc(s.phone)}" /></div>
          <div class="field"><label>GSTIN</label><input name="gstin" value="${esc(s.gstin)}" /></div>
        </div>
        <div class="field"><label>Pune Address</label><input name="address" value="${esc(s.address)}" /></div>

        <h3 style="margin-top:1.1rem">Guest Wi-Fi (shown live on QR menu)</h3>
        <div class="form-grid-2">
          <div class="field"><label>Wi-Fi Network Name (SSID)</label><input name="wifi_ssid" value="${esc(s.wifi_ssid)}" /></div>
          <div class="field"><label>Wi-Fi Password</label><input name="wifi_password" value="${esc(s.wifi_password)}" /></div>
        </div>
        <div class="field"><label>Wi-Fi Note</label><input name="wifi_note" value="${esc(s.wifi_note)}" /></div>

        <h3 style="margin-top:1.1rem">Taxes &amp; Rewards Rules</h3>
        <div class="form-grid-2">
          <div class="field"><label>GST (%)</label><input name="gst_percent" type="number" step="0.1" value="${s.gst_percent}" /></div>
          <div class="field"><label>Service Charge (%)</label><input name="service_charge_percent" type="number" step="0.1" value="${s.service_charge_percent}" /></div>
          <div class="field"><label>Spend (₹) per 1 Reward Point</label><input name="spend_per_point" type="number" step="1" value="${s.spend_per_point}" /></div>
          <div class="field"><label>Max Bill % Redeemable</label><input name="max_redeem_percent" type="number" step="1" value="${s.max_redeem_percent}" /></div>
        </div>
        <button class="btn btn-primary" type="submit">Save Settings &amp; Sync Live</button>
      </form>
    `;

    el.querySelector('#settingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = Object.fromEntries(fd.entries());
      try {
        const res = await api('/api/admin/settings', { method: 'PUT', body });
        toast(res.message || 'Settings updated!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  await renderTab();
});
