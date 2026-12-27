# Khalo — Restaurant QR Ordering System (Pune, India)

A complete, real-time restaurant QR ordering platform built for restaurants in **Pune, India** — featuring a GSAP parallax landing page, mobile-first guest ordering, live Staff Floor Map, station-routed Kitchen Display System (KDS), Admin & QR Studio, rule-based AI dish recommender, and Table-vs-Table Tic-Tac-Toe.

> **Demo Payment Notice:** UPI, Card, and Cash checkout flows are **DEMO ONLY** — no real money is charged.

---

## Features

- **Landing Page (`/`)**: Layered parallax design, soft ambient glows, glass cards, light 3D tilt, GSAP ScrollTrigger animations, respects `prefers-reduced-motion`.
- **Customer QR App (`/order?table=T01`)**:
  - Menu with custom photography + crisp SVG illustrations (sharp from mobile to 4K)
  - Veg/Non-Veg FSSAI badges, spice meters, portion sizes (Regular / Large), allergens & Marathi dish names
  - Deals / promo codes, search, dietary & allergen exclusion filters
  - Cart & order with **100% server-calculated prices, discounts, GST & reward points**
  - Live order status tracker over Socket.IO
  - Call Waiter button (Water, Cutlery, Allergy Help, Bill, Assistance)
  - Live Wi-Fi details modal (set by Admin)
  - Reward points lookup, earn & redeem
  - **AI Dish Guide** (rule-based taste, budget & allergy matcher with mandatory staff confirmation warning)
  - **Tic-Tac-Toe** (Solo vs Smart Minimax AI + live Table-vs-Table Socket.IO multiplayer)
  - Split bill, tip selector, demo UPI / Card / Cash payment, printable GST receipt & one-tap review
- **Staff Floor Map (`/staff`)**: Live dining zones (Indoor AC, Courtyard, Rooftop), waiter help alerts, and one-tap **Accept & Send to Kitchen**.
- **Kitchen Display System (`/kitchen`)**: Fast dark high-contrast board with live SLA timers, allergy alerts, chime sound, and 5 stations (`Tandoor`, `Curry & Mains`, `Chaat & Starters`, `Bar & Chai`, `Desserts`).
- **Admin & QR Studio (`/admin`)**: Sales dashboard & hourly SVG chart, menu CRUD, deals manager, table manager, **real scannable QR code generator + printable cards**, and restaurant/Wi-Fi/GST settings.

---

## Tech Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript, GSAP (offline-bundled from `node_modules`)
- **Backend:** Node.js, Express, Socket.IO, MySQL (`mysql2/promise`)
- **Security:** `.env` secrets (`dotenv`), `bcryptjs` password hashing, JWT role-based auth (HttpOnly cookie), `helmet`, `express-rate-limit`, input validation, **100% parameterized SQL queries**, server-side pricing.

---

## Quick Start (Windows)

1. Copy `.env.example` to `.env` and enter your MySQL password (`DB_PASSWORD`).
2. Double-click **`start.bat`** — it will install packages if needed, initialize the MySQL database (`schema.sql` + `seed.sql` + hashed accounts), start the server, and open your browser!

### Manual Setup

```bash
copy .env.example .env
# Edit .env with your MySQL password
npm install
npm run init-db
npm start
```

### Default Login Accounts (configured in `.env`!)

Passwords are never hardcoded in source code — set them in `.env` before running `npm run init-db`:

- **Admin:** `SEED_ADMIN_EMAIL` (default `admin@khalo.in`) / `SEED_ADMIN_PASSWORD`
- **Staff:** `SEED_STAFF_EMAIL` (default `staff@khalo.in`) / `SEED_STAFF_PASSWORD`
- **Kitchen:** `SEED_KITCHEN_EMAIL` (default `kitchen@khalo.in`) / `SEED_KITCHEN_PASSWORD`

---

## Key Files

- `schema.sql` — MySQL 8.0+ relational schema (12 tables with FKs & indexes)
- `seed.sql` — Sample Pune menu (22 dishes), 12 tables, deals & loyalty guests
- `scripts/init-db.js` — Automated schema, seed & bcrypt user setup script
- `.env.example` — Environment template
- `start.bat` — One-click Windows launcher
