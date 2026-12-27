'use strict';

const ALLOWED_ALLERGENS = ['peanuts', 'dairy', 'gluten', 'nuts', 'shellfish', 'soy', 'egg', 'sesame'];
const ALLOWED_TASTES = ['spicy', 'tangy', 'smoky', 'comfort', 'sweet', 'light'];
const ALLOWED_STATIONS = ['tandoor', 'curry', 'chaat', 'bar', 'dessert'];
const ALLOWED_SECTIONS = ['Indoor AC', 'Courtyard', 'Rooftop'];

function cleanText(value, maxLen = 250) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function isValidPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function cleanTableCode(code) {
  const c = String(code || '').trim().toUpperCase();
  return /^[A-Z0-9_-]{1,16}$/.test(c) ? c : '';
}

function toPositiveInt(val, fallback = 0, max = 100000) {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 0 || n > max) return fallback;
  return n;
}

function toMoney(val, max = 1000000) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * 100) / 100;
}

function sanitizeArray(arr, allowed) {
  if (!Array.isArray(arr)) return [];
  const lowerAllowed = new Set(allowed);
  const out = [];
  for (const item of arr) {
    const v = String(item || '').trim().toLowerCase();
    if (lowerAllowed.has(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

module.exports = {
  ALLOWED_ALLERGENS,
  ALLOWED_TASTES,
  ALLOWED_STATIONS,
  ALLOWED_SECTIONS,
  cleanText,
  isValidEmail,
  isValidPhone,
  normalizePhone,
  cleanTableCode,
  toPositiveInt,
  toMoney,
  sanitizeArray,
};
