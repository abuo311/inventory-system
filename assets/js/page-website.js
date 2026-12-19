/* Website management (administrators, online only): page text, slider pictures, gallery, reviews, questions, enquiries. */
(function () {
  'use strict';
  var App = window.App, esc = App.esc, UI = App.UI, $ = App.$;

  var API = 'api/site_admin.php';
  var TABS = [['content', 'Page content'], ['slides', 'Slider'], ['gallery', 'Gallery'], ['testimonials', 'Reviews'], ['faq', 'Questions'], ['enquiries', 'Enquiries']];

  var GROUPS = [
    { title: 'Headline and buttons', hint: 'The first thing visitors read.', fields: [
      ['hero_title', 'Headline'], ['hero_subtitle', 'Sub-headline', 'area'],
      ['cta_primary_label', 'Main button text'], ['cta_primary_url', 'Main button link', '', 'Use #contact to scroll to the enquiry form.'],
      ['cta_secondary_label', 'Second button text'], ['cta_secondary_url', 'Second button link', '', 'Leave as ../index.php to open the system.']] },
    { title: 'WhatsApp and contact', hint: 'A floating WhatsApp button appears once a number is saved.', fields: [
      ['whatsapp_number', 'WhatsApp number', '', 'Digits with country code (233241234567) or local style (0241234567).'],
      ['country_code', 'Country code', '', 'Used when the number starts with 0. Ghana is 233.'],
      ['whatsapp_message', 'First message', '', 'Pre-filled when a visitor taps the WhatsApp button.'],
      ['phone', 'Phone number'], ['email', 'Email'], ['address', 'Address'], ['hours', 'Opening hours']] },
    { title: 'Three numbers under the slider', hint: 'Use real facts only, such as shops set up or years of service.', fields: [
      ['stat1_value', 'First number'], ['stat1_label', 'First label'],
      ['stat2_value', 'Second number'], ['stat2_label', 'Second label'],
      ['stat3_value', 'Third number'], ['stat3_label', 'Third label']] },
    { title: 'Social media', hint: 'Full web addresses starting with https://', fields: [
      ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['x_twitter', 'X (Twitter)'], ['tiktok', 'TikTok'], ['youtube', 'YouTube']] },
    { title: 'Search engines and footer', hint: 'What Google shows for your site.', fields: [
      ['site_name', 'Site name'], ['seo_title', 'Search title'], ['seo_description', 'Search description', 'area'], ['footer_note', 'Footer note']] }
  ];

  var LABEL = { slides: 'slide', gallery: 'picture', testimonials: 'review', faq: 'question' };

  function waDigits(n, cc) {
    var d = String(n || '').replace(/\D+/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    else if (d.charAt(0) === '0') d = String(cc || '233').replace(/\D+/g, '') + d.slice(1);
    return d.length >= 8 && d.length <= 15 ? d : '';
  }

  function serverMsg(res, fallback) {
    return (res.json && (res.json.message || res.json.error)) || fallback || 'Something went wrong.';
  }

  var Web = App.pages.website = {
    tab: 'content', data: null, root: null, enq: { status: '', rows: [], total: 0 },

    render: function (root) {
      var self = this;
      this.root = root;
      root.innerHTML = '<div class="page-head"><h2>Website</h2><a class="btn" href="website/" target="_blank" rel="noopener">' + App.icon('globe', 16) + ' View website</a></div>' +
        '<div class="tabs" id="wtabs">' + TABS.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === self.tab ? 'active' : '') + '">' + esc(t[1]) + (t[0] === 'enquiries' ? '<span id="wbadge"></span>' : '') + '</button>'; }).join('') + '</div><div id="wbody"></div>';
      root.querySelectorAll('#wtabs button').forEach(function (b) {
        b.addEventListener('click', function () { self.tab = b.getAttribute('data-t'); self.render(root); });
      });
      this.badge();
      if (!App.state.online) { $('#wbody', root).innerHTML = '<div class="banner">' + App.icon('alert') + '<span>Website editing needs the internet. Connect and open this page again. Selling is not affected.</span></div>'; return; }
      if (this.data) { this.draw(); this.load(true); } else { $('#wbody', root).innerHTML = '<p class="muted">Loading…</p>'; this.load(); }
    },

    badge: function () {
      var el = $('#wbadge', this.root || document);
      var n = App.state.newEnquiries || 0;
      if (el) el.innerHTML = n ? ' <span class="badge bad">' + n + '</span>' : '';
    },

    load: function (quiet) {
      var self = this;
      return App.api(API + '?action=all').then(function (res) {
        if (!res.json || !res.json.ok) { if (!quiet) $('#wbody', self.root).innerHTML = '<div class="banner">' + esc(serverMsg(res, 'Could not load the website settings.')) + '</div>'; return; }
        self.data = res.json;
        App.state.newEnquiries = res.json.new_enquiries || 0;
        App.emit('badge');
        if (self.root && self.root.isConnected && !quiet) self.draw();
        self.badge();
      }, function () { if (!quiet) $('#wbody', self.root).innerHTML = '<div class="banner">' + App.icon('alert') + '<span>Cannot reach the server. Check your connection and try again.</span></div>'; });
    },

    draw: function () {
      var t = this.tab;
      if (t === 'content') this.drawContent();
      else if (t === 'enquiries') this.drawEnquiries();
      else this.drawList(t);
    },

    /* ---------------- page content ---------------- */
    drawContent: function () {
      var self = this, s = this.data.settings, body = $('#wbody', this.root);
      body.innerHTML = '<form id="wform" style="max-width:820px">' + GROUPS.map(function (g) {
        return '<div class="card pad" style="margin-bottom:16px"><h3 style="margin:0 0 2px">' + esc(g.title) + '</h3><p class="muted" style="margin:0 0 12px">' + esc(g.hint) + '</p><div class="form-grid">' +
          g.fields.map(function (f) {
            var inner = f[2] === 'area' ? '<textarea name="' + f[0] + '" rows="3">' + esc(s[f[0]]) + '</textarea>' : '<input name="' + f[0] + '" value="' + esc(s[f[0]]) + '">';
            return UI.field(f[1], inner, f[3]);
          }).join('') + '</div></div>';
      }).join('') + '<div class="row"><button class="btn primary lg" id="wsave" type="submit">Save changes</button><span class="muted" id="wmsg"></span></div></form>';
      var form = $('#wform', body);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var btn = $('#wsave', body); btn.disabled = true;
        App.api(API + '?action=save_settings', { settings: UI.formValues(form) }).then(function (res) {
          btn.disabled = false;
          if (res.json && res.json.ok) { self.data.settings = res.json.settings; UI.toast('Saved. The website is updated.', 'ok'); }
          else UI.toast(serverMsg(res, 'Could not save.'), 'error');
        }, function () { btn.disabled = false; UI.toast('You are offline. Try again when connected.', 'error'); });
      });
    },

    /* ---------------- image / text lists ---------------- */
    drawList: function (type) {
      var self = this, items = this.data[type] || [], body = $('#wbody', this.root);
      var intro = {
        slides: 'Big pictures that slide across the top of the website. Use bright, landscape photos of your shops, products or happy customers. Three to five works best.',
        gallery: 'A photo wall visitors can open full screen. Add as many as you like.',
        testimonials: 'Only add comments that real customers actually gave you, with their permission.',
        faq: 'Short answers to what visitors ask most.'
      }[type];
      var head = '<p class="muted" style="margin-top:0;max-width:720px">' + esc(intro) + '</p><div class="row" style="margin-bottom:12px">' +
        (type === 'gallery' ? '<label class="btn primary" for="wmulti">' + App.icon('upload', 16) + ' Add pictures</label><input type="file" id="wmulti" accept="image/*" multiple hidden>' :
          '<button class="btn primary" id="wnew">' + App.icon('plus', 16) + ' Add ' + LABEL[type] + '</button>') +
        (type === 'faq' ? '<button class="btn" id="wseed">Add suggested questions</button>' : '') + '</div>';
      var list;
      if (!items.length) list = '<div class="card">' + UI.empty('Nothing here yet', type === 'slides' ? 'Until you add a slide, visitors see the standard header.' : 'This section stays hidden on the website until you add something.') + '</div>';
      else if (type === 'gallery') {
        list = '<div class="wgrid">' + items.map(function (it, i) {
          return '<div class="wcard' + (it.active ? '' : ' off') + '" data-id="' + it.id + '"><img src="' + esc(it.image) + '" alt="" loading="lazy"><div class="wmeta"><span class="grow">' + esc(it.caption || 'No caption') + '</span>' +
            '<button class="icon-btn" data-a="up" title="Move earlier"' + (i === 0 ? ' disabled' : '') + '>' + App.icon('arrowup', 16) + '</button><button class="icon-btn" data-a="down" title="Move later"' + (i === items.length - 1 ? ' disabled' : '') + '>' + App.icon('arrowdown', 16) + '</button>' +
            '<button class="icon-btn" data-a="edit" title="Edit">' + App.icon('edit', 16) + '</button></div></div>';
        }).join('') + '</div>';
      } else {
        list = '<div class="card">' + items.map(function (it, i) {
          var thumb = type === 'slides' ? '<div class="wthumb"><img src="' + esc(it.image) + '" alt=""></div>' : (type === 'testimonials' ? '<div class="thumb">' + (it.photo ? '<img src="' + esc(it.photo) + '" alt="">' : esc((it.name || '?').charAt(0).toUpperCase())) + '</div>' : '');
          var title = type === 'slides' ? (it.title || 'No title') : type === 'testimonials' ? it.name + ' ' + '★'.repeat(it.rating || 5) : it.question;
          var sub = type === 'slides' ? it.subtitle : type === 'testimonials' ? it.quote : it.answer;
          return '<div class="witem' + (it.active ? '' : ' off') + '" data-id="' + it.id + '">' + thumb + '<div class="grow wtxt"><b>' + esc(title) + '</b>' + (it.active ? '' : ' ' + UI.badge('Hidden')) + '<div class="muted clip">' + esc(sub) + '</div></div>' +
            '<button class="icon-btn" data-a="up" title="Move up"' + (i === 0 ? ' disabled' : '') + '>' + App.icon('arrowup', 16) + '</button><button class="icon-btn" data-a="down" title="Move down"' + (i === items.length - 1 ? ' disabled' : '') + '>' + App.icon('arrowdown', 16) + '</button>' +
            '<button class="icon-btn" data-a="edit" title="Edit">' + App.icon('edit', 16) + '</button></div>';
        }).join('') + '</div>';
      }
      body.innerHTML = head + list;
      var nb = $('#wnew', body); if (nb) nb.addEventListener('click', function () { self.itemEdit(type); });
      var sb = $('#wseed', body); if (sb) sb.addEventListener('click', function () {
        App.api(API + '?action=faq_seed', {}).then(function (res) {
          if (res.json && res.json.ok) { self.data.faq = res.json.items; UI.toast(res.json.added ? res.json.added + ' questions added. Edit them to suit your business.' : 'Those are already there.', 'ok'); self.draw(); }
          else UI.toast(serverMsg(res), 'error');
        }, function () { UI.toast('You are offline.', 'error'); });
      });
      var mu = $('#wmulti', body); if (mu) mu.addEventListener('change', function () { self.uploadMany(Array.prototype.slice.call(mu.files)); });
      body.querySelectorAll('[data-id]').forEach(function (row) {
        var id = +row.getAttribute('data-id');
        row.querySelectorAll('[data-a]').forEach(function (b) {
          b.addEventListener('click', function (e) {
            e.stopPropagation();
            var a = b.getAttribute('data-a');
            if (a === 'edit') self.itemEdit(type, id);
            else App.api(API + '?action=item_move&type=' + type, { id: id, dir: a }).then(function (res) {
              if (res.json && res.json.ok) { self.data[type] = res.json.items; self.draw(); } else UI.toast(serverMsg(res), 'error');
            }, function () { UI.toast('You are offline.', 'error'); });
          });
        });
      });
    },

    uploadMany: function (files) {
      var self = this, ok = 0, bad = 0, i = 0;
      if (!files.length) return;
      var toast = function () { UI.toast('Uploading ' + Math.min(i + 1, files.length) + ' of ' + files.length + '…'); };
      (function next() {
        if (i >= files.length) {
          self.load().then(function () { UI.toast(ok + ' picture' + (ok === 1 ? '' : 's') + ' added' + (bad ? ', ' + bad + ' failed' : '') + '.', bad ? 'error' : 'ok'); });
          return;
        }
        toast();
        UI.resizeToBlob(files[i]).then(function (blob) {
          var fd = new FormData(); fd.append('image', blob, 'photo.jpg'); fd.append('caption', '');
          return App.apiForm(API + '?action=item_save&type=gallery', fd);
        }).then(function (res) { if (res.json && res.json.ok) ok++; else bad++; }, function () { bad++; }).then(function () { i++; next(); });
      })();
    },

    itemEdit: function (type, id) {
      var self = this;
      var it = id ? this.data[type].filter(function (x) { return x.id === id; })[0] : null;
      var imgCol = type === 'testimonials' ? 'photo' : 'image';
      var hasImg = type !== 'faq';
      var fields = '';
      if (type === 'slides') fields = UI.field('Headline on the picture', '<input name="title" maxlength="160" value="' + esc(it ? it.title : '') + '">') + UI.field('Short line under it', '<input name="subtitle" maxlength="300" value="' + esc(it ? it.subtitle : '') + '">') +
        UI.field('Button text (optional)', '<input name="button_label" maxlength="60" value="' + esc(it ? it.button_label : '') + '">') + UI.field('Button link', '<input name="button_url" maxlength="255" placeholder="#contact" value="' + esc(it ? it.button_url : '') + '">', 'Use #contact for the enquiry form, or a full https:// address.');
      if (type === 'gallery') fields = UI.field('Caption (optional)', '<input name="caption" maxlength="200" value="' + esc(it ? it.caption : '') + '">');
      if (type === 'testimonials') fields = UI.field('Customer name', '<input name="name" required maxlength="100" value="' + esc(it ? it.name : '') + '">') + UI.field('Shop or role (optional)', '<input name="role" maxlength="120" value="' + esc(it ? it.role : '') + '">') +
        UI.field('What they said', '<textarea name="quote" rows="4" required maxlength="600">' + esc(it ? it.quote : '') + '</textarea>') +
        UI.field('Stars', '<select name="rating">' + UI.options([5, 4, 3, 2, 1].map(function (n) { return { value: n, label: n + ' of 5' }; }), it ? it.rating : 5) + '</select>');
      if (type === 'faq') fields = UI.field('Question', '<input name="question" required maxlength="250" value="' + esc(it ? it.question : '') + '">') + UI.field('Answer', '<textarea name="answer" rows="5" required maxlength="2000">' + esc(it ? it.answer : '') + '</textarea>');
      var imgHtml = hasImg ? '<div class="fld"><span>' + (type === 'testimonials' ? 'Photo (optional)' : 'Picture') + '</span><div class="wpick"><div class="wprev" id="wprev">' + (it && it[imgCol] ? '<img src="' + esc(it[imgCol]) + '" alt="">' : '<span class="muted">No picture</span>') + '</div>' +
        '<label class="btn" for="wfile">' + App.icon('image', 16) + ' ' + (it && it[imgCol] ? 'Change' : 'Choose') + ' picture</label><input type="file" id="wfile" accept="image/*" hidden></div>' +
        (type === 'testimonials' && it && it.photo ? '<label class="check"><input type="checkbox" name="remove_image"> Remove the current photo</label>' : '') +
        '<small>' + (type === 'slides' ? 'Wide pictures (like 1600 × 700) look best.' : 'Large pictures are shrunk automatically.') + '</small></div>' : '';
      var picked = null;
      var m = UI.modal({
        title: (it ? 'Edit ' : 'Add ') + LABEL[type], wide: type === 'faq' || type === 'testimonials',
        html: '<form id="wf">' + imgHtml + fields + '<label class="check"><input type="checkbox" name="active"' + (!it || it.active ? ' checked' : '') + '> Show on the website</label></form><div id="werr"></div>',
        footer: (it ? '<button class="btn danger" id="wdel" style="margin-right:auto">Delete</button>' : '') + '<button class="btn" data-close>Cancel</button><button class="btn primary" id="wsave2">Save</button>',
        onMount: function (el) {
          var form = el.querySelector('#wf'), err = el.querySelector('#werr');
          var file = el.querySelector('#wfile');
          if (file) file.addEventListener('change', function () {
            var f = file.files[0]; if (!f) return;
            UI.resizeToBlob(f).then(function (b) {
              picked = b;
              el.querySelector('#wprev').innerHTML = '<img src="' + URL.createObjectURL(b) + '" alt="">';
              err.innerHTML = '';
            }, function (e) { picked = null; err.innerHTML = '<div class="banner">' + esc(e.message) + '</div>'; });
          });
          function save() {
            if (!form.reportValidity()) return;
            if (hasImg && type !== 'testimonials' && !it && !picked) { err.innerHTML = '<div class="banner">Choose a picture first.</div>'; return; }
            var v = UI.formValues(form), fd = new FormData();
            Object.keys(v).forEach(function (k) { if (k === 'active') fd.append(k, v[k] ? '1' : '0'); else if (k === 'remove_image') { if (v[k]) fd.append(k, '1'); } else fd.append(k, v[k]); });
            if (it) fd.append('id', it.id);
            if (picked) fd.append('image', picked, 'photo.jpg');
            var btn = el.querySelector('#wsave2'); btn.disabled = true;
            App.apiForm(API + '?action=item_save&type=' + type, fd).then(function (res) {
              btn.disabled = false;
              if (res.json && res.json.ok) { m.close(); UI.toast('Saved', 'ok'); self.load(); }
              else err.innerHTML = '<div class="banner">' + esc(serverMsg(res, 'Could not save.')) + '</div>';
            }, function () { btn.disabled = false; err.innerHTML = '<div class="banner">You are offline. Try again when connected.</div>'; });
          }
          el.querySelector('#wsave2').addEventListener('click', save);
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
          var del = el.querySelector('#wdel');
          if (del) del.addEventListener('click', function () {
            UI.confirm('Delete this ' + LABEL[type] + '? This cannot be undone.', { danger: true, okText: 'Delete' }).then(function (ok) {
              if (!ok) return;
              App.api(API + '?action=item_delete&type=' + type, { id: it.id }).then(function (res) {
                if (res.json && res.json.ok) { m.close(); UI.toast('Deleted', 'ok'); self.load(); } else UI.toast(serverMsg(res), 'error');
              }, function () { UI.toast('You are offline.', 'error'); });
            });
          });
        }
      });
    },

    /* ---------------- enquiries ---------------- */
    drawEnquiries: function () {
      var self = this, body = $('#wbody', this.root);
      body.innerHTML = '<div class="row" style="margin-bottom:12px"><select id="estat" style="width:auto">' + UI.options([{ value: '', label: 'All enquiries' }, { value: 'new', label: 'New' }, { value: 'contacted', label: 'Contacted' }, { value: 'closed', label: 'Closed' }], this.enq.status) + '</select>' +
        '<span class="grow"></span><button class="btn" id="eexp">' + App.icon('download', 16) + ' Export CSV</button></div><div class="card" id="elist"><p class="muted" style="padding:16px">Loading…</p></div>' +
        '<p class="muted">Enquiries are kept here. They are not emailed, so check this page or turn on WhatsApp replies.</p>';
      $('#estat', body).addEventListener('change', function (e) { self.enq.status = e.target.value; self.loadEnq(); });
      $('#eexp', body).addEventListener('click', function () {
        UI.csv('enquiries-' + App.today() + '.csv', [['Received (UTC)', 'Name', 'Phone', 'Email', 'Interested in', 'Message', 'Status']].concat(self.enq.rows.map(function (r) { return [r.created_at, r.name, r.phone, r.email, r.business_type, r.message, r.status]; })));
      });
      this.loadEnq();
    },

    loadEnq: function () {
      var self = this;
      App.api(API + '?action=enquiries&status=' + encodeURIComponent(this.enq.status)).then(function (res) {
        var el = $('#elist', self.root); if (!el) return;
        if (!res.json || !res.json.ok) { el.innerHTML = '<div class="banner">' + esc(serverMsg(res)) + '</div>'; return; }
        self.enq.rows = res.json.rows; self.enq.total = res.json.total;
        App.state.newEnquiries = res.json.new_enquiries; App.emit('badge'); self.badge();
        if (!res.json.rows.length) { el.innerHTML = UI.empty('No enquiries yet', 'They appear here when visitors use the form on your website.'); return; }
        var cc = self.data ? self.data.settings.country_code : '233';
        el.innerHTML = res.json.rows.map(function (r) {
          var wa = waDigits(r.phone, cc);
          var greet = 'Hello ' + r.name + ', thank you for your enquiry about our system. How can we help?';
          return '<div class="enq' + (r.status === 'new' ? ' new' : '') + '" data-id="' + r.id + '"><div class="enq-h"><b>' + esc(r.name) + '</b> ' + (r.business_type ? UI.badge(r.business_type, 'brand') + ' ' : '') + '<span class="muted">' + esc(App.fmtDateTime ? App.fmtDateTime(r.created_at.replace(' ', 'T') + 'Z') : r.created_at) + '</span></div>' +
            (r.message ? '<p class="enq-m">' + esc(r.message) + '</p>' : '') +
            '<div class="row enq-a">' + (wa ? '<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(greet) + '">WhatsApp</a>' : '') +
            (r.phone ? '<a class="btn sm" href="tel:' + esc(r.phone.replace(/[^0-9+]/g, '')) + '">Call ' + esc(r.phone) + '</a>' : '') +
            (r.email ? '<a class="btn sm" href="mailto:' + esc(r.email) + '">' + esc(r.email) + '</a>' : '') +
            '<span class="grow"></span><select class="estat" style="width:auto">' + UI.options([{ value: 'new', label: 'New' }, { value: 'contacted', label: 'Contacted' }, { value: 'closed', label: 'Closed' }], r.status) + '</select>' +
            '<button class="icon-btn edel" title="Delete">' + App.icon('trash', 16) + '</button></div></div>';
        }).join('');
        el.querySelectorAll('.enq').forEach(function (row) {
          var id = +row.getAttribute('data-id');
          row.querySelector('.estat').addEventListener('change', function (e) {
            App.api(API + '?action=enquiry_status', { id: id, status: e.target.value }).then(function (r2) {
              if (r2.json && r2.json.ok) { App.state.newEnquiries = r2.json.new_enquiries; App.emit('badge'); self.badge(); self.loadEnq(); } else UI.toast(serverMsg(r2), 'error');
            }, function () { UI.toast('You are offline.', 'error'); });
          });
          row.querySelector('.edel').addEventListener('click', function () {
            UI.confirm('Delete this enquiry?', { danger: true, okText: 'Delete' }).then(function (ok) {
              if (!ok) return;
              App.api(API + '?action=enquiry_delete', { id: id }).then(function (r3) {
                if (r3.json && r3.json.ok) { App.state.newEnquiries = r3.json.new_enquiries; App.emit('badge'); self.loadEnq(); } else UI.toast(serverMsg(r3), 'error');
              }, function () { UI.toast('You are offline.', 'error'); });
            });
          });
        });
      }, function () { var el = $('#elist', self.root); if (el) el.innerHTML = '<div class="banner">Cannot reach the server.</div>'; });
    }
  };

  /** Keeps the "new enquiries" number in the menu fresh (administrators, while online). */
  var timer = null;
  App.pollEnquiries = function () {
    if (timer || !App.state.user || App.state.user.role !== 'admin') return;
    function tick() {
      if (!App.state.online || !App.state.user || App.state.authExpired || document.hidden) return;
      App.api(API + '?action=counts').then(function (res) {
        if (res.json && res.json.ok && res.json.new_enquiries !== App.state.newEnquiries) { App.state.newEnquiries = res.json.new_enquiries; App.emit('badge'); }
      }, function () { /* offline */ });
    }
    tick();
    timer = setInterval(tick, 120000);
  };
})();
