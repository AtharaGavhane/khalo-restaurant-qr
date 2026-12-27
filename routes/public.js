'use strict';

const express = require('express');
const { pool } = require('../db/pool');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { cleanTableCode, cleanText, isValidPhone, normalizePhone } = require('../middleware/validate');
const { formatMenuItem, sanitizePublicSettings, safeJsonParse } = require('../utils/helpers');

const router = express.Router();

router.get(
  '/bootstrap',
  asyncHandler(async (req, res) => {
    const tableCode = cleanTableCode(req.query.table);
    const [[settingsRow]] = await pool.query('SELECT * FROM settings WHERE id = 1 LIMIT 1');
    const [categories] = await pool.query(
      'SELECT id, slug, name, description, sort_order FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    );
    const [menuRows] = await pool.query(
      `SELECT m.*, c.slug AS category_slug, c.name AS category_name
       FROM menu_items m
       JOIN categories c ON c.id = m.category_id
       WHERE c.is_active = 1
       ORDER BY m.sort_order ASC, m.id ASC`
    );
    const [deals] = await pool.query(
      `SELECT id, code, title, description, discount_type, discount_value, min_order_amount,
              max_discount_amount, veg_only, badge_text, valid_until
       FROM deals
       WHERE is_active = 1 AND (valid_until IS NULL OR valid_until >= CURDATE())
       ORDER BY id ASC`
    );
    const [tables] = await pool.query(
      'SELECT id, table_code, label, section, capacity, status FROM dining_tables ORDER BY table_code ASC'
    );

    let currentTable = null;
    if (tableCode) {
      currentTable = tables.find((t) => t.table_code === tableCode) || null;
    }

    const [recentReviews] = await pool.query(
      'SELECT table_code, guest_name, rating, tags, comment, created_at FROM reviews ORDER BY created_at DESC LIMIT 8'
    );

    res.json({
      settings: settingsRow ? sanitizePublicSettings(settingsRow) : null,
      categories,
      menu: menuRows.map(formatMenuItem),
      deals: deals.map((d) => ({
        ...d,
        discount_value: Number(d.discount_value),
        min_order_amount: Number(d.min_order_amount),
        max_discount_amount: d.max_discount_amount !== null ? Number(d.max_discount_amount) : null,
        veg_only: Boolean(d.veg_only),
      })),
      tables,
      currentTable,
      reviews: recentReviews.map((r) => ({ ...r, tags: safeJsonParse(r.tags, []) })),
    });
  })
);

router.get(
  '/menu',
  asyncHandler(async (_req, res) => {
    const [rows] = await pool.query(
      `SELECT m.*, c.slug AS category_slug, c.name AS category_name
       FROM menu_items m JOIN categories c ON c.id = m.category_id
       WHERE c.is_active = 1 ORDER BY m.sort_order ASC, m.id ASC`
    );
    res.json({ menu: rows.map(formatMenuItem) });
  })
);

router.get(
  '/deals',
  asyncHandler(async (_req, res) => {
    const [deals] = await pool.query(
      `SELECT * FROM deals WHERE is_active = 1 AND (valid_until IS NULL OR valid_until >= CURDATE()) ORDER BY id ASC`
    );
    res.json({ deals });
  })
);

router.get(
  '/wifi',
  asyncHandler(async (_req, res) => {
    const [[row]] = await pool.query(
      'SELECT wifi_ssid, wifi_password, wifi_note, restaurant_name FROM settings WHERE id = 1 LIMIT 1'
    );
    if (!row) throw new HttpError(404, 'Settings not configured.');
    res.json(row);
  })
);

router.get(
  '/rewards',
  asyncHandler(async (req, res) => {
    if (!isValidPhone(req.query.phone)) {
      throw new HttpError(400, 'Please enter a valid 10-digit mobile number.');
    }
    const phone = normalizePhone(req.query.phone);
    const [rows] = await pool.query(
      'SELECT id, phone, name, points_balance, total_visits, total_spent FROM guests WHERE phone = ? LIMIT 1',
      [phone]
    );
    if (!rows.length) {
      return res.json({ guest: { phone, name: 'New Guest', points_balance: 0, total_visits: 0, total_spent: 0, isNew: true } });
    }
    return res.json({ guest: { ...rows[0], total_spent: Number(rows[0].total_spent), isNew: false } });
  })
);

router.post(
  '/waiter-call',
  asyncHandler(async (req, res) => {
    const tableCode = cleanTableCode(req.body.table_code);
    if (!tableCode) throw new HttpError(400, 'Valid table code required.');

    const allowedReasons = ['water', 'cutlery', 'bill', 'allergy_help', 'assistance'];
    const reason = allowedReasons.includes(req.body.reason) ? req.body.reason : 'assistance';
    const message = cleanText(req.body.message, 200);

    const [tables] = await pool.query('SELECT id, table_code, label, section FROM dining_tables WHERE table_code = ? LIMIT 1', [
      tableCode,
    ]);
    if (!tables.length) throw new HttpError(404, 'Table not found.');
    const table = tables[0];

    const [result] = await pool.query(
      'INSERT INTO waiter_requests (table_id, table_code, reason, message, status) VALUES (?, ?, ?, ?, "open")',
      [table.id, table.table_code, reason, message || null]
    );

    await pool.query('UPDATE dining_tables SET status = "help_requested" WHERE id = ?', [table.id]);

    const alertPayload = {
      id: result.insertId,
      table_id: table.id,
      table_code: table.table_code,
      table_label: table.label,
      section: table.section,
      reason,
      message,
      status: 'open',
      created_at: new Date().toISOString(),
    };

    const io = req.app.get('io');
    io.to('staff').emit('waiter:called', alertPayload);
    io.to('staff').emit('floor:updated', { table_code: table.table_code, status: 'help_requested' });
    io.to(`table:${table.table_code}`).emit('table:help_ack', {
      status: 'open',
      reason,
      message: 'Our team has been notified and is heading to your table.',
    });

    res.status(201).json({ request: alertPayload });
  })
);

router.post(
  '/reviews',
  asyncHandler(async (req, res) => {
    const tableCode = cleanTableCode(req.body.table_code) || 'T01';
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new HttpError(400, 'Please pick a rating from 1 to 5.');
    }
    const orderId = req.body.order_id ? Number(req.body.order_id) : null;
    const guestName = cleanText(req.body.guest_name, 80) || 'Happy Guest';
    const comment = cleanText(req.body.comment, 380);
    const allowedTags = ['Loved the spice', 'Fast service', 'Great ambience', 'Value for money', 'Must-try desserts', 'Friendly staff'];
    const tags = Array.isArray(req.body.tags) ? req.body.tags.filter((t) => allowedTags.includes(t)).slice(0, 4) : [];

    const [result] = await pool.query(
      'INSERT INTO reviews (order_id, table_code, guest_name, rating, tags, comment) VALUES (?, ?, ?, ?, ?, ?)',
      [orderId && Number.isInteger(orderId) ? orderId : null, tableCode, guestName, rating, JSON.stringify(tags), comment || null]
    );

    const review = {
      id: result.insertId,
      table_code: tableCode,
      guest_name: guestName,
      rating,
      tags,
      comment,
      created_at: new Date().toISOString(),
    };
    req.app.get('io').to('staff').emit('review:new', review);

    res.status(201).json({ review, message: 'Thank you for rating Khalo! Dhanyawad!' });
  })
);

router.post(
  '/games/score',
  asyncHandler(async (req, res) => {
    const mode = req.body.mode === 'table_vs_table' ? 'table_vs_table' : 'solo';
    const tableX = cleanTableCode(req.body.table_x) || 'T01';
    const tableO = cleanTableCode(req.body.table_o) || (mode === 'solo' ? 'AI' : 'T02');
    const winner = cleanText(req.body.winner, 24) || 'draw';
    await pool.query('INSERT INTO game_scores (mode, table_x, table_o, winner) VALUES (?, ?, ?, ?)', [
      mode,
      tableX,
      tableO,
      winner,
    ]);
    res.status(201).json({ ok: true });
  })
);

module.exports = router;
