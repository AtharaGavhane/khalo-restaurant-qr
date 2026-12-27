'use strict';

const express = require('express');
const QRCode = require('qrcode');
const config = require('../config/env');
const { pool } = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const {
  ALLOWED_ALLERGENS,
  ALLOWED_TASTES,
  ALLOWED_STATIONS,
  ALLOWED_SECTIONS,
  cleanText,
  cleanTableCode,
  toMoney,
  toPositiveInt,
  sanitizeArray,
} = require('../middleware/validate');
const { formatMenuItem, getLocalLanIp } = require('../utils/helpers');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

// ---------- Sales Dashboard ----------
router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [[todayKpi]] = await pool.query(
      `SELECT
        COUNT(*) AS total_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'paid_demo' THEN total_amount ELSE 0 END), 0) AS revenue_paid,
        COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS gross_order_value,
        COALESCE(AVG(CASE WHEN status != 'cancelled' THEN total_amount ELSE NULL END), 0) AS avg_order_value,
        SUM(CASE WHEN status IN ('pending','accepted','preparing','ready') THEN 1 ELSE 0 END) AS active_orders
       FROM orders
       WHERE DATE(created_at) = CURDATE()`
    );

    const [[allTime]] = await pool.query(
      `SELECT
        COUNT(*) AS total_orders,
        COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS total_revenue
       FROM orders`
    );

    const [[avgRating]] = await pool.query(
      'SELECT COALESCE(AVG(rating), 0) AS avg_rating, COUNT(*) AS review_count FROM reviews'
    );

    const [topDishes] = await pool.query(
      `SELECT oi.item_name, SUM(oi.quantity) AS qty, SUM(oi.line_total) AS revenue, oi.is_veg
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status != 'cancelled'
       GROUP BY oi.menu_item_id, oi.item_name, oi.is_veg
       ORDER BY qty DESC
       LIMIT 6`
    );

    const [hourly] = await pool.query(
      `SELECT HOUR(created_at) AS hr, COUNT(*) AS orders, COALESCE(SUM(total_amount), 0) AS revenue
       FROM orders
       WHERE DATE(created_at) = CURDATE() AND status != 'cancelled'
       GROUP BY HOUR(created_at)
       ORDER BY hr ASC`
    );

    const [reviews] = await pool.query(
      'SELECT id, table_code, guest_name, rating, tags, comment, created_at FROM reviews ORDER BY created_at DESC LIMIT 10'
    );

    const [recentOrders] = await pool.query(
      `SELECT id, order_code, table_code, guest_name, status, payment_status, payment_method, total_amount, created_at
       FROM orders ORDER BY created_at DESC LIMIT 12`
    );

    const [[gameStats]] = await pool.query('SELECT COUNT(*) AS matches_played FROM game_scores');

    res.json({
      today: {
        total_orders: Number(todayKpi.total_orders || 0),
        revenue_paid: Number(todayKpi.revenue_paid || 0),
        gross_order_value: Number(todayKpi.gross_order_value || 0),
        avg_order_value: Number(todayKpi.avg_order_value || 0),
        active_orders: Number(todayKpi.active_orders || 0),
      },
      all_time: {
        total_orders: Number(allTime.total_orders || 0),
        total_revenue: Number(allTime.total_revenue || 0),
      },
      reviews_summary: {
        avg_rating: Math.round(Number(avgRating.avg_rating || 0) * 10) / 10,
        review_count: Number(avgRating.review_count || 0),
      },
      games_played: Number(gameStats.matches_played || 0),
      top_dishes: topDishes.map((d) => ({ ...d, qty: Number(d.qty), revenue: Number(d.revenue), is_veg: Boolean(d.is_veg) })),
      hourly: hourly.map((h) => ({ hr: Number(h.hr), orders: Number(h.orders), revenue: Number(h.revenue) })),
      reviews,
      recent_orders: recentOrders.map((o) => ({ ...o, total_amount: Number(o.total_amount) })),
    });
  })
);

// ---------- Menu Management ----------
router.get(
  '/menu',
  asyncHandler(async (_req, res) => {
    const [categories] = await pool.query('SELECT * FROM categories ORDER BY sort_order ASC, id ASC');
    const [items] = await pool.query(
      `SELECT m.*, c.slug AS category_slug, c.name AS category_name
       FROM menu_items m JOIN categories c ON c.id = m.category_id
       ORDER BY m.sort_order ASC, m.id ASC`
    );
    res.json({ categories, menu: items.map(formatMenuItem) });
  })
);

router.post(
  '/menu',
  asyncHandler(async (req, res) => {
    const name = cleanText(req.body.name, 120);
    const marathiName = cleanText(req.body.marathi_name, 120) || null;
    const description = cleanText(req.body.description, 600);
    const categoryId = Number(req.body.category_id);
    const price = toMoney(req.body.price, 50000);
    const largePrice = req.body.large_price !== '' && req.body.large_price !== null && req.body.large_price !== undefined
      ? toMoney(req.body.large_price, 50000)
      : null;

    if (!name || !categoryId || price === null || price <= 0) {
      throw new HttpError(400, 'Name, category, and a valid positive price are required.');
    }

    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
    const station = ALLOWED_STATIONS.includes(req.body.station) ? req.body.station : 'curry';
    const allergens = sanitizeArray(req.body.allergens, ALLOWED_ALLERGENS);
    const tasteTags = sanitizeArray(req.body.taste_tags, ALLOWED_TASTES);
    const spiceLevel = Math.min(3, Math.max(0, toPositiveInt(req.body.spice_level, 1, 3)));
    const prepMinutes = Math.min(120, Math.max(1, toPositiveInt(req.body.prep_minutes, 12, 120)));
    const portionLabel = cleanText(req.body.portion_label, 40) || 'Regular';
    const illustrationKey = cleanText(req.body.illustration_key, 40) || 'curry';
    const imageUrl = cleanText(req.body.image_url, 240) || null;

    const [result] = await pool.query(
      `INSERT INTO menu_items (
        category_id, slug, name, marathi_name, description, price, large_price, portion_label,
        is_veg, spice_level, allergens, taste_tags, station, prep_minutes,
        illustration_key, image_url, is_bestseller, is_chefs_pick, is_available
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        categoryId,
        slug,
        name,
        marathiName,
        description || 'Crafted fresh in our Pune kitchen.',
        price,
        largePrice,
        portionLabel,
        req.body.is_veg ? 1 : 0,
        spiceLevel,
        JSON.stringify(allergens),
        JSON.stringify(tasteTags),
        station,
        prepMinutes,
        illustrationKey,
        imageUrl,
        req.body.is_bestseller ? 1 : 0,
        req.body.is_chefs_pick ? 1 : 0,
        req.body.is_available !== false ? 1 : 0,
      ]
    );

    const [[row]] = await pool.query(
      `SELECT m.*, c.slug AS category_slug, c.name AS category_name
       FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?`,
      [result.insertId]
    );
    const item = formatMenuItem(row);
    req.app.get('io').emit('menu:updated', { action: 'create', item });
    res.status(201).json({ item });
  })
);

router.put(
  '/menu/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid item ID.');

    const name = cleanText(req.body.name, 120);
    const price = toMoney(req.body.price, 50000);
    const categoryId = Number(req.body.category_id);
    if (!name || !categoryId || price === null || price <= 0) {
      throw new HttpError(400, 'Name, category, and positive price are required.');
    }

    const largePrice = req.body.large_price !== '' && req.body.large_price !== null && req.body.large_price !== undefined
      ? toMoney(req.body.large_price, 50000)
      : null;
    const station = ALLOWED_STATIONS.includes(req.body.station) ? req.body.station : 'curry';

    await pool.query(
      `UPDATE menu_items SET
        category_id = ?, name = ?, marathi_name = ?, description = ?, price = ?, large_price = ?,
        portion_label = ?, is_veg = ?, spice_level = ?, allergens = ?, taste_tags = ?,
        station = ?, prep_minutes = ?, illustration_key = ?, image_url = ?,
        is_bestseller = ?, is_chefs_pick = ?, is_available = ?
       WHERE id = ?`,
      [
        categoryId,
        name,
        cleanText(req.body.marathi_name, 120) || null,
        cleanText(req.body.description, 600),
        price,
        largePrice,
        cleanText(req.body.portion_label, 40) || 'Regular',
        req.body.is_veg ? 1 : 0,
        Math.min(3, Math.max(0, toPositiveInt(req.body.spice_level, 1, 3))),
        JSON.stringify(sanitizeArray(req.body.allergens, ALLOWED_ALLERGENS)),
        JSON.stringify(sanitizeArray(req.body.taste_tags, ALLOWED_TASTES)),
        station,
        Math.min(120, Math.max(1, toPositiveInt(req.body.prep_minutes, 12, 120))),
        cleanText(req.body.illustration_key, 40) || 'curry',
        cleanText(req.body.image_url, 240) || null,
        req.body.is_bestseller ? 1 : 0,
        req.body.is_chefs_pick ? 1 : 0,
        req.body.is_available ? 1 : 0,
        id,
      ]
    );

    const [[row]] = await pool.query(
      `SELECT m.*, c.slug AS category_slug, c.name AS category_name
       FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?`,
      [id]
    );
    if (!row) throw new HttpError(404, 'Menu item not found.');
    const item = formatMenuItem(row);
    req.app.get('io').emit('menu:updated', { action: 'update', item });
    res.json({ item });
  })
);

router.delete(
  '/menu/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid item ID.');
    try {
      await pool.query('DELETE FROM menu_items WHERE id = ?', [id]);
    } catch (err) {
      if (err.code === 'ER_ROW_IS_REFERENCED_2') {
        await pool.query('UPDATE menu_items SET is_available = 0 WHERE id = ?', [id]);
        return res.json({ ok: true, archived: true, message: 'Dish has past orders, so it was marked unavailable instead of deleted.' });
      }
      throw err;
    }
    req.app.get('io').emit('menu:updated', { action: 'delete', id });
    res.json({ ok: true });
  })
);

// ---------- Deals Management ----------
router.get(
  '/deals',
  asyncHandler(async (_req, res) => {
    const [deals] = await pool.query('SELECT * FROM deals ORDER BY id DESC');
    res.json({
      deals: deals.map((d) => ({
        ...d,
        discount_value: Number(d.discount_value),
        min_order_amount: Number(d.min_order_amount),
        max_discount_amount: d.max_discount_amount !== null ? Number(d.max_discount_amount) : null,
        veg_only: Boolean(d.veg_only),
        is_active: Boolean(d.is_active),
      })),
    });
  })
);

router.post(
  '/deals',
  asyncHandler(async (req, res) => {
    const code = String(req.body.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
    const title = cleanText(req.body.title, 100);
    const description = cleanText(req.body.description, 220);
    const discountType = req.body.discount_type === 'flat' ? 'flat' : 'percent';
    const discountValue = toMoney(req.body.discount_value, 10000);
    if (!code || !title || discountValue === null || discountValue <= 0) {
      throw new HttpError(400, 'Promo code, title, and positive discount value are required.');
    }

    const [result] = await pool.query(
      `INSERT INTO deals (code, title, description, discount_type, discount_value, min_order_amount, max_discount_amount, veg_only, badge_text, is_active, valid_until)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        title,
        description || title,
        discountType,
        discountType === 'percent' ? Math.min(80, discountValue) : discountValue,
        toMoney(req.body.min_order_amount, 50000) || 0,
        req.body.max_discount_amount ? toMoney(req.body.max_discount_amount, 50000) : null,
        req.body.veg_only ? 1 : 0,
        cleanText(req.body.badge_text, 40) || (discountType === 'percent' ? `${discountValue}% OFF` : `₹${discountValue} OFF`),
        req.body.is_active !== false ? 1 : 0,
        req.body.valid_until || null,
      ]
    );
    const [[deal]] = await pool.query('SELECT * FROM deals WHERE id = ?', [result.insertId]);
    res.status(201).json({ deal });
  })
);

router.patch(
  '/deals/:id/toggle',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await pool.query('UPDATE deals SET is_active = NOT is_active WHERE id = ?', [id]);
    const [[deal]] = await pool.query('SELECT * FROM deals WHERE id = ?', [id]);
    if (!deal) throw new HttpError(404, 'Deal not found.');
    res.json({ deal });
  })
);

router.delete(
  '/deals/:id',
  asyncHandler(async (req, res) => {
    await pool.query('DELETE FROM deals WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  })
);

// ---------- Tables & QR Code Generator ----------
router.get(
  '/tables',
  asyncHandler(async (_req, res) => {
    const [tables] = await pool.query('SELECT * FROM dining_tables ORDER BY section ASC, table_code ASC');
    res.json({ tables, suggested_base_url: config.publicBaseUrl || `http://${getLocalLanIp()}:${config.port}` });
  })
);

router.post(
  '/tables',
  asyncHandler(async (req, res) => {
    const tableCode = cleanTableCode(req.body.table_code);
    const label = cleanText(req.body.label, 60) || `Table ${tableCode}`;
    const section = ALLOWED_SECTIONS.includes(req.body.section) ? req.body.section : 'Indoor AC';
    const capacity = Math.min(20, Math.max(1, toPositiveInt(req.body.capacity, 4, 20)));
    if (!tableCode) throw new HttpError(400, 'Valid table code (e.g. T13) is required.');

    const [result] = await pool.query(
      'INSERT INTO dining_tables (table_code, label, section, capacity, status) VALUES (?, ?, ?, ?, "available")',
      [tableCode, label, section, capacity]
    );
    const [[table]] = await pool.query('SELECT * FROM dining_tables WHERE id = ?', [result.insertId]);
    req.app.get('io').to('staff').emit('floor:updated', { table_code: tableCode, status: 'available' });
    res.status(201).json({ table });
  })
);

router.delete(
  '/tables/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    try {
      await pool.query('DELETE FROM dining_tables WHERE id = ?', [id]);
    } catch (err) {
      if (err.code === 'ER_ROW_IS_REFERENCED_2') {
        throw new HttpError(409, 'Cannot delete a table with order history.');
      }
      throw err;
    }
    res.json({ ok: true });
  })
);

// Generate real scannable QR code (SVG or PNG Data URL)
router.get(
  '/tables/:tableCode/qr',
  asyncHandler(async (req, res) => {
    const tableCode = cleanTableCode(req.params.tableCode);
    if (!tableCode) throw new HttpError(400, 'Invalid table code.');
    const [tables] = await pool.query('SELECT * FROM dining_tables WHERE table_code = ? LIMIT 1', [tableCode]);
    if (!tables.length) throw new HttpError(404, 'Table not found.');

    const baseOverride = String(req.query.baseUrl || '').trim().replace(/\/+$/, '');
    const safeBase = /^https?:\/\/[a-zA-Z0-9.:-]+$/.test(baseOverride)
      ? baseOverride
      : config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;

    const targetUrl = `${safeBase}/order?table=${encodeURIComponent(tableCode)}`;
    const qrSvg = await QRCode.toString(targetUrl, {
      type: 'svg',
      margin: 1,
      width: 320,
      color: { dark: '#1c1512', light: '#fffaf3' },
    });
    const qrDataUrl = await QRCode.toDataURL(targetUrl, {
      margin: 1,
      width: 480,
      color: { dark: '#1c1512', light: '#fffaf3' },
    });

    res.json({ table: tables[0], url: targetUrl, svg: qrSvg, dataUrl: qrDataUrl });
  })
);

// ---------- Restaurant & Wi-Fi Settings ----------
router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const [[row]] = await pool.query('SELECT * FROM settings WHERE id = 1 LIMIT 1');
    res.json({ settings: row });
  })
);

router.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const restaurantName = cleanText(req.body.restaurant_name, 120) || 'Khalo Kitchen';
    const tagline = cleanText(req.body.tagline, 180);
    const address = cleanText(req.body.address, 255);
    const phone = cleanText(req.body.phone, 40);
    const gstin = cleanText(req.body.gstin, 32);
    const gstPercent = Math.min(28, Math.max(0, Number(req.body.gst_percent) || 0));
    const serviceCharge = Math.min(20, Math.max(0, Number(req.body.service_charge_percent) || 0));
    const wifiSsid = cleanText(req.body.wifi_ssid, 80);
    const wifiPassword = cleanText(req.body.wifi_password, 80);
    const wifiNote = cleanText(req.body.wifi_note, 180);
    const spendPerPoint = Math.max(1, Number(req.body.spend_per_point) || 20);
    const pointValue = Math.max(0.1, Number(req.body.point_value_inr) || 1);
    const maxRedeemPct = Math.min(100, Math.max(0, Number(req.body.max_redeem_percent) || 25));

    await pool.query(
      `UPDATE settings SET
        restaurant_name = ?, tagline = ?, address = ?, phone = ?, gstin = ?,
        gst_percent = ?, service_charge_percent = ?,
        wifi_ssid = ?, wifi_password = ?, wifi_note = ?,
        spend_per_point = ?, point_value_inr = ?, max_redeem_percent = ?
       WHERE id = 1`,
      [
        restaurantName,
        tagline,
        address,
        phone,
        gstin,
        gstPercent,
        serviceCharge,
        wifiSsid,
        wifiPassword,
        wifiNote,
        spendPerPoint,
        pointValue,
        maxRedeemPct,
      ]
    );
    const [[row]] = await pool.query('SELECT * FROM settings WHERE id = 1 LIMIT 1');
    req.app.get('io').emit('settings:updated', {
      restaurant_name: row.restaurant_name,
      wifi_ssid: row.wifi_ssid,
      wifi_password: row.wifi_password,
      wifi_note: row.wifi_note,
      gst_percent: Number(row.gst_percent),
    });
    res.json({ settings: row, message: 'Settings saved successfully!' });
  })
);

module.exports = router;
