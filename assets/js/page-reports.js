(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;

  var Rep = App.pages.reports = {
    from: '', to: '',
    render: function (root) {
      var self = this;
      this.root = root;
      var today = App.today();
      if (!this.from) { this.from = today.slice(0, 8) + '01'; this.to = today; }
      root.innerHTML =
        '<div class="page-head"><h2>Reports</h2><div class="seg" id="rr"><button data-r="today">Today</button><button data-r="week">7 days</button><button data-r="month">This month</button></div></div>' +
        '<div class="row" style="margin-bottom:14px"><input type="date" id="rfrom" style="width:auto" value="' + this.from + '"><span class="muted">to</span><input type="date" id="rto" style="width:auto" value="' + this.to + '"></div><div id="rbody"></div>';
      $('#rr', root).addEventListener('click', function (e) {
        var b = e.target.closest('[data-r]');
        if (!b) return;
        var t = App.today(), r = b.getAttribute('data-r');
        self.to = t;
        self.from = r === 'today' ? t : r === 'week' ? App.addDays(t, -6) : t.slice(0, 8) + '01';
        $('#rfrom', root).value = self.from; $('#rto', root).value = self.to;
        self.draw();
      });
      $('#rfrom', root).addEventListener('change', function (e) { self.from = e.target.value || self.from; self.draw(); });
      $('#rto', root).addEventListener('change', function (e) { self.to = e.target.value || self.to; self.draw(); });
      this.draw();
    },
    refresh: function () { if (this.root && $('#rbody', this.root)) this.draw(); },

    draw: function () {
      var self = this;
      var sales = D.salesBetween(this.from, this.to);
      var revenue = sales.reduce(function (a, s) { return a + D.saleNet(s); }, 0);
      var tax = sales.reduce(function (a, s) { return a + App.num(s.tax); }, 0);
      var cogs = sales.reduce(function (a, s) { return a + D.saleCogs(s); }, 0);
      var gross = revenue - cogs;
      var exp = D.list('expenses').filter(function (e) { return e.expense_date >= self.from && e.expense_date <= self.to; }).reduce(function (a, e) { return a + App.num(e.amount); }, 0);
      var net = gross - exp;

      var byProd = {}, byMethod = {}, byStaff = {}, byDay = {};
      sales.forEach(function (s) {
        byMethod[s.payment_method] = (byMethod[s.payment_method] || 0) + App.num(s.total);
        byStaff[s.user_name || '—'] = (byStaff[s.user_name || '—'] || 0) + App.num(s.total);
        var d = String(s.sale_time).slice(0, 10);
        byDay[d] = (byDay[d] || 0) + App.num(s.total);
        (s.items || []).forEach(function (i) {
          var k = i.product_uuid || i.name;
          var r = byProd[k] || (byProd[k] = { name: i.name, qty: 0, rev: 0, profit: 0 });
          r.qty += App.num(i.qty); r.rev += App.num(i.line_total); r.profit += App.num(i.line_total) - App.num(i.cost_price) * App.num(i.qty);
        });
      });
      var top = Object.keys(byProd).map(function (k) { return byProd[k]; }).sort(function (a, b) { return b.rev - a.rev; }).slice(0, 15);

      function list(obj, fmt) {
        var keys = Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a]; });
        return keys.length ? '<table class="t"><tbody>' + keys.map(function (k) { return '<tr><td>' + esc(fmt ? fmt(k) : k) + '</td><td class="r">' + App.money(obj[k]) + '</td></tr>'; }).join('') + '</tbody></table>' : UI.empty('No data');
      }

      $('#rbody', this.root).innerHTML =
        '<div class="grid-cards"><div class="card stat"><small>Sales (before tax)</small><b>' + App.money(revenue) + '</b></div><div class="card stat"><small>Cost of goods</small><b>' + App.money(cogs) + '</b></div>' +
        '<div class="card stat"><small>Gross profit</small><b>' + App.money(gross) + '</b></div><div class="card stat"><small>Expenses</small><b>' + App.money(exp) + '</b></div>' +
        '<div class="card stat ' + (net < 0 ? 'bad' : '') + '"><small>Net profit</small><b>' + App.money(net) + '</b></div>' + (App.feature('tax') ? '<div class="card stat"><small>Tax collected</small><b>' + App.money(tax) + '</b></div>' : '') + '</div>' +
        '<div class="cols"><div class="card pad"><h3>Payment methods</h3>' + list(byMethod, function (k) { return App.PAYMENT_METHODS[k] || k; }) + '</div><div class="card pad"><h3>Sales by staff</h3>' + list(byStaff) + '</div></div><div class="sp"></div>' +
        '<div class="card"><div class="card pad" style="border:0;box-shadow:none;padding-bottom:4px"><div class="row"><h3 class="grow" style="margin:0">Best sellers</h3><button class="btn sm" id="rcsv">' + App.icon('download', 14) + ' CSV</button></div></div>' +
        (top.length ? '<div class="table-wrap"><table class="t"><thead><tr><th>' + esc(App.T('item')) + '</th><th class="r">Qty</th><th class="r">Revenue</th><th class="r">Profit</th></tr></thead><tbody>' +
          top.map(function (r) { return '<tr><td>' + esc(r.name) + '</td><td class="r">' + App.qty(r.qty) + '</td><td class="r">' + App.money(r.rev) + '</td><td class="r">' + App.money(r.profit) + '</td></tr>'; }).join('') + '</tbody></table></div>' : UI.empty('No sales in this period')) + '</div>';
      var csv = $('#rcsv', this.root);
      if (csv) csv.addEventListener('click', function () {
        UI.csv('best-sellers-' + self.from + '-to-' + self.to + '.csv', [[App.T('item'), 'Qty', 'Revenue', 'Profit']].concat(top.map(function (r) { return [r.name, App.qty(r.qty), App.round2(r.rev), App.round2(r.profit)]; })));
      });
    }
  };
})();
