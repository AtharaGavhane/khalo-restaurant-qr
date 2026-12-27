'use strict';

const express = require('express');
const { pool } = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { hydrateOrders } = require('./orders');

const router = express.Router();

router.use(requireAuth, requireRole('staff', 'admin'));

// Live floor map overview: tables, active orders, open help requests
router.get(
  '/floor',
  asyncHandler(async (_req, res) => {
    const [tables] = await pool.query('SELECT * FROM dining_tables ORDER BY section ASC, table_code ASC');
    const [orderRows] = await pool.query(
      `SELECT * FROM orders
       WHERE status IN ('pending','accepted','preparing','ready','served')
       OR (payment_status = 'cash_requested' AND status != 'cancelled')
       ORDER BY FIELD(status, 'pending','ready','accepted','preparing','served'), created_at ASC`
    );
    const orders = await hydrateOrders(pool, orderRows);
    const [requests] = await pool.query(
      `SELECT wr.*, dt.label AS table_label, dt.section
       FROM waiter_requests wr
       JOIN dining_tables dt ON dt.id = wr.table_id
       WHERE wr.status IN ('open','acknowledged')
       ORDER BY wr.created_at ASC`
    );
    res.json({ tables, orders, requests });
  })
);

// One-tap accept order and send to kitchen stations
router.post(
  '/orders/:id/accept',
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) throw new HttpError(400, 'Invalid order ID.');

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? LIMIT 1 FOR UPDATE', [orderId]);
      if (!rows.length) throw new HttpError(404, 'Order not found.');
      const order = rows[0];
      if (order.status !== 'pending') {
        throw new HttpError(409, `Order is already "${order.status}".`);
      }

      await conn.query(
        'UPDATE orders SET status = "accepted", accepted_by = ?, accepted_at = NOW() WHERE id = ?',
        [req.user.id, order.id]
      );
      await conn.query('UPDATE dining_tables SET status = "preparing" WHERE id = ?', [order.table_id]);

      const [updatedRows] = await conn.query('SELECT * FROM orders WHERE id = ?', [order.id]);
      const [hydrated] = await hydrateOrders(conn, updatedRows);
      await conn.commit();

      const io = req.app.get('io');
      io.to('kitchen').emit('kds:new_ticket', hydrated);
      io.to('staff').emit('order:updated', hydrated);
      io.to('staff').emit('floor:updated', { table_code: order.table_code, status: 'preparing' });
      io.to(`table:${order.table_code}`).emit('order:updated', hydrated);

      res.json({ order: hydrated, message: `Order ${order.order_code} sent to kitchen!` });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })
);

// Reject / cancel pending order
router.post(
  '/orders/:id/cancel',
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) throw new HttpError(400, 'Invalid order ID.');

    const [rows] = await pool.query('SELECT * FROM orders WHERE id = ? LIMIT 1', [orderId]);
    if (!rows.length) throw new HttpError(404, 'Order not found.');
    const order = rows[0];
    if (order.payment_status === 'paid_demo') throw new HttpError(409, 'Paid orders cannot be cancelled.');

    await pool.query('UPDATE orders SET status = "cancelled" WHERE id = ?', [order.id]);
    const [[remaining]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM orders WHERE table_id = ? AND status NOT IN ("paid","cancelled")',
      [order.table_id]
    );
    const nextTableStatus = remaining.cnt > 0 ? 'occupied' : 'available';
    await pool.query('UPDATE dining_tables SET status = ? WHERE id = ?', [nextTableStatus, order.table_id]);

    const [updatedRows] = await pool.query('SELECT * FROM orders WHERE id = ?', [order.id]);
    const [hydrated] = await hydrateOrders(pool, updatedRows);

    const io = req.app.get('io');
    io.to('staff').emit('order:updated', hydrated);
    io.to('kitchen').emit('kds:updated', hydrated);
    io.to('staff').emit('floor:updated', { table_code: order.table_code, status: nextTableStatus });
    io.to(`table:${order.table_code}`).emit('order:updated', hydrated);

    res.json({ order: hydrated });
  })
);

// Mark order as served
router.post(
  '/orders/:id/served',
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) throw new HttpError(400, 'Invalid order ID.');

    await pool.query('UPDATE orders SET status = "served", served_at = NOW() WHERE id = ?', [orderId]);
    await pool.query('UPDATE order_items SET item_status = "served" WHERE order_id = ?', [orderId]);
    const [updatedRows] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!updatedRows.length) throw new HttpError(404, 'Order not found.');
    const [hydrated] = await hydrateOrders(pool, updatedRows);

    await pool.query('UPDATE dining_tables SET status = "occupied" WHERE id = ?', [hydrated.table_id]);

    const io = req.app.get('io');
    io.to('staff').emit('order:updated', hydrated);
    io.to('kitchen').emit('kds:updated', hydrated);
    io.to('staff').emit('floor:updated', { table_code: hydrated.table_code, status: 'occupied' });
    io.to(`table:${hydrated.table_code}`).emit('order:updated', hydrated);

    res.json({ order: hydrated });
  })
);

// Confirm demo cash payment collected by staff
router.post(
  '/orders/:id/confirm-cash',
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) throw new HttpError(400, 'Invalid order ID.');

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? LIMIT 1 FOR UPDATE', [orderId]);
      if (!rows.length) throw new HttpError(404, 'Order not found.');
      const order = rows[0];

      await conn.query(
        'UPDATE orders SET payment_status = "paid_demo", payment_method = "cash", status = "paid", paid_at = NOW() WHERE id = ?',
        [order.id]
      );
      if (order.guest_id && order.payment_status !== 'paid_demo') {
        await conn.query(
          'UPDATE guests SET points_balance = points_balance + ?, total_visits = total_visits + 1, total_spent = total_spent + ? WHERE id = ?',
          [order.points_earned, order.total_amount, order.guest_id]
        );
      }

      const [[remaining]] = await conn.query(
        'SELECT COUNT(*) AS cnt FROM orders WHERE table_id = ? AND id != ? AND status NOT IN ("paid","cancelled")',
        [order.table_id, order.id]
      );
      const nextStatus = remaining.cnt > 0 ? 'occupied' : 'available';
      await conn.query('UPDATE dining_tables SET status = ? WHERE id = ?', [nextStatus, order.table_id]);

      const [updatedRows] = await conn.query('SELECT * FROM orders WHERE id = ?', [order.id]);
      const [hydrated] = await hydrateOrders(conn, updatedRows);
      await conn.commit();

      const io = req.app.get('io');
      io.to('staff').emit('order:updated', hydrated);
      io.to('staff').emit('floor:updated', { table_code: order.table_code, status: nextStatus });
      io.to(`table:${order.table_code}`).emit('order:updated', hydrated);

      res.json({ order: hydrated });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })
);

// Update table status manually (e.g., Free table / Occupied)
router.patch(
  '/tables/:tableCode/status',
  asyncHandler(async (req, res) => {
    const tableCode = String(req.params.tableCode || '').trim().toUpperCase();
    const allowed = ['available', 'occupied', 'bill_requested', 'help_requested'];
    const status = allowed.includes(req.body.status) ? req.body.status : null;
    if (!status) throw new HttpError(400, 'Invalid table status.');

    const [result] = await pool.query('UPDATE dining_tables SET status = ? WHERE table_code = ?', [status, tableCode]);
    if (!result.affectedRows) throw new HttpError(404, 'Table not found.');

    req.app.get('io').to('staff').emit('floor:updated', { table_code: tableCode, status });
    res.json({ table_code: tableCode, status });
  })
);

// Resolve or acknowledge waiter call
router.post(
  '/requests/:id/resolve',
  asyncHandler(async (req, res) => {
    const reqId = Number(req.params.id);
    if (!Number.isInteger(reqId) || reqId <= 0) throw new HttpError(400, 'Invalid request ID.');

    const [rows] = await pool.query('SELECT * FROM waiter_requests WHERE id = ? LIMIT 1', [reqId]);
    if (!rows.length) throw new HttpError(404, 'Help request not found.');
    const wr = rows[0];

    await pool.query(
      'UPDATE waiter_requests SET status = "resolved", handled_by = ?, resolved_at = NOW() WHERE id = ?',
      [req.user.id, reqId]
    );

    const [[openCnt]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM waiter_requests WHERE table_id = ? AND status IN ("open","acknowledged")',
      [wr.table_id]
    );
    let tableStatus = null;
    if (!openCnt.cnt) {
      const [[ordCnt]] = await pool.query(
        'SELECT status FROM orders WHERE table_id = ? AND status IN ("pending","ready","accepted","preparing","served") ORDER BY id DESC LIMIT 1',
        [wr.table_id]
      );
      tableStatus = ordCnt
        ? ordCnt.status === 'pending'
          ? 'order_pending'
          : ordCnt.status === 'ready'
            ? 'ready'
            : ordCnt.status === 'served'
              ? 'occupied'
              : 'preparing'
        : 'occupied';
      await pool.query('UPDATE dining_tables SET status = ? WHERE id = ?', [tableStatus, wr.table_id]);
    }

    const io = req.app.get('io');
    io.to('staff').emit('waiter:resolved', { id: reqId, table_code: wr.table_code });
    if (tableStatus) {
      io.to('staff').emit('floor:updated', { table_code: wr.table_code, status: tableStatus });
    }
    io.to(`table:${wr.table_code}`).emit('table:help_ack', {
      status: 'resolved',
      message: 'Your request has been handled. Enjoy your meal!',
    });

    res.json({ ok: true, id: reqId });
  })
);

module.exports = router;
