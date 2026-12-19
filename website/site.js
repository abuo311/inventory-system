(function () {
  'use strict';
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.shop'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('.panel'));

  function show(key, focus) {
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-shop') === key;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    panels.forEach(function (p) { p.hidden = p.id !== 'shop-' + key; });
  }

  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () {
      var key = t.getAttribute('data-shop');
      show(key);
      try { history.replaceState(null, '', '#shop-' + key); } catch (e) { /* file:// */ }
    });
    t.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      show(tabs[(i + d + tabs.length) % tabs.length].getAttribute('data-shop'), true);
    });
  });

  var m = /^#shop-(.+)$/.exec(location.hash);
  if (m && document.getElementById('shop-' + m[1])) show(m[1]);

  /* theme: same setting as the app, so the two always match on this device */
  var btn = document.getElementById('theme');
  function effective() {
    var t = null;
    try { t = localStorage.getItem('inv_theme'); } catch (e) { /* blocked */ }
    if (t === 'dark' || t === 'light') return t;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  var SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  function draw() {
    var dark = effective() === 'dark';
    btn.innerHTML = dark ? SUN : MOON;
    btn.title = btn.ariaLabel = dark ? 'Switch to light theme' : 'Switch to dark theme';
  }
  btn.addEventListener('click', function () {
    var next = effective() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('inv_theme', next); } catch (e) { /* blocked */ }
    document.documentElement.setAttribute('data-theme', next);
    draw();
  });
  draw();

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- hero slider ---------- */
  (function () {
    var root = document.getElementById('slider');
    if (!root) return;
    var slides = Array.prototype.slice.call(root.querySelectorAll('.slide'));
    var dots = Array.prototype.slice.call(root.querySelectorAll('.dots button'));
    var pauseBtn = document.getElementById('s-pause');
    if (slides.length < 2) return;
    var cur = 0, timer = null, userPaused = reduce, hover = false;
    function go(i) {
      i = (i + slides.length) % slides.length;
      slides[cur].classList.remove('is-active'); slides[cur].setAttribute('aria-hidden', 'true');
      cur = i;
      slides[cur].classList.add('is-active'); slides[cur].removeAttribute('aria-hidden');
      dots.forEach(function (d, k) { d.setAttribute('aria-selected', k === cur ? 'true' : 'false'); });
    }
    function stop() { clearInterval(timer); timer = null; }
    function start() { stop(); if (!userPaused && !hover && !document.hidden) timer = setInterval(function () { go(cur + 1); }, 6500); }
    function setPaused(p) {
      userPaused = p;
      if (pauseBtn) { pauseBtn.classList.toggle('paused', p); pauseBtn.setAttribute('aria-label', p ? 'Play the slideshow' : 'Pause the slideshow'); }
      start();
    }
    root.querySelectorAll('[data-dir]').forEach(function (b) { b.addEventListener('click', function () { go(cur + (+b.getAttribute('data-dir'))); start(); }); });
    dots.forEach(function (d) { d.addEventListener('click', function () { go(+d.getAttribute('data-go')); start(); }); });
    if (pauseBtn) pauseBtn.addEventListener('click', function () { setPaused(!userPaused); });
    root.addEventListener('mouseenter', function () { hover = true; stop(); });
    root.addEventListener('mouseleave', function () { hover = false; start(); });
    root.addEventListener('focusin', function () { hover = true; stop(); });
    root.addEventListener('focusout', function () { hover = false; start(); });
    document.addEventListener('visibilitychange', start);
    var x0 = null;
    root.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 45) { go(cur + (dx < 0 ? 1 : -1)); start(); }
    }, { passive: true });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { go(cur + 1); start(); } else if (e.key === 'ArrowLeft') { go(cur - 1); start(); }
    });
    setPaused(userPaused);
  })();

  /* ---------- reveal on scroll + count-up ---------- */
  (function () {
    var els = Array.prototype.slice.call(document.querySelectorAll('.rv'));
    function count(el) {
      var m = /^(\D*)(\d{1,6})(.*)$/.exec(el.textContent.trim());
      if (!m || reduce) return;
      var end = +m[2], t0 = null;
      function step(t) {
        if (t0 === null) t0 = t;
        var p = Math.min(1, (t - t0) / 1100), v = Math.round(end * (1 - Math.pow(1 - p, 3)));
        el.textContent = m[1] + v + m[3];
        if (p < 1) requestAnimationFrame(step);
      }
      el.textContent = m[1] + '0' + m[3];
      requestAnimationFrame(step);
    }
    if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        var n = en.target.querySelector('[data-count]');
        if (n) count(n);
        io.unobserve(en.target);
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (e) { io.observe(e); });
  })();

  /* ---------- gallery lightbox ---------- */
  (function () {
    var dlg = document.getElementById('lb');
    var links = Array.prototype.slice.call(document.querySelectorAll('.gal a'));
    if (!dlg || !links.length || typeof dlg.showModal !== 'function') return;
    var img = dlg.querySelector('img'), cap = dlg.querySelector('figcaption'), cur = 0;
    function show(i) {
      cur = (i + links.length) % links.length;
      img.src = links[cur].href;
      img.alt = links[cur].querySelector('img').alt;
      cap.textContent = links[cur].getAttribute('data-cap') || '';
    }
    links.forEach(function (a, i) { a.addEventListener('click', function (e) { e.preventDefault(); show(i); dlg.showModal(); }); });
    dlg.querySelector('.lb-x').addEventListener('click', function () { dlg.close(); });
    dlg.querySelector('.prev').addEventListener('click', function () { show(cur - 1); });
    dlg.querySelector('.next').addEventListener('click', function () { show(cur + 1); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') show(cur + 1); else if (e.key === 'ArrowLeft') show(cur - 1);
    });
  })();

  /* ---------- reviews carousel ---------- */
  (function () {
    var track = document.getElementById('rv-track');
    if (!track) return;
    var cards = track.children, hover = false;
    function step(d) {
      var w = cards[0].getBoundingClientRect().width + 18;
      var atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
      if (d > 0 && atEnd) track.scrollTo({ left: 0, behavior: reduce ? 'auto' : 'smooth' });
      else if (d < 0 && track.scrollLeft < 4) track.scrollTo({ left: track.scrollWidth, behavior: reduce ? 'auto' : 'smooth' });
      else track.scrollBy({ left: d * w, behavior: reduce ? 'auto' : 'smooth' });
    }
    document.querySelectorAll('[data-rv]').forEach(function (b) { b.addEventListener('click', function () { step(+b.getAttribute('data-rv')); }); });
    track.addEventListener('mouseenter', function () { hover = true; });
    track.addEventListener('mouseleave', function () { hover = false; });
    track.addEventListener('focusin', function () { hover = true; });
    track.addEventListener('focusout', function () { hover = false; });
    if (!reduce && cards.length > 1) setInterval(function () { if (!hover && !document.hidden) step(1); }, 6000);
  })();

  /* ---------- enquiry form ---------- */
  (function () {
    var form = document.getElementById('enq');
    if (!form) return;
    var msg = document.getElementById('enq-msg'), btn = form.querySelector('button[type=submit]');
    function say(t, cls) { msg.textContent = t; msg.className = 'form-msg ' + (cls || ''); }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var d = {};
      Array.prototype.forEach.call(form.elements, function (el) { if (el.name) d[el.name] = el.value.trim(); });
      if (!d.name) { say('Please enter your name.', 'err'); form.elements.name.focus(); return; }
      if (!d.phone && !d.email) { say('Please give a phone number or an email so we can reply.', 'err'); form.elements.phone.focus(); return; }
      btn.disabled = true; say('Sending…');
      fetch('../api/enquiry.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(d) })
        .then(function (r) { return r.json().catch(function () { return null; }); })
        .then(function (j) {
          btn.disabled = false;
          if (j && j.ok) {
            var S = window.SITE || {}, box = document.createElement('div');
            box.className = 'ok-box'; box.setAttribute('role', 'status');
            var h = document.createElement('h3'); h.textContent = 'Thank you, ' + d.name.split(' ')[0] + '.';
            var p = document.createElement('p'); p.textContent = 'We have your enquiry and will reply soon.';
            box.appendChild(h); box.appendChild(p);
            if (S.wa) {
              var a = document.createElement('a'); a.className = 'wa-btn'; a.target = '_blank'; a.rel = 'noopener';
              a.href = S.wa.split('?')[0] + '?text=' + encodeURIComponent('Hello, I just sent an enquiry on your website. My name is ' + d.name + '.');
              a.textContent = 'Want a faster reply? Message us on WhatsApp';
              box.appendChild(a);
            }
            form.replaceWith(box);
          } else {
            say((j && j.message) || 'Could not send. Please try again, or use WhatsApp.', 'err');
          }
        }, function () { btn.disabled = false; say('You seem to be offline. Please try again when you have internet.', 'err'); });
    });
  })();
})();
