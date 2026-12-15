/* p2g-customiser: full-screen product design editor. Canvas based, no dependencies (heic2any lazy-loaded). */
(function () {
  'use strict';
  var root = document.querySelector('[data-p2g-cz]'); if (!root) return;
  var overlay = root.getAttribute('data-mode') === 'overlay';
  var D = JSON.parse(root.querySelector('[data-p2g-cz-data]').textContent), S = D.strings;
  var W = 1000; /* design width in units */
  function q(n) { return root.querySelector('[data-cz="' + n + '"]'); }
  function qa(s) { return [].slice.call(root.querySelectorAll(s)); }
  var el = { stage: q('stage'), mock: q('mock'), canvas: q('canvas'), msg: q('msg'), title: q('title'), price: q('price'), options: q('options'),
    layers: q('layers'), uploads: q('uploads'), editor: q('editor'), noselect: q('noselect'), nolayers: q('nolayers'), file: q('file'), drop: q('drop'), done: q('done'),
    add: q('add'), addLabel: q('add-label'), qty: q('qty'), undo: q('undo'), redo: q('redo'), uploaderr: q('uploaderr'), swatches: q('swatches'), presets: q('presets') };
  var ctx = el.canvas.getContext('2d');
  var P = null, variant = null, sel = [], area = null, k = 1, ax = 0, ay = 0, H = 1250, dpr = 1;
  var objs = [], imgs = {}, uploads = [], selId = null, nextId = 1, hist = [], hi = -1, dirty = false, guides = null, drag = null, busy = false;
  var colours = {};
  String(D.colourMap || '').split(/\n+/).forEach(function (l) { var m = l.split(':'); if (m.length > 1) colours[m[0].trim().toLowerCase()] = m.slice(1).join(':').trim(); });
  var fmtr = new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency: D.currency });

  function cssColor(name) {
    var n = String(name).toLowerCase().replace(/[^a-z ]/g, '').trim(), w = n.split(/\s+/);
    var c = [n.replace(/\s+/g, ''), w[0], w[w.length - 1]];
    for (var i = 0; i < c.length; i++) if (c[i] && CSS.supports('color', c[i])) return c[i];
    return '#d4d4d8';
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fixUrl(u) { return u && u.indexOf('//') === 0 ? 'https:' + u : u; }
  function say(t) { el.msg.textContent = t || ''; el.msg.hidden = !t; clearTimeout(say.t); if (t) say.t = setTimeout(function () { el.msg.hidden = true; fit(); }, 5000); fit(); }

  /* ---------- product ---------- */
  var params = new URLSearchParams(location.search);
  function optName(o) { return typeof o === 'string' ? o : o.name; }
  function loadProduct(h, vid) {
    h = h || params.get('product'); vid = +(vid || params.get('variant'));
    if (!h) return fail();
    fetch('/products/' + encodeURIComponent(h) + '.js', { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (p) {
        P = p;
        variant = p.variants.filter(function (v) { return v.id === vid; })[0] || p.variants.filter(function (v) { return v.available; })[0] || p.variants[0];
        sel = [variant.option1, variant.option2, variant.option3].slice(0, p.options.length);
        pickArea(); el.title.textContent = p.title; renderOptions(); setMock(); showPrice();
        fonts(); seedPresets(); renderEditorFonts(); renderLayers();
      }).catch(fail);
  }
  function fail() { el.title.textContent = S.noProduct; el.add.disabled = true; var a = document.createElement('a'); a.href = D.shopUrl; a.textContent = 'Browse products'; a.style.cssText = 'margin-left:8px;color:var(--p2g-accent)'; el.title.parentNode.appendChild(a); }
  function pickArea() {
    var hay = (P.handle + ' ' + (P.type || '') + ' ' + P.title).toLowerCase();
    area = { top: +D.area.top, left: +D.area.left, width: +D.area.width, ratio: parseFloat(D.area.ratio) || .8 };
    String(D.areaMap || '').split(/\n+/).some(function (l) {
      var m = l.split(':'); if (m.length < 2) return false;
      var key = m[0].trim().toLowerCase(), v = m[1].split(',').map(parseFloat);
      if (key && hay.indexOf(key) > -1 && v.length >= 4 && v.every(function (x) { return !isNaN(x); })) { area = { top: v[0], left: v[1], width: v[2], ratio: v[3] }; return true; }
      return false;
    });
    H = W / area.ratio;
  }
  function curVariant() {
    return P.variants.filter(function (v) { return sel.every(function (s, i) { return v['option' + (i + 1)] === s; }); })[0];
  }
  function mockUrl() {
    var u = null;
    if (D.mockupIndex > 0 && P.images && P.images[D.mockupIndex - 1]) u = P.images[D.mockupIndex - 1];
    else if (variant && variant.featured_image) u = variant.featured_image.src;
    else u = P.featured_image || (P.images && P.images[0]);
    if (u && typeof u === 'object') u = u.src;
    u = fixUrl(u); if (!u) return '';
    return u + (u.indexOf('?') > -1 ? '&' : '?') + 'width=1400';
  }
  function setMock() {
    var u = mockUrl(); if (!u) { fit(); return; }
    var im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = function () { el.mock.src = u; el.stage.dataset.ratio = im.naturalWidth / im.naturalHeight; fit(); };
    im.onerror = function () { el.mock.src = u; el.stage.dataset.ratio = .8; fit(); };
    im.src = u;
  }
  function showPrice() { if (variant) el.price.textContent = fmtr.format(variant.price / 100) + (variant.available ? '' : ' · sold out'); }
  function renderOptions() {
    el.options.innerHTML = '';
    P.options.forEach(function (o, i) {
      var name = optName(o), vals = o.values || [], isCol = /colou?r/i.test(name);
      var wrap = document.createElement('div'); wrap.className = 'p2g-cz__opt';
      wrap.innerHTML = '<p>' + name + ': <b></b></p><div class="p2g-cz__choices" role="radiogroup"></div>';
      wrap.querySelector('b').textContent = sel[i];
      var box = wrap.querySelector('.p2g-cz__choices');
      vals.forEach(function (val) {
        var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio');
        var on = val === sel[i]; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', on);
        var test = sel.slice(); test[i] = val;
        var ok = P.variants.some(function (x) { return x.available && test.every(function (t, j) { return x['option' + (j + 1)] === t; }); });
        if (!ok) b.classList.add('is-unavailable');
        if (isCol) { b.className += ' sw'; b.title = val; b.setAttribute('aria-label', val); var s = document.createElement('i'); s.style.setProperty('--c', colours[val.toLowerCase()] || cssColor(val)); b.appendChild(s); }
        else b.textContent = val;
        b.addEventListener('click', function () {
          sel[i] = val; var v = curVariant();
          if (!v) { var t = P.variants.filter(function (x) { return x['option' + (i + 1)] === val; })[0]; if (t) { variant = t; sel = [t.option1, t.option2, t.option3].slice(0, P.options.length); } }
          else variant = v;
          renderOptions(); showPrice(); setMock();
          if (!overlay) { var u = new URL(location.href); u.searchParams.set('variant', variant.id); history.replaceState(null, '', u); }
        });
        box.appendChild(b);
      });
      el.options.appendChild(wrap);
    });
  }

  /* ---------- layout ---------- */
  function fit() {
    var wrap = el.stage.parentNode, r = parseFloat(el.stage.dataset.ratio) || .8;
    var aw = wrap.clientWidth, ah = wrap.clientHeight - (el.msg.hidden ? 0 : 44);
    if (aw < 20 || ah < 20) return;
    var w = Math.min(aw, ah * r), h = w / r;
    el.stage.style.width = w + 'px'; el.stage.style.height = h + 'px';
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    el.canvas.width = Math.round(w * dpr); el.canvas.height = Math.round(h * dpr);
    if (area) { var aW = w * area.width / 100; k = aW / W; ax = w * area.left / 100; ay = h * area.top / 100; }
    render();
  }
  window.addEventListener('resize', fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(el.stage.parentNode);

  /* ---------- fonts ---------- */
  function fontStr(o, size) { return (o.italic ? 'italic ' : '') + (o.bold ? '700 ' : '400 ') + (size || o.size) + 'px "' + o.font + '", sans-serif'; }
  function fonts() { if (document.fonts) document.fonts.ready.then(render); }
  function ensureFont(o) { if (document.fonts && document.fonts.load) document.fonts.load(fontStr(o, 40), o.text || 'A').then(render); }
  var mctx = document.createElement('canvas').getContext('2d');

  /* ---------- text layout ---------- */
  function textInfo(o) {
    var txt = o.upper ? o.text.toUpperCase() : o.text, lines = txt.split('\n'), lh = o.size * 1.15;
    mctx.font = fontStr(o);
    var widths = lines.map(function (l) { return lineWidth(l, o); }), mw = Math.max.apply(null, widths.concat([1]));
    var curve = lines.length === 1 ? (o.curve || 0) : 0, w = mw, h = lines.length * lh, cy = 0;
    if (curve) {
      var th = Math.abs(curve) / 100 * Math.PI, R = mw / th, sag = R * (1 - Math.cos(th / 2));
      w = Math.max(2 * R * Math.sin(Math.min(th / 2, Math.PI / 2)), 1) + o.size * .6; h = lh + sag; cy = (curve > 0 ? 1 : -1) * sag / 2;
    }
    return { lines: lines, lh: lh, widths: widths, mw: mw, curve: curve, w: w + o.strokeW * 2, h: h + o.strokeW * 2, cy: cy };
  }
  function lineWidth(l, o) {
    if (!o.spacing) return mctx.measureText(l).width;
    var t = 0; for (var i = 0; i < l.length; i++) t += mctx.measureText(l[i]).width; return t + o.spacing * Math.max(l.length - 1, 0);
  }
  function drawLine(c, l, x, y, o, w) {
    if (!o.spacing) {
      if (o.strokeW) { c.strokeText(l, x, y); } c.fillText(l, x, y); return;
    }
    var cx = x - w / 2; c.textAlign = 'left';
    for (var i = 0; i < l.length; i++) { if (o.strokeW) c.strokeText(l[i], cx, y); c.fillText(l[i], cx, y); cx += c.measureText(l[i]).width + o.spacing; }
    c.textAlign = 'center';
  }
  function drawText(c, o, info) {
    c.font = fontStr(o); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.miterLimit = 2;
    c.fillStyle = o.color; c.strokeStyle = o.stroke; c.lineWidth = o.strokeW * 2;
    if (info.curve) {
      var l = info.lines[0], th = Math.abs(info.curve) / 100 * Math.PI, R = info.mw / th, s = info.curve > 0 ? 1 : -1, pos = 0;
      for (var i = 0; i < l.length; i++) {
        var cw = c.measureText(l[i]).width, mid = pos + cw / 2, a = mid / info.mw * th - th / 2;
        c.save(); c.translate(R * Math.sin(a), s * R * (1 - Math.cos(a))); c.rotate(s * a);
        if (o.strokeW) c.strokeText(l[i], 0, 0); c.fillText(l[i], 0, 0); c.restore();
        pos += cw + (o.spacing || 0);
      }
      return;
    }
    var y0 = -(info.lines.length * info.lh) / 2 + info.lh / 2;
    info.lines.forEach(function (l, i) { drawLine(c, l, 0, y0 + i * info.lh, o, info.widths[i]); });
  }

  /* ---------- image processing ---------- */
  function baseCanvas(o) {
    var im = imgs[o.imgId]; if (!im) return null;
    var key = o.filter || 'none';
    if (o._base && o._baseKey === key) return o._base;
    var src = im.el, sc = Math.min(1, 2000 / Math.max(src.naturalWidth, src.naturalHeight));
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.naturalWidth * sc)); c.height = Math.max(1, Math.round(src.naturalHeight * sc));
    var x = c.getContext('2d'); x.drawImage(src, 0, 0, c.width, c.height);
    if (key !== 'none') {
      var d = x.getImageData(0, 0, c.width, c.height), a = d.data;
      for (var i = 0; i < a.length; i += 4) {
        var r = a[i], g = a[i + 1], b = a[i + 2], l = .299 * r + .587 * g + .114 * b;
        if (key === 'bw') { a[i] = a[i + 1] = a[i + 2] = l; }
        else if (key === 'sepia') { a[i] = Math.min(255, .393 * r + .769 * g + .189 * b); a[i + 1] = Math.min(255, .349 * r + .686 * g + .168 * b); a[i + 2] = Math.min(255, .272 * r + .534 * g + .131 * b); }
        else if (key === 'vintage') { a[i] = Math.min(255, l * .5 + r * .6 + 14); a[i + 1] = Math.min(255, l * .5 + g * .5 + 6); a[i + 2] = Math.min(255, l * .5 + b * .35); }
        else if (key === 'pop') { a[i] = clamp((r - 128) * 1.25 + 128 + (r - l) * .5, 0, 255); a[i + 1] = clamp((g - 128) * 1.25 + 128 + (g - l) * .5, 0, 255); a[i + 2] = clamp((b - 128) * 1.25 + 128 + (b - l) * .5, 0, 255); }
      }
      x.putImageData(d, 0, 0);
    }
    o._base = c; o._baseKey = key; o._final = null; return c;
  }
  function imgCanvas(o) {
    var b = baseCanvas(o); if (!b) return null;
    var f = o.feather || 0; if (!f) return b;
    if (o._final && o._finalKey === f) return o._final;
    var c = document.createElement('canvas'); c.width = b.width; c.height = b.height; var x = c.getContext('2d'); x.drawImage(b, 0, 0);
    var fr = f / 100 * .5; x.globalCompositeOperation = 'destination-in';
    [[1, 0], [0, 1]].forEach(function (ax_) {
      var g = x.createLinearGradient(0, 0, ax_[0] * c.width, ax_[1] * c.height);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(fr, 'rgba(0,0,0,1)'); g.addColorStop(1 - fr, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    });
    o._final = c; o._finalKey = f; return c;
  }

  /* ---------- drawing ---------- */
  function box(o) {
    if (o.type === 'image') return { w: o.w, h: o.h, cy: 0 };
    var i = textInfo(o); return { w: i.w, h: i.h, cy: i.cy, info: i };
  }
  function drawObj(c, o, scale, ox, oy) {
    if (o.hidden) return;
    c.save(); c.translate(ox + o.x * scale, oy + o.y * scale); c.rotate(o.rot || 0); c.scale(scale, scale); c.globalAlpha = o.opacity == null ? 1 : o.opacity;
    if (o.type === 'image') { var ic = imgCanvas(o); if (ic) { if (o.flip) c.scale(-1, 1); c.drawImage(ic, -o.w / 2, -o.h / 2, o.w, o.h); } }
    else drawText(c, o, textInfo(o));
    c.restore();
  }
  function render() {
    if (!area) return;
    var cw = el.canvas.width, ch = el.canvas.height; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch);
    ctx.scale(dpr, dpr);
    ctx.save(); ctx.beginPath(); ctx.rect(ax, ay, W * k, H * k); ctx.clip();
    objs.forEach(function (o) { drawObj(ctx, o, k, ax, ay); });
    ctx.restore();
    /* print area */
    ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeRect(ax + .5, ay + .5, W * k, H * k);
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineDashOffset = 5.5; ctx.strokeRect(ax + .5, ay + .5, W * k, H * k); ctx.restore();
    if (guides) { ctx.save(); ctx.strokeStyle = '#ec4899'; ctx.lineWidth = 1; ctx.beginPath(); if (guides.v) { ctx.moveTo(ax + W * k / 2, ay); ctx.lineTo(ax + W * k / 2, ay + H * k); } if (guides.h) { ctx.moveTo(ax, ay + H * k / 2); ctx.lineTo(ax + W * k, ay + H * k / 2); } ctx.stroke(); ctx.restore(); }
    var s = byId(selId); if (s && !s.hidden) drawHandles(s);
  }
  function drawHandles(o) {
    var b = box(o), hw = b.w / 2, hh = b.h / 2, cy = b.cy;
    ctx.save(); ctx.translate(ax + o.x * k, ay + o.y * k); ctx.rotate(o.rot || 0);
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5; ctx.strokeRect(-hw * k, (cy - hh) * k, b.w * k, b.h * k);
    ctx.beginPath(); ctx.moveTo(0, (cy - hh) * k); ctx.lineTo(0, (cy - hh) * k - 26); ctx.stroke();
    ctx.fillStyle = '#fff';
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) { ctx.beginPath(); ctx.rect(p[0] * hw * k - 6, (cy + p[1] * hh) * k - 6, 12, 12); ctx.fill(); ctx.stroke(); });
    ctx.beginPath(); ctx.arc(0, (cy - hh) * k - 26, 8, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /* ---------- model ---------- */
  function byId(id) { return objs.filter(function (o) { return o.id === id; })[0]; }
  function addObj(o) { o.id = nextId++; objs.push(o); select(o.id); commit(); return o; }
  function addImage(imgId) {
    var im = imgs[imgId], r = im.el.naturalWidth / im.el.naturalHeight, w = W * .7, h = w / r;
    if (h > H * .7) { h = H * .7; w = h * r; }
    addObj({ type: 'image', imgId: imgId, x: W / 2, y: H / 2, w: w, h: h, rot: 0, flip: false, opacity: 1, filter: 'none', feather: 0, name: im.name });
  }
  function addText(props) {
    var o = { type: 'text', text: S.yourText || 'YOUR TEXT', font: D.fonts[0] || 'Bungee', size: 130, color: '#ffffff', stroke: '#111111', strokeW: 4, spacing: 0, curve: 0, bold: false, italic: false, upper: false, x: W / 2, y: H * .2, rot: 0, opacity: 1 };
    for (var p in props) o[p] = props[p];
    ensureFont(o); addObj(o); tab('edit');
    var ta = root.querySelector('[data-cz-prop="text"]'); if (ta && window.innerWidth > 899) { ta.focus(); ta.select(); }
  }
  function select(id) {
    selId = id; syncEditor(); renderLayers(); render();
    if (id && !tab.locked) { var o = byId(id); if (o && curTab !== 'edit' && curTab !== 'layers') tab('edit'); }
  }
  function serial() { return JSON.stringify(objs.map(function (o) { var c = {}; for (var k_ in o) if (k_.charAt(0) !== '_') c[k_] = o[k_]; return c; })); }
  function commit() {
    dirty = true; hist = hist.slice(0, hi + 1); hist.push(serial()); if (hist.length > 60) hist.shift(); hi = hist.length - 1; syncUndo();
    renderLayers(); render();
  }
  function restore(s) { objs = JSON.parse(s); if (!byId(selId)) selId = null; syncEditor(); renderLayers(); render(); syncUndo(); objs.forEach(function (o) { if (o.type === 'text') ensureFont(o); }); }
  function syncUndo() { el.undo.disabled = hi <= 0; el.redo.disabled = hi >= hist.length - 1; }
  el.undo.addEventListener('click', function () { if (hi > 0) { hi--; restore(hist[hi]); } });
  el.redo.addEventListener('click', function () { if (hi < hist.length - 1) { hi++; restore(hist[hi]); } });
  hist = ['[]']; hi = 0; syncUndo();

  /* ---------- tabs ---------- */
  var curTab = 'upload';
  function tab(n) {
    curTab = n;
    qa('[data-cz-tab]').forEach(function (b) { var on = b.getAttribute('data-cz-tab') === n; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    qa('[data-cz-pane]').forEach(function (p) { p.hidden = p.getAttribute('data-cz-pane') !== n; });
  }
  qa('[data-cz-tab]').forEach(function (b) { b.addEventListener('click', function () { tab(b.getAttribute('data-cz-tab')); }); });

  /* ---------- uploads ---------- */
  function loadHeic() {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = D.heicSrc; s.async = true; s.onload = function () { window.heic2any ? res(window.heic2any) : rej(); }; s.onerror = rej; document.head.appendChild(s); });
  }
  function isHeic(f) { return /heic|heif/i.test(f.type) || /\.hei[cf]$/i.test(f.name); }
  function uerr(t) { el.uploaderr.textContent = t || ''; el.uploaderr.hidden = !t; }
  function handleFiles(list) {
    uerr('');
    [].slice.call(list).forEach(function (f) {
      if (uploads.length >= D.maxUploads) { uerr(S.limit); return; }
      var p = isHeic(f) ? loadHeic().then(function (h) { return h({ blob: f, toType: 'image/jpeg', quality: .92 }); }).then(function (b) { b = [].concat(b)[0]; return new File([b], f.name.replace(/\.hei[cf]$/i, '.jpg'), { type: 'image/jpeg' }); }) : Promise.resolve(f);
      p.then(function (file) {
        if (!/^image\//.test(file.type)) throw 0;
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
          var id = 'u' + (nextId++); imgs[id] = { el: im, file: file, url: url, name: file.name.replace(/\.[^.]+$/, '').slice(0, 24) };
          uploads.push(id); renderUploads(); addImage(id);
        };
        im.onerror = function () { uerr('That file could not be read.'); };
        im.src = url;
      }).catch(function () { uerr('That file could not be used. Try a JPG or PNG.'); });
    });
    el.file.value = '';
  }
  el.file.addEventListener('change', function () { handleFiles(el.file.files); });
  ['dragover', 'dragenter'].forEach(function (e) { el.drop.addEventListener(e, function (ev) { ev.preventDefault(); el.drop.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (e) { el.drop.addEventListener(e, function (ev) { ev.preventDefault(); el.drop.classList.remove('is-over'); }); });
  el.drop.addEventListener('drop', function (ev) { if (ev.dataTransfer && ev.dataTransfer.files) handleFiles(ev.dataTransfer.files); });
  el.stage.addEventListener('dragover', function (e) { e.preventDefault(); });
  el.stage.addEventListener('drop', function (e) { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); });
  function renderUploads() {
    el.uploads.innerHTML = '';
    uploads.forEach(function (id) {
      var b = document.createElement('button'); b.type = 'button'; b.title = 'Add again'; var i = document.createElement('img'); i.src = imgs[id].url; i.alt = imgs[id].name; b.appendChild(i);
      b.addEventListener('click', function () { addImage(id); }); el.uploads.appendChild(b);
    });
  }

  /* ---------- text presets ---------- */
  var PRESETS = [
    { label: 'BOOTLEG', font: 'Bungee', color: '#7DD3FC', stroke: '#1E3A8A', strokeW: 7, size: 150, upper: true },
    { label: 'Script', font: 'Pacifico', color: '#F0ABFC', stroke: '#581C87', strokeW: 5, size: 120 },
    { label: 'HEADLINE', font: 'Anton', color: '#FFFFFF', stroke: '#111111', strokeW: 6, size: 160, upper: true },
    { label: 'Marker', font: 'Permanent Marker', color: '#FACC15', stroke: '#111111', strokeW: 4, size: 110 }
  ];
  function seedPresets() {
    el.presets.innerHTML = '';
    PRESETS.forEach(function (p) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = p.label;
      b.style.fontFamily = '"' + p.font + '", sans-serif'; b.style.color = p.color; b.style.webkitTextStroke = '1px ' + p.stroke;
      b.addEventListener('click', function () { var o = {}; for (var x in p) if (x !== 'label') o[x] = p[x]; o.text = p.label; if (D.fonts.indexOf(p.font) < 0 && D.fonts[0]) o.font = D.fonts[0]; addText(o); });
      el.presets.appendChild(b);
    });
    var sw = D.swatches.split(',');
    el.swatches.innerHTML = '';
    sw.forEach(function (c) { c = c.trim(); if (!c) return; var b = document.createElement('button'); b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', c); b.addEventListener('click', function () { var o = byId(selId); if (o && o.type === 'text') { o.color = c; syncEditor(); render(); commit(); } }); el.swatches.appendChild(b); });
  }
  q('addtext').addEventListener('click', function () { addText({}); });
  function renderEditorFonts() {
    var s = root.querySelector('[data-cz-prop="font"]'); s.innerHTML = '';
    D.fonts.forEach(function (f) { f = f.trim(); if (!f) return; var o = document.createElement('option'); o.value = f; o.textContent = f; o.style.fontFamily = '"' + f + '"'; s.appendChild(o); });
  }

  /* ---------- editor panel ---------- */
  function propEls() { return qa('[data-cz-prop]'); }
  function syncEditor() {
    var o = byId(selId); el.editor.hidden = !o; el.noselect.hidden = !!o; if (!o) return;
    qa('[data-only]').forEach(function (n) { n.hidden = n.getAttribute('data-only') !== o.type; });
    propEls().forEach(function (inp) {
      var p = inp.getAttribute('data-cz-prop'), v;
      if (p === 'rotDeg') v = Math.round((o.rot || 0) * 180 / Math.PI); else if (p === 'opacity') v = Math.round((o.opacity == null ? 1 : o.opacity) * 100); else v = o[p];
      if (v === undefined) return;
      if (inp.type === 'checkbox') inp.checked = !!v; else if (document.activeElement !== inp || inp.tagName === 'SELECT') inp.value = v;
    });
  }
  propEls().forEach(function (inp) {
    var p = inp.getAttribute('data-cz-prop');
    function apply() {
      var o = byId(selId); if (!o) return;
      var v = inp.type === 'checkbox' ? inp.checked : inp.value;
      if (p === 'rotDeg') o.rot = (+v) * Math.PI / 180;
      else if (p === 'opacity') o.opacity = (+v) / 100;
      else if (['size', 'strokeW', 'spacing', 'curve', 'feather'].indexOf(p) > -1) o[p] = +v;
      else o[p] = v;
      if (p === 'font' || p === 'bold' || p === 'italic') ensureFont(o);
      if (p === 'filter') { o._base = null; o._final = null; }
      render(); renderLayers();
    }
    inp.addEventListener('input', apply); inp.addEventListener('change', function () { apply(); commit(); });
  });
  function act(n, fn) { q(n).addEventListener('click', function () { var o = byId(selId); if (o) fn(o); }); }
  act('dup', function (o) { var c = JSON.parse(JSON.stringify(Object.keys(o).reduce(function (a, x) { if (x.charAt(0) !== '_') a[x] = o[x]; return a; }, {}))); c.x += 30; c.y += 30; c.name = o.name; addObj(c); });
  act('front', function (o) { objs.splice(objs.indexOf(o), 1); objs.push(o); commit(); });
  act('back', function (o) { objs.splice(objs.indexOf(o), 1); objs.unshift(o); commit(); });
  act('center', function (o) { o.x = W / 2; o.y = H / 2; syncEditor(); commit(); });
  act('flip', function (o) { o.flip = !o.flip; commit(); });
  act('del', function (o) { remove(o.id); });
  function remove(id) { objs = objs.filter(function (o) { return o.id !== id; }); if (selId === id) selId = null; syncEditor(); commit(); }

  /* ---------- layers ---------- */
  function renderLayers() {
    el.layers.innerHTML = ''; el.nolayers.hidden = objs.length > 0;
    objs.slice().reverse().forEach(function (o) {
      var li = document.createElement('li'); if (o.id === selId) li.className = 'is-sel';
      var th;
      if (o.type === 'image' && imgs[o.imgId]) { th = document.createElement('img'); th.src = imgs[o.imgId].url; th.alt = ''; } else { th = document.createElement('span'); th.textContent = 'T'; }
      th.className = 'th';
      var nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = o.type === 'text' ? (o.text || 'Text').replace(/\n/g, ' ') : (o.name || 'Photo');
      li.appendChild(th); li.appendChild(nm);
      function btn(t, label, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-label', label); b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); li.appendChild(b); }
      btn(o.hidden ? '○' : '●', 'Show or hide', function () { o.hidden = !o.hidden; commit(); });
      btn('↑', 'Move up', function () { var i = objs.indexOf(o); if (i < objs.length - 1) { objs.splice(i, 1); objs.splice(i + 1, 0, o); commit(); } });
      btn('↓', 'Move down', function () { var i = objs.indexOf(o); if (i > 0) { objs.splice(i, 1); objs.splice(i - 1, 0, o); commit(); } });
      btn('✕', 'Delete', function () { remove(o.id); });
      li.addEventListener('click', function () { selId = o.id; syncEditor(); renderLayers(); render(); });
      el.layers.appendChild(li);
    });
  }

  /* ---------- pointer interaction ---------- */
  function pt(e) { var r = el.canvas.getBoundingClientRect(); return { px: e.clientX - r.left, py: e.clientY - r.top }; }
  function toU(p) { return { x: (p.px - ax) / k, y: (p.py - ay) / k }; }
  function local(o, u) { var dx = u.x - o.x, dy = u.y - o.y, c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0); return { x: dx * c + dy * s, y: -dx * s + dy * c }; }
  function hitHandle(o, u) {
    var b = box(o), l = local(o, u), r = 14 / k, hw = b.w / 2, hh = b.h / 2;
    if (Math.hypot(l.x, l.y - (b.cy - hh - 26 / k)) < r) return 'rot';
    var cs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (var i = 0; i < 4; i++) if (Math.abs(l.x - cs[i][0] * hw) < r && Math.abs(l.y - (b.cy + cs[i][1] * hh)) < r) return 'scale';
    return null;
  }
  function hitObj(u) {
    for (var i = objs.length - 1; i >= 0; i--) {
      var o = objs[i]; if (o.hidden) continue;
      var b = box(o), l = local(o, u);
      if (Math.abs(l.x) <= b.w / 2 && Math.abs(l.y - b.cy) <= b.h / 2) return o;
    }
    return null;
  }
  el.canvas.addEventListener('pointerdown', function (e) {
    if (!area) return; var p = pt(e), u = toU(p), s = byId(selId), mode = null, o = null;
    if (s && !s.hidden) { var h = hitHandle(s, u); if (h) { mode = h; o = s; } }
    if (!o) { o = hitObj(u); mode = o ? 'move' : null; }
    if (!o) { if (selId) { selId = null; syncEditor(); renderLayers(); render(); } return; }
    if (o.id !== selId) { selId = o.id; syncEditor(); renderLayers(); }
    drag = { mode: mode, o: o, u0: u, x0: o.x, y0: o.y, w0: o.w, h0: o.h, size0: o.size, sw0: o.strokeW, sp0: o.spacing, rot0: o.rot || 0, d0: Math.hypot(u.x - o.x, u.y - o.y) || 1, moved: false };
    el.canvas.setPointerCapture(e.pointerId); e.preventDefault(); render();
  });
  el.canvas.addEventListener('pointermove', function (e) {
    var p = pt(e), u = toU(p);
    if (!drag) {
      var s = byId(selId), h = s && !s.hidden ? hitHandle(s, u) : null;
      el.canvas.style.cursor = h === 'rot' ? 'grab' : h === 'scale' ? 'nwse-resize' : hitObj(u) ? 'move' : 'default'; return;
    }
    var o = drag.o; drag.moved = true;
    if (drag.mode === 'move') {
      var nx = drag.x0 + (u.x - drag.u0.x), ny = drag.y0 + (u.y - drag.u0.y); guides = null;
      if (Math.abs(nx - W / 2) < 9) { nx = W / 2; guides = { v: 1 }; }
      if (Math.abs(ny - H / 2) < 9) { ny = H / 2; guides = guides || {}; guides.h = 1; }
      o.x = nx; o.y = ny;
    } else if (drag.mode === 'scale') {
      var f = clamp(Math.hypot(u.x - o.x, u.y - o.y) / drag.d0, .05, 30);
      if (o.type === 'image') { o.w = drag.w0 * f; o.h = drag.h0 * f; } else { o.size = clamp(drag.size0 * f, 12, 600); o.strokeW = drag.sw0 * f; o.spacing = drag.sp0 * f; }
    } else if (drag.mode === 'rot') {
      var a = Math.atan2(u.y - o.y, u.x - o.x) + Math.PI / 2;
      if (Math.abs(a) < .07 || Math.abs(Math.abs(a) - Math.PI) < .07) a = Math.abs(a) < 1 ? 0 : Math.PI; o.rot = a;
    }
    render();
  });
  function up() { if (!drag) return; var m = drag.moved; drag = null; guides = null; if (m) { syncEditor(); commit(); } else render(); }
  el.canvas.addEventListener('pointerup', up); el.canvas.addEventListener('pointercancel', up);
  el.canvas.addEventListener('dblclick', function (e) { var o = hitObj(toU(pt(e))); if (o && o.type === 'text') { selId = o.id; syncEditor(); tab('edit'); var ta = root.querySelector('[data-cz-prop="text"]'); ta.focus(); ta.select(); } });
  el.canvas.addEventListener('wheel', function (e) { var o = byId(selId); if (!o || !e.ctrlKey && !e.altKey) return; e.preventDefault(); var f = e.deltaY < 0 ? 1.05 : .95; if (o.type === 'image') { o.w *= f; o.h *= f; } else o.size = clamp(o.size * f, 12, 600); render(); }, { passive: false });
  document.addEventListener('keydown', function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    var typing = /INPUT|TEXTAREA|SELECT/.test(tag) && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox';
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { if (typing) return; e.preventDefault(); (e.shiftKey ? el.redo : el.undo).click(); return; }
    if (typing) return; var o = byId(selId); if (!o) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(o.id); }
    else if (/^Arrow/.test(e.key)) { e.preventDefault(); var d = e.shiftKey ? 10 : 2; if (e.key === 'ArrowLeft') o.x -= d; if (e.key === 'ArrowRight') o.x += d; if (e.key === 'ArrowUp') o.y -= d; if (e.key === 'ArrowDown') o.y += d; render(); clearTimeout(restore.t); restore.t = setTimeout(commit, 400); }
  });

  /* ---------- quantity, close ---------- */
  q('qminus').addEventListener('click', function () { el.qty.value = Math.max(1, (+el.qty.value || 1) - 1); });
  q('qplus').addEventListener('click', function () { el.qty.value = Math.min(99, (+el.qty.value || 1) + 1); });
  q('close').addEventListener('click', function (e) {
    e.preventDefault();
    if (dirty && !confirm('Leave the customiser? Your design will be lost.')) return;
    if (overlay) { closeOverlay(); return; }
    dirty = false;
    var same = document.referrer && new URL(document.referrer).origin === location.origin;
    if (same && history.length > 1) history.back(); else location.href = P ? '/products/' + P.handle : D.shopUrl;
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  q('again').addEventListener('click', function () { el.done.hidden = true; });

  /* ---------- export + cart ---------- */
  function renderTo(w, withMock, mockImg) {
    var c = document.createElement('canvas'), sc, x;
    if (withMock) {
      var r = parseFloat(el.stage.dataset.ratio) || .8; c.width = w; c.height = Math.round(w / r); x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(mockImg, 0, 0, c.width, c.height);
      sc = (c.width * area.width / 100) / W; x.save(); x.beginPath(); x.rect(c.width * area.left / 100, c.height * area.top / 100, W * sc, H * sc); x.clip();
      objs.forEach(function (o) { drawObj(x, o, sc, c.width * area.left / 100, c.height * area.top / 100); }); x.restore();
    } else {
      sc = w / W; c.width = w; c.height = Math.round(H * sc); x = c.getContext('2d');
      objs.forEach(function (o) { drawObj(x, o, sc, 0, 0); });
    }
    return c;
  }
  function blobOf(c, name) { return new Promise(function (res) { try { c.toBlob(function (b) { res(b ? new File([b], name, { type: 'image/png' }) : null); }, 'image/png'); } catch (e) { res(null); } }); }
  function exportPreview() {
    return new Promise(function (res) {
      var im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = function () { try { blobOf(renderTo(1000, true, im), 'p2g-preview.png').then(res); } catch (e) { res(null); } };
      im.onerror = function () { res(null); }; im.src = el.mock.src;
    });
  }
  el.add.addEventListener('click', function () {
    if (busy || !P || !variant) return;
    var live = objs.filter(function (o) { return !o.hidden; });
    if (!live.length) { say(S.needDesign); return; }
    if (!variant.available) { say('This option is sold out.'); return; }
    busy = true; el.add.classList.add('is-loading'); el.addLabel.textContent = S.adding; selId = null; render();
    var printC; try { printC = renderTo(2400, false); } catch (e) { printC = null; }
    Promise.all([printC ? blobOf(printC, 'p2g-print-file.png') : null, exportPreview()]).then(function (r) {
      var fd = new FormData(); fd.append('id', variant.id); fd.append('quantity', Math.max(1, +el.qty.value || 1));
      if (r[0]) fd.append('properties[Print file]', r[0], 'p2g-print-file.png');
      if (r[1]) fd.append('properties[_Preview]', r[1], 'p2g-preview.png');
      var used = []; live.forEach(function (o) { if (o.type === 'image' && used.indexOf(o.imgId) < 0) used.push(o.imgId); });
      used.slice(0, 6).forEach(function (id, i) { var f = imgs[id].file; if (f) fd.append('properties[Photo ' + (i + 1) + ']', f, f.name); });
      var texts = live.filter(function (o) { return o.type === 'text'; }).map(function (o) { return o.text.replace(/\n/g, ' / '); });
      if (texts.length) fd.append('properties[Text]', texts.join(' | ').slice(0, 200));
      fd.append('properties[_Layout]', JSON.stringify(live.map(function (o) { return o.type === 'text' ? { t: 'text', text: o.text, font: o.font, size: Math.round(o.size), color: o.color, x: Math.round(o.x), y: Math.round(o.y), r: +(o.rot || 0).toFixed(2) } : { t: 'img', x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), h: Math.round(o.h), r: +(o.rot || 0).toFixed(2), f: o.filter }; })));
      return fetch(D.addUrl, { method: 'POST', body: fd, headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } })
        .then(function (res) { return res.json(); })
        .then(function (res) {
          if (res.status || res.errors) throw new Error(res.description || res.message || 'Could not add to bag.');
          dirty = false; el.done.hidden = false;
          if (typeof publish === 'function' && window.PUB_SUB_EVENTS) { try { publish(PUB_SUB_EVENTS.cartUpdate, { source: 'p2g-customiser', productVariantId: variant.id, cartData: res }); } catch (e) {} }
        });
    }).catch(function (e) { say(e && e.message ? e.message : 'Could not add to bag.'); })
      .then(function () { busy = false; el.add.classList.remove('is-loading'); el.addLabel.textContent = S.add; render(); });
  });

  function closeOverlay() { root.hidden = true; document.body.classList.remove('p2g-cz-open'); el.done.hidden = true; }
  window.p2gCustomiser = {
    open: function (handle, vid) {
      root.hidden = false; document.body.classList.add('p2g-cz-open');
      if (!P || P.handle !== handle) { loadProduct(handle, vid); }
      else if (vid) { var v = P.variants.filter(function (x) { return x.id === +vid; })[0]; if (v) { variant = v; sel = [v.option1, v.option2, v.option3].slice(0, P.options.length); renderOptions(); showPrice(); setMock(); } }
      requestAnimationFrame(function () { fit(); setTimeout(fit, 80); });
    },
    close: closeOverlay
  };
  tab('upload');
  if (!overlay) { document.body.classList.add('p2g-cz-open'); loadProduct(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (!el.done.hidden) el.done.hidden = true; } });
})();
