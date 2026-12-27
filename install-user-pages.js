// Put this and users-page.js next to server.js, then run: node install-users-page.js
const fs = require('fs');
const path = require('path');
const root = __dirname;

function patch(file, done, regex, replacement) {
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes(done)) return console.log('Already done:', path.relative(root, file));
  if (!regex.test(text)) return console.log('NOT CHANGED (line not found):', path.relative(root, file));
  fs.copyFileSync(file, file + '.bak');
  fs.writeFileSync(file, text.replace(regex, replacement));
  console.log('Updated:', path.relative(root, file));
}

function find(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const hit = find(p); if (hit) return hit; }
    else if (e.name === 'admin.html') return p;
  }
}

if (!fs.existsSync(path.join(root, 'users-page.js'))) {
  console.log('users-page.js is missing. Put it in this folder first.');
  process.exit(1);
}
patch(path.join(root, 'server.js'), "require('./users-page')",
  /((?:const|let|var)\s+app\s*=\s*express\(\)\s*;?)/, "$1\nrequire('./users-page')(app);");

const html = find(root);
if (html) patch(html, 'href="/users-admin"',
  /(<a href="\/admin" class="active">Admin Studio<\/a>)/, '$1\n        <a href="/users-admin">Users</a>');
else console.log('admin.html not found.');