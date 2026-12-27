// Khalo "Users" page (admin only). Add this line in server.js, right after: const app = express();
//     require('./users-page')(app);
// Then open /users-admin
const fs = require('fs');
const path = require('path');

module.exports = function (app) {
  const express = require('express');
  const load = n => require(require.resolve(n, { paths: [__dirname] }));
  let bcrypt;
  try { bcrypt = load('bcryptjs'); } catch { bcrypt = load('bcrypt'); }

  let pool;
  function db() {
    if (pool) return pool;
    const env = {};
    try {
      for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
        if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
      }
    } catch { /* hosted: values come from process.env */ }
    Object.assign(env, process.env);
    pool = load('mysql2/promise').createPool({
      host: env.DB_HOST || 'localhost', port: +(env.DB_PORT || 3306),
      user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
      ssl: env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2' } : undefined,
      connectionLimit: 3
    });
    return pool;
  }

  const fails = new Map(); // ip -> { n, until }

  app.get('/users-admin', (req, res) => res.type('html').send(PAGE));
  app.get('/users-admin/app.js', (req, res) => res.type('js').send(`(${client})()`));

  app.post('/users-admin/api', express.json({ limit: '5kb' }), async (req, res) => {
    const bad = (code, msg) => res.status(code).json({ error: msg });
    try {
      const b = req.body || {};
      const f = fails.get(req.ip);
      if (f && f.n >= 5 && f.until > Date.now()) return bad(429, 'Too many wrong tries. Wait 15 minutes.');

      const [cols] = await db().query('SHOW COLUMNS FROM users');
      const col = ['password_hash', 'password'].find(c => cols.some(x => x.Field === c));
      if (!col) return bad(500, 'Password column not found.');

      const [admins] = await db().execute(
        `SELECT ${col} AS h FROM users WHERE email = ? AND role = 'admin' AND is_active = 1`,
        [String(b.adminEmail || '').trim().toLowerCase()]);
      if (!admins.length || !(await bcrypt.compare(String(b.adminPassword || ''), admins[0].h))) {
        fails.set(req.ip, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 15 * 60000 });
        return bad(401, 'Wrong admin email or password.');
      }
      fails.delete(req.ip);

      const email = String(b.email || '').trim().toLowerCase();
      const password = String(b.password || '');
      const strong = password.length >= 8 && password.length <= 72;

      if (b.action === 'create') {
        const name = String(b.name || '').trim().slice(0, 80);
        if (!name || !/^\S+@\S+\.\S+$/.test(email) || !strong) return bad(400, 'Name, valid email and 8+ character password needed.');
        if (!['staff', 'kitchen'].includes(b.role)) return bad(400, 'Role must be staff or kitchen.');
        const [same] = await db().execute('SELECT id FROM users WHERE email = ?', [email]);
        if (same.length) return bad(400, 'This email already exists.');
        await db().execute(`INSERT INTO users (name, email, role, ${col}, is_active) VALUES (?, ?, ?, ?, 1)`,
          [name, email, b.role, await bcrypt.hash(password, 10)]);
      } else if (b.action === 'reset') {
        if (!strong) return bad(400, 'Password must be 8 to 72 characters.');
        await db().execute(`UPDATE users SET ${col} = ? WHERE id = ? AND role <> 'admin'`,
          [await bcrypt.hash(password, 10), Number(b.id) || 0]);
      } else if (b.action === 'toggle') {
        await db().execute(`UPDATE users SET is_active = 1 - is_active WHERE id = ? AND role <> 'admin'`, [Number(b.id) || 0]);
      } else if (b.action !== 'list') return bad(400, 'Unknown action.');

      const [users] = await db().query('SELECT id, name, email, role, is_active FROM users ORDER BY id');
      res.json({ users });
    } catch (e) {
      console.error('[users-page]', e.message);
      bad(500, 'Server error. See the terminal.');
    }
  });
};

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Khalo Users</title><style>
body{font-family:system-ui,sans-serif;background:#1c1210;color:#fff5e6;max-width:640px;margin:auto;padding:16px}
form,.u{background:#2e201c;border-radius:14px;padding:16px;margin:12px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
input,select,button{font:inherit;padding:10px;border-radius:8px;border:1px solid #5a4038;background:#fff;color:#222;flex:1;min-width:140px}
button{background:#f08a24;border:0;font-weight:700;cursor:pointer;flex:0 1 auto}
.u span{flex:1 1 100%}#msg{color:#ffd978}[hidden]{display:none!important}</style></head><body>
<h1>Users</h1><p id="msg"></p>
<form id="login"><input name="adminEmail" type="email" placeholder="Admin email" required><input name="adminPassword" type="password" placeholder="Admin password" required><button>Open</button></form>
<div id="panel" hidden><form id="add"><input name="name" placeholder="Name" required><input name="email" type="email" placeholder="New email" required><input name="password" type="password" placeholder="Password (8+)" minlength="8" required><select name="role"><option>staff</option><option>kitchen</option></select><button>Create login</button></form><div id="list"></div></div>
<p><a style="color:#f08a24" href="/admin">Back to Admin</a></p>
<script src="/users-admin/app.js"></script></body></html>`;

// runs in the browser
function client() {
  const $ = s => document.querySelector(s);
  let auth;
  async function call(data) {
    const r = await fetch('/users-admin/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...auth, ...data }) });
    const j = await r.json();
    if (!r.ok) { $('#msg').textContent = j.error; return false; }
    $('#msg').textContent = data.action === 'list' ? '' : 'Saved.';
    $('#login').hidden = true; $('#panel').hidden = false;
    $('#list').replaceChildren(...j.users.map(u => {
      const d = document.createElement('div'); d.className = 'u';
      const s = document.createElement('span');
      s.textContent = `${u.name} · ${u.email} · ${u.role} · ${u.is_active ? 'Active' : 'Disabled'}`;
      d.append(s);
      if (u.role !== 'admin') {
        const p = Object.assign(document.createElement('input'), { type: 'password', placeholder: 'New password' });
        const a = Object.assign(document.createElement('button'), { textContent: 'Reset password', onclick: () => call({ action: 'reset', id: u.id, password: p.value }) });
        const b = Object.assign(document.createElement('button'), { textContent: u.is_active ? 'Disable' : 'Enable', onclick: () => call({ action: 'toggle', id: u.id }) });
        d.append(p, a, b);
      }
      return d;
    }));
    return true;
  }
  $('#login').onsubmit = e => { e.preventDefault(); auth = Object.fromEntries(new FormData(e.target)); call({ action: 'list' }); };
  $('#add').onsubmit = async e => { e.preventDefault(); const f = e.target; if (await call({ action: 'create', ...Object.fromEntries(new FormData(f)) })) f.reset(); };
}