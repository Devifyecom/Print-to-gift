/* PrintToGift cart integration: prepares production files, then adds every gift to the
   Shopify cart as its own line item through the Ajax Cart API. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});

  function say(cb, msg) { if (cb) cb(msg); }

  /** POST line items to the Ajax Cart API and refresh this theme's cart drawer. */
  async function post(items, progress) {
    say(progress, 'Adding to your bag…');
    const drawer = document.querySelector('cart-drawer');
    const body = { items };
    if (drawer && typeof drawer.getSectionsToRender === 'function') {
      body.sections = drawer.getSectionsToRender().map((s) => s.id);
      body.sections_url = window.location.pathname;
    }
    const res = await fetch(PTG.catalog.routes.cartAdd + '.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.description || data.message || 'Shopify could not add this to your bag (' + res.status + ').');

    if (typeof publish === 'function' && window.PUB_SUB_EVENTS) {
      publish(PUB_SUB_EVENTS.cartUpdate, { source: 'ptg-product', productVariantId: items[0].id, cartData: data });
    } else {
      document.dispatchEvent(new CustomEvent('cart-drawer:refresh'));
    }
    return data;
  }

  /**
   * One design, several colour / size lines (lines: [{ id, qty, color, size }]); bundle savings count all units together.
   * Photos are saved once, a print file is made for each print shape ordered, and a cart picture for each colour.
   */
  async function addDesign(o, lines, progress) {
    const total = lines.reduce((a, l) => a + l.qty, 0), pct = PTG.tierPct(total), saved = PTG.uploader.configured();
    const photos = {}, prints = {}, previews = {};
    if (saved) {
      const imgs = o.layers.filter((l) => l.k === 'img');
      for (let i = 0; i < imgs.length; i++) {
        const l = imgs[i];
        if (!l.remoteUrl) { say(progress, 'Saving photo ' + (i + 1) + '…'); l.remoteUrl = await PTG.uploader.upload(l.file, 'photo', o.id, l.name); }
        photos['_photo_' + (i + 1)] = l.remoteUrl;
      }
    }
    const items = [];
    for (const line of lines) {
      let hidden;
      if (!saved) hidden = { _storage: 'NONE (test mode - no print files)' };
      else {
        const shape = o.aspectFor(line.size).toFixed(3), look = shape + '|' + line.color;
        if (!prints[shape]) {
          say(progress, 'Creating your print file…');
          const prod = await PTG.render.production(o.design(line.color, line.size));
          const art = await PTG.uploader.upload(prod.blob, 'artwork', o.id, 'artwork-' + o.kind + '-' + prod.width + 'x' + prod.height + '.png');
          const config = await PTG.uploader.upload(new Blob([JSON.stringify(o.config(line, lines))], { type: 'application/json' }), 'config', o.id, 'design-' + o.kind + '-' + shape + '.json');
          prints[shape] = { art, config, px: prod.width + 'x' + prod.height };
        }
        if (!previews[look]) {
          say(progress, 'Making your cart picture…');
          previews[look] = await PTG.uploader.upload(await PTG.render.thumbnail(o.design(line.color, line.size), 600), 'preview', o.id, 'preview-' + o.kind + '.jpg');
        }
        const print = prints[shape];
        // the cart shows _Preview with "View your design". Keys starting with _ are hidden at checkout and from the customer, but stay on the order in admin
        hidden = Object.assign({}, photos, { _artwork: print.art, _artwork_px: print.px, _config: print.config, _adjust: '[]', _Preview: previews[look], '_Print file': print.art });
      }
      items.push({ id: line.id, quantity: line.qty, properties: Object.assign({}, o.extraProps, hidden, { _design_id: o.id, _bundle: total + '-pack-' + pct + 'pct' }) });
    }
    return post(items, progress);
  }

  PTG.cart = { addDesign };
})();
