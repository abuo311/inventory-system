/* Products / menu items / medicines: the labels, extra fields and options all come from Settings. */
(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;

  var Products = App.pages.products = {
    q: '', cat: '', filter: '',

    render: function (root) {
      var self = this;
      this.root = root;
      var items = App.T('items');
      root.innerHTML =
        '<div class="page-head"><h2>' + esc(items) + '</h2><button class="btn" id="pcats">Categories</button><button class="btn" id="pimp">' + App.icon('upload', 16) + ' Import CSV</button><button class="btn primary" id="padd">' + App.icon('plus', 16) + ' Add ' + esc(App.T('item').toLowerCase()) + '</button></div>' +
        '<div class="row" style="margin-bottom:12px"><div class="search">' + App.icon('search', 18) + '<input id="psearch" type="search" placeholder="Search ' + esc(items.toLowerCase()) + '…"></div>' +
        '<select id="pcat" style="width:auto"></select><select id="pfil" style="width:auto"><option value="">All</option><option value="low">Low / out of stock</option>' +
        (App.feature('expiry') ? '<option value="exp">Expired / expiring</option>' : '') + '<option value="off">Hidden from sales</option></select>' +
        '<button class="btn" id="pexp">' + App.icon('download', 16) + ' CSV</button></div>' +
        '<div class="card" id="plist"></div>';
      $('#padd', root).addEventListener('click', function () { self.edit(); });
      $('#pcats', root).addEventListener('click', function () { self.categories(); });
      $('#pimp', root).addEventListener('click', function () { App.Import.open('products'); });
      $('#psearch', root).addEventListener('input', UI.debounce(function (e) { self.q = e.target.value; self.draw(); }, 150));
      $('#pcat', root).addEventListener('change', function (e) { self.cat = e.target.value; self.draw(); });
      $('#pfil', root).addEventListener('change', function (e) { self.filter = e.target.value; self.draw(); });
      $('#pexp', root).addEventListener('click', function () { self.exportCsv(); });
      this.drawCatSelect();
      this.draw();
    },

    refresh: function () { if (this.root && $('#plist', this.root)) { this.drawCatSelect(); this.draw(); } },

    drawCatSelect: function () {
      var sel = $('#pcat', this.root);
      sel.innerHTML = UI.options(D.categories().map(function (c) { return { value: c.uuid, label: c.name }; }), this.cat, 'All ' + App.T('category').toLowerCase() + 's');
    },

    rows: function () {
      var q = this.q.trim().toLowerCase(), cat = this.cat, f = this.filter;
      return D.products().filter(function (p) {
        if (cat && p.category_uuid !== cat) return false;
        if (f === 'low') { var s = D.stockState(p); if (s !== 'low' && s !== 'out') return false; }
        if (f === 'exp' && !D.expiryState(p)) return false;
        if (f === 'off' && p.active !== 0) return false;
        if (!q) return true;
        return String(p.name).toLowerCase().indexOf(q) >= 0 || String(p.sku).toLowerCase().indexOf(q) >= 0 || String(p.barcode).toLowerCase().indexOf(q) >= 0;
      });
    },

    draw: function () {
      var self = this;
      var rows = this.rows();
      var list = $('#plist', this.root);
      if (!rows.length) { list.innerHTML = UI.empty('Nothing here yet', 'Use the Add button to create your first ' + App.T('item').toLowerCase() + '.'); return; }
      var showExp = App.feature('expiry');
      list.innerHTML = '<div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th class="hide-sm">' + esc(App.T('category')) + '</th><th class="r">Price</th><th class="r hide-sm">Cost</th><th class="r">Stock</th>' + (showExp ? '<th class="hide-sm">Expiry</th>' : '') + '<th></th></tr></thead><tbody>' +
        rows.slice(0, 400).map(function (p) {
          var st = D.stockState(p), ex = showExp ? D.expiryState(p) : '';
          var stock = st === 'untracked' ? '<span class="muted">not tracked</span>' : App.qty(p.stock_qty) + ' ' + esc(p.unit || '') + ' ' + (st === 'out' ? UI.badge('Out', 'bad') : st === 'low' ? UI.badge('Low', 'warn') : '');
          var thumb = App.feature('images') ? '<span class="thumb">' + (p.image ? '<img alt="" loading="lazy" src="' + esc(p.image) + '">' : esc(String(p.name).charAt(0).toUpperCase())) + '</span>' : '';
          return '<tr class="click" data-id="' + esc(p.uuid) + '"><td><div class="pn">' + thumb + '<div><b>' + esc(p.name) + '</b>' + (p.active === 0 ? ' ' + UI.badge('Hidden') : '') + (p.requires_rx ? ' ' + UI.badge('Rx', 'brand') : '') + (p.sku ? '<br><small>' + esc(p.sku) + '</small>' : '') + '</div></div></td>' +
            '<td class="hide-sm">' + esc(D.categoryName(p.category_uuid)) + '</td><td class="r">' + App.money(p.sell_price) + '</td><td class="r hide-sm">' + App.money(p.cost_price) + '</td><td class="r">' + stock + '</td>' +
            (showExp ? '<td class="hide-sm">' + (p.expiry_date ? esc(App.fmtDate(p.expiry_date)) + (ex === 'expired' ? ' ' + UI.badge('Expired', 'bad') : ex === 'soon' ? ' ' + UI.badge('Soon', 'warn') : '') : '') + '</td>' : '') +
            '<td class="actions">' + (App.Sync.isPending('products', p.uuid) ? UI.badge('Not uploaded', 'warn') : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (rows.length > 400 ? '<div class="muted c" style="padding:10px">Showing 400 of ' + rows.length + '. Search to find others.</div>' : '');
      list.querySelectorAll('tr.click').forEach(function (tr) { tr.addEventListener('click', function () { self.edit(tr.getAttribute('data-id')); }); });
    },

    edit: function (id) {
      var self = this;
      var p = id ? D.get('products', id) : null;
      var isNew = !p;
      var ex = p ? D.extra(p) : {};
      var cats = D.categories().map(function (c) { return { value: c.uuid, label: c.name }; });
      var units = App.settings.units.slice();
      if (p && p.unit && units.indexOf(p.unit) < 0) units.push(p.unit);
      var track = isNew ? App.feature('track_stock_default') : !!p.track_stock;

      var custom = App.settings.custom_fields.map(function (f) {
        var val = ex[f.key] == null ? '' : ex[f.key];
        var input = f.type === 'select'
          ? '<select name="x_' + esc(f.key) + '">' + UI.options(f.options || [], val, '—') + '</select>'
          : '<input name="x_' + esc(f.key) + '" type="' + (f.type === 'number' ? 'number" step="any' : 'text') + '" value="' + esc(val) + '">';
        return UI.field(f.label, input);
      }).join('');

      var imageData = p && p.image ? p.image : '';
      var photoBlock = App.feature('images')
        ? '<div class="img-field"><div class="img-prev" id="imgprev"></div><div class="img-actions">' +
          '<label class="btn" for="imgfile">' + App.icon('image', 16) + ' <span id="imgbtn">Add photo</span></label><input id="imgfile" type="file" accept="image/*" hidden>' +
          '<button type="button" class="btn sm ghost" id="imgrm">Remove photo</button><small>Shrunk automatically. Works offline.</small></div></div>'
        : '';
      var html = '<form id="pf">' + photoBlock + '<div class="form-grid">' +
        '<div class="full">' + UI.field('Name', '<input name="name" required value="' + esc(p ? p.name : '') + '">') + '</div>' +
        UI.field(App.T('category'), '<select name="category_uuid">' + UI.options(cats, p ? p.category_uuid : '', '— none —') + '</select>') +
        UI.field('Unit', '<select name="unit">' + UI.options(units, p ? p.unit : units[0], '—') + '</select>') +
        UI.field('Selling price', '<input name="sell_price" type="number" min="0" step="any" inputmode="decimal" required value="' + (p ? p.sell_price : '') + '">') +
        UI.field('Cost price', '<input name="cost_price" type="number" min="0" step="any" inputmode="decimal" value="' + (p ? p.cost_price : '') + '">', 'Used to work out profit.') +
        UI.field('SKU / code', '<input name="sku" value="' + esc(p ? p.sku : '') + '">') +
        (App.feature('barcode') ? UI.field('Barcode', '<input name="barcode" value="' + esc(p ? p.barcode : '') + '" placeholder="Scan or type">') : '') +
        (App.feature('expiry') ? UI.field('Expiry date', '<input name="expiry_date" type="date" value="' + esc(p && p.expiry_date ? String(p.expiry_date).slice(0, 10) : '') + '">') : '') +
        (App.feature('batch') ? UI.field('Batch number', '<input name="batch_no" value="' + esc(p ? p.batch_no : '') + '">') : '') +
        custom +
        '<div class="full">' + UI.field('Description', '<input name="description" value="' + esc(p ? p.description : '') + '">') + '</div>' +
        '</div>' +
        '<label class="check"><input type="checkbox" name="track_stock"' + (track ? ' checked' : '') + '> Track stock quantity for this ' + esc(App.T('item').toLowerCase()) + '</label>' +
        '<div id="stockbox" class="form-grid">' +
        (isNew ? UI.field('Opening stock', '<input name="opening" type="number" step="any" min="0" inputmode="decimal" value="0">') : UI.field('Current stock', '<input value="' + App.qty(p.stock_qty) + '" disabled>', 'Change it under Stock.')) +
        UI.field('Reorder level', '<input name="reorder_level" type="number" min="0" step="any" inputmode="decimal" value="' + (p ? p.reorder_level : 0) + '">', 'Warn when stock falls to this number.') +
        '</div>' +
        (App.feature('prescription') ? '<label class="check"><input type="checkbox" name="requires_rx"' + (p && p.requires_rx ? ' checked' : '') + '> Prescription only (Rx)</label>' : '') +
        '<label class="check"><input type="checkbox" name="active"' + (!p || p.active !== 0 ? ' checked' : '') + '> Available for sale</label>' +
        '</form>';

      var m = UI.modal({
        title: isNew ? 'Add ' + App.T('item').toLowerCase() : 'Edit ' + App.T('item').toLowerCase(),
        html: html, wide: true,
        footer: (!isNew ? '<button class="btn danger" id="pdel" style="margin-right:auto">Delete</button>' : '') + '<button class="btn" data-close>Cancel</button><button class="btn primary" id="psave">Save</button>',
        onMount: function (el) {
          var form = el.querySelector('#pf');
          var prev = el.querySelector('#imgprev');
          function drawPhoto() {
            if (!prev) return;
            prev.innerHTML = imageData ? '<img alt="" src="' + esc(imageData) + '">' : 'No photo';
            el.querySelector('#imgrm').style.display = imageData ? '' : 'none';
            el.querySelector('#imgbtn').textContent = imageData ? 'Change photo' : 'Add photo';
          }
          if (prev) {
            drawPhoto();
            el.querySelector('#imgfile').addEventListener('change', function (e) {
              var f = e.target.files && e.target.files[0];
              if (!f) return;
              UI.resizeImage(f).then(function (data) { imageData = data; drawPhoto(); }, function (err) { UI.toast(err.message, 'error'); });
              e.target.value = '';
            });
            el.querySelector('#imgrm').addEventListener('click', function () { imageData = ''; drawPhoto(); });
          }
          var tr = form.elements.track_stock;
          function toggle() { el.querySelector('#stockbox').style.display = tr.checked ? '' : 'none'; }
          tr.addEventListener('change', toggle);
          toggle();
          function save() {
            if (!form.reportValidity()) return;
            var v = UI.formValues(form);
            var obj = p ? Object.assign({}, p) : { stock_qty: 0 };
            obj.name = v.name.trim();
            obj.category_uuid = v.category_uuid || null;
            obj.unit = v.unit || '';
            obj.sell_price = App.round2(App.num(v.sell_price));
            obj.cost_price = App.round2(App.num(v.cost_price));
            obj.sku = (v.sku || '').trim();
            obj.barcode = (v.barcode || '').trim();
            obj.description = (v.description || '').trim();
            obj.expiry_date = v.expiry_date || null;
            obj.batch_no = (v.batch_no || '').trim();
            obj.track_stock = v.track_stock ? 1 : 0;
            obj.reorder_level = App.qty(v.reorder_level);
            obj.requires_rx = v.requires_rx ? 1 : 0;
            obj.active = v.active ? 1 : 0;
            obj.image = App.feature('images') ? imageData : (obj.image || '');
            var extra = {};
            App.settings.custom_fields.forEach(function (f) { var x = v['x_' + f.key]; if (x !== '' && x != null) extra[f.key] = x; });
            obj.extra = JSON.stringify(extra);
            if (obj.barcode) {
              var dup = D.products().filter(function (o) { return o.uuid !== obj.uuid && o.barcode === obj.barcode; })[0];
              if (dup) { UI.toast('Barcode already used by ' + dup.name, 'error'); return; }
            }
            var opening = isNew && obj.track_stock ? App.qty(v.opening) : 0;
            D.save('products', obj).then(function (saved) {
              return opening > 0 ? D.addMovement({ product_uuid: saved.uuid, qty_change: opening, type: 'opening', note: 'Opening stock' }) : null;
            }).then(function () { m.close(); UI.toast('Saved', 'ok'); });
          }
          el.querySelector('#psave').addEventListener('click', save);
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
          var del = el.querySelector('#pdel');
          if (del) del.addEventListener('click', function () {
            UI.confirm('Delete "' + p.name + '"? Past sales keep their records.', { danger: true, okText: 'Delete' }).then(function (ok) {
              if (ok) D.remove('products', p.uuid).then(function () { m.close(); UI.toast('Deleted'); });
            });
          });
        }
      });
    },

    categories: function () {
      var self = this;
      var m = UI.modal({
        title: App.T('category') + 's',
        html: '<div id="catlist"></div><form id="catf" class="row" style="margin-top:12px;flex-wrap:nowrap"><input name="name" placeholder="New ' + esc(App.T('category').toLowerCase()) + ' name" required><button class="btn primary">Add</button></form>',
        footer: '<button class="btn primary" data-close>Done</button>',
        onClose: function () { self.refresh(); },
        onMount: function (el) {
          function draw() {
            var cats = D.categories();
            el.querySelector('#catlist').innerHTML = cats.length ? '<table class="t"><tbody>' + cats.map(function (c) {
              var n = D.products().filter(function (p) { return p.category_uuid === c.uuid; }).length;
              return '<tr><td><input data-ren="' + esc(c.uuid) + '" value="' + esc(c.name) + '"></td><td class="muted nowrap">' + n + ' item' + (n === 1 ? '' : 's') + '</td><td class="actions"><button class="icon-btn" data-del="' + esc(c.uuid) + '" aria-label="Delete">' + App.icon('trash', 16) + '</button></td></tr>';
            }).join('') + '</tbody></table>' : UI.empty('No ' + App.T('category').toLowerCase() + 's yet');
          }
          draw();
          el.querySelector('#catf').addEventListener('submit', function (e) {
            e.preventDefault();
            var inp = e.target.elements.name;
            var name = inp.value.trim();
            if (!name) return;
            D.save('categories', { name: name, sort_order: D.categories().length }).then(function () { inp.value = ''; draw(); });
          });
          el.addEventListener('change', function (e) {
            var id = e.target.getAttribute && e.target.getAttribute('data-ren');
            if (!id) return;
            var c = D.get('categories', id);
            var name = e.target.value.trim();
            if (c && name && name !== c.name) D.save('categories', Object.assign({}, c, { name: name }));
          });
          el.addEventListener('click', function (e) {
            var b = e.target.closest('[data-del]');
            if (!b) return;
            var c = D.get('categories', b.getAttribute('data-del'));
            UI.confirm('Delete "' + c.name + '"? Items in it become uncategorised.', { danger: true, okText: 'Delete' }).then(function (ok) {
              if (!ok) return;
              var affected = D.products().filter(function (p) { return p.category_uuid === c.uuid; });
              var chain = Promise.resolve();
              affected.forEach(function (p) { chain = chain.then(function () { return D.save('products', Object.assign({}, p, { category_uuid: null })); }); });
              chain.then(function () { return D.remove('categories', c.uuid); }).then(draw);
            });
          });
        }
      });
    },

    exportCsv: function () {
      var rows = [['Name', 'SKU', 'Barcode', App.T('category'), 'Unit', 'Cost', 'Price', 'Stock', 'Reorder level', 'Expiry']];
      this.rows().forEach(function (p) {
        rows.push([p.name, p.sku, p.barcode, D.categoryName(p.category_uuid), p.unit, p.cost_price, p.sell_price, p.track_stock ? p.stock_qty : '', p.reorder_level, p.expiry_date || '']);
      });
      UI.csv('products.csv', rows);
    }
  };
})();
