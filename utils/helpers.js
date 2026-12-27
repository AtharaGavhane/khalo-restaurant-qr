'use strict';

function safeJsonParse(val, fallback = []) {
  if (val === null || val === undefined) return fallback;
  if (Array.isArray(val) || typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function round2(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

function generateOrderCode() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `KH-${hh}${mm}-${rand}`;
}

function generateDemoPayRef(method) {
  const prefix = method === 'upi' ? 'UPI' : method === 'card' ? 'CRD' : 'CSH';
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `DEMO-${prefix}-${rand}`;
}

function formatMenuItem(row) {
  return {
    id: row.id,
    category_id: row.category_id,
    category_slug: row.category_slug || null,
    category_name: row.category_name || null,
    slug: row.slug,
    name: row.name,
    marathi_name: row.marathi_name || null,
    description: row.description,
    price: Number(row.price),
    large_price: row.large_price !== null ? Number(row.large_price) : null,
    portion_label: row.portion_label,
    is_veg: Boolean(row.is_veg),
    spice_level: Number(row.spice_level),
    allergens: safeJsonParse(row.allergens, []),
    taste_tags: safeJsonParse(row.taste_tags, []),
    station: row.station,
    prep_minutes: Number(row.prep_minutes),
    calories: row.calories !== null ? Number(row.calories) : null,
    illustration_key: row.illustration_key || 'curry',
    image_url: row.image_url || null,
    is_bestseller: Boolean(row.is_bestseller),
    is_chefs_pick: Boolean(row.is_chefs_pick),
    is_available: Boolean(row.is_available),
    sort_order: Number(row.sort_order),
  };
}

function sanitizePublicSettings(row) {
  return {
    restaurant_name: row.restaurant_name,
    tagline: row.tagline,
    address: row.address,
    phone: row.phone,
    gstin: row.gstin,
    currency_symbol: row.currency_symbol || '₹',
    gst_percent: Number(row.gst_percent),
    service_charge_percent: Number(row.service_charge_percent),
    wifi_ssid: row.wifi_ssid,
    wifi_password: row.wifi_password,
    wifi_note: row.wifi_note,
    points_per_unit: Number(row.points_per_unit),
    spend_per_point: Number(row.spend_per_point),
    point_value_inr: Number(row.point_value_inr),
    max_redeem_percent: Number(row.max_redeem_percent),
  };
}

function getLocalLanIp() {
  const os = require('os');
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

module.exports = {
  safeJsonParse,
  round2,
  generateOrderCode,
  generateDemoPayRef,
  formatMenuItem,
  sanitizePublicSettings,
  getLocalLanIp,
};
