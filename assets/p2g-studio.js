/* p2g-studio: canvas selector + live 5-photo collage studio. IIFE, no deps (heic2any lazy-loaded). */
(function () {
  'use strict';
  if (window.__p2gStudioLoaded) return;
  window.__p2gStudioLoaded = true;

  var HEART = 'M50 90 C10 60 0 35 0 22 C0 8 12 0 25 0 C37 0 46 7 50 16 C54 7 63 0 75 0 C88 0 100 8 100 22 C100 35 90 60 50 90 Z';
  var SPARK = 'M0 -10 Q1.5 -1.5 10 0 Q1.5 1.5 0 10 Q-1.5 1.5 -10 0 Q-1.5 -1.5 0 -10 Z';
  var BOLT = 'M30 0 L16 36 L27 36 L12 78 L44 28 L31 28 L46 0 Z';
  var LAYOUT = [
    { x: 22, y: 23, w: 56, h: 58 },
    { x: 2, y: 19, w: 36, h: 33 },
    { x: 2, y: 50, w: 36, h: 33 },
    { x: 64, y: 50, w: 34, h: 33 },
    { x: 62, y: 15, w: 34, h: 30, heart: true }
  ];
  var DRAW_ORDER = [1, 2, 3, 0, 4];
  var SPARKS = [[.12, .12, 1.4], [.9, .1, 1], [.07, .55, 1], [.93, .55, 1.2], [.5, .9, 1], [.75, .12, .8], [.2, .93, 1.1]];
  var MINIS = [[.08, .3, .9], [.93, .38, .8], [.15, .85, .7], [.86, .88, 1], [.5, .13, .6], [.42, .86, .7], [.97, .72, .6]];
  var BOUND = new WeakSet();

  var SIZE_ORDER = ['xxs', 'xs', 's', 'm', 'l', 'xl', '2xl', 'xxl', '3xl', 'xxxl', '4xl', '5xl'];
  function sortSizes(vals) {
    var norm = vals.map(function (v) { return String(v).toLowerCase().replace(/\s+/g, ''); });
    if (!norm.every(function (n) { return SIZE_ORDER.indexOf(n) >= 0; })) return vals;
    return vals.slice().sort(function (a, b) { return SIZE_ORDER.indexOf(String(a).toLowerCase().replace(/\s+/g, '')) - SIZE_ORDER.indexOf(String(b).toLowerCase().replace(/\s+/g, '')); });
  }
  function cssColor(name) {
    var n = String(name).toLowerCase().replace(/[^a-z ]/g, '').trim(), w = n.split(/\s+/);
    var c = [n.replace(/\s+/g, ''), w[0], w[w.length - 1]];
    for (var i = 0; i < c.length; i++) if (c[i] && window.CSS && CSS.supports('color', c[i])) return c[i];
    return '#d6d3d1';
  }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function hexToRgba(hex, a) {
    var h = String(hex || '#ff3ea5').replace('#', '');
    if (h.length === 3) h = h.replace(/(.)/g, '$1$1');
    var n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function fmt(tpl, map) { return String(tpl || '').replace(/\{(\w+)\}/g, function (m, k) { return map[k] != null ? map[k] : m; }); }
  function isHeic(f) { return /heic|heif/i.test(f.type) || /\.hei[cf]$/i.test(f.name); }

  /* ---------------- renderer (shared by preview + export) ---------------- */
  function cover(img, sw, sh, zoom, px, py) {
    var s = Math.max(sw / img.naturalWidth, sh / img.naturalHeight) * zoom;
    var w = img.naturalWidth * s, h = img.naturalHeight * s;
    return { x: sw / 2 + px / 100 * sw - w / 2, y: sh / 2 + py / 100 * sh - h / 2, w: w, h: h };
  }
  function slotRect(i, W, H) { var L = LAYOUT[i]; return { x: L.x / 100 * W, y: L.y / 100 * H, w: L.w / 100 * W, h: L.h / 100 * H }; }

  function drawText(ctx, txt, cx, cy, maxW, maxFs, glow) {
    if (!txt) return;
    var fam = "Bungee, 'Rubik Mono One', Impact, sans-serif";
    var fs = maxFs;
    ctx.save();
    ctx.font = fs + 'px ' + fam;
    var w = ctx.measureText(txt).width;
    if (w > maxW) { fs = fs * maxW / w; ctx.font = fs + 'px ' + fam; }
    ctx.translate(cx, cy); ctx.scale(1, 1.35);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.shadowColor = hexToRgba(glow, .9); ctx.shadowBlur = fs * .5; ctx.shadowOffsetY = fs * .06;
    ctx.lineWidth = fs * .16; ctx.strokeStyle = '#1b1030'; ctx.strokeText(txt, 0, 0);
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = fs * .12; ctx.shadowOffsetY = fs * .08;
    var g = ctx.createLinearGradient(0, -fs / 2, 0, fs / 2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.42, '#c9d3f2'); g.addColorStop(.5, '#4a5a88');
    g.addColorStop(.58, '#dfe6ff'); g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g; ctx.fillText(txt, 0, 0);
    ctx.restore();
  }

  function render(ctx, W, H, st, opts) {
    var glow = st.glow;
    ctx.clearRect(0, 0, W, H);
    // dark airbrush base
    var base = ctx.createRadialGradient(W * .5, H * .5, 0, W * .5, H * .5, W * .78);
    base.addColorStop(0, 'rgba(10,5,28,.82)'); base.addColorStop(.65, 'rgba(10,5,28,.55)'); base.addColorStop(1, 'rgba(10,5,28,0)');
    ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
    // neon smoke
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    [[.2, .25, .55], [.86, .3, .5], [.22, .82, .55], [.82, .86, .5], [.5, .5, .6]].forEach(function (b) {
      var r = W * b[2], g = ctx.createRadialGradient(W * b[0], H * b[1], 0, W * b[0], H * b[1], r);
      g.addColorStop(0, hexToRgba(glow, .6)); g.addColorStop(.55, hexToRgba(glow, .22)); g.addColorStop(1, hexToRgba(glow, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });
    ctx.restore();
    // lightning bolts
    var bolt = new Path2D(BOLT);
    [[.03, .2, 1], [.97, .5, -1]].forEach(function (p) {
      ctx.save(); ctx.translate(W * p[0], H * p[1]); ctx.scale(p[2] * W / 130, H / 110);
      ctx.shadowColor = hexToRgba(glow, 1); ctx.shadowBlur = W * .03;
      ctx.fillStyle = '#fffbe8'; ctx.fill(bolt); ctx.lineWidth = 1.2; ctx.strokeStyle = hexToRgba(glow, .95); ctx.stroke(bolt);
      ctx.restore();
    });
    // mini hearts
    var heartP = new Path2D(HEART);
    MINIS.forEach(function (m) {
      ctx.save(); ctx.translate(W * m[0], H * m[1]); var s = m[2] * W / 1000 * .55; ctx.scale(s, s); ctx.translate(-50, -45);
      ctx.fillStyle = hexToRgba(glow, .9); ctx.shadowColor = hexToRgba(glow, 1); ctx.shadowBlur = 30; ctx.fill(heartP); ctx.restore();
    });
    // photos
    DRAW_ORDER.forEach(function (i) { drawSlot(ctx, i, W, H, st, opts); });
    // sparkles
    var spark = new Path2D(SPARK);
    SPARKS.forEach(function (s) {
      ctx.save(); ctx.translate(W * s[0], H * s[1]); var k = s[2] * W / 250; ctx.scale(k, k);
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 12; ctx.fillStyle = '#fff'; ctx.fill(spark); ctx.restore();
    });
    // text
    var tl = st.tagline;
    drawText(ctx, st.headline, W / 2, H * .085, W * .92, W * .095, glow);
    drawText(ctx, st.subtitle, W / 2, tl ? H * .892 : H * .925, W * .92, W * .058, glow);
    if (tl) drawText(ctx, tl, W / 2, H * .955, W * .88, W * .03, glow);
  }

  function drawSlot(ctx, i, W, H, st, opts) {
    var r = slotRect(i, W, H), p = st.photos[i], L = LAYOUT[i], active = !opts.forExport && st.active === i;
    var img = p && p.img;
    ctx.save();
    if (L.heart) {
      var sx = r.w / 100, sy = r.h / 90;
      ctx.translate(r.x, r.y); ctx.scale(sx, sy);
      var hp = new Path2D(HEART);
      ctx.save(); ctx.clip(hp);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (img) { var c = cover(img, r.w, r.h, p.zoom, p.panX, p.panY); ctx.drawImage(img, r.x + c.x, r.y + c.y, c.w, c.h); }
      else if (!opts.forExport) { ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(r.x, r.y, r.w, r.h); }
      ctx.restore();
      ctx.translate(0, 0);
      ctx.shadowColor = hexToRgba(st.glow, 1); ctx.shadowBlur = W * .03; ctx.lineWidth = 2.4; ctx.strokeStyle = hexToRgba(st.glow, 1);
      ctx.stroke(hp); ctx.shadowBlur = 0; ctx.lineWidth = .9; ctx.strokeStyle = '#fff'; ctx.stroke(hp);
      if (active) { ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2; ctx.strokeStyle = '#fff'; ctx.stroke(hp); }
      if (!img && !opts.forExport) placeholder(ctx, 50, 38, 14, i + 1, true);
    } else {
      var off = document.createElement('canvas'); off.width = Math.max(2, Math.round(r.w)); off.height = Math.max(2, Math.round(r.h));
      var o = off.getContext('2d');
      if (img) {
        var c2 = cover(img, off.width, off.height, p.zoom, p.panX, p.panY);
        o.drawImage(img, c2.x, c2.y, c2.w, c2.h);
      } else if (!opts.forExport) { o.fillStyle = 'rgba(255,255,255,.16)'; o.fillRect(0, 0, off.width, off.height); }
      if (img || !opts.forExport) {
        o.globalCompositeOperation = 'destination-in';
        o.save(); o.translate(off.width / 2, off.height / 2); o.scale(off.width / 2, off.height / 2);
        var g = o.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.6, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        o.fillStyle = g; o.fillRect(-1, -1, 2, 2); o.restore();
        ctx.shadowColor = hexToRgba(st.glow, .55); ctx.shadowBlur = W * .02;
        ctx.drawImage(off, r.x, r.y, r.w, r.h);
        ctx.shadowBlur = 0;
      }
      if (!img && !opts.forExport) placeholder(ctx, r.x + r.w / 2, r.y + r.h / 2, W * .035, i + 1);
      if (active) {
        ctx.setLineDash([W * .012, W * .01]); ctx.lineWidth = Math.max(2, W * .004); ctx.strokeStyle = '#fff';
        ctx.strokeRect(r.x + r.w * .08, r.y + r.h * .08, r.w * .84, r.h * .84);
      }
    }
    ctx.restore();
  }
  function placeholder(ctx, x, y, fs, n, scaled) {
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '700 ' + fs + 'px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+' + n, x, y); ctx.restore();
  }

  /* ---------------- studio controller ---------------- */
  function Studio(root) {
    var self = this;
    this.root = root;
    var raw = root.querySelector('script[data-p2g-data]');
    var data = JSON.parse(raw ? raw.textContent : '{}');
    this.cfg = data.cfg; this.S = data.strings; this.canvases = data.canvases || []; this.occasions = data.occasions || [];
    this.q = function (s) { return root.querySelector(s); };
    this.qa = function (s) { return Array.prototype.slice.call(root.querySelectorAll(s)); };
    this.guideBtn = this.q('[data-p2g="guide-open"]'); this.canvas = this.q('[data-p2g="canvas"]'); this.ctx = this.canvas.getContext('2d');
    var pr = parseFloat(this.canvas.getAttribute('data-ratio')) || .8;
    this.canvas.width = 1000; this.canvas.height = Math.round(1000 / pr);
    this.st = {
      canvasIdx: 0, opts: {}, tierIdx: 0, headline: '', subtitle: '', tagline: '', glow: this.cfg.glows[0] ? this.cfg.glows[0].hex : '#ff3ea5',
      glowName: this.cfg.glows[0] ? this.cfg.glows[0].name : '', occasion: '', occasionHandle: '', alt: 0, active: 0, view: 'full',
      photos: [0, 1, 2, 3, 4].map(function () { return { src: '', img: null, file: null, url: '', zoom: 1, panX: 0, panY: 0, tainted: false }; })
    };
    this.pending = false; this.raf = 0; this.drag = null;
    this.fmtter = new Intl.NumberFormat(this.cfg.locale, { style: 'currency', currency: this.cfg.currency });
    this.bind();
    var qs = new URLSearchParams(location.search);
    var initIdx = this.pickInitialCanvas(qs);
    this.selectCanvas(initIdx, true);
    var preset = qs.get('preset');
    var first = this.occasions.filter(function (o) { return o.handle === preset; })[0] || this.occasions[0];
    if (first) this.applyOccasion(first, false);
    this.setTier(0);
    var tq = +qs.get('tier'); if (tq) this.onTierEvent({ qty: tq, scroll: false });
    this.setActive(0);
    this.setView('full');
    if (document.fonts && document.fonts.load) document.fonts.load('40px Bungee').then(function () { self.draw(); });
    window.addEventListener('p2g:preset', function (e) { if (!root.isConnected) return; self.onPresetEvent(e.detail || {}); });
    window.addEventListener('p2g:tier', function (e) { if (!root.isConnected) return; self.onTierEvent(e.detail || {}); });
  }

  Studio.prototype.pickInitialCanvas = function (qs) {
    var h = location.pathname.split('/products/')[1];
    h = h ? h.split('/')[0] : '';
    for (var i = 0; i < this.canvases.length; i++) if (this.canvases[i].product && this.canvases[i].product.handle === h) return i;
    return 0;
  };
  Studio.prototype.canvasObj = function () { return this.canvases[this.st.canvasIdx]; };
  Studio.prototype.product = function () { var c = this.canvasObj(); return c && c.product; };
  Studio.prototype.money = function (cents) { return this.fmtter.format(cents / 100) + ' ' + this.cfg.currency; };

  Studio.prototype.draw = function () {
    var self = this;
    if (this.raf) return;
    this.raf = requestAnimationFrame(function () {
      self.raf = 0;
      render(self.ctx, self.canvas.width, self.canvas.height, self.st, { forExport: false });
    });
  };

  /* ----- images ----- */
  Studio.prototype.loadPhoto = function (i, src, extra) {
    var self = this, p = this.st.photos[i];
    p.src = src; p.zoom = 1; p.panX = 0; p.panY = 0; p.tainted = false;
    p.file = extra && extra.file || null; p.url = extra && extra.url || '';
    if (!src) { p.img = null; this.refreshSlot(i); this.draw(); return; }
    var img = new Image();
    var isBlob = /^blob:/.test(src);
    if (!isBlob) img.crossOrigin = 'anonymous';
    img.onload = function () { if (p.src !== src) return; p.img = img; self.refreshSlot(i); self.draw(); };
    img.onerror = function () {
      if (p.src !== src) return;
      if (img.crossOrigin) {
        var im2 = new Image();
        im2.onload = function () { if (p.src !== src) return; p.img = im2; p.tainted = true; self.refreshSlot(i); self.draw(); };
        im2.src = src;
      }
    };
    img.src = src;
  };
  Studio.prototype.refreshSlot = function (i) {
    var row = this.q('[data-slot="' + i + '"]'); if (!row) return;
    var p = this.st.photos[i], th = row.querySelector('[data-p2g="thumb"]');
    th.style.backgroundImage = p.src ? 'url("' + p.src + '")' : '';
    row.classList.toggle('has-photo', !!p.src);
    row.querySelector('[data-p2g="upload-label"]').textContent = p.src ? this.S.replace : this.S.upload;
    row.querySelector('[data-p2g="remove"]').hidden = !p.src;
    var tag = row.querySelector('[data-p2g="sample-tag"]'); if (tag) tag.hidden = !(p.src && !p.file);
    row.querySelectorAll('[data-adj]').forEach(function (b) { b.disabled = !p.img; });
    if (this.st.active === i) this.syncAdjust();
  };

  /* ----- slots / adjust ----- */
  Studio.prototype.setActive = function (i) {
    this.st.active = i;
    this.qa('[data-slot]').forEach(function (r) { var on = +r.getAttribute('data-slot') === i; r.classList.toggle('is-active', on); r.querySelector('[data-p2g="thumb"]').setAttribute('aria-pressed', on ? 'true' : 'false'); });
    var t = this.q('[data-p2g="adjust-title"]'); if (t) t.textContent = fmt(this.S.adjust_photo, { n: i + 1 });
    this.syncAdjust(); this.draw();
  };
  Studio.prototype.syncAdjust = function () {
    var p = this.st.photos[this.st.active], box = this.q('[data-p2g="adjust"]');
    box.classList.toggle('is-disabled', !p.img);
    this.qa('[data-p2g-range]').forEach(function (r) { var k = r.getAttribute('data-p2g-range'); r.value = p[k]; r.disabled = !p.img; });
    this.qa('[data-adj]').forEach(function (b) { b.disabled = !p.img; });
  };
  Studio.prototype.adjust = function (key, val) {
    var p = this.st.photos[this.st.active]; if (!p.img) return;
    p[key] = key === 'zoom' ? clamp(+val, 1, 3) : clamp(+val, -50, 50);
    this.syncAdjust(); this.draw();
  };

  /* ----- upload ----- */
  Studio.prototype.err = function (key, msg) {
    var el = this.q('[data-p2g-err="' + key + '"]'); if (!el) return;
    el.textContent = msg || ''; el.hidden = !msg;
  };
  Studio.prototype.loadHeic = function () {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    var src = this.cfg.heicSrc;
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = function () { window.heic2any ? res(window.heic2any) : rej(new Error('heic')); };
      s.onerror = function () { rej(new Error('heic')); };
      document.head.appendChild(s);
    });
  };
  Studio.prototype.handleFile = function (i, file) {
    var self = this, key = 'slot' + i;
    this.err(key, '');
    if (!file) return;
    var ok = /^image\/(jpeg|png)$/i.test(file.type) || isHeic(file);
    if (!ok) return this.err(key, this.S.err_file_type);
    if (file.size > this.cfg.maxFileMb * 1048576) return this.err(key, fmt(this.S.err_file_size, { mb: this.cfg.maxFileMb }));
    var done = function (f) { self.loadPhoto(i, URL.createObjectURL(f), { file: f }); self.setActive(i); };
    if (isHeic(file)) {
      this.err(key, this.S.heic_converting);
      this.loadHeic().then(function (h) { return h({ blob: file, toType: 'image/jpeg', quality: .9 }); })
        .then(function (out) {
          var blob = Array.isArray(out) ? out[0] : out;
          self.err(key, '');
          done(new File([blob], file.name.replace(/\.hei[cf]$/i, '') + '.jpg', { type: 'image/jpeg' }));
        }).catch(function () { self.err(key, self.S.heic_fail); });
    } else done(file);
  };

  /* ----- occasions ----- */
  Studio.prototype.applyOccasion = function (o, scroll) {
    var self = this;
    this.st.occasion = o.name; this.st.occasionHandle = o.handle; this.st.alt = 0;
    o.photos.forEach(function (u, i) { self.loadPhoto(i, u || '', { url: u || '' }); });
    this.st.glow = o.glow || this.st.glow;
    var g = this.cfg.glows.filter(function (x) { return x.hex.toLowerCase() === String(o.glow).toLowerCase(); })[0];
    this.st.glowName = g ? g.name : (o.glow || '');
    this.applyOccasionText(o);
    this.qa('[data-occasion]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-occasion') === o.handle ? 'true' : 'false'); });
    var tg = this.q('[data-p2g="alt-toggle"]'); if (tg) tg.hidden = !(o.headlineAlt);
    this.syncGlow(); this.setActive(0);
    if (scroll && window.p2gCore) window.p2gCore.scrollToHash('#p2g-studio');
  };
  Studio.prototype.applyOccasionText = function (o) {
    var a = this.st.alt === 1 && o.headlineAlt;
    this.st.headline = (a ? o.headlineAlt : o.headline) || '';
    this.st.subtitle = (a && o.subtitleAlt ? o.subtitleAlt : o.subtitle) || '';
    this.st.tagline = o.tagline || '';
    this.q('[data-p2g="headline"]').value = this.st.headline;
    this.q('[data-p2g="subtitle"]').value = this.st.subtitle;
    this.q('[data-p2g="tagline"]').value = this.st.tagline;
    this.syncCounts();
    this.qa('[data-alt]').forEach(function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-alt') === (a ? 1 : 0) ? 'true' : 'false'); });
    this.draw();
  };
  Studio.prototype.onPresetEvent = function (d) {
    var o = this.occasions.filter(function (x) { return x.handle === d.handle; })[0];
    if (o) this.applyOccasion(o, d.scroll !== false);
  };
  Studio.prototype.syncGlow = function () {
    var self = this;
    this.qa('[data-glow]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-glow').toLowerCase() === String(self.st.glow).toLowerCase() ? 'true' : 'false'); });
  };
  Studio.prototype.syncCounts = function () {
    this.q('[data-p2g="headline-count"]').textContent = this.st.headline.length + '/' + this.cfg.headlineMax;
    this.q('[data-p2g="subtitle-count"]').textContent = this.st.subtitle.length + '/' + this.cfg.subtitleMax;
    this.q('[data-p2g="tagline-count"]').textContent = this.st.tagline.length + '/' + this.cfg.taglineMax;
  };

  /* ----- canvas (product) selection ----- */
  Studio.prototype.selectCanvas = function (idx, silent) {
    var c = this.canvases[idx]; if (!c) return;
    this.st.canvasIdx = idx;
    var p = c.product;
    this.qa('[data-canvas]').forEach(function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-canvas') === idx ? 'true' : 'false'); });
    var stage = this.q('[data-p2g="stage"]'); stage.setAttribute('data-type', c.type);
    var pa = this.q('[data-p2g="print"]');
    pa.style.top = c.print.top + '%'; pa.style.left = c.print.left + '%'; pa.style.width = c.print.width + '%';
    this.canvas.setAttribute('data-ratio', c.print.ratio);
    if (Math.abs(this.canvas.height - 1000 / c.print.ratio) > 1) { this.canvas.height = Math.round(1000 / c.print.ratio); }
    pa.style.aspectRatio = String(c.print.ratio);
    var guide = this.q('[data-p2g="guide-body"]'); if (guide) guide.innerHTML = c.sizeGuide || '';
    if (this.guideBtn) this.guideBtn.hidden = !c.sizeGuide;
    var gb = this.q('[data-p2g="giftbox-img"]');
    if (gb) { if (c.giftbox) { gb.src = c.giftbox; gb.hidden = false; } else { gb.hidden = true; } }
    var title = (this.cfg.titlePrefix || '') + (c.title || '') + (this.cfg.titleSuffix || '');
    var te = this.q('[data-p2g="title"]'); if (te) te.textContent = title;
    var be = this.q('[data-p2g="blurb"]'); if (be) be.textContent = c.blurb || '';
    var sn = this.q('[data-p2g="stage-note"]'); if (sn) sn.textContent = fmt(this.S.preview_chip, { title: c.title || '' });
    this.st.opts = this.keepOptions(p);
    this.buildOptions();
    this.updateVariant(silent);
    this.draw();
  };
  Studio.prototype.keepOptions = function (p) {
    var next = {}, prev = this.st.opts || {};
    if (!p) return next;
    p.options.forEach(function (name, i) {
      var vals = p.variants.map(function (v) { return v['option' + (i + 1)]; });
      var uniq = vals.filter(function (v, k) { return vals.indexOf(v) === k; });
      var want = prev[name];
      if (want && uniq.indexOf(want) >= 0) next[name] = want;
      else {
        var av = p.variants.filter(function (v) { return v.available; })[0] || p.variants[0];
        next[name] = av['option' + (i + 1)];
      }
    });
    return next;
  };
  Studio.prototype.optionKind = function (name) { return /colou?r/i.test(name) ? 'color' : (/size/i.test(name) ? 'size' : 'other'); };
  Studio.prototype.optionKind = function (name) { return /colou?r/i.test(name) ? 'color' : (/size/i.test(name) ? 'size' : 'other'); };
  Studio.prototype.buildOptions = function () {
    var self = this, p = this.product(), host = this.q('[data-p2g="options"]');
    var park = this.q('[data-p2g="guide-park"]'); if (this.guideBtn && park) park.appendChild(this.guideBtn);
    host.innerHTML = '';
    if (!p) return;
    p.options.forEach(function (name, i) {
      var kind = self.optionKind(name);
      var vals = p.variants.map(function (v) { return v['option' + (i + 1)]; }).filter(function (v, k, a) { return a.indexOf(v) === k; });
      if (kind === 'size') vals = sortSizes(vals);
      var wrap = document.createElement('div'); wrap.className = 'p2g-field p2g-field--' + kind; wrap.setAttribute('data-optname', name);
      var id = 'p2g-opt-' + self.root.getAttribute('data-uid') + '-' + i;
      var labelText = kind === 'color' ? self.S.canvas_shade : (kind === 'size' ? self.S.select_size : name);
      var line = document.createElement('div'); line.className = 'p2g-label-row';
      var lab = document.createElement('div'); lab.className = 'p2g-label'; lab.id = id + '-l';
      lab.innerHTML = '<span></span> <strong data-sel></strong>'; lab.firstChild.textContent = labelText + ':';
      line.appendChild(lab);
      if (kind === 'size' && self.guideBtn) line.appendChild(self.guideBtn);
      wrap.appendChild(line);
      if (kind === 'color' || kind === 'size') {
        var row = document.createElement('div'); row.className = kind === 'color' ? 'p2g-swatches' : 'p2g-sizes'; row.setAttribute('role', 'group'); row.setAttribute('aria-labelledby', id + '-l');
        vals.forEach(function (val) {
          var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-opt', name); b.setAttribute('data-val', val);
          if (kind === 'color') {
            var f = self.cfg.fabrics.filter(function (x) { return x.name.toLowerCase() === String(val).toLowerCase(); })[0];
            b.className = 'p2g-swatch'; b.setAttribute('aria-label', val); b.title = val; b.style.setProperty('--sw', f ? f.hex : cssColor(val));
          } else { b.className = 'p2g-sizeopt'; b.textContent = val; }
          var any = p.variants.some(function (v) { return v['option' + (i + 1)] === val && v.available; });
          if (!any) b.classList.add('is-soldout');
          b.addEventListener('click', function () { self.st.opts[name] = val; self.syncOptionUI(); self.updateVariant(); self.draw(); });
          row.appendChild(b);
        });
        wrap.appendChild(row);
      } else {
        var sel = document.createElement('select'); sel.id = id; sel.className = 'p2g-select'; sel.setAttribute('data-opt', name); sel.setAttribute('aria-labelledby', id + '-l');
        vals.forEach(function (val) { var o = document.createElement('option'); o.value = val; o.textContent = val; if (self.st.opts[name] === val) o.selected = true; sel.appendChild(o); });
        sel.addEventListener('change', function () { self.st.opts[name] = sel.value; self.updateVariant(); });
        wrap.appendChild(sel);
      }
      host.appendChild(wrap);
    });
    this.syncOptionUI();
  };
  Studio.prototype.syncOptionUI = function () {
    var self = this;
    this.qa('.p2g-swatch, .p2g-sizeopt').forEach(function (b) { b.setAttribute('aria-pressed', self.st.opts[b.getAttribute('data-opt')] === b.getAttribute('data-val') ? 'true' : 'false'); });
    this.qa('.p2g-field [data-sel]').forEach(function (s) {
      var f = s.closest('.p2g-field'); s.textContent = self.st.opts[f.getAttribute('data-optname')] || '';
    });
  };
  Studio.prototype.currentVariant = function () {
    var p = this.product(); if (!p) return null;
    var o = this.st.opts;
    return p.variants.filter(function (v) {
      return p.options.every(function (name, i) { return v['option' + (i + 1)] === o[name]; });
    })[0] || null;
  };
  Studio.prototype.pickMockUrl = function (c, v, colorName) {
    var p = c.product;
    var ov = c.mockups[String(colorName).toLowerCase()]; if (ov) return ov;
    if (c.useVariantImage) {
      if (c.mockupIndex > 0 && p && p.images && p.images[c.mockupIndex - 1]) return p.images[c.mockupIndex - 1];
      if (v && v.featured_image && v.featured_image.src) return v.featured_image.src;
      if (p && p.featured_image) return typeof p.featured_image === 'string' ? p.featured_image : (p.featured_image.src || '');
    }
    return '';
  };
  Studio.prototype.setMock = function (url) {
    var self = this, stage = this.q('[data-p2g="stage"]'), mock = this.q('[data-p2g="mock"]');
    this._mockUrl = url;
    if (!url) { mock.hidden = true; stage.classList.remove('has-mock'); stage.style.removeProperty('--p2g-ratio'); return; }
    var full = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'width=1200';
    var im = new Image();
    im.onload = function () {
      if (self._mockUrl !== url) return;
      mock.src = full; mock.hidden = false; stage.classList.add('has-mock');
      stage.style.setProperty('--p2g-ratio', (im.naturalWidth / im.naturalHeight).toFixed(4));
    };
    im.onerror = function () { if (self._mockUrl === url) { mock.hidden = true; stage.classList.remove('has-mock'); stage.style.removeProperty('--p2g-ratio'); } };
    im.src = full;
  };
  Studio.prototype.updateVariant = function (silent) {
    var c = this.canvasObj(), p = this.product(), v = this.currentVariant(), self = this;
    var colorName = '';
    if (p) p.options.forEach(function (n) { if (self.optionKind(n) === 'color') colorName = self.st.opts[n]; });
    var f = this.cfg.fabrics.filter(function (x) { return x.name.toLowerCase() === String(colorName).toLowerCase(); })[0];
    var stage = this.q('[data-p2g="stage"]');
    stage.style.setProperty('--p2g-fabric', f ? f.hex : '#d6d3d1');
    stage.setAttribute('data-light', f && /^#(f|e|d)/i.test(f.hex) ? 'true' : 'false');
    var url = this.pickMockUrl(c, v, colorName);
    if (url !== this._mockUrl) this.setMock(url);
    this.q('[data-p2g="form-id"]').value = v ? v.id : '';
    this.syncHeadPrice(v);
    this.syncPrice();
    this.syncOptionUI();
    if (v && p && !silent) {
      var u = new URL(location.href); u.pathname = '/products/' + p.handle; u.searchParams.set('variant', v.id);
      try { history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {}
    }
  };
  Studio.prototype.syncHeadPrice = function (v) {
    var now = this.q('[data-p2g="unit-price"]'), cmp = this.q('[data-p2g="unit-compare"]'), sv = this.q('[data-p2g="unit-save"]');
    if (!now) return;
    now.textContent = v ? this.money(v.price) : '';
    var has = v && v.compare_at_price && v.compare_at_price > v.price;
    cmp.hidden = !has; sv.hidden = !has;
    if (has) { cmp.textContent = this.money(v.compare_at_price); sv.textContent = fmt(this.S.save_today, { pct: Math.round((v.compare_at_price - v.price) / v.compare_at_price * 100) }); }
  };
  Studio.prototype.syncAddLabel = function (total) {
    var p = this.product(), v = this.currentVariant();
    var btn = this.q('[data-p2g="add"]');
    var state = !p ? 'no_product' : (!v ? 'unavailable' : (!v.available ? 'sold_out' : ''));
    btn.setAttribute('aria-disabled', state ? 'true' : 'false');
    btn.querySelector('[data-p2g="add-label"]').textContent = state ? this.S[state] : fmt(this.S.add_price, { price: this.money(total) });
  };
  Studio.prototype.tier = function () { return this.cfg.tiers[this.st.tierIdx] || this.cfg.tiers[0]; };
  Studio.prototype.setTier = function (i) {
    this.st.tierIdx = clamp(i, 0, this.cfg.tiers.length - 1);
    this.qa('[data-tier]').forEach(function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-tier') === i ? 'true' : 'false'); });
    this.syncPrice();
  };
  Studio.prototype.onTierEvent = function (d) {
    var q = +d.qty, i = this.cfg.tiers.map(function (t) { return t.qty; }).indexOf(q);
    if (i >= 0) { this.setTier(i); if (d.scroll !== false && window.p2gCore) window.p2gCore.scrollToHash('#p2g-studio'); }
  };
  Studio.prototype.syncPrice = function () {
    var v = this.currentVariant(), t = this.tier();
    var unit = v ? v.price : 0;
    var orig = unit * t.qty, now = Math.round(orig * (1 - t.pct / 100)), save = orig - now;
    var host = this.q('[data-p2g="price"]');
    host.querySelector('[data-p2g="price-now"]').textContent = v ? this.money(now) : '';
    var o = host.querySelector('[data-p2g="price-orig"]'); o.textContent = v ? this.money(orig) : ''; o.hidden = !(t.pct > 0 && v);
    var s = host.querySelector('[data-p2g="price-save"]'); s.textContent = v && t.pct > 0 ? fmt(this.S.you_save, { amount: this.money(save), pct: t.pct }) : ''; s.hidden = !(t.pct > 0 && v);
    host.querySelector('[data-p2g="price-each"]').textContent = v ? fmt(this.S.per_piece, { price: this.money(Math.round(now / t.qty)) }) : '';
    this.syncAddLabel(now);
  };

  /* ----- view toggles ----- */
  Studio.prototype.setView = function (v) {
    this.st.view = v;
    this.q('[data-p2g="stage"]').setAttribute('data-view', v);
    this.qa('[data-viewbtn]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-viewbtn') === v ? 'true' : 'false'); });
  };

  /* ----- validation + add to cart ----- */
  Studio.prototype.validate = function () {
    var ok = true, S = this.S, st = this.st;
    this.err('form', '');
    if (!st.photos.some(function (p) { return !!p.src; })) { this.err('photos', S.err_photo); ok = false; } else this.err('photos', '');
    if (st.headline.length > this.cfg.headlineMax) { this.err('headline', fmt(S.err_headline, { max: this.cfg.headlineMax })); ok = false; } else this.err('headline', '');
    if (st.subtitle.length > this.cfg.subtitleMax) { this.err('subtitle', fmt(S.err_subtitle, { max: this.cfg.subtitleMax })); ok = false; } else this.err('subtitle', '');
    if (st.tagline.length > this.cfg.taglineMax) { this.err('tagline', fmt(S.err_tagline, { max: this.cfg.taglineMax })); ok = false; } else this.err('tagline', '');
    return ok;
  };
  Studio.prototype.exportPreview = function () {
    var self = this;
    return new Promise(function (resolve) {
      if (self.st.photos.some(function (p) { return p.tainted; })) return resolve(null);
      var W = 1000, H = Math.round(1000 / self.canvasObj().print.ratio);
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      try {
        render(c.getContext('2d'), W, H, self.st, { forExport: true });
        c.toBlob(function (b) { resolve(b ? new File([b], 'p2g-preview.png', { type: 'image/png' }) : null); }, 'image/png');
      } catch (e) { resolve(null); }
    });
  };
  Studio.prototype.add = function () {
    var self = this, btn = this.q('[data-p2g="add"]');
    if (btn.getAttribute('aria-disabled') === 'true' || this.pending) return;
    if (!this.validate()) return;
    var v = this.currentVariant(); if (!v) return;
    this.pending = true; btn.classList.add('is-loading'); btn.setAttribute('aria-busy', 'true');
    this.q('[data-p2g="add-label"]').textContent = this.S.adding;
    var st = this.st, tier = this.tier();
    this.exportPreview().then(function (preview) {
      var fd = new FormData();
      fd.append('id', v.id); fd.append('quantity', tier.qty);
      if (st.occasion) fd.append('properties[Occasion]', st.occasion);
      if (st.headline) fd.append('properties[Top Headline]', st.headline);
      if (st.subtitle) fd.append('properties[Bottom Subtitle]', st.subtitle);
      if (st.tagline) fd.append('properties[Bottom Tagline]', st.tagline);
      fd.append('properties[Glow Color]', st.glowName || st.glow);
      st.photos.forEach(function (p, i) {
        if (!p.src) return;
        if (p.file) fd.append('properties[Photo ' + (i + 1) + ']', p.file, p.file.name);
        else if (p.url) fd.append('properties[Photo ' + (i + 1) + ']', p.url);
      });
      fd.append('properties[_Layout]', JSON.stringify(st.photos.map(function (p) { return { z: +p.zoom.toFixed(2), x: +p.panX.toFixed(1), y: +p.panY.toFixed(1) }; })));
      if (preview) fd.append('properties[_Preview]', preview, 'p2g-preview.png');
      var drawer = document.querySelector('cart-drawer');
      if (drawer && typeof drawer.getSectionsToRender === 'function') {
        fd.append('sections', drawer.getSectionsToRender().map(function (s) { return s.id; }).join(','));
        fd.append('sections_url', window.location.pathname);
      }
      return fetch(self.cfg.addUrl, { method: 'POST', body: fd, headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' } })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res.status || res.errors) { throw new Error(res.description || res.message || self.S.err_add); }
          self.err('form', '');
          var ok = self.q('[data-p2g="success"]'); ok.textContent = self.S.added; ok.hidden = false;
          setTimeout(function () { ok.hidden = true; }, 6000);
          if (typeof publish === 'function' && window.PUB_SUB_EVENTS) {
            publish(PUB_SUB_EVENTS.cartUpdate, { source: 'p2g-studio', productVariantId: v.id, cartData: res });
          } else { document.dispatchEvent(new CustomEvent('cart-drawer:refresh')); }
          if (!preview && st.photos.some(function (p) { return p.tainted; })) self.err('form', self.S.preview_failed);
        });
    }).catch(function (e) { self.err('form', e && e.message ? e.message : self.S.err_add); })
      .then(function () {
        self.pending = false; btn.classList.remove('is-loading'); btn.removeAttribute('aria-busy');
        self.updateVariant(true);
      });
  };

  /* ----- events ----- */
  Studio.prototype.bind = function () {
    var self = this, root = this.root;
    root.addEventListener('click', function (e) {
      var t = e.target.closest('button, [data-p2g]'); if (!t) return;
      var d;
      if ((d = t.getAttribute('data-canvas')) !== null) return self.selectCanvas(+d);
      if ((d = t.getAttribute('data-occasion')) !== null) return self.onPresetEvent({ handle: d, scroll: false });
      if ((d = t.getAttribute('data-alt')) !== null) { self.st.alt = +d; var o = self.occasions.filter(function (x) { return x.handle === self.st.occasionHandle; })[0]; if (o) self.applyOccasionText(o); return; }
      if ((d = t.getAttribute('data-glow')) !== null) { self.st.glow = d; self.st.glowName = t.getAttribute('data-glow-name') || d; self.syncGlow(); return self.draw(); }
      if ((d = t.getAttribute('data-tier')) !== null) return self.setTier(+d);
      if ((d = t.getAttribute('data-viewbtn')) !== null) return self.setView(d);
      if ((d = t.getAttribute('data-adj')) !== null) {
        var card = t.closest('[data-slot]');
        if (card) self.setActive(+card.getAttribute('data-slot'));
        var p = self.st.photos[self.st.active], parts = d.split(':'), key = parts[0], delta = +parts[1];
        return self.adjust(key, p[key] + delta);
      }
      var act = t.getAttribute('data-p2g');
      if (act === 'thumb') return self.setActive(+t.closest('[data-slot]').getAttribute('data-slot'));
      if (act === 'upload') { var row = t.closest('[data-slot]'); self.setActive(+row.getAttribute('data-slot')); return row.querySelector('input[type=file]').click(); }
      if (act === 'remove') { var i = +t.closest('[data-slot]').getAttribute('data-slot'); self.err('slot' + i, ''); return self.loadPhoto(i, ''); }
      if (act === 'add') return self.add();
      if (act === 'reset-photos') { var oc = self.occasions.filter(function (x) { return x.handle === self.st.occasionHandle; })[0] || self.occasions[0]; if (oc) oc.photos.forEach(function (u, i) { self.loadPhoto(i, u || '', { url: u || '' }); }); return self.setActive(0); }
      if (act === 'guide-open') return self.q('[data-p2g="guide"]').showModal();
      if (act === 'guide-close') return self.q('[data-p2g="guide"]').close();
    });
    root.addEventListener('input', function (e) {
      var t = e.target, k = t.getAttribute('data-p2g-range');
      if (k) return self.adjust(k, t.value);
      if (t.matches('[data-p2g="headline"]')) { self.st.headline = t.value; self.syncCounts(); self.draw(); }
      if (t.matches('[data-p2g="subtitle"]')) { self.st.subtitle = t.value; self.syncCounts(); self.draw(); }
      if (t.matches('[data-p2g="tagline"]')) { self.st.tagline = t.value; self.syncCounts(); self.draw(); }
    });
    root.addEventListener('change', function (e) {
      var t = e.target;
      if (t.matches('input[type=file]')) { self.handleFile(+t.closest('[data-slot]').getAttribute('data-slot'), t.files[0]); t.value = ''; }
    });
    root.addEventListener('submit', function (e) { e.preventDefault(); self.add(); });
    var dlg = this.q('[data-p2g="guide"]');
    if (dlg) dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    // drag to pan on the stage
    var cv = this.canvas;
    function pt(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; }
    cv.addEventListener('pointerdown', function (e) {
      var q = pt(e);
      for (var k = DRAW_ORDER.length - 1; k >= 0; k--) {
        var i = DRAW_ORDER[k], r = slotRect(i, cv.width, cv.height);
        if (q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h) {
          self.setActive(i);
          if (self.st.photos[i].img) { self.drag = { i: i, x: q.x, y: q.y, r: r }; cv.setPointerCapture(e.pointerId); cv.classList.add('is-drag'); }
          return;
        }
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!self.drag) return;
      var q = pt(e), d = self.drag, p = self.st.photos[d.i];
      p.panX = clamp(p.panX + (q.x - d.x) / d.r.w * 100, -50, 50); p.panY = clamp(p.panY + (q.y - d.y) / d.r.h * 100, -50, 50);
      d.x = q.x; d.y = q.y; self.syncAdjust(); self.draw();
    });
    function end() { self.drag = null; cv.classList.remove('is-drag'); }
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  };

  function initAll(ctx) {
    (ctx || document).querySelectorAll('[data-p2g-studio]').forEach(function (r) {
      if (BOUND.has(r)) return; BOUND.add(r);
      try { r.__p2g = new Studio(r); } catch (e) { if (window.console) console.error('[p2g-studio]', e); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { initAll(); }); else initAll();
  document.addEventListener('shopify:section:load', function (e) { initAll(e.target); });
  document.addEventListener('shopify:block:select', function (e) {
    var r = e.target.closest && e.target.closest('[data-p2g-studio]'); var s = r && r.__p2g;
    if (!s) return;
    var occ = e.target.getAttribute('data-occasion-block'); if (occ) s.onPresetEvent({ handle: occ, scroll: false });
    var cv = e.target.getAttribute('data-canvas-block'); if (cv !== null && cv !== '') s.selectCanvas(+cv);
  });
})();
