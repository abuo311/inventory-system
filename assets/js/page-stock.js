/* Stock: receive goods, adjust, record waste, stock take, and movement history. */
(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;

  var TYPES = { purchase: 'Received / purchase', adjustment: 'Adjustment', waste: 'Waste / damaged / expired', return: 'Return', opening: 'Opening stock', count: 'Stock count', sale: 'Sale' };

  var Stock = App.pages.stock = {
    tab: 'levels', q: '',

    render: function (root) {
      var self = this;
      this.root = root;
      root.innerHTML =
        '<div class="page-head"><h2>Stock</h2><button class="btn primary" id="smove">' + App.icon('plus', 16) + ' Update stock</button></div>' +
        '<div class="tabs" id="stabs"><button data-t="levels">Stock levels</button><button data-t="history">History</button></div>' +
        '<div id="sbody"></div>';
      $('#smove', root).addEventListener('click', function () { self.move(); });
      $('#stabs', root).addEventListener('click', function (e) {
        var b = e.target.closest('[data-t]');
        if (b) { self.tab = b.getAttribute('data-t'); self.draw(); }
      });
      this.draw();
    },
    refresh: function () { if (this.root && $('#sbody', this.root)) this.draw(); },

    draw: function () {
      var self = this;
      App.$$('#stabs button', this.root).forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-t') === self.tab); });
      var body = $('#sbody', this.root);
      if (this.tab === 'levels') this.drawLevels(body); else this.drawHistory(body);
    },

    drawLevels: function (body) {
      var self = this;
      var tracked = D.products().filter(function (p) { return p.track_stock; });
      var value = tracked.reduce(function (a, p) { return a + Math.max(0, App.num(p.stock_qty)) * App.num(p.cost_price); }, 0);
      var low = tracked.filter(function (p) { var s = D.stockState(p); return s === 'low' || s === 'out'; }).length;
      body.innerHTML =
        '<div class="grid-cards"><div class="card stat"><small>Tracked ' + esc(App.T('items').toLowerCase()) + '</small><b>' + tracked.length + '</b></div>' +
        '<div class="card stat ' + (low ? 'warn' : '') + '"><small>Low or out</small><b>' + low + '</b></div>' +
        '<div class="card stat"><small>Stock value (at cost)</small><b>' + App.money(value) + '</b></div></div>' +
        '<div class="row" style="margin-bottom:12px"><div class="search">' + App.icon('search', 18) + '<input id="stq" type="search" placeholder="Search…" value="' + esc(this.q) + '"></div>' +
        '<button class="btn" id="stcount">Stock take</button></div><div class="card" id="stlist"></div>';
      $('#stq', body).addEventListener('input', UI.debounce(function (e) { self.q = e.target.value; self.drawList(); }, 150));
      $('#stcount', body).addEventListener('click', function () { self.stockTake(); });
      this.drawList();
    },

    drawList: function () {
      var self = this;
      var q = this.q.trim().toLowerCase();
      var rows = D.products().filter(function (p) { return p.track_stock && (!q || String(p.name).toLowerCase().indexOf(q) >= 0 || String(p.sku).toLowerCase().indexOf(q) >= 0); });
      rows.sort(function (a, b) {
        var order = { out: 0, low: 1, ok: 2 };
        return (order[D.stockState(a)] - order[D.stockState(b)]) || D.byName(a, b);
      });
      var el = $('#stlist', this.root);
      if (!rows.length) { el.innerHTML = UI.empty('No tracked ' + App.T('items').toLowerCase(), 'Turn on stock tracking when you add an item.'); return; }
      el.innerHTML = '<div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th class="r">In stock</th><th class="r hide-sm">Reorder at</th><th class="r hide-sm">Value</th><th></th></tr></thead><tbody>' +
        rows.slice(0, 400).map(function (p) {
          var st = D.stockState(p);
          return '<tr><td><b>' + esc(p.name) + '</b></td><td class="r">' + App.qty(p.stock_qty) + ' ' + esc(p.unit || '') + ' ' + (st === 'out' ? UI.badge('Out', 'bad') : st === 'low' ? UI.badge('Low', 'warn') : '') + '</td>' +
            '<td class="r hide-sm">' + App.qty(p.reorder_level) + '</td><td class="r hide-sm">' + App.money(Math.max(0, App.num(p.stock_qty)) * App.num(p.cost_price)) + '</td>' +
            '<td class="actions"><button class="btn sm" data-id="' + esc(p.uuid) + '">Update</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      el.querySelectorAll('button[data-id]').forEach(function (b) { b.addEventListener('click', function () { self.move(b.getAttribute('data-id')); }); });
    },

    move: function (productId) {
      var self = this;
      var prods = D.products().filter(function (p) { return p.track_stock; });
      if (!prods.length) { UI.toast('No tracked ' + App.T('items').toLowerCase() + ' yet.', 'error'); return; }
      var m = UI.modal({
        title: 'Update stock',
        html: '<form id="mf">' +
          UI.field(App.T('item'), '<select name="product" required>' + UI.options(prods.map(function (p) { return { value: p.uuid, label: p.name + ' (' + App.qty(p.stock_qty) + ')' }; }), productId || '', 'Choose…') + '</select>') +
          UI.field('What happened?', '<select name="type"><option value="purchase">Received new stock (adds)</option><option value="waste">Waste / damaged / expired (removes)</option><option value="adjustment">Correction (adds or removes)</option><option value="return">Returned to us (adds)</option></select>') +
          UI.field('Quantity', '<input name="qty" type="number" step="any" inputmode="decimal" required>', 'For a correction, use a minus sign to remove, e.g. -3.') +
          UI.field('Note (optional)', '<input name="note" placeholder="Supplier, invoice number, reason…">') + '</form>',
        footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="msave">Save</button>',
        onMount: function (el) {
          var form = el.querySelector('#mf');
          function save() {
            if (!form.reportValidity()) return;
            var v = UI.formValues(form);
            var qty = App.qty(v.qty);
            if (!qty) { UI.toast('Enter a quantity.', 'error'); return; }
            var change = v.type === 'waste' ? -Math.abs(qty) : (v.type === 'purchase' || v.type === 'return') ? Math.abs(qty) : qty;
            D.addMovement({ product_uuid: v.product, qty_change: change, type: v.type, note: v.note.trim() }).then(function () { m.close(); UI.toast('Stock updated', 'ok'); });
          }
          el.querySelector('#msave').addEventListener('click', save);
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
        }
      });
    },

    stockTake: function () {
      var prods = D.products().filter(function (p) { return p.track_stock; });
      var m = UI.modal({
        title: 'Stock take', wide: true,
        html: '<p class="muted" style="margin-top:0">Type what you actually counted. Leave a row empty to skip it. Differences are saved as corrections.</p><div class="table-wrap" style="max-height:55vh;overflow:auto"><table class="t"><thead><tr><th>Name</th><th class="r">System</th><th class="r" style="width:130px">Counted</th></tr></thead><tbody>' +
          prods.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td class="r">' + App.qty(p.stock_qty) + '</td><td><input type="number" step="any" data-id="' + esc(p.uuid) + '" inputmode="decimal"></td></tr>'; }).join('') + '</tbody></table></div>',
        footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="tsave">Save counts</button>',
        onMount: function (el) {
          el.querySelector('#tsave').addEventListener('click', function () {
            var chain = Promise.resolve(), n = 0;
            el.querySelectorAll('input[data-id]').forEach(function (inp) {
              if (inp.value === '') return;
              var p = D.get('products', inp.getAttribute('data-id'));
              var diff = App.qty(App.qty(inp.value) - App.num(p.stock_qty));
              if (!diff) return;
              n++;
              chain = chain.then(function () { return D.addMovement({ product_uuid: p.uuid, qty_change: diff, type: 'count', note: 'Stock take' }); });
            });
            chain.then(function () { m.close(); UI.toast(n ? n + ' correction(s) saved' : 'No differences', 'ok'); });
          });
        }
      });
    },

    drawHistory: function (body) {
      var rows = D.list('stock_movements').sort(function (a, b) { return String(b.moved_at).localeCompare(String(a.moved_at)); }).slice(0, 300);
      body.innerHTML = '<div class="card">' + (rows.length ? '<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>' + esc(App.T('item')) + '</th><th>Type</th><th class="r">Change</th><th class="hide-sm">By</th><th class="hide-sm">Note</th></tr></thead><tbody>' +
        rows.map(function (m) {
          var p = D.get('products', m.product_uuid);
          var ch = App.num(m.qty_change);
          return '<tr><td class="nowrap">' + esc(App.fmtDateTime(m.moved_at)) + '</td><td>' + esc(p ? p.name : '(deleted)') + '</td><td>' + esc(TYPES[m.type] || m.type) + '</td><td class="r"><b style="color:' + (ch < 0 ? 'var(--danger)' : 'var(--ok)') + '">' + (ch > 0 ? '+' : '') + App.qty(ch) + '</b></td><td class="hide-sm">' + esc(m.user_name) + '</td><td class="hide-sm">' + esc(m.note) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : UI.empty('No stock history yet')) + '</div>';
    }
  };
})();
