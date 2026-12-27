/* =====================================================================
   Khalo — Customer QR Ordering App Controller
   ===================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const { esc, money, api, toast, spiceFlames, dishVisual, stationName } = window.Khalo;

  const params = new URLSearchParams(window.location.search);
  const tableCode = (params.get('table') || 'T01').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'T01';
  const cartKey = `khalo_cart_${tableCode}`;

  const state = {
    settings: null,
    categories: [],
    menu: [],
    deals: [],
    tables: [],
    currentTable: null,
    orders: [],
    cart: loadCart(),
    view: 'menu', // menu | orders | play
    activeCategory: 'all',
    search: '',
    vegOnly: false,
    nonVegOnly: false,
    spicyOnly: false,
    under250: false,
    excludeAllergens: new Set(),
    appliedDeal: '',
    guestPhone: localStorage.getItem('khalo_guest_phone') || '',
    guestName: localStorage.getItem('khalo_guest_name') || '',
    guestPoints: 0,
    pointsToRedeem: 0,
  };

  function loadCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(cartKey) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  function saveCart() {
    localStorage.setItem(cartKey, JSON.stringify(state.cart));
    renderCartBar();
  }

  // Socket.IO connection
  const socket = io();
  socket.on('connect', () => {
    socket.emit('join:table', tableCode);
  });
  socket.on('order:updated', (order) => {
    upsertOrder(order);
    toast(`Order ${order.order_code}: ${formatStatusLabel(order.status)}`, 'info');
    if (state.view === 'orders') renderOrders();
    updateOrderBadge();
  });
  socket.on('table:help_ack', (payload) => {
    toast(payload.message || 'Staff notified!', payload.status === 'resolved' ? 'success' : 'info');
  });
  socket.on('settings:updated', (s) => {
    state.settings = { ...state.settings, ...s };
  });
  socket.on('menu:updated', async () => {
    try {
      const data = await api('/api/public/menu');
      state.menu = data.menu;
      renderMenu();
    } catch {}
  });

  function upsertOrder(order) {
    const idx = state.orders.findIndex((o) => o.id === order.id);
    if (idx >= 0) state.orders[idx] = order;
    else state.orders.unshift(order);
  }

  function formatStatusLabel(status) {
    return (
      {
        pending: 'Waiting for staff confirmation',
        accepted: 'Accepted — sent to kitchen',
        preparing: 'Kitchen is cooking your dishes',
        ready: 'Ready! Bringing to your table',
        served: 'Served — enjoy your meal!',
        paid: 'Paid (Demo)',
        cancelled: 'Cancelled',
      }[status] || status
    );
  }

  // Initial Load
  try {
    document.getElementById('tableCodeBadge').textContent = tableCode;
    const boot = await api(`/api/public/bootstrap?table=${encodeURIComponent(tableCode)}`);
    state.settings = boot.settings;
    state.categories = boot.categories;
    state.menu = boot.menu;
    state.deals = boot.deals;
    state.tables = boot.tables;
    state.currentTable = boot.currentTable || { table_code: tableCode, label: `Table ${tableCode}`, section: 'Dining' };

    document.getElementById('restName').textContent = boot.settings?.restaurant_name || 'Khalo Kitchen';
    document.getElementById('restTagline').textContent = `${state.currentTable.label} · ${state.currentTable.section} · ${boot.settings?.tagline || ''}`;

    renderDeals();
    renderCategories();
    renderMenu();
    renderCartBar();

    const ordData = await api(`/api/orders/table/${encodeURIComponent(tableCode)}`);
    state.orders = ordData.orders || [];
    updateOrderBadge();
    renderOrders();

    if (state.guestPhone) refreshRewards(state.guestPhone, true);

    KhaloTTT.mount(document.getElementById('tttMount'), {
      socket,
      tableCode,
      onScore: (payload) => api('/api/public/games/score', { method: 'POST', body: payload }).catch(() => {}),
    });
  } catch (err) {
    toast(err.message || 'Could not load restaurant menu. Is MySQL running?', 'error', 7000);
    document.getElementById('menuGrid').innerHTML = `
      <div class="order-card" style="grid-column:1/-1;text-align:center;padding:2rem">
        <h3>Menu couldn't connect</h3>
        <p style="color:var(--text-muted)">${esc(err.message)}</p>
        <button class="btn btn-primary btn-sm" onclick="location.reload()">Retry</button>
      </div>`;
  }

  async function refreshRewards(phone, silent = false) {
    try {
      const data = await api(`/api/public/rewards?phone=${encodeURIComponent(phone)}`);
      state.guestPhone = data.guest.phone;
      state.guestPoints = data.guest.points_balance;
      localStorage.setItem('khalo_guest_phone', state.guestPhone);
      if (data.guest.name && data.guest.name !== 'New Guest') {
        state.guestName = data.guest.name;
        localStorage.setItem('khalo_guest_name', state.guestName);
      }
      document.getElementById('pointsHeaderBadge').textContent = `${state.guestPoints} pts`;
      if (!silent) toast(`Loaded ${state.guestPoints} Khalo reward points!`, 'success');
      return data.guest;
    } catch (err) {
      if (!silent) toast(err.message, 'warn');
      return null;
    }
  }

  function updateOrderBadge() {
    const active = state.orders.filter((o) => !['paid', 'cancelled'].includes(o.status)).length;
    const dot = document.getElementById('ordersTabDot');
    if (dot) dot.classList.toggle('hidden', active === 0);
  }

  // ---------- View Switching ----------
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  function switchView(view) {
    state.view = view;
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    document.getElementById('viewMenu').classList.toggle('hidden', view !== 'menu');
    document.getElementById('viewOrders').classList.toggle('hidden', view !== 'orders');
    document.getElementById('viewPlay').classList.toggle('hidden', view !== 'play');
    if (view === 'orders') renderOrders();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Deals ----------
  function renderDeals() {
    const el = document.getElementById('dealsStrip');
    if (!state.deals.length) {
      el.classList.add('hidden');
      return;
    }
    el.innerHTML = state.deals
      .map(
        (d) => `
      <div class="deal-card">
        <div class="deal-card-top">
          <span class="chip chip-saffron">${esc(d.badge_text)}</span>
          <button class="deal-code-btn" data-apply-deal="${esc(d.code)}">${esc(d.code)}</button>
        </div>
        <strong>${esc(d.title)}</strong>
        <p>${esc(d.description)}</p>
      </div>`
      )
      .join('');
    el.querySelectorAll('[data-apply-deal]').forEach((btn) =>
      btn.addEventListener('click', () => {
        state.appliedDeal = btn.dataset.applyDeal;
        toast(`Promo code ${state.appliedDeal} saved for checkout!`, 'success');
      })
    );
  }

  // ---------- Categories & Filters ----------
  function renderCategories() {
    const el = document.getElementById('categoryPills');
    const allBtn = `<button class="cat-pill ${state.activeCategory === 'all' ? 'active' : ''}" data-cat="all">All Dishes</button>`;
    el.innerHTML =
      allBtn +
      state.categories
        .map(
          (c) =>
            `<button class="cat-pill ${state.activeCategory === c.slug ? 'active' : ''}" data-cat="${esc(c.slug)}">${esc(c.name)}</button>`
        )
        .join('');
    el.querySelectorAll('[data-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        state.activeCategory = b.dataset.cat;
        renderCategories();
        renderMenu();
      })
    );
  }

  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.search = e.target.value.trim().toLowerCase();
    renderMenu();
  });
  document.getElementById('filterVeg').addEventListener('click', (e) => {
    state.vegOnly = !state.vegOnly;
    if (state.vegOnly) state.nonVegOnly = false;
    e.currentTarget.classList.toggle('active', state.vegOnly);
    document.getElementById('filterNonVeg').classList.toggle('active', false);
    renderMenu();
  });
  document.getElementById('filterNonVeg').addEventListener('click', (e) => {
    state.nonVegOnly = !state.nonVegOnly;
    if (state.nonVegOnly) state.vegOnly = false;
    e.currentTarget.classList.toggle('active', state.nonVegOnly);
    document.getElementById('filterVeg').classList.toggle('active', false);
    renderMenu();
  });
  document.getElementById('filterSpicy').addEventListener('click', (e) => {
    state.spicyOnly = !state.spicyOnly;
    e.currentTarget.classList.toggle('active', state.spicyOnly);
    renderMenu();
  });
  document.getElementById('filterBudget').addEventListener('click', (e) => {
    state.under250 = !state.under250;
    e.currentTarget.classList.toggle('active', state.under250);
    renderMenu();
  });
  document.querySelectorAll('[data-exclude-allergen]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = btn.dataset.excludeAllergen;
      if (state.excludeAllergens.has(a)) state.excludeAllergens.delete(a);
      else state.excludeAllergens.add(a);
      btn.classList.toggle('active', state.excludeAllergens.has(a));
      renderMenu();
    });
  });

  // ---------- Menu Rendering ----------
  function getCartQty(menuItemId, portion = 'regular') {
    const found = state.cart.find((c) => c.menu_item_id === menuItemId && c.portion_choice === portion);
    return found ? found.quantity : 0;
  }

  function addToCart(item, portion = 'regular', note = '') {
    if (!item.is_available) return toast('Sorry, this dish is currently sold out.', 'warn');
    const existing = state.cart.find((c) => c.menu_item_id === item.id && c.portion_choice === portion);
    if (existing) {
      existing.quantity = Math.min(25, existing.quantity + 1);
      if (note) existing.item_notes = note;
    } else {
      state.cart.push({
        menu_item_id: item.id,
        name: item.name,
        portion_choice: portion,
        unit_price: portion === 'large' && item.large_price ? item.large_price : item.price,
        quantity: 1,
        item_notes: note,
        is_veg: item.is_veg,
      });
    }
    saveCart();
    renderMenu();
  }

  function decCart(menuItemId, portion = 'regular') {
    const idx = state.cart.findIndex((c) => c.menu_item_id === menuItemId && c.portion_choice === portion);
    if (idx < 0) return;
    state.cart[idx].quantity -= 1;
    if (state.cart[idx].quantity <= 0) state.cart.splice(idx, 1);
    saveCart();
    renderMenu();
  }

  function renderMenu() {
    const grid = document.getElementById('menuGrid');
    const filtered = state.menu.filter((item) => {
      if (state.activeCategory !== 'all' && item.category_slug !== state.activeCategory) return false;
      if (state.vegOnly && !item.is_veg) return false;
      if (state.nonVegOnly && item.is_veg) return false;
      if (state.spicyOnly && item.spice_level < 2) return false;
      if (state.under250 && item.price > 250) return false;
      if (state.excludeAllergens.size > 0) {
        if ((item.allergens || []).some((a) => state.excludeAllergens.has(a))) return false;
      }
      if (state.search) {
        const hay = `${item.name} ${item.marathi_name || ''} ${item.description} ${(item.taste_tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(state.search)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      grid.innerHTML = `<div class="order-card" style="grid-column:1/-1;text-align:center;padding:2rem">
        <h3>No matching dishes</h3>
        <p style="color:var(--text-muted)">Try clearing a filter or ask Khalo AI for suggestions!</p>
      </div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((item) => {
        const regQty = getCartQty(item.id, 'regular');
        const hasAllergens = item.allergens && item.allergens.length > 0;
        return `
        <article class="dish-card ${item.is_available ? '' : 'sold-out'}">
          <div class="dish-media" data-detail="${item.id}">
            ${dishVisual(item)}
            <div class="dish-tag-overlay">
              ${item.is_bestseller ? '<span class="chip chip-saffron" style="background:#fff">Bestseller</span>' : ''}
              ${item.is_chefs_pick ? '<span class="chip chip-rose" style="background:#fff">Chef\'s Pick</span>' : ''}
              ${!item.is_available ? '<span class="chip chip-red" style="background:#fff">Sold Out</span>' : ''}
            </div>
          </div>
          <div class="dish-body">
            <div class="dish-title-row">
              <h3 data-detail="${item.id}">${esc(item.name)}</h3>
              <span class="diet-mark ${item.is_veg ? '' : 'nonveg'}" title="${item.is_veg ? 'Vegetarian' : 'Non-Vegetarian'}"></span>
            </div>
            ${item.marathi_name ? `<div class="dish-marathi">${esc(item.marathi_name)}</div>` : ''}
            <p class="dish-desc">${esc(item.description)}</p>
            <div class="dish-meta-row">
              ${spiceFlames(item.spice_level)}
              <span class="chip chip-muted">${esc(item.portion_label)}</span>
              <span class="chip chip-muted">${item.prep_minutes}m</span>
            </div>
            ${
              hasAllergens
                ? `<div class="allergen-line">Contains: ${esc(item.allergens.join(', '))}</div>`
                : `<div class="allergen-line" style="color:#166534">No listed major allergens</div>`
            }
            <div class="dish-foot">
              <div class="dish-price">
                <strong>${money(item.price)}</strong>
                ${item.large_price ? `<small>Large ${money(item.large_price)}</small>` : ''}
              </div>
              ${
                !item.is_available
                  ? `<span class="chip chip-muted">Unavailable</span>`
                  : regQty > 0
                    ? `<div class="qty-stepper">
                        <button data-dec="${item.id}" aria-label="Remove one">−</button>
                        <span>${regQty}</span>
                        <button data-inc="${item.id}" aria-label="Add one">+</button>
                      </div>`
                    : `<button class="btn btn-primary btn-sm" data-inc="${item.id}">+ Add</button>`
              }
            </div>
          </div>
        </article>`;
      })
      .join('');

    grid.querySelectorAll('[data-inc]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = state.menu.find((m) => m.id === Number(b.dataset.inc));
        if (it) addToCart(it, 'regular');
      })
    );
    grid.querySelectorAll('[data-dec]').forEach((b) =>
      b.addEventListener('click', () => decCart(Number(b.dataset.dec), 'regular'))
    );
    grid.querySelectorAll('[data-detail]').forEach((b) =>
      b.addEventListener('click', () => {
        const it = state.menu.find((m) => m.id === Number(b.dataset.detail));
        if (it) openDishDetail(it);
      })
    );
  }

  function renderCartBar() {
    const bar = document.getElementById('cartBar');
    const count = state.cart.reduce((s, c) => s + c.quantity, 0);
    const estSubtotal = state.cart.reduce((s, c) => s + c.unit_price * c.quantity, 0);
    bar.classList.toggle('hidden', count === 0);
    if (count > 0) {
      document.getElementById('cartBarTitle').textContent = `${count} item${count > 1 ? 's' : ''} · ${money(estSubtotal)}*`;
      document.getElementById('cartBarSub').textContent = state.appliedDeal
        ? `Promo ${state.appliedDeal} applied at checkout`
        : 'Prices & GST verified by server';
    }
  }

  // ---------- Modal Helpers ----------
  function openModal(html) {
    const host = document.getElementById('modalHost');
    host.innerHTML = `<div class="modal-backdrop" id="activeBackdrop"><div class="modal-sheet" role="dialog" aria-modal="true">${html}</div></div>`;
    host.querySelector('#activeBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'activeBackdrop') closeModal();
    });
    host.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
    return host;
  }
  function closeModal() {
    document.getElementById('modalHost').innerHTML = '';
  }

  // ---------- Dish Detail Modal ----------
  function openDishDetail(item) {
    let portion = 'regular';
    const host = openModal(`
      <div class="modal-head">
        <div style="display:flex;align-items:center;gap:0.5rem">
          <span class="diet-mark ${item.is_veg ? '' : 'nonveg'}"></span>
          <h2>${esc(item.name)}</h2>
        </div>
        <button class="close-x" data-close-modal aria-label="Close">×</button>
      </div>
      <div style="border-radius:18px;overflow:hidden;aspect-ratio:16/9;margin-bottom:0.9rem;background:var(--ink-850)">${dishVisual(item)}</div>
      <p style="margin:0 0 0.7rem;color:var(--text-body);font-size:0.92rem">${esc(item.description)}</p>
      <div class="dish-meta-row" style="margin-bottom:0.8rem">
        ${spiceFlames(item.spice_level)}
        <span class="chip chip-muted">${esc(stationName(item.station))}</span>
        <span class="chip chip-muted">${item.prep_minutes} mins</span>
        ${item.calories ? `<span class="chip chip-muted">~${item.calories} kcal</span>` : ''}
      </div>
      <div class="allergy-banner" style="margin-bottom:0.9rem">
        <span>⚠</span>
        <div><strong>Allergens listed:</strong> ${item.allergens.length ? esc(item.allergens.join(', ')) : 'None listed'}. <strong>Always confirm allergies with staff</strong> before ordering.</div>
      </div>
      ${
        item.large_price
          ? `<div class="field"><label>Choose Portion Size</label>
              <div class="seg-row">
                <button class="seg-btn active" data-portion="regular">${esc(item.portion_label)} · ${money(item.price)}</button>
                <button class="seg-btn" data-portion="large">Large Shareable · ${money(item.large_price)}</button>
              </div></div>`
          : ''
      }
      <div class="field">
        <label for="dishNoteInput">Kitchen Note (optional)</label>
        <input id="dishNoteInput" maxlength="180" placeholder="e.g. Less spicy, extra lime, no onion..." />
      </div>
      <button class="btn btn-primary btn-block" id="detailAddBtn" ${item.is_available ? '' : 'disabled'}>
        ${item.is_available ? `Add to Cart · ${money(item.price)}` : 'Currently Sold Out'}
      </button>
    `);

    host.querySelectorAll('[data-portion]').forEach((b) =>
      b.addEventListener('click', () => {
        portion = b.dataset.portion;
        host.querySelectorAll('[data-portion]').forEach((x) => x.classList.toggle('active', x.dataset.portion === portion));
        const p = portion === 'large' ? item.large_price : item.price;
        host.querySelector('#detailAddBtn').textContent = `Add to Cart · ${money(p)}`;
      })
    );
    host.querySelector('#detailAddBtn').addEventListener('click', () => {
      const note = host.querySelector('#dishNoteInput').value.trim();
      addToCart(item, portion, note);
      toast(`Added ${item.name} (${portion})`, 'success');
      closeModal();
    });
  }

  // ---------- Cart & Checkout Drawer (Server-Side Quote) ----------
  document.getElementById('openCartBtn').addEventListener('click', openCartModal);

  async function openCartModal() {
    if (!state.cart.length) return toast('Your cart is empty.', 'info');

    const host = openModal(`
      <div class="modal-head">
        <h2>Your Table Order · ${esc(tableCode)}</h2>
        <button class="close-x" data-close-modal aria-label="Close">×</button>
      </div>
      <div id="cartItemsList"></div>
      <div style="display:flex;gap:0.5rem;margin:0.85rem 0">
        <input id="promoInput" value="${esc(state.appliedDeal)}" placeholder="Promo code (e.g. PUNE15)" style="flex:1;padding:0.55rem 0.85rem;border-radius:10px;border:1px solid var(--paper-200);text-transform:uppercase;font-family:var(--font-mono)" />
        <button class="btn btn-dark btn-sm" id="applyPromoBtn">Apply</button>
      </div>
      <div class="field" style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem">
        <div><label>Your Name</label><input id="guestNameInput" value="${esc(state.guestName)}" placeholder="e.g. Riya" /></div>
        <div><label>Mobile (for Points)</label><input id="guestPhoneInput" value="${esc(state.guestPhone)}" placeholder="10-digit number" maxlength="10" /></div>
      </div>
      <div id="redeemBox" style="margin-bottom:0.8rem"></div>
      <div class="field">
        <label>Allergy / Dietary Note (sent directly to staff &amp; kitchen)</label>
        <input id="allergyNoteInput" placeholder="e.g. Severe peanut allergy — please confirm!" maxlength="220" />
      </div>
      <div class="allergy-banner" style="margin-bottom:0.9rem">
        <span>⚠</span><div><strong>Always confirm allergies with staff</strong> directly before consuming your meal.</div>
      </div>
      <div id="quoteBreakdown" style="background:var(--paper-50);border:1px solid var(--paper-200);border-radius:14px;padding:0.85rem;margin-bottom:1rem">
        Calculating authoritative total on server...
      </div>
      <button class="btn btn-primary btn-block" id="placeOrderBtn">Place Order to Table ${esc(tableCode)}</button>
    `);

    function renderItems() {
      const box = host.querySelector('#cartItemsList');
      if (!state.cart.length) {
        closeModal();
        return;
      }
      box.innerHTML = state.cart
        .map(
          (c, i) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;padding:0.6rem 0;border-bottom:1px solid var(--paper-100)">
          <div style="min-width:0">
            <strong style="font-size:0.9rem">${esc(c.name)}</strong>
            <div style="font-size:0.74rem;color:var(--text-muted)">${esc(c.portion_choice)} · ${money(c.unit_price)} each ${c.item_notes ? `· "${esc(c.item_notes)}"` : ''}</div>
          </div>
          <div class="qty-stepper">
            <button data-cdec="${i}">−</button><span>${c.quantity}</span><button data-cinc="${i}">+</button>
          </div>
        </div>`
        )
        .join('');
      box.querySelectorAll('[data-cdec]').forEach((b) =>
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.cdec);
          state.cart[idx].quantity -= 1;
          if (state.cart[idx].quantity <= 0) state.cart.splice(idx, 1);
          saveCart();
          renderMenu();
          renderItems();
          refreshQuote();
        })
      );
      box.querySelectorAll('[data-cinc]').forEach((b) =>
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.cinc);
          state.cart[idx].quantity = Math.min(25, state.cart[idx].quantity + 1);
          saveCart();
          renderMenu();
          renderItems();
          refreshQuote();
        })
      );
    }

    async function refreshQuote() {
      const qBox = host.querySelector('#quoteBreakdown');
      const rBox = host.querySelector('#redeemBox');
      try {
        const res = await api('/api/orders/quote', {
          method: 'POST',
          body: {
            items: state.cart.map((c) => ({
              menu_item_id: c.menu_item_id,
              portion_choice: c.portion_choice,
              quantity: c.quantity,
              item_notes: c.item_notes,
            })),
            deal_code: state.appliedDeal,
            guest_phone: host.querySelector('#guestPhoneInput').value.trim(),
            points_to_redeem: state.pointsToRedeem,
          },
        });
        const q = res.quote;
        state.guestPoints = res.guest_points_available || 0;
        rBox.innerHTML =
          state.guestPoints > 0
            ? `<label style="display:flex;align-items:center;gap:0.5rem;font-size:0.84rem;background:#ecfdf5;padding:0.55rem 0.75rem;border-radius:10px;border:1px solid #a7f3d0;color:#065f46">
                 <input type="checkbox" id="redeemToggle" ${state.pointsToRedeem > 0 ? 'checked' : ''} />
                 Redeem reward points (You have <strong>${state.guestPoints} pts</strong>)
               </label>`
            : '';
        const rt = rBox.querySelector('#redeemToggle');
        if (rt) {
          rt.addEventListener('change', () => {
            state.pointsToRedeem = rt.checked ? state.guestPoints : 0;
            refreshQuote();
          });
        }
        qBox.innerHTML = `
          <div class="bill-line"><span>Subtotal</span><span>${money(q.subtotal)}</span></div>
          ${q.discount_amount > 0 ? `<div class="bill-line" style="color:#15803d"><span>Deal (${esc(q.deal_code)})</span><span>−${money(q.discount_amount)}</span></div>` : ''}
          ${q.points_discount > 0 ? `<div class="bill-line" style="color:#15803d"><span>Points Redeemed (${q.points_redeemed} pts)</span><span>−${money(q.points_discount)}</span></div>` : ''}
          ${q.service_charge > 0 ? `<div class="bill-line"><span>Service Charge</span><span>${money(q.service_charge)}</span></div>` : ''}
          <div class="bill-line"><span>GST (${res.gst_percent}%)</span><span>${money(q.gst_amount)}</span></div>
          <div class="bill-line total"><span>Total (Server Verified)</span><span>${money(q.total_amount)}</span></div>
          <div style="font-size:0.74rem;color:#15803d;margin-top:0.35rem">★ Earn <strong>${q.points_earned} Khalo points</strong> when you pay!</div>
        `;
      } catch (err) {
        if (state.appliedDeal && err.message.toLowerCase().includes('promo')) {
          toast(err.message, 'warn');
          state.appliedDeal = '';
          host.querySelector('#promoInput').value = '';
          return refreshQuote();
        }
        qBox.innerHTML = `<div style="color:#b91c1c;font-size:0.84rem">${esc(err.message)}</div>`;
      }
    }

    host.querySelector('#applyPromoBtn').addEventListener('click', () => {
      state.appliedDeal = host.querySelector('#promoInput').value.trim().toUpperCase();
      refreshQuote();
    });
    host.querySelector('#guestPhoneInput').addEventListener('blur', () => refreshQuote());

    host.querySelector('#placeOrderBtn').addEventListener('click', async () => {
      const btn = host.querySelector('#placeOrderBtn');
      const guestName = host.querySelector('#guestNameInput').value.trim() || 'Guest';
      const guestPhone = host.querySelector('#guestPhoneInput').value.trim();
      const allergyNote = host.querySelector('#allergyNoteInput').value.trim();

      state.guestName = guestName;
      localStorage.setItem('khalo_guest_name', guestName);
      if (guestPhone) localStorage.setItem('khalo_guest_phone', guestPhone);

      btn.disabled = true;
      btn.textContent = 'Placing order...';
      try {
        const res = await api('/api/orders', {
          method: 'POST',
          body: {
            table_code: tableCode,
            guest_name: guestName,
            guest_phone: guestPhone || undefined,
            deal_code: state.appliedDeal || undefined,
            points_to_redeem: state.pointsToRedeem,
            allergy_note: allergyNote || undefined,
            items: state.cart.map((c) => ({
              menu_item_id: c.menu_item_id,
              portion_choice: c.portion_choice,
              quantity: c.quantity,
              item_notes: c.item_notes,
            })),
          },
        });
        state.cart = [];
        state.appliedDeal = '';
        state.pointsToRedeem = 0;
        saveCart();
        upsertOrder(res.order);
        updateOrderBadge();
        renderMenu();
        closeModal();
        toast(`Order ${res.order.order_code} placed! Staff is confirming it.`, 'success');
        switchView('orders');
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = `Place Order to Table ${tableCode}`;
      }
    });

    renderItems();
    refreshQuote();
  }

  // ---------- Live Orders, Split Bill, Demo Payment, Receipt & Review ----------
  function renderOrders() {
    const el = document.getElementById('ordersList');
    if (!state.orders.length) {
      el.innerHTML = `<div class="order-card" style="text-align:center;padding:2.2rem">
        <h3>No orders yet for ${esc(tableCode)}</h3>
        <p style="color:var(--text-muted)">Pick a delicious Pune dish from the menu to get started.</p>
        <button class="btn btn-primary btn-sm" id="goMenuBtn">Browse Menu</button>
      </div>`;
      el.querySelector('#goMenuBtn')?.addEventListener('click', () => switchView('menu'));
      return;
    }

    const stepOrder = ['pending', 'accepted', 'preparing', 'ready', 'served'];
    el.innerHTML = state.orders
      .map((o) => {
        const idx = o.status === 'paid' ? 5 : stepOrder.indexOf(o.status);
        const isPaid = o.payment_status === 'paid_demo';
        return `
        <article class="order-card">
          <div class="order-card-head">
            <div>
              <strong class="mono" style="font-size:1rem">${esc(o.order_code)}</strong>
              <div style="font-size:0.78rem;color:var(--text-muted)">Table ${esc(o.table_code)} · ${new Date(o.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
            </div>
            <span class="chip ${isPaid ? 'chip-green' : o.status === 'ready' ? 'chip-green' : 'chip-saffron'}">${esc(isPaid ? 'Paid (Demo)' : formatStatusLabel(o.status))}</span>
          </div>

          <div class="tracker-steps">
            ${['Placed', 'Accepted', 'Cooking', 'Ready', 'Served']
              .map((lbl, i) => `<div class="t-step ${i < idx ? 'done' : i === idx ? 'active' : ''}"><div class="t-dot"></div>${lbl}</div>`)
              .join('')}
          </div>

          ${o.allergy_note ? `<div class="allergy-banner" style="margin-bottom:0.7rem"><span>⚠</span><div><strong>Allergy note sent:</strong> ${esc(o.allergy_note)}</div></div>` : ''}

          <div style="margin-bottom:0.7rem">
            ${o.items
              .map(
                (it) => `<div class="bill-line">
                  <span>${it.quantity}× ${esc(it.item_name)} <small style="color:var(--text-muted)">(${esc(it.portion_choice)} · ${esc(it.item_status)})</small></span>
                  <span>${money(it.line_total)}</span>
                </div>`
              )
              .join('')}
          </div>

          <div class="bill-line"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
          ${o.discount_amount > 0 ? `<div class="bill-line" style="color:#15803d"><span>Discount (${esc(o.deal_code)})</span><span>−${money(o.discount_amount)}</span></div>` : ''}
          ${o.points_discount > 0 ? `<div class="bill-line" style="color:#15803d"><span>Points Used</span><span>−${money(o.points_discount)}</span></div>` : ''}
          <div class="bill-line"><span>GST</span><span>${money(o.gst_amount)}</span></div>
          ${o.tip_amount > 0 ? `<div class="bill-line"><span>Tip</span><span>${money(o.tip_amount)}</span></div>` : ''}
          <div class="bill-line total"><span>Total</span><span>${money(o.total_amount)}</span></div>

          <div style="display:flex;flex-wrap:wrap;gap:0.55rem;margin-top:0.9rem">
            ${
              !isPaid && o.status !== 'cancelled' && o.payment_status !== 'cash_requested'
                ? `<button class="btn btn-primary btn-sm" data-pay-order="${o.id}">Split Bill, Tip &amp; Demo Pay</button>`
                : o.payment_status === 'cash_requested'
                  ? `<span class="chip chip-amber">Cash bill requested — staff on the way</span>`
                  : ''
            }
            <button class="btn btn-ghost btn-sm" data-receipt="${esc(o.order_code)}">View Receipt</button>
            <button class="btn btn-ghost btn-sm" data-review="${o.id}">★ One-Tap Review</button>
          </div>
        </article>`;
      })
      .join('');

    el.querySelectorAll('[data-pay-order]').forEach((b) =>
      b.addEventListener('click', () => {
        const order = state.orders.find((o) => o.id === Number(b.dataset.payOrder));
        if (order) openPaymentModal(order);
      })
    );
    el.querySelectorAll('[data-receipt]').forEach((b) =>
      b.addEventListener('click', () => openReceiptModal(b.dataset.receipt))
    );
    el.querySelectorAll('[data-review]').forEach((b) =>
      b.addEventListener('click', () => openReviewModal(Number(b.dataset.review)))
    );
  }

  // ---------- Split Bill, Tip & Demo Payment ----------
  function openPaymentModal(order) {
    let split = 1;
    let tipPct = 0;
    let method = 'upi';
    const taxable = Math.max(0, order.subtotal - order.discount_amount - order.points_discount);

    const host = openModal(`
      <div class="modal-head">
        <h2>Pay Bill · ${esc(order.order_code)}</h2>
        <button class="close-x" data-close-modal>×</button>
      </div>
      <div class="allergy-banner" style="background:#fef2f2;border-color:#fca5a5;color:#991b1b;margin-bottom:0.85rem">
        <span>ℹ</span><div><strong>DEMO PAYMENT ONLY:</strong> No real money will be charged. Test UPI, Card, or Cash freely.</div>
      </div>

      <label style="font-size:0.8rem;font-weight:700">Split Bill Evenly</label>
      <div class="seg-row" id="splitRow">
        ${[1, 2, 3, 4, 5, 6].map((n) => `<button class="seg-btn ${n === 1 ? 'active' : ''}" data-split="${n}">${n === 1 ? 'Full' : `${n} Guests`}</button>`).join('')}
      </div>

      <label style="font-size:0.8rem;font-weight:700">Add Tip for Pune Team</label>
      <div class="seg-row" id="tipRow">
        ${[0, 5, 10, 15].map((p) => `<button class="seg-btn ${p === 0 ? 'active' : ''}" data-tip="${p}">${p === 0 ? 'No Tip' : `${p}%`}</button>`).join('')}
      </div>

      <label style="font-size:0.8rem;font-weight:700">Payment Method (Demo)</label>
      <div class="seg-row" id="methodRow">
        <button class="seg-btn active" data-method="upi">UPI (GPay / PhonePe)</button>
        <button class="seg-btn" data-method="card">Card</button>
        <button class="seg-btn" data-method="cash">Cash at Table</button>
      </div>

      <div id="methodPreview" style="background:var(--paper-50);border:1px solid var(--paper-200);border-radius:14px;padding:0.85rem;margin-bottom:0.85rem;font-size:0.84rem"></div>

      <div id="paySummary" style="background:#fff7ed;border:1px solid #fdba74;border-radius:14px;padding:0.85rem;margin-bottom:1rem"></div>

      <button class="btn btn-primary btn-block" id="confirmDemoPayBtn">Complete Demo Payment</button>
    `);

    function update() {
      const tip = Math.round(((taxable * tipPct) / 100) * 100) / 100;
      const total = Math.round((taxable + order.service_charge + order.gst_amount + tip) * 100) / 100;
      const perPerson = Math.round((total / split) * 100) / 100;

      host.querySelector('#paySummary').innerHTML = `
        <div class="bill-line"><span>Bill + GST</span><span>${money(total - tip)}</span></div>
        <div class="bill-line"><span>Tip (${tipPct}%)</span><span>${money(tip)}</span></div>
        <div class="bill-line total"><span>Final Total</span><span>${money(total)}</span></div>
        ${split > 1 ? `<div style="text-align:right;font-weight:800;color:#b8440a;margin-top:0.25rem">Each person pays ${money(perPerson)} (÷ ${split})</div>` : ''}
      `;
      const prev = host.querySelector('#methodPreview');
      if (method === 'upi') {
        prev.innerHTML = `<strong>Demo UPI ID:</strong> <span class="mono">khalo.pune@demo-upi</span><br/>Tap below to simulate instant UPI approval.`;
      } else if (method === 'card') {
        prev.innerHTML = `<strong>Demo Card:</strong> <span class="mono">•••• •••• •••• 4242</span> (Mock test card, no charge).`;
      } else {
        prev.innerHTML = `<strong>Cash Request:</strong> Flags Table ${esc(tableCode)} on the Staff Floor Map so a server collects cash.`;
      }
      host.querySelector('#confirmDemoPayBtn').textContent =
        method === 'cash' ? `Request Cash Bill (${money(total)})` : `Pay Demo ${money(total)} via ${method.toUpperCase()}`;
    }

    host.querySelectorAll('[data-split]').forEach((b) =>
      b.addEventListener('click', () => {
        split = Number(b.dataset.split);
        host.querySelectorAll('[data-split]').forEach((x) => x.classList.toggle('active', Number(x.dataset.split) === split));
        update();
      })
    );
    host.querySelectorAll('[data-tip]').forEach((b) =>
      b.addEventListener('click', () => {
        tipPct = Number(b.dataset.tip);
        host.querySelectorAll('[data-tip]').forEach((x) => x.classList.toggle('active', Number(x.dataset.tip) === tipPct));
        update();
      })
    );
    host.querySelectorAll('[data-method]').forEach((b) =>
      b.addEventListener('click', () => {
        method = b.dataset.method;
        host.querySelectorAll('[data-method]').forEach((x) => x.classList.toggle('active', x.dataset.method === method));
        update();
      })
    );

    host.querySelector('#confirmDemoPayBtn').addEventListener('click', async () => {
      const btn = host.querySelector('#confirmDemoPayBtn');
      btn.disabled = true;
      try {
        const res = await api(`/api/orders/${order.id}/pay-demo`, {
          method: 'POST',
          body: { method, tip_percent: tipPct, split_count: split },
        });
        upsertOrder(res.order);
        if (res.new_points_balance !== null) {
          state.guestPoints = res.new_points_balance;
          document.getElementById('pointsHeaderBadge').textContent = `${state.guestPoints} pts`;
        }
        renderOrders();
        updateOrderBadge();
        closeModal();
        toast(
          method === 'cash'
            ? 'Cash bill requested! Staff notified.'
            : `Demo payment successful! Ref: ${res.order.payment_ref}`,
          'success'
        );
        if (method !== 'cash') openReceiptModal(res.order.order_code);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    });

    update();
  }

  // ---------- Receipt Modal ----------
  async function openReceiptModal(orderCode) {
    try {
      const data = await api(`/api/orders/receipt/${encodeURIComponent(orderCode)}`);
      const o = data.order;
      const r = data.restaurant;
      const host = openModal(`
        <div class="modal-head">
          <h2>GST Receipt</h2>
          <button class="close-x" data-close-modal>×</button>
        </div>
        <div id="receiptPrintArea" class="receipt-paper">
          <h3>${esc(r.name)}</h3>
          <div style="text-align:center;color:#666;font-size:0.74rem">${esc(r.address)}<br/>Tel: ${esc(r.phone)} · GSTIN: ${esc(r.gstin)}</div>
          <div class="receipt-demo-stamp">${esc(data.demo_notice)}</div>
          <div style="border-top:1px dashed #ccc;padding-top:0.55rem;margin-bottom:0.55rem">
            <div>Order: <strong>${esc(o.order_code)}</strong> · Table: <strong>${esc(o.table_code)}</strong></div>
            <div>Date: ${new Date(o.created_at).toLocaleString('en-IN')}</div>
            <div>Method: ${esc((o.payment_method || 'pending').toUpperCase())} ${o.payment_ref ? `(${esc(o.payment_ref)})` : ''}</div>
          </div>
          <div style="border-top:1px dashed #ccc;padding:0.5rem 0">
            ${o.items.map((it) => `<div style="display:flex;justify-content:space-between"><span>${it.quantity}x ${esc(it.item_name)}</span><span>${money(it.line_total)}</span></div>`).join('')}
          </div>
          <div style="border-top:1px dashed #ccc;padding-top:0.5rem">
            <div style="display:flex;justify-content:space-between"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
            ${o.discount_amount > 0 ? `<div style="display:flex;justify-content:space-between"><span>Deal Discount</span><span>-${money(o.discount_amount)}</span></div>` : ''}
            ${o.points_discount > 0 ? `<div style="display:flex;justify-content:space-between"><span>Points Redeemed</span><span>-${money(o.points_discount)}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between"><span>GST (${r.gst_percent}%)</span><span>${money(o.gst_amount)}</span></div>
            ${o.tip_amount > 0 ? `<div style="display:flex;justify-content:space-between"><span>Tip</span><span>${money(o.tip_amount)}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;font-weight:800;font-size:1rem;margin-top:0.4rem"><span>GRAND TOTAL</span><span>${money(o.total_amount)}</span></div>
            ${o.split_count > 1 ? `<div style="text-align:right;margin-top:0.2rem">Split ${o.split_count} ways: ${money(o.total_amount / o.split_count)} each</div>` : ''}
          </div>
          <div style="text-align:center;margin-top:0.8rem;color:#666">Points Earned: ★ ${o.points_earned}<br/>Dhanyawad! Visit Khalo Pune again.</div>
        </div>
        <div style="display:flex;gap:0.6rem;margin-top:1rem">
          <button class="btn btn-dark btn-block" id="printReceiptBtn">Print / Save PDF</button>
          <button class="btn btn-primary btn-block" id="receiptReviewBtn">One-Tap Review</button>
        </div>
      `);
      host.querySelector('#printReceiptBtn').addEventListener('click', () => window.print());
      host.querySelector('#receiptReviewBtn').addEventListener('click', () => {
        closeModal();
        openReviewModal(o.id);
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ---------- One-Tap Review ----------
  function openReviewModal(orderId = null) {
    let rating = 5;
    const selectedTags = new Set();
    const tags = ['Loved the spice', 'Fast service', 'Great ambience', 'Value for money', 'Must-try desserts', 'Friendly staff'];
    const host = openModal(`
      <div class="modal-head">
        <h2>Rate Your Khalo Meal</h2>
        <button class="close-x" data-close-modal>×</button>
      </div>
      <div class="star-row">
        ${[1, 2, 3, 4, 5].map((n) => `<button class="star-btn active" data-star="${n}" aria-label="${n} stars">★</button>`).join('')}
      </div>
      <div class="seg-row" style="justify-content:center">
        ${tags.map((t) => `<button class="seg-btn" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}
      </div>
      <div class="field">
        <label>Short note (optional)</label>
        <textarea id="revComment" rows="2" maxlength="320" placeholder="Tell our Pune chefs what stood out..."></textarea>
      </div>
      <button class="btn btn-primary btn-block" id="submitReviewBtn">Submit Review</button>
    `);

    host.querySelectorAll('[data-star]').forEach((b) =>
      b.addEventListener('click', () => {
        rating = Number(b.dataset.star);
        host.querySelectorAll('[data-star]').forEach((x) => x.classList.toggle('active', Number(x.dataset.star) <= rating));
      })
    );
    host.querySelectorAll('[data-tag]').forEach((b) =>
      b.addEventListener('click', () => {
        const t = b.dataset.tag;
        if (selectedTags.has(t)) selectedTags.delete(t);
        else selectedTags.add(t);
        b.classList.toggle('active', selectedTags.has(t));
      })
    );
    host.querySelector('#submitReviewBtn').addEventListener('click', async () => {
      try {
        const res = await api('/api/public/reviews', {
          method: 'POST',
          body: {
            order_id: orderId,
            table_code: tableCode,
            guest_name: state.guestName || 'Guest',
            rating,
            tags: [...selectedTags],
            comment: host.querySelector('#revComment').value.trim(),
          },
        });
        toast(res.message || 'Thank you!', 'success');
        closeModal();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  // ---------- Call Waiter ----------
  function openWaiterModal() {
    const reasons = [
      { id: 'water', label: '💧 Drinking Water' },
      { id: 'cutlery', label: '🍴 Cutlery & Tissue' },
      { id: 'allergy_help', label: '⚠ Allergy Question' },
      { id: 'bill', label: '🧾 Bring the Bill' },
      { id: 'assistance', label: '👋 General Help' },
    ];
    let reason = 'assistance';
    const host = openModal(`
      <div class="modal-head">
        <h2>Call Waiter · ${esc(tableCode)}</h2>
        <button class="close-x" data-close-modal>×</button>
      </div>
      <div class="seg-row">
        ${reasons.map((r) => `<button class="seg-btn ${r.id === reason ? 'active' : ''}" data-reason="${r.id}">${r.label}</button>`).join('')}
      </div>
      <div class="field">
        <label>Optional message</label>
        <input id="waiterMsg" maxlength="160" placeholder="e.g. Need 2 extra glasses & confirm peanut-free..." />
      </div>
      <button class="btn btn-primary btn-block" id="sendWaiterBtn">Send Alert to Floor Team</button>
    `);
    host.querySelectorAll('[data-reason]').forEach((b) =>
      b.addEventListener('click', () => {
        reason = b.dataset.reason;
        host.querySelectorAll('[data-reason]').forEach((x) => x.classList.toggle('active', x.dataset.reason === reason));
      })
    );
    host.querySelector('#sendWaiterBtn').addEventListener('click', async () => {
      try {
        await api('/api/public/waiter-call', {
          method: 'POST',
          body: { table_code: tableCode, reason, message: host.querySelector('#waiterMsg').value.trim() },
        });
        toast('Waiter notified! Someone will be right at your table.', 'success');
        closeModal();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  // ---------- Wi-Fi Details Modal ----------
  async function openWifiModal() {
    try {
      const w = await api('/api/public/wifi');
      const host = openModal(`
        <div class="modal-head">
          <h2>Complimentary Wi-Fi</h2>
          <button class="close-x" data-close-modal>×</button>
        </div>
        <p style="margin-top:0;color:var(--text-muted);font-size:0.88rem">${esc(w.wifi_note || 'Enjoy fast guest Wi-Fi while dining.')}</p>
        <div style="background:var(--paper-50);border:1px solid var(--paper-200);border-radius:16px;padding:1rem;margin-bottom:1rem">
          <div style="font-size:0.75rem;color:var(--text-muted)">Network Name (SSID)</div>
          <div class="mono" style="font-size:1.15rem;font-weight:800;margin-bottom:0.8rem">${esc(w.wifi_ssid)}</div>
          <div style="font-size:0.75rem;color:var(--text-muted)">Password</div>
          <div class="mono" style="font-size:1.15rem;font-weight:800">${esc(w.wifi_password)}</div>
        </div>
        <button class="btn btn-primary btn-block" id="copyWifiBtn">Copy Password</button>
      `);
      host.querySelector('#copyWifiBtn').addEventListener('click', () => {
        navigator.clipboard?.writeText(w.wifi_password).catch(() => {});
        toast('Wi-Fi password copied!', 'success');
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ---------- Rewards Lookup Modal ----------
  function openRewardsModal() {
    const host = openModal(`
      <div class="modal-head">
        <h2>Khalo Reward Points</h2>
        <button class="close-x" data-close-modal>×</button>
      </div>
      <p style="margin-top:0;font-size:0.86rem;color:var(--text-muted)">
        Earn 1 point for every ${money(state.settings?.spend_per_point || 20)} spent. Redeem up to ${state.settings?.max_redeem_percent || 25}% of your bill!
      </p>
      <div style="display:flex;gap:0.5rem;margin-bottom:0.9rem">
        <input id="rewardsPhoneInput" maxlength="10" value="${esc(state.guestPhone)}" placeholder="10-digit mobile number" style="flex:1;padding:0.62rem 0.85rem;border-radius:10px;border:1px solid var(--paper-200)" />
        <button class="btn btn-dark btn-sm" id="checkPointsBtn">Check</button>
      </div>
      <div id="rewardsResult" style="background:var(--paper-50);border-radius:14px;padding:1rem;text-align:center;border:1px solid var(--paper-200)">
        <strong style="font-family:var(--font-display);font-size:2rem;color:var(--khalo-saffron-deep)">${state.guestPoints} pts</strong>
        <div style="font-size:0.82rem;color:var(--text-muted)">Worth ${money(state.guestPoints * (state.settings?.point_value_inr || 1))} off dine-in</div>
      </div>
    `);
    host.querySelector('#checkPointsBtn').addEventListener('click', async () => {
      const g = await refreshRewards(host.querySelector('#rewardsPhoneInput').value.trim());
      if (g) {
        host.querySelector('#rewardsResult').innerHTML = `
          <div style="font-weight:700">${esc(g.name)}</div>
          <strong style="font-family:var(--font-display);font-size:2rem;color:var(--khalo-saffron-deep)">${g.points_balance} pts</strong>
          <div style="font-size:0.82rem;color:var(--text-muted)">Visits: ${g.total_visits} · Spent: ${money(g.total_spent)}</div>`;
      }
    });
  }

  // ---------- AI Dish Recommender (Rule-Based + Mandatory Allergy Notice) ----------
  function openAiModal() {
    const tastes = new Set();
    const allergies = new Set();
    const host = openModal(`
      <div class="modal-head">
        <h2>✦ Khalo AI Dish Guide</h2>
        <button class="close-x" data-close-modal>×</button>
      </div>
      <div class="allergy-banner" style="margin-bottom:0.9rem">
        <span>⚠</span><div><strong>Important:</strong> Rule-based recommendations exclude listed allergens, but <strong>always confirm allergies with staff</strong> before ordering.</div>
      </div>
      <label style="font-size:0.8rem;font-weight:700">What flavors are you craving?</label>
      <div class="seg-row">
        ${['spicy', 'tangy', 'smoky', 'comfort', 'sweet', 'light'].map((t) => `<button class="seg-btn" data-taste="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
      </div>
      <label style="font-size:0.8rem;font-weight:700">Exclude listed allergens:</label>
      <div class="seg-row">
        ${['peanuts', 'dairy', 'gluten', 'nuts', 'shellfish', 'sesame'].map((a) => `<button class="seg-btn" data-all="${a}">No ${a}</button>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem;margin-bottom:0.8rem">
        <div class="field" style="margin:0">
          <label>Max Budget per Dish (₹)</label>
          <input id="aiBudget" type="number" value="400" min="50" max="3000" />
        </div>
        <div class="field" style="margin:0">
          <label>Diet Preference</label>
          <select id="aiVeg"><option value="0">Veg &amp; Non-Veg</option><option value="1">Pure Veg Only</option></select>
        </div>
      </div>
      <div class="field">
        <label>Tell us more (optional)</label>
        <input id="aiNotes" placeholder="e.g. something fiery & comforting, or light drink" />
      </div>
      <button class="btn btn-primary btn-block" id="runAiBtn">Recommend Dishes</button>
      <div id="aiResults" style="margin-top:1rem"></div>
    `);

    host.querySelectorAll('[data-taste]').forEach((b) =>
      b.addEventListener('click', () => {
        const t = b.dataset.taste;
        if (tastes.has(t)) tastes.delete(t);
        else tastes.add(t);
        b.classList.toggle('active', tastes.has(t));
      })
    );
    host.querySelectorAll('[data-all]').forEach((b) =>
      b.addEventListener('click', () => {
        const a = b.dataset.all;
        if (allergies.has(a)) allergies.delete(a);
        else allergies.add(a);
        b.classList.toggle('active', allergies.has(a));
      })
    );
    host.querySelector('#runAiBtn').addEventListener('click', async () => {
      const box = host.querySelector('#aiResults');
      box.innerHTML = 'Finding best matches...';
      try {
        const data = await api('/api/ai/recommend', {
          method: 'POST',
          body: {
            tastes: [...tastes],
            allergies: [...allergies],
            budget: Number(host.querySelector('#aiBudget').value) || 400,
            vegOnly: host.querySelector('#aiVeg').value === '1',
            notes: host.querySelector('#aiNotes').value.trim(),
          },
        });
        box.innerHTML = `
          <div style="font-size:0.84rem;font-weight:600;margin-bottom:0.55rem">${esc(data.summary)}</div>
          ${data.recommendations
            .map(
              (r) => `
            <div class="ai-rec-card">
              <div class="ai-rec-thumb">${dishVisual(r)}</div>
              <div style="flex:1;min-width:0">
                <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
                  <span class="diet-mark ${r.is_veg ? '' : 'nonveg'}"></span>
                  <strong>${esc(r.name)}</strong>
                  <span class="chip chip-green">${r.match_score}% match</span>
                </div>
                <div style="font-size:0.74rem;color:var(--text-muted);margin:0.15rem 0">${esc(r.match_reasons.join(' · '))}</div>
                <div style="font-weight:700;font-size:0.86rem">${money(r.price)}</div>
              </div>
              <button class="btn btn-primary btn-sm" data-ai-add="${r.id}">+ Add</button>
            </div>`
            )
            .join('')}
          <div class="allergy-banner" style="margin-top:0.65rem"><span>⚠</span><div>${esc(data.allergy_warning)}</div></div>
        `;
        box.querySelectorAll('[data-ai-add]').forEach((btn) =>
          btn.addEventListener('click', () => {
            const it = state.menu.find((m) => m.id === Number(btn.dataset.aiAdd));
            if (it) {
              addToCart(it, 'regular');
              toast(`Added ${it.name} to cart!`, 'success');
            }
          })
        );
      } catch (err) {
        box.innerHTML = `<div style="color:#b91c1c">${esc(err.message)}</div>`;
      }
    });
  }

  // Wire header & quick action triggers
  ['callWaiterBtn', 'quickWaiter'].forEach((id) => document.getElementById(id)?.addEventListener('click', openWaiterModal));
  ['wifiBtn', 'quickWifi'].forEach((id) => document.getElementById(id)?.addEventListener('click', openWifiModal));
  document.getElementById('rewardsBtn')?.addEventListener('click', openRewardsModal);
  ['aiBtn', 'quickAi'].forEach((id) => document.getElementById(id)?.addEventListener('click', openAiModal));
  document.getElementById('quickGame')?.addEventListener('click', () => switchView('play'));
});
