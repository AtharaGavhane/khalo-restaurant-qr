'use strict';

const http = require('http');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');

const config = require('./config/env');
const { checkConnection } = require('./db/pool');
const { attachSockets } = require('./sockets');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { getLocalLanIp } = require('./utils/helpers');

const authRoutes = require('./routes/auth');
const publicRoutes = require('./routes/public');
const orderRoutes = require('./routes/orders');
const staffRoutes = require('./routes/staff');
const kitchenRoutes = require('./routes/kitchen');
const adminRoutes = require('./routes/admin');
const aiRoutes = require('./routes/ai');

const app = express();
require('./users-page')(app);
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
});

app.set('io', io);
app.set('trust proxy', 1);

// Security headers (allows inline SVGs, local vendor GSAP, Google Fonts, data: QR images)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

// Serve bundled GSAP offline-first from node_modules
app.use('/vendor/gsap', express.static(path.join(__dirname, 'node_modules', 'gsap', 'dist')));

// Static frontend
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir, { extensions: ['html'] }));

// Friendly page routes
app.get('/order', (_req, res) => res.sendFile(path.join(publicDir, 'order.html')));
app.get('/staff', (_req, res) => res.sendFile(path.join(publicDir, 'staff.html')));
app.get('/kitchen', (_req, res) => res.sendFile(path.join(publicDir, 'kitchen.html')));
app.get('/admin', (_req, res) => res.sendFile(path.join(publicDir, 'admin.html')));
app.get('/login', (_req, res) => res.sendFile(path.join(publicDir, 'login.html')));

// Lightweight liveness check for Render / uptime monitors
app.get('/api/ping', (_req, res) => {
  res.json({ ok: true, service: 'Khalo QR Ordering API' });
});

// Health check (checks MySQL / TiDB connectivity)
app.get('/api/health', async (_req, res) => {
  try {
    await checkConnection();
    res.json({ status: 'ok', database: 'connected', service: 'Khalo QR Ordering API' });
  } catch (err) {
    res.status(503).json({ status: 'degraded', database: 'disconnected', error: err.message });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/kitchen', kitchenRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai', aiRoutes);

app.use('/api', notFoundHandler);
app.use(errorHandler);

// Real-time sockets
attachSockets(io);

// Prevent transient async/DB errors from crashing the Render container into 502
process.on('unhandledRejection', (reason) => {
  console.error('[Khalo] Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[Khalo] Uncaught Exception:', err);
});

server.listen(config.port, '0.0.0.0', async () => {
  const lanIp = getLocalLanIp();
  console.log('\n====================================================');
  console.log('  KHALO — Pune Restaurant QR Ordering System');
  console.log('====================================================');
  console.log(`  Landing Page : http://localhost:${config.port}/`);
  console.log(`  Customer QR  : http://localhost:${config.port}/order?table=T01`);
  console.log(`  Phone LAN URL: http://${lanIp}:${config.port}/order?table=T01`);
  console.log(`  Staff Map    : http://localhost:${config.port}/staff`);
  console.log(`  Kitchen KDS  : http://localhost:${config.port}/kitchen`);
  console.log(`  Admin Panel  : http://localhost:${config.port}/admin`);
  console.log('====================================================\n');

  try {
    await checkConnection();
    console.log('[Khalo DB] Connected to MySQL database:', config.db.database);
  } catch (err) {
    console.error('[Khalo DB] Could not connect to MySQL yet:', err.message);
    console.error('  -> Check your .env DB_* settings and run `npm run init-db`.\n');
  }
});
