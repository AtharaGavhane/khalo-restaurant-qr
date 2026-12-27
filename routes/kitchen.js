'use strict';

const express = require('express');
const { pool } = require('../db/pool');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { ALLOWED_STATIONS } = require('../middleware/validate');
const { hydrateOrders } = require('./orders');

const router = express.Router();

router.use(requireAuth, requireRole('kitchen', 'admin'));

// Get active kitchen tickets (optionally filtered by station)
router.get(
  '/tickets',
  asyncHandler(async (req, res) => {
    const station = String(req.query.station || 'all').toLowerCase();
    const validStation = ALLOWED_STATIONS.includes(station) ? station : 'all';

    const [orderRows] = await pool.query(
      `SELECT * FROM orders
       WHERE status IN ('accepted', 'preparing', 'ready')
       ORDER BY FIELD(status, 'accepted', 'preparing', 'ready'), accepted_at ASC, created_at ASC`
    );
    let orders = await hydrateOrders(pool, orderRows);

    if (validStation !== 'all') {
      orders = orders
        .map((o) => ({
          ...o,
          items: o.items.filter((it) => it.station === validStation),
        }))
        .filter((o) => o.items.length > 0);
    }

    res.json({ station: validStation, tickets: orders });
  })
);

// Update single order item status in KDS
router.patch(
  '/items/:itemId/status',
  asyncHandler(async (req, res) => {
    const itemId = Number(req.params.itemId);
    const status = ['pending', 'preparing', 'ready'].includes(req.body.status) ? req.body.status : null;
    if (!Number.isInteger(itemId) || itemId <= 0 || !status) {
      throw new HttpError(400, 'Invalid item ID or status.');
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [itemRows] = await conn.query('SELECT * FROM order_items WHERE id = ? LIMIT 1 FOR UPDATE', [itemId]);
      if (!itemRows.length) throw new HttpError(404, 'Order item not found.');
      const item = itemRows[0];

      const extraCol = status === 'preparing' ? ', started_at = COALESCE(started_at, NOW())' : status === 'ready' ? ', ready_at = NOW()' : '';
      await conn.query(`UPDATE order_items SET item_status = ?${extraCol} WHERE id = ?`, [status, itemId]);

      // Recompute parent order status from all its items
      const [allItems] = await conn.query('SELECT item_status FROM order_items WHERE order_id = ?', [item.order_id]);
      const statuses = allItems.map((i) => i.item_status);
      let nextOrderStatus = 'accepted';
      let tableStatus = 'preparing';
      if (statuses.every((s) => s === 'ready' || s === 'served')) {
        nextOrderStatus = 'ready';
        tableStatus = 'ready';
        await conn.query('UPDATE orders SET status = "ready", ready_at = NOW() WHERE id = ?', [item.order_id]);
      } else if (statuses.some((s) => s === 'preparing' || s === 'ready')) {
        nextOrderStatus = 'preparing';
        await conn.query('UPDATE orders SET status = "preparing", preparing_at = COALESCE(preparing_at, NOW()) WHERE id = ?', [
          item.order_id,
        ]);
      }

      const [updatedRows] = await conn.query('SELECT * FROM orders WHERE id = ?', [item.order_id]);
      const [hydrated] = await hydrateOrders(conn, updatedRows);
      await conn.query('UPDATE dining_tables SET status = ? WHERE id = ?', [tableStatus, hydrated.table_id]);
      await conn.commit();

      const io = req.app.get('io');
      io.to('kitchen').emit('kds:updated', hydrated);
      io.to('staff').emit('order:updated', hydrated);
      io.to('staff').emit('floor:updated', { table_code: hydrated.table_code, status: tableStatus });
      io.to(`table:${hydrated.table_code}`).emit('order:updated', hydrated);

      res.json({ order: hydrated });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })
);

// Bulk station status button on ticket (e.g., Mark entire station ticket Preparing / Ready)
router.post(
  '/tickets/:orderId/status',
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.orderId);
    const status = ['preparing', 'ready'].includes(req.body.status) ? req.body.status : null;
    const station = String(req.body.station || 'all').toLowerCase();
    if (!Number.isInteger(orderId) || orderId <= 0 || !status) {
      throw new HttpError(400, 'Invalid ticket or status.');
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const extraCol = status === 'preparing' ? ', started_at = COALESCE(started_at, NOW())' : ', ready_at = NOW()';
      if (ALLOWED_STATIONS.includes(station)) {
        await conn.query(
          `UPDATE order_items SET item_status = ?${extraCol} WHERE order_id = ? AND station = ?`,
          [status, orderId, station]
        );
      } else {
        await conn.query(`UPDATE order_items SET item_status = ?${extraCol} WHERE order_id = ?`, [status, orderId]);
      }

      const [allItems] = await conn.query('SELECT item_status FROM order_items WHERE order_id = ?', [orderId]);
      if (!allItems.length) throw new HttpError(404, 'Ticket not found.');

      const statuses = allItems.map((i) => i.item_status);
      let tableStatus = 'preparing';
      if (statuses.every((s) => s === 'ready' || s === 'served')) {
        tableStatus = 'ready';
        await conn.query('UPDATE orders SET status = "ready", ready_at = NOW() WHERE id = ?', [orderId]);
      } else {
        await conn.query('UPDATE orders SET status = "preparing", preparing_at = COALESCE(preparing_at, NOW()) WHERE id = ?', [
          orderId,
        ]);
      }

      const [updatedRows] = await conn.query('SELECT * FROM orders WHERE id = ?', [orderId]);
      const [hydrated] = await hydrateOrders(conn, updatedRows);
      await conn.query('UPDATE dining_tables SET status = ? WHERE id = ?', [tableStatus, hydrated.table_id]);
      await conn.commit();

      const io = req.app.get('io');
      io.to('kitchen').emit('kds:updated', hydrated);
      io.to('staff').emit('order:updated', hydrated);
      io.to('staff').emit('floor:updated', { table_code: hydrated.table_code, status: tableStatus });
      io.to(`table:${hydrated.table_code}`).emit('order:updated', hydrated);

      res.json({ order: hydrated });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })
);

module.exports = router;
