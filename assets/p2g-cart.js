/* p2g-cart: upsell that copies the current design's line item properties onto the matching product. */
(function () {
  'use strict';
  if (window.__p2gCartLoaded) return;
  window.__p2gCartLoaded = true;
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-p2g-upsell]');
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    var label = btn.textContent;
    var root = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
    fetch(root + 'cart.js', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (cart) {
        var src = null;
        cart.items.forEach(function (it) {
          var p = it.properties || {};
          if (p._Preview || p['Top Headline']) src = it;
        });
        var body = { id: +btn.getAttribute('data-variant'), quantity: 1, properties: src ? src.properties : {} };
        var drawer = document.querySelector('cart-drawer');
        if (drawer && typeof drawer.getSectionsToRender === 'function') {
          body.sections = drawer.getSectionsToRender().map(function (s) { return s.id; }).join(',');
          body.sections_url = window.location.pathname;
        }
        return fetch(root + 'cart/add.js', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.status || res.errors) throw new Error(res.description || 'error');
        if (typeof publish === 'function' && window.PUB_SUB_EVENTS) publish(PUB_SUB_EVENTS.cartUpdate, { source: 'p2g-cart', cartData: res });
        else document.dispatchEvent(new CustomEvent('cart-drawer:refresh'));
        btn.textContent = btn.getAttribute('data-added') || label;
      })
      .catch(function () { btn.disabled = false; btn.textContent = label; });
  });
})();

/* p2g: "View your design" pop-up, for cart lines and the added-to-bag screen */
(function () {
  'use strict';
  if (window.__p2gViewDesign) return; window.__p2gViewDesign = true;
  var opener = null;
  function close() { var o = document.querySelector('.p2g-vd'); if (!o) return; o.remove(); if (opener && opener.isConnected) opener.focus(); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; if (tag === 'button') n.type = 'button'; return n; }
  function figure(src, label) {
    var f = el('figure', 'p2g-vd__fig'), pic = el('div', 'p2g-vd__pic'), img = el('img');
    img.alt = 'Your design, ' + label.toLowerCase(); img.src = src;
    pic.appendChild(img); f.appendChild(pic); f.appendChild(el('figcaption', '', label)); return f;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-p2g-viewdesign]');
    if (!b) { if (e.target.classList && e.target.classList.contains('p2g-vd')) close(); return; }
    e.preventDefault(); close(); opener = b;
    var o = el('div', 'p2g-vd'), card = el('div', 'p2g-vd__card'), head = el('div', 'p2g-vd__head'), x = el('button', 'p2g-vd__x', '\u00d7'), done = el('button', 'p2g-vd__close', 'Close');
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Your design');
    x.setAttribute('aria-label', 'Close'); x.addEventListener('click', close); done.addEventListener('click', close);
    head.appendChild(el('h2', '', 'Your design')); head.appendChild(x); card.appendChild(head);
    card.appendChild(figure(b.getAttribute('data-p2g-viewdesign'), 'Front'));
    var back = b.getAttribute('data-p2g-preview2');
    if (back) card.appendChild(figure(back, 'Back'));
    var foot = el('div', 'p2g-vd__foot'); foot.appendChild(done); card.appendChild(foot);
    o.appendChild(card); document.body.appendChild(o); x.focus();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
})();
