(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;

  var Sales = App.pages.sales = {
    from: '', to: '', q: '', range: 'today',

    render: function (root) {
      var self = this;
      this.root = root;
      if (!this.from) { this.from = this.to = App.today(); }
      root.innerHTML =
        '<div class="page-head"><h2>Sales</h2>' +
        '<div class="seg" id="srange"><button data-r="today">Today</button><button data-r="week">7 days</button><button data-r="month">30 days</button><button data-r="custom">Custom</button></div></div>' +
        '<div class="row" id="scustom" style="margin-bottom:12px;display:none"><input type="date" id="sfrom" style="width:auto"><span class="muted">to</span><input type="date" id="sto" style="width:auto"></div>' +
        '<div class="row" style="margin-bottom:12px"><div class="search">' + App.icon('search', 18) + '<input id="sq" type="search" placeholder="Search receipt, ' + esc(App.T('customer').toLowerCase()) + ' or staff…"></div>' +
        (App.isManager() ? '<button class="btn" id="sexp">' + App.icon('download', 16) + ' Export CSV</button>' : '') + '</div>' +
        '<div id="ssum" class="grid-cards"></div><div class="card" id="slist"></div>';
      $('#sq', root).addEventListener('input', UI.debounce(function (e) { self.q = e.target.value; self.draw(); }, 150));
      $('#srange', root).addEventListener('click', function (e) {
        var b = e.target.closest('[data-r]');
        if (b) self.setRange(b.getAttribute('data-r'));
      });
      $('#sfrom', root).addEventListener('change', function (e) { self.from = e.target.value || self.from; self.draw(); });
      $('#sto', root).addEventListener('change', function (e) { self.to = e.target.value || self.to; self.draw(); });
      var ex = $('#sexp', root);
      if (ex) ex.addEventListener('click', function () { self.exportCsv(); });
      this.setRange(this.range, true);
    },

    setRange: function (r, keep) {
      var today = App.today();
      this.range = r;
      if (r === 'today') { this.from = this.to = today; }
      else if (r === 'week') { this.from = App.addDays(today, -6); this.to = today; }
      else if (r === 'month') { this.from = App.addDays(today, -29); this.to = today; }
      $('#scustom', this.root).style.display = r === 'custom' ? 'flex' : 'none';
      $('#sfrom', this.root).value = this.from;
      $('#sto', this.root).value = this.to;
      App.$$('#srange button', this.root).forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-r') === r); });
      this.draw();
    },

    refresh: function () { if (this.root && $('#slist', this.root)) this.draw(); },

    rows: function () {
      var self = this;
      var u = App.state.user;
      var q = this.q.trim().toLowerCase();
      return D.list('sales').filter(function (s) {
        var d = String(s.sale_time).slice(0, 10);
        if (d < self.from || d > self.to) return false;
        if (!App.isManager() && s.user_name !== u.full_name) return false;
        if (!q) return true;
        var c = s.customer_uuid ? D.get('customers', s.customer_uuid) : null;
        return String(s.receipt_no).toLowerCase().indexOf(q) >= 0 || String(s.user_name).toLowerCase().indexOf(q) >= 0 || (c && c.name.toLowerCase().indexOf(q) >= 0);
      }).sort(function (a, b) { return String(b.sale_time).localeCompare(String(a.sale_time)); });
    },

    draw: function () {
      var self = this;
      var rows = this.rows();
      var valid = rows.filter(function (s) { return s.status !== 'void'; });
      var total = valid.reduce(function (a, s) { return a + App.num(s.total); }, 0);
      var owed = valid.reduce(function (a, s) { return a + Math.max(0, App.num(s.total) - App.num(s.paid)); }, 0);
      $('#ssum', this.root).innerHTML =
        '<div class="card stat"><small>Sales</small><b>' + valid.length + '</b></div>' +
        '<div class="card stat"><small>Total</small><b>' + App.money(total) + '</b></div>' +
        '<div class="card stat"><small>Unpaid (on account)</small><b>' + App.money(owed) + '</b></div>';
      var list = $('#slist', this.root);
      if (!rows.length) { list.innerHTML = UI.empty('No sales found', 'Change the dates or search.'); return; }
      list.innerHTML = '<div class="table-wrap"><table class="t"><thead><tr><th>Date</th><th>Receipt</th><th class="hide-sm">Staff</th><th class="hide-sm">' + esc(App.T('customer')) + '</th><th>Payment</th><th class="r">Total</th><th></th></tr></thead><tbody>' +
        rows.slice(0, 300).map(function (s) {
          var c = s.customer_uuid ? D.get('customers', s.customer_uuid) : null;
          var pend = App.Sync.isPending('sales', s.uuid);
          return '<tr class="click" data-id="' + esc(s.uuid) + '"><td class="nowrap">' + esc(App.fmtDateTime(s.sale_time)) + '</td><td>' + esc(s.receipt_no) + '</td><td class="hide-sm">' + esc(s.user_name) + '</td><td class="hide-sm">' + esc(c ? c.name : '') + '</td>' +
            '<td>' + esc(App.PAYMENT_METHODS[s.payment_method] || s.payment_method) + '</td><td class="r">' + App.money(s.total) + '</td>' +
            '<td>' + (s.status === 'void' ? UI.badge('Void', 'bad') : '') + (pend ? ' ' + UI.badge('Not uploaded', 'warn') : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (rows.length > 300 ? '<div class="muted c" style="padding:10px">Showing the newest 300 of ' + rows.length + '. Narrow the dates to see others.</div>' : '');
      list.querySelectorAll('tr.click').forEach(function (tr) { tr.addEventListener('click', function () { self.showSale(tr.getAttribute('data-id')); }); });
    },

    showSale: function (id) {
      var s = D.get('sales', id);
      if (!s) return;
      var self = this;
      var canVoid = App.isManager() && s.status !== 'void';
      UI.modal({
        title: 'Receipt ' + s.receipt_no,
        html: '<div class="receipt-wrap">' + UI.receiptHtml(s) + '</div>' + (s.status === 'void' && s.void_reason ? '<p class="muted">Void reason: ' + esc(s.void_reason) + '</p>' : ''),
        footer: (canVoid ? '<button class="btn danger" id="svoid">Void sale</button>' : '') + '<button class="btn" id="sprint">' + App.icon('print', 16) + ' Print</button><button class="btn primary" data-close>Close</button>',
        onMount: function (el, api) {
          el.querySelector('#sprint').addEventListener('click', function () { UI.printReceipt(s); });
          var v = el.querySelector('#svoid');
          if (v) v.addEventListener('click', function () {
            api.close();
            self.voidFlow(s);
          });
        }
      });
    },

    voidFlow: function (s) {
      var m = UI.modal({
        title: 'Void receipt ' + s.receipt_no,
        html: '<p class="muted" style="margin-top:0">Stock is returned and any unpaid balance is removed from the ' + esc(App.T('customer').toLowerCase()) + '\'s account. Money already paid is not refunded automatically.</p>' + UI.field('Reason', '<input id="vreason" placeholder="e.g. wrong item, customer cancelled">'),
        footer: '<button class="btn" data-close>Cancel</button><button class="btn danger" id="vgo">Void sale</button>',
        onMount: function (el) {
          el.querySelector('#vgo').addEventListener('click', function () {
            D.voidSale(s, el.querySelector('#vreason').value.trim()).then(function () { m.close(); UI.toast('Sale voided', 'ok'); });
          });
        }
      });
    },

    exportCsv: function () {
      var rows = [['Date', 'Receipt', 'Staff', App.T('customer'), 'Payment', 'Status', 'Subtotal', 'Discount', 'Tax', 'Total', 'Paid']];
      this.rows().forEach(function (s) {
        var c = s.customer_uuid ? D.get('customers', s.customer_uuid) : null;
        rows.push([s.sale_time, s.receipt_no, s.user_name, c ? c.name : '', s.payment_method, s.status, s.subtotal, s.discount, s.tax, s.total, s.paid]);
      });
      UI.csv('sales-' + this.from + '-to-' + this.to + '.csv', rows);
    }
  };
})();
