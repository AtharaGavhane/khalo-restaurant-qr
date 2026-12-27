# Khalo – Restaurant QR Ordering System

A full-stack restaurant ordering system for dine-in restaurants in Pune. Guests scan a table QR code, order from their phone, and the order flows to the floor staff and kitchen in real time.

> Portfolio project built with AI assistance. All payments are **demo only** and no real money is charged. Menu, prices and restaurant details are sample data.

## Features

**Guest (no login, no app install)**
- Menu with prices, allergens, spice level, veg / non-veg and deals
- Cart, live order status and bill (tip, split, demo UPI / card / cash)
- Call waiter, Wi-Fi details, reward points, reviews
- Rule-based dish suggestions by taste, budget and allergies
- Tic-tac-toe, solo or table vs table

**Staff** – live floor map, help requests, one-tap send to kitchen

**Kitchen** – live order display with timers and stations

**Admin** – sales dashboard, menu, deals, tables and QR codes, settings, user logins

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript, GSAP |
| Backend | Node.js, Express |
| Real time | Socket.IO |
| Database | MySQL (local) / TiDB Cloud (online) |
| Security | bcrypt password hashing, JWT cookie sessions, role-based access, Helmet, login rate limit |

## Run locally

Requirements: Node.js 18+ and MySQL 8.

```bash
git clone <your-repo-url>
cd khalo
npm install
copy .env.example .env      # Windows (use cp on Mac/Linux), then edit .env
npm run init-db             # creates tables, sample data and logins
npm start
```

Open http://localhost:3000

`npm run init-db` sets the three login passwords from the `SEED_*` values in `.env`, so run it for first-time setup only.

## Pages

| Page | URL |
|---|---|
| Landing | `/` |
| Guest menu | `/order?table=T01` |
| Staff | `/staff` |
| Kitchen | `/kitchen` |
| Admin | `/admin` |
| Users (admin only) | `/users-admin` |

## Environment variables

| Name | Purpose |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Database connection |
| `DB_SSL` | `true` for a hosted database |
| `JWT_SECRET` | Long random string for sessions |
| `COOKIE_SECURE` | `true` when served over HTTPS |
| `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_KITCHEN_PASSWORD` | Initial passwords |

Never commit `.env`.