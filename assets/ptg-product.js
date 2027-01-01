/* PrintToGift product page controller. The page holds the choices (product, gift moment, colour, size, how many); Customise
   opens the design studio (assets/ptg-freeform.js) over it. This file keeps those choices, saves the design on the device, and runs the sizes step before the bag. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const root = document.querySelector('[data-ptg-pdp]');
  if (!root) return;

  const $ = (s, r) => (r || root).querySelector(s);
  const $$ = (s, r) => Array.from((r || root).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let PAGE;
  try { PAGE = JSON.parse($('[data-pdp-data]').textContent); } catch (e) { console.error('PTG pdp: bad product data', e); return; }

  let PRODUCTS = {}, KINDS = [], S = null, studio = null, gal = 0, momentSeq = 0;
  const D = { layers: [], bg: 0, aspect: 0.885, inset: 0, fade: true, sampleBg: true }; // changed in place: the studio holds on to this object
  const BUNDLES = [[1, 'Single Item'], [2, 'Matching Pair'], [4, 'Matching Set']];
  const NAMES = { tee: 'T-shirt', hoodie: 'Hoodie', blanket: 'Blanket', frame: 'Wall art', towel: 'Towel' };

  /* ---------- products: from the store catalog (theme settings), falling back to this page's own product ---------- */
  function buildProducts() {
    const out = {};
    const cat = (PTG.catalog && PTG.catalog.products) || {};
    ['tee', 'hoodie', 'blanket', 'frame', 'towel'].forEach((k) => { if (cat[k]) out[k] = cat[k]; });
    if (!Object.keys(out).some((k) => out[k].handle === PAGE.handle)) {
      const name = (PAGE.title + ' ' + PAGE.handle).toLowerCase();
      const k = /hoodie|sweat/.test(name) ? 'hoodie' : /blanket/.test(name) ? 'blanket' : /towel/.test(name) ? 'towel' : /frame|wall art|canvas/.test(name) ? 'frame' : 'tee';
      out[k] = { id: PAGE.id, handle: PAGE.handle, title: PAGE.title, options: PAGE.options, images: PAGE.images || [], variants: PAGE.variants };
    }
    return out;
  }
  const optName = (o) => String(typeof o === 'string' ? o : o.name);
  const idx = (p, re) => (p.options || []).findIndex((o) => re.test(optName(o).toLowerCase()));
  const colorIdx = (p) => idx(p, /colou?r|fabric/), sizeIdx = (p) => idx(p, /size/);
  const extraIdx = (p) => (p.options || []).map((o, i) => i).filter((i) => i !== colorIdx(p) && i !== sizeIdx(p) && optName(p.options[i]) !== 'Title'); // e.g. wall art depth
  const uniq = (p, i) => (i < 0 ? [] : Array.from(new Set(p.variants.map((v) => v.options[i]))));
  const sizesOf = (p) => uniq(p, sizeIdx(p));
  const colorsOf = (p) => uniq(p, colorIdx(p)).filter((c) => p.variants.some((v) => v.available && v.options[colorIdx(p)] === c)); // sold-out colours are hidden
  function match(p, color, size, extras) {
    const ci = colorIdx(p), si = sizeIdx(p);
    return p.variants.filter((v) => (ci < 0 || color == null || v.options[ci] === color) && (si < 0 || size == null || v.options[si] === size) && Object.keys(extras || {}).every((i) => v.options[i] === extras[i]));
  }
  const defColor = (p) => { const cs = colorsOf(p); return cs.find((c) => /^black$/i.test(c)) || cs[0] || null; };

  const prod = () => PRODUCTS[S.kind];
  const variant = () => { const p = prod(); let l = match(p, S.color, S.size); if (!l.length) l = match(p, S.color, null); if (!l.length) l = p.variants; return l.find((v) => v.available) || l[0]; };
  const sizeLabel = () => S.size || variant().title;
  const shapeNow = () => PTG.render.shapeFor(S.kind, sizeLabel());
  const fromPrice = () => { const l = prod().variants.filter((v) => v.available); return Math.min.apply(null, (l.length ? l : prod().variants).map((v) => v.price)); };
  const priceLabel = () => { const all = new Set(prod().variants.map((v) => v.price)); return (all.size > 1 ? 'From ' : '') + PTG.money(fromPrice()); };

  /** Choose product / colour / size, keeping the colour by name when the new product has it. */
  function setProduct(kind, color) {
    S.kind = kind; if (color) S.wanted = color; // remembered across products that don't offer it
    const p = prod(), colors = colorsOf(p);
    S.color = colors.includes(color) ? color : defColor(p);
    const sizes = sizesOf(p), ok = (z) => match(p, S.color, z).some((v) => v.available);
    if (!sizes.includes(S.size) || !ok(S.size)) S.size = (sizes.includes('L') && ok('L') ? 'L' : sizes.find(ok)) || sizes[0] || null;
  }

  /* ---------- the design is saved on this device, so Back, Close and refresh never lose it ---------- */
  const DB = 'ptg-studio', STORE = 'design', MAX_AGE = 30 * 864e5;
  let dbp = null, saveTimer = 0;
  function db() {
    if (!dbp) dbp = new Promise((res) => {
      try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null); }
      catch (e) { res(null); }
    });
    return dbp;
  }
  async function readSaved() {
    const d = await db(); if (!d) return null;
    return new Promise((res) => { try { const r = d.transaction(STORE).objectStore(STORE).get('current'); r.onsuccess = () => res(r.result && r.result.v === 1 && Date.now() - r.result.ts < MAX_AGE ? r.result : null); r.onerror = () => res(null); } catch (e) { res(null); } });
  }
  async function writeSaved() {
    clearTimeout(saveTimer); saveTimer = 0;
    const d = await db(); if (!d || !S) return;
    const layers = D.layers.map((l) => { const c = Object.assign({}, l); delete c.img; delete c.objectUrl; delete c.busy; return c; });
    try { d.transaction(STORE, 'readwrite').objectStore(STORE).put({ v: 1, ts: Date.now(), page: PAGE.handle, kind: S.kind, color: S.color, wanted: S.wanted, size: S.size, occasion: S.occasion, id: S.id, bg: D.bg, aspect: D.aspect, inset: D.inset, fade: D.fade, sampleBg: D.sampleBg, layers }, 'current'); }
    catch (e) { console.warn('PTG: could not save the design', e); }
  }
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(writeSaved, 400); };
  window.addEventListener('pagehide', () => { if (saveTimer) writeSaved(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) writeSaved(); });

  const fileImage = (file) => new Promise((res) => { const url = URL.createObjectURL(file), img = new Image(); img.onload = () => res({ img, objectUrl: url }); img.onerror = () => { URL.revokeObjectURL(url); res(null); }; img.src = url; });
  async function restore(saved) {
    const layers = [];
    // sample pictures are not stored: rebuild the moment's sample and take the pieces from it
    let sample = null;
    if (saved.layers.some((l) => l.sample && l.k === 'img')) { sample = { layers: [], bg: 0, aspect: saved.aspect, sampleBg: false }; await PTG.studio.loadSample(sample, saved.occasion); }
    for (const l of saved.layers) {
      if (l.k === 'text') { layers.push(Object.assign({}, l)); continue; }
      if (l.sample) { const s = sample.layers.find((x) => x.k === 'img' && x.slot === l.slot); if (s) layers.push(Object.assign({}, l, { img: s.img, objectUrl: s.img.src })); continue; }
      const got = l.file && (await fileImage(l.file));
      if (got) layers.push(Object.assign({}, l, got, { busy: false }));
    }
    Object.assign(D, { layers, bg: saved.bg, aspect: saved.aspect, inset: saved.inset || 0, fade: saved.fade !== false, sampleBg: saved.sampleBg });
    if (D.bg) await PTG.render.bgReady({ bg: D.bg });
  }
  async function freshDesign() {
    Object.assign(D, { layers: [], bg: 0, fade: true, sampleBg: true }, shapeNow());
    await PTG.studio.loadSample(D, S.occasion); // D is empty: builds the sample, but keeps anything added while it loads
  }

  /* ---------- Back button: each screen the customer opens can be closed with Back ---------- */
  const stack = [];
  function layer(close) {
    const entry = { close };
    stack.push(entry); history.pushState({ ptg: stack.length }, '');
    return () => { if (stack[stack.length - 1] === entry) history.back(); };
  }
  window.addEventListener('popstate', () => { const e = stack.pop(); if (e) e.close(); });
  if (history.state && history.state.ptg) history.replaceState(null, ''); // left over from before a refresh

  /* ---------- the studio ---------- */
  let dismissStudio = null, loading = true, loadError = '';
  const autoCut = () => !(PTG.catalog.storage && PTG.catalog.storage.removeBgAuto === false);
  async function cutBlob(blob) {
    const url = (PTG.catalog.storage && PTG.catalog.storage.removeBgEndpoint) || '';
    if (url) {
      try {
        const fd = new FormData(); fd.append('file', blob, 'photo.png');
        const res = await fetch(url, { method: 'POST', body: fd });
        if (res.ok) { const out = await res.blob(); if (/^image\/png/.test(out.type)) return out; }
      } catch (e) { /* fall back to the in-browser remover */ }
    }
    return PTG.cutout(blob);
  }
  const host = {
    get D() { return D; },
    view: () => ({ kind: S.kind, sizeLabel: sizeLabel(), occasion: S.occasion, glow: PTG.glow(PTG.occasion(S.occasion).glow).hex, colorName: S.color, colorHex: PTG.colorHex(S.color), price: priceLabel(), livePrice: PTG.money(variant().price), ...shapeNow() }),
    products: () => KINDS.map((k) => ({ id: k, name: NAMES[k] })),
    setKind(k) { if (!PRODUCTS[k] || k === S.kind) return; setProduct(k, S.wanted); save(); if (studio) studio.refresh(); renderPage(); },
    async setMoment(id) {
      const next = Object.assign({}, D, { layers: D.layers.map((l) => Object.assign({}, l)) });
      const n = ++momentSeq;
      await PTG.studio.loadSample(next, id); // only swapped in if the sample loaded
      if (n !== momentSeq) return; // a later choice won
      Object.assign(D, next); S.occasion = id; save(); renderPage();
    },
    async sample() { await freshDesign(); save(); },
    colors: () => colorsOf(prod()),
    setColor(c) { S.color = c; setProduct(S.kind, c); save(); if (studio) studio.refresh(); renderPage(); },
    changed: save,
    auto: autoCut,
    cut: cutBlob,
    layer,
    gallery: () => PTG.gallery.open({ kind: S.kind, colorName: S.color, design: toDesign(S.color, sizeLabel()), layer }),
    bag: () => startOrder(),
    close: () => { if (dismissStudio) dismissStudio(); else closeStudio(); },
  };
  function closeStudio() { dismissStudio = null; if (!studio) return; studio.destroy(); studio = null; writeSaved(); renderPage(); window.scrollTo(0, 0); }
  /** Opened with the Customise button; Back closes it again and returns to the product page. */
  function openStudio() {
    if (studio || loading) return;
    studio = PTG.studio.open(host);
    dismissStudio = layer(closeStudio);
    if (loadError) studio.say(loadError);
  }

  /* ---------- the page under the studio ---------- */
  function renderPage() {
    const p = prod();
    $('[data-pdp-title]').textContent = p.title;
    renderProducts(); renderMoments(); renderColors(); renderSizes(); renderBundles(); renderTotal();
    $$('[data-pdp-desc]').forEach((el) => { el.hidden = el.dataset.pdpDesc !== S.kind; });
    $$('[data-pdp-guide]').forEach((el) => { el.hidden = el.dataset.pdpGuide !== S.kind; });
    renderGallery();
    drawDesign();
  }
  function drawDesign() {
    const cv = $('[data-pdp-canvas]'); if (!cv || studio || !D.layers.length) return;
    try { PTG.render.preview(cv, toDesign(S.color, sizeLabel()), 'full'); drawMini(); } catch (e) { console.error('PTG preview failed', e); }
  }
  /** Phones: a small floating copy of the preview while the main one is scrolled away, so each choice stays visible. */
  function drawMini() {
    const mini = $('[data-pdp-mini]'), cv = $('[data-pdp-canvas]'); if (!mini || mini.hidden || !cv) return;
    const small = $('[data-pdp-minicanvas]'), c = small.getContext('2d');
    c.clearRect(0, 0, small.width, small.height); c.drawImage(cv, 0, 0, small.width, small.height);
  }

  /* ---------- the choices on the page: product, moment, colour, size, how many ---------- */
  function renderProducts() {
    $('[data-pdp-prodstep]').hidden = KINDS.length < 2;
    $('[data-pdp-products]').innerHTML = KINDS.map((k) => {
      const p = PRODUCTS[k], on = k === S.kind, live = p.variants.filter((v) => v.available);
      const from = Math.min.apply(null, (live.length ? live : p.variants).map((v) => v.price));
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__prod' + (on ? ' is-on' : '') + '" data-kind="' + k + '"><span class="ptg-pthumb" aria-hidden="true"></span><span><b>' + esc(p.title.replace(/^Custom\s+/i, '')) + '</b><small>From ' + PTG.money(from) + '</small></span></button>';
    }).join('');
    const src = ((PTG.catalog.assets || {}).momentPhotos || {})[S.occasion]; // each card shows the chosen moment
    if (src) $$('.ptg-pthumb').forEach((el) => { const im = new Image(); im.src = src; im.alt = ''; el.replaceChildren(im); });
  }
  function renderMoments() {
    const box = $('[data-pdp-moments]');
    if (!box.children.length) {
      box.innerHTML = PTG.OCCASIONS.map((o, i) => '<button type="button" class="ptg-pdp__moment" data-moment="' + o.id + '"><span class="ptg-mthumb" data-mthumb="' + o.id + '"></span><span class="ptg-mname">' + (i + 1) + '. ' + esc(o.name) + '</span></button>').join('');
      PTG.render.fillMomentThumbs(box, 1);
    }
    $$('[data-moment]').forEach((b) => { const on = b.dataset.moment === S.occasion; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
  }
  function renderColors() {
    const colors = colorsOf(prod());
    $('[data-pdp-colorstep]').hidden = !colors.length;
    $('[data-pdp-colorname]').textContent = S.color || '';
    $('[data-pdp-swatches]').innerHTML = colors.map((c) => '<button type="button" role="radio" aria-checked="' + (c === S.color) + '" aria-label="' + esc(c) + '" title="' + esc(c) + '" class="ptg-pdp__sw' + (c === S.color ? ' is-on' : '') + '" style="--sw:' + PTG.colorHex(c) + '" data-color="' + esc(c) + '"></button>').join('');
  }
  function renderSizes() {
    const p = prod(), sizes = sizesOf(p);
    $('[data-pdp-sizestep]').hidden = !sizes.length;
    $('[data-pdp-sizes]').innerHTML = sizes.map((z) => {
      const ok = match(p, S.color, z).some((v) => v.available), on = z === S.size;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__size' + (on ? ' is-on' : '') + '" data-size="' + esc(z) + '"' + (ok ? '' : ' disabled title="Sold out"') + '>' + esc(String(z).replace(/\s*\((horizontal|vertical)\)/i, '')) + '</button>';
    }).join('');
  }
  function renderBundles() {
    const deals = BUNDLES.some(([n]) => PTG.tierPct(n));
    $('[data-pdp-bundlehead]').textContent = deals ? 'Gift More and Save' : 'How many gifts?';
    $('[data-pdp-bundles]').innerHTML = BUNDLES.map(([n, label]) => {
      const pct = PTG.tierPct(n), on = n === S.bundle;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__bundle' + (on ? ' is-on' : '') + '" data-bundle="' + n + '">' + (pct ? '<span class="ptg-pdp__off">' + pct + '% OFF</span>' : '') + '<b>' + n + ' Gift' + (n > 1 ? 's' : '') + '</b><small>' + label + '</small></button>';
    }).join('');
  }
  function renderTotal() {
    const t = PTG.pricing(Array.from({ length: S.bundle }, () => variant().price));
    $('[data-pdp-price]').textContent = PTG.money(t.total) + ' ' + (PTG.catalog.currency || 'AUD');
    const was = $('[data-pdp-compare]'), save = $('[data-pdp-save]');
    was.hidden = save.hidden = !t.discount;
    if (t.discount) { was.textContent = PTG.money(t.subtotal); save.textContent = 'You save ' + PTG.money(t.discount) + ' (' + t.pct + '% off)'; }
    $('[data-pdp-ship]').textContent = !PTG.catalog.rules.freeShipThreshold ? 'Shipping added at checkout' : t.freeShip ? '✓ Free standard shipping' : 'Add ' + PTG.money(t.shipGap) + ' for free standard shipping';
    $('[data-pdp-sticky-total]').textContent = PTG.money(t.total);
  }
  async function pickMoment(id) {
    const err = $('[data-pdp-error]'); err.hidden = true;
    S.occasion = id; renderMoments(); // show the choice at once; the sample follows
    try { await host.setMoment(id); }
    catch (e) { console.error('PTG: could not load the moment', e); err.textContent = e.message || 'That sample could not load. Please try again.'; err.hidden = false; }
  }
  function renderGallery() {
    const wrap = $('[data-pdp-gallery]'), p = prod(), v = variant();
    const imgs = (p.images || []).slice();
    if (v && v.image) { const i = imgs.indexOf(v.image); if (i > 0) imgs.splice(i, 1); if (i !== 0) imgs.unshift(v.image); }
    if (!imgs.length) { wrap.innerHTML = ''; wrap.hidden = true; return; }
    wrap.hidden = false; gal = Math.min(gal, imgs.length - 1);
    wrap.innerHTML = '<img class="ptg-pdp__galmain" src="' + esc(imgs[gal]) + '" alt="' + esc(p.title) + ' photo ' + (gal + 1) + '" width="900" height="900" loading="lazy">' +
      '<div class="ptg-pdp__thumbs" role="group" aria-label="Product photos">' + imgs.map((u, i) =>
        '<button type="button" data-gal="' + i + '" class="' + (i === gal ? 'is-on' : '') + '" aria-label="Show photo ' + (i + 1) + '"><img src="' + esc(u.replace('width=900', 'width=160')) + '" alt="" width="64" height="64" loading="lazy"></button>').join('') + '</div>';
  }

  /* ---------- what the cart needs: the same layers, shaped for one product colour and size ---------- */
  function toDesign(color, size, kind = S.kind) {
    return { kind, sizeLabel: size, occasion: S.occasion, glow: PTG.glow(PTG.occasion(S.occasion).glow).hex, bg: D.bg, colorHex: PTG.colorHex(color), free: { fade: D.fade !== false, layers: PTG.render.refit(D.layers, D, PTG.render.shapeFor(kind, size)) } };
  }
  function order(lines, kind = S.kind) {
    return {
      id: S.id,
      kind,
      layers: D.layers,
      extraProps: Object.assign({ Design: 'Customised by the customer' }, D.bg ? { Background: 'Background ' + D.bg } : {}),
      aspectFor: (size) => PTG.render.aspectFor(kind, size),
      design: (color, size) => toDesign(color, size, kind),
      config(line, all) {
        const d = toDesign(line.color, line.size, kind);
        return { version: 2, mode: 'free', designId: S.id, product: { handle: PRODUCTS[kind].handle, variantId: line.id, color: line.color, size: line.size }, lines: all.map((l) => ({ variantId: l.id, color: l.color, size: l.size, qty: l.qty })),
          background: D.bg || null, softFade: D.fade !== false, printAspect: PTG.render.aspectFor(kind, line.size), createdAt: new Date().toISOString(), photos: [],
          layers: d.free.layers.map((l) => (l.k === 'text' ? { type: 'text', text: l.text, x: l.x, y: l.y, size: l.size, rot: l.rot || 0, color: l.color, font: l.font, outline: !!l.outline } : { type: 'image', url: l.remoteUrl, name: l.name, x: l.x, y: l.y, w: l.w, fit: l.fit || null, rot: l.rot || 0, flip: !!l.flip })) };
      },
    };
  }

  /* ---------- after the bag: the same design on the other products ---------- */
  function offerItem(kind) {
    const p = PRODUCTS[kind], ci = colorIdx(p), si = sizeIdx(p), options = [], start = {};
    if (ci >= 0) { const colors = colorsOf(p); options.push({ key: 'color', label: 'Colour', values: colors }); start.color = colors.includes(S.wanted || S.color) ? (S.wanted || S.color) : colors.includes(S.color) ? S.color : defColor(p); }
    if (si >= 0) { const sizes = sizesOf(p); options.push({ key: 'size', label: 'Size', values: sizes, ask: sizes.length > 1 }); if (sizes.length === 1) start.size = sizes[0]; }
    extraIdx(p).forEach((i) => { const values = uniq(p, i); options.push({ key: 'o' + i, label: optName(p.options[i]), values }); start['o' + i] = values[0]; });
    return { kind, name: NAMES[kind], options, start };
  }
  function offerLine(kind, pick) {
    const p = PRODUCTS[kind], extras = {}; extraIdx(p).forEach((i) => { extras[i] = pick['o' + i]; });
    const list = match(p, pick.color || null, pick.size || null, extras), v = list.find((x) => x.available) || list[0];
    if (!v) return null;
    return { v, id: v.id, qty: 1, color: pick.color || null, size: pick.size || (sizesOf(p).includes('L') ? 'L' : sizesOf(p)[0]) || v.title };
  }
  function offerPreview(kind, pick) {
    const line = offerLine(kind, pick), cv = document.createElement('canvas'); cv.width = 260; cv.height = 293;
    PTG.render.preview(cv, toDesign(line.color, line.size, kind), 'full');
    return cv;
  }
  function showOffer(box) {
    const first = S.kind, others = KINDS.filter((k) => k !== first && k !== 'towel' && PRODUCTS[k].variants.some((v) => v.available));
    const wanted = first === 'tee' ? others : others.filter((k) => k !== 'tee').concat(others.filter((k) => k === 'tee'));
    if (!wanted.length) return;
    PTG.offer.render(box, {
      first,
      items: wanted.map(offerItem),
      variant: (kind, pick) => { const l = offerLine(kind, pick); return l && l.v; },
      from: (kind) => { const l = PRODUCTS[kind].variants.filter((v) => v.available); return l.length ? Math.min.apply(null, l.map((v) => v.price)) : null; },
      preview: offerPreview,
      soft: (kind, pick) => { const l = offerLine(kind, pick); return !!l && PTG.studio.isSoft(toDesign(l.color, l.size, kind).free.layers, kind, [l.size]); },
      add: async (kind, pick, progress) => { const l = offerLine(kind, pick); await PTG.cart.addDesign(order([l], kind), [l], progress); save(); },
    });
  }

  /* ---------- before the bag: 1 review + rights, 2 sizes + quantities (colour comes from the studio), 3 added ---------- */
  const NO_STORAGE = 'Photo storage isn’t set up on this store yet, so we can’t save your photos for printing. Please contact us to order.';
  function startOrder() {
    if (!PTG.uploader.configured() && !PTG.catalog.storage.testMode) return studio && studio.say(NO_STORAGE);
    if (!variant().available) return studio && studio.say('That colour is sold out. Please choose another.');
    openConfirm();
  }
  function openConfirm() {
    if (document.querySelector('.ptg-cf')) return;
    const p = prod(), sizes = sizesOf(p), allColors = colorsOf(p);
    const qty = {}; // JSON [colour, size, extras] -> quantity
    const groups = [S.color]; // the colour chosen in the studio; more can be added for group orders
    const extras = {}; extraIdx(p).forEach((i) => { extras[i] = variant().options[i]; });
    let step = 1, picking = false, busy = false, msg = '', done = null;
    const key = (c, z) => JSON.stringify([c, z, extras]);
    let seeded = key(S.color, sizes.length ? S.size : null); // what was chosen on the product page, until the customer changes a count
    qty[seeded] = S.bundle;
    const lineVariant = (c, z, ex) => match(p, c, z, ex || extras).find((v) => v.available) || null;
    const lines = () => Object.keys(qty).filter((k) => qty[k] > 0).map((k) => { const [c, z, ex] = JSON.parse(k), v = lineVariant(c, z, ex); return v ? { id: v.id, v, qty: qty[k], color: c, size: z || v.title, ex } : null; }).filter(Boolean);
    const units = () => lines().reduce((a, l) => a + l.qty, 0);
    const totals = () => { const arr = []; lines().forEach((l) => { for (let i = 0; i < l.qty; i++) arr.push(l.v.price); }); return PTG.pricing(arr); };
    const el = document.createElement('div'); el.className = 'ptg-cf'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Add to bag');
    document.body.appendChild(el);
    let dismiss = layer(() => el.remove());
    function preview(color, size, w) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = Math.round(w * 1.125);
      try { PTG.render.preview(cv, toDesign(color, size), 'full'); } catch (e) { console.error(e); }
      return cv;
    }
    /** One picture per print shape being ordered (wall art and blankets change shape with size). */
    function shapes() {
      const seen = new Map();
      lines().forEach((l) => { const k = PTG.render.aspectFor(S.kind, l.size).toFixed(3) + l.color; if (!seen.has(k)) seen.set(k, l); });
      return seen.size ? Array.from(seen.values()).slice(0, 4) : [{ color: groups[groups.length - 1], size: sizeLabel() }];
    }
    function sizeRows(c) {
      return '<div class="ptg-cf__sizes">' + sizes.map((z) => { const v = lineVariant(c, z), q = qty[key(c, z)] || 0;
        return '<div class="ptg-cf__size' + (q ? ' is-on' : '') + (v ? '' : ' is-off') + '"><div><b>' + esc(z) + '</b><small>' + (v ? PTG.money(v.price) : 'Sold out') + '</small></div><div class="ptg-cf__qty"><button type="button" data-cf-dec="' + esc(z) + '" data-cf-col="' + esc(c || '') + '"' + (q && v ? '' : ' disabled') + ' aria-label="Fewer ' + esc(z) + '">−</button><span>' + q + '</span><button type="button" data-cf-inc="' + esc(z) + '" data-cf-col="' + esc(c || '') + '"' + (v ? '' : ' disabled') + ' aria-label="More ' + esc(z) + '">+</button></div></div>'; }).join('') + '</div>';
    }
    function paint() {
      const scrolled = el.querySelector('.ptg-cf__body'), top = scrolled ? scrolled.scrollTop : 0;
      let h = '<div class="ptg-cf__sheet"><div class="ptg-cf__bar">' + (step === 2 ? '<button type="button" class="ptg-cf__back" data-cf="back" aria-label="Back">‹</button>' : '<span></span>') +
        '<b>' + (step === 1 ? 'Review your design' : step === 2 ? (sizes.length ? 'Choose sizes' : 'Choose quantity') : 'Added to your bag') + '</b><button type="button" class="ptg-cf__x" data-cf="close" aria-label="Close">×</button></div><div class="ptg-cf__body">';
      if (step === 1) {
        h += '<div class="ptg-cf__pic" data-cf-pic></div><h3 class="ptg-cf__h">One quick confirmation</h3>' +
          '<label class="ptg-cf__chk"><input type="checkbox" data-cf-rights><span>I have the rights to this design and I’m happy with how it looks. Good to go.</span></label>';
      } else if (step === 2) {
        h += extraIdx(p).map((i) => '<div class="ptg-cf__opts"><b>' + esc(optName(p.options[i])) + '</b>' + uniq(p, i).map((val) => '<button type="button" class="' + (extras[i] === val ? 'is-on' : '') + '" data-cf-opt="' + i + '" data-val="' + esc(val) + '">' + esc(val) + '</button>').join('') + '</div>').join('');
        if (!sizes.length) { const c = groups[0]; h += '<div class="ptg-cf__qty"><button type="button" data-cf-dec="" data-cf-col="' + esc(c || '') + '" aria-label="Fewer">−</button><span>' + (qty[key(c, null)] || 0) + '</span><button type="button" data-cf-inc="" data-cf-col="' + esc(c || '') + '" aria-label="More">+</button></div>'; }
        else h += groups.map((c, i) => '<div class="ptg-cf__group">' + (c ? '<div class="ptg-cf__ghead"><i style="--sw:' + PTG.colorHex(c) + '"></i>' + esc(c) + (i ? '<button type="button" class="ptg-cf__ln" data-cf-drop="' + esc(c) + '">Remove</button>' : '') + '</div>' : '') + sizeRows(c) + '</div>').join('');
        const more = sizes.length ? allColors.filter((c) => !groups.includes(c)) : [];
        if (more.length) h += picking
          ? '<p class="ptg-cf__name">Add which colour?</p><div class="ptg-cf__sw">' + more.map((c) => '<button type="button" class="ptg-cf__c" style="--sw:' + PTG.colorHex(c) + '" data-cf-add="' + esc(c) + '" title="' + esc(c) + '" aria-label="' + esc(c) + '"></button>').join('') + '</div>'
          : '<button type="button" class="ptg-cf__ln" data-cf="another">+ Add another colour (group orders)</button>';
        h += '<div class="ptg-cf__pics" data-cf-pics></div>';
      } else {
        h += '<div class="ptg-cf__ok"><span class="ptg-cf__tick">✓</span><div><b>Your design is in the bag</b><div class="ptg-cf__row"><span class="ptg-cf__thumb" data-cf-pic></span><span><strong>' + esc(p.title) + '</strong><small>' + done.map((l) => [l.color, l.size].filter(Boolean).map(esc).join(' / ') + ' × ' + l.qty).join('<br>') + '</small><button type="button" class="p2g-viewdesign" data-p2g-viewdesign="' + preview(done[0].color, done[0].size, 800).toDataURL('image/png') + '"><span class="p2g-viewdesign__text">View your design</span></button></span></div></div></div>' + (root.querySelector('[data-pdp-warn]') ? '<p class="ptg-warn">' + root.querySelector('[data-pdp-warn]').innerHTML + '</p>' : '') + '<div class="ptg-off" data-cf-offer></div>';
      }
      h += '</div><div class="ptg-cf__foot">';
      if (step === 2) {
        const t = totals();
        h += '<div class="ptg-cf__sum"><span>Items: ' + units() + '</span><span>' + (t.discount ? '<s>' + PTG.money(t.subtotal) + '</s> ' : '') + '<b>Total: ' + PTG.money(t.total) + '</b></span></div>' + (t.discount ? '<p class="ptg-cf__save">You save ' + PTG.money(t.discount) + ' (' + t.pct + '% off)</p>' : '');
        if (!units()) h += '<p class="ptg-cf__err">Choose at least one size to continue.</p>';
        if (lines().some((l) => PTG.studio.isSoft(toDesign(l.color, l.size).free.layers, S.kind, [l.size]))) h += '<p class="ptg-cf__err">' + PTG.studio.SOFT_MSG + '</p>';
      }
      if (msg) h += '<p class="ptg-cf__err" role="alert">' + esc(msg) + '</p>';
      const warn = root.querySelector('[data-pdp-warn]'); // same warning beside every order button
      if (warn && step !== 3) h += '<p class="ptg-warn">' + warn.innerHTML + '</p>';
      if (step === 1) h += '<button type="button" class="ptg-cf__go" data-cf="next" disabled>Continue</button><button type="button" class="ptg-cf__ln" data-cf="close">Go back and edit</button>';
      else if (step === 2) h += '<button type="button" class="ptg-cf__go" data-cf="add"' + (busy || !units() ? ' disabled' : '') + '>' + (busy ? 'Working…' : 'Add My Gift to Bag · ' + PTG.money(totals().total) + ' ' + (PTG.catalog.currency || 'AUD')) + '</button>';
      else h += '<a class="ptg-cf__go" data-cf-checkout href="' + esc((PTG.catalog.routes.root || '/').replace(/\/$/, '') + '/checkout') + '">No thanks, continue to checkout</a><div class="ptg-cf__two"><a class="ptg-cf__ln" href="' + esc(PTG.catalog.routes.cart) + '">View bag</a><button type="button" class="ptg-cf__ln" data-cf="close">Keep editing</button><button type="button" class="ptg-cf__ln" data-cf="new">Start a new design</button></div>';
      el.innerHTML = h + '</div></div>';
      el.querySelector('.ptg-cf__body').scrollTop = top;
      const pic = el.querySelector('[data-cf-pic]'); if (pic) pic.appendChild(preview(S.color, sizeLabel(), step === 3 ? 160 : 520));
      const offerBox = el.querySelector('[data-cf-offer]'); if (offerBox) showOffer(offerBox);
      const pics = el.querySelector('[data-cf-pics]');
      if (pics) shapes().forEach((l) => { const box = document.createElement('div'); box.className = 'ptg-cf__pic'; box.appendChild(preview(l.color, l.size, 320)); pics.appendChild(box); });
    }
    el.addEventListener('change', (e) => { if (e.target.matches('[data-cf-rights]')) el.querySelector('[data-cf="next"]').disabled = !e.target.checked; });
    el.addEventListener('click', async (e) => {
      const t = e.target.closest('button'); if (!t || busy) return;
      const colour = t.dataset.cfCol || null, size = (z) => (z === '' ? null : z);
      if (t.dataset.cfInc != null || t.dataset.cfDec != null) seeded = null;
      if (t.dataset.cfInc != null) { const k = key(colour, size(t.dataset.cfInc)); qty[k] = Math.min(99, (qty[k] || 0) + 1); msg = ''; return paint(); }
      if (t.dataset.cfDec != null) { const k = key(colour, size(t.dataset.cfDec)); qty[k] = Math.max(0, (qty[k] || 0) - 1); msg = ''; return paint(); }
      if (t.dataset.cfAdd != null) { groups.push(t.dataset.cfAdd); picking = false; return paint(); }
      if (t.dataset.cfDrop != null) { const c = t.dataset.cfDrop; groups.splice(groups.indexOf(c), 1); Object.keys(qty).forEach((k) => { if (JSON.parse(k)[0] === c) delete qty[k]; }); return paint(); }
      if (t.dataset.cfOpt != null) {
        const n = seeded ? qty[seeded] : 0; if (n) delete qty[seeded]; // the pre-filled gift follows the new option, never hides behind it
        extras[t.dataset.cfOpt] = t.dataset.val;
        if (n) { seeded = key(S.color, sizes.length ? S.size : null); qty[seeded] = n; }
        return paint();
      }
      const a = t.dataset.cf;
      if (a === 'close') dismiss();
      else if (a === 'another') { picking = true; paint(); }
      else if (a === 'next') { step = 2; paint(); }
      else if (a === 'back') { step = 1; paint(); }
      else if (a === 'new') { dismiss(); freshDesign().then(() => { save(); if (studio) studio.refresh(); renderPage(); }, (er) => studio && studio.say(er.message)); }
      else if (a === 'add') {
        const L = lines(); if (!L.length) return;
        busy = true; msg = ''; paint();
        try {
          await PTG.cart.addDesign(order(L), L, (m) => { const b = el.querySelector('[data-cf="add"]'); if (b) b.textContent = m; });
          done = L; step = 3;
        } catch (er) { console.error('PTG add to cart failed', er); msg = er.message || 'Something went wrong. Please try again.'; }
        busy = false; save(); paint(); // saved: the uploaded photo links are kept with the design
      }
    });
    paint();
  }

  /* ---------- page events ---------- */
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.matches('[data-pdp-open]')) openStudio();
    else if (t.dataset.gal != null) { gal = +t.dataset.gal; renderGallery(); }
    else if (t.matches('[data-pdp-mini]')) $('.ptg-pdp__media').scrollIntoView({ behavior: 'smooth', block: 'start' });
    else if (loading) return; // the first design is still loading
    else if (t.dataset.kind) host.setKind(t.dataset.kind);
    else if (t.dataset.moment) pickMoment(t.dataset.moment);
    else if (t.dataset.color != null) host.setColor(t.dataset.color);
    else if (t.dataset.size != null) { S.size = t.dataset.size; save(); renderPage(); }
    else if (t.dataset.bundle) { S.bundle = +t.dataset.bundle; renderBundles(); renderTotal(); }
  });
  document.addEventListener('ptg:assets', drawDesign);

  const sticky = $('[data-pdp-sticky]');
  if ('IntersectionObserver' in window) {
    if (sticky) new IntersectionObserver((en) => { sticky.hidden = en[0].isIntersecting; }, { threshold: 0 }).observe($('[data-pdp-open]'));
    const mini = $('[data-pdp-mini]');
    if (mini) new IntersectionObserver((en) => { mini.hidden = en[0].isIntersecting; drawMini(); }, { threshold: 0.05 }).observe($('.ptg-pdp__stage'));
  }

  /* ---------- start ---------- */
  async function start() {
    PRODUCTS = buildProducts(); KINDS = Object.keys(PRODUCTS);
    const pageKind = KINDS.find((k) => PRODUCTS[k].handle === PAGE.handle) || KINDS[0];
    const momentParam = new URLSearchParams(location.search).get('moment'); // set by the homepage Moments cards
    const wanted = PTG.OCCASIONS.some((o) => o.id === momentParam) ? momentParam : null;
    const saved = await readSaved();
    S = { kind: pageKind, color: null, size: null, occasion: (saved && saved.occasion) || wanted || 'best-friend', id: (saved && saved.id) || PTG.uid(), bundle: 1 };
    const dv = PRODUCTS[pageKind].variants.find((v) => v.id === PAGE.defaultVariant);
    // back on the same product page: same product and colour. A different product page: that product, same design.
    const same = saved && saved.page === PAGE.handle && PRODUCTS[saved.kind];
    S.size = same ? saved.size : null;
    S.wanted = saved && saved.wanted;
    setProduct(same ? saved.kind : pageKind, (saved && (saved.color || saved.wanted)) || (dv && colorIdx(PRODUCTS[pageKind]) >= 0 ? dv.options[colorIdx(PRODUCTS[pageKind])] : null));
    Object.assign(D, shapeNow());
    renderPage();
    try {
      if (saved && saved.layers.length) await restore(saved); else await freshDesign();
      if (wanted && wanted !== S.occasion) await host.setMoment(wanted);
      renderPage(); save();
    } catch (e) {
      console.error('PTG: could not load the design', e);
      loadError = e.message || 'The sample could not load. Add your own photo to start.';
    }
    loading = false; // the studio only opens once the design is ready
    $$('[data-pdp-open]').forEach((b) => { b.disabled = false; });
  }
  // the catalog / renderer scripts can load after this one: wait for them
  (function wait() { if (PTG.render && PTG.uploader && PTG.cart && PTG.studio && PTG.offer && PTG.gallery && PTG.catalog && PTG.occasion) start(); else setTimeout(wait, 50); })();
})();
