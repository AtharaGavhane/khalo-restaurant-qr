/* =====================================================================
   Khalo — Shared Client Helpers & Crisp SVG Dish Illustration Library
   ===================================================================== */

window.Khalo = (() => {
  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const money = (num, symbol = '₹') => {
    const n = Number(num || 0);
    return `${symbol}${n % 1 === 0 ? n.toLocaleString('en-IN') : n.toFixed(2)}`;
  };

  async function api(url, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && typeof opts.body !== 'string') {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(url, { credentials: 'include', ...opts, headers });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: text || 'Unexpected server response' };
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function toast(message, type = 'info', duration = 3600) {
    let stack = document.getElementById('khalo-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'khalo-toast-stack';
      stack.className = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-8px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function spiceLabel(level) {
    const map = ['Mild', 'Medium', 'Spicy', 'Kolhapuri Hot'];
    return map[Math.min(3, Math.max(0, Number(level) || 0))];
  }

  function spiceFlames(level) {
    const n = Math.min(3, Math.max(0, Number(level) || 0));
    if (n === 0) return '<span class="chip chip-muted">Mild</span>';
    return `<span class="chip chip-red" title="${esc(spiceLabel(n))}">${'🌶'.repeat(n)} ${esc(spiceLabel(n))}</span>`;
  }

  function formatTimeAgo(iso) {
    const ms = Math.max(0, Date.now() - new Date(iso).getTime());
    const sec = Math.floor(ms / 1000);
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function stationName(key) {
    return (
      {
        tandoor: 'Tandoor',
        curry: 'Curry & Mains',
        chaat: 'Chaat & Starters',
        bar: 'Bar & Chai',
        dessert: 'Desserts',
      }[key] || key
    );
  }

  // Real food photography with crisp SVG fallback
  function dishVisual(item, cls = '') {
    if (item.image_url) {
      return `<img class="${esc(cls)}" src="${esc(item.image_url)}" alt="${esc(item.name)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover" onerror="this.onerror=null;this.parentElement.innerHTML=Khalo.dishSvg(${JSON.stringify({ id: item.id, name: item.name, illustration_key: item.illustration_key }).replace(/"/g, '&quot;')},'${esc(cls)}')" />`;
    }
    return dishSvg(item, cls);
  }

  function dishSvg(item, cls = '') {
    const palettes = {
      misal: ['#3b170e', '#e85d04', '#ffba08', 'MISAL'],
      vadi: ['#1b3a28', '#52b788', '#f4d35e', 'VADI'],
      thali: ['#3d2512', '#d97706', '#fde68a', 'THALI'],
      wada: ['#3a200f', '#ea580c', '#fed7aa', 'WADA'],
      tikka: ['#431407', '#f97316', '#fde047', 'TIKKA'],
      chicken_tikka: ['#450a0a', '#ef4444', '#fbbf24', 'THECHA'],
      chaat: ['#3b1d2a', '#e11d48', '#fcd34d', 'CHAAT'],
      prawns: ['#102a43', '#f97316', '#fdba74', 'MALVANI'],
      curry: ['#421a09', '#d97706', '#fef08a', 'HANDI'],
      rassa: ['#4a0d0d', '#dc2626', '#fde68a', 'RASSA'],
      butter_chicken: ['#4a180c', '#ea580c', '#ffedd5', 'MAKHANI'],
      dal: ['#231710', '#b45309', '#fef3c7', 'DAL'],
      naan: ['#3a2818', '#d4a373', '#fefae0', 'NAAN'],
      bhakri: ['#36281c', '#c8a27a', '#f5ebe0', 'BHAKRI'],
      rice: ['#1e293b', '#e2e8f0', '#fbbf24', 'RICE'],
      solkadhi: ['#4a0f2c', '#ec4899', '#fbcfe8', 'KOKUM'],
      cooler: ['#3f1024', '#f43f5e', '#fde68a', 'FIZZ'],
      chai: ['#3b2112', '#c26d27', '#fde68a', 'CHAI'],
      coffee: ['#261710', '#a16207', '#fef3c7', 'KAAPI'],
      mastani: ['#4a2508', '#f59e0b', '#fef08a', 'MASTANI'],
      modak: ['#422006', '#eab308', '#fef9c3', 'MODAK'],
      dessert: ['#3b1222', '#e11d48', '#fde68a', 'SWEET'],
    };
    const [bg, accent, hi, tag] = palettes[item.illustration_key] || palettes.curry;
    const isDrink = ['solkadhi', 'cooler', 'chai', 'coffee', 'mastani'].includes(item.illustration_key);
    const id = `g_${item.id || Math.random().toString(36).slice(2, 7)}`;

    const shape = isDrink
      ? `
        <rect x="82" y="42" width="76" height="96" rx="16" fill="url(#${id}b)" stroke="${hi}" stroke-width="2.5" stroke-opacity=".55"/>
        <ellipse cx="120" cy="48" rx="34" ry="8" fill="${hi}" fill-opacity=".85"/>
        <path d="M128 18 L142 52" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-opacity=".75"/>
        <circle cx="105" cy="90" r="5" fill="#fff" fill-opacity=".35"/>
        <circle cx="132" cy="108" r="7" fill="#fff" fill-opacity=".28"/>
      `
      : `
        <ellipse cx="120" cy="116" rx="68" ry="20" fill="#000" fill-opacity=".35"/>
        <ellipse cx="120" cy="98" rx="64" ry="26" fill="${hi}" fill-opacity=".22" stroke="${hi}" stroke-width="2.5"/>
        <path d="M56 96 Q120 154 184 96" fill="url(#${id}b)" stroke="${hi}" stroke-width="2" stroke-opacity=".5"/>
        <ellipse cx="120" cy="94" rx="54" ry="18" fill="${accent}"/>
        <circle cx="98" cy="90" r="9" fill="${hi}" fill-opacity=".85"/>
        <circle cx="126" cy="96" r="11" fill="#fff" fill-opacity=".28"/>
        <circle cx="142" cy="86" r="7" fill="${hi}" fill-opacity=".9"/>
        <path d="M106 66 Q102 52 110 42" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-opacity=".45"/>
        <path d="M132 62 Q128 48 136 38" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-opacity=".4"/>
      `;

    return `
      <svg class="${esc(cls)}" viewBox="0 0 240 180" role="img" aria-label="${esc(item.name)}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="${id}a" cx="50%" cy="35%" r="75%">
            <stop offset="0%" stop-color="${accent}" stop-opacity=".45"/>
            <stop offset="100%" stop-color="${bg}"/>
          </radialGradient>
          <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${accent}"/>
            <stop offset="100%" stop-color="${bg}"/>
          </linearGradient>
        </defs>
        <rect width="240" height="180" fill="url(#${id}a)"/>
        <circle cx="205" cy="28" r="46" fill="${hi}" fill-opacity=".08"/>
        <circle cx="26" cy="158" r="52" fill="${accent}" fill-opacity=".14"/>
        ${shape}
        <text x="120" y="164" text-anchor="middle" fill="${hi}" fill-opacity=".75" font-size="11" font-weight="800" letter-spacing="2.8" font-family="system-ui,sans-serif">${esc(tag)}</text>
      </svg>
    `;
  }

  return { esc, money, api, toast, spiceLabel, spiceFlames, formatTimeAgo, stationName, dishVisual, dishSvg };
})();
