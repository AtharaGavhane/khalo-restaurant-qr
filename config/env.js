'use strict';

const dotenv = require('dotenv');
dotenv.config();

const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3000,
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, ''),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'khalo_db',
  },
  jwt: {
    secret: process.env.JWT_SECRET || '',
    expiresIn: process.env.JWT_EXPIRES_IN || '12h',
  },
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  demoPayments: process.env.DEMO_PAYMENTS !== 'false',
};

if (!config.jwt.secret) {
  if (config.env === 'production') {
    throw new Error('JWT_SECRET must be set in .env for production!');
  }
  const crypto = require('crypto');
  config.jwt.secret = crypto.randomBytes(48).toString('hex');
  console.warn('[Khalo] Warning: JWT_SECRET not set in .env; generated ephemeral dev secret.');
}

module.exports = config;
