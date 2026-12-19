(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data;

  var page = App.pages.dashboard = {
    render: function (root) { this.root = root; this.refresh(); },
    onSync: function () { this.refresh(); },

    refresh: function () {
      var root = this.root;
      if (!root || !root.isConnected) return;
      var u = App.state.user;
      var staff = App.isManager();
      var today = App.today();
      var mine = function (s) { return staff || s.user_name === u.full_name; };

      var todays = D.salesBetween(today, today).filter(mine);
      var revenue = todays.reduce(function (a, s) { return a + App.num(s.total); }, 0);
      var profit = todays.reduce(function (a, s) { return a + D.saleProfit(s); }, 0);

      var products = D.products();
      var low = products.filter(function (p) { var s = D.stockState(p); return s === 'low' || s === 'out'; });
      var expiring = App.feature('expiry') ? products.filter(function (p) { return D.expiryState(p); }) : [];
      var owed = D.list('customers').reduce(function (a, c) { return a + Math.max(0, App.num(c.credit_balance)); }, 0);

      var cards = '<div class="card stat"><small>Today\'s sales</small><b>' + App.money(revenue) + '</b></div>' +
        '<div class="card stat"><small>Transactions today</small><b>' + todays.length + '</b></div>';
      if (staff) {
        cards += '<div class="card stat"><small>Gross profit today</small><b>' + App.money(profit) + '</b></div>';
        cards += '<div class="card stat ' + (low.length ? 'warn' : '') + '"><small>Low or out of stock</small><b>' + low.length + '</b></div>';
        if (App.feature('expiry')) cards += '<div class="card stat ' + (expiring.length ? 'bad' : '') + '"><small>Expired or expiring soon</small><b>' + expiring.length + '</b></div>';
        if (App.feature('credit')) cards += '<div class="card stat ' + (owed > 0 ? 'warn' : '') + '"><small>Owed by ' + esc(App.T('customer').toLowerCase()) + 's</small><b>' + App.money(owed) + '</b></div>';
      }

      // last 7 days
      var days = [];
      for (var i = 6; i >= 0; i--) days.push(App.addDays(today, -i));
      var perDay = days.map(function (d) {
        return { d: d, v: D.salesBetween(d, d).filter(mine).reduce(function (a, s) { return a + App.num(s.total); }, 0) };
      });
      var max = Math.max.apply(null, perDay.map(function (x) { return x.v; }).concat([1]));
      var bars = perDay.map(function (x) {
        var wd = new Date(x.d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });
        return '<div class="bar-row"><span class="muted">' + esc(wd) + '</span><div class="bar"><i style="width:' + Math.round(x.v / max * 100) + '%"></i></div><b>' + App.money(x.v) + '</b></div>';
      }).join('');

      var attention = '';
      if (staff) {
        var rows = low.slice(0, 8).map(function (p) {
          return '<tr><td>' + esc(p.name) + '</td><td class="r">' + App.qty(p.stock_qty) + ' ' + esc(p.unit || '') + '</td><td class="r">' + UI.badge(D.stockState(p) === 'out' ? 'Out' : 'Low', D.stockState(p) === 'out' ? 'bad' : 'warn') + '</td></tr>';
        }).join('');
        rows += expiring.slice(0, 8).map(function (p) {
          return '<tr><td>' + esc(p.name) + '</td><td class="r">' + esc(App.fmtDate(p.expiry_date)) + '</td><td class="r">' + UI.badge(D.expiryState(p) === 'expired' ? 'Expired' : 'Expiring', D.expiryState(p) === 'expired' ? 'bad' : 'warn') + '</td></tr>';
        }).join('');
        attention = '<div class="card"><div class="card pad" style="border:0;box-shadow:none;padding-bottom:4px"><h3>Needs attention</h3></div>' +
          (rows ? '<div class="table-wrap"><table class="t"><tbody>' + rows + '</tbody></table></div>' : UI.empty('All good', 'Nothing is low, out of stock or expiring.')) + '</div>';
      }

      var recent = D.list('sales').filter(mine).sort(function (a, b) { return String(b.sale_time).localeCompare(String(a.sale_time)); }).slice(0, 8);
      var recentHtml = recent.length ? '<div class="table-wrap"><table class="t"><thead><tr><th>Time</th><th>Receipt</th><th>Payment</th><th class="r">Total</th></tr></thead><tbody>' +
        recent.map(function (s) {
          return '<tr class="click" data-sale="' + esc(s.uuid) + '"><td class="nowrap">' + esc(App.fmtDateTime(s.sale_time)) + '</td><td>' + esc(s.receipt_no) + (s.status === 'void' ? ' ' + UI.badge('Void', 'bad') : '') + '</td><td>' + esc(App.PAYMENT_METHODS[s.payment_method] || s.payment_method) + '</td><td class="r">' + App.money(s.total) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : UI.empty('No sales yet', 'Your first sale will show up here.');

      var hour = new Date().getHours();
      var greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
      root.innerHTML =
        '<div class="page-head"><div><h2>' + greet + ', ' + esc(u.full_name.split(' ')[0]) + '</h2><span class="muted">' + esc(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })) + '</span></div>' +
        '<a class="btn primary" href="#/pos">' + App.icon('pos', 18) + ' New sale</a></div>' +
        (App.state.pending ? '<div class="banner">' + App.icon('sync') + '<span>' + App.state.pending + ' change(s) are saved on this device and will upload automatically when there is internet.</span></div>' : '') +
        '<div class="grid-cards">' + cards + '</div>' +
        '<div class="cols"><div class="card pad"><h3>Last 7 days</h3>' + bars + '</div>' + attention + '</div>' +
        '<div class="sp"></div><div class="card"><div class="card pad" style="border:0;box-shadow:none;padding-bottom:4px"><h3>Recent sales</h3></div>' + recentHtml + '</div>';

      root.querySelectorAll('[data-sale]').forEach(function (tr) {
        tr.addEventListener('click', function () { App.pages.sales.showSale(tr.getAttribute('data-sale')); });
      });
    }
  };
})();
