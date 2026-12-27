-- =====================================================================
-- Khalo — Restaurant QR Ordering System (Pune, India)
-- Database Schema (MySQL 8.0+)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS khalo_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE khalo_db;

-- 1. Restaurant Settings (single-row config editable by Admin)
CREATE TABLE IF NOT EXISTS settings (
  id INT PRIMARY KEY DEFAULT 1,
  restaurant_name VARCHAR(120) NOT NULL DEFAULT 'Khalo Kitchen',
  tagline VARCHAR(180) NOT NULL DEFAULT 'Modern Pune Dining & Tapas',
  address VARCHAR(255) NOT NULL DEFAULT 'Lane 6, Koregaon Park, Pune 411001, Maharashtra',
  phone VARCHAR(40) NOT NULL DEFAULT '+91 20 2615 4488',
  gstin VARCHAR(32) NOT NULL DEFAULT '27AABCK1234F1Z5',
  currency_symbol VARCHAR(8) NOT NULL DEFAULT '₹',
  gst_percent DECIMAL(5,2) NOT NULL DEFAULT 5.00,
  service_charge_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  wifi_ssid VARCHAR(80) NOT NULL DEFAULT 'Khalo-Guest-5G',
  wifi_password VARCHAR(80) NOT NULL DEFAULT 'PuneMisal@2026',
  wifi_note VARCHAR(180) NOT NULL DEFAULT 'Complimentary high-speed Wi-Fi for dine-in guests.',
  points_per_unit DECIMAL(6,2) NOT NULL DEFAULT 1.00,
  spend_per_point DECIMAL(8,2) NOT NULL DEFAULT 20.00,
  point_value_inr DECIMAL(6,2) NOT NULL DEFAULT 1.00,
  max_redeem_percent DECIMAL(5,2) NOT NULL DEFAULT 25.00,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Users (Role-based access: admin, staff, kitchen)
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(140) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'staff', 'kitchen') NOT NULL,
  station ENUM('all', 'tandoor', 'curry', 'chaat', 'bar', 'dessert') NOT NULL DEFAULT 'all',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Dining Tables
CREATE TABLE IF NOT EXISTS dining_tables (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_code VARCHAR(16) NOT NULL UNIQUE,
  label VARCHAR(60) NOT NULL,
  section ENUM('Indoor AC', 'Courtyard', 'Rooftop') NOT NULL DEFAULT 'Indoor AC',
  capacity TINYINT UNSIGNED NOT NULL DEFAULT 4,
  status ENUM('available', 'occupied', 'order_pending', 'preparing', 'ready', 'bill_requested', 'help_requested') NOT NULL DEFAULT 'available',
  pos_x SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  pos_y SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  current_session_code VARCHAR(40) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. Menu Categories
CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(180) NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- 5. Menu Items
CREATE TABLE IF NOT EXISTS menu_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  slug VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  marathi_name VARCHAR(120) NULL,
  description TEXT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  large_price DECIMAL(10,2) NULL,
  portion_label VARCHAR(40) NOT NULL DEFAULT 'Regular',
  is_veg TINYINT(1) NOT NULL DEFAULT 1,
  spice_level TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '0=Mild,1=Medium,2=Spicy,3=Kolhapuri Fiery',
  allergens JSON NOT NULL COMMENT 'Array of allergen strings e.g. ["peanuts","dairy"]',
  taste_tags JSON NOT NULL COMMENT 'Array of tags e.g. ["spicy","tangy","smoky","comfort","sweet","light"]',
  station ENUM('tandoor', 'curry', 'chaat', 'bar', 'dessert') NOT NULL DEFAULT 'curry',
  prep_minutes TINYINT UNSIGNED NOT NULL DEFAULT 12,
  calories SMALLINT UNSIGNED NULL,
  illustration_key VARCHAR(60) NOT NULL DEFAULT 'curry',
  image_url VARCHAR(255) NULL,
  is_bestseller TINYINT(1) NOT NULL DEFAULT 0,
  is_chefs_pick TINYINT(1) NOT NULL DEFAULT 0,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_menu_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  INDEX idx_menu_cat (category_id),
  INDEX idx_menu_avail (is_available, station)
) ENGINE=InnoDB;

-- 6. Deals & Promo Codes
CREATE TABLE IF NOT EXISTS deals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  title VARCHAR(100) NOT NULL,
  description VARCHAR(220) NOT NULL,
  discount_type ENUM('percent', 'flat') NOT NULL DEFAULT 'percent',
  discount_value DECIMAL(10,2) NOT NULL,
  min_order_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  max_discount_amount DECIMAL(10,2) NULL,
  veg_only TINYINT(1) NOT NULL DEFAULT 0,
  badge_text VARCHAR(40) NOT NULL DEFAULT 'DEAL',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  valid_until DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 7. Guests / Reward Points Ledger
CREATE TABLE IF NOT EXISTS guests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  phone VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL DEFAULT 'Guest',
  points_balance INT NOT NULL DEFAULT 0,
  total_visits INT NOT NULL DEFAULT 0,
  total_spent DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 8. Orders
CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL UNIQUE,
  table_id INT NOT NULL,
  table_code VARCHAR(16) NOT NULL,
  guest_id INT NULL,
  guest_name VARCHAR(100) NULL,
  guest_phone VARCHAR(20) NULL,
  status ENUM('pending', 'accepted', 'preparing', 'ready', 'served', 'paid', 'cancelled') NOT NULL DEFAULT 'pending',
  notes TEXT NULL,
  allergy_note VARCHAR(255) NULL,
  deal_code VARCHAR(32) NULL,
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  points_redeemed INT NOT NULL DEFAULT 0,
  points_discount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  service_charge DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  gst_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  tip_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  points_earned INT NOT NULL DEFAULT 0,
  split_count TINYINT UNSIGNED NOT NULL DEFAULT 1,
  payment_status ENUM('unpaid', 'paid_demo', 'cash_requested') NOT NULL DEFAULT 'unpaid',
  payment_method ENUM('upi', 'card', 'cash') NULL,
  payment_ref VARCHAR(64) NULL,
  accepted_by INT NULL,
  accepted_at DATETIME NULL,
  preparing_at DATETIME NULL,
  ready_at DATETIME NULL,
  served_at DATETIME NULL,
  paid_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_table FOREIGN KEY (table_id) REFERENCES dining_tables(id) ON DELETE RESTRICT,
  CONSTRAINT fk_orders_guest FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE SET NULL,
  CONSTRAINT fk_orders_accepted_by FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_orders_status (status, created_at),
  INDEX idx_orders_table (table_code, status)
) ENGINE=InnoDB;

-- 9. Order Items (per-station KDS tracking + server-computed prices)
CREATE TABLE IF NOT EXISTS order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  menu_item_id INT NOT NULL,
  item_name VARCHAR(120) NOT NULL,
  portion_choice ENUM('regular', 'large') NOT NULL DEFAULT 'regular',
  unit_price DECIMAL(10,2) NOT NULL,
  quantity TINYINT UNSIGNED NOT NULL DEFAULT 1,
  line_total DECIMAL(10,2) NOT NULL,
  station ENUM('tandoor', 'curry', 'chaat', 'bar', 'dessert') NOT NULL DEFAULT 'curry',
  is_veg TINYINT(1) NOT NULL DEFAULT 1,
  allergens_snapshot JSON NOT NULL,
  item_notes VARCHAR(200) NULL,
  item_status ENUM('pending', 'preparing', 'ready', 'served') NOT NULL DEFAULT 'pending',
  started_at DATETIME NULL,
  ready_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_oi_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_oi_menu FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE RESTRICT,
  INDEX idx_oi_station (station, item_status),
  INDEX idx_oi_order (order_id)
) ENGINE=InnoDB;

-- 10. Waiter Help Requests
CREATE TABLE IF NOT EXISTS waiter_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_id INT NOT NULL,
  table_code VARCHAR(16) NOT NULL,
  reason ENUM('water', 'cutlery', 'bill', 'allergy_help', 'assistance') NOT NULL DEFAULT 'assistance',
  message VARCHAR(200) NULL,
  status ENUM('open', 'acknowledged', 'resolved') NOT NULL DEFAULT 'open',
  handled_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  CONSTRAINT fk_wr_table FOREIGN KEY (table_id) REFERENCES dining_tables(id) ON DELETE CASCADE,
  CONSTRAINT fk_wr_user FOREIGN KEY (handled_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_wr_status (status, created_at)
) ENGINE=InnoDB;

-- 11. One-Tap Reviews
CREATE TABLE IF NOT EXISTS reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NULL,
  table_code VARCHAR(16) NOT NULL,
  guest_name VARCHAR(100) NULL,
  rating TINYINT UNSIGNED NOT NULL,
  tags JSON NULL,
  comment VARCHAR(400) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reviews_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
  INDEX idx_reviews_created (created_at)
) ENGINE=InnoDB;

-- 12. Tic-Tac-Toe Match Logs (optional leaderboard stats)
CREATE TABLE IF NOT EXISTS game_scores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mode ENUM('solo', 'table_vs_table') NOT NULL,
  table_x VARCHAR(16) NOT NULL,
  table_o VARCHAR(16) NULL,
  winner VARCHAR(24) NOT NULL,
  played_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
