/* p2g-product-page: gallery, variant picker, Customise link. IIFE, no deps. */
(function () {
  'use strict';
  function cssColor(name) {
    var n = String(name).toLowerCase().replace(/[^a-z ]/g, '').trim(), w = n.split(/\s+/);
    var c = [n.replace(/\s+/g, ''), w[0], w[w.length - 1]];
    for (var i = 0; i < c.length; i++) if (c[i] && window.CSS && CSS.supports('color', c[i])) return c[i];
    return '#d4d4d8';
  }
  function Page(root) {
    var self = this; this.root = root;
    this.data = JSON.parse(root.querySelector('[data-p2g-pp-data]').textContent);
    this.p = this.data.product; this.S = this.data.strings;
    this.map = {};
    String(this.data.colours || '').split(/\n+/).forEach(function (l) { var m = l.split(':'); if (m.length >= 2) self.map[m[0].trim().toLowerCase()] = m.slice(1).join(':').trim(); });
    this.sel = [];
    var cur = this.p.variants.filter(function (v) { return v.id === self.data.currentId; })[0] || this.p.variants[0];
    this.sel = [cur.option1, cur.option2, cur.option3].slice(0, this.p.options.length);
    this.fmt = new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency: this.data.currency });
    root.querySelectorAll('[data-sw]').forEach(function (el) { var n = el.getAttribute('data-sw'); el.style.setProperty('--sw', self.map[n.toLowerCase()] || cssColor(n)); });
    this.bind(); this.sync(false); this.assure(); this.gift();
    if (/[?&]customise=1/.test(location.search)) {
      var tries = 0, t = setInterval(function () { if (self.openCustomiser() || ++tries > 40) clearInterval(t); }, 150);
    }
  }
  Page.prototype.variant = function () {
    var s = this.sel;
    return this.p.variants.filter(function (v) { return [v.option1, v.option2, v.option3].slice(0, s.length).every(function (x, i) { return x === s[i]; }); })[0];
  };
  Page.prototype.money = function (c) { return this.fmt.format(c / 100); };
  Page.prototype.showSlide = function (id) {
    var r = this.root, found = false;
    r.querySelectorAll('[data-p2g-slide]').forEach(function (s) { var on = s.getAttribute('data-p2g-slide') === String(id); if (on) found = true; s.classList.toggle('is-active', on); });
    if (!found) return;
    r.querySelectorAll('[data-p2g-thumb]').forEach(function (t) { t.classList.toggle('is-active', t.getAttribute('data-p2g-thumb') === String(id)); });
  };
  Page.prototype.step = function (d) {
    var slides = [].slice.call(this.root.querySelectorAll('[data-p2g-slide]')), i = 0;
    slides.forEach(function (s, k) { if (s.classList.contains('is-active')) i = k; });
    this.showSlide(slides[(i + d + slides.length) % slides.length].getAttribute('data-p2g-slide'));
  };
  Page.prototype.sync = function (fromUser) {
    var self = this, v = this.variant(), r = this.root;
    r.querySelectorAll('[data-p2g-option]').forEach(function (f) {
      var idx = +f.getAttribute('data-p2g-option');
      f.querySelector('[data-p2g-optval]').textContent = self.sel[idx];
      f.querySelectorAll('.p2g-pp__choice').forEach(function (b) {
        var val = b.getAttribute('data-value'), on = val === self.sel[idx];
        b.classList.toggle('is-active', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
        var test = self.sel.slice(); test[idx] = val;
        var ok = self.p.variants.some(function (x) { return x.available && [x.option1, x.option2, x.option3].slice(0, test.length).every(function (o, i) { return o === test[i]; }); });
        b.classList.toggle('is-unavailable', !ok);
      });
    });
    var price = r.querySelector('[data-p2g-price]'), was = r.querySelector('[data-p2g-compare]'), badge = r.querySelector('[data-p2g-savebadge]');
    var add = r.querySelector('[data-p2g-add]'), cust = r.querySelector('[data-p2g-customise]');
    if (!v) { price.textContent = this.S.soldOut; if (add) add.disabled = true; return; }
    price.textContent = this.money(v.price);
    var onSale = v.compare_at_price && v.compare_at_price > v.price;
    was.hidden = badge.hidden = !onSale;
    if (onSale) { was.textContent = this.money(v.compare_at_price); badge.textContent = this.S.save.replace('{percent}', Math.round((1 - v.price / v.compare_at_price) * 100)); }
    if (add) add.disabled = !v.available;
    cust.setAttribute('href', location.pathname + '?customise=1&variant=' + v.id);
    if (v.featured_media && v.featured_media.id) this.showSlide(v.featured_media.id);
    if (fromUser && window.history && history.replaceState) { var u = new URL(location.href); u.searchParams.set('variant', v.id); history.replaceState(null, '', u); }
  };
  Page.prototype.add = function (btn) {
    var v = this.variant(), self = this, msg = this.root.querySelector('[data-p2g-msg]'), label = btn.querySelector('[data-p2g-add-label]'), old = label.textContent;
    if (!v || !v.available) return;
    btn.disabled = true; label.textContent = this.S.adding;
    var fd = new FormData(); fd.append('id', v.id); fd.append('quantity', 1);
    var gm = this.giftValue && this.giftValue(); if (gm) fd.append('properties[Gift message]', gm);
    var drawer = document.querySelector('cart-drawer');
    if (drawer && typeof drawer.getSectionsToRender === 'function') {
      fd.append('sections', drawer.getSectionsToRender().map(function (s) { return s.id; }).join(','));
      fd.append('sections_url', window.location.pathname);
    }
    fetch(this.data.addUrl, { method: 'POST', body: fd, headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.status || res.errors) throw new Error(res.description || res.message || 'Error');
        msg.classList.remove('is-error'); msg.textContent = self.S.added; msg.hidden = false;
        if (typeof publish === 'function' && window.PUB_SUB_EVENTS) publish(PUB_SUB_EVENTS.cartUpdate, { source: 'p2g-product-page', productVariantId: v.id, cartData: res });
      })
      .catch(function (e) { msg.classList.add('is-error'); msg.textContent = e.message; msg.hidden = false; })
      .then(function () { btn.disabled = false; label.textContent = old; });
  };
  /* dispatch date from today, skipping weekends; link back to a design saved on this device */
  Page.prototype.assure = function () {
    var self = this, r = this.root, d = r.querySelector('[data-p2g-dispatch]');
    if (d) {
      var n = Math.max(1, parseInt(d.getAttribute('data-days'), 10) || 2), t = new Date(), tpl = d.getAttribute('data-tpl') || '';
      while (n > 0) { t.setDate(t.getDate() + 1); if (t.getDay() !== 0 && t.getDay() !== 6) n--; }
      if (tpl.indexOf('{date}') > -1) d.querySelector('span').textContent = tpl.replace('{date}', t.toLocaleDateString(document.documentElement.lang || undefined, { weekday: 'short', day: 'numeric', month: 'short' }));
    }
    var b = r.querySelector('[data-p2g-resume]'), m = null;
    try { m = JSON.parse(localStorage.getItem('p2g_draft') || 'null'); } catch (e) {}
    if (b && m && m.t && Date.now() - m.t < 30 * 864e5) {
      b.hidden = false;
      b.addEventListener('click', function () { try { sessionStorage.setItem('p2g_resume', '1'); } catch (e) {} if (!self.openCustomiser()) location.href = location.pathname + '?customise=1'; });
    }
  };
  /* gift message: sent with the plain-buy button and handed to the customiser */
  Page.prototype.gift = function () {
    var r = this.root, c = r.querySelector('[data-p2g-giftchk]'), t = r.querySelector('[data-p2g-gifttext]');
    if (!c || !t) return;
    function sync() { r.querySelector('[data-p2g-giftbox]').hidden = !c.checked; r.querySelector('[data-p2g-giftcount]').textContent = t.value.length; try { sessionStorage.setItem('p2g_gift', c.checked ? t.value : ''); } catch (e) {} }
    c.addEventListener('change', function () { sync(); if (c.checked) t.focus(); }); t.addEventListener('input', sync);
    var g = ''; try { g = sessionStorage.getItem('p2g_gift') || ''; } catch (e) {}
    if (g) { t.value = g; c.checked = true; sync(); }
    this.giftValue = function () { return c.checked ? t.value.trim().slice(0, 200) : ''; };
  };
  Page.prototype.openCustomiser = function () {
    var v = this.variant() || this.p.variants[0];
    if (!window.p2gCustomiser) return false;
    window.p2gCustomiser.open(this.p.handle, v.id); return true;
  };
  Page.prototype.bind = function () {
    var self = this, r = this.root;
    r.addEventListener('click', function (e) {
      var t = e.target.closest('button, a'); if (!t) return;
      var th = t.getAttribute('data-p2g-thumb'); if (th) return self.showSlide(th);
      var ar = t.getAttribute('data-p2g-arrow'); if (ar) return self.step(+ar);
      if (t.hasAttribute('data-p2g-add')) return self.add(t);
      if (t.hasAttribute('data-p2g-customise')) { if (self.openCustomiser()) e.preventDefault(); return; }
      var open = t.getAttribute('data-p2g-open');
      if (open) { var m = r.querySelector('[data-p2g-modal="' + open + '"]'); if (m) { m.hidden = false; m.querySelector('button').focus(); } return; }
      if (t.hasAttribute('data-p2g-close')) { t.closest('[data-p2g-modal]').hidden = true; return; }
      var ch = t.closest('.p2g-pp__choice');
      if (ch) { var f = ch.closest('[data-p2g-option]'); self.sel[+f.getAttribute('data-p2g-option')] = ch.getAttribute('data-value'); self.sync(true); }
    });
    r.addEventListener('keydown', function (e) { if (e.key === 'Escape') r.querySelectorAll('[data-p2g-modal]').forEach(function (m) { m.hidden = true; }); });
    r.querySelectorAll('[data-p2g-modal]').forEach(function (m) { m.addEventListener('click', function (e) { if (e.target === m) m.hidden = true; }); });
  };
  function init() { document.querySelectorAll('[data-p2g-pp]').forEach(function (el) { if (!el.__p2g) el.__p2g = new Page(el); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  document.addEventListener('shopify:section:load', init);
})();
