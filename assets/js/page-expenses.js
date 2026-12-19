(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data, $ = App.$;
  var CATS = ['Rent', 'Salaries', 'Electricity / water', 'Transport', 'Supplies', 'Repairs', 'Marketing', 'Taxes & licences', 'Other'];

  var Exp = App.pages.expenses = {
    from: '', to: '',
    render: function (root) {
      var self = this;
      this.root = root;
      var today = App.today();
      if (!this.from) { this.from = today.slice(0, 8) + '01'; this.to = today; }
      root.innerHTML =
        '<div class="page-head"><h2>Expenses</h2><button class="btn primary" id="enew">' + App.icon('plus', 16) + ' Add expense</button></div>' +
        '<div class="row" style="margin-bottom:12px"><input type="date" id="efrom" style="width:auto" value="' + this.from + '"><span class="muted">to</span><input type="date" id="eto" style="width:auto" value="' + this.to + '"></div>' +
        '<div class="grid-cards" id="esum"></div><div class="card" id="elist"></div>';
      $('#enew', root).addEventListener('click', function () { self.edit(); });
      $('#efrom', root).addEventListener('change', function (e) { self.from = e.target.value || self.from; self.draw(); });
      $('#eto', root).addEventListener('change', function (e) { self.to = e.target.value || self.to; self.draw(); });
      this.draw();
    },
    refresh: function () { if (this.root && $('#elist', this.root)) this.draw(); },
    draw: function () {
      var self = this;
      var rows = D.list('expenses').filter(function (e) { return e.expense_date >= self.from && e.expense_date <= self.to; })
        .sort(function (a, b) { return String(b.expense_date).localeCompare(String(a.expense_date)); });
      var total = rows.reduce(function (a, e) { return a + App.num(e.amount); }, 0);
      $('#esum', this.root).innerHTML = '<div class="card stat"><small>Total in period</small><b>' + App.money(total) + '</b></div><div class="card stat"><small>Entries</small><b>' + rows.length + '</b></div>';
      var el = $('#elist', this.root);
      if (!rows.length) { el.innerHTML = UI.empty('No expenses in this period'); return; }
      el.innerHTML = '<div class="table-wrap"><table class="t"><thead><tr><th>Date</th><th>Category</th><th>Description</th><th class="r">Amount</th></tr></thead><tbody>' +
        rows.map(function (e) { return '<tr class="click" data-id="' + esc(e.uuid) + '"><td class="nowrap">' + esc(App.fmtDate(e.expense_date)) + '</td><td>' + esc(e.category) + '</td><td>' + esc(e.description) + '</td><td class="r">' + App.money(e.amount) + '</td></tr>'; }).join('') + '</tbody></table></div>';
      el.querySelectorAll('tr.click').forEach(function (tr) { tr.addEventListener('click', function () { self.edit(tr.getAttribute('data-id')); }); });
    },
    edit: function (id) {
      var e = id ? D.get('expenses', id) : null;
      var used = D.list('expenses').map(function (x) { return x.category; }).filter(Boolean);
      var cats = CATS.concat(used.filter(function (c) { return CATS.indexOf(c) < 0; })).filter(function (c, i, a) { return a.indexOf(c) === i; });
      var m = UI.modal({
        title: e ? 'Edit expense' : 'Add expense',
        html: '<form id="ef">' + UI.field('Date', '<input name="expense_date" type="date" required value="' + (e ? e.expense_date : App.today()) + '">') +
          UI.field('Category', '<input name="category" list="ecats" required value="' + esc(e ? e.category : '') + '"><datalist id="ecats">' + cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>') +
          UI.field('Amount', '<input name="amount" type="number" min="0" step="any" inputmode="decimal" required value="' + (e ? e.amount : '') + '">') + UI.field('Description', '<input name="description" value="' + esc(e ? e.description : '') + '">') + '</form>',
        footer: (e ? '<button class="btn danger" id="edel" style="margin-right:auto">Delete</button>' : '') + '<button class="btn" data-close>Cancel</button><button class="btn primary" id="esave">Save</button>',
        onMount: function (el) {
          var form = el.querySelector('#ef');
          function save() {
            if (!form.reportValidity()) return;
            var v = UI.formValues(form);
            var obj = e ? Object.assign({}, e) : { user_name: App.state.user.full_name };
            obj.expense_date = v.expense_date; obj.category = v.category.trim(); obj.amount = App.round2(App.num(v.amount)); obj.description = v.description.trim();
            D.save('expenses', obj).then(function () { m.close(); UI.toast('Saved', 'ok'); });
          }
          el.querySelector('#esave').addEventListener('click', save);
          form.addEventListener('submit', function (ev) { ev.preventDefault(); save(); });
          var del = el.querySelector('#edel');
          if (del) del.addEventListener('click', function () { UI.confirm('Delete this expense?', { danger: true, okText: 'Delete' }).then(function (ok) { if (ok) D.remove('expenses', e.uuid).then(function () { m.close(); }); }); });
        }
      });
    }
  };
})();
