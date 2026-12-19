/* Core: shared helpers, settings, events, API access. */
(function () {
  'use strict';
  var App = window.App = {
    state: { user: null, csrf: null, online: navigator.onLine, authExpired: false, syncing: false, pending: 0, lastSync: null, syncError: '' },
    settings: {},
    pages: {},
    presets: null,
    _l: {}
  };

  /* ---------- events ---------- */
  App.on = function (name, fn) { (App._l[name] = App._l[name] || []).push(fn); };
  App.emit = function (name, arg) {
    (App._l[name] || []).forEach(function (fn) { try { fn(arg); } catch (e) { console.error(e); } });
  };

  /* ---------- small helpers ---------- */
  App.$ = function (s, r) { return (r || document).querySelector(s); };
  App.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  App.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  App.num = function (v) { var n = parseFloat(v); return isFinite(n) ? n : 0; };
  App.round2 = function (n) { return Math.round((n + Number.EPSILON) * 100) / 100; };
  App.qty = function (n) { return Math.round(App.num(n) * 1000) / 1000; };
  App.pad = function (n, l) { return String(n).padStart(l || 2, '0'); };

  /** Local date-time as "YYYY-MM-DD HH:MM:SS" (shop-local time; reports are by the shop's own calendar day). */
  App.stamp = function (d) {
    d = d || new Date();
    return d.getFullYear() + '-' + App.pad(d.getMonth() + 1) + '-' + App.pad(d.getDate()) + ' ' +
      App.pad(d.getHours()) + ':' + App.pad(d.getMinutes()) + ':' + App.pad(d.getSeconds());
  };
  App.today = function () { return App.stamp().slice(0, 10); };
  App.addDays = function (dateStr, n) {
    var d = new Date(dateStr + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return App.stamp(d).slice(0, 10);
  };
  App.fmtDate = function (s) {
    if (!s) return '';
    var d = new Date(String(s).slice(0, 10) + 'T12:00:00');
    return isNaN(d) ? s : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };
  App.fmtTime = function (s) { return s ? String(s).slice(11, 16) : ''; };
  App.fmtDateTime = function (s) { return s ? App.fmtDate(s) + ' ' + App.fmtTime(s) : ''; };

  App.uuid = function () {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* insecure context */ }
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };

  App.money = function (v) {
    var cur = App.settings.currency == null ? '$' : App.settings.currency;
    var n = App.num(v);
    var s = Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (n < 0 ? '-' : '') + cur + (cur.length > 1 ? ' ' : '') + s;
  };

  App.deviceId = (function () {
    var id = localStorage.getItem('inv_device');
    if (!id) { id = App.uuid(); localStorage.setItem('inv_device', id); }
    return id;
  })();
  App.deviceCode = App.deviceId.replace(/-/g, '').slice(0, 3).toUpperCase();

  App.nextReceiptNo = function () {
    var seq = parseInt(localStorage.getItem('inv_seq') || '0', 10) + 1;
    localStorage.setItem('inv_seq', String(seq));
    var d = new Date();
    return App.deviceCode + '-' + String(d.getFullYear()).slice(2) + App.pad(d.getMonth() + 1) + App.pad(d.getDate()) + '-' + App.pad(seq, 4);
  };

  App.PAYMENT_METHODS = { cash: 'Cash', card: 'Card', momo: 'Mobile money', credit: 'On account' };

  /* ---------- permissions ---------- */
  App.role = function () { return App.state.user ? App.state.user.role : ''; };
  App.isAdmin = function () { return App.role() === 'admin'; };
  App.isManager = function () { return App.role() === 'admin' || App.role() === 'manager'; };

  /* ---------- settings (stored as synced key/value rows) ---------- */
  var TERM_DEFAULTS = { item: 'Product', items: 'Products', category: 'Category', customer: 'Customer', table: 'Table' };
  var FEATURE_DEFAULTS = { images: true, barcode: false, expiry: false, batch: false, prescription: false, table_service: false, credit: true, tax: false, discount: true, track_stock_default: true, allow_negative_stock: false };

  App.reloadSettings = function () {
    var raw = {};
    App.Data.list('settings').forEach(function (s) { raw[s.uuid] = s.value; });
    function json(k, d) { try { return raw[k] ? JSON.parse(raw[k]) : d; } catch (e) { return d; } }
    App.settings = {
      business_name: raw.business_name || 'My Shop',
      business_type: raw.business_type || 'custom',
      address: raw.address || '',
      phone: raw.phone || '',
      currency: raw.currency == null ? '$' : raw.currency,
      tax_rate: App.num(raw.tax_rate),
      receipt_footer: raw.receipt_footer == null ? 'Thank you for your purchase!' : raw.receipt_footer,
      brand_color: raw.brand_color || '#1f7a6d',
      logo: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+={0,2}$/.test(raw.logo || '') ? raw.logo : '',
      terms: Object.assign({}, TERM_DEFAULTS, json('terms', {})),
      features: Object.assign({}, FEATURE_DEFAULTS, json('features', {})),
      units: json('units', ['pc', 'kg', 'pack']),
      custom_fields: json('custom_fields', [])
    };
    App.applyTheme();
  };
  App.T = function (k) { return App.settings.terms[k] || TERM_DEFAULTS[k] || k; };
  App.feature = function (k) { return !!(App.settings.features && App.settings.features[k]); };

  /** The shop's own logo if it uploaded one, otherwise the bundled default mark. */
  App.logoSrc = function () { return (App.settings && App.settings.logo) || 'assets/brand/bentech-mark.png'; };
  App.logoHtml = function (cls) { return '<img class="' + (cls || 'logo-img') + '" src="' + App.logoSrc() + '" alt="">'; };

  App.applyTheme = function () {
    var c = App.settings.brand_color || '#1f7a6d';
    document.documentElement.style.setProperty('--brand', c);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', c);
    document.title = App.settings.business_name + ' – Inventory';
    var key = (App.settings.logo || '').length;
    if (App._logoKey !== undefined && App._logoKey !== key) {
      var v = Date.now();
      var f = document.getElementById('favicon'), t = document.getElementById('touchicon');
      if (f) f.href = 'logo.php?size=64&v=' + v;
      if (t) t.href = 'logo.php?size=180&v=' + v;
    }
    App._logoKey = key;
    try {
      localStorage.setItem('inv_brand', c);
      localStorage.setItem('inv_name', App.settings.business_name);
    } catch (e) { /* storage full or blocked */ }
  };

  App.loadPresets = function () {
    if (App.presets) return Promise.resolve(App.presets);
    return fetch('assets/presets.json').then(function (r) { return r.json(); }).then(function (j) { App.presets = j; return j; });
  };

  /* ---------- network ---------- */
  App.setOnline = function (v) {
    if (App.state.online !== v) { App.state.online = v; App.emit('sync'); }
  };

  /** JSON request to our PHP API. Throws an Error with .network = true when the server cannot be reached. */
  App.api = function (path, body) {
    var init = { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json' } };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    if (App.state.csrf) init.headers['X-CSRF-Token'] = App.state.csrf;
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = null;
    if (ctl) { init.signal = ctl.signal; timer = setTimeout(function () { ctl.abort(); }, 25000); }
    return fetch(path, init).then(function (res) {
      clearTimeout(timer);
      return res.json().catch(function () { return null; }).then(function (json) {
        App.setOnline(true);
        return { status: res.status, json: json };
      });
    }, function () {
      clearTimeout(timer);
      App.setOnline(false);
      var err = new Error('Cannot reach the server');
      err.network = true;
      throw err;
    });
  };

  /** Multipart upload (FormData) to our PHP API. Same result shape as App.api. */
  App.apiForm = function (path, formData) {
    var init = { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json' }, body: formData };
    if (App.state.csrf) init.headers['X-CSRF-Token'] = App.state.csrf;
    return fetch(path, init).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (json) {
        App.setOnline(true);
        return { status: res.status, json: json };
      });
    }, function () {
      App.setOnline(false);
      var err = new Error('Cannot reach the server');
      err.network = true;
      throw err;
    });
  };

  /* ---------- theme (per device, not synced) ---------- */
  App.theme = {
    get: function () { try { return localStorage.getItem('inv_theme') || 'auto'; } catch (e) { return 'auto'; } },
    effective: function () {
      var t = App.theme.get();
      if (t === 'light' || t === 'dark') return t;
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    },
    apply: function () {
      var t = App.theme.get();
      if (t === 'auto') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', t);
      App.emit('theme');
    },
    set: function (t) {
      try { if (t === 'auto') localStorage.removeItem('inv_theme'); else localStorage.setItem('inv_theme', t); } catch (e) { /* storage blocked */ }
      App.theme.apply();
    },
    toggle: function () { App.theme.set(App.theme.effective() === 'dark' ? 'light' : 'dark'); }
  };
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function () { if (App.theme.get() === 'auto') App.emit('theme'); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }

  /* ---------- icons ---------- */
  var ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    pos: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
    sales: '<path d="M4 2v20l3-2 3 2 3-2 3 2 3-2V2l-3 2-3-2-3 2-3-2z"/><path d="M8 8h8M8 12h8"/>',
    products: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    stock: '<path d="M12 2l10 5-10 5L2 7z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
    people: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    expenses: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    reports: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    sync: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 15-3.4L23 10M1 14l4.5 4.4A9 9 0 0 0 20.5 15"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    print: '<path d="M6 9V2h12v7"/><rect x="6" y="14" width="12" height="8"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>',
    trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
    arrowup: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    arrowdown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
    alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>'
  };
  App.icon = function (name, size) {
    size = size || 20;
    return '<svg class="ico" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  };
})();
