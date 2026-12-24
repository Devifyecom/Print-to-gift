/* PrintToGift: the customer's design and colour in more views. Flat front and close-up come from the blank garment photo;
   the worn and folded views appear only when real blank photos have been added in the theme editor (no stand-ins).
   Photos are fetched only when their view is opened. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { standing: 'Standing', sitting: 'Sitting', folded: 'Folded', flat: 'Flat front', close: 'Close-up' };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function photoViews() {
    try { const el = document.querySelector('[data-pdp-views]'); return el ? JSON.parse(el.textContent) : []; } catch (e) { console.error('PTG: gallery photos could not be read', e); return []; }
  }
  /** A photo fits when it was taken in the chosen colour, or has a garment mask so it can be recoloured. */
  function fits(p, kind, colorName) {
    if (p.kind !== kind || !p.image) return false;
    if (p.color) return p.color.trim().toLowerCase() === String(colorName || '').trim().toLowerCase();
    return !!p.mask;
  }
  function viewsFor(kind, colorName) {
    const mine = photoViews().filter((p) => fits(p, kind, colorName));
    const pick = (name) => mine.filter((p) => p.view === name).sort((a, b) => (b.color ? 1 : 0) - (a.color ? 1 : 0))[0];
    const out = [];
    ['standing', 'sitting', 'folded'].forEach((n) => { const p = pick(n); if (p) out.push({ id: n, photo: p }); });
    out.push({ id: 'flat', photo: pick('flat') }, { id: 'close', photo: pick('close') });
    return out;
  }

  const images = {};
  function load(url) {
    if (!images[url]) images[url] = new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => { delete images[url]; rej(new Error('That picture could not load. Check your connection.')); }; i.src = url; });
    return images[url];
  }
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  /** Running-average blur of a greyscale plane, both directions. */
  function blur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let sum = 0; for (let x = -r; x <= r; x++) sum += src[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { tmp[y * w + x] = sum / (2 * r + 1); sum += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)]; } }
    for (let x = 0; x < w; x++) { let sum = 0; for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = sum / (2 * r + 1); sum += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x]; } }
    return out;
  }

  /** The design laid onto a photo: bent along the folds and shaded by the fabric's own light and shadow. */
  async function worn(spec, design) {
    const photo = await load(spec.image), mask = spec.mask ? await load(spec.mask) : null;
    const W = Math.min(1200, photo.naturalWidth), H = Math.round((W * photo.naturalHeight) / photo.naturalWidth);
    const out = sheet(W, H), ctx = out.getContext('2d');
    ctx.drawImage(photo, 0, 0, W, H);
    const base = ctx.getImageData(0, 0, W, H), d = base.data;
    let m = null;
    if (mask) { const c = sheet(W, H), x = c.getContext('2d'); x.drawImage(mask, 0, 0, W, H); const md = x.getImageData(0, 0, W, H).data; m = new Float32Array(W * H); for (let i = 0; i < W * H; i++) m[i] = (md[i * 4] / 255) * (md[i * 4 + 3] / 255); }
    let lum = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    if (m && !spec.color) { // a white garment with a mask: recolour it, keeping its own shading
      const hex = design.colorHex || '#1c1b1a', rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
      let top = 0, n = 0; for (let i = 0; i < W * H; i++) if (m[i] > 0.9) { top += lum[i]; n++; }
      top = n ? top / n : 220;
      for (let i = 0; i < W * H; i++) {
        if (!m[i]) continue;
        const s = lum[i] / top;
        for (let k = 0; k < 3; k++) d[i * 4 + k] = d[i * 4 + k] * (1 - m[i]) + clamp(rgb[k] * s + (s - 1) * 40, 0, 255) * m[i];
      }
      for (let i = 0; i < W * H; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      ctx.putImageData(base, 0, 0);
    }

    const bw = (spec.w / 100) * W, art = PTG.render.art(design, Math.round(clamp(bw * 1.5, 300, 1600))), bh = (bw * art.height) / art.width;
    const cx = (spec.x / 100) * W, cy = (spec.y / 100) * H + bh / 2;
    const layer = sheet(W, H), l = layer.getContext('2d');
    l.imageSmoothingQuality = 'high';
    l.translate(cx, cy); l.rotate(((spec.rot || 0) * Math.PI) / 180); l.drawImage(art, -bw / 2, -bh / 2, bw, bh);
    const ld = l.getImageData(0, 0, W, H).data;

    const r = Math.max(2, Math.round(W / 200)), soft = blur(lum, W, H, r);
    let mean = 0, n = 0;
    for (let y = Math.max(0, Math.round(cy - bh / 2)); y < Math.min(H, cy + bh / 2); y++) for (let x = Math.max(0, Math.round(cx - bw / 2)); x < Math.min(W, cx + bw / 2); x++) { mean += lum[y * W + x]; n++; }
    mean = n ? mean / n : 128;
    const res = ctx.getImageData(0, 0, W, H), o = res.data, max = W * 0.008, span = Math.hypot(bw, bh) / 2 + max + 2;
    for (let y = Math.max(0, Math.floor(cy - span)); y < Math.min(H, cy + span); y++) for (let x = Math.max(0, Math.floor(cx - span)); x < Math.min(W, cx + span); x++) {
      const i = y * W + x;
      // folds: shift where the print is read from, following the slope of the light on the fabric
      const sx = clamp(Math.round(x + clamp((soft[y * W + Math.min(W - 1, x + r)] - soft[y * W + Math.max(0, x - r)]) * 0.12, -max, max)), 0, W - 1);
      const sy = clamp(Math.round(y + clamp((soft[Math.min(H - 1, y + r) * W + x] - soft[Math.max(0, y - r) * W + x]) * 0.12, -max, max)), 0, H - 1);
      const j = (sy * W + sx) * 4;
      const a = (ld[j + 3] / 255) * (m ? m[i] : 1) * 0.97;
      if (!a) continue;
      const shade = clamp(1 + (lum[i] - mean) * 0.006, 0.55, 1.2);
      for (let k = 0; k < 3; k++) o[i * 4 + k] = o[i * 4 + k] * (1 - a) + clamp(ld[j + k] * shade, 0, 255) * a;
    }
    ctx.putImageData(res, 0, 0);
    return out;
  }

  /** The blank product photo, or (close) the part of it around the print, enlarged. */
  async function plain(design, close) {
    await PTG.render.assetsReady(); await PTG.render.fontsReady(); await PTG.render.bgReady(design);
    const big = sheet(close ? 2400 : 1200, close ? 2700 : 1350);
    const { artRect } = PTG.render.preview(big, design, 'full');
    if (!close) return big;
    const k = big.width / PTG.render.BASE_W, side = Math.min(big.width, artRect.w * k * 1.05), c = sheet(1200, 1200);
    c.getContext('2d').drawImage(big, (artRect.x + artRect.w / 2) * k - side / 2, (artRect.y + artRect.h * 0.36) * k - side / 2, side, side, 0, 0, 1200, 1200);
    return c;
  }

  /** o: { kind, colorName, design, layer(close) -> dismiss } */
  function open(o) {
    const views = viewsFor(o.kind, o.colorName);
    const el = document.createElement('div'); el.className = 'ptg-gal'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Your design, more views');
    el.innerHTML = '<div class="ptg-gal__bar"><b>Your design</b><button type="button" data-gal-close aria-label="Close">✕</button></div><div class="ptg-gal__stage" data-gal-stage></div>' +
      '<p class="ptg-gal__note">Preview. Actual print may vary slightly.</p><div class="ptg-gal__tabs" role="tablist">' +
      views.map((v, i) => '<button type="button" role="tab" data-gal-view="' + i + '">' + esc(NAMES[v.id]) + '</button>').join('') + '</div>';
    document.body.appendChild(el);
    const dismiss = o.layer(() => el.remove());
    const stage = el.querySelector('[data-gal-stage]'), made = [];
    let now = -1;
    async function show(i) {
      now = i;
      el.querySelectorAll('[data-gal-view]').forEach((b, k) => { b.classList.toggle('is-on', k === i); b.setAttribute('aria-selected', k === i); });
      stage.innerHTML = '<span>Loading…</span>';
      const v = views[i];
      try {
        if (!made[i]) { await PTG.render.fontsReady(); await PTG.render.bgReady(o.design); made[i] = await (v.photo ? worn(v.photo, o.design) : plain(o.design, v.id === 'close')); }
        if (now !== i) return;
        stage.innerHTML = ''; made[i].setAttribute('aria-label', NAMES[v.id] + ' preview'); stage.appendChild(made[i]);
      } catch (e) { console.error('PTG gallery view failed', e); if (now === i) stage.innerHTML = '<span>' + esc(e.message || 'That view could not load.') + '</span>'; }
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.galView != null) show(+b.dataset.galView); else if (b.hasAttribute('data-gal-close')) dismiss();
    });
    show(0);
  }

  PTG.gallery = { open, viewsFor, worn };
})();
