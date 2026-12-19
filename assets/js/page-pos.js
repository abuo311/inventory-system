/* Point of sale: works entirely from local data, so it keeps working with no internet. */
(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;

  var POS = App.pages.pos = {
    cart: [], discount: '', customer: '', table: '', method: 'cash', paid: '', paidTouched: false, rx: false, cat: '', q: '', cartOpen: false,

    render: function (root) {
      var self = this;
      this.root = root;
      var barcode = App.feature('barcode');
      root.innerHTML =
        '<div class="pos"><section>' +
        '<div class="pos-tools"><div class="search">' + App.icon('search', 18) +
        '<input id="pq" type="search" autocomplete="off" placeholder="' + (barcode ? 'Search ' + esc(App.T('items').toLowerCase()) + ' or scan barcode…' : 'Search ' + esc(App.T('items').toLowerCase()) + '…') + '" value="' + esc(this.q) + '"></div>' +
        '<div class="chips" id="pchips"></div></div>' +
        '<div class="tiles" id="ptiles"></div></section>' +
        '<aside class="card cart" id="cart"></aside></div>' +
        '<button class="cart-fab" id="fab"></button>';

      var input = $('#pq', root);
      input.addEventListener('input', UI.debounce(function () { self.q = input.value; self.drawTiles(); }, 120));
      input.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var term = input.value.trim().toLowerCase();
        if (!term) return;
        var hit = D.products().filter(function (p) { return p.active !== 0 && (String(p.barcode).toLowerCase() === term || String(p.sku).toLowerCase() === term); })[0];
        if (!hit) {
          var found = self.filtered();
          if (found.length === 1) hit = found[0];
        }
        if (hit) { self.add(hit); input.value = ''; self.q = ''; self.drawTiles(); }
        else UI.toast('No ' + App.T('item').toLowerCase() + ' found for "' + input.value.trim() + '"', 'error');
      });
      $('#ptiles', root).addEventListener('click', function (e) {
        var t = e.target.closest('[data-id]');
        if (t) { var p = D.get('products', t.getAttribute('data-id')); if (p) self.add(p); }
      });
      $('#pchips', root).addEventListener('click', function (e) {
        var c = e.target.closest('[data-cat]');
        if (c) { self.cat = c.getAttribute('data-cat'); self.drawChips(); self.drawTiles(); }
      });
      $('#fab', root).addEventListener('click', function () { self.cartOpen = true; $('#cart').classList.add('open'); });
      this.drawChips();
      this.drawTiles();
      this.drawCart();
      if (window.matchMedia && window.matchMedia('(min-width: 1061px)').matches) input.focus();
    },

    refresh: function () {
      if (!this.root || !$('#ptiles', this.root)) return;
      this.drawChips();
      this.drawTiles();
    },

    filtered: function () {
      var q = this.q.trim().toLowerCase();
      var cat = this.cat;
      return D.products().filter(function (p) {
        if (p.active === 0) return false;
        if (cat && p.category_uuid !== cat) return false;
        if (!q) return true;
        return String(p.name).toLowerCase().indexOf(q) >= 0 || String(p.sku).toLowerCase().indexOf(q) >= 0 || String(p.barcode).toLowerCase().indexOf(q) >= 0;
      });
    },

    drawChips: function () {
      var self = this;
      var cats = D.categories();
      var el = $('#pchips', this.root);
      if (!el) return;
      el.innerHTML = cats.length ? '<button class="chip ' + (!this.cat ? 'active' : '') + '" data-cat="">All</button>' +
        cats.map(function (c) { return '<button class="chip ' + (self.cat === c.uuid ? 'active' : '') + '" data-cat="' + esc(c.uuid) + '">' + esc(c.name) + '</button>'; }).join('') : '';
    },

    drawTiles: function () {
      var el = $('#ptiles', this.root);
      if (!el) return;
      var list = this.filtered();
      var total = list.length;
      list = list.slice(0, 150);
      if (!list.length) {
        el.innerHTML = '<div style="grid-column:1/-1">' + UI.empty(D.products().length ? 'Nothing matches' : 'No ' + App.T('items').toLowerCase() + ' yet', D.products().length ? 'Try another search or category.' : (App.isManager() ? 'Add some under ' + App.T('items') + ', or wait for data to download.' : 'Ask a manager to add some, or wait for data to download.')) + '</div>';
        return;
      }
      el.innerHTML = list.map(function (p) {
        var st = D.stockState(p);
        var ex = App.feature('expiry') ? D.expiryState(p) : '';
        var badges = '';
        if (st === 'out') badges += UI.badge('Out', 'bad');
        else if (st === 'low') badges += UI.badge(App.qty(p.stock_qty) + ' left', 'warn');
        else if (st === 'ok' && App.num(p.stock_qty) < 1000) badges += UI.badge(App.qty(p.stock_qty), '');
        if (p.requires_rx) badges += UI.badge('Rx', 'brand');
        if (ex === 'expired') badges += UI.badge('Expired', 'bad');
        else if (ex === 'soon') badges += UI.badge('Exp. ' + App.fmtDate(p.expiry_date), 'warn');
        var photo = App.feature('images') && p.image ? '<img class="timg" alt="" loading="lazy" src="' + esc(p.image) + '">' : '';
        return '<button class="tile ' + (st === 'out' && !App.feature('allow_negative_stock') ? 'out' : '') + '" data-id="' + esc(p.uuid) + '">' + photo +
          '<span class="nm">' + esc(p.name) + '</span><span class="meta">' + badges + '</span><span class="pr">' + App.money(p.sell_price) + '</span></button>';
      }).join('') + (total > 150 ? '<div class="muted" style="grid-column:1/-1;text-align:center">Showing 150 of ' + total + '. Search to narrow down.</div>' : '');
    },

    add: function (p) {
      if (App.feature('expiry') && D.expiryState(p) === 'expired') {
        UI.toast(p.name + ' is expired and cannot be sold.', 'error');
        return;
      }
      var line = this.cart.filter(function (l) { return l.product_uuid === p.uuid; })[0];
      var nextQty = (line ? line.qty : 0) + 1;
      if (p.track_stock && !App.feature('allow_negative_stock') && nextQty > App.num(p.stock_qty)) {
        UI.toast('Only ' + App.qty(p.stock_qty) + ' of ' + p.name + ' in stock.', 'error');
        return;
      }
      if (line) line.qty = nextQty;
      else this.cart.push({ product_uuid: p.uuid, name: p.name, qty: 1, unit_price: App.num(p.sell_price), cost_price: App.num(p.cost_price), track_stock: p.track_stock ? 1 : 0, requires_rx: p.requires_rx ? 1 : 0, unit: p.unit });
      this.drawCart();
    },

    setQty: function (i, v) {
      var line = this.cart[i];
      if (!line) return;
      v = App.qty(v);
      if (v <= 0) { this.cart.splice(i, 1); this.drawCart(); return; }
      var p = D.get('products', line.product_uuid);
      if (p && p.track_stock && !App.feature('allow_negative_stock') && v > App.num(p.stock_qty)) {
        v = App.qty(p.stock_qty);
        UI.toast('Only ' + v + ' of ' + line.name + ' in stock.', 'error');
        if (v <= 0) { this.cart.splice(i, 1); this.drawCart(); return; }
      }
      line.qty = v;
      this.drawCart();
    },

    totals: function () {
      var sub = 0;
      this.cart.forEach(function (l) { sub += App.round2(l.qty * l.unit_price); });
      sub = App.round2(sub);
      var disc = App.feature('discount') ? Math.min(sub, Math.max(0, App.round2(App.num(this.discount)))) : 0;
      var tax = App.feature('tax') ? App.round2((sub - disc) * App.settings.tax_rate / 100) : 0;
      var total = App.round2(sub - disc + tax);
      var paid = this.paidTouched ? Math.max(0, App.num(this.paid)) : (this.method === 'credit' ? 0 : total);
      var applied = Math.min(paid, total);
      return { sub: sub, disc: disc, tax: tax, total: total, paid: paid, applied: applied, change: Math.max(0, App.round2(paid - total)), due: Math.max(0, App.round2(total - applied)) };
    },

    drawCart: function () {
      var self = this;
      var el = $('#cart', this.root);
      if (!el) return;
      var customers = D.list('customers').sort(D.byName);
      var hasRx = this.cart.some(function (l) { return l.requires_rx; });
      var lines = this.cart.length ? this.cart.map(function (l, i) {
        return '<div class="line"><div class="nm">' + esc(l.name) + (l.requires_rx ? ' ' + UI.badge('Rx', 'brand') : '') + '</div><div class="amt">' + App.money(App.round2(l.qty * l.unit_price)) + '</div>' +
          '<div class="qty"><button data-dec="' + i + '" aria-label="Less">' + App.icon('minus', 14) + '</button><input data-qty="' + i + '" type="number" min="0" step="any" inputmode="decimal" value="' + l.qty + '"><button data-inc="' + i + '" aria-label="More">' + App.icon('plus', 14) + '</button>' +
          '<span class="muted" style="margin-left:6px">× ' + App.money(l.unit_price) + '</span></div>' +
          '<div class="r"><button class="icon-btn" data-del="' + i + '" aria-label="Remove">' + App.icon('trash', 16) + '</button></div></div>';
      }).join('') : UI.empty('Cart is empty', 'Tap an item to add it.');

      var methods = Object.keys(App.PAYMENT_METHODS).filter(function (k) { return k !== 'credit' || App.feature('credit'); }).map(function (k) {
        return '<button data-method="' + k + '" class="' + (self.method === k ? 'active' : '') + '">' + esc(App.PAYMENT_METHODS[k]) + '</button>';
      }).join('');

      el.innerHTML =
        '<div class="cart-h"><h3>Current sale</h3><button class="btn sm ghost" id="cclear"' + (this.cart.length ? '' : ' disabled') + '>Clear</button><button class="icon-btn close-cart" id="cclose" aria-label="Close">' + App.icon('x') + '</button></div>' +
        '<div class="cart-lines">' + lines + '</div>' +
        '<div class="cart-f">' +
        '<div class="row" style="margin-bottom:8px;flex-wrap:nowrap"><select id="ccust" aria-label="' + esc(App.T('customer')) + '"><option value="">' + esc(App.T('customer')) + ': walk-in</option>' +
        customers.map(function (c) { return '<option value="' + esc(c.uuid) + '"' + (self.customer === c.uuid ? ' selected' : '') + '>' + esc(c.name) + (App.num(c.credit_balance) > 0 ? ' (owes ' + App.money(c.credit_balance) + ')' : '') + '</option>'; }).join('') +
        '</select><button class="btn" id="cnew" title="New ' + esc(App.T('customer').toLowerCase()) + '">' + App.icon('plus', 16) + '</button></div>' +
        (App.feature('table_service') ? '<input id="ctable" placeholder="' + esc(App.T('table')) + ' number" style="margin-bottom:8px" value="' + esc(this.table) + '">' : '') +
        (App.feature('discount') ? '<input id="cdisc" type="number" min="0" step="any" inputmode="decimal" placeholder="Discount amount" style="margin-bottom:8px" value="' + esc(this.discount) + '">' : '') +
        '<div class="sum"><span class="muted">Subtotal</span><span id="t-sub"></span></div>' +
        '<div class="sum" id="r-disc"><span class="muted">Discount</span><span id="t-disc"></span></div>' +
        '<div class="sum" id="r-tax"><span class="muted">Tax (' + App.num(App.settings.tax_rate) + '%)</span><span id="t-tax"></span></div>' +
        '<div class="sum total"><span>Total</span><span id="t-total"></span></div>' +
        '<div class="pay-methods">' + methods + '</div>' +
        '<div class="row" style="flex-wrap:nowrap"><input id="cpaid" type="number" min="0" step="any" inputmode="decimal" placeholder="' + (this.method === 'credit' ? 'Paid now (optional)' : 'Amount received') + '" value="' + (this.paidTouched ? esc(this.paid) : '') + '"><button class="btn" id="cexact">Exact</button></div>' +
        '<div class="sum" style="margin-top:6px"><span id="t-lbl" class="muted"></span><b id="t-chg"></b></div>' +
        (hasRx ? '<label class="check" style="margin-top:6px"><input type="checkbox" id="crx"' + (this.rx ? ' checked' : '') + '> Prescription checked for Rx items</label>' : '') +
        '<button class="btn primary lg block" id="charge" style="margin-top:8px"' + (this.cart.length ? '' : ' disabled') + '></button>' +
        '</div>';

      el.querySelector('.cart-lines').addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-inc')) { var i = +b.getAttribute('data-inc'); self.setQty(i, self.cart[i].qty + 1); }
        else if (b.hasAttribute('data-dec')) { var j = +b.getAttribute('data-dec'); self.setQty(j, self.cart[j].qty - 1); }
        else if (b.hasAttribute('data-del')) { self.cart.splice(+b.getAttribute('data-del'), 1); self.drawCart(); }
      });
      el.querySelectorAll('[data-qty]').forEach(function (inp) {
        inp.addEventListener('change', function () { self.setQty(+inp.getAttribute('data-qty'), inp.value); });
      });
      el.querySelector('.pay-methods').addEventListener('click', function (e) {
        var b = e.target.closest('[data-method]');
        if (!b) return;
        self.method = b.getAttribute('data-method');
        self.paidTouched = false;
        self.paid = '';
        self.drawCart();
      });
      $('#ccust', el).addEventListener('change', function (e) { self.customer = e.target.value; self.updateTotals(); });
      $('#cnew', el).addEventListener('click', function () { self.quickCustomer(); });
      $('#cclear', el).addEventListener('click', function () { self.reset(); });
      $('#cclose', el).addEventListener('click', function () { el.classList.remove('open'); self.cartOpen = false; });
      var t = $('#ctable', el); if (t) t.addEventListener('input', function () { self.table = t.value; });
      var d = $('#cdisc', el); if (d) d.addEventListener('input', function () { self.discount = d.value; self.updateTotals(); });
      var pd = $('#cpaid', el);
      pd.addEventListener('input', function () { self.paid = pd.value; self.paidTouched = pd.value !== ''; self.updateTotals(); });
      $('#cexact', el).addEventListener('click', function () { self.paidTouched = false; self.paid = ''; pd.value = ''; self.updateTotals(); });
      var rx = $('#crx', el); if (rx) rx.addEventListener('change', function () { self.rx = rx.checked; });
      $('#charge', el).addEventListener('click', function () { self.charge(); });
      if (this.cartOpen) el.classList.add('open');
      this.updateTotals();
    },

    updateTotals: function () {
      var t = this.totals();
      var el = $('#cart', this.root);
      if (!el) return;
      $('#t-sub', el).textContent = App.money(t.sub);
      $('#t-disc', el).textContent = '-' + App.money(t.disc);
      $('#t-tax', el).textContent = App.money(t.tax);
      $('#r-disc', el).style.display = t.disc > 0 ? '' : 'none';
      $('#r-tax', el).style.display = t.tax > 0 ? '' : 'none';
      $('#t-total', el).textContent = App.money(t.total);
      var lbl = $('#t-lbl', el), chg = $('#t-chg', el);
      if (t.due > 0) { lbl.textContent = 'Balance owed'; chg.textContent = App.money(t.due); chg.style.color = 'var(--danger)'; }
      else { lbl.textContent = 'Change'; chg.textContent = App.money(t.change); chg.style.color = ''; }
      $('#charge', el).textContent = 'Charge ' + App.money(t.total);
      var count = this.cart.reduce(function (a, l) { return a + l.qty; }, 0);
      var fab = $('#fab', this.root);
      if (fab) fab.innerHTML = '<span>' + App.icon('pos', 18) + ' View cart (' + App.qty(count) + ')</span><span>' + App.money(t.total) + '</span>';
    },

    reset: function () {
      this.cart = []; this.discount = ''; this.customer = ''; this.table = ''; this.paid = ''; this.paidTouched = false; this.rx = false; this.method = 'cash'; this.cartOpen = false;
      this.drawCart();
    },

    quickCustomer: function () {
      var self = this;
      var m = UI.modal({
        title: 'New ' + App.T('customer').toLowerCase(),
        html: '<form id="qc">' + UI.field('Name', '<input name="name" required>') + UI.field('Phone', '<input name="phone" type="tel">') + '</form>',
        footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="qcs">Save</button>',
        onMount: function (el) {
          function save() {
            var v = UI.formValues(el.querySelector('#qc'));
            if (!v.name.trim()) return;
            D.save('customers', { name: v.name.trim(), phone: v.phone.trim(), email: '', address: '', notes: '', credit_balance: 0 }).then(function (c) {
              self.customer = c.uuid; m.close(); self.drawCart();
            });
          }
          el.querySelector('#qcs').addEventListener('click', save);
          el.querySelector('#qc').addEventListener('submit', function (e) { e.preventDefault(); save(); });
        }
      });
    },

    charge: function () {
      var self = this;
      if (!this.cart.length) return;
      var t = this.totals();
      if (t.due > 0.004 && !this.customer) { UI.toast('Choose a ' + App.T('customer').toLowerCase() + ' to put the unpaid balance on their account.', 'error'); return; }
      if (this.cart.some(function (l) { return l.requires_rx; }) && !this.rx) { UI.toast('Tick the prescription check for Rx items.', 'error'); return; }
      var btn = $('#charge', this.root);
      btn.disabled = true;
      var method = this.method;
      if (t.due > 0.004 && method !== 'credit') method = 'credit'; // part-paid: record the rest on account
      var sale = {
        uuid: App.uuid(),
        receipt_no: App.nextReceiptNo(),
        sale_time: App.stamp(),
        customer_uuid: this.customer || null,
        user_id: App.state.user.id,
        user_name: App.state.user.full_name,
        table_no: this.table.trim(),
        subtotal: t.sub, discount: t.disc, tax: t.tax, total: t.total, paid: t.applied,
        payment_method: method,
        status: 'completed',
        rx_verified: this.rx ? 1 : 0,
        note: '',
        device_id: App.deviceCode,
        items: this.cart.map(function (l) {
          return { uuid: App.uuid(), product_uuid: l.product_uuid, name: l.name, qty: l.qty, unit_price: l.unit_price, cost_price: l.cost_price, line_total: App.round2(l.qty * l.unit_price), track_stock: l.track_stock };
        })
      };
      D.completeSale(sale).then(function () {
        var change = t.change;
        self.reset();
        $('#cart').classList.remove('open');
        UI.modal({
          title: 'Sale complete',
          html: '<div class="c"><div class="muted">Receipt ' + esc(sale.receipt_no) + '</div><div style="font-size:30px;font-weight:750;margin:4px 0">' + App.money(sale.total) + '</div>' +
            (change > 0 ? '<div style="font-size:18px">Change: <b>' + App.money(change) + '</b></div>' : '') +
            (t.due > 0 ? '<div style="font-size:16px;color:var(--danger)">Balance owed: <b>' + App.money(t.due) + '</b></div>' : '') +
            (App.state.online ? '' : '<div class="muted" style="margin-top:8px">Saved on this device. It will upload when you are back online.</div>') + '</div>',
          footer: '<button class="btn" id="rprint">' + App.icon('print', 16) + ' Print receipt</button><button class="btn primary" data-close>New sale</button>',
          noFocus: true,
          onMount: function (el) { el.querySelector('#rprint').addEventListener('click', function () { UI.printReceipt(sale); }); },
          onClose: function () { var q = $('#pq'); if (q) q.focus(); }
        });
      }).catch(function (err) {
        console.error(err);
        UI.toast('Could not save the sale: ' + (err && err.message || 'storage error'), 'error');
        btn.disabled = false;
      });
    }
  };
})();
