/* App shell: boot, sign-in (online and offline), navigation and the sync indicator. */
(function () {
  'use strict';
  var App = window.App;
  var UI = App.UI;
  var esc = App.esc;
  var $ = App.$;
  var active = null;
  var ALL = ['admin', 'manager', 'cashier'];
  var STAFF = ['admin', 'manager'];

  var ROUTES = [
    { id: 'dashboard', label: function () { return 'Dashboard'; }, icon: 'dashboard', roles: ALL },
    { id: 'pos', label: function () { return 'New sale'; }, icon: 'pos', roles: ALL },
    { id: 'sales', label: function () { return 'Sales'; }, icon: 'sales', roles: ALL },
    { id: 'products', label: function () { return App.T('items'); }, icon: 'products', roles: STAFF },
    { id: 'stock', label: function () { return 'Stock'; }, icon: 'stock', roles: STAFF },
    { id: 'people', label: function () { return App.isManager() ? App.T('customer') + 's & suppliers' : App.T('customer') + 's'; }, icon: 'people', roles: ALL },
    { id: 'expenses', label: function () { return 'Expenses'; }, icon: 'expenses', roles: STAFF },
    { id: 'reports', label: function () { return 'Reports'; }, icon: 'reports', roles: STAFF },
    { id: 'settings', label: function () { return 'Settings'; }, icon: 'settings', roles: STAFF },
    { id: 'website', label: function () { return 'Website'; }, icon: 'globe', roles: ['admin'], badge: function () { return App.state.newEnquiries || 0; } }
  ];

  /* ---------- session persistence ---------- */
  App.persistSession = function () {
    return IDB.metaSet('session', { user: App.state.user, csrf: App.state.csrf });
  };

  function hashPassword(username, password, salt) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve(null);
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']).then(function (key) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(username.toLowerCase() + ':' + salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
    }).then(function (bits) {
      return Array.prototype.map.call(new Uint8Array(bits), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }

  /* ---------- login ---------- */
  function showLogin(message) {
    var name = localStorage.getItem('inv_name') || 'Inventory';
    var brand = localStorage.getItem('inv_brand');
    if (brand) document.documentElement.style.setProperty('--brand', brand);
    document.getElementById('app').innerHTML =
      '<div class="login"><form class="card" id="lf" autocomplete="on">' +
      '<div class="logo img">' + App.logoHtml() + '</div>' +
      '<h2>' + esc(name) + '</h2><p class="muted" style="margin:2px 0 18px">Sign in to continue</p>' +
      '<div id="lerr">' + (message ? '<div class="err">' + esc(message) + '</div>' : '') + '</div>' +
      UI.field('Username', '<input name="username" autocomplete="username" autocapitalize="none" required>') +
      UI.field('Password', '<input name="password" type="password" autocomplete="current-password" required>') +
      '<button class="btn primary lg block" id="lgo">Sign in</button>' +
      '<p class="muted note">' + (navigator.onLine ? 'You need to sign in online the first time on each device. After that you can sign in even without internet.' : 'You are offline. You can only sign in if you have signed in on this device before.') + '</p>' +
      '<p class="muted note" style="margin-top:6px"><a href="website/">See the kinds of shops this system runs</a></p>' +
      '</form></div>';
    var form = $('#lf');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = UI.formValues(form);
      var btn = $('#lgo');
      btn.disabled = true;
      btn.textContent = 'Signing in…';
      doLogin(v.username.trim(), v.password).catch(function (err) {
        $('#lerr').innerHTML = '<div class="err">' + esc(err.message || 'Could not sign in') + '</div>';
        btn.disabled = false;
        btn.textContent = 'Sign in';
      });
    });
    setTimeout(function () { var i = form.querySelector('input'); if (i) i.focus(); }, 30);
  }

  function doLogin(username, password) {
    return App.api('api/auth.php?action=login', { username: username, password: password }).then(function (res) {
      if (res.json && res.json.ok) return loginSuccess(res.json, username, password);
      if (res.json && res.json.error === 'not_installed') { location.href = 'install.php'; return; }
      throw new Error((res.json && res.json.message) || 'Could not sign in');
    }, function (err) {
      if (err.network) return offlineLogin(username, password);
      throw err;
    });
  }

  function loginSuccess(json, username, password) {
    App.state.user = json.user;
    App.state.csrf = json.csrf;
    App.state.authExpired = false;
    App.state.sessionVerified = true;
    var salt = App.uuid();
    return hashPassword(username, password, salt).then(function (hash) {
      if (hash) return IDB.metaSet('cred:' + username.toLowerCase(), { salt: salt, hash: hash, user: json.user });
    }).then(App.persistSession).then(startApp);
  }

  function offlineLogin(username, password) {
    var key = 'cred:' + username.toLowerCase();
    return IDB.metaGet(key).then(function (cred) {
      if (!cred) throw new Error('No internet connection, and this account has not signed in on this device before. Connect to the internet and sign in once.');
      return hashPassword(username, password, cred.salt).then(function (hash) {
        if (!hash || hash !== cred.hash) throw new Error('Wrong username or password.');
        App.state.user = cred.user;
        App.state.csrf = null;
        App.state.sessionVerified = false;
        return App.persistSession().then(startApp);
      });
    });
  }

  /** Session expired on the server while the user kept working: sign in again to resume syncing. */
  function reauth() {
    var u = App.state.user;
    if (!u) return;
    UI.modal({
      title: 'Sign in to resume syncing',
      html: '<p class="muted" style="margin-top:0">Your sign-in expired. Nothing is lost: your work is saved on this device and will upload after you sign in as <b>' + esc(u.username) + '</b>.</p>' +
        '<div id="rerr"></div><form id="rf">' + UI.field('Password', '<input name="password" type="password" autocomplete="current-password" required>') + '</form>',
      footer: '<button class="btn" data-close>Later</button><button class="btn primary" id="rgo">Sign in</button>',
      onMount: function (el, api) {
        function go() {
          var pw = el.querySelector('[name=password]').value;
          if (!pw) return;
          App.api('api/auth.php?action=login', { username: u.username, password: pw }).then(function (res) {
            if (res.json && res.json.ok && res.json.user.id === u.id) {
              App.state.csrf = res.json.csrf;
              App.state.user = res.json.user;
              App.state.authExpired = false;
              App.state.sessionVerified = true;
              App.persistSession();
              api.close();
              renderBanner();
              App.Sync.run();
              UI.toast('Signed in. Syncing…', 'ok');
            } else {
              el.querySelector('#rerr').innerHTML = '<div class="banner">' + esc((res.json && res.json.message) || 'Could not sign in as this user.') + '</div>';
            }
          }, function () {
            el.querySelector('#rerr').innerHTML = '<div class="banner">Still offline. Try again when you have internet.</div>';
          });
        }
        el.querySelector('#rgo').addEventListener('click', go);
        el.querySelector('#rf').addEventListener('submit', function (e) { e.preventDefault(); go(); });
      }
    });
  }

  function logout() {
    var go = function () {
      App.api('api/auth.php?action=logout', {}).catch(function () { /* offline: local sign-out only */ }).then(function () {
        return IDB.write(['meta'], function (tx) { tx.metaSet('session', null); });
      }).then(function () {
        App.state.user = null;
        App.state.csrf = null;
        active = null;
        showLogin();
      });
    };
    if (App.state.pending > 0) {
      UI.confirm('You have ' + App.state.pending + ' change(s) that have not been uploaded yet. They stay safely on this device and upload after you sign in again with internet. Sign out now?', { okText: 'Sign out' }).then(function (ok) { if (ok) go(); });
    } else go();
  }

  /* ---------- shell ---------- */
  function startApp() {
    App.reloadSettings();
    renderShell();
    window.addEventListener('hashchange', route);
    route();
    App.Sync.start();
    if (App.pollEnquiries) App.pollEnquiries();
  }

  function renderShell() {
    var u = App.state.user;
    var name = App.settings.business_name || 'Inventory';
    $('#app').innerHTML =
      '<div class="shell"><aside class="side" id="side">' +
      '<div class="brand"><div class="logo img" id="biz-logo">' + App.logoHtml() + '</div><div class="nm" id="biz">' + esc(name) + '</div></div>' +
      '<nav class="nav" id="nav"></nav>' +
      '<div class="me"><div class="who"><b>' + esc(u.full_name) + '</b><small>' + esc(u.role) + '</small></div>' +
      '<button class="icon-btn" id="logout" title="Sign out" aria-label="Sign out">' + App.icon('logout') + '</button></div></aside>' +
      '<div class="scrim" id="scrim"></div>' +
      '<div class="main"><header class="top"><button class="icon-btn menu-btn" id="menu" aria-label="Menu">' + App.icon('menu', 22) + '</button>' +
      '<h1 id="title"></h1><button class="icon-btn theme-btn" id="themebtn"></button><button class="pill" id="syncpill"></button></header>' +
      '<div id="banner"></div><main id="view"></main></div></div>';
    $('#logout').addEventListener('click', logout);
    $('#menu').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
    $('#scrim').addEventListener('click', function () { document.body.classList.remove('nav-open'); });
    $('#syncpill').addEventListener('click', function () {
      if (App.state.authExpired) { reauth(); return; }
      if (!App.state.online) { UI.toast('You are offline. Changes are saved and will sync automatically.'); }
      App.Sync.run();
    });
    $('#themebtn').addEventListener('click', App.theme.toggle);
    renderTheme();
    renderPill();
    renderBanner();
  }

  function renderTheme() {
    var b = $('#themebtn');
    if (!b) return;
    var dark = App.theme.effective() === 'dark';
    b.innerHTML = App.icon(dark ? 'sun' : 'moon', 18);
    b.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
    b.setAttribute('aria-label', b.title);
  }
  App.on('theme', renderTheme);

  function renderNav() {
    var cur = currentId();
    $('#nav').innerHTML = ROUTES.filter(function (r) { return r.roles.indexOf(App.role()) >= 0; }).map(function (r) {
      var n = r.badge ? r.badge() : 0;
      return '<a href="#/' + r.id + '" class="' + (r.id === cur ? 'active' : '') + '">' + App.icon(r.icon) + '<span>' + esc(r.label()) + '</span>' + (n ? '<em class="navbadge">' + n + '</em>' : '') + '</a>';
    }).join('');
    var biz = $('#biz');
    if (biz) { biz.textContent = App.settings.business_name; }
    var bl = $('#biz-logo');
    if (bl) bl.innerHTML = App.logoHtml();
  }

  function defaultRoute() { return App.role() === 'cashier' ? 'pos' : 'dashboard'; }
  function currentId() { return (location.hash.replace(/^#\/?/, '').split('?')[0]) || defaultRoute(); }

  function route() {
    if (!App.state.user) return;
    var id = currentId();
    var r = ROUTES.filter(function (x) { return x.id === id && x.roles.indexOf(App.role()) >= 0; })[0];
    if (!r || !App.pages[id]) { location.hash = '#/' + defaultRoute(); return; }
    active = App.pages[id];
    $('#title').textContent = r.label();
    renderNav();
    document.body.classList.remove('nav-open');
    var view = $('#view');
    view.innerHTML = '';
    window.scrollTo(0, 0);
    active.render(view);
  }
  App.route = route;

  function renderPill() {
    var pill = $('#syncpill');
    if (!pill) return;
    var s = App.state;
    var cls = 'pill';
    var label;
    if (s.authExpired) { cls += ' error'; label = 'Sign in to sync'; }
    else if (!s.online) { cls += ' offline'; label = 'Offline' + (s.pending ? ' · ' + s.pending + ' saved' : ''); }
    else if (s.syncing) { cls += ' syncing'; label = 'Syncing…'; }
    else if (s.syncError) { cls += ' error'; label = 'Sync problem'; }
    else if (s.pending) { label = s.pending + ' waiting'; }
    else { label = 'Synced'; }
    pill.className = cls;
    pill.title = s.syncError || (s.lastSync ? 'Last synced ' + s.lastSync.toLocaleTimeString() : '');
    pill.innerHTML = '<span class="dot"></span><span class="label">' + esc(label) + '</span>';
  }

  function renderBanner() {
    var b = $('#banner');
    if (!b) return;
    if (App.state.authExpired) {
      b.style.padding = '14px 22px 0';
      b.innerHTML = '<div class="banner">' + App.icon('alert') + '<span>Your sign-in has expired, so changes cannot upload yet. Your work is safe on this device.</span><button class="btn sm primary" id="reauth">Sign in</button></div>';
      $('#reauth').addEventListener('click', reauth);
    } else {
      b.style.padding = '';
      b.innerHTML = '';
    }
  }

  App.on('badge', function () { if (App.state.user) renderNav(); });
  App.on('sync', renderPill);
  App.on('auth', function () { renderBanner(); renderPill(); });
  App.on('data', function () {
    if (!App.state.user) return;
    if (UI.modalOpen()) return;
    renderNav();
    if (active && active.refresh) active.refresh();
  });
  App.on('sync', function () { if (active && active.onSync && !UI.modalOpen()) active.onSync(); });

  /* ---------- boot ---------- */
  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* needs HTTPS or localhost */ });
    }
    IDB.open().then(function () { return App.Data.load(); }).then(function () {
      App.reloadSettings();
      return IDB.metaGet('session');
    }).then(function (sess) {
      if (sess && sess.user) {
        App.state.user = sess.user;
        App.state.csrf = sess.csrf || null;
        App.state.sessionVerified = false;
        startApp();
      } else {
        showLogin(new URLSearchParams(location.search).get('installed') ? 'Installation complete. Sign in with the administrator account you just created.' : '');
      }
    }).catch(function (err) {
      console.error(err);
      document.getElementById('app').innerHTML = '<div class="login"><div class="card"><h2>Cannot start</h2><p class="muted">This browser blocked local storage (private browsing?). Offline mode needs it. Open the app in a normal window and try again.</p></div></div>';
    });
  }

  App.pages = App.pages || {};
  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})();
