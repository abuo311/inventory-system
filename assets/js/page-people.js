/* Customers (with account balances and payments) and suppliers. */
(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;

  var People = App.pages.people = {
    tab: 'customers', q: '',

    render: function (root) {
      var self = this;
      this.root = root;
      var tabs = '<button data-t="customers">' + esc(App.T('customer')) + 's</button>' + (App.isManager() ? '<button data-t="suppliers">Suppliers</button>' : '');
      root.innerHTML =
        '<div class="page-head"><h2 id="ptitle"></h2>' + (App.isManager() ? '<button class="btn" id="pimport">' + App.icon('upload', 16) + ' Import CSV</button>' : '') + '<button class="btn primary" id="pnew"></button></div>' +
        '<div class="tabs" id="ptabs">' + tabs + '</div>' +
        '<div class="row" style="margin-bottom:12px"><div class="search">' + App.icon('search', 18) + '<input id="pq" type="search" placeholder="Search by name or phone…"></div></div>' +
        '<div class="card" id="plist"></div>';
      if (!App.isManager()) this.tab = 'customers';
      $('#ptabs', root).addEventListener('click', function (e) {
        var b = e.target.closest('[data-t]');
        if (b) { self.tab = b.getAttribute('data-t'); self.draw(); }
      });
      $('#pq', root).addEventListener('input', UI.debounce(function (e) { self.q = e.target.value; self.draw(); }, 150));
      $('#pnew', root).addEventListener('click', function () { self.edit(self.tab); });
      var imp = $('#pimport', root);
      if (imp) imp.addEventListener('click', function () { App.Import.open(self.tab); });
      this.draw();
    },
    refresh: function () { if (this.root && $('#plist', this.root)) this.draw(); },

    draw: function () {
      var self = this;
      var isCust = this.tab === 'customers';
      App.$$('#ptabs button', this.root).forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-t') === self.tab); });
      var single = isCust ? App.T('customer') : 'Supplier';
      $('#ptitle', this.root).textContent = single + 's';
      $('#pnew', this.root).innerHTML = App.icon('plus', 16) + ' Add ' + esc(single.toLowerCase());
      var q = this.q.trim().toLowerCase();
      var rows = D.list(this.tab).filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) >= 0 || String(c.phone).indexOf(q) >= 0; }).sort(D.byName);
      var el = $('#plist', this.root);
      if (!rows.length) { el.innerHTML = UI.empty('No ' + single.toLowerCase() + 's yet'); return; }
      var showBal = isCust && App.feature('credit');
      el.innerHTML = '<div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Phone</th><th class="hide-sm">Address</th>' + (showBal ? '<th class="r">Owes</th>' : '') + '<th></th></tr></thead><tbody>' +
        rows.map(function (c) {
          var bal = App.num(c.credit_balance);
          return '<tr class="click" data-id="' + esc(c.uuid) + '"><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.phone) + '</td><td class="hide-sm">' + esc(c.address) + '</td>' +
            (showBal ? '<td class="r">' + (bal > 0 ? '<b style="color:var(--danger)">' + App.money(bal) + '</b>' : bal < 0 ? UI.badge('Credit ' + App.money(-bal), 'ok') : '<span class="muted">—</span>') + '</td>' : '') +
            '<td class="actions">' + (App.Sync.isPending(self.tab, c.uuid) ? UI.badge('Not uploaded', 'warn') : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
      el.querySelectorAll('tr.click').forEach(function (tr) {
        tr.addEventListener('click', function () { var id = tr.getAttribute('data-id'); if (isCust) self.customerView(id); else self.edit('suppliers', id); });
      });
    },

    edit: function (entity, id, then) {
      var self = this;
      var c = id ? D.get(entity, id) : null;
      var single = entity === 'customers' ? App.T('customer') : 'Supplier';
      var m = UI.modal({
        title: (c ? 'Edit ' : 'Add ') + single.toLowerCase(),
        html: '<form id="cf"><div class="form-grid"><div class="full">' + UI.field('Name', '<input name="name" required value="' + esc(c ? c.name : '') + '">') + '</div>' +
          UI.field('Phone', '<input name="phone" type="tel" value="' + esc(c ? c.phone : '') + '">') + UI.field('Email', '<input name="email" type="email" value="' + esc(c ? c.email : '') + '">') +
          '<div class="full">' + UI.field('Address', '<input name="address" value="' + esc(c ? c.address : '') + '">') + UI.field('Notes', '<input name="notes" value="' + esc(c ? c.notes : '') + '">') + '</div></div></form>',
        footer: (c && App.isManager() ? '<button class="btn danger" id="cdel" style="margin-right:auto">Delete</button>' : '') + '<button class="btn" data-close>Cancel</button><button class="btn primary" id="csave">Save</button>',
        onMount: function (el) {
          var form = el.querySelector('#cf');
          function save() {
            if (!form.reportValidity()) return;
            var v = UI.formValues(form);
            var obj = c ? Object.assign({}, c) : (entity === 'customers' ? { credit_balance: 0 } : {});
            ['name', 'phone', 'email', 'address', 'notes'].forEach(function (k) { obj[k] = (v[k] || '').trim(); });
            D.save(entity, obj).then(function () { m.close(); UI.toast('Saved', 'ok'); if (then) then(); });
          }
          el.querySelector('#csave').addEventListener('click', save);
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
          var del = el.querySelector('#cdel');
          if (del) del.addEventListener('click', function () {
            UI.confirm('Delete ' + c.name + '?', { danger: true, okText: 'Delete' }).then(function (ok) { if (ok) D.remove(entity, c.uuid).then(function () { m.close(); }); });
          });
        }
      });
    },

    customerView: function (id) {
      var self = this;
      var c = D.get('customers', id);
      if (!c) return;
      var sales = D.list('sales').filter(function (s) { return s.customer_uuid === id; }).sort(function (a, b) { return String(b.sale_time).localeCompare(String(a.sale_time)); });
      var pays = D.list('customer_payments').filter(function (p) { return p.customer_uuid === id; }).sort(function (a, b) { return String(b.paid_at).localeCompare(String(a.paid_at)); });
      var bal = App.num(c.credit_balance);
      var feed = sales.slice(0, 15).map(function (s) { return { t: s.sale_time, label: 'Sale ' + s.receipt_no + (s.status === 'void' ? ' (void)' : ''), amt: App.money(s.total) }; })
        .concat(pays.slice(0, 15).map(function (p) { return { t: p.paid_at, label: 'Payment received', amt: '-' + App.money(p.amount) }; }))
        .sort(function (a, b) { return String(b.t).localeCompare(String(a.t)); }).slice(0, 15);
      var m = UI.modal({
        title: c.name,
        html: '<div class="muted">' + esc([c.phone, c.email, c.address].filter(Boolean).join(' · ')) + '</div>' +
          (App.feature('credit') ? '<div class="grid-cards" style="margin-top:14px"><div class="card stat ' + (bal > 0 ? 'bad' : '') + '"><small>Balance owed</small><b>' + App.money(bal) + '</b></div><div class="card stat"><small>Purchases</small><b>' + sales.filter(function (s) { return s.status !== 'void'; }).length + '</b></div></div>' : '') +
          '<h3 style="margin:8px 0">Recent activity</h3>' +
          (feed.length ? '<table class="t"><tbody>' + feed.map(function (f) { return '<tr><td class="nowrap">' + esc(App.fmtDateTime(f.t)) + '</td><td>' + esc(f.label) + '</td><td class="r">' + f.amt + '</td></tr>'; }).join('') + '</tbody></table>' : UI.empty('No activity yet')),
        footer: '<button class="btn" id="cedit">Edit</button>' + (App.feature('credit') ? '<button class="btn primary" id="cpay"' + (bal > 0 ? '' : ' disabled') + '>Record payment</button>' : '') + '<button class="btn" data-close>Close</button>',
        onMount: function (el, api) {
          el.querySelector('#cedit').addEventListener('click', function () { api.close(); self.edit('customers', id); });
          var pay = el.querySelector('#cpay');
          if (pay) pay.addEventListener('click', function () { api.close(); self.payment(id); });
        }
      });
    },

    payment: function (id) {
      var self = this;
      var c = D.get('customers', id);
      var bal = Math.max(0, App.num(c.credit_balance));
      var m = UI.modal({
        title: 'Payment from ' + c.name,
        html: '<p class="muted" style="margin-top:0">Currently owes <b>' + App.money(bal) + '</b>.</p><form id="pf">' + UI.field('Amount received', '<input name="amount" type="number" min="0.01" step="any" inputmode="decimal" required value="' + bal + '">') +
          UI.field('Method', '<select name="method"><option value="cash">Cash</option><option value="momo">Mobile money</option><option value="card">Card</option></select>') + UI.field('Note (optional)', '<input name="note">') + '</form>',
        footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="psave">Save payment</button>',
        onMount: function (el) {
          var form = el.querySelector('#pf');
          function save() {
            if (!form.reportValidity()) return;
            var v = UI.formValues(form);
            D.addPayment({ customer_uuid: id, amount: App.num(v.amount), method: v.method, note: v.note.trim() }).then(function () { m.close(); UI.toast('Payment recorded', 'ok'); });
          }
          el.querySelector('#psave').addEventListener('click', save);
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
        }
      });
    }
  };
})();
