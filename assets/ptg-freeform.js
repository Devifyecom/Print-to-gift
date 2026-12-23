/* PrintToGift "Customise": a free-form designer. The customer adds any number of their own photos and text, then drags,
   resizes, rotates, flips and stacks them on the print area (optionally over a backdrop).
   PTG.freeform.open({ layers, bg, kind, sizeLabel, colorHex, cut, auto, onDone }) -> edits a copy, calls onDone({ layers, bg }) on Done.
   Layers are drawn by PTG.render.art() through design.free (see drawFree in ptg-renderer.js), so preview, print file and cart thumbnail match. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const MAX_IMAGES = 10, MAX_LAYERS = 20;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = ['#ffffff', '#111111', '#f4c84a', '#eb5a08', '#e0245e', '#2f7de1', '#169b72', '#8a4fff'];
  const FONTS = [['display', 'Fancy'], ['classic', 'Classic'], ['serif', 'Elegant'], ['sans', 'Modern'], ['poster', 'Poster']];
  const METAL_SW = [['chrome', 'Chrome', 'linear-gradient(#8fc3dc,#fff 45%,#8d3b47 55%,#f7d2c8)'], ['gold', 'Gold', 'linear-gradient(#fff8e2,#c99a55 62%,#f6e2b4)']];
  /* The sample look, in the pixel space of the cover artwork (about 450 x 566): five photo areas (back to front) and the words. */
  const PIECES = [[0, 136, 182, 188], [268, 136, 182, 188], [0, 298, 188, 210], [262, 298, 188, 210], [82, 138, 286, 370]];
  const WORDS = { base: [['CUSTOM', 68, 436, 'chrome', true], ['YOUR TEXT MESSAGE', 536, 440, 'gold', true]],
    grandparents: [['GRANDPARENTS', 58, 438, 'chrome'], ['FOREVER LOVE', 122, 228, 'chrome'], ['OUR FAVORITE LOVE STORY', 516, 440, 'gold'], ['LOVE ALWAYS, YOUR GRANDKIDS', 552, 350, '#ffffff']] };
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

  /* ---------- soft-print check: pixels per printed inch, from the size the photo is placed at ---------- */
  const SOFT_MSG = 'This photo may look soft at this size. Try the original from your phone, or make it smaller.';
  function printInches(kind, sizeLabel) { // width of the printed area
    if (kind === 'blanket' || kind === 'frame') { const m = String(sizeLabel || '').match(/\d+(\.\d+)?/); if (m) return +m[0]; }
    return kind === 'hoodie' ? 12 : 14;
  }
  const minPpi = (kind) => (kind === 'blanket' ? 100 : 150); // a blanket is looked at from further away
  function softLayer(l, kind, sizeLabel) {
    if (l.k !== 'img' || l.sample || !l.img) return false;
    return (l.img.naturalWidth || l.img.width) / (l.w * printInches(kind, sizeLabel)) < minPpi(kind);
  }
  const isSoft = (layers, kind, sizeLabels) => sizeLabels.some((z) => layers.some((l) => softLayer(l, kind, z)));

  function open(o) {
    if (document.querySelector('.ptg-ff')) return;
    const R = PTG.render, startBg = o.bg || 0;
    const layers = (o.layers || []).map((l) => Object.assign({}, l));
    let replacing = null; // the photo layer the file picker is about to replace
    const st = { view: 'product', sel: layers.length ? layers.length - 1 : -1, bg: startBg, msg: '', dirty: false, raf: 0, uid: layers.reduce((m, l) => Math.max(m, l.id || 0), 0) };
    const bgs = (PTG.catalog && PTG.catalog.assets && PTG.catalog.assets.backgrounds) || [];
    const aspect = R.aspectFor(o.kind, o.sizeLabel);
    const prevFocus = document.activeElement, prevOverflow = document.documentElement.style.overflow;

    const el = document.createElement('div');
    el.className = 'ptg-ff'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Design it your way');
    el.innerHTML =
      '<div class="ptg-ff__bar"><button type="button" class="ptg-ff__x" data-ff="close" aria-label="Close designer">✕</button><b>Design it your way</b><span class="ptg-ff__acts"><button type="button" class="ptg-ff__save" data-ff="done">Save</button><button type="button" class="ptg-ff__done" data-ff="bag">Add to bag</button></span></div>' +
      '<div class="ptg-ff__body">' +
        '<div class="ptg-ff__stagewrap"><div class="ptg-ff__views" role="tablist"><button type="button" class="is-on" data-view="product">On the ' + (o.productName || 'product') + '</button><button type="button" data-view="close">Close-up print</button></div><div class="ptg-ff__stage" style="aspect-ratio:8/9"><canvas data-ff-pvcanvas width="1000" height="1125"></canvas>' +
          '<div class="ptg-ff__area" data-ff-area hidden></div><div class="ptg-ff__sel" data-ff-sel hidden><i data-h="rot" class="ptg-ff__h ptg-ff__h--rot" aria-label="Rotate"></i><i data-h="size" class="ptg-ff__h ptg-ff__h--size" aria-label="Resize"></i></div></div>' +
          '<p class="ptg-ff__hint">Drag to move · corner dot to resize · top dot to rotate</p></div>' +
        '<div class="ptg-ff__panel">' +
          '<div class="ptg-ff__add"><button type="button" class="ptg-ff__big" data-ff="photo">＋ Add photo</button><button type="button" class="ptg-ff__big ptg-ff__big--alt" data-ff="text">＋ Add text</button><button type="button" class="ptg-ff__sample" data-ff="sample">Try a sample photo to see how it looks</button></div>' +
          '<p class="ptg-ff__msg" data-ff-msg role="status"></p>' +
          '<div data-ff-ctl></div>' +
          '<div class="ptg-ff__sec"><p class="ptg-ff__k">Layers</p><div class="ptg-ff__layers" data-ff-layers></div></div>' +
          '<div class="ptg-ff__sec" data-ff-bgsec><p class="ptg-ff__k">Background</p><div class="ptg-ff__bgs" data-ff-bgs></div></div>' +
        '</div>' +
      '</div><input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-ff-file>';
    document.body.appendChild(el);
    document.documentElement.style.overflow = 'hidden';
    const $ = (s) => el.querySelector(s);
    const pvCv = $('[data-ff-pvcanvas]'), cv = { width: 900, height: Math.round(900 / aspect) }, selBox = $('[data-ff-sel]'), stage = $('.ptg-ff__stage'), fileIn = $('[data-ff-file]');
    stage.style.background = '#fff';
    const cur = () => layers[st.sel] || null;
    const say = (m) => { st.msg = m || ''; const e = $('[data-ff-msg]'); e.textContent = st.msg; e.hidden = !st.msg; };
    const touch = () => { st.dirty = true; redraw(); };

    /* ---------- drawing ---------- */
    function design() { return { kind: o.kind, sizeLabel: o.sizeLabel, occasion: o.occasion, glow: o.glow, bg: st.bg, colorHex: o.colorHex, free: { layers } }; }
    function redraw() {
      if (st.raf) return;
      st.raf = requestAnimationFrame(() => {
        st.raf = 0;
        try {
          const r = R.preview(pvCv, Object.assign(design(), { sample: false }), st.view === 'close' ? 'close' : 'full'); st.ar = r.artRect; // where the design sits on the product picture (800x900 units)
        } catch (e) { console.error('PTG customise preview failed', e); }
        placeSel();
      });
    }
    function placeSel() {
      const ar = $('[data-ff-area]');
      if (ar && st.ar) { ar.hidden = false; Object.assign(ar.style, { left: (st.ar.x / R.BASE_W) * 100 + '%', top: (st.ar.y / R.BASE_H) * 100 + '%', width: (st.ar.w / R.BASE_W) * 100 + '%', height: (st.ar.h / R.BASE_H) * 100 + '%' }); }
      const l = cur();
      if (!l || !st.ar) { selBox.hidden = true; return; }
      const b = R.freeBox(l, cv.width, cv.height);
      selBox.hidden = false;
      const A = st.ar, BW = R.BASE_W, BH = R.BASE_H;
      Object.assign(selBox.style, { left: ((A.x + (b.cx / cv.width) * A.w) / BW) * 100 + '%', top: ((A.y + (b.cy / cv.height) * A.h) / BH) * 100 + '%', width: ((b.w / cv.width) * A.w / BW) * 100 + '%', height: ((b.h / cv.height) * A.h / BH) * 100 + '%', transform: 'translate(-50%,-50%) rotate(' + b.rot + 'deg)' });
    }
    document.addEventListener('ptg:assets', redraw);

    /* ---------- panel ---------- */
    const thumbOf = (l) => (l.k === 'img' ? '<img src="' + esc(l.objectUrl || l.img.src) + '" alt="">' : '<span class="ptg-ff__tt">T</span>');
    function renderLayers() {
      $('[data-ff-layers]').innerHTML = layers.length
        ? layers.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => '<button type="button" class="ptg-ff__lay' + (i === st.sel ? ' is-on' : '') + '" data-pick="' + i + '">' + thumbOf(l) + '<span>' + esc(l.k === 'text' ? (l.text || 'Text').split('\n')[0] : (l.name || 'Photo')) + '</span></button>').join('')
        : '<p class="ptg-ff__empty">Nothing yet — add a photo or some text to start.</p>';
    }
    function renderBgs() {
      const sec = $('[data-ff-bgsec]'); sec.hidden = !bgs.length; if (!bgs.length) return;
      $('[data-ff-bgs]').innerHTML = '<button type="button" class="ptg-ff__bgn' + (!st.bg ? ' is-on' : '') + '" data-bg="0">None</button>' +
        bgs.map((b, i) => '<button type="button" class="ptg-ff__bg' + (st.bg === i + 1 ? ' is-on' : '') + '" data-bg="' + (i + 1) + '" aria-label="Background ' + (i + 1) + '"><img src="' + esc(b.thumb) + '" alt="" width="56" height="56" loading="lazy"></button>').join('');
    }
    function renderCtl() {
      const l = cur(), box = $('[data-ff-ctl]');
      if (!l) { box.innerHTML = ''; return; }
      const size = l.k === 'text' ? Math.round(l.size * 1000) : Math.round(l.w * 100);
      let h = '<div class="ptg-ff__sec"><p class="ptg-ff__k">' + (l.k === 'text' ? 'Edit text' : 'Edit photo') + '</p>';
      if (l.k === 'text') {
        h += '<textarea class="ptg-ff__ta" rows="2" maxlength="80" data-f="text" aria-label="Your text">' + esc(l.text) + '</textarea>' +
          '<div class="ptg-ff__row"><div class="ptg-ff__sw">' + COLORS.map((c) => '<button type="button" class="ptg-ff__c' + (l.color === c ? ' is-on' : '') + '" style="background:' + c + '" data-color="' + c + '" aria-label="Colour ' + c + '"></button>').join('') + METAL_SW.map((m) => '<button type="button" class="ptg-ff__c' + (l.color === m[0] ? ' is-on' : '') + '" style="background:' + m[2] + '" data-color="' + m[0] + '" title="' + m[1] + '" aria-label="' + m[1] + ' lettering"></button>').join('') + '<label class="ptg-ff__c ptg-ff__c--pick" title="Any colour"><input type="color" value="' + (/^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#ffffff') + '" data-f="colorpick" aria-label="Pick a colour"></label></div></div>' +
          '<div class="ptg-ff__row"><select class="ptg-ff__font" data-f="font" aria-label="Font">' + FONTS.map((f) => '<option value="' + f[0] + '"' + (l.font === f[0] ? ' selected' : '') + '>' + f[1] + '</option>').join('') + '</select>' +
          '<label class="ptg-ff__chk"><input type="checkbox" data-f="outline"' + (l.outline ? ' checked' : '') + '> Outline</label></div>';
      }
      if (softLayer(l, o.kind, o.sizeLabel)) h += '<p class="ptg-ff__msg" role="status">' + SOFT_MSG + '</p>';
      h += '<label class="ptg-ff__rng">Size <input type="range" min="' + (l.k === 'text' ? 20 : 5) + '" max="' + (l.k === 'text' ? 300 : 250) + '" value="' + size + '" data-f="size"></label>' +
        '<label class="ptg-ff__rng">Rotate <input type="range" min="-180" max="180" value="' + Math.round(l.rot || 0) + '" data-f="rot"></label>' +
        '<div class="ptg-ff__tools">';
      if (l.k === 'img') {
        h += '<button type="button" data-ff="replace"' + (l.busy ? ' disabled' : '') + '>Replace with my photo</button><button type="button" data-ff="flip">Flip</button>' + (l.originalFile ? '<button type="button" data-ff="restore">Restore background</button>' : '<button type="button" data-ff="cut"' + (l.busy ? ' disabled' : '') + '>' + (l.busy ? 'Removing…' : 'Remove background') + '</button>');
      }
      h += '<button type="button" data-ff="up">Bring forward</button><button type="button" data-ff="down">Send back</button><button type="button" data-ff="dup">Duplicate</button><button type="button" class="ptg-ff__del" data-ff="del">Delete</button></div></div>';
      box.innerHTML = h;
    }
    const refresh = () => { const sb = $('[data-ff="sample"]'); if (sb) sb.textContent = layers.some((x) => x.sample) ? 'Remove the sample items' : 'Try a sample photo to see how it looks'; renderLayers(); renderCtl(); renderBgs(); redraw(); };

    /* ---------- adding things ---------- */
    const mk = (extra) => Object.assign({ id: ++st.uid, x: 0.5, y: 0.45, rot: 0 }, extra);
    const nImg = () => layers.filter((l) => l.k === 'img').length;
    const nudge = () => ((layers.length % 4) - 1.5) * 0.03;
    async function addFiles(files) {
      const list = Array.from(files || []).filter((f) => f.type && f.type.startsWith('image/'));
      if (!list.length) return say('Please choose an image file (JPG, PNG or WEBP).');
      for (const f of list) {
        if (nImg() >= MAX_IMAGES || layers.length >= MAX_LAYERS) { say('That’s the most we can fit — remove something to add more.'); break; }
        const bad = PTG.uploader.validate(f); if (bad) { say(bad); continue; }
        let dec; try { dec = await PTG.uploader.decode(f); } catch (e) { say(e.message); continue; }
        const ar = dec.height / dec.width, w = clamp(Math.min(0.62, 0.62 / (ar * aspect)), 0.2, 0.7); // fits the print area: at most 62% wide and 62% tall
        const l = mk({ k: 'img', img: dec.img, objectUrl: dec.objectUrl, file: f, name: f.name, remoteUrl: null, originalFile: null, busy: false, flip: false, w, x: 0.5 + nudge(), y: 0.46 + nudge() });
        layers.push(l); st.sel = layers.length - 1; say(''); touch(); refresh();
        if (o.auto && o.auto() && o.cut) cutLayer(l, true);
      }
    }
    async function replacePhoto(l, f) {
      if (!f) return;
      const bad = PTG.uploader.validate(f); if (bad) return say(bad);
      let dec; try { dec = await PTG.uploader.decode(f); } catch (e) { return say(e.message); }
      if (!layers.includes(l)) return;
      const box = R.freeBox(l, cv.width, cv.height), w = Math.min(box.w, box.h * (dec.width / dec.height)) / cv.width; // fits the space the old photo used
      if (l.objectUrl) URL.revokeObjectURL(l.objectUrl);
      Object.assign(l, { img: dec.img, objectUrl: dec.objectUrl, file: f, name: f.name, remoteUrl: null, originalFile: null, sample: false, flip: false, w });
      st.sel = layers.indexOf(l); say(''); touch(); refresh();
      if (o.auto && o.auto() && o.cut) cutLayer(l, true);
    }
    async function cutLayer(l, auto) {
      if (!o.cut || l.busy) return;
      l.busy = true; renderCtl(); say('Removing the background…');
      try {
        const src = l.file, out = await o.cut(src);
        if (!layers.includes(l)) return;
        const f = new File([out], (l.name || 'photo').replace(/\.[a-z0-9]+$/i, '') + '-nobg.png', { type: 'image/png' });
        const dec = await PTG.uploader.decode(f);
        if (l.objectUrl) URL.revokeObjectURL(l.objectUrl);
        Object.assign(l, { img: dec.img, objectUrl: dec.objectUrl, file: f, remoteUrl: null, originalFile: l.originalFile || src });
        say('');
      } catch (e) { say((e.message || 'Background removal failed.') + (auto ? ' We kept your original photo.' : ' Please try again.')); }
      finally { l.busy = false; if (layers.includes(l)) { touch(); refresh(); } }
    }
    async function restore(l) {
      const f = l.originalFile; if (!f) return;
      try { const dec = await PTG.uploader.decode(f); if (l.objectUrl) URL.revokeObjectURL(l.objectUrl); Object.assign(l, { img: dec.img, objectUrl: dec.objectUrl, file: f, remoteUrl: null, originalFile: null }); touch(); refresh(); } catch (e) { say(e.message); }
    }
    function addSample() {
      if (layers.some((x) => x.sample)) { // second click: take the whole sample away again
        const gone = layers.filter((x) => x.sample); gone.forEach((x) => layers.splice(layers.indexOf(x), 1));
        if (st.sampleBg) { st.bg = st.prevBg || 0; st.sampleBg = false; R.bgReady({ bg: st.bg }).then(redraw); } // the sample's backdrop goes too
        st.sel = layers.length - 1; say(''); touch(); refresh(); return;
      }
      addSampleNow();
    }
    let sampling = false;
    async function addSampleNow() { // the chosen moment's look, built from separate photos and words so each one can be edited
      const words = WORDS[o.occasion] || WORDS.base;
      if (sampling) return;
      if (layers.length + PIECES.length + words.length > MAX_LAYERS || nImg() + PIECES.length > MAX_IMAGES) return say('Remove a few items first — the sample needs room.');
      const art = R.coverArt && R.coverArt(o.occasion);
      if (!art) return say('Samples are still loading — try again in a second.');
      sampling = true;
      try {
        await R.fontsReady();
        const imgs = await Promise.all(PIECES.map((r) => piece(art, r)));
        const H = 1 / aspect, k = Math.min(1 / art.naturalWidth, H / art.naturalHeight); // artwork pixels -> fractions of the print width
        const ox = (1 - art.naturalWidth * k) / 2, oy = (H - art.naturalHeight * k) / 2;
        imgs.forEach((im, i) => { const r = PIECES[i];
          layers.push(mk({ k: 'img', img: im, objectUrl: im.src, name: 'Sample photo ' + (i + 1), sample: true, remoteUrl: null, originalFile: null, busy: false, flip: false, w: r[2] * k, x: ox + (r[0] + r[2] / 2) * k, y: (oy + (r[1] + r[3] / 2) * k) / H })); });
        words.forEach(([text, cy, width, color, placeholder]) => {
          const l = mk({ k: 'text', sample: true, placeholder: !!placeholder, text, size: 0.1, color, font: 'poster', outline: true, y: (oy + cy * k) / H });
          l.size = clamp(0.1 * (width * k) / (R.freeBox(l, 1000, 1000).w / 1000), 0.02, 0.3); // as wide as on the cover
          layers.push(l);
        });
        const own = bgs.findIndex((b) => b.id === o.occasion) + 1; // the moment's backdrop, so the look holds when photos are swapped
        if (own && !st.bg) { st.prevBg = 0; st.bg = own; st.sampleBg = true; R.bgReady({ bg: own }).then(redraw); }
        st.sel = -1; say('Tap any photo or line to change it. Use “Replace with my photo” to swap in your own.'); touch(); refresh();
      } catch (e) { console.error('PTG sample failed', e); say('The sample could not load. Please try again.'); }
      finally { sampling = false; }
    }
    function addText() {
      if (layers.length >= MAX_LAYERS) return say('That’s the most we can fit — remove something to add more.');
      layers.push(mk({ k: 'text', text: 'YOUR TEXT HERE', size: 0.085, color: '#ffffff', font: 'display', outline: true, y: 0.14 + (layers.filter((x) => x.k === 'text').length % 4) * 0.2 }));
      st.sel = layers.length - 1; touch(); refresh();
      const ta = $('[data-f="text"]'); if (ta) { ta.focus(); ta.select(); }
    }

    /* ---------- pointer: move / resize / rotate ---------- */
    let drag = null;
    const toArt = (e) => { const r = stage.getBoundingClientRect(), A = st.ar || { x: 0, y: 0, w: R.BASE_W, h: R.BASE_H }; return { x: ((((e.clientX - r.left) / r.width) * R.BASE_W - A.x) / A.w) * cv.width, y: ((((e.clientY - r.top) / r.height) * R.BASE_H - A.y) / A.h) * cv.height }; };
    function hit(pt) {
      for (let i = layers.length - 1; i >= 0; i--) {
        const b = R.freeBox(layers[i], cv.width, cv.height), a = (-b.rot * Math.PI) / 180, dx = pt.x - b.cx, dy = pt.y - b.cy;
        const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
        if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return i;
      }
      return -1;
    }
    stage.addEventListener('pointerdown', (e) => {
      const pt = toArt(e), h = e.target.dataset && e.target.dataset.h;
      let i = st.sel;
      if (!h) { i = hit(pt); if (i !== st.sel) { st.sel = i; refresh(); } }
      const l = cur(); if (!l) return;
      const b = R.freeBox(l, cv.width, cv.height);
      drag = { mode: h || 'move', pt, l, x: l.x, y: l.y, d0: Math.max(8, Math.hypot(pt.x - b.cx, pt.y - b.cy)), s0: l.k === 'text' ? l.size : l.w };
      stage.setPointerCapture(e.pointerId); e.preventDefault();
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const pt = toArt(e), l = drag.l, b = R.freeBox(l, cv.width, cv.height);
      if (drag.mode === 'move') { l.x = clamp(drag.x + (pt.x - drag.pt.x) / cv.width, 0, 1); l.y = clamp(drag.y + (pt.y - drag.pt.y) / cv.height, 0, 1); }
      else if (drag.mode === 'size') { const k = Math.hypot(pt.x - b.cx, pt.y - b.cy) / drag.d0, v = drag.s0 * k; if (l.k === 'text') l.size = clamp(v, 0.02, 0.3); else l.w = clamp(v, 0.05, 2.5); }
      else { let a = (Math.atan2(pt.y - b.cy, pt.x - b.cx) * 180) / Math.PI + 90; if (a > 180) a -= 360; [-180, -90, 0, 90, 180].forEach((s) => { if (Math.abs(a - s) < 4) a = s; }); l.rot = Math.round(a); }
      st.dirty = true; redraw();
    });
    const end = () => { if (drag) { drag = null; renderCtl(); } };
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
    stage.addEventListener('dblclick', () => { const l = cur(); if (l && l.k === 'text') { const ta = $('[data-f="text"]'); if (ta) { ta.focus(); ta.select(); } } });

    /* ---------- panel events ---------- */
    el.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      const l = cur(), a = t.dataset.ff;
      if (t.dataset.pick != null) { st.sel = +t.dataset.pick; refresh(); }
      else if (t.dataset.bg != null) { st.bg = +t.dataset.bg; st.dirty = true; R.bgReady({ bg: st.bg }).then(redraw); refresh(); }
      else if (t.dataset.color && l) { l.color = t.dataset.color; touch(); renderCtl(); }
      else if (t.dataset.view) {
        st.view = t.dataset.view; el.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('is-on', b === t));
        redraw();
      }
      else if (a === 'sample') addSample();
      else if (a === 'close') close(false);
      else if (a === 'done') close(true);
      else if (a === 'bag') {
        if (!layers.length) return say('Add a photo or some text first.');
        if (layers.some((x) => x.sample && x.k === 'img')) return say('Please replace or delete the sample photos before adding to the bag.');
        if (layers.some((x) => x.sample && x.placeholder)) return say('Please change or delete the sample words before adding to the bag.');
        if (layers.some((x) => x.busy)) return say('Please wait for the background removal to finish.');
        close(true); if (o.onBag) o.onBag();
      }
      else if (a === 'photo') { replacing = null; fileIn.multiple = true; fileIn.value = ''; fileIn.click(); }
      else if (a === 'text') addText();
      else if (!l) return;
      else if (a === 'replace') { replacing = l; fileIn.multiple = false; fileIn.value = ''; fileIn.click(); }
      else if (a === 'flip') { l.flip = !l.flip; touch(); }
      else if (a === 'cut') cutLayer(l, false);
      else if (a === 'restore') restore(l);
      else if (a === 'up' && st.sel < layers.length - 1) { layers.splice(st.sel + 1, 0, layers.splice(st.sel, 1)[0]); st.sel++; touch(); refresh(); }
      else if (a === 'down' && st.sel > 0) { layers.splice(st.sel - 1, 0, layers.splice(st.sel, 1)[0]); st.sel--; touch(); refresh(); }
      else if (a === 'dup' && layers.length < MAX_LAYERS && (l.k === 'text' || nImg() < MAX_IMAGES)) { layers.push(Object.assign({}, l, { id: ++st.uid, x: clamp(l.x + 0.05, 0, 1), y: clamp(l.y + 0.05, 0, 1) })); st.sel = layers.length - 1; touch(); refresh(); }
      else if (a === 'del') { layers.splice(st.sel, 1); st.sel = layers.length - 1; touch(); refresh(); }
    });
    el.addEventListener('input', (e) => {
      const l = cur(), f = e.target.dataset && e.target.dataset.f; if (!l || !f) return;
      if (f === 'text') { l.sample = false; l.text = e.target.value.toUpperCase(); e.target.value = l.text; renderLayers(); }
      else if (f === 'size') { if (l.k === 'text') l.size = +e.target.value / 1000; else l.w = +e.target.value / 100; }
      else if (f === 'rot') l.rot = +e.target.value;
      else if (f === 'colorpick') { l.color = e.target.value; }
      st.dirty = true; redraw();
    });
    el.addEventListener('change', (e) => {
      const l = cur(), f = e.target.dataset && e.target.dataset.f; if (!l || !f) return;
      if (f === 'size') return renderCtl(); // slider released: refresh the soft-photo warning
      if (f === 'font') l.font = e.target.value; else if (f === 'outline') l.outline = e.target.checked; else return;
      touch();
    });
    fileIn.addEventListener('change', () => { const l = replacing; replacing = null; if (l) replacePhoto(l, fileIn.files[0]); else addFiles(fileIn.files); });
    ['dragover', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' && e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }));
    function onKey(e) {
      if (e.key === 'Escape') { close(false); return; }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || '')); const l = cur();
      if (!l || typing) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { layers.splice(st.sel, 1); st.sel = layers.length - 1; touch(); refresh(); e.preventDefault(); }
      else if (e.key.startsWith('Arrow')) { const d = e.shiftKey ? 0.03 : 0.006; if (e.key === 'ArrowLeft') l.x -= d; else if (e.key === 'ArrowRight') l.x += d; else if (e.key === 'ArrowUp') l.y -= d; else l.y += d; touch(); e.preventDefault(); }
    }
    document.addEventListener('keydown', onKey);

    function close(apply) {
      if (!apply && st.dirty && !window.confirm('Close without saving your changes?')) return;
      document.removeEventListener('keydown', onKey); document.removeEventListener('ptg:assets', redraw);
      document.documentElement.style.overflow = prevOverflow; el.remove();
      if (apply && o.onDone) o.onDone({ layers, bg: st.bg });
      else layers.forEach((l) => { const kept = (o.layers || []).some((x) => x.objectUrl === l.objectUrl); if (l.objectUrl && !kept) URL.revokeObjectURL(l.objectUrl); });
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    }

    say(''); refresh();
    Promise.all([R.fontsReady(), R.assetsReady(), R.bgReady({ bg: st.bg })]).then(redraw);
    $('[data-ff="photo"]').focus();
    if (o.notice) say(o.notice);
    else if (!layers.length) say('Start by adding a photo' + (o.auto && o.auto() ? ' — we’ll remove its background for you.' : '.'));
  }

  PTG.freeform = { open, isSoft, SOFT_MSG, MAX_IMAGES, MAX_LAYERS };
})();
