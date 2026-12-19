/* Settings: this is where each shop customises the system. */
(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;

  var FEATURES = [
    ['images', 'Product photos', 'Show photos on the sale screen and in lists'],
    ['table_service', 'Table / order numbers on sales', 'Restaurants and pubs'],
    ['barcode', 'Barcodes and scanner search', 'Works with USB scanners that type into the search box'],
    ['expiry', 'Expiry dates', 'Blocks sale of expired items and warns before expiry'],
    ['batch', 'Batch numbers', 'Pharmacy and food'],
    ['prescription', 'Prescription-only items (Rx)', 'Cashier must confirm the prescription'],
    ['credit', 'Customer accounts (sell on credit)', 'Track balances and record payments'],
    ['discount', 'Discounts at checkout', ''],
    ['tax', 'Add tax to sales', 'Set the rate under Business'],
    ['track_stock_default', 'Track stock for new items by default', 'Turn off for made-to-order menus'],
    ['allow_negative_stock', 'Allow selling more than is in stock', 'Useful when stock is counted later']
  ];

  var Settings = App.pages.settings = {
    tab: 'business',

    render: function (root) {
      var self = this;
      this.root = root;
      var tabs = [['business', 'Business'], ['labels', 'Labels & features'], ['fields', 'Extra fields']];
      if (App.isAdmin()) tabs.push(['staff', 'Staff']);
      tabs.push(['sync', 'Sync & backup']);
      root.innerHTML = '<div class="page-head"><h2>Settings</h2></div><div class="tabs" id="stabs">' +
        tabs.map(function (t) { return '<button data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div id="sbody"></div>';
      $('#stabs', root).addEventListener('click', function (e) {
        var b = e.target.closest('[data-t]');
        if (b) { self.tab = b.getAttribute('data-t'); self.draw(); }
      });
      this.draw();
    },
    // Do not rebuild forms under the user's fingers on background syncs.
    refresh: function () { if (this.tab === 'sync' && this.root && $('#sbody', this.root)) this.drawSync(); },
    onSync: function () { if (this.tab === 'sync' && this.root && $('#sbody', this.root)) this.drawSync(); },

    draw: function () {
      var self = this;
      App.$$('#stabs button', this.root).forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-t') === self.tab); });
      var body = $('#sbody', this.root);
      if (this.tab === 'business') this.drawBusiness(body);
      else if (this.tab === 'labels') this.drawLabels(body);
      else if (this.tab === 'fields') this.drawFields(body);
      else if (this.tab === 'staff') this.drawStaff(body);
      else this.drawSync();
    },

    drawBusiness: function (body) {
      var s = App.settings;
      var presets = App.presets || {};
      body.innerHTML = '<form class="card pad" id="bf" style="max-width:720px"><div class="form-grid">' +
        '<div class="full">' + UI.field('Business name', '<input name="business_name" required value="' + esc(s.business_name) + '">') + '</div>' +
        UI.field('Phone', '<input name="phone" value="' + esc(s.phone) + '">') + UI.field('Currency symbol', '<input name="currency" maxlength="6" value="' + esc(s.currency) + '">') +
        '<div class="full">' + UI.field('Address (shown on receipts)', '<input name="address" value="' + esc(s.address) + '">') + '</div>' +
        UI.field('Tax rate (%)', '<input name="tax_rate" type="number" min="0" step="any" value="' + esc(s.tax_rate) + '">', 'Applies only if "Add tax to sales" is on.') +
        UI.field('Brand colour', '<input name="brand_color" type="color" value="' + esc(s.brand_color) + '" style="padding:2px;height:38px">') +
        '<div class="full">' + UI.field('Receipt footer message', '<input name="receipt_footer" value="' + esc(s.receipt_footer) + '">') + '</div></div>' +
        '<button class="btn primary">Save</button></form>' +
        '<div class="card pad" style="max-width:720px;margin-top:16px" id="logocard"><h3>Logo</h3><p class="muted" style="margin-top:0">Shown on the sign-in page, the menu, receipts, the website and the phone home-screen icon. Until you upload one, the system shows the Bentech mark.</p>' +
        '<div class="logo-card"><div class="logo-prev" id="logoprev">' + App.logoHtml('') + '</div><div>' +
        '<div class="row"><label class="btn primary" for="logofile">' + App.icon('upload', 16) + ' Upload logo</label><input type="file" id="logofile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>' +
        '<button class="btn" id="logoreset"' + (s.logo ? '' : ' disabled') + '>Use default</button></div>' +
        '<p class="muted" style="margin:8px 0 0;max-width:34em">A square logo on a transparent background (PNG or SVG) looks best, especially for the phone icon. Wide logos work too. Only administrators can change it.</p></div></div></div>' +
        '<div class="card pad" style="max-width:720px;margin-top:16px"><h3>Appearance on this device</h3><p class="muted" style="margin-top:0">Each device remembers its own choice. Auto follows the device setting.</p>' +
        '<div class="seg" id="theme-seg"><button data-th="auto">Auto</button><button data-th="light">Light</button><button data-th="dark">Dark</button></div></div>' +
        '<div class="card pad" style="max-width:720px;margin-top:16px"><h3>Switch business type</h3><p class="muted" style="margin-top:0">Re-applies the labels, features, units and extra fields of another type. Your products, sales and categories are not touched.</p>' +
        '<div class="row"><select id="ptype" style="max-width:300px">' + UI.options(Object.keys(presets).map(function (k) { return { value: k, label: presets[k].label }; }), s.business_type) + '</select><button class="btn" id="papply">Apply</button></div></div>';
      $('#bf', body).addEventListener('submit', function (e) {
        e.preventDefault();
        var v = UI.formValues(e.target);
        Promise.all([['business_name', v.business_name.trim()], ['phone', v.phone.trim()], ['currency', v.currency.trim()], ['address', v.address.trim()],
          ['tax_rate', String(App.num(v.tax_rate))], ['brand_color', v.brand_color], ['receipt_footer', v.receipt_footer.trim()]].map(function (kv) {
          return D.setSetting(kv[0], kv[1]);
        })).then(function () { UI.toast('Saved', 'ok'); App.emit('data'); });
      });
      var lf = $('#logofile', body);
      if (App.role() !== 'admin') { $('#logocard', body).style.display = 'none'; }
      lf.addEventListener('change', function () {
        var f = lf.files[0]; if (!f) return;
        UI.resizeLogo(f).then(function (url) { return D.setSetting('logo', url); }).then(function () { UI.toast('Logo saved', 'ok'); App.emit('data'); Settings.draw(); }, function (e) { UI.toast(e.message, 'error'); });
      });
      $('#logoreset', body).addEventListener('click', function () {
        UI.confirm('Go back to the default logo?', { okText: 'Use default' }).then(function (ok) {
          if (ok) D.setSetting('logo', '').then(function () { UI.toast('Default logo restored', 'ok'); App.emit('data'); Settings.draw(); });
        });
      });
      function markTheme() { App.$$('#theme-seg button', body).forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-th') === App.theme.get()); }); }
      markTheme();
      $('#theme-seg', body).addEventListener('click', function (e) {
        var b = e.target.closest('[data-th]');
        if (b) { App.theme.set(b.getAttribute('data-th')); markTheme(); }
      });
      $('#papply', body).addEventListener('click', function () {
        var key = $('#ptype', body).value, p = presets[key];
        if (!p) return;
        UI.confirm('Apply the "' + p.label + '" settings? This replaces your current labels, features, units and extra fields.', { okText: 'Apply' }).then(function (ok) {
          if (!ok) return;
          Promise.all([D.setSetting('business_type', key), D.setSetting('terms', p.terms), D.setSetting('features', p.features), D.setSetting('units', p.units), D.setSetting('custom_fields', p.custom_fields)])
            .then(function () { UI.toast('Applied', 'ok'); App.emit('data'); Settings.draw(); });
        });
      });
    },

    drawLabels: function (body) {
      var s = App.settings;
      var termRows = [['item', 'One item is called', 'Product'], ['items', 'Many items are called', 'Products'], ['category', 'Groups are called', 'Category'], ['customer', 'Buyers are called', 'Customer'], ['table', 'Table label', 'Table']];
      body.innerHTML = '<form class="card pad" id="lf" style="max-width:720px"><h3>What do you call things?</h3><div class="form-grid">' +
        termRows.map(function (t) { return UI.field(t[1], '<input name="t_' + t[0] + '" value="' + esc(s.terms[t[0]]) + '" placeholder="' + t[2] + '">'); }).join('') + '</div>' +
        '<h3 style="margin-top:8px">Features</h3>' + FEATURES.map(function (f) {
          return '<label class="check" style="align-items:flex-start"><input type="checkbox" name="f_' + f[0] + '"' + (s.features[f[0]] ? ' checked' : '') + ' style="margin-top:4px"><span>' + esc(f[1]) + (f[2] ? '<br><small>' + esc(f[2]) + '</small>' : '') + '</span></label>';
        }).join('') +
        '<h3 style="margin-top:14px">Units</h3>' + UI.field('Units of measure (comma separated)', '<input name="units" value="' + esc(s.units.join(', ')) + '">') +
        '<button class="btn primary">Save</button></form>';
      $('#lf', body).addEventListener('submit', function (e) {
        e.preventDefault();
        var v = UI.formValues(e.target);
        var terms = {}, feats = {};
        termRows.forEach(function (t) { terms[t[0]] = (v['t_' + t[0]] || '').trim() || t[2]; });
        FEATURES.forEach(function (f) { feats[f[0]] = !!v['f_' + f[0]]; });
        var units = v.units.split(',').map(function (u) { return u.trim(); }).filter(Boolean);
        Promise.all([D.setSetting('terms', terms), D.setSetting('features', feats), D.setSetting('units', units)]).then(function () { UI.toast('Saved', 'ok'); App.emit('data'); });
      });
    },

    drawFields: function (body) {
      var self = this;
      var fields = App.settings.custom_fields.slice();
      body.innerHTML = '<div class="card pad" style="max-width:720px"><h3>Extra fields on every ' + esc(App.T('item').toLowerCase()) + '</h3><p class="muted" style="margin-top:0">Add details that matter to your shop, such as brand, size, strength or alcohol %.</p><div id="flist"></div>' +
        '<form id="ff" class="row" style="margin-top:12px;align-items:flex-end"><label class="fld grow" style="margin:0"><span>Field name</span><input name="label" required placeholder="e.g. Brand"></label>' +
        '<label class="fld" style="margin:0"><span>Type</span><select name="type"><option value="text">Text</option><option value="number">Number</option><option value="select">Choice list</option></select></label>' +
        '<label class="fld grow" style="margin:0;display:none" id="fopt"><span>Choices (comma separated)</span><input name="options"></label><button class="btn primary">Add field</button></form></div>';
      function draw() {
        $('#flist', body).innerHTML = fields.length ? '<table class="t"><tbody>' + fields.map(function (f, i) {
          return '<tr><td><b>' + esc(f.label) + '</b></td><td class="muted">' + esc(f.type) + (f.options ? ': ' + esc(f.options.join(', ')) : '') + '</td><td class="actions"><button class="icon-btn" data-i="' + i + '" aria-label="Remove">' + App.icon('trash', 16) + '</button></td></tr>';
        }).join('') + '</tbody></table>' : UI.empty('No extra fields yet');
      }
      function persist() { return D.setSetting('custom_fields', fields).then(function () { UI.toast('Saved', 'ok'); }); }
      draw();
      var form = $('#ff', body);
      form.elements.type.addEventListener('change', function () { $('#fopt', body).style.display = form.elements.type.value === 'select' ? '' : 'none'; });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var v = UI.formValues(form);
        var key = v.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field';
        while (fields.some(function (f) { return f.key === key; })) key += '_2';
        var f = { key: key, label: v.label.trim(), type: v.type };
        if (v.type === 'select') f.options = v.options.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        fields.push(f);
        form.reset();
        $('#fopt', body).style.display = 'none';
        draw(); persist();
      });
      $('#flist', body).addEventListener('click', function (e) {
        var b = e.target.closest('[data-i]');
        if (!b) return;
        fields.splice(+b.getAttribute('data-i'), 1);
        draw(); persist();
      });
    },

    drawStaff: function (body) {
      var self = this;
      body.innerHTML = '<div class="card pad" style="max-width:820px"><div class="row" style="margin-bottom:10px"><h3 class="grow" style="margin:0">Staff accounts</h3><button class="btn primary" id="unew">' + App.icon('plus', 16) + ' Add staff</button></div>' +
        '<p class="muted" style="margin-top:0"><b>Cashier</b>: makes sales and records customer payments. <b>Manager</b>: also manages products, stock, expenses and reports. <b>Admin</b>: everything, including staff and settings.</p><div id="ulist">Loading…</div></div>';
      $('#unew', body).addEventListener('click', function () { self.staffEdit(); });
      this.loadStaff();
    },

    loadStaff: function () {
      var self = this;
      var el = $('#ulist', this.root);
      App.api('api/users.php?action=list').then(function (res) {
        if (!el || !el.isConnected) return;
        if (!res.json || !res.json.ok) { el.innerHTML = '<div class="banner">' + esc((res.json && res.json.message) || 'Could not load staff.') + '</div>'; return; }
        self.users = res.json.users;
        el.innerHTML = '<table class="t"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th></th></tr></thead><tbody>' + res.json.users.map(function (u) {
          return '<tr class="click" data-id="' + u.id + '"><td><b>' + esc(u.full_name) + '</b></td><td>' + esc(u.username) + '</td><td style="text-transform:capitalize">' + esc(u.role) + '</td><td>' + (u.active ? '' : UI.badge('Disabled', 'bad')) + '</td></tr>';
        }).join('') + '</tbody></table>';
        el.querySelectorAll('tr.click').forEach(function (tr) { tr.addEventListener('click', function () { self.staffEdit(+tr.getAttribute('data-id')); }); });
      }, function () {
        if (el && el.isConnected) el.innerHTML = '<div class="banner">Staff accounts can only be managed while online.</div>';
      });
    },

    staffEdit: function (id) {
      var self = this;
      var u = id ? (this.users || []).filter(function (x) { return x.id === id; })[0] : null;
      var m = UI.modal({
        title: u ? 'Edit ' + u.full_name : 'Add staff',
        html: '<form id="uf">' + UI.field('Full name', '<input name="full_name" required value="' + esc(u ? u.full_name : '') + '">') +
          UI.field('Username', '<input name="username" required pattern="[A-Za-z0-9._-]{3,50}" autocapitalize="none" value="' + esc(u ? u.username : '') + '"' + (u ? ' disabled' : '') + '>') +
          UI.field('Role', '<select name="role">' + UI.options([{ value: 'cashier', label: 'Cashier' }, { value: 'manager', label: 'Manager' }, { value: 'admin', label: 'Admin' }], u ? u.role : 'cashier') + '</select>') +
          UI.field(u ? 'New password (leave empty to keep)' : 'Password', '<input name="password" type="password" minlength="6" autocomplete="new-password"' + (u ? '' : ' required') + '>') +
          (u ? '<label class="check"><input type="checkbox" name="active"' + (u.active ? ' checked' : '') + '> Account is active</label>' : '') + '</form><div id="uerr"></div>',
        footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="usave">Save</button>',
        onMount: function (el) {
          var form = el.querySelector('#uf');
          function save() {
            if (!form.reportValidity()) return;
            var v = UI.formValues(form);
            var body = u ? { id: u.id, full_name: v.full_name.trim(), role: v.role, password: v.password, active: v.active } : { username: v.username.trim(), full_name: v.full_name.trim(), role: v.role, password: v.password };
            App.api('api/users.php?action=' + (u ? 'update' : 'create'), body).then(function (res) {
              if (res.json && res.json.ok) { m.close(); UI.toast('Saved', 'ok'); self.loadStaff(); }
              else el.querySelector('#uerr').innerHTML = '<div class="banner">' + esc((res.json && res.json.message) || 'Could not save') + '</div>';
            }, function () { el.querySelector('#uerr').innerHTML = '<div class="banner">You are offline. Try again when connected.</div>'; });
          }
          el.querySelector('#usave').addEventListener('click', save);
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
        }
      });
    },

    drawSync: function () {
      var self = this;
      var body = $('#sbody', this.root);
      var s = App.state;
      Promise.all([App.Sync.getErrors(), IDB.outboxAll()]).then(function (r) {
        if (!body.isConnected || self.tab !== 'sync') return;
        var errs = r[0], ops = r[1];
        body.innerHTML = '<div class="card pad" style="max-width:760px"><h3>Sync status</h3>' +
          '<div class="sum"><span class="muted">Connection</span><b>' + (s.online ? 'Online' : 'Offline') + '</b></div>' +
          '<div class="sum"><span class="muted">Waiting to upload</span><b>' + ops.length + ' change' + (ops.length === 1 ? '' : 's') + '</b></div>' +
          '<div class="sum"><span class="muted">Last successful sync</span><b>' + (s.lastSync ? esc(s.lastSync.toLocaleString()) : 'Not yet this session') + '</b></div>' +
          (s.syncError ? '<div class="banner" style="margin-top:10px">' + esc(s.syncError) + '</div>' : '') +
          '<div class="row" style="margin-top:12px"><button class="btn primary" id="snow"' + (s.online ? '' : ' disabled') + '>' + App.icon('sync', 16) + ' Sync now</button><button class="btn" id="sbk">' + App.icon('download', 16) + ' Download backup</button>' +
          '<button class="btn" id="sfull">Re-download everything</button></div>' +
          '<p class="muted">Changes made offline are stored safely on this device and upload automatically as soon as the internet returns. Sales, stock movements and customer payments are added (never overwritten), so two devices working offline at the same time will not lose each other\'s work.</p></div>' +
          (errs.length ? '<div class="card pad" style="max-width:760px;margin-top:16px"><div class="row"><h3 class="grow" style="margin:0">Changes the server rejected</h3><button class="btn sm" id="sclr">Clear</button></div><p class="muted">These were not saved on the server, usually because of a permission or invalid data.</p><table class="t"><tbody>' +
            errs.map(function (e) { return '<tr><td class="nowrap">' + esc(e.at) + '</td><td>' + esc(e.entity) + '</td><td>' + esc(e.message) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '');
        $('#snow', body).addEventListener('click', function () { App.Sync.run().then(function () { self.drawSync(); }); });
        $('#sbk', body).addEventListener('click', function () {
          D.exportAll().then(function (all) { UI.download('inventory-backup-' + App.today() + '.json', JSON.stringify(all, null, 1), 'application/json'); });
        });
        $('#sfull', body).addEventListener('click', function () {
          UI.confirm('Delete this device\'s copy of the data and download everything from the server again? Only possible when nothing is waiting to upload.', { okText: 'Re-download' }).then(function (ok) {
            if (!ok) return;
            App.Sync.fullResync().then(function () { UI.toast('Data refreshed', 'ok'); App.emit('data'); }, function (e) { UI.toast(e.message, 'error'); });
          });
        });
        var clr = $('#sclr', body);
        if (clr) clr.addEventListener('click', function () { App.Sync.clearErrors().then(function () { self.drawSync(); }); });
      });
    }
  };

  // Presets are needed for "switch business type".
  App.loadPresets().catch(function () { /* offline and not cached yet: switch option stays empty */ });
})();
