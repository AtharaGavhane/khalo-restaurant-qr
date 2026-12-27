'use strict';

const ALLERGY_WARNING =
  'Always confirm allergies with staff before ordering. Our kitchen prepares dishes with shared equipment and cross-contact may occur.';

/**
 * Rule-based AI dish recommender:
 * Strictly filters out declared allergens, evaluates dietary mode & budget,
 * then scores dishes by taste match, spice preference, bestseller, and value.
 */
function recommendDishes(items, prefs = {}) {
  const tastes = Array.isArray(prefs.tastes) ? prefs.tastes.map((t) => String(t).toLowerCase()) : [];
  const excludedAllergens = Array.isArray(prefs.allergies)
    ? prefs.allergies.map((a) => String(a).toLowerCase())
    : [];
  const vegOnly = Boolean(prefs.vegOnly);
  const maxBudget = Number(prefs.budget) > 0 ? Number(prefs.budget) : 2000;
  const spiceTarget =
    prefs.spiceLevel !== undefined && prefs.spiceLevel !== null && prefs.spiceLevel !== ''
      ? Number(prefs.spiceLevel)
      : null;

  const excludedSet = new Set(excludedAllergens);
  const candidates = [];
  let filteredOutForAllergy = 0;

  for (const item of items) {
    if (!item.is_available) continue;
    if (vegOnly && !item.is_veg) continue;
    if (item.price > maxBudget) continue;

    const itemAllergens = (item.allergens || []).map((a) => String(a).toLowerCase());
    const hasAllergen = itemAllergens.some((a) => excludedSet.has(a));
    if (hasAllergen) {
      filteredOutForAllergy += 1;
      continue;
    }

    let score = 40;
    const reasons = [];

    if (tastes.length > 0) {
      const itemTastes = (item.taste_tags || []).map((t) => String(t).toLowerCase());
      const matches = tastes.filter((t) => itemTastes.includes(t));
      if (matches.length > 0) {
        score += matches.length * 18;
        reasons.push(`Matches ${matches.join(' & ')} taste`);
      } else {
        score -= 8;
      }
    }

    if (spiceTarget !== null && Number.isFinite(spiceTarget)) {
      const diff = Math.abs(Number(item.spice_level) - spiceTarget);
      if (diff === 0) {
        score += 14;
        reasons.push('Exact spice level');
      } else if (diff === 1) {
        score += 6;
      } else {
        score -= diff * 5;
      }
    }

    if (item.price <= maxBudget * 0.75) {
      score += 8;
      reasons.push(`Fits nicely under ₹${maxBudget}`);
    } else {
      reasons.push(`Within ₹${maxBudget} budget`);
    }

    if (item.is_chefs_pick) {
      score += 7;
      reasons.push("Chef's pick");
    }
    if (item.is_bestseller) {
      score += 5;
      reasons.push('Pune favorite');
    }
    if (excludedAllergens.length > 0) {
      reasons.push(`Listed free of ${excludedAllergens.join(', ')}`);
    }

    const clampedScore = Math.max(35, Math.min(99, Math.round(score)));
    candidates.push({
      ...item,
      match_score: clampedScore,
      match_reasons: reasons.slice(0, 3),
    });
  }

  candidates.sort((a, b) => b.match_score - a.match_score || a.price - b.price);

  return {
    engine: 'rule-based-v1',
    allergy_warning: ALLERGY_WARNING,
    filtered_out_for_allergy: filteredOutForAllergy,
    total_matches: candidates.length,
    recommendations: candidates.slice(0, 6),
    summary:
      candidates.length > 0
        ? `Picked ${Math.min(6, candidates.length)} dishes tailored to your taste, budget${
            excludedAllergens.length ? `, and listed ${excludedAllergens.join('/')} exclusions` : ''
          }.`
        : 'No dishes matched every filter strictly — try raising your budget or relaxing one taste tag.',
  };
}

module.exports = { recommendDishes, ALLERGY_WARNING };
