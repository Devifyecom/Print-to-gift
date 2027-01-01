/* PrintToGift design studio: the screen a product opens into. The customer changes the product, gift moment and colour,
   replaces the sample photos with their own, and edits the words. Layers are drawn by PTG.render.art() through design.free
   (see drawFree in ptg-renderer.js), so preview, print file and cart thumbnail use the same layout code.

   PTG.studio.open(host) -> { refresh(), say(msg), el, destroy() }
   PTG.studio.loadSample(D, moment, aspect, fresh) fills / re-dresses the design with a moment's sample.
   D = the design: { layers, bg, aspect (the print shape the layers were laid out for), sampleBg }. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const MAX_IMAGES = 10, MAX_LAYERS = 20;
  const LIMITS = { headline: 14, message: 30 };
  const limitOf = (l) => (l.role === 'headline' ? LIMITS.headline : LIMITS.message);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = ['#ffffff', '#111111', '#f4c84a', '#eb5a08', '#e0245e', '#2f7de1', '#169b72', '#8a4fff'];
  const FONTS = [['slab', 'Big display'], ['condensed', 'Condensed'], ['poster', 'Poster'], ['display', 'Fancy'], ['classic', 'Classic'], ['serif', 'Elegant'], ['sans', 'Modern']];
  const METAL_SW = [['chrome', 'Chrome', 'linear-gradient(#8fc3dc,#fff 45%,#8d3b47 55%,#f7d2c8)'], ['gold', 'Gold', 'linear-gradient(#fff8e2,#c99a55 62%,#f6e2b4)']];
  const TAP_SLOP = 8; // screen pixels: a finger that moves further than this is dragging, not tapping

  /* ---------- the sample look, in the pixel space of the moment artwork (about 450 x 566) ---------- */
  // five photo areas, back to front
  const PIECES = [[0, 136, 182, 188], [268, 136, 182, 188], [0, 298, 188, 210], [262, 298, 188, 210], [82, 138, 286, 370]];
  // [text, centre y, width, colour, is a placeholder the customer must change, role, font]
  const WORDS = {
    base: [['CUSTOM', 68, 436, 'chrome', true, 'headline', 'slab'], ['YOUR TEXT MESSAGE', 536, 400, 'gold', true, 'message', 'condensed']],
    grandparents: [['GRANDPARENTS', 58, 438, 'chrome', false, 'headline', 'slab'], ['FOREVER LOVE', 122, 228, 'chrome', false, 'extra1', 'condensed'],
      ['OUR FAVOURITE LOVE STORY', 516, 440, 'gold', false, 'message', 'condensed'], ['LOVE ALWAYS, YOUR GRANDKIDS', 552, 350, '#ffffff', false, 'extra2', 'condensed']],
  };

  /** A crop of the artwork with soft edges, as its own image, so it can be moved or swapped like any photo. */
  function piece(src, r) {
    const c = document.createElement('canvas'); c.width = r[2]; c.height = r[3];
    const x = c.getContext('2d'); x.drawImage(src, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
    x.globalCompositeOperation = 'destination-out';
    const fx = r[2] * 0.12, fy = r[3] * 0.12;
    [[0, 0, fx, 0], [r[2], 0, r[2] - fx, 0], [0, 0, 0, fy], [0, r[3], 0, r[3] - fy]].forEach((g) => {
      const fade = x.createLinearGradient(g[0], g[1], g[2], g[3]); fade.addColorStop(0, '#000'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = fade; x.fillRect(0, 0, r[2], r[3]);
    });
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = c.toDataURL('image/png'); });
  }

  const nextId = (layers) => layers.reduce((m, l) => Math.max(m, l.id || 0), 0) + 1;

  /** Put a moment's sample into the design. It is laid out in the tee's shape (the other products re-fit from there). Only items that
      are still sample items change, in place, so the customer's own photos, words and layer order are kept. */
  async function loadSample(D, moment) {
    const R = PTG.render;
    const art = await R.loadArt(moment);
    if (!art) throw new Error('The sample could not load. Check your connection.');
    await R.fontsReady();
    const imgs = await Promise.all(PIECES.map((r) => piece(art, r)));
    const tee = R.shapeFor('tee');
    R.refit(D.layers, D, tee).forEach((moved, i) => Object.assign(D.layers[i], moved));
    Object.assign(D, tee);
    if (!D.layers.length) { D.bg = 0; D.sampleBg = true; }
    const A = D.aspect, H = 1 / A, k = Math.min(1 / art.naturalWidth, H / art.naturalHeight); // artwork pixels -> fractions of the print width
    const ox = (1 - art.naturalWidth * k) / 2, oy = (H - art.naturalHeight * k) / 2;
    const empty = !D.layers.length;
    let headlineSize = 0.2;

    imgs.forEach((im, i) => {
      const r = PIECES[i], old = D.layers.find((l) => l.k === 'img' && l.slot === i);
      if (old) { if (old.sample) Object.assign(old, { img: im, objectUrl: im.src }); return; }
      if (empty) D.layers.push({ id: nextId(D.layers), k: 'img', slot: i, img: im, objectUrl: im.src, name: 'Sample photo ' + (i + 1), sample: true, remoteUrl: null, originalFile: null, busy: false, flip: false, rot: 0, w: r[2] * k, x: ox + (r[0] + r[2] / 2) * k, y: (oy + (r[1] + r[3] / 2) * k) / H });
    });

    const words = WORDS[moment] || WORDS.base;
    D.layers = D.layers.filter((l) => !(l.k === 'text' && l.sample && !words.some((w) => w[5] === l.role)));
    words.forEach(([text, cy, width, color, placeholder, role, font]) => {
      const spec = { k: 'text', role, sample: true, placeholder, text, size: 0.1, color, font, outline: true, rot: 0, x: 0.5, y: (oy + cy * k) / H };
      spec.size = 0.1 * (width * k) / (R.freeBox(spec, 1000, 1000).w / 1000); // as wide as on the artwork
      spec.size = clamp(role === 'message' ? Math.min(spec.size, headlineSize * 0.62) : spec.size, 0.02, 0.2);
      if (role === 'headline') headlineSize = spec.size;
      const old = D.layers.find((l) => l.k === 'text' && l.role === role);
      if (old) { if (old.sample) Object.assign(old, spec); return; }
      if (empty || role.indexOf('extra') === 0) D.layers.push(Object.assign({ id: nextId(D.layers) }, spec));
    });

    if (D.sampleBg) { // the moment's backdrop, so the look holds when photos are swapped
      const bgs = (PTG.catalog.assets && PTG.catalog.assets.backgrounds) || [];
      D.bg = bgs.findIndex((b) => b.id === moment) + 1;
      if (D.bg) await R.bgReady({ bg: D.bg });
    }
  }

  /* ---------- soft-print check: pixels per printed inch, from the size the photo is placed at ---------- */
  const SOFT_MSG = 'This photo may look soft at this size. Try the original from your phone, or make it smaller.';
  function printInches(kind, sizeLabel) { // width of the printed area
    if (kind === 'blanket' || kind === 'frame') { const m = String(sizeLabel || '').match(/\d+(\.\d+)?/); if (m) return +m[0]; }
    return kind === 'hoodie' ? 15 : 15.6;
  }
  const minPpi = () => 100; // printing on fabric and canvas holds up at this; below it, faces look blurry
  function softLayer(l, kind, sizeLabel) {
    if (l.k !== 'img' || l.sample || !l.img) return false;
    return PTG.render.sourceRect(l).w / (l.w * printInches(kind, sizeLabel)) < minPpi(kind);
  }
  /** The widest a new photo can be placed and still print sharp. Never below half the print width, so the person stays big. */
  const sharpWidth = (l, kind, sizeLabel) => Math.max(0.5, PTG.render.sourceRect(l).w / (printInches(kind, sizeLabel) * minPpi(kind)));
  /** The size a customer's only photo starts at: as large as fits between the two lines of words. */
  const bigWidth = (l, aspect) => { const s = PTG.render.sourceRect(l); return Math.min(0.92, 0.8 / ((s.h / s.w) * aspect)); };
  const isSoft = (layers, kind, sizeLabels) => sizeLabels.some((z) => layers.some((l) => softLayer(l, kind, z)));

  /* ---------- is the lettering readable on this garment colour? ---------- */
  const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const lumHex = (h) => lum(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const METAL_TONE = { chrome: ['#cfd6dc', '#3a1620'], gold: ['#e3c283', '#2a1c0c'] };
  function hardToRead(design) {
    if (design.kind !== 'tee' && design.kind !== 'hoodie') return false; // other products print their own dark backing
    const texts = design.free.layers.filter((l) => l.k === 'text' && l.text);
    if (!texts.length) return false;
    const under = PTG.render.art(Object.assign({}, design, { free: { fade: design.free.fade, layers: design.free.layers.filter((l) => l.k !== 'text') } }), 240);
    const c = document.createElement('canvas'); c.width = under.width; c.height = under.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = design.colorHex; x.fillRect(0, 0, c.width, c.height); x.drawImage(under, 0, 0);
    return texts.some((l) => {
      const b = PTG.render.freeBox(l, c.width, c.height);
      const bx = clamp(Math.floor(b.cx - b.w / 2), 0, c.width - 1), by = clamp(Math.floor(b.cy - b.h / 2), 0, c.height - 1);
      const d = x.getImageData(bx, by, clamp(Math.ceil(b.w), 1, c.width - bx), clamp(Math.ceil(b.h), 1, c.height - by)).data;
      let r = 0, g = 0, bl = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; }
      const n = d.length / 4, behind = lum(r / n, g / n, bl / n), tone = METAL_TONE[l.color];
      const fill = tone ? tone[0] : /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#ffffff';
      const edge = l.outline ? (tone ? tone[1] : '#111111') : null;
      return contrast(lumHex(fill), behind) < 2.2 && !(edge && contrast(lumHex(edge), behind) >= 3);
    });
  }

  /* ---------- the studio screen ---------- */
  function open(host) {
    const R = PTG.render, D = host.D;
    let layers = [], aspect = 0.885, inset = 0, sel = -1, view = 'product', raf = 0, ar = null, replacing = null, drag = null, tapped = null, compare = null, warnTimer = 0, gone = false;
    const cv = { width: 900, height: 1125 };
    const prevOverflow = document.documentElement.style.overflow;

    const el = document.createElement('div');
    el.className = 'ptg-ff'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Design studio');
    el.innerHTML =
      '<div class="ptg-ff__bar"><button type="button" class="ptg-ff__x" data-ff="close" aria-label="Close studio">✕</button>' +
        '<label class="ptg-ff__menu"><span>Product</span><select data-ff-product aria-label="Product"></select></label>' +
        '<label class="ptg-ff__menu"><span>Gift moment</span><select data-ff-moment aria-label="Gift moment"></select></label>' +
        '</div>' +
      '<div class="ptg-ff__body">' +
        '<div class="ptg-ff__main">' +
          '<div class="ptg-ff__stagewrap" data-ff-wrap><div class="ptg-ff__stage" data-ff-stage><canvas data-ff-pvcanvas width="1000" height="1125" aria-label="Preview of your design"></canvas>' +
            '<div class="ptg-ff__area" data-ff-area hidden></div><div class="ptg-ff__sel" data-ff-sel hidden><i data-h="rot" class="ptg-ff__h ptg-ff__h--rot" aria-label="Rotate"></i><i data-h="size" class="ptg-ff__h ptg-ff__h--size" aria-label="Resize"></i></div>' +
            '<button type="button" class="ptg-ff__replace" data-ff="replace" hidden>Replace</button></div>' +
            '<button type="button" class="ptg-ff__zoom ptg-ff__preview" data-ff="gallery">Preview</button><span class="ptg-ff__scale" data-ff-scale></span><button type="button" class="ptg-ff__zoom" data-ff="view" aria-pressed="false">Close-up</button></div>' +
          '<div class="ptg-ff__colors" data-ff-colorbar><div class="ptg-ff__colorhead"><span data-ff-colorname></span><button type="button" data-ff="compare">Compare colours</button></div><div class="ptg-ff__swatches" data-ff-swatches role="radiogroup" aria-label="Colour"></div></div>' +
          '<p class="ptg-ff__warn" data-ff-warn role="status" hidden>Some text may be hard to read on this colour. Try another colour, or change the text colour.</p>' +
          '<div class="ptg-ff__price"><b data-ff-price></b><button type="button" data-ff="details">Price, delivery &amp; details</button></div>' +
        '</div>' +
        '<div class="ptg-ff__panel">' +
          '<p class="ptg-ff__msg" data-ff-msg role="status" hidden></p>' +
          '<p class="ptg-ff__tip">Tap a photo or words to change it. Drag to move photo.</p>' +
          '<div data-ff-ctl></div>' +
          '<div class="ptg-ff__add"><button type="button" data-ff="photo"><b>Add Your Photos (1 to 5)</b><small>We remove the background for you.</small></button><button type="button" data-ff="text">＋ Add words</button></div>' +
          '<button type="button" class="ptg-ff__sample" data-ff="sample" hidden>Show the sample design</button>' +
          '<label class="ptg-ff__fade"><input type="checkbox" data-ff-fade> <span><b>Soft fade</b> blends photo edges into the garment</span></label>' +
          '<div class="ptg-ff__sec"><p class="ptg-ff__k">Layers</p><div class="ptg-ff__layers" data-ff-layers></div></div>' +
          '<div class="ptg-ff__sec" data-ff-bgsec><p class="ptg-ff__k">Pick a Background</p><div class="ptg-ff__bgs" data-ff-bgs></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="ptg-ff__foot"><button type="button" class="ptg-ff__done" data-ff="bag">Add My Gift to Bag</button></div>' +
      '<div class="ptg-ff__compare" data-ff-compare hidden><div class="ptg-ff__cmpbar"><b>Compare colours</b><button type="button" class="ptg-ff__x" data-ff="cmpclose" aria-label="Close colour comparison">✕</button></div><div class="ptg-ff__cmpgrid" data-ff-cmpgrid></div></div>' +
      '<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-ff-file>';
    document.body.appendChild(el);
    document.documentElement.style.overflow = 'hidden';
    const $ = (s) => el.querySelector(s);
    const pvCv = $('[data-ff-pvcanvas]'), selBox = $('[data-ff-sel]'), repBtn = $('.ptg-ff__replace'), stage = $('[data-ff-stage]'), wrap = $('[data-ff-wrap]'), fileIn = $('[data-ff-file]');

    const cur = () => layers[sel] || null;
    const say = (m) => { const e = $('[data-ff-msg]'); e.textContent = m || ''; e.hidden = !m; if (m) e.scrollIntoView({ block: 'nearest' }); };
    /** The layers shaped for the product on screen (the stored design is only re-shaped once the customer edits it). */
    function sync() {
      const v = host.view(), chosen = layers[sel] && layers[sel].id;
      aspect = v.aspect; inset = v.inset; cv.height = Math.round(cv.width / aspect);
      layers = R.refit(D.layers, D, v);
      sel = layers.findIndex((l) => l.id === chosen);
    }
    const commit = () => { Object.assign(D, { layers, aspect, inset }); host.changed(); };
    const touch = () => { commit(); redraw(); };

    /* ---------- drawing ---------- */
    function design(colorHex) {
      const v = host.view();
      return { kind: v.kind, sizeLabel: v.sizeLabel, occasion: v.occasion, glow: v.glow, bg: D.bg, colorHex: colorHex || v.colorHex, sample: false, free: { layers, fade: D.fade !== false } };
    }
    function redraw() {
      if (raf || gone) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        try { ar = R.preview(pvCv, design(), view === 'close' ? 'close' : 'studio').artRect; }
        catch (e) { console.error('PTG studio preview failed', e); }
        placeSel();
      });
      clearTimeout(warnTimer);
      warnTimer = setTimeout(() => { if (gone) return; try { $('[data-ff-warn]').hidden = !hardToRead(design()); } catch (e) { console.error(e); } }, 250);
    }
    const pctBox = (b) => ({ left: ((ar.x + (b.cx / cv.width) * ar.w) / R.BASE_W) * 100, top: ((ar.y + (b.cy / cv.height) * ar.h) / R.BASE_H) * 100, width: ((b.w / cv.width) * ar.w / R.BASE_W) * 100, height: ((b.h / cv.height) * ar.h / R.BASE_H) * 100 });
    function placeSel() {
      const area = $('[data-ff-area]');
      if (ar) { area.hidden = false; Object.assign(area.style, { left: (ar.x / R.BASE_W) * 100 + '%', top: (ar.y / R.BASE_H) * 100 + '%', width: (ar.w / R.BASE_W) * 100 + '%', height: (ar.h / R.BASE_H) * 100 + '%' }); }
      const l = cur();
      if (!l || !ar) { selBox.hidden = repBtn.hidden = true; return; }
      const b = R.freeBox(l, cv.width, cv.height), p = pctBox(b);
      selBox.hidden = false;
      Object.assign(selBox.style, { left: p.left + '%', top: p.top + '%', width: p.width + '%', height: p.height + '%', transform: 'translate(-50%,-50%) rotate(' + b.rot + 'deg)' });
      repBtn.hidden = !(l.k === 'img' && !l.sample) || !!(drag && drag.moved);
      Object.assign(repBtn.style, { left: clamp(p.left, 14, 86) + '%', top: clamp(p.top + p.height * 0.32, 6, 94) + '%' }); // low on the photo, clear of faces
    }
    /** The stage keeps the preview's 8:9 shape and takes whatever room is left. */
    function fit() {
      const w = wrap.clientWidth - 16, h = wrap.clientHeight - 8;
      if (w <= 0 || h <= 0) return;
      const sw = Math.min(w, (h * 8) / 9);
      stage.style.width = sw + 'px'; stage.style.height = (sw * 9) / 8 + 'px';
      // the gap around the card, so the buttons sit on its corners
      wrap.style.setProperty('--ff-side', Math.max(0, (wrap.clientWidth - sw) / 2) + 'px');
      wrap.style.setProperty('--ff-under', Math.max(0, (wrap.clientHeight - (sw * 9) / 8) / 2) + 'px');
    }
    const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(wrap); else window.addEventListener('resize', fit);
    document.addEventListener('ptg:assets', redraw);

    /* ---------- menus, colours, panel ---------- */
    function renderTop() {
      const v = host.view();
      $('[data-ff-product]').innerHTML = host.products().map((p) => '<option value="' + p.id + '"' + (p.id === v.kind ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
      $('[data-ff-moment]').innerHTML = PTG.OCCASIONS.map((o) => '<option value="' + o.id + '"' + (o.id === v.occasion ? ' selected' : '') + '>' + esc(o.name) + '</option>').join('');
      $('[data-ff-price]').textContent = v.livePrice;
      $('[data-ff="bag"]').textContent = 'Add My Gift to Bag · ' + v.livePrice + ' ' + (PTG.catalog.currency || 'AUD');
      $('[data-ff-fade]').checked = D.fade !== false;
      $('[data-ff-scale]').textContent = v.kind === 'tee' ? 'Print 15.6 × 17.6 in · shown as on size S' : v.kind === 'hoodie' ? 'Shown to scale on size L' : '';
    }
    function renderColors() {
      const v = host.view(), colors = host.colors();
      $('[data-ff-colorbar]').hidden = !colors.length;
      $('[data-ff-colorname]').textContent = (v.kind === 'frame' ? 'Frame: ' : 'Colour: ') + (v.colorName || '');
      $('[data-ff="compare"]').hidden = colors.length < 2;
      $('[data-ff-swatches]').innerHTML = colors.map((c) => '<button type="button" role="radio" aria-checked="' + (c === v.colorName) + '" class="ptg-ff__sw1' + (c === v.colorName ? ' is-on' : '') + '" style="--sw:' + PTG.colorHex(c) + '" data-garment="' + esc(c) + '" title="' + esc(c) + '" aria-label="' + esc(c) + '"></button>').join('');
      const on = $('.ptg-ff__sw1.is-on'), row = $('[data-ff-swatches]');
      if (on) row.scrollLeft = on.offsetLeft - row.clientWidth / 2 + on.clientWidth / 2;
    }
    const thumbOf = (l) => (l.k === 'img' ? '<img src="' + esc(l.objectUrl || l.img.src) + '" alt="">' : '<span class="ptg-ff__tt">T</span>');
    const labelOf = (l) => (l.k === 'text' ? l.text || 'Text' : l.sample ? 'Sample photo (tap to replace)' : l.name || 'Photo');
    function renderLayers() {
      $('[data-ff-layers]').innerHTML = layers.length
        ? layers.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => '<button type="button" class="ptg-ff__lay' + (i === sel ? ' is-on' : '') + '" data-pick="' + i + '">' + thumbOf(l) + '<span>' + esc(labelOf(l)) + '</span></button>').join('')
        : '<p class="ptg-ff__empty">Nothing yet. Add a photo or some text to start.</p>';
      $('[data-ff="sample"]').hidden = layers.length > 0;
    }
    function renderBgs() {
      const bgs = (PTG.catalog.assets && PTG.catalog.assets.backgrounds) || [];
      $('[data-ff-bgsec]').hidden = !bgs.length;
      $('[data-ff-bgs]').innerHTML = '<button type="button" class="ptg-ff__bgn' + (!D.bg ? ' is-on' : '') + '" data-bg="0">None</button>' +
        bgs.map((b, i) => '<button type="button" class="ptg-ff__bg' + (D.bg === i + 1 ? ' is-on' : '') + '" data-bg="' + (i + 1) + '" aria-label="Background ' + (i + 1) + '"><img src="' + esc(b.thumb) + '" alt="" width="56" height="56" loading="lazy"></button>').join('');
    }
    function renderCtl() {
      const l = cur(), box = $('[data-ff-ctl]'), v = host.view();
      $('.ptg-ff__tip').hidden = !!l;
      if (!l) { box.innerHTML = ''; return; }
      const size = l.k === 'text' ? Math.round(l.size * 1000) : Math.round(l.w * 100);
      let h = '<div class="ptg-ff__sec">';
      if (l.k === 'text') {
        const name = l.role === 'headline' ? 'Their star name' : 'Your short love message';
        h += '<p class="ptg-ff__lead">Write the words that will make them smile</p><p class="ptg-ff__k"><span>' + name + '</span><span data-ff-count>' + (limitOf(l) - l.text.length) + ' letters left</span></p>' +
          '<input type="text" class="ptg-ff__ta" maxlength="' + limitOf(l) + '" data-f="text" aria-label="' + name + '" value="' + esc(l.text) + '" autocomplete="off" autocapitalize="characters" enterkeyhint="done">' +
          '<div class="ptg-ff__row"><select class="ptg-ff__font" data-f="font" aria-label="' + name + ' font">' + FONTS.map((f) => '<option value="' + f[0] + '"' + (l.font === f[0] ? ' selected' : '') + '>' + f[1] + '</option>').join('') + '</select>' +
          '<label class="ptg-ff__chk"><input type="checkbox" data-f="outline"' + (l.outline ? ' checked' : '') + '> Outline</label></div>' +
          '<div class="ptg-ff__sw">' + COLORS.map((c) => '<button type="button" class="ptg-ff__c' + (l.color === c ? ' is-on' : '') + '" style="background:' + c + '" data-color="' + c + '" aria-label="Colour ' + c + '"></button>').join('') + METAL_SW.map((m) => '<button type="button" class="ptg-ff__c' + (l.color === m[0] ? ' is-on' : '') + '" style="background:' + m[2] + '" data-color="' + m[0] + '" title="' + m[1] + '" aria-label="' + m[1] + ' lettering"></button>').join('') + '<label class="ptg-ff__c ptg-ff__c--pick" title="Any colour"><input type="color" value="' + (/^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#ffffff') + '" data-f="colorpick" aria-label="Pick a colour"></label></div>';
      } else {
        h += '<p class="ptg-ff__k">' + (l.sample ? 'Sample photo' : 'Your photo') + '</p>';
      }
      if (l.k === 'text' && l.sample && l.placeholder) h += '<p class="ptg-ff__opt">Words are optional. If you leave the sample words, they are not printed.</p>';
      if (softLayer(l, v.kind, v.sizeLabel)) h += '<p class="ptg-ff__msg" role="status">' + SOFT_MSG + '</p>';
      h += '<div class="ptg-ff__tools">';
      if (l.k === 'img') {
        h += '<button type="button" class="ptg-ff__main-act" data-ff="replace"' + (l.busy ? ' disabled' : '') + '>' + (l.sample ? 'Choose your photo' : 'Replace') + '</button><button type="button" data-ff="flip">Flip</button>';
        if (!l.sample) h += l.originalFile ? '<button type="button" data-ff="restore">Use my original photo</button>' : '<button type="button" data-ff="cut"' + (l.busy ? ' disabled' : '') + '>' + (l.busy ? 'Removing…' : 'Remove background') + '</button>';
      }
      h += '<button type="button" data-ff="up">Bring forward</button><button type="button" data-ff="down">Send back</button><button type="button" data-ff="dup">Duplicate</button><button type="button" class="ptg-ff__del" data-ff="del">Delete</button></div>' +
        '<label class="ptg-ff__rng">Bigger or smaller <input type="range" min="' + (l.k === 'text' ? 20 : 5) + '" max="' + (l.k === 'text' ? 300 : 250) + '" value="' + size + '" data-f="size"></label>' +
        '<label class="ptg-ff__rng">Rotate <input type="range" min="-180" max="180" value="' + Math.round(l.rot || 0) + '" data-f="rot"></label></div>';
      box.innerHTML = h;
    }
    const panel = () => { renderLayers(); renderCtl(); renderBgs(); };
    function refresh() { sync(); renderTop(); renderColors(); panel(); redraw(); if (compare) paintCompare(); }
    const select = (i) => { sel = i; panel(); redraw(); };

    /* ---------- compare colours ---------- */
    function paintCompare() {
      const grid = $('[data-ff-cmpgrid]'), chosen = host.view().colorName;
      grid.innerHTML = '';
      host.colors().forEach((c) => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.cmp = c; b.className = c === chosen ? 'is-on' : ''; b.setAttribute('aria-pressed', c === chosen);
        const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 360;
        try { R.preview(canvas, design(PTG.colorHex(c)), 'full'); } catch (e) { console.error(e); }
        b.appendChild(canvas); const s = document.createElement('span'); s.textContent = c; b.appendChild(s); grid.appendChild(b);
      });
    }
    function openCompare() {
      $('[data-ff-compare]').hidden = false;
      compare = host.layer(() => { compare = null; $('[data-ff-compare]').hidden = true; });
      paintCompare();
    }

    /* ---------- adding things ---------- */
    const mk = (extra) => Object.assign({ id: nextId(layers), x: 0.5, y: 0.45, rot: 0 }, extra);
    const nImg = () => layers.filter((l) => l.k === 'img').length;
    const nudge = () => ((layers.length % 4) - 1.5) * 0.03;
    function pickFile(l) { replacing = l; fileIn.multiple = !l; fileIn.value = ''; fileIn.click(); }
    async function addFiles(files) {
      const list = Array.from(files || []).filter((f) => f.type && f.type.startsWith('image/'));
      if (!list.length) return say('Please choose an image file (JPG, PNG or WEBP).');
      const only = list.length === 1 && !nImg();
      for (const f of list) {
        // the customer's photos fill the sample frames first, biggest frame first
        const area = (x) => x.w * x.w * ((x.img.naturalHeight || x.img.height) / (x.img.naturalWidth || x.img.width));
        const frame = layers.filter((x) => x.k === 'img' && x.sample).sort((p, q) => area(q) - area(p))[0];
        if (frame) { await replacePhoto(frame, f); continue; }
        if (nImg() >= MAX_IMAGES || layers.length >= MAX_LAYERS) { say('That’s the most we can fit. Remove something to add more.'); break; }
        const bad = PTG.uploader.validate(f); if (bad) { say(bad); continue; }
        let dec; try { dec = await PTG.uploader.decode(f); } catch (e) { say(e.message); continue; }
        const rat = dec.height / dec.width, w = clamp(Math.min(0.62, 0.62 / (rat * aspect)), 0.2, 0.7); // at most 62% wide and 62% tall
        const l = mk({ k: 'img', img: dec.img, objectUrl: dec.objectUrl, file: f, name: f.name, remoteUrl: null, originalFile: null, busy: false, flip: false, w, x: 0.5 + nudge(), y: 0.46 + nudge() });
        const view = host.view();
        if (only) Object.assign(l, { w: bigWidth(l, aspect), x: 0.5, y: 0.5 });
        l.w = Math.min(l.w, sharpWidth(l, view.kind, view.sizeLabel));
        if (only) l.autoW = l.w;
        const words = layers.findIndex((x) => x.k === 'text'); // words stay on top of the photo
        sel = words < 0 ? layers.length : words; layers.splice(sel, 0, l); say(''); touch(); panel();
        if (host.auto()) cutLayer(l, true);
      }
    }
    /** Same position, size, rotation and layer: the new photo fills the frame the old one had. */
    async function replacePhoto(l, f) {
      if (!f) return;
      const bad = PTG.uploader.validate(f); if (bad) return say(bad);
      let dec; try { dec = await PTG.uploader.decode(f); } catch (e) { return say(e.message); }
      if (!layers.includes(l)) return;
      const frame = l.fit || (l.img.naturalHeight || l.img.height) / (l.img.naturalWidth || l.img.width);
      if (l.objectUrl && !l.sample) URL.revokeObjectURL(l.objectUrl);
      Object.assign(l, { img: dec.img, objectUrl: dec.objectUrl, file: f, name: f.name, remoteUrl: null, originalFile: null, sample: false, fit: frame });
      const view = host.view(); l.w = Math.min(l.w, sharpWidth(l, view.kind, view.sizeLabel)); // a small photo takes a smaller frame
      sel = layers.indexOf(l); say(''); touch(); panel();
      if (host.auto()) cutLayer(l, true);
    }
    async function cutLayer(l, auto) {
      if (l.busy) return;
      const src = l.file, id = l.id; l.busy = true; renderCtl(); say('Removing the background…');
      // the design may be re-shaped or the photo swapped while we wait: find the layer again by id and check it is the same file
      const find = () => layers.find((x) => x.id === id && x.file === src);
      try {
        let out = await host.cut(src);
        if (auto) out = await PTG.trim(out);
        const f = new File([out], (l.name || 'photo').replace(/\.[a-z0-9]+$/i, '') + '-nobg.png', { type: 'image/png' });
        const dec = await PTG.uploader.decode(f);
        const t = find(); if (!t) { say(''); return; }
        const auto_sized = auto && t.autoW === t.w; // not resized by the customer while we worked
        Object.assign(t, { img: dec.img, objectUrl: dec.objectUrl, file: f, remoteUrl: null, originalFile: t.originalFile || src, busy: false });
        if (auto) {
          const view = host.view();
          if (auto_sized) t.w = bigWidth(t, aspect);
          t.w = Math.min(t.w, sharpWidth(t, view.kind, view.sizeLabel));
        }
        say('');
      } catch (e) { say((e.message || 'Background removal failed.') + (auto ? ' We kept your original photo.' : ' Please try again.')); }
      finally { l.busy = false; const t = layers.find((x) => x.id === id); if (t) t.busy = false; if (!gone) { touch(); panel(); } }
    }
    async function restore(l) {
      const f = l.originalFile; if (!f) return;
      try { const dec = await PTG.uploader.decode(f); Object.assign(l, { img: dec.img, objectUrl: dec.objectUrl, file: f, remoteUrl: null, originalFile: null }); touch(); panel(); } catch (e) { say(e.message); }
    }
    function addText() {
      if (layers.length >= MAX_LAYERS) return say('That’s the most we can fit. Remove something to add more.');
      const head = !layers.some((x) => x.k === 'text' && x.role === 'headline');
      layers.push(mk(head
        ? { k: 'text', role: 'headline', sample: true, placeholder: true, text: 'HEADLINE', size: 0.14, color: 'chrome', font: 'slab', outline: true, y: 0.12 }
        : { k: 'text', role: 'message', sample: true, placeholder: true, text: 'YOUR WORDS', size: 0.075, color: '#ffffff', font: 'condensed', outline: true, y: 0.9 - (layers.filter((x) => x.role === 'message').length % 4) * 0.11 }));
      sel = layers.length - 1; touch(); panel();
      const ta = $('[data-f="text"]'); if (ta) { ta.focus(); ta.select(); }
    }
    async function showSample() {
      say('Loading the sample…');
      try { await host.sample(); sel = -1; say(''); refresh(); } catch (e) { say(e.message); }
    }

    /* ---------- pointer: tap / move / resize / rotate ---------- */
    const toArt = (e) => { const r = stage.getBoundingClientRect(), A = ar || { x: 0, y: 0, w: R.BASE_W, h: R.BASE_H }; return { x: ((((e.clientX - r.left) / r.width) * R.BASE_W - A.x) / A.w) * cv.width, y: ((((e.clientY - r.top) / r.height) * R.BASE_H - A.y) / A.h) * cv.height }; };
    const local = (l, pt) => { const b = R.freeBox(l, cv.width, cv.height), a = (-b.rot * Math.PI) / 180, dx = pt.x - b.cx, dy = pt.y - b.cy; return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a), b }; };
    let probe;
    /** Is the pointer on a visible part of this photo (not a see-through corner)? */
    function solid(l, p) {
      if (l.k !== 'img') return true;
      probe = probe || document.createElement('canvas'); probe.width = probe.height = 1;
      const c = probe.getContext('2d', { willReadFrequently: true }), s = R.sourceRect(l);
      const u = (l.flip ? -p.x : p.x) / p.b.w + 0.5, v = p.y / p.b.h + 0.5;
      c.clearRect(0, 0, 1, 1); c.drawImage(l.img, s.x + u * s.w, s.y + v * s.h, 1, 1, 0, 0, 1, 1);
      try { return c.getImageData(0, 0, 1, 1).data[3] > 60; } catch (e) { return true; }
    }
    function hit(pt) {
      let boxed = -1;
      for (let i = layers.length - 1; i >= 0; i--) {
        const p = local(layers[i], pt);
        if (Math.abs(p.x) > p.b.w / 2 || Math.abs(p.y) > p.b.h / 2) continue;
        if (solid(layers[i], p)) return i;
        if (boxed < 0) boxed = i;
      }
      return boxed;
    }
    let swallow = false; // a drag that began on the Replace button must not also press it
    stage.addEventListener('pointerdown', (e) => {
      const onButton = !!e.target.closest('button'); // the Replace button lies on the photo: a drag may start there
      if (!e.isPrimary || view === 'close') return;
      tapped = null; swallow = false;
      const pt = toArt(e), h = e.target.dataset && e.target.dataset.h;
      if (!h && !onButton) { const i = hit(pt); if (i !== sel) select(i); }
      const l = cur(); if (!l) return;
      const b = R.freeBox(l, cv.width, cv.height);
      drag = { mode: h || 'move', pt, l, sx: e.clientX, sy: e.clientY, moved: !!h, x: l.x, y: l.y, d0: Math.max(8, Math.hypot(pt.x - b.cx, pt.y - b.cy)), s0: l.k === 'text' ? l.size : l.w };
      drag.onButton = onButton;
      if (!onButton) { stage.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag || !e.isPrimary) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < TAP_SLOP) return;
        drag.moved = true;
        if (drag.onButton) { swallow = true; stage.setPointerCapture(e.pointerId); }
      }
      const pt = toArt(e), l = drag.l, b = R.freeBox(l, cv.width, cv.height);
      if (drag.mode === 'move') { l.x = clamp(drag.x + (pt.x - drag.pt.x) / cv.width, 0, 1); l.y = clamp(drag.y + (pt.y - drag.pt.y) / cv.height, 0, 1); }
      else if (drag.mode === 'size') { const k = Math.hypot(pt.x - b.cx, pt.y - b.cy) / drag.d0, v = drag.s0 * k; if (l.k === 'text') l.size = clamp(v, 0.02, 0.3); else l.w = clamp(v, 0.05, 2.5); }
      else { let a = (Math.atan2(pt.y - b.cy, pt.x - b.cx) * 180) / Math.PI + 90; if (a > 180) a -= 360; [-180, -90, 0, 90, 180].forEach((s) => { if (Math.abs(a - s) < 4) a = s; }); l.rot = Math.round(a); }
      touch();
    });
    const end = (e) => {
      if (!drag || !e.isPrimary) return;
      const d = drag; drag = null;
      if (e.type === 'pointerup' && !d.moved && !d.onButton) tapped = d.l;
      renderCtl(); redraw();
    };
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
    // the picker is opened from the click (a real user gesture on iOS), and only for a tap on a sample photo, never after a drag
    stage.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const l = tapped; tapped = null;
      if (l && l.k === 'img' && l.sample) pickFile(l);
    });

    /* ---------- panel events ---------- */
    el.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (swallow && t === repBtn) { swallow = false; return; }
      const l = cur(), a = t.dataset.ff;
      if (t.dataset.pick != null) select(+t.dataset.pick);
      else if (t.dataset.garment != null) host.setColor(t.dataset.garment);
      else if (t.dataset.cmp != null) { host.setColor(t.dataset.cmp); if (compare) compare(); }
      else if (t.dataset.bg != null) { D.bg = +t.dataset.bg; D.sampleBg = false; commit(); renderBgs(); R.bgReady({ bg: D.bg }).then(redraw); }
      else if (t.dataset.color && l) { l.color = t.dataset.color; l.sample = l.placeholder ? l.sample : false; touch(); renderCtl(); }
      else if (a === 'close' || a === 'details') host.close(a === 'details');
      else if (a === 'compare') openCompare();
      else if (a === 'gallery') host.gallery();
      else if (a === 'cmpclose') { if (compare) compare(); }
      else if (a === 'view') { view = view === 'close' ? 'product' : 'close'; t.textContent = view === 'close' ? 'Full view' : 'Close-up'; t.setAttribute('aria-pressed', view === 'close'); if (view === 'close') sel = -1; panel(); redraw(); }
      else if (a === 'sample') showSample();
      else if (a === 'bag') {
        // once the customer has a photo of their own in, unused sample photos are left out, like the sample words
        const own = layers.some((x) => x.k === 'img' && !x.sample);
        const sample = own ? -1 : layers.findIndex((x) => x.sample && x.k === 'img');
        if (sample >= 0) { select(sample); return say('Please add your own photo first. Tap Add Your Photos.'); }
        if (layers.some((x) => x.busy)) return say('Please wait for the background removal to finish.');
        // words are optional: sample words the customer left alone, and empty lines, are not printed
        const printed = layers.filter((x) => !(x.k === 'img' && x.sample) && !(x.k === 'text' && ((x.sample && x.placeholder) || !x.text.trim())));
        if (!printed.length) return say('Add a photo or some text first.');
        if (printed.length < layers.length) { layers = printed; sel = -1; touch(); panel(); }
        say(''); commit(); host.bag();
      }
      else if (a === 'photo') pickFile(null);
      else if (a === 'text') addText();
      else if (!l) return;
      else if (a === 'replace') pickFile(l);
      else if (a === 'flip') { l.flip = !l.flip; touch(); }
      else if (a === 'cut') cutLayer(l, false);
      else if (a === 'restore') restore(l);
      else if (a === 'up' && sel < layers.length - 1) { layers.splice(sel + 1, 0, layers.splice(sel, 1)[0]); sel++; touch(); panel(); }
      else if (a === 'down' && sel > 0) { layers.splice(sel - 1, 0, layers.splice(sel, 1)[0]); sel--; touch(); panel(); }
      else if (a === 'dup' && layers.length < MAX_LAYERS && (l.k === 'text' || nImg() < MAX_IMAGES)) {
        const copy = Object.assign({}, l, { id: nextId(layers), x: clamp(l.x + 0.05, 0, 1), y: clamp(l.y + 0.05, 0, 1) });
        delete copy.slot; if (copy.role) copy.role = 'message'; if (copy.k === 'text') copy.text = copy.text.slice(0, LIMITS.message);
        layers.push(copy); sel = layers.length - 1; touch(); panel();
      }
      else if (a === 'del') { layers.splice(sel, 1); sel = -1; touch(); panel(); }
    });
    el.addEventListener('input', (e) => {
      const l = cur(), f = e.target.dataset && e.target.dataset.f; if (!l || !f) return;
      if (f === 'text') {
        const at = e.target.selectionStart;
        l.sample = false; l.text = e.target.value.toUpperCase().slice(0, limitOf(l)); e.target.value = l.text;
        try { e.target.setSelectionRange(at, at); } catch (err) { /* not focused */ }
        $('[data-ff-count]').textContent = (limitOf(l) - l.text.length) + ' letters left'; renderLayers();
      }
      else if (f === 'size') { if (l.k === 'text') l.size = +e.target.value / 1000; else l.w = +e.target.value / 100; }
      else if (f === 'rot') l.rot = +e.target.value;
      else if (f === 'colorpick') l.color = e.target.value;
      touch();
    });
    el.addEventListener('change', (e) => {
      const t = e.target, f = t.dataset && t.dataset.f;
      if (t.matches('[data-ff-product]')) return host.setKind(t.value);
      if (t.matches('[data-ff-fade]')) { D.fade = t.checked; host.changed(); redraw(); return; }
      if (t.matches('[data-ff-moment]')) { say('Loading…'); return host.setMoment(t.value).then(() => { say(''); refresh(); }, (er) => { say(er.message); refresh(); }); }
      const l = cur(); if (!l || !f) return;
      if (f === 'size') return renderCtl(); // slider released: refresh the soft-photo warning
      if (f === 'font') { l.font = t.value; R.fontsReady().then(redraw); } else if (f === 'outline') l.outline = t.checked; else return;
      touch();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f === 'text') e.target.blur(); });
    fileIn.addEventListener('change', () => { const l = replacing; replacing = null; if (l) replacePhoto(l, fileIn.files[0]); else addFiles(fileIn.files); });
    ['dragover', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' && e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }));
    function onKey(e) {
      if (document.querySelector('.ptg-cf')) return;
      if (e.key === 'Escape') { if (compare) compare(); else host.close(); return; }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || '')); const l = cur();
      if (!l || typing) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { layers.splice(sel, 1); sel = -1; touch(); panel(); e.preventDefault(); }
      else if (e.key.startsWith('Arrow')) { const d = e.shiftKey ? 0.03 : 0.006; if (e.key === 'ArrowLeft') l.x -= d; else if (e.key === 'ArrowRight') l.x += d; else if (e.key === 'ArrowUp') l.y -= d; else l.y += d; touch(); e.preventDefault(); }
    }
    document.addEventListener('keydown', onKey);

    function destroy() {
      gone = true; clearTimeout(warnTimer);
      document.removeEventListener('keydown', onKey); document.removeEventListener('ptg:assets', redraw);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', fit);
      document.documentElement.style.overflow = prevOverflow; el.remove();
    }

    refresh(); fit();
    Promise.all([R.fontsReady(), R.assetsReady(), R.bgReady({ bg: D.bg })]).then(redraw);
    return { refresh, say, destroy, el };
  }

  PTG.studio = { open, loadSample, isSoft, SOFT_MSG, MAX_IMAGES, MAX_LAYERS, LIMITS };
})();
