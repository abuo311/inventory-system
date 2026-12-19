/* UI helpers: modals, toasts, confirm dialogs, forms, CSV export, receipt printing. */
(function () {
  'use strict';
  var App = window.App;
  var esc = App.esc;
  var UI = App.UI = {};
  var modalStack = [];

  UI.toast = function (msg, type) {
    var root = document.getElementById('toasts');
    var el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () { el.classList.add('out'); }, type === 'error' ? 5000 : 2600);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, type === 'error' ? 5400 : 3000);
  };

  UI.modalOpen = function () { return modalStack.length > 0; };

  /**
   * opts: { title, html, footer (html), wide, onMount(el, api) }
   * Buttons/elements with [data-close] close the dialog. Returns { el, close }.
   */
  UI.modal = function (opts) {
    var back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML =
      '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' +
      '<div class="modal-h"><h3>' + esc(opts.title || '') + '</h3><button class="icon-btn" data-close aria-label="Close">' + App.icon('x') + '</button></div>' +
      '<div class="modal-b">' + (opts.html || '') + '</div>' +
      (opts.footer ? '<div class="modal-f">' + opts.footer + '</div>' : '') +
      '</div>';
    document.getElementById('modal-root').appendChild(back);
    var api = { el: back, close: close };
    function close() {
      var i = modalStack.indexOf(api);
      if (i >= 0) modalStack.splice(i, 1);
      if (back.parentNode) back.parentNode.removeChild(back);
      if (opts.onClose) opts.onClose();
    }
    back.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) close();
    });
    modalStack.push(api);
    if (opts.onMount) opts.onMount(back, api);
    var first = back.querySelector('input:not([type=hidden]):not([type=checkbox]),select,textarea');
    if (first && !opts.noFocus) setTimeout(function () { try { first.focus(); } catch (e) { /* ignore */ } }, 30);
    return api;
  };

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalStack.length) modalStack[modalStack.length - 1].close();
  });

  UI.confirm = function (message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var done = false;
      var m = UI.modal({
        title: opts.title || 'Please confirm',
        html: '<p class="confirm-msg">' + esc(message) + '</p>',
        footer: '<button class="btn" data-close>Cancel</button><button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" id="cf-ok">' + esc(opts.okText || 'Confirm') + '</button>',
        onMount: function (el) {
          el.querySelector('#cf-ok').addEventListener('click', function () { done = true; m.close(); resolve(true); });
        },
        onClose: function () { if (!done) resolve(false); }
      });
    });
  };

  /** Collects a form into an object (checkboxes -> booleans). */
  UI.formValues = function (form) {
    var out = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.disabled) return;
      if (el.type === 'checkbox') out[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
      else out[el.name] = el.value;
    });
    return out;
  };

  UI.field = function (label, inner, hint) {
    return '<label class="fld"><span>' + esc(label) + '</span>' + inner + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</label>';
  };

  UI.options = function (items, selected, blank) {
    var h = blank != null ? '<option value="">' + esc(blank) + '</option>' : '';
    items.forEach(function (it) {
      var v = typeof it === 'string' ? it : it.value;
      var l = typeof it === 'string' ? it : it.label;
      h += '<option value="' + esc(v) + '"' + (String(v) === String(selected) ? ' selected' : '') + '>' + esc(l) + '</option>';
    });
    return h;
  };

  UI.empty = function (text, sub) {
    return '<div class="empty"><b>' + esc(text) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div>';
  };

  UI.badge = function (text, cls) { return '<span class="badge ' + (cls || '') + '">' + esc(text) + '</span>'; };

  UI.csv = function (filename, rows) {
    var text = rows.map(function (r) {
      return r.map(function (c) {
        var s = c == null ? '' : String(c);
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    UI.download(filename, '﻿' + text, 'text/csv;charset=utf-8');
  };

  UI.download = function (filename, content, type) {
    var blob = new Blob([content], { type: type || 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  /** Debounce helper for search boxes. */
  UI.debounce = function (fn, ms) {
    var t;
    return function () {
      var args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms || 150);
    };
  };

  /**
   * Shrinks a photo in the browser (so it works offline and stays small enough to sync):
   * longest side `maxSide` px, JPEG, quality lowered until under ~120 KB. Resolves to a data URL.
   */
  UI.resizeImage = function (file, maxSide) {
    maxSide = maxSide || 360;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp|gif|bmp|heic|heif)$/i.test(file.type || '')) {
        reject(new Error('Choose a photo (JPG, PNG or WebP).'));
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        var q = 0.78, out = c.toDataURL('image/jpeg', q);
        while (out.length > 120000 && q > 0.36) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
        resolve(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That photo could not be read. Try a JPG or PNG.')); };
      img.src = url;
    });
  };

  /**
   * Shrinks a picture for upload to the website: longest side `maxSide` px, JPEG, under `maxBytes`.
   * Resolves to a Blob (phone photos are often 5 MB+, which many servers refuse).
   */
  UI.resizeToBlob = function (file, maxSide, maxBytes) {
    maxSide = maxSide || 1600; maxBytes = maxBytes || 700000;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp|gif|bmp|heic|heif)$/i.test(file.type || '')) { reject(new Error('Choose a picture (JPG, PNG or WebP).')); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
        var q = 0.86;
        (function attempt() {
          c.toBlob(function (b) {
            if (!b) { reject(new Error('That picture could not be prepared.')); return; }
            if (b.size > maxBytes && q > 0.45) { q -= 0.1; attempt(); } else resolve(b);
          }, 'image/jpeg', q);
        })();
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That picture could not be read. Try a JPG or PNG.')); };
      img.src = url;
    });
  };

  /**
   * Prepares a logo: PNG (keeps transparency), longest side shrinks until the data URL is small enough to sync.
   * Accepts SVG too. Resolves to a data URL.
   */
  UI.resizeLogo = function (file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp|gif|bmp|svg\+xml)$/i.test(file.type || '')) { reject(new Error('Choose a logo as PNG, JPG, WebP or SVG.')); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var nw = img.naturalWidth || 512, nh = img.naturalHeight || 512;
        var sides = [384, 320, 256, 192, 128], out = '';
        for (var i = 0; i < sides.length; i++) {
          var k = Math.min(1, sides[i] / Math.max(nw, nh));
          if (nw < 64 && nh < 64) k = Math.min(8, 256 / Math.max(nw, nh)); // tiny SVGs report small sizes
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(nw * k)); c.height = Math.max(1, Math.round(nh * k));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL('image/png');
          if (out.length <= 190000) { resolve(out); return; }
        }
        reject(new Error('That logo is too detailed to store. Try a simpler or smaller picture.'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That logo could not be read. Try a PNG or JPG.')); };
      img.src = url;
    });
  };

  /* ---------- receipts ---------- */
  UI.receiptHtml = function (sale) {
    var s = App.settings;
    var cust = sale.customer_uuid ? App.Data.get('customers', sale.customer_uuid) : null;
    var due = Math.max(0, App.round2(App.num(sale.total) - App.num(sale.paid)));
    var rows = (sale.items || []).map(function (it) {
      return '<tr><td>' + esc(it.name) + '<br><small>' + App.qty(it.qty) + ' x ' + App.money(it.unit_price) + '</small></td><td class="r">' + App.money(it.line_total) + '</td></tr>';
    }).join('');
    return '<div class="receipt">' +
      (s.logo ? '<div class="c"><img class="rlogo" src="' + s.logo + '" alt=""></div>' : '') +
      '<h2>' + esc(s.business_name) + '</h2>' +
      (s.address ? '<div class="c">' + esc(s.address) + '</div>' : '') +
      (s.phone ? '<div class="c">' + esc(s.phone) + '</div>' : '') +
      '<hr>' +
      '<div>Receipt: <b>' + esc(sale.receipt_no) + '</b></div>' +
      '<div>Date: ' + esc(App.fmtDateTime(sale.sale_time)) + '</div>' +
      (sale.user_name ? '<div>Served by: ' + esc(sale.user_name) + '</div>' : '') +
      (sale.table_no ? '<div>' + esc(App.T('table')) + ': ' + esc(sale.table_no) + '</div>' : '') +
      (cust ? '<div>' + esc(App.T('customer')) + ': ' + esc(cust.name) + '</div>' : '') +
      '<hr><table>' + rows + '</table><hr>' +
      '<table class="tot">' +
      '<tr><td>Subtotal</td><td class="r">' + App.money(sale.subtotal) + '</td></tr>' +
      (App.num(sale.discount) > 0 ? '<tr><td>Discount</td><td class="r">-' + App.money(sale.discount) + '</td></tr>' : '') +
      (App.num(sale.tax) > 0 ? '<tr><td>Tax</td><td class="r">' + App.money(sale.tax) + '</td></tr>' : '') +
      '<tr class="grand"><td>TOTAL</td><td class="r">' + App.money(sale.total) + '</td></tr>' +
      '<tr><td>Paid (' + esc(App.PAYMENT_METHODS[sale.payment_method] || sale.payment_method) + ')</td><td class="r">' + App.money(sale.paid) + '</td></tr>' +
      (due > 0 ? '<tr><td>Balance owed</td><td class="r">' + App.money(due) + '</td></tr>' : '') +
      '</table>' +
      (sale.status === 'void' ? '<div class="c void-mark">*** VOIDED ***</div>' : '') +
      (s.receipt_footer ? '<hr><div class="c">' + esc(s.receipt_footer) + '</div>' : '') +
      '</div>';
  };

  UI.printReceipt = function (sale) {
    var area = document.getElementById('print-area');
    area.innerHTML = UI.receiptHtml(sale);
    setTimeout(function () { window.print(); }, 60);
  };
})();
