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

/* p2g: "View Design" lightbox for cart lines that carry a design preview */
(function () {
  'use strict';
  if (window.__p2gViewDesign) return; window.__p2gViewDesign = true;
  function close() { var o = document.querySelector('.p2g-vd'); if (o) o.remove(); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-p2g-viewdesign]');
    if (!b) { if (e.target.classList && e.target.classList.contains('p2g-vd')) close(); return; }
    e.preventDefault(); close();
    var o = document.createElement('div'); o.className = 'p2g-vd'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    var card = document.createElement('div'); card.className = 'p2g-vd__card';
    var x = document.createElement('button'); x.type = 'button'; x.className = 'p2g-vd__x'; x.setAttribute('aria-label', 'Close'); x.innerHTML = '&times;'; x.addEventListener('click', close);
    var img = document.createElement('img'); img.alt = 'Your design'; img.src = b.getAttribute('data-p2g-viewdesign');
    card.appendChild(x); card.appendChild(img);
    var p2 = b.getAttribute('data-p2g-preview2');
    if (p2) { var img2 = document.createElement('img'); img2.alt = 'Your design (back)'; img2.src = p2; card.appendChild(img2); }
    var print = b.getAttribute('data-p2g-print');
    if (print) { var a = document.createElement('a'); a.href = print; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open print file'; card.appendChild(a); }
    o.appendChild(card); document.body.appendChild(o);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
})();
