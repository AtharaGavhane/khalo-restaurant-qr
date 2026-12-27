'use strict';

const express = require('express');
const { pool } = require('../db/pool');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { cleanTableCode, cleanText, isValidPhone, normalizePhone } = require('../middleware/validate');
const { generateOrderCode, generateDemoPayRef, safeJsonParse, round2 } = require('../utils/helpers');
const { calculateOrderTotals, recalculateBillWithTipAndSplit } = require('../utils/pricing');

const router = express.Router();

async function hydrateOrders(conn, orderRows) {
  if (!orderRows.length) return [];
  const ids = orderRows.map((o) => o.id);
  const placeholders = ids.map(() => '?').join(',');
  const [itemRows] = await conn.query(
    `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
    ids
  );
  const byOrder = new Map();
  for (const it of itemRows) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    byOrder.get(it.order_id).push({
      ...it,
      unit_price: Number(it.unit_price),
      line_total: Number(it.line_total),
      is_veg: Boolean(it.is_veg),
      allergens_snapshot: safeJsonParse(it.allergens_snapshot, []),
    });
  }
  return orderRows.map((o) => ({
    ...o,
    subtotal: Number(o.subtotal),
    discount_amount: Number(o.discount_amount),
    points_discount: Number(o.points_discount),
    service_charge: Number(o.service_charge),
    gst_amount: Number(o.gst_amount),
    tip_amount: Number(o.tip_amount),
    total_amount: Number(o.total_amount),
    items: byOrder.get(o.id) || [],
  }));
}

// Server-side quote preview for cart (never trusts client prices)
router.post(
  '/quote',
  asyncHandler(async (req, res) => {
    const conn = await pool.getConnection();
    try {
      const [[settings]] = await conn.query('SELECT * FROM settings WHERE id = 1 LIMIT 1');
      let guest = null;
      if (isValidPhone(req.body.guest_phone)) {
        const [gRows] = await conn.query('SELECT * FROM guests WHERE phone = ? LIMIT 1', [
          normalizePhone(req.body.guest_phone),
        ]);
        guest = gRows[0] || null;
      }

      const calc = await calculateOrderTotals({
        conn,
        itemsInput: req.body.items,
        dealCode: req.body.deal_code,
        pointsToRedeem: req.body.points_to_redeem,
        tipAmount: req.body.tip_amount,
        tipPercent: req.body.tip_percent,
        guest,
        settings,
      });

      res.json({
        quote: calc,
        guest_points_available: guest ? guest.points_balance : 0,
        gst_percent: Number(settings.gst_percent),
      });
    } finally {
      conn.release();
    }
  })
);

// Create a new table order (transaction + server-side price calc)
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const tableCode = cleanTableCode(req.body.table_code);
    if (!tableCode) throw new HttpError(400, 'Please scan a valid table QR code.');

    const guestName = cleanText(req.body.guest_name, 80) || 'Guest';
    const rawPhone = String(req.body.guest_phone || '').trim();
    const hasPhone = rawPhone.length > 0;
    if (hasPhone && !isValidPhone(rawPhone)) {
      throw new HttpError(400, 'Please enter a valid 10-digit mobile number for rewards.');
    }
    const guestPhone = hasPhone ? normalizePhone(rawPhone) : null;
    const notes = cleanText(req.body.notes, 300);
    const allergyNote = cleanText(req.body.allergy_note, 240);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [tables] = await conn.query('SELECT * FROM dining_tables WHERE table_code = ? LIMIT 1 FOR UPDATE', [
        tableCode,
      ]);
      if (!tables.length) throw new HttpError(404, `Table ${tableCode} not found.`);
      const table = tables[0];

      const [[settings]] = await conn.query('SELECT * FROM settings WHERE id = 1 LIMIT 1');

      let guest = null;
      if (guestPhone) {
        const [gRows] = await conn.query('SELECT * FROM guests WHERE phone = ? LIMIT 1 FOR UPDATE', [guestPhone]);
        if (gRows.length) {
          guest = gRows[0];
        } else {
          const [gIns] = await conn.query(
            'INSERT INTO guests (phone, name, points_balance, total_visits, total_spent) VALUES (?, ?, 0, 0, 0)',
            [guestPhone, guestName]
          );
          guest = { id: gIns.insertId, phone: guestPhone, name: guestName, points_balance: 0 };
        }
      }

      const calc = await calculateOrderTotals({
        conn,
        itemsInput: req.body.items,
        dealCode: req.body.deal_code,
        pointsToRedeem: req.body.points_to_redeem,
        tipAmount: req.body.tip_amount,
        tipPercent: req.body.tip_percent,
        guest,
        settings,
      });

      const orderCode = generateOrderCode();
      const [ordRes] = await conn.query(
        `INSERT INTO orders (
          order_code, table_id, table_code, guest_id, guest_name, guest_phone,
          status, notes, allergy_note, deal_code,
          subtotal, discount_amount, points_redeemed, points_discount,
          service_charge, gst_amount, tip_amount, total_amount, points_earned
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderCode,
          table.id,
          table.table_code,
          guest ? guest.id : null,
          guestName,
          guestPhone,
          notes || null,
          allergyNote || null,
          calc.deal_code,
          calc.subtotal,
          calc.discount_amount,
          calc.points_redeemed,
          calc.points_discount,
          calc.service_charge,
          calc.gst_amount,
          calc.tip_amount,
          calc.total_amount,
          calc.points_earned,
        ]
      );
      const orderId = ordRes.insertId;

      for (const li of calc.lineItems) {
        await conn.query(
          `INSERT INTO order_items (
            order_id, menu_item_id, item_name, portion_choice, unit_price,
            quantity, line_total, station, is_veg, allergens_snapshot, item_notes, item_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
          [
            orderId,
            li.menu_item_id,
            li.item_name,
            li.portion_choice,
            li.unit_price,
            li.quantity,
            li.line_total,
            li.station,
            li.is_veg,
            JSON.stringify(li.allergens_snapshot),
            li.item_notes,
          ]
        );
      }

      if (guest && calc.points_redeemed > 0) {
        await conn.query(
          'UPDATE guests SET points_balance = GREATEST(0, points_balance - ?) WHERE id = ?',
          [calc.points_redeemed, guest.id]
        );
      }

      await conn.query('UPDATE dining_tables SET status = "order_pending" WHERE id = ?', [table.id]);

      const [orderRows] = await conn.query('SELECT * FROM orders WHERE id = ?', [orderId]);
      const [hydrated] = await hydrateOrders(conn, orderRows);

      await conn.commit();

      const io = req.app.get('io');
      io.to('staff').emit('order:new', hydrated);
      io.to('staff').emit('floor:updated', { table_code: table.table_code, status: 'order_pending' });
      io.to(`table:${table.table_code}`).emit('order:updated', hydrated);

      res.status(201).json({ order: hydrated });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })
);

// Fetch active orders for a table
router.get(
  '/table/:tableCode',
  asyncHandler(async (req, res) => {
    const tableCode = cleanTableCode(req.params.tableCode);
    if (!tableCode) throw new HttpError(400, 'Invalid table code.');

    const [rows] = await pool.query(
      `SELECT * FROM orders
       WHERE table_code = ? AND status != 'cancelled'
       AND (payment_status != 'paid_demo' OR created_at >= DATE_SUB(NOW(), INTERVAL 4 HOUR))
       ORDER BY created_at DESC LIMIT 15`,
      [tableCode]
    );
    const orders = await hydrateOrders(pool, rows);
    res.json({ orders });
  })
);

// Fetch single receipt by orderCode
router.get(
  '/receipt/:orderCode',
  asyncHandler(async (req, res) => {
    const orderCode = cleanText(req.params.orderCode, 32).toUpperCase();
    const [rows] = await pool.query('SELECT * FROM orders WHERE order_code = ? LIMIT 1', [orderCode]);
    if (!rows.length) throw new HttpError(404, 'Order not found.');
    const [order] = await hydrateOrders(pool, rows);
    const [[settings]] = await pool.query('SELECT * FROM settings WHERE id = 1 LIMIT 1');
    res.json({
      order,
      restaurant: {
        name: settings.restaurant_name,
        tagline: settings.tagline,
        address: settings.address,
        phone: settings.phone,
        gstin: settings.gstin,
        gst_percent: Number(settings.gst_percent),
      },
      demo_notice: 'DEMO PAYMENT RECEIPT — NO REAL MONEY CHARGED',
    });
  })
);

// Demo payment (UPI / Card / Cash) with server-recalculated tip & split bill
router.post(
  '/:id/pay-demo',
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) throw new HttpError(400, 'Invalid order ID.');

    const method = ['upi', 'card', 'cash'].includes(req.body.method) ? req.body.method : 'upi';

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? LIMIT 1 FOR UPDATE', [orderId]);
      if (!rows.length) throw new HttpError(404, 'Order not found.');
      const order = rows[0];
      if (order.payment_status === 'paid_demo') {
        throw new HttpError(409, 'This order is already paid.');
      }

      const [[settings]] = await conn.query('SELECT * FROM settings WHERE id = 1 LIMIT 1');
      const bill = recalculateBillWithTipAndSplit(order, settings, {
        tipAmount: req.body.tip_amount,
        tipPercent: req.body.tip_percent,
        splitCount: req.body.split_count,
      });

      const payRef = generateDemoPayRef(method);
      const paymentStatus = method === 'cash' ? 'cash_requested' : 'paid_demo';
      const newOrderStatus = method === 'cash' ? order.status : 'paid';

      await conn.query(
        `UPDATE orders SET
          tip_amount = ?, total_amount = ?, split_count = ?,
          payment_status = ?, payment_method = ?, payment_ref = ?,
          status = ?, paid_at = ${method === 'cash' ? 'NULL' : 'NOW()'}
         WHERE id = ?`,
        [
          bill.tip_amount,
          bill.total_amount,
          bill.split_count,
          paymentStatus,
          method,
          payRef,
          newOrderStatus,
          order.id,
        ]
      );

      let updatedPoints = null;
      if (method !== 'cash' && order.guest_id) {
        await conn.query(
          `UPDATE guests SET
            points_balance = points_balance + ?,
            total_visits = total_visits + 1,
            total_spent = total_spent + ?
           WHERE id = ?`,
          [order.points_earned, bill.total_amount, order.guest_id]
        );
        const [[g]] = await conn.query('SELECT points_balance FROM guests WHERE id = ?', [order.guest_id]);
        updatedPoints = g ? g.points_balance : null;
      }

      // If cash requested, flag table for staff; if demo paid, mark available if no other active orders
      if (method === 'cash') {
        await conn.query('UPDATE dining_tables SET status = "bill_requested" WHERE id = ?', [order.table_id]);
      } else {
        const [[activeCount]] = await conn.query(
          `SELECT COUNT(*) AS cnt FROM orders WHERE table_id = ? AND id != ? AND status NOT IN ('paid','cancelled')`,
          [order.table_id, order.id]
        );
        if (!activeCount.cnt) {
          await conn.query('UPDATE dining_tables SET status = "available" WHERE id = ?', [order.table_id]);
        }
      }

      const [updatedRows] = await conn.query('SELECT * FROM orders WHERE id = ?', [order.id]);
      const [hydrated] = await hydrateOrders(conn, updatedRows);

      await conn.commit();

      const io = req.app.get('io');
      io.to(`table:${order.table_code}`).emit('order:updated', hydrated);
      io.to('staff').emit('order:updated', hydrated);
      io.to('staff').emit('floor:updated', {
        table_code: order.table_code,
        status: method === 'cash' ? 'bill_requested' : 'available',
      });

      res.json({
        order: hydrated,
        split_summary: {
          split_count: bill.split_count,
          per_person: round2(bill.per_person),
        },
        points_earned: order.points_earned,
        new_points_balance: updatedPoints,
        demo_notice: 'DEMO PAYMENT — NO REAL MONEY WAS CHARGED.',
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })
);

module.exports = router;
module.exports.hydrateOrders = hydrateOrders;
