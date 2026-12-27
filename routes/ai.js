'use strict';

const express = require('express');
const { pool } = require('../db/pool');
const { asyncHandler, HttpError } = require('../middleware/errorHandler');
const { cleanText, sanitizeArray, ALLOWED_ALLERGENS, ALLOWED_TASTES } = require('../middleware/validate');
const { formatMenuItem } = require('../utils/helpers');
const { recommendDishes } = require('../utils/recommender');

const router = express.Router();

router.post(
  '/recommend',
  asyncHandler(async (req, res) => {
    const tastes = sanitizeArray(req.body.tastes, ALLOWED_TASTES);
    const allergies = sanitizeArray(req.body.allergies, ALLOWED_ALLERGENS);
    const vegOnly = Boolean(req.body.vegOnly);
    const budgetRaw = Number(req.body.budget);
    const budget = Number.isFinite(budgetRaw) && budgetRaw > 0 ? Math.min(5000, budgetRaw) : 2000;
    const spiceLevel =
      req.body.spiceLevel !== undefined && req.body.spiceLevel !== '' && req.body.spiceLevel !== null
        ? Math.min(3, Math.max(0, Number(req.body.spiceLevel)))
        : null;
    const notes = cleanText(req.body.notes, 160).toLowerCase();

    // Gentle keyword extraction from optional free text (still rule-based)
    const keywordMap = {
      spicy: ['spicy', 'hot', 'thecha', 'kolhapuri', 'fiery', 'teekha', 'tikhat'],
      sweet: ['sweet', 'dessert', 'mastani', 'modak', 'god', 'sugar'],
      tangy: ['tangy', 'sour', 'kokum', 'chaat', 'lime', 'solkadhi'],
      comfort: ['comfort', 'creamy', 'warm', 'mild', 'butter', 'dal', 'bhakri'],
      smoky: ['smoky', 'tandoor', 'char', 'grilled', 'tikka', 'roasted'],
      light: ['light', 'healthy', 'fresh', 'drink', 'cooling', 'digestive'],
    };
    const inferredTastes = new Set(tastes);
    if (notes) {
      for (const [taste, words] of Object.entries(keywordMap)) {
        if (words.some((w) => notes.includes(w))) inferredTastes.add(taste);
      }
    }

    const [rows] = await pool.query(
      `SELECT m.*, c.slug AS category_slug, c.name AS category_name
       FROM menu_items m
       JOIN categories c ON c.id = m.category_id
       WHERE c.is_active = 1`
    );
    const items = rows.map(formatMenuItem);

    const result = recommendDishes(items, {
      tastes: [...inferredTastes],
      allergies,
      vegOnly: vegOnly || notes.includes('pure veg') || notes.includes('vegetarian'),
      budget,
      spiceLevel,
    });

    res.json(result);
  })
);

module.exports = router;
