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
