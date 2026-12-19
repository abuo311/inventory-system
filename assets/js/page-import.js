/* CSV import for products, customers and suppliers. Everything runs in the browser, so it works offline too:
 * rows are saved on the device and upload with the normal sync. */
(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, D = App.Data;

  /* ---------- CSV parsing ---------- */
  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var delim = ',', bestN = 0;
    [',', ';', '\t', '|'].forEach(function (d) {
      var n = 0, q = false;
      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        if (ch === '"') q = !q;
        else if (!q && (ch === '\n' || ch === '\r')) break;
        else if (!q && ch === d) n++;
      }
      if (n > bestN) { bestN = n; delim = d; }
    });
    var rows = [], row = [], field = '', q = false, i = 0, n = text.length;
    while (i < n) {
      var c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"' && field === '') { q = true; i++; continue; }
      if (c === delim) { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { if (text[i + 1] === '\n') { i++; continue; } c = '\n'; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }

  /** "1,250.50", "1.250,50", "GH₵ 12", "12,5" -> number. undefined when empty, NaN when not a number. */
  function parseNum(v) {
    var s = String(v == null ? '' : v).trim();
    if (s === '') return undefined;
    s = s.replace(/[^\d.,\-]/g, '');
    if (s === '' || s === '-') return NaN;
    var neg = s.charAt(0) === '-';
    s = s.replace(/-/g, '');
    var lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (lc >= 0) s = (/,\d{1,2}$/.test(s) && s.indexOf(',') === lc) ? s.replace(',', '.') : s.replace(/,/g, '');
    var x = parseFloat(s);
    return isFinite(x) ? (neg ? -x : x) : NaN;
  }

  function ymd(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    var dt = new Date(y, m - 1, d);
    if (dt.getMonth() !== m - 1) return null;
    return y + '-' + App.pad(m) + '-' + App.pad(d);
  }
  /** '' when empty, null when invalid. Slash dates are read day/month/year (month/day only if that is the only valid reading). */
  function parseDate(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    var m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/);
    if (m) {
      var a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += 2000;
      return (b > 12 && a <= 12) ? ymd(y, a, b) : ymd(y, b, a);
    }
    return null;
  }
  function parseBool(v) { return /^(y|yes|true|1|rx|x)$/i.test(String(v || '').trim()); }
  function norm(h) { return String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

  /** Reads the file as UTF-8, falling back to Windows-1252 (what older Excel saves). */
  function readText(file) {
    return file.arrayBuffer().then(function (buf) {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
      catch (e) { return new TextDecoder('windows-1252').decode(buf); }
    });
  }

  /* ---------- what can be imported ---------- */
  var KINDS = {
    products: {
      entity: 'products',
      title: function () { return 'Import ' + App.T('items').toLowerCase(); },
      noun: function (n) { return n === 1 ? App.T('item').toLowerCase() : App.T('items').toLowerCase(); },
      fields: function () {
        var f = [
          { key: 'name', label: 'Name', req: true, alias: ['name', 'product', 'product name', 'item', 'item name', 'menu item', 'medicine', 'drug', 'title', 'drink'] },
          { key: 'sell_price', label: 'Selling price', req: true, alias: ['selling price', 'sell price', 'sell_price', 'price', 'unit price', 'retail price', 'sale price', 'sp'] },
          { key: 'cost_price', label: 'Cost price', alias: ['cost price', 'cost', 'buying price', 'purchase price', 'cp', 'unit cost'] },
          { key: 'category', label: App.T('category'), alias: ['category', 'group', 'type', 'department', 'section', 'drug class', 'menu section'] },
          { key: 'unit', label: 'Unit', alias: ['unit', 'uom', 'unit of measure', 'units'] },
          { key: 'stock', label: 'Stock quantity', alias: ['stock', 'quantity', 'qty', 'opening stock', 'in stock', 'on hand', 'quantity on hand', 'stock quantity'] },
          { key: 'reorder_level', label: 'Reorder level', alias: ['reorder level', 'reorder', 'min stock', 'minimum stock', 'low stock', 'reorder point'] },
          { key: 'sku', label: 'SKU / code', alias: ['sku', 'code', 'item code', 'product code'] }
        ];
        if (App.feature('barcode')) f.push({ key: 'barcode', label: 'Barcode', alias: ['barcode', 'bar code', 'ean', 'upc', 'gtin'] });
        if (App.feature('expiry')) f.push({ key: 'expiry_date', label: 'Expiry date', alias: ['expiry date', 'expiry', 'expiration date', 'expiration', 'exp date', 'expires', 'exp'] });
        if (App.feature('batch')) f.push({ key: 'batch_no', label: 'Batch number', alias: ['batch number', 'batch no', 'batch', 'lot', 'lot number'] });
        if (App.feature('prescription')) f.push({ key: 'requires_rx', label: 'Prescription only', alias: ['prescription only', 'prescription', 'rx', 'requires prescription'] });
        f.push({ key: 'description', label: 'Description', alias: ['description', 'details', 'notes', 'note'] });
        return f;
      },
      template: function () {
        var cat = (D.categories()[0] || {}).name || 'Category';
        var unit = App.settings.units[0] || 'pc';
        var head = ['Name', 'Category', 'Unit', 'Cost price', 'Selling price', 'Stock', 'Reorder level', 'SKU'];
        var r1 = ['Example item one', cat, unit, '4.00', '6.50', '24', '5', 'SKU-001'];
        var r2 = ['Example item two', cat, unit, '10', '15', '8', '2', 'SKU-002'];
        if (App.feature('barcode')) { head.push('Barcode'); r1.push('6001234567890'); r2.push(''); }
        if (App.feature('expiry')) { head.push('Expiry date'); r1.push('2027-12-31'); r2.push(''); }
        if (App.feature('batch')) { head.push('Batch number'); r1.push('B-1001'); r2.push(''); }
        if (App.feature('prescription')) { head.push('Prescription only'); r1.push('no'); r2.push('yes'); }
        return [head, r1, r2];
      },
      plan: planProducts
    },
    customers: {
      entity: 'customers',
      title: function () { return 'Import ' + App.T('customer').toLowerCase() + 's'; },
      noun: function (n) { return n === 1 ? App.T('customer').toLowerCase() : App.T('customer').toLowerCase() + 's'; },
      fields: contactFields,
      template: contactTemplate,
      plan: function (data, map, opts) { return planContacts('customers', data, map, opts); }
    },
    suppliers: {
      entity: 'suppliers',
      title: function () { return 'Import suppliers'; },
      noun: function (n) { return n === 1 ? 'supplier' : 'suppliers'; },
      fields: contactFields,
      template: contactTemplate,
      plan: function (data, map, opts) { return planContacts('suppliers', data, map, opts); }
    }
  };

  function contactFields() {
    return [
      { key: 'name', label: 'Name', req: true, alias: ['name', 'full name', 'customer', 'customer name', 'patient', 'patient name', 'supplier', 'supplier name', 'company'] },
      { key: 'phone', label: 'Phone', alias: ['phone', 'phone number', 'telephone', 'tel', 'mobile', 'contact', 'whatsapp'] },
      { key: 'email', label: 'Email', alias: ['email', 'e mail', 'email address'] },
      { key: 'address', label: 'Address', alias: ['address', 'location', 'town', 'city'] },
      { key: 'notes', label: 'Notes', alias: ['notes', 'note', 'comments', 'remarks'] }
    ];
  }
  function contactTemplate() {
    return [['Name', 'Phone', 'Email', 'Address', 'Notes'], ['Ama Mensah', '0240000000', 'ama@example.com', 'Accra', ''], ['Kofi Boateng', '0200000000', '', 'Kumasi', 'Pays on Fridays']];
  }

  /* ---------- planning (turns CSV rows into records, without saving anything) ---------- */
  function cell(row, map, key) {
    var i = map[key];
    return i == null ? '' : String(row[i] == null ? '' : row[i]).trim();
  }

  function planProducts(data, map, opts) {
    var byBarcode = {}, bySku = {}, byName = {}, cats = {}, newCats = {}, seen = {}, rows = [];
    D.products().forEach(function (p) {
      if (p.barcode) byBarcode[p.barcode.toLowerCase()] = p;
      if (p.sku) bySku[p.sku.toLowerCase()] = p;
      byName[String(p.name).toLowerCase()] = p;
    });
    D.categories().forEach(function (c) { cats[c.name.toLowerCase()] = c; });
    var order = D.categories().length;

    data.forEach(function (row, idx) {
      var r = { line: idx + 2, name: cell(row, map, 'name'), status: 'new', msg: '' };
      rows.push(r);
      function fail(msg) { r.status = 'error'; r.msg = msg; }
      if (!r.name) return fail('Name is empty');

      var sell = parseNum(cell(row, map, 'sell_price'));
      if (sell === undefined) return fail('Selling price is empty');
      if (isNaN(sell) || sell < 0) return fail('Selling price is not a number');
      var cost = parseNum(cell(row, map, 'cost_price'));
      if (cost !== undefined && (isNaN(cost) || cost < 0)) return fail('Cost price is not a number');
      var stock = parseNum(cell(row, map, 'stock'));
      if (stock !== undefined && isNaN(stock)) return fail('Stock is not a number');
      var reorder = parseNum(cell(row, map, 'reorder_level'));
      if (reorder !== undefined && (isNaN(reorder) || reorder < 0)) return fail('Reorder level is not a number');
      var exp = map.expiry_date != null ? parseDate(cell(row, map, 'expiry_date')) : '';
      if (exp === null) return fail('Expiry date is not a valid date');

      var barcode = cell(row, map, 'barcode'), sku = cell(row, map, 'sku');
      var existing = (barcode && byBarcode[barcode.toLowerCase()]) || (sku && bySku[sku.toLowerCase()]) || byName[r.name.toLowerCase()] || null;
      var keys = [barcode && 'b:' + barcode.toLowerCase(), sku && 's:' + sku.toLowerCase(), 'n:' + r.name.toLowerCase()].filter(Boolean);
      var dup = keys.map(function (k) { return seen[k]; }).filter(Boolean)[0];
      if (dup) return fail('Same item as line ' + dup + ' of this file');
      keys.forEach(function (k) { seen[k] = r.line; });

      if (existing && opts.existing === 'skip') { r.status = 'skip'; r.msg = 'Already exists'; return; }

      var obj, isNew = !existing;
      if (existing) { obj = Object.assign({}, existing); r.status = 'update'; }
      else {
        // The id must exist now: the opening-stock record built later points at it.
        obj = { uuid: App.uuid(), name: r.name, sell_price: 0, cost_price: 0, sku: '', barcode: '', description: '', category_uuid: null, unit: '', stock_qty: 0,
          reorder_level: 0, track_stock: App.feature('track_stock_default') ? 1 : 0, expiry_date: null, batch_no: '', requires_rx: 0, extra: '{}', image: '', active: 1 };
      }
      obj.name = r.name;
      obj.sell_price = App.round2(sell);
      if (cost !== undefined) obj.cost_price = App.round2(cost);
      if (sku) obj.sku = sku;
      if (barcode) obj.barcode = barcode;
      var unit = cell(row, map, 'unit'); if (unit) obj.unit = unit;
      var desc = cell(row, map, 'description'); if (desc) obj.description = desc.slice(0, 500);
      if (reorder !== undefined) obj.reorder_level = App.qty(reorder);
      if (exp) obj.expiry_date = exp;
      var batch = cell(row, map, 'batch_no'); if (batch) obj.batch_no = batch;
      if (map.requires_rx != null && cell(row, map, 'requires_rx') !== '') obj.requires_rx = parseBool(cell(row, map, 'requires_rx')) ? 1 : 0;

      var catName = cell(row, map, 'category');
      if (catName) {
        var key = catName.toLowerCase();
        var cat = cats[key] || newCats[key];
        if (!cat) { cat = newCats[key] = { uuid: App.uuid(), name: catName, sort_order: order++ }; }
        obj.category_uuid = cat.uuid;
      }

      r.obj = obj; r.isNew = isNew; r.stock = stock;
      if (stock !== undefined) {
        if (isNew) { if (stock > 0) { obj.track_stock = 1; r.stockMove = { qty: App.qty(stock), type: 'opening', note: 'Imported opening stock' }; } }
        else if (opts.setStock) {
          obj.track_stock = 1;
          var diff = App.qty(stock - App.num(existing.stock_qty));
          if (diff) r.stockMove = { qty: diff, type: 'count', note: 'Imported stock count' };
        }
      }
    });
    return { rows: rows, newCats: Object.keys(newCats).map(function (k) { return newCats[k]; }) };
  }

  function planContacts(entity, data, map, opts) {
    var byPhone = {}, byName = {}, seen = {}, rows = [];
    D.list(entity).forEach(function (c) {
      if (c.phone) byPhone[c.phone.replace(/\s+/g, '')] = c;
      byName[String(c.name).toLowerCase()] = c;
    });
    data.forEach(function (row, idx) {
      var r = { line: idx + 2, name: cell(row, map, 'name'), status: 'new', msg: '' };
      rows.push(r);
      if (!r.name) { r.status = 'error'; r.msg = 'Name is empty'; return; }
      var phone = cell(row, map, 'phone');
      var pk = phone.replace(/\s+/g, '');
      var existing = (pk && byPhone[pk]) || byName[r.name.toLowerCase()] || null;
      var k = pk ? 'p:' + pk : 'n:' + r.name.toLowerCase();
      if (seen[k]) { r.status = 'error'; r.msg = 'Same person as line ' + seen[k] + ' of this file'; return; }
      seen[k] = r.line;
      if (existing && opts.existing === 'skip') { r.status = 'skip'; r.msg = 'Already exists'; return; }
      var obj = existing ? Object.assign({}, existing) : { credit_balance: 0, name: '', phone: '', email: '', address: '', notes: '' };
      if (existing) r.status = 'update';
      obj.name = r.name;
      ['phone', 'email', 'address', 'notes'].forEach(function (f) { var v = cell(row, map, f); if (v) obj[f] = v; });
      r.obj = obj; r.isNew = !existing;
    });
    return { rows: rows, newCats: [] };
  }

  /* ---------- the dialog ---------- */
  function autoMap(header, fields) {
    var map = {}, used = {};
    var h = header.map(norm);
    // Pass 1: the column name is exactly one we know ("price", "selling price", ...).
    fields.forEach(function (f) {
      var names = f.alias.concat([norm(f.label)]);
      for (var i = 0; i < h.length; i++) {
        if (!used[i] && names.indexOf(h[i]) >= 0) { map[f.key] = i; used[i] = true; return; }
      }
    });
    // Pass 2: the column name contains a known name as whole words ("Price (GHS)", "Cost price GH₵").
    // The longest (most specific) known name wins, so "Cost price GHS" is never taken for the selling price.
    h.forEach(function (name, i) {
      if (used[i]) return;
      var best = null;
      fields.forEach(function (f) {
        if (map[f.key] != null) return;
        f.alias.concat([norm(f.label)]).forEach(function (a) {
          if (a && (' ' + name + ' ').indexOf(' ' + a + ' ') >= 0 && (!best || a.length > best.len)) best = { key: f.key, len: a.length };
        });
      });
      if (best) { map[best.key] = i; used[i] = true; }
    });
    return map;
  }

  function open(kindKey) {
    var kind = KINDS[kindKey];
    var st = { header: [], data: [], map: {}, opts: { existing: 'update', setStock: false }, plan: null, fileName: '' };
    var fields = kind.fields();
    var modal;

    function shell(el) { return { body: el.querySelector('.modal-b'), foot: el.querySelector('.modal-f') }; }

    function stepChoose(el) {
      var s = shell(el);
      s.body.innerHTML =
        '<label class="drop" id="idrop" for="ifile">' + App.icon('upload', 28) + '<b>Choose a CSV file</b><span class="muted">or drag it here</span></label>' +
        '<input id="ifile" type="file" accept=".csv,.txt,text/csv,text/plain" hidden>' +
        '<p class="muted" style="margin-bottom:0">Using Excel? Choose <b>File → Save As → CSV</b> first. The first row must be the column names. Works without internet.</p>' +
        '<p><a href="#" id="itpl">Download a template</a> with the right columns.</p>';
      s.foot.innerHTML = '<button class="btn" data-close>Cancel</button>';
      var drop = el.querySelector('#idrop'), input = el.querySelector('#ifile');
      input.addEventListener('change', function () { if (input.files[0]) load(el, input.files[0]); });
      ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
      drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) load(el, f); });
      el.querySelector('#itpl').addEventListener('click', function (e) {
        e.preventDefault();
        UI.csv(kindKey + '-template.csv', kind.template());
      });
    }

    function load(el, file) {
      if (/\.(xlsx|xls|xlsm|ods)$/i.test(file.name)) { UI.toast('That is a spreadsheet file. In Excel choose File → Save As → CSV, then pick the CSV.', 'error'); return; }
      if (file.size > 8 * 1024 * 1024) { UI.toast('That file is too large (8 MB limit). Split it into smaller files.', 'error'); return; }
      readText(file).then(function (text) {
        var rows = parseCsv(text);
        if (rows.length < 2) { UI.toast('The file needs a header row and at least one data row.', 'error'); return; }
        if (rows.length > 5001) { UI.toast('Too many rows (5,000 per file). Split the file and import in parts.', 'error'); return; }
        st.header = rows[0].map(function (h) { return String(h).trim(); });
        st.data = rows.slice(1);
        st.fileName = file.name;
        st.map = autoMap(st.header, fields);
        stepMap(el);
      }, function () { UI.toast('That file could not be read.', 'error'); });
    }

    function recompute(el) {
      st.plan = kind.plan(st.data, st.map, st.opts);
      var counts = { new: 0, update: 0, skip: 0, error: 0 };
      st.plan.rows.forEach(function (r) { counts[r.status]++; });
      st.counts = counts;
      var missing = fields.filter(function (f) { return f.req && st.map[f.key] == null; });
      var sum = el.querySelector('#isum'), prev = el.querySelector('#iprev'), go = el.querySelector('#igo');
      if (missing.length) {
        sum.innerHTML = '<div class="banner">Match the required column' + (missing.length > 1 ? 's' : '') + ': <b>' + esc(missing.map(function (f) { return f.label; }).join(', ')) + '</b></div>';
        prev.innerHTML = '';
        go.disabled = true; go.textContent = 'Import';
        return;
      }
      var act = counts.new + counts.update;
      sum.innerHTML = '<div class="import-sum">' +
        UI.badge(counts.new + ' new', counts.new ? 'ok' : '') + UI.badge(counts.update + ' updated', counts.update ? 'brand' : '') +
        (counts.skip ? UI.badge(counts.skip + ' skipped', '') : '') + (counts.error ? UI.badge(counts.error + ' with problems (will be left out)', 'bad') : '') +
        (st.plan.newCats.length ? UI.badge(st.plan.newCats.length + ' new ' + App.T('category').toLowerCase() + (st.plan.newCats.length > 1 ? 's' : ''), 'warn') : '') + '</div>';
      var show = st.plan.rows.filter(function (r) { return r.status === 'error'; }).slice(0, 6)
        .concat(st.plan.rows.filter(function (r) { return r.status !== 'error'; }).slice(0, 8));
      prev.innerHTML = '<div class="preview-wrap"><table class="t"><thead><tr><th>Line</th><th>Name</th><th>Result</th></tr></thead><tbody>' +
        show.map(function (r) {
          var label = r.status === 'new' ? UI.badge('New', 'ok') : r.status === 'update' ? UI.badge('Update', 'brand') : r.status === 'skip' ? UI.badge('Skipped') : UI.badge('Problem', 'bad');
          return '<tr class="' + (r.status === 'error' ? 'bad' : '') + '"><td>' + r.line + '</td><td>' + esc(r.name || '(empty)') + '</td><td>' + label + ' <small>' + esc(r.msg) + '</small></td></tr>';
        }).join('') + '</tbody></table></div>' +
        (st.plan.rows.length > show.length ? '<p class="muted" style="margin:6px 0 0">Showing a sample of ' + show.length + ' of ' + st.plan.rows.length + ' rows.</p>' : '');
      go.disabled = act === 0;
      go.textContent = act ? 'Import ' + act + ' ' + kind.noun(act) : 'Nothing to import';
    }

    function stepMap(el) {
      var s = shell(el);
      var opt = function (sel) {
        return '<option value="">— not in my file —</option>' + st.header.map(function (h, i) {
          return '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' + esc(h || 'Column ' + (i + 1)) + '</option>';
        }).join('');
      };
      s.body.innerHTML =
        '<p style="margin-top:0"><b>' + esc(st.fileName) + '</b> <span class="muted">· ' + st.data.length + ' row' + (st.data.length === 1 ? '' : 's') + '</span></p>' +
        '<h3 style="margin:0 0 8px">Match your columns</h3><div class="map-grid">' +
        fields.map(function (f) {
          return '<label>' + esc(f.label) + (f.req ? ' *' : '') + '<select data-f="' + f.key + '">' + opt(st.map[f.key]) + '</select></label>';
        }).join('') + '</div>' +
        '<div class="row" style="margin:14px 0 4px"><label class="fld" style="margin:0"><span>If it already exists</span><select id="iex"><option value="update">Update its details</option><option value="skip">Leave it alone</option></select></label>' +
        (kindKey === 'products' ? '<label class="check" style="margin:18px 0 0"><input type="checkbox" id="iset"> Also set stock to the number in the file for existing items</label>' : '') + '</div>' +
        '<div id="isum"></div><div id="iprev"></div>';
      s.foot.innerHTML = '<button class="btn" id="iback" style="margin-right:auto">Choose another file</button><button class="btn" data-close>Cancel</button><button class="btn primary" id="igo" disabled>Import</button>';
      el.querySelector('#iex').value = st.opts.existing;
      var setBox = el.querySelector('#iset'); if (setBox) setBox.checked = st.opts.setStock;
      s.body.addEventListener('change', function (e) {
        var f = e.target.getAttribute && e.target.getAttribute('data-f');
        if (f) { if (e.target.value === '') delete st.map[f]; else st.map[f] = +e.target.value; }
        st.opts.existing = el.querySelector('#iex').value;
        if (setBox) st.opts.setStock = setBox.checked;
        recompute(el);
      });
      el.querySelector('#iback').addEventListener('click', function () { stepChoose(el); });
      el.querySelector('#igo').addEventListener('click', function () { run(el); });
      recompute(el);
    }

    /** Saves in chunks so the screen stays responsive on big files. */
    function run(el) {
      var s = shell(el);
      var rows = st.plan.rows.filter(function (r) { return r.obj; });
      var items = st.plan.newCats.map(function (c) { return { entity: 'categories', obj: c }; });
      rows.forEach(function (r) {
        items.push({ entity: kind.entity, obj: r.obj });
        if (r.stockMove) {
          var fx = { stock: {} };
          fx.stock[r.obj.uuid] = r.stockMove.qty;
          items.push({
            entity: 'stock_movements', fx: fx,
            obj: { uuid: App.uuid(), product_uuid: r.obj.uuid, qty_change: r.stockMove.qty, type: r.stockMove.type, ref: '', note: r.stockMove.note, user_name: App.state.user.full_name, moved_at: App.stamp() }
          });
        }
      });
      s.foot.innerHTML = '';
      s.body.innerHTML = '<div class="c" style="padding:20px"><b id="iprog">Importing…</b><div class="bar" style="margin-top:10px"><i id="ibar" style="width:0%"></i></div></div>';
      var CHUNK = 400, pos = 0;
      function next() {
        if (pos >= items.length) return Promise.resolve();
        var part = items.slice(pos, pos + CHUNK);
        pos += CHUNK;
        return D.saveBatch(part).then(function () {
          var pct = Math.min(100, Math.round(pos / items.length * 100));
          el.querySelector('#ibar').style.width = pct + '%';
          el.querySelector('#iprog').textContent = 'Importing… ' + pct + '%';
          return new Promise(function (res) { setTimeout(res, 0); }).then(next);
        });
      }
      next().then(function () { done(el); }, function (err) {
        console.error(err);
        s.body.innerHTML = '<div class="banner">' + App.icon('alert') + '<span>The import stopped: ' + esc(err && err.message || 'storage error') + '. Rows saved before this point are kept.</span></div>';
        s.foot.innerHTML = '<button class="btn primary" data-close>Close</button>';
      });
    }

    function done(el) {
      var s = shell(el), c = st.counts;
      s.body.innerHTML = '<div class="c" style="padding:10px 0"><div style="font-size:34px">✓</div><h3>Import complete</h3>' +
        '<p>' + c.new + ' added, ' + c.update + ' updated' + (c.skip ? ', ' + c.skip + ' skipped' : '') + (c.error ? ', ' + c.error + ' left out because of problems' : '') + '.</p>' +
        (App.state.online ? '' : '<p class="muted">Saved on this device. It will upload when you are back online.</p>') + '</div>';
      s.foot.innerHTML = (c.error ? '<button class="btn" id="ierr" style="margin-right:auto">Download problem rows</button>' : '') + '<button class="btn primary" data-close>Done</button>';
      var eb = el.querySelector('#ierr');
      if (eb) eb.addEventListener('click', function () {
        var out = [st.header.concat(['Problem'])];
        st.plan.rows.forEach(function (r, i) { if (r.status === 'error') out.push(st.data[i].concat([r.msg])); });
        UI.csv(kindKey + '-problems.csv', out);
      });
    }

    modal = UI.modal({
      title: kind.title(), wide: true, noFocus: true,
      html: '', footer: ' ',
      onClose: function () { App.emit('data'); },
      onMount: function (el) { stepChoose(el); }
    });
  }

  App.Import = { open: open, parseCsv: parseCsv, parseNum: parseNum, parseDate: parseDate };
})();
