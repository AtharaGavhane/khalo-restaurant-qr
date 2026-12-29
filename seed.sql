-- =====================================================================
-- Khalo — Sample Data for Pune, India (Koregaon Park Flagship)
-- Run schema.sql first. For user accounts with hashed passwords,
-- prefer running `npm run init-db` which reads passwords from .env.
-- =====================================================================

USE khalo_db;

INSERT INTO settings (
  id, restaurant_name, tagline, address, phone, gstin, currency_symbol,
  gst_percent, service_charge_percent, wifi_ssid, wifi_password, wifi_note,
  points_per_unit, spend_per_point, point_value_inr, max_redeem_percent
) VALUES (
  1, 'Khalo Kitchen', 'Craft Maharashtrian & Modern Pune Dining',
  'Lane 6, Koregaon Park, Pune 411001, Maharashtra', '+91 20 2615 4488',
  '27AABCK1234F1Z5', '₹', 5.00, 0.00,
  'Khalo-KP-Guest', 'PuneMisal@2026',
  'Complimentary fiber Wi-Fi — scan & sip away.',
  1.00, 20.00, 1.00, 25.00
) ON DUPLICATE KEY UPDATE restaurant_name = VALUES(restaurant_name);

-- Tables across 3 Pune dining zones
INSERT IGNORE INTO dining_tables (table_code, label, section, capacity, status, pos_x, pos_y) VALUES
('T01', 'Table 1 · Window', 'Indoor AC', 2, 'available', 1, 1),
('T02', 'Table 2 · Booth', 'Indoor AC', 4, 'occupied', 2, 1),
('T03', 'Table 3 · Center', 'Indoor AC', 4, 'available', 3, 1),
('T04', 'Table 4 · Family', 'Indoor AC', 6, 'available', 4, 1),
('T05', 'Table 5 · Corner', 'Indoor AC', 2, 'available', 1, 2),
('T06', 'Table 6 · Lounge', 'Indoor AC', 4, 'available', 2, 2),
('T07', 'Table 7 · Banyan', 'Courtyard', 4, 'available', 1, 1),
('T08', 'Table 8 · Lantern', 'Courtyard', 4, 'available', 2, 1),
('T09', 'Table 9 · Veranda', 'Courtyard', 6, 'available', 3, 1),
('T10', 'Table 10 · Pergola', 'Courtyard', 2, 'available', 4, 1),
('T11', 'Table 11 · Skyline', 'Rooftop', 4, 'available', 1, 1),
('T12', 'Table 12 · Sunset', 'Rooftop', 6, 'available', 2, 1);

-- Categories
INSERT IGNORE INTO categories (slug, name, description, sort_order) VALUES
('pune-icons', 'Pune Icons', 'Beloved Puneri & Maharashtrian signatures reimagined', 1),
('tandoor-small-plates', 'Tandoor & Starters', 'Smoky skewers, crisp bites & modern chaat', 2),
('mains-thalis', 'Mains & Curries', 'Rich rassas, tawa specials & comforting bowls', 3),
('breads-rice', 'Breads & Rice', 'Fresh bhakris, buttered pav, naans & fragrant rice', 4),
('coolers-chai', 'Coolers & Chai', 'Solkadhi, kokum fizz, filter kaapi & cutting chai', 5),
('desserts', 'Sweet Endings', 'Mastani, warm modaks & saffron classics', 6);

-- Menu Items (23 authentic Pune & Indian dishes — ALL with local photos!)
INSERT INTO menu_items (
  category_id, slug, name, marathi_name, description, price, large_price, portion_label,
  is_veg, spice_level, allergens, taste_tags, station, prep_minutes, calories,
  illustration_key, image_url, is_bestseller, is_chefs_pick, sort_order
) VALUES
(
  (SELECT id FROM categories WHERE slug='pune-icons'),
  'kolhapuri-misal-pav', 'Kolhapuri Misal Pav', 'कोल्हापुरी मिसळ पाव',
  'Sprouted matki slow-cooked in fiery red tarri, crowned with crunchy farsan, onion, coriander, lime & two toasted buttered pav.',
  195.00, 290.00, 'Bowl + 2 Pav', 1, 3,
  '["gluten","dairy","peanuts"]', '["spicy","tangy","comfort"]', 'chaat', 10, 480,
  'misal', '/assets/dish-misal.jpg', 1, 1, 1
),
(
  (SELECT id FROM categories WHERE slug='pune-icons'),
  'butter-pav-bhaji', 'Pune Butter Pav Bhaji', 'बटर पाव भाजी',
  'Rich slow-mashed spiced vegetable bhaji topped with melting Amul butter, diced red onions, cilantro & lime alongside two toasted ladi pav.',
  180.00, 260.00, 'Bhaji + 2 Pav', 1, 2,
  '["gluten","dairy"]', '["comfort","spicy","tangy"]', 'chaat', 10, 460,
  'thali', '/assets/dish-pav-bhaji.jpg', 1, 1, 2
),
(
  (SELECT id FROM categories WHERE slug='pune-icons'),
  'kothimbir-vadi-bites', 'Crispy Kothimbir Vadi', 'कोथिंबीर वडी',
  'Fresh cilantro & gram flour steamed cakes, pan-crisped with toasted sesame & served with spicy green thecha emulsion.',
  185.00, 275.00, '6 Pieces', 1, 2,
  '["sesame"]', '["spicy","light","smoky"]', 'chaat', 8, 310,
  'vadi', '/assets/dish-kothimbir-vadi.jpg', 1, 0, 3
),
(
  (SELECT id FROM categories WHERE slug='pune-icons'),
  'pithla-bhakri-thecha', 'Zunka Pithla & Jowar Bhakri', 'पिठलं भाकरी ठेचा',
  'Comforting tempered gram-flour curry paired with hand-patted gluten-free jowar bhakri, crushed green chili peanut thecha & raw onion.',
  260.00, 380.00, 'Full Plate', 1, 2,
  '["peanuts"]', '["comfort","spicy"]', 'curry', 14, 440,
  'thali', '/assets/dish-pithla-bhakri.jpg', 0, 1, 4
),
(
  (SELECT id FROM categories WHERE slug='pune-icons'),
  'sabudana-wada-platter', 'Sabudana Wada Platter', 'साबुदाणा वडा',
  'Golden sago-peanut fritters crisp outside, cloud-soft inside, paired with chilled sweet curd & green coriander chutney.',
  175.00, 255.00, '4 Pieces', 1, 1,
  '["peanuts","dairy"]', '["comfort","light"]', 'chaat', 9, 420,
  'wada', '/assets/dish-sabudana-wada.jpg', 1, 0, 5
),
(
  (SELECT id FROM categories WHERE slug='tandoor-small-plates'),
  'smoked-paneer-tikka', 'Smoked Malai Paneer Tikka', 'पनीर टिक्का',
  'Char-grilled cottage cheese cubes marinated in hung curd, Kashmiri chili & ajwain, finished with burnt garlic butter.',
  310.00, 445.00, '6 Skewers', 1, 1,
  '["dairy"]', '["smoky","comfort"]', 'tandoor', 15, 390,
  'tikka', '/assets/dish-paneer-tikka.jpg', 1, 1, 6
),
(
  (SELECT id FROM categories WHERE slug='tandoor-small-plates'),
  'thecha-chicken-tikka', 'Green Thecha Chicken Tikka', 'ठेचा चिकन टिक्का',
  'Juicy boneless chicken thighs coated in pounded Kolhapuri green chili, garlic & roasted peanut crust, blistered in clay oven.',
  365.00, 520.00, '6 Pieces', 0, 3,
  '["peanuts","dairy"]', '["spicy","smoky"]', 'tandoor', 16, 460,
  'chicken_tikka', '/assets/dish-thecha-chicken.jpg', 1, 1, 7
),
(
  (SELECT id FROM categories WHERE slug='tandoor-small-plates'),
  'dahi-sev-puri-shots', 'Deccan Dahi Sev Puri', 'दही सेव पुरी',
  'Crisp semolina puris stuffed with spiced potato, pomegranate, sweet date-tamarind glaze, whipped curd & fine nylon sev.',
  165.00, 235.00, '6 Puris', 1, 1,
  '["gluten","dairy"]', '["tangy","sweet","light"]', 'chaat', 7, 290,
  'chaat', '/assets/dish-dahi-sev-puri.jpg', 0, 0, 8
),
(
  (SELECT id FROM categories WHERE slug='tandoor-small-plates'),
  'malvani-prawns-fry', 'Rava-Crusted Malvani Prawns', 'मालवणी कोळंबी',
  'Coastal tiger prawns tossed in Konkani kokum masala & fine semolina, pan-seared crisp with curry leaves.',
  440.00, 620.00, '6 Prawns', 0, 2,
  '["shellfish","gluten"]', '["spicy","tangy","smoky"]', 'tandoor', 13, 350,
  'prawns', '/assets/dish-malvani-prawns.jpg', 0, 1, 9
),
(
  (SELECT id FROM categories WHERE slug='mains-thalis'),
  'kolhapuri-veg-handi', 'Veg Kolhapuri Handi', 'व्हेज कोल्हापुरी',
  'Seasonal farm vegetables simmered in roasted coconut, dry red chili & poppy-seed gravy finished with desi ghee tadka.',
  295.00, 420.00, 'Serves 1–2', 1, 3,
  '["dairy","nuts"]', '["spicy","comfort"]', 'curry', 15, 410,
  'curry', '/assets/dish-veg-kolhapuri.jpg', 0, 0, 10
),
(
  (SELECT id FROM categories WHERE slug='mains-thalis'),
  'tambda-pandhra-chicken', 'Kolhapuri Chicken Rassa Duo', 'तांबडा पांढरा रस्सा',
  'Twin heritage broths — fiery red spiced tambda & silky coconut pandhra — served with tender chicken & steamed rice.',
  395.00, 560.00, 'Full Bowl', 0, 2,
  '["nuts","dairy"]', '["spicy","comfort","smoky"]', 'curry', 18, 590,
  'rassa', '/assets/dish-tambda-pandhra.jpg', 1, 1, 11
),
(
  (SELECT id FROM categories WHERE slug='mains-thalis'),
  'old-pune-butter-chicken', 'Khalo Smoked Butter Chicken', 'बटर चिकन',
  'Tandoor-charred chicken simmered in velvety tomato-cashew makhani sauce with wild kasuri methi & cream swirl.',
  420.00, 595.00, 'Serves 1–2', 0, 1,
  '["dairy","nuts"]', '["comfort","sweet","smoky"]', 'curry', 17, 640,
  'butter_chicken', '/assets/dish-butter-chicken.jpg', 1, 0, 12
),
(
  (SELECT id FROM categories WHERE slug='mains-thalis'),
  'dal-khalo-black', '24-Hour Dal Khalo', 'दाल मखनी',
  'Whole black urad lentils slow-simmered overnight over glowing coals with cultured butter & roasted garlic cream.',
  285.00, 395.00, 'Serves 1–2', 1, 0,
  '["dairy"]', '["comfort","smoky"]', 'curry', 10, 430,
  'dal', '/assets/dish-dal-makhani.jpg', 1, 0, 13
),
(
  (SELECT id FROM categories WHERE slug='breads-rice'),
  'garlic-butter-naan', 'Charred Garlic Butter Naan', 'गार्लिक नान',
  'Hand-stretched tandoor flatbread brushed with roasted garlic, flaky sea salt & cilantro butter.',
  85.00, NULL, '1 Large', 1, 0,
  '["gluten","dairy"]', '["comfort","smoky"]', 'tandoor', 6, 260,
  'naan', '/assets/dish-garlic-naan.jpg', 0, 0, 14
),
(
  (SELECT id FROM categories WHERE slug='breads-rice'),
  'jowar-bhakri', 'Hand-Patted Jowar Bhakri', 'ज्वारीची भाकरी',
  'Traditional gluten-free sorghum flatbread cooked on a blazing clay griddle, served warm.',
  65.00, NULL, '1 Bhakri', 1, 0,
  '[]', '["light","comfort"]', 'tandoor', 5, 170,
  'bhakri', '/assets/dish-jowar-bhakri.jpg', 0, 0, 15
),
(
  (SELECT id FROM categories WHERE slug='breads-rice'),
  'indrayani-jeera-rice', 'Indrayani Jeera Rice', 'इंद्रायणी जिरा भात',
  'Fragrant Maval-valley Indrayani rice tempered with roasted cumin, ghee & fresh coriander.',
  175.00, 245.00, 'Bowl', 1, 0,
  '["dairy"]', '["light","comfort"]', 'curry', 8, 320,
  'rice', '/assets/dish-jeera-rice.jpg', 0, 0, 16
),
(
  (SELECT id FROM categories WHERE slug='coolers-chai'),
  'konkan-solkadhi', 'Chilled Konkan Solkadhi', 'सोलकढी',
  'Ruby-pink digestive cooler made from pressed kokum petals, fresh coconut milk, green chili & subtle garlic.',
  115.00, 185.00, '300 ml Glass', 1, 0,
  '[]', '["tangy","light"]', 'bar', 3, 120,
  'solkadhi', '/assets/dish-solkadhi.jpg', 1, 1, 17
),
(
  (SELECT id FROM categories WHERE slug='coolers-chai'),
  'kokum-jeera-fizz', 'Smoked Kokum Jeera Fizz', 'कोकम सरबत',
  'Sparkling artisan soda with tangy Ratnagiri kokum syrup, roasted cumin salt & crushed mint.',
  125.00, NULL, '330 ml', 1, 0,
  '[]', '["tangy","sweet","light"]', 'bar', 3, 95,
  'cooler', '/assets/dish-kokum-fizz.jpg', 0, 0, 18
),
(
  (SELECT id FROM categories WHERE slug='coolers-chai'),
  'kp-cutting-masala-chai', 'KP Cutting Masala Chai', 'मसाला चहा',
  'Strong Assam tea brewed with crushed ginger, green cardamom, cinnamon & rich buffalo milk.',
  75.00, 130.00, '150 ml Kulhad', 1, 0,
  '["dairy"]', '["comfort","sweet"]', 'bar', 4, 110,
  'chai', '/assets/dish-masala-chai.jpg', 1, 0, 19
),
(
  (SELECT id FROM categories WHERE slug='coolers-chai'),
  'deccan-filter-kaapi', 'Brass Davara Filter Coffee', 'फिल्टर कॉफी',
  'Velvety Chikmagalur peaberry decoction frothed high with warm milk in classic brass tumbler.',
  110.00, NULL, '180 ml', 1, 0,
  '["dairy"]', '["comfort","smoky"]', 'bar', 4, 90,
  'coffee', '/assets/dish-filter-coffee.jpg', 0, 0, 20
),
(
  (SELECT id FROM categories WHERE slug='desserts'),
  'alphonso-mango-mastani', 'Pune Alphonso Mango Mastani', 'आंबा मस्तानी',
  'Our crown jewel — thick Ratnagiri mango shake topped with mango gelato, pistachios, saffron & rose petals.',
  235.00, 325.00, 'Tall Glass', 1, 0,
  '["dairy","nuts"]', '["sweet","comfort"]', 'dessert', 5, 440,
  'mastani', '/assets/dish-mastani.jpg', 1, 1, 21
),
(
  (SELECT id FROM categories WHERE slug='desserts'),
  'warm-ukadiche-modak', 'Warm Ukadiche Modak (Duo)', 'उकडीचे मोदक',
  'Delicate steamed rice-flour dumplings filled with molten jaggery, grated coconut & cardamom, drizzled with saffron ghee.',
  190.00, 310.00, '2 Pieces', 1, 0,
  '["dairy"]', '["sweet","comfort"]', 'dessert', 7, 290,
  'modak', '/assets/dish-ukadiche-modak.jpg', 1, 1, 22
),
(
  (SELECT id FROM categories WHERE slug='desserts'),
  'gulab-jamun-rabri-jar', 'Warm Gulab Jamun Rabri', 'गुलाबजाम रबडी',
  'Khoya dumplings steeped in rose-cardamom syrup layered over chilled saffron almond rabri.',
  180.00, NULL, 'Jar', 1, 0,
  '["dairy","gluten","nuts"]', '["sweet","comfort"]', 'dessert', 5, 410,
  'dessert', '/assets/dish-gulab-jamun.jpg', 0, 0, 23
)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  image_url = VALUES(image_url),
  sort_order = VALUES(sort_order);

-- Deals & Promo Codes
INSERT IGNORE INTO deals (code, title, description, discount_type, discount_value, min_order_amount, max_discount_amount, veg_only, badge_text, is_active, valid_until) VALUES
('PUNE15', 'Pune First Scan — 15% Off', 'Enjoy 15% off your dine-in order above ₹499 (max ₹200).', 'percent', 15.00, 499.00, 200.00, 0, '15% OFF', 1, '2027-12-31'),
('MISAL100', 'Flat ₹100 Off Combo', 'Save ₹100 flat when your table orders ₹699 or more.', 'flat', 100.00, 699.00, 100.00, 0, '₹100 OFF', 1, '2027-12-31'),
('GREEN50', 'Pure Veg Feast — ₹50 Off', 'Flat ₹50 off on 100% vegetarian orders above ₹349.', 'flat', 50.00, 349.00, 50.00, 1, 'VEG DEAL', 1, '2027-12-31');

-- Sample Guest Loyalty Profile
INSERT IGNORE INTO guests (phone, name, points_balance, total_visits, total_spent) VALUES
('9822012345', 'Aarav Kulkarni', 120, 4, 2400.00),
('9850098765', 'Meera Deshmukh', 85, 3, 1700.00);
