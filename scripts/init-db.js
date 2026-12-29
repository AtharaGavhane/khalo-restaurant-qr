'use strict';

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

dotenv.config();

async function run() {
  const seedOnly = process.argv.includes('--seed-only');
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const database = process.env.DB_NAME || 'khalo_db';

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@khalo.in';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'ChangeMeAdmin!2026';
  const staffEmail = process.env.SEED_STAFF_EMAIL || 'staff@khalo.in';
  const staffPassword = process.env.SEED_STAFF_PASSWORD || 'ChangeMeStaff!2026';
  const kitchenEmail = process.env.SEED_KITCHEN_EMAIL || 'kitchen@khalo.in';
  const kitchenPassword = process.env.SEED_KITCHEN_PASSWORD || 'ChangeMeKitchen!2026';

  console.log(`[Khalo DB] Connecting to MySQL at ${host}:${port} as ${user}...`);
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
    ...(process.env.DB_SSL === 'true'
      ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: false } }
      : {}),
  });

  try {
    if (!seedOnly) {
      const schemaSql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
      console.log('[Khalo DB] Applying schema.sql...');
      await conn.query(schemaSql);
    }

    await conn.query(`USE \`${database.replace(/`/g, '')}\``);

    const seedSql = fs.readFileSync(path.join(__dirname, '..', 'seed.sql'), 'utf8');
    console.log('[Khalo DB] Applying seed.sql...');
    await conn.query(seedSql);

    // Hash and upsert role accounts from .env (never hardcoded plain-text in DB)
    const users = [
      { name: 'Khalo Admin', email: adminEmail, pass: adminPassword, role: 'admin', station: 'all' },
      { name: 'Rohan Staff', email: staffEmail, pass: staffPassword, role: 'staff', station: 'all' },
      { name: 'Chef Tanvi', email: kitchenEmail, pass: kitchenPassword, role: 'kitchen', station: 'all' },
    ];

    for (const u of users) {
      const hash = await bcrypt.hash(u.pass, 10);
      await conn.query(
        `INSERT INTO users (name, email, password_hash, role, station, is_active)
         VALUES (?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash), role = VALUES(role), is_active = 1`,
        [u.name, u.email, hash, u.role, u.station]
      );
    }

    console.log('[Khalo DB] Success! Database ready with Pune sample data and hashed role accounts:');
    console.log(`  - Admin:   ${adminEmail}`);
    console.log(`  - Staff:   ${staffEmail}`);
    console.log(`  - Kitchen: ${kitchenEmail}`);
    console.log('  (Passwords are taken from your .env SEED_* variables.)');
  } finally {
    await conn.end();
  }
}

run().catch((err) => {
  console.error('[Khalo DB] Failed:', err.message);
  process.exit(1);
});
