// node user.js  -> create a new login, or change the password of an existing one
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const load = n => require(require.resolve(n, { paths: [__dirname] }));

const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
}

const rl = readline.createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
const ask = async q => { process.stdout.write(q); return String((await lines.next()).value || '').trim(); };

(async () => {
  let bcrypt;
  try { bcrypt = load('bcryptjs'); } catch { bcrypt = load('bcrypt'); }
  const email = (await ask('Email: ')).toLowerCase();
  const password = await ask('New password (8+ characters): ');
  if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) throw new Error('Invalid email or password too short.');

  const db = await load('mysql2/promise').createConnection({
    host: env.DB_HOST || 'localhost', port: +(env.DB_PORT || 3306),
    user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
    ssl: env.DB_SSL === 'true' ? { minVersion: "TLSv1.2" } : undefined
  });
  try {
    const [cols] = await db.query('SHOW COLUMNS FROM users');
    const col = ['password_hash', 'password'].find(c => cols.some(x => x.Field === c));
    if (!col) throw new Error('Password column not found.');
    const hash = await bcrypt.hash(password, 10);
    const [found] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (found.length) {
      await db.execute(`UPDATE users SET ${col} = ?, is_active = 1 WHERE email = ?`, [hash, email]);
      console.log('Password changed for', email);
    } else {
      const name = await ask('Name: ');
      const role = (await ask('Role (admin / staff / kitchen): ')).toLowerCase();
      if (!['admin', 'staff', 'kitchen'].includes(role)) throw new Error('Wrong role.');
      await db.execute(`INSERT INTO users (name, email, role, ${col}, is_active) VALUES (?, ?, ?, ?, 1)`, [name, email, role, hash]);
      console.log('New login created for', email);
    }
  } finally { await db.end(); }
})().catch(e => { console.error('ERROR:', e.message); process.exitCode = 1; }).finally(() => rl.close());