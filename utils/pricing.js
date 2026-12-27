'use strict';

const { round2, safeJsonParse } = require('./helpers');
const { HttpError } = require('../middleware/errorHandler');

/**
 * Computes ALL prices, discounts, GST, service charge, tip, and reward points
 * strictly on the server from authoritative MySQL rows.
 */
async function calculateOrderTotals({
  conn,
  itemsInput,
  dealCode,
  pointsToRedeem = 0,
  tipAmount = 0,
  tipPercent = null,
  guest = null,
  settings,
}) {
  if (!Array.isArray(itemsInput) || itemsInput.length === 0) {
    throw new HttpError(400, 'Your cart is empty. Please add at least one dish.');
  }
  if (itemsInput.length > 40) {
    throw new HttpError(400, 'Too many distinct items in one order (max 40).');
  }

  const ids = [...new Set(itemsInput.map((it) => Number(it.menu_item_id)).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) {
    throw new HttpError(400, 'Invalid menu items supplied.');
  }

  const placeholders = ids.map(() => '?').join(',');
  const [menuRows] = await conn.query(
    `SELECT id, name, price, large_price, is_veg, is_available, station, allergens
     FROM menu_items WHERE id IN (${placeholders})`,
    ids
  );
  const menuMap = new Map(menuRows.map((r) => [r.id, r]));

  const lineItems = [];
  let subtotal = 0;
  let allVeg = true;

  for (const raw of itemsInput) {
    const id = Number(raw.menu_item_id);
    const qty = Number(raw.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 25) {
      throw new HttpError(400, 'Item quantity must be between 1 and 25.');
    }
    const dbItem = menuMap.get(id);
    if (!dbItem) {
      throw new HttpError(404, `Menu item #${id} no longer exists.`);
    }
    if (!dbItem.is_available) {
      throw new HttpError(409, `"${dbItem.name}" is currently sold out. Please remove it from your cart.`);
    }

    const portion = raw.portion_choice === 'large' && dbItem.large_price !== null ? 'large' : 'regular';
    const unitPrice = round2(portion === 'large' ? dbItem.large_price : dbItem.price);
    const lineTotal = round2(unitPrice * qty);
    if (!dbItem.is_veg) allVeg = false;
    subtotal = round2(subtotal + lineTotal);

    lineItems.push({
      menu_item_id: dbItem.id,
      item_name: dbItem.name,
      portion_choice: portion,
      unit_price: unitPrice,
      quantity: qty,
      line_total: lineTotal,
      station: dbItem.station,
      is_veg: dbItem.is_veg ? 1 : 0,
      allergens_snapshot: safeJsonParse(dbItem.allergens, []),
      item_notes: raw.item_notes ? String(raw.item_notes).trim().slice(0, 200) : null,
    });
  }

  // Deal / coupon evaluation (server-side)
  let appliedDeal = null;
  let discountAmount = 0;
  const normalizedCode = String(dealCode || '').trim().toUpperCase();
  if (normalizedCode) {
    const [dealRows] = await conn.query(
      `SELECT * FROM deals WHERE code = ? AND is_active = 1
       AND (valid_until IS NULL OR valid_until >= CURDATE()) LIMIT 1`,
      [normalizedCode]
    );
    if (!dealRows.length) {
      throw new HttpError(400, `Promo code "${normalizedCode}" is invalid or expired.`);
    }
    const deal = dealRows[0];
    if (subtotal < Number(deal.min_order_amount)) {
      throw new HttpError(
        400,
        `Code "${deal.code}" requires a minimum order of ₹${Number(deal.min_order_amount).toFixed(0)}.`
      );
    }
    if (deal.veg_only && !allVeg) {
      throw new HttpError(400, `Code "${deal.code}" applies only to 100% vegetarian orders.`);
    }
    if (deal.discount_type === 'percent') {
      discountAmount = round2((subtotal * Number(deal.discount_value)) / 100);
      if (deal.max_discount_amount !== null) {
        discountAmount = Math.min(discountAmount, Number(deal.max_discount_amount));
      }
    } else {
      discountAmount = round2(Number(deal.discount_value));
    }
    discountAmount = Math.min(discountAmount, subtotal);
    appliedDeal = deal.code;
  }

  // Reward points redemption (server-side)
  const afterDeal = round2(subtotal - discountAmount);
  let pointsRedeemed = 0;
  let pointsDiscount = 0;
  const requestedPoints = Math.max(0, Math.floor(Number(pointsToRedeem) || 0));
  if (requestedPoints > 0 && guest && guest.points_balance > 0) {
    const pointValue = Number(settings.point_value_inr || 1);
    const maxPct = Number(settings.max_redeem_percent || 25);
    const maxRedeemableInr = round2((afterDeal * maxPct) / 100);
    const maxPointsByCap = Math.floor(maxRedeemableInr / pointValue);
    pointsRedeemed = Math.min(requestedPoints, guest.points_balance, maxPointsByCap);
    pointsDiscount = round2(pointsRedeemed * pointValue);
  }

  const taxableAmount = round2(Math.max(0, afterDeal - pointsDiscount));
  const serviceCharge = round2((taxableAmount * Number(settings.service_charge_percent || 0)) / 100);
  const gstAmount = round2(((taxableAmount + serviceCharge) * Number(settings.gst_percent || 5)) / 100);

  let finalTip = 0;
  if (tipPercent !== null && tipPercent !== undefined && Number(tipPercent) >= 0) {
    const pct = Math.min(50, Number(tipPercent));
    finalTip = round2((taxableAmount * pct) / 100);
  } else {
    finalTip = round2(Math.min(5000, Math.max(0, Number(tipAmount) || 0)));
  }

  const totalAmount = round2(taxableAmount + serviceCharge + gstAmount + finalTip);

  // Reward points earned on eligible spend
  const spendPerPoint = Number(settings.spend_per_point || 20);
  const pointsPerUnit = Number(settings.points_per_unit || 1);
  const pointsEarned = spendPerPoint > 0 ? Math.floor(taxableAmount / spendPerPoint) * pointsPerUnit : 0;

  return {
    lineItems,
    deal_code: appliedDeal,
    subtotal,
    discount_amount: discountAmount,
    points_redeemed: pointsRedeemed,
    points_discount: pointsDiscount,
    service_charge: serviceCharge,
    gst_amount: gstAmount,
    tip_amount: finalTip,
    total_amount: totalAmount,
    points_earned: Math.floor(pointsEarned),
  };
}

function recalculateBillWithTipAndSplit(order, settings, { tipAmount, tipPercent, splitCount }) {
  const taxable = round2(Math.max(0, Number(order.subtotal) - Number(order.discount_amount) - Number(order.points_discount)));
  const serviceCharge = Number(order.service_charge);
  const gstAmount = Number(order.gst_amount);

  let finalTip = Number(order.tip_amount || 0);
  if (tipPercent !== null && tipPercent !== undefined && tipPercent !== '') {
    const pct = Math.min(50, Math.max(0, Number(tipPercent) || 0));
    finalTip = round2((taxable * pct) / 100);
  } else if (tipAmount !== null && tipAmount !== undefined && tipAmount !== '') {
    finalTip = round2(Math.min(5000, Math.max(0, Number(tipAmount) || 0)));
  }

  const totalAmount = round2(taxable + serviceCharge + gstAmount + finalTip);
  const split = Math.min(12, Math.max(1, Math.floor(Number(splitCount) || Number(order.split_count) || 1)));
  const perPerson = round2(totalAmount / split);

  return {
    taxable,
    service_charge: serviceCharge,
    gst_amount: gstAmount,
    tip_amount: finalTip,
    total_amount: totalAmount,
    split_count: split,
    per_person: perPerson,
    gst_percent: Number(settings.gst_percent || 5),
  };
}

module.exports = { calculateOrderTotals, recalculateBillWithTipAndSplit };
