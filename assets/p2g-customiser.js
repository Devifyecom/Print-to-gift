/* p2g-customiser: full-screen product design editor. Canvas based, no dependencies (heic2any lazy-loaded). */
(function () {
  'use strict';
  var root = document.querySelector('[data-p2g-cz]'); if (!root) return;
  var overlay = root.getAttribute('data-mode') === 'overlay';
  var D = JSON.parse(root.querySelector('[data-p2g-cz-data]').textContent), S = D.strings;
  var W = 1000; /* design width in units */
  function q(n) { return root.querySelector('[data-cz="' + n + '"]'); }
  function qa(s) { return [].slice.call(root.querySelectorAll(s)); }
  var el = { stage: q('stage'), mock: q('mock'), mockc: q('mockc'), inspo: q('inspo'), inspothumb: q('inspothumb'), inspopanel: q('inspopanel'), inspogrid: q('inspogrid'), canvas: q('canvas'), msg: q('msg'), title: q('title'), price: q('price'), options: q('options'),
    layers: q('layers'), uploads: q('uploads'), editor: q('editor'), file: q('file'), drop: q('drop'),
    add: q('add'), undo: q('undo'), redo: q('redo'), uploaderr: q('uploaderr'), swatches: q('swatches'), presets: q('presets') };
  var ctx = el.canvas.getContext('2d');
  var P = null, variant = null, sel = [], area = null, k = 1, ax = 0, ay = 0, H = 1250, dpr = 1;
  var objs = [], imgs = {}, uploads = [], selId = null, nextId = 1, hist = [], hi = -1, dirty = false, guides = null, drag = null, busy = false;
  var colours = {}, FX = window.P2GFX, zoom = 1, showArea = true, working = 0, artStyle = FX.art[0].id;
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
        pickArea(); el.title.textContent = p.title; renderOptions(); renderQuickColours(); setMock(); showPrice();
        var f0 = fixUrl(p.featured_image || (p.images && p.images[0])); el.inspo.hidden = !f0 || !(p.images && p.images.length); if (f0) el.inspothumb.src = f0 + (f0.indexOf('?') > -1 ? '&' : '?') + 'width=80';
        fonts(); seedPresets(); renderEditorFonts(); renderLayers(); loadOthers(); if (window.p2gCheckDraft) window.p2gCheckDraft();
      }).catch(fail);
  }

  /* ---------- the same design on other products ---------- */
  var others = [], othersAsked = false, master = null, derived = null, switching = false, prodT = null;
  function getProduct(h) {
    return fetch('/products/' + encodeURIComponent(h) + '.js', { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw 0; return r.json(); });
  }
  var KIND_ORDER = ['tee', 'hoodie', 'blanket', 'towel', 'frame'], picked = D.switchProducts || [];
  function rankOf(p) { var i = KIND_ORDER.indexOf(kindFor(p)); return i < 0 ? KIND_ORDER.length : i; }
  function loadOthers() {
    if (othersAsked || !D.showProducts || !q('prodcard')) { drawProducts(); return; }
    othersAsked = true;
    /* products picked in Theme settings, in that order; otherwise every supported product, grouped by type */
    (picked.length ? Promise.resolve(picked) : fetch('/products.json?limit=250', { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        return (j.products || []).map(function (p, i) { var x = { handle: p.handle, type: p.product_type, title: p.title, tags: [].concat(p.tags || []) }; return { h: p.handle, i: i, k: kindFor(x), r: rankOf(x) }; })
          .filter(function (x) { return x.k; }).sort(function (a, b) { return a.r - b.r || a.i - b.i; })
          .slice(0, 12).map(function (x) { return x.h; });
      })).then(function (hs) {
        return Promise.all(hs.map(function (h) { return getProduct(h).catch(function () { return null; }); }));
      }).then(function (ps) { others = ps.filter(Boolean); drawProducts(); })
      .catch(function () { othersAsked = false; });
  }
  /* run fn as if p were the current product (used to measure and draw other products) */
  function withProduct(p, fn) { var keep = P; P = p; try { return fn(); } finally { P = keep; } }
  function variantFor(p) {
    if (variant && p.variants.some(function (v) { return v.id === variant.id; })) return variant;
    var want = colourName(variant), s0 = idxOf(/size/i), size = s0 > -1 && variant ? variant['option' + (s0 + 1)] : null;
    return withProduct(p, function () {
      var ci = idxOf(/colou?r/i), si = idxOf(/size/i), pool = p.variants.filter(function (v) { return v.available; });
      if (!pool.length) pool = p.variants;
      if (ci > -1 && want) {
        var rgb = rgbOf(hexForColour(want)), best = null, bd = 1e9;
        (p.options[ci].values || []).forEach(function (c) {
          if (!pool.some(function (v) { return v['option' + (ci + 1)] === c; })) return;
          var x = rgbOf(hexForColour(c)), d = c.toLowerCase() === want.toLowerCase() ? -1 : Math.pow(x[0] - rgb[0], 2) + Math.pow(x[1] - rgb[1], 2) + Math.pow(x[2] - rgb[2], 2);
          if (d < bd) { bd = d; best = c; }
        });
        if (best != null) pool = pool.filter(function (v) { return v['option' + (ci + 1)] === best; });
      }
      return (si > -1 && pool.filter(function (v) { return v['option' + (si + 1)] === size; })[0]) || pool[0];
    });
  }
  function areasOf(p, v) {
    return withProduct(p, function () {
      var k_ = sampleKind(), c = colourName(v), a;
      if (!blankFor(c) && k_) { a = SAMPLE_AREA[k_]; return { front: a.front, back: MOCKS[k_].back ? a.back : null, kind: k_ }; }
      var keepA = area, keepH = H; pickArea(); a = area; area = keepA; H = keepH;
      return { front: a, back: null, kind: null };
    });
  }
  /* scale a design from one set of print areas to another, centred, never cropped */
  function adapt(list, from, to) {
    return list.map(function (o) {
      var sd = o.side || 'front', a = from[sd] || from.front, b = to[sd] || from[sd] || to.front, c = {}, k_;
      for (k_ in o) if (k_.charAt(0) !== '_') c[k_] = o[k_];
      var h0 = W / a.ratio, h1 = W / b.ratio, s = Math.min(1, h1 / h0);
      c.x = W / 2 + (o.x - W / 2) * s; c.y = h1 / 2 + (o.y - h0 / 2) * s;
      if (o.type === 'text') { c.size = o.size * s; if (o.strokeW) c.strokeW = o.strokeW * s; if (o.spacing) c.spacing = o.spacing * s; }
      else { c.w = o.w * s; c.h = o.h * s; }
      return c;
    });
  }
  /* the design as the customer last edited it, plus the print areas it was made for */
  function source() {
    var now = serial();
    if (!master || now !== derived) { master = { objs: JSON.parse(now), areas: areasOf(P, variant) }; derived = now; }
    return master;
  }
  function queueProducts() {
    if (others.length < 2 || prodT) return;
    prodT = setTimeout(function () { prodT = null; drawProducts(); }, 450);
  }
  function drawProducts() {
    var card = q('prodcard'); if (!card || !P) return;
    var list = others.slice();
    /* the product being customised comes first, the rest keep their order */
    var cur = list.filter(function (p) { return p.handle === P.handle; })[0] || P;
    list = [cur].concat(list.filter(function (p) { return p.handle !== P.handle; }));
    card.hidden = !D.showProducts || list.length < 2; if (card.hidden) return;
    var box = q('prods');
    var key = list.map(function (p) { return p.handle; }).join('|');
    if (box._key !== key) {
      box._key = key; box.innerHTML = ''; box.scrollLeft = 0;
      list.forEach(function (p) {
        var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-cz-prod', p.handle);
        b.innerHTML = '<canvas width="240" height="240" aria-hidden="true"></canvas><b></b><span></span>';
        b.querySelector('b').textContent = p.title;
        b.addEventListener('click', function () { switchProduct(p.handle); });
        box.appendChild(b);
      });
    }
    var src = drag ? master : source();
    list.forEach(function (p) {
      var b = box.querySelector('[data-cz-prod="' + p.handle + '"]'); if (!b) return;
      var on = p.handle === P.handle, v = on ? variant : variantFor(p);
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on);
      b.querySelector('span').textContent = money(v.price);
      drawTile(b.querySelector('canvas'), p, v, src);
    });
  }
  function drawTile(cv, p, v, src) {
    var A_ = areasOf(p, v), tok = cv._tok = (cv._tok || 0) + 1;
    var list = (src ? adapt(src.objs, src.areas, A_) : []).filter(function (o) { return (o.side || 'front') === 'front' && !o.hidden; });
    function paint(draw, r, designed) {
      if (cv._tok !== tok) return;
      var x = cv.getContext('2d'), N = cv.width, w = r > 1 ? N : N * r, h = w / r, ox = (N - w) / 2, oy = (N - h) / 2;
      x.clearRect(0, 0, N, N); x.save(); x.imageSmoothingQuality = 'high'; draw(x, ox, oy, w, h);
      if (designed && list.length) {
        var a = A_.front, sc = w * a.width / 100 / W, px = ox + w * a.left / 100, py = oy + h * a.top / 100;
        x.beginPath(); x.rect(px, py, W * sc, W / a.ratio * sc); x.clip();
        try { drawScene(x, list, sc, px, py); } catch (e) {}
      }
      x.restore();
    }
    var bl = withProduct(p, function () { return blankFor(colourName(v)); });
    if (A_.kind) {
      loadSample(A_.kind, 'front').then(function (S_) {
        var col = withProduct(p, function () { return hexForColour(colourName(v)); });
        paint(function (x, ox, oy, w, h) { x.drawImage(tinted(S_, col), ox, oy, w, h); }, S_.w / S_.h, true);
      }, function () {});
    } else {
      var u = bl ? bl.url.replace(/width=1400/, 'width=480') : fixUrl(p.featured_image); if (!u) return;
      loadImg(u).then(function (im) { paint(function (x, ox, oy, w, h) { x.drawImage(im, ox, oy, w, h); }, im.naturalWidth / im.naturalHeight, !!bl); }, function () {});
    }
  }
  function switchProduct(h, vid) {
    if (switching || busy || (P && P.handle === h)) return;
    if (working) { say('One moment, your photo is still processing.'); return; }
    switching = true;
    var found = others.filter(function (p) { return p.handle === h; })[0];
    qa('[data-cz-prod]').forEach(function (b) { b.disabled = true; });
    return (found ? Promise.resolve(found) : getProduct(h)).then(function (p) {
      var src = source(), v = p.variants.filter(function (x) { return x.id === +vid; })[0] || variantFor(p);
      var to = areasOf(p, v);
      var load = to.kind ? Promise.all((MOCKS[to.kind].back ? ['front', 'back'] : ['front']).map(function (sd) { return loadSample(to.kind, sd); })).catch(function () {}) : Promise.resolve();
      return load.then(function () {
        P = p; variant = v; sel = [v.option1, v.option2, v.option3].slice(0, p.options.length);
        objs = adapt(src.objs, src.areas, to);
        var c = colourName(variant);
        objs.forEach(function (o) { if (o.tpl === 'bg') o.forColour = c; });
        derived = serial(); hist = [derived]; hi = 0; syncUndo();
        selId = null; side = 'front'; qtys = {}; previews = {}; previewFile = null; coloursOpen = false;
        if (to.kind) mockMode = 'sample';
        pickArea(); el.title.textContent = p.title;
        renderOptions(); renderQuickColours(); showPrice(); setMock(); applySide(); syncEditor(); renderLayers(); fit();
        var f0 = fixUrl(p.featured_image || (p.images && p.images[0])); el.inspo.hidden = !f0 || !(p.images && p.images.length); if (f0) el.inspothumb.src = f0 + (f0.indexOf('?') > -1 ? '&' : '?') + 'width=80';
        if (!hasBack() && D.noBack && objs.some(function (o) { return o.side === 'back' && !o.hidden; })) say(D.noBack);
        if (!overlay) { var u = new URL(location.href); u.searchParams.set('product', p.handle); u.searchParams.set('variant', v.id); history.replaceState(null, '', u); }
      });
    }).catch(function () { say('We couldn\u2019t load that product. Please try again.'); }).then(function () {
      switching = false; qa('[data-cz-prod]').forEach(function (b) { b.disabled = false; }); drawProducts();
    });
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
  /* blank (undecorated) product: 1) blank photo blocks, 2) product media with "blank" in the alt text, 3) generated plain product or the product photo */
  var mockBlocks = [].slice.call(document.querySelectorAll('[data-p2g-cz-mockup]')).map(function (n) { try { return JSON.parse(n.textContent); } catch (e) { return null; } }).filter(Boolean);
  var blankMode = false;
  function colourName(v) { var ci = idxOf(/colou?r/i); return ci > -1 && v ? String(v['option' + (ci + 1)] || '') : ''; }
  function blankFor(colour) {
    var hay = (P.handle + ' ' + (P.type || '') + ' ' + P.title).toLowerCase(), c = String(colour || '').toLowerCase();
    var cands = mockBlocks.filter(function (b) {
      var okP = (!b.handle && !b.keyword) || (b.handle && b.handle === P.handle) || (b.keyword && hay.indexOf(String(b.keyword).toLowerCase()) > -1);
      return okP;
    });
    var exact = cands.filter(function (b) { return b.colour && String(b.colour).toLowerCase() === c; })[0] || cands.filter(function (b) { return !b.colour; })[0];
    if (exact) return { url: exact.url };
    var media = (P.media || []).filter(function (m) { return m.alt && /blank/i.test(m.alt) && m.media_type !== 'video'; });
    if (media.length) {
      var m = media.filter(function (x) { return c && x.alt.toLowerCase().indexOf(c) > -1; })[0] || media.filter(function (x) { return !P.options || !colourValues().some(function (cv) { return x.alt.toLowerCase().indexOf(cv.toLowerCase()) > -1; }); })[0];
      if (m) { var u = fixUrl(m.src || (m.preview_image && m.preview_image.src)); return { url: u + (u.indexOf('?') > -1 ? '&' : '?') + 'width=1400' }; }
    }
    return null;
  }
  function plainThumb() {
    if (!blankMode) return el.mock.src;
    try { var c = document.createElement('canvas'); c.width = 400; c.height = 500; drawBlank(c.getContext('2d'), 400, 500); return c.toDataURL('image/png'); } catch (e) { return ''; }
  }
  function colourValues() { var ci = idxOf(/colou?r/i); return ci > -1 ? (P.options[ci].values || []) : []; }
  function isFrame(p) { return /\bframe|\bposter|wall art|art print/.test((p.handle + ' ' + (p.type || '') + ' ' + p.title).toLowerCase()); }
  function kindOf() { if (isFrame(P)) return 'frame'; var h = (P.handle + ' ' + (P.type || '') + ' ' + P.title + ' ' + (P.tags || []).join(' ')).toLowerCase(); return /hood|sweat|jumper|crew/.test(h) ? 'hoodie' : /blanket|throw/.test(h) ? 'blanket' : /towel/.test(h) ? 'towel' : 'tee'; }
  function fabric() { var n = colourName(variant), c = colours[n.toLowerCase()] || cssColor(n); return c === '#d4d4d8' ? '#2B2B2D' : c; }
  function rrect(p, x, y, w, h, r) { p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r); p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath(); }
  function drawSil(c, w, h) {
    var kind = kindOf(), col = fabric(), s = w / 400;
    mctx.fillStyle = col; var hex = mctx.fillStyle, n = parseInt(hex.slice(1), 16), lum = ((n >> 16) * .299 + ((n >> 8) & 255) * .587 + (n & 255) * .114) / 255;
    c.save(); c.fillStyle = '#f4f4f5'; c.fillRect(0, 0, w, h); c.scale(s, h / 500);
    var body = new Path2D(), shade = new Path2D(), line = new Path2D();
    if (kind === 'hoodie') {
      body = new Path2D('M135 62 Q200 24 265 62 L352 132 L338 340 L296 332 L296 452 Q296 462 286 462 L114 462 Q104 462 104 452 L104 332 L62 340 L48 132 Z');
      shade = new Path2D('M150 66 Q200 118 250 66 Q200 40 150 66 Z'); line = new Path2D('M200 118 L200 190 M184 190 L216 190 M140 392 Q200 372 260 392');
    } else if (kind === 'blanket') { rrect(body, 26, 52, 348, 396, 16); rrect(line, 40, 66, 320, 368, 10); }
    else if (kind === 'towel') { rrect(body, 66, 26, 268, 448, 10); shade = new Path2D('M66 26 H334 V52 H66 Z M66 448 H334 V474 H66 Z'); line = new Path2D('M66 62 H334 M66 438 H334'); }
    else { body = new Path2D('M146 38 Q200 78 254 38 L334 62 Q352 66 362 84 L394 148 Q398 158 388 164 L336 192 Q326 196 322 186 L312 164 L312 440 Q312 458 294 458 L106 458 Q88 458 88 440 L88 164 L78 186 Q74 196 64 192 L12 164 Q2 158 6 148 L38 84 Q48 66 66 62 Z'); shade = new Path2D('M146 38 Q200 78 254 38 Q232 36 200 36 Q168 36 146 38 Z M150 44 Q200 90 250 44 Q200 70 150 44 Z'); line = new Path2D('M88 440 Q200 452 312 440 M312 164 L336 192 M88 164 L64 192'); }
    c.save(); c.shadowColor = 'rgba(0,0,0,.22)'; c.shadowBlur = 24; c.shadowOffsetY = 12; c.fillStyle = col; c.fill(body); c.restore();
    c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 2; c.stroke(body);
    c.fillStyle = 'rgba(0,0,0,.14)'; c.fill(shade);
    c.strokeStyle = lum < .45 ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.2)'; c.lineWidth = 3; c.lineCap = 'round'; if (kind === 'blanket') c.setLineDash([6, 6]); c.stroke(line);
    c.restore();
  }

  /* ---------- built-in blank product photos (recoloured to the selected colour) ---------- */
  var MOCKS = D.mocks || {}, mockMode = 'photo', samples = {}, mockTok = 0;
  var SAMPLE_AREA = { tee: { front: { top: 26.94, left: 29.64, width: 40.02, ratio: .8744 }, back: { top: 23.5, left: 29.64, width: 40.02, ratio: .8744 } }, hoodie: { front: { top: 28.5, left: 31.7, width: 36.5, ratio: 1.15 }, back: { top: 26, left: 28, width: 44, ratio: .95 } }, blanket: { front: { top: 15, left: 23, width: 54, ratio: .8 } }, towel: { front: { top: 23, left: 33.7, width: 32.7, ratio: .65 } }, frame: { front: { top: 17.21, left: 25.43, width: 49.14, ratio: .7495 } } };
  function sampleKind() { return D.useSamples && P ? kindFor(P) : null; }
  function kindFor(p) {
    if (isFrame(p)) return MOCKS.frame ? 'frame' : null;
    var h = (p.handle + ' ' + (p.type || '') + ' ' + p.title + ' ' + (p.tags || []).join(' ')).toLowerCase(), k = /hood|sweat|jumper|crew/.test(h) ? 'hoodie' : /blanket|throw/.test(h) ? 'blanket' : /towel/.test(h) ? 'towel' : /tee|t-shirt|tshirt|shirt/.test(h) ? 'tee' : null;
    return k && MOCKS[k] && MOCKS[k].front ? k : null;
  }
  function hasBack() { var k = mockMode === 'sample' && sampleKind(); return !!(k && MOCKS[k].back); }
  function areaFor(sd) { if (mockMode === 'sample') { var k = sampleKind(), a = SAMPLE_AREA[k] || {}; return a[sd] || a.front; } return area; }
  function loadImg(u, cors) { return new Promise(function (res, rej) { var im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.onload = function () { res(im); }; im.onerror = rej; im.src = u; }); }
  function loadSample(kind, sd) {
    var key = kind + '|' + sd; if (samples[key]) return Promise.resolve(samples[key]);
    var m = MOCKS[kind][sd]; if (!m) return Promise.reject();
    return Promise.all([loadImg(m.img, true), loadImg(m.mask, true)]).then(function (r) {
      var w = r[0].naturalWidth, h = r[0].naturalHeight, base = document.createElement('canvas'); base.width = w; base.height = h;
      var bc = base.getContext('2d'); bc.drawImage(r[0], 0, 0);
      var mc = document.createElement('canvas'); mc.width = w; mc.height = h; var mx = mc.getContext('2d'); mx.drawImage(r[1], 0, 0);
      var bd = bc.getImageData(0, 0, w, h).data, md = mx.getImageData(0, 0, w, h).data, n = w * h, mask = new Uint8Array(n), lum = new Float32Array(n), vals = [];
      for (var i = 0; i < n; i++) { mask[i] = md[i * 4]; lum[i] = .299 * bd[i * 4] + .587 * bd[i * 4 + 1] + .114 * bd[i * 4 + 2]; if (mask[i] > 200 && (i % 7 === 0)) vals.push(lum[i]); }
      vals.sort(function (a, b) { return a - b; });
      var s_ = { w: w, h: h, base: base, mask: mask, lum: lum, ref: vals[Math.floor(vals.length * .92)] || 235, cache: {} };
      samples[key] = s_; return s_;
    });
  }
  function rgbOf(hex) { mctx.fillStyle = '#000'; mctx.fillStyle = hex; var v = mctx.fillStyle; if (v.charAt(0) !== '#') return [43, 43, 45]; var n = parseInt(v.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function hexForColour(name) { var n = String(name || ''), c = colours[n.toLowerCase()] || cssColor(n); return c === '#d4d4d8' ? '#2B2B2D' : c; }
  function tinted(S, hex) {
    if (S.cache[hex]) return S.cache[hex];
    var rgb = rgbOf(hex), lc = (.299 * rgb[0] + .587 * rgb[1] + .114 * rgb[2]) / 255;
    if (rgb[0] > 236 && rgb[1] > 236 && rgb[2] > 236) { S.cache[hex] = S.base; return S.base; }
    var out = document.createElement('canvas'); out.width = S.w; out.height = S.h; var o = out.getContext('2d'); o.drawImage(S.base, 0, 0);
    var id = o.getImageData(0, 0, S.w, S.h), d = id.data, n = S.w * S.h, dark = lc < .5, kk = dark ? 2.1 : 1.3, i, j, a, sh, v;
    for (i = 0; i < n; i++) {
      a = S.mask[i] / 255; if (!a) continue; j = i * 4; sh = S.lum[i] / S.ref; sh = Math.max(.2, Math.min(1.15, 1 + (sh - 1) * kk));
      var hl = dark ? Math.max(0, S.lum[i] / S.ref - .96) * 90 : 0;
      for (var c = 0; c < 3; c++) { v = rgb[c] * sh + hl; d[j + c] = d[j + c] * (1 - a) + Math.max(0, Math.min(255, v)) * a; }
    }
    o.putImageData(id, 0, 0); S.cache[hex] = out; return out;
  }
  function drawBlank(c, w, h, sd) {
    sd = sd || side;
    if (mockMode === 'sample') {
      var k = sampleKind(), S = k && (samples[k + '|' + sd] || samples[k + '|front']);
      if (S) { c.save(); c.imageSmoothingQuality = 'high'; c.drawImage(tinted(S, hexForColour(colourName(variant))), 0, 0, w, h); c.restore(); return; }
    }
    drawSil(c, w, h);
  }
  function applySide() {
    var ar = areaFor(side); if (ar) { area = { top: ar.top, left: ar.left, width: ar.width, ratio: ar.ratio }; H = W / area.ratio; }
    var k = sampleKind(), S = k && samples[k + '|' + side]; if (S) el.stage.dataset.ratio = S.w / S.h;
    syncSides();
  }
  var backOn = false;
  function syncSides() {
    var box = q('sides'); if (!box) return;
    box.hidden = !hasBack();
    /* the back stays blank until the customer asks for a back design */
    var onBack = side === 'back' && hasBack(), gate = onBack && !backOn && !objs.some(function (o) { return o.side === 'back'; });
    root.classList.toggle('is-backgate', gate);
    q('backcard').hidden = !onBack; q('backgate').hidden = !gate; q('backlive').hidden = gate;
    qa('[data-cz-side]').forEach(function (b) {
      var sd = b.getAttribute('data-cz-side'), on = sd === side;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on);
      b.classList.toggle('has-art', objs.some(function (o) { return (o.side || 'front') === sd && !o.hidden; }));
    });
  }
  /* run fn against another side: slow uploads and cut-outs must finish on the side they started on */
  function withSide(sd, fn) {
    if (!sd || sd === side) return fn();
    var ks = side, ka = area, kh = H, ksel = selId, ar = areaFor(sd) || area;
    side = sd; area = ar; H = W / ar.ratio;
    try { return fn(); } finally { side = ks; area = ka; H = kh; selId = ksel; syncEditor(); renderLayers(); render(); }
  }
  function setSide(sd) { backOn = false; if (sd === 'back' && !hasBack()) sd = 'front'; side = sd; selId = null; applySide(); syncEditor(); renderLayers(); fit(); followColour(); }
  function setMock() {
    var bl = blankFor(colourName(variant)), u;
    if (bl) { ++mockTok; blankMode = false; mockMode = 'photo'; pickArea(); side = 'front'; applySide(); u = bl.url; }
    else if (sampleKind()) {
      var tok = ++mockTok, kk0 = sampleKind(), want = MOCKS[kk0].back ? ['front', 'back'] : ['front'];
      Promise.all(want.map(function (sd) { return loadSample(kk0, sd); })).then(function () {
        if (tok !== mockTok) return;
        mockMode = 'sample'; blankMode = true; el.mock.hidden = true; el.mockc.hidden = false; renderQuickColours();
        if (side === 'back' && !MOCKS[kk0].back) side = 'front'; applySide(); fit(); renderLayers();
      }).catch(function () {
        if (tok !== mockTok) return;
        mockMode = 'sil'; blankMode = true; el.mock.hidden = true; el.mockc.hidden = false; el.stage.dataset.ratio = .8; pickArea(); applySide(); fit();
      });
      return;
    }
    else if (D.fallback !== 'variant') { ++mockTok; mockMode = 'sil'; blankMode = true; el.mock.hidden = true; el.mockc.hidden = false; el.stage.dataset.ratio = .8; pickArea(); applySide(); fit(); return; }
    else { ++mockTok; blankMode = false; mockMode = 'photo'; pickArea(); side = 'front'; applySide(); u = mockUrl(); }
    el.mock.hidden = false; el.mockc.hidden = true;
    if (!u) { fit(); return; }
    var im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = function () { el.mock.src = u; el.stage.dataset.ratio = im.naturalWidth / im.naturalHeight; fit(); };
    im.onerror = function () { el.mock.src = u; el.stage.dataset.ratio = .8; fit(); };
    im.src = u;
  }
  function showPrice() { if (variant) el.price.textContent = fmtr.format(variant.price / 100) + (variant.available ? '' : ' · sold out'); }
  function colourThumbEl(c) {
    var ci = idxOf(/colou?r/i), si = idxOf(/size/i), b = document.createElement('button'); b.type = 'button'; b.className = 'p2g-cz__cthumb' + (c === sel[ci] ? ' is-active' : ''); b.title = c; b.setAttribute('aria-label', c);
    var bl = blankFor(c), el_;
    if (bl) { el_ = document.createElement('img'); el_.alt = ''; el_.src = bl.url.replace(/width=1400/, 'width=160'); }
    else if (mockMode === 'sample' && sampleKind() && samples[sampleKind() + '|front']) {
      var S1 = samples[sampleKind() + '|front']; el_ = document.createElement('canvas'); el_.width = 128; el_.height = 128; var cx = el_.getContext('2d'), sc1 = Math.min(128 / S1.w, 128 / S1.h);
      cx.drawImage(tinted(S1, hexForColour(c)), (128 - S1.w * sc1) / 2, (128 - S1.h * sc1) / 2, S1.w * sc1, S1.h * sc1);
    } else { el_ = document.createElement('i'); el_.style.background = hexForColour(c); }
    b.appendChild(el_); b.addEventListener('click', function () { chooseOption(ci, c); }); return b;
  }
  function renderQuickColours() {
    var ci = idxOf(/colou?r/i), box = q('quickcol'); if (!P || ci < 0) { box.hidden = true; return; }
    box.hidden = false; q('quickname').textContent = sel[ci]; var t = q('qthumbs'); t.innerHTML = '';
    var vals = P.options[ci].values || [], shown = vals;
    if (!coloursOpen && vals.length > 5) { shown = vals.slice(0, 4); if (shown.indexOf(sel[ci]) < 0) shown[3] = sel[ci]; }
    shown.forEach(function (c) { t.appendChild(colourThumbEl(c)); });
    if (shown.length < vals.length) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'p2g-cz__cthumb p2g-cz__cmore'; b.textContent = '+' + (vals.length - shown.length); b.setAttribute('aria-label', 'Show all colours');
      b.addEventListener('click', function () { coloursOpen = true; renderQuickColours(); }); t.appendChild(b);
    }
  }
  var coloursOpen = false;
  function chooseOption(i, val) {
    sel[i] = val; var v = curVariant();
    if (!v) { var t = P.variants.filter(function (x) { return x['option' + (i + 1)] === val; })[0]; if (t) { variant = t; sel = [t.option1, t.option2, t.option3].slice(0, P.options.length); } }
    else variant = v;
    renderOptions(); renderQuickColours(); showPrice(); setMock(); syncTpl();
    if (!overlay) { var u = new URL(location.href); u.searchParams.set('variant', variant.id); history.replaceState(null, '', u); }
    return followColour();
  }
  function renderOptions() {
    el.options.innerHTML = '';
    var shown = 0;
    P.options.forEach(function (o, i) {
      var name = optName(o), vals = o.values || [], isCol = /colou?r/i.test(name);
      if (isCol || /size/i.test(name) || vals.length < 2) return;
      shown++;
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
        b.addEventListener('click', function () { chooseOption(i, val); });
        box.appendChild(b);
      });
      el.options.appendChild(wrap);
    });
    q('optcard').hidden = !shown;
  }

  /* ---------- layout ---------- */
  function fit() {
    var wrap = el.stage.parentNode, r = parseFloat(el.stage.dataset.ratio) || .8;
    var aw = wrap.clientWidth, ah = wrap.clientHeight;
    if (aw < 20 || ah < 20) return;
    var w = Math.min(aw, ah * r) * zoom, h = w / r;
    el.stage.style.width = w + 'px'; el.stage.style.height = h + 'px';
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    el.canvas.width = Math.round(w * dpr); el.canvas.height = Math.round(h * dpr);
    if (area) { var aW = w * area.width / 100; k = aW / W; ax = w * area.left / 100; ay = h * area.top / 100; }
    if (blankMode && P) { el.mockc.width = el.canvas.width; el.mockc.height = el.canvas.height; drawBlank(el.mockc.getContext('2d'), el.mockc.width, el.mockc.height, side); }
    placeAreaLabel();
    render();
  }
  function placeAreaLabel() {
    var lb = q('arealabel'); if (!area || !P) { lb.hidden = true; return; }
    var kind = kindOf(), size = '';
    String(D.sizeMap || '').split(/\n+/).some(function (l) { var i = l.indexOf(':'); if (i > 0 && l.slice(0, i).trim().toLowerCase() === kind) { size = l.slice(i + 1).trim(); return true; } return false; });
    lb.hidden = !showArea || !size; if (lb.hidden) return;
    lb.textContent = D.areaLabel + ' ' + size;
    lb.style.left = (ax + W * k / 2) + 'px'; lb.style.top = (ay + H * k + 10) + 'px';
  }
  function setZoom(z) {
    var wrap = el.stage.parentNode, old = zoom;
    zoom = clamp(Math.round(z * 4) / 4, 1, 3);
    var cx = (wrap.scrollLeft + wrap.clientWidth / 2) / old, cy = (wrap.scrollTop + wrap.clientHeight / 2) / old;
    fit();
    wrap.scrollLeft = cx * zoom - wrap.clientWidth / 2; wrap.scrollTop = cy * zoom - wrap.clientHeight / 2;
    q('zoomval').textContent = Math.round(zoom * 100) + '%'; q('zoomout').disabled = zoom <= 1; q('zoomin').disabled = zoom >= 3;
  }
  q('zoomin').addEventListener('click', function () { setZoom(zoom + .25); });
  q('zoomout').addEventListener('click', function () { setZoom(zoom - .25); });
  q('zoomfit').addEventListener('click', function () { setZoom(1); });
  q('areabtn').addEventListener('click', function () { showArea = !showArea; this.setAttribute('aria-pressed', showArea); placeAreaLabel(); render(); });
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
    var f_ = o.filter || 'none', cut = !!(o.cut && im.cut), crop = cut && o.crop, key = f_ + '|' + cut + '|' + (o.mask || '') + '|' + (crop ? crop.join() : '') + '|' + (o.fadeB || 0);
    if (o._base && o._baseKey === key) return o._base;
    var src = cut ? im.cut : im.el, fw = src.naturalWidth || src.width, fh = src.naturalHeight || src.height, cr = crop || [0, 0, 1, 1], sw = fw * cr[2], sh = fh * cr[3], sc = Math.min(1, 2000 / Math.max(sw, sh));
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * sc)); c.height = Math.max(1, Math.round(sh * sc));
    var x = c.getContext('2d'); x.drawImage(src, fw * cr[0], fh * cr[1], sw, sh, 0, 0, c.width, c.height);
    if (f_ !== 'none') {
      var d = x.getImageData(0, 0, c.width, c.height), a = d.data;
      for (var i = 0; i < a.length; i += 4) {
        var r = a[i], g = a[i + 1], b = a[i + 2], l = .299 * r + .587 * g + .114 * b;
        if (f_ === 'bw') { a[i] = a[i + 1] = a[i + 2] = l; }
        else if (f_ === 'sepia') { a[i] = Math.min(255, .393 * r + .769 * g + .189 * b); a[i + 1] = Math.min(255, .349 * r + .686 * g + .168 * b); a[i + 2] = Math.min(255, .272 * r + .534 * g + .131 * b); }
        else if (f_ === 'vintage') { a[i] = Math.min(255, l * .5 + r * .6 + 14); a[i + 1] = Math.min(255, l * .5 + g * .5 + 6); a[i + 2] = Math.min(255, l * .5 + b * .35); }
        else if (f_ === 'pop') { a[i] = clamp((r - 128) * 1.25 + 128 + (r - l) * .5, 0, 255); a[i + 1] = clamp((g - 128) * 1.25 + 128 + (g - l) * .5, 0, 255); a[i + 2] = clamp((b - 128) * 1.25 + 128 + (b - l) * .5, 0, 255); }
      }
      x.putImageData(d, 0, 0);
    }
    if (o.fadeB) {
      var fg = x.createLinearGradient(0, c.height * (1 - o.fadeB), 0, c.height); fg.addColorStop(0, 'rgba(0,0,0,1)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
      x.save(); x.globalCompositeOperation = 'destination-in'; x.fillStyle = fg; x.fillRect(0, 0, c.width, c.height); x.restore();
    }
    if (o.mask) FX.applyMask(x, c.width, c.height, o.mask);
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
    var pi = o.type === 'image' && imgs[o.imgId]; if (pi && pi.cutting && !pi.cut) c.globalAlpha *= .18;
    if (o.type === 'image') { var ic = imgCanvas(o); if (ic) { if (o.flip) c.scale(-1, 1); c.drawImage(ic, -o.w / 2, -o.h / 2, o.w, o.h); } }
    else drawText(c, o, textInfo(o));
    c.restore();
  }
  /* draws one side's objects. With a distressed background, the background and the customer's photos are clipped to its torn edge. */
  var edgeLayer = document.createElement('canvas');
  function drawScene(c, list, scale, ox, oy) {
    var bg = list.filter(function (o) { return o.bg && o.edge === 'torn' && !o.hidden; })[0];
    if (!bg) { list.forEach(function (o) { drawObj(c, o, scale, ox, oy); }); return; }
    function inBox(o) { return o === bg || (o.type === 'image' && imgs[o.imgId] && !imgs[o.imgId].gen); }
    var t = edgeLayer, x = t.getContext('2d');
    if (t.width !== c.canvas.width || t.height !== c.canvas.height) { t.width = c.canvas.width; t.height = c.canvas.height; }
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, t.width, t.height);
    x.setTransform(c.getTransform()); x.imageSmoothingQuality = 'high';
    list.forEach(function (o) { if (inBox(o)) drawObj(x, o, scale, ox, oy); });
    x.save(); x.globalCompositeOperation = 'destination-in'; x.translate(ox + bg.x * scale, oy + bg.y * scale); x.rotate(bg.rot || 0); x.scale(scale, scale);
    x.drawImage(FX.edgeMask(bg.w / bg.h, bg.tpl ? .2 : 0), -bg.w / 2, -bg.h / 2, bg.w, bg.h); x.restore();
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(t, 0, 0); c.restore();
    list.forEach(function (o) { if (!inBox(o)) drawObj(c, o, scale, ox, oy); });
  }
  function render() {
    if (!area) return;
    syncSides(); queueProducts();
    var cw = el.canvas.width, ch = el.canvas.height; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch);
    ctx.scale(dpr, dpr);
    ctx.save(); ctx.beginPath(); ctx.rect(ax, ay, W * k, H * k); ctx.clip();
    drawScene(ctx, objs.filter(onSide), k, ax, ay);
    ctx.restore();
    if (showArea) {
      ctx.save(); ctx.setLineDash([7, 5]); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.strokeRect(ax + .5, ay + .5, W * k, H * k);
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineDashOffset = 6; ctx.strokeRect(ax + .5, ay + .5, W * k, H * k); ctx.restore();
    }
    if (guides) { ctx.save(); ctx.strokeStyle = '#ec4899'; ctx.lineWidth = 1; ctx.beginPath(); if (guides.v) { ctx.moveTo(ax + W * k / 2, ay); ctx.lineTo(ax + W * k / 2, ay + H * k); } if (guides.h) { ctx.moveTo(ax, ay + H * k / 2); ctx.lineTo(ax + W * k, ay + H * k / 2); } ctx.stroke(); ctx.restore(); }
    var s = byId(selId); if (s && !s.hidden && onSide(s)) drawHandles(s);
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
  var side = 'front';
  function onSide(o) { return (o.side || 'front') === side; }
  function addObj(o) { o.id = nextId++; o.side = side; objs.push(o); select(o.id); commit(); return o; }
  function addImage(imgId) {
    var im = imgs[imgId], r = im.el.naturalWidth / im.el.naturalHeight, w = W * .7, h = w / r;
    if (h > H * .7) { h = H * .7; w = h * r; }
    addObj({ type: 'image', imgId: imgId, x: W / 2, y: H / 2, w: w, h: h, rot: 0, flip: false, opacity: 1, filter: 'none', feather: 0, name: im.name });
  }
  function addText(props) {
    var o = { type: 'text', text: S.yourText || 'YOUR TEXT', font: D.fonts[0] || 'Bungee', size: 130, color: '#ffffff', stroke: '#111111', strokeW: 4, spacing: 0, curve: 0, bold: false, italic: false, upper: false, x: W / 2, y: H * .2, rot: 0, opacity: 1 };
    for (var p in props) o[p] = props[p];
    ensureFont(o); addObj(o); el.panel.scrollTop = 0;
    var ta = root.querySelector('[data-cz-prop="text"]'); if (ta && window.innerWidth > 899) { ta.focus(); ta.select(); }
  }
  function select(id) {
    selId = id; syncEditor(); renderLayers(); render();
  }
  function serial() { return JSON.stringify(objs.map(function (o) { var c = {}; for (var k_ in o) if (k_.charAt(0) !== '_') c[k_] = o[k_]; return c; })); }
  function commit() {
    dirty = true; noSave = false; var snap = serial(); if (snap !== hist[hi]) { hist = hist.slice(0, hi + 1); hist.push(snap); if (hist.length > 60) hist.shift(); hi = hist.length - 1; } syncUndo();
    renderLayers(); render();
  }
  function restore(s) { objs = JSON.parse(s); if (!byId(selId)) selId = null; syncEditor(); renderLayers(); render(); syncUndo(); objs.forEach(function (o) { if (o.type === 'text') ensureFont(o); }); }
  function syncUndo() { el.undo.disabled = hi <= 0; el.redo.disabled = hi >= hist.length - 1; }
  el.panel = q('panel');
  el.undo.addEventListener('click', function () { if (hi > 0) { hi--; restore(hist[hi]); } });
  el.redo.addEventListener('click', function () { if (hi < hist.length - 1) { hi++; restore(hist[hi]); } });
  hist = ['[]']; hi = 0; syncUndo();

  /* ---------- uploads ---------- */
  function loadHeic() {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = D.heicSrc; s.async = true; s.onload = function () { window.heic2any ? res(window.heic2any) : rej(); }; s.onerror = rej; document.head.appendChild(s); });
  }
  function isHeic(f) { return /heic|heif/i.test(f.type) || /\.hei[cf]$/i.test(f.name); }
  function uerr(t) { el.uploaderr.textContent = t || ''; el.uploaderr.hidden = !t; }
  function setWorking(d) {
    working = Math.max(0, working + d); q('working').hidden = !working;
    el.add.disabled = q('continue').disabled = !!working;
  }
  function cutOut(id) {
    var im = imgs[id];
    if (im.cut) return Promise.resolve(true);
    if (!im.cutting) {
      setWorking(1);
      im.cutting = FX.removeBackground(im.el).then(function (c) { im.cut = c; return true; }, function (e) {
        if (window.console) console.warn('[p2g] background removal failed', e);
        im.cutting = null; render(); say('We couldn\u2019t remove the background from that photo, so we kept the original.'); return false;
      }).then(function (ok) { setWorking(-1); return ok; });
      render();
    }
    return im.cutting;
  }
  function applyCut(o, on) {
    if (!on) {
      if (o.crop) { var e0 = imgs[o.imgId].el; o.h = o.w * e0.naturalHeight / e0.naturalWidth; delete o.crop; }
      o.cut = false; syncEditor(); commit(); return Promise.resolve();
    }
    var id = o.id;
    return cutOut(o.imgId).then(function (ok) {
      var t = byId(id); if (!t) return;
      if (ok) { t.cut = true; renderUploads(); if (t.tpl !== 'photo') commit(); }
      syncEditor();
    });
  }
  function handleFiles(list) {
    uerr('');
    var pending = 0;
    [].slice.call(list).forEach(function (f) {
      if (uploads.length + pending >= D.maxUploads) { uerr(S.limit); return; }
      pending++; setWorking(1); var myOrd = ordSeq++, mySide = side;
      var p = isHeic(f) ? loadHeic().then(function (h) { return h({ blob: f, toType: 'image/jpeg', quality: .92 }); }).then(function (b) { b = [].concat(b)[0]; return new File([b], f.name.replace(/\.hei[cf]$/i, '.jpg'), { type: 'image/jpeg' }); }) : Promise.resolve(f);
      p.then(function (file) {
        if (!/^image\//.test(file.type)) throw 0;
        var url = URL.createObjectURL(file);
        return loadImg(url).then(function (im) {
          var id = 'u' + (nextId++); imgs[id] = { el: im, file: file, url: url, name: file.name.replace(/\.[^.]+$/, '').slice(0, 24) };
          uploads.push(id); renderUploads();
          withSide(mySide, function () {
            addImage(id);
            var no = byId(selId);
            if (tplId()) adoptPhoto(no, myOrd);
            else if (autoCut()) applyCut(no, true);
          });
        });
      }).catch(function () { uerr('That file could not be used. Try a JPG or PNG.'); }).then(function () { pending--; setWorking(-1); });
    });
    el.file.value = '';
  }
  el.file.addEventListener('change', function () { handleFiles(el.file.files); });
  q('upbtn').addEventListener('click', function () { el.file.click(); });
  function warm() { if (autoCut()) FX.warm(); }
  [el.drop, q('upbtn'), q('tplup'), q('tpls')].forEach(function (n) { if (n) n.addEventListener('pointerdown', warm); });
  el.drop.addEventListener('dragenter', warm);
  if (q('autobg')) q('autobg').addEventListener('change', function () {
    var on = this.checked;
    objs.filter(function (o) { return o.type === 'image' && imgs[o.imgId] && !imgs[o.imgId].gen && !!o.cut !== on; }).forEach(function (o) {
      var p = applyCut(o, on), id = o.id;
      if (o.tpl === 'photo') p.then(function () { var t = byId(id); if (t && t.tpl === 'photo') withSide(t.side || 'front', layoutTpl); });
    });
    render();
  });
  ['dragover', 'dragenter'].forEach(function (e) { el.drop.addEventListener(e, function (ev) { ev.preventDefault(); el.drop.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (e) { el.drop.addEventListener(e, function (ev) { ev.preventDefault(); el.drop.classList.remove('is-over'); }); });
  el.drop.addEventListener('drop', function (ev) { if (ev.dataTransfer && ev.dataTransfer.files) handleFiles(ev.dataTransfer.files); });
  el.stage.addEventListener('dragover', function (e) { e.preventDefault(); });
  el.stage.addEventListener('drop', function (e) { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); });
  function renderUploads() {
    el.uploads.innerHTML = ''; q('upcount').textContent = uploads.length + '/' + D.maxUploads;
    uploads.forEach(function (id) {
      var b = document.createElement('button'); b.type = 'button'; b.title = 'Add again'; var i = document.createElement('img'); i.src = imgs[id].url; i.alt = imgs[id].name; b.appendChild(i);
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); addImage(id); if (imgs[id].cut) applyCut(byId(selId), true); }); el.uploads.appendChild(b);
    });
  }
  renderUploads();
  q('cut').addEventListener('change', function () { var o = byId(selId); if (o && o.type === 'image') applyCut(o, this.checked); });
  q('deselect').addEventListener('click', function () { selId = null; syncEditor(); renderLayers(); render(); });

  /* ---------- background edge style: distressed or soft fade ---------- */
  var edgePref = 'torn';
  function bgBox(tplId_) {
    if (tplId_) return edgePref === 'torn' ? { w: W * .95, h: H * .855, y: H * (.12 + .855 / 2) } : { w: W, h: H * .88, y: H * .56 };
    return { w: W * .9, h: H - W * .1, y: H / 2 };
  }
  function bgImage(o) {
    var b = bgBox(o.tplId), pref = edgePref, fade = pref === 'fade', w = o.tplId ? 1200 : 1400, h = Math.round(w * b.h / b.w);
    var url = (o.tplId ? FX.templateBackground(o.tplId, w, h, fade ? .2 : 0) : FX.background(o.bgi, w, h, fade ? .16 : 0)).toDataURL('image/png');
    return loadImg(url).then(function (im) {
      var gid = 'g' + (nextId++); imgs[gid] = { el: im, url: url, name: o.name, gen: true };
      o.imgId = gid; o.edge = pref; o.w = b.w; o.h = b.h; o.x = W / 2; o.y = b.y; o.rot = 0; o._base = null; o._final = null; return o;
    });
  }
  function syncEdge() {
    var b = objs.filter(function (o) { return o.bg && onSide(o); })[0];
    q('edgecard').hidden = !b;
    if (b && b.edge) edgePref = b.edge;
    if (b) qa('[data-edge]').forEach(function (n) { var on = n.getAttribute('data-edge') === (b.edge || 'fade'); n.classList.toggle('is-active', on); n.setAttribute('aria-pressed', on); });
  }
  qa('[data-edge]').forEach(function (n) {
    n.addEventListener('click', function () {
      edgePref = n.getAttribute('data-edge');
      var b = objs.filter(function (o) { return o.bg && onSide(o); })[0]; if (!b || b.edge === edgePref || (b.bgi == null && !b.tplId)) return;
      var id = b.id;
      bgImage(JSON.parse(JSON.stringify(b, function (k_, v) { return k_.charAt(0) === '_' ? undefined : v; }))).then(function (nb) {
        objs = objs.map(function (o) { return o.id === id ? nb : o; });
        if (nb.tpl) layoutTpl(); else { syncEditor(); commit(); }
      });
    });
  });

  /* ---------- poster templates ---------- */
  function autoCut() { var a = q('autobg'); return D.bgRemove && a && a.checked; }
  function tplBg() { return objs.filter(function (o) { return o.tpl === 'bg' && onSide(o); })[0]; }
  function tplId() { var b = tplBg(); return b ? b.tplId : null; }
  function bboxOf(c) {
    var s = 200 / Math.max(c.width, c.height), t = document.createElement('canvas'); t.width = Math.max(1, Math.round(c.width * s)); t.height = Math.max(1, Math.round(c.height * s));
    var x = t.getContext('2d'); x.drawImage(c, 0, 0, t.width, t.height);
    var d = x.getImageData(0, 0, t.width, t.height).data, x0 = t.width, y0 = t.height, x1 = -1, y1 = -1;
    for (var yy = 0; yy < t.height; yy++) for (var xx = 0; xx < t.width; xx++) if (d[(yy * t.width + xx) * 4 + 3] > 40) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    if (x1 < 0) return [0, 0, 1, 1];
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(t.width, x1 + 2); y1 = Math.min(t.height, y1 + 2);
    return [x0 / t.width, y0 / t.height, (x1 - x0) / t.width, (y1 - y0) / t.height];
  }
  /* slots: [centre x, bottom y, max height, max width, depth] as fractions of the print area */
  var SLOTS = {
    1: [[.5, 1, .82, .94, 1]],
    2: [[.35, 1, .8, .66, 2], [.74, .97, .66, .52, 1]],
    3: [[.5, 1, .82, .62, 2], [.2, .76, .53, .42, 1], [.8, .76, .53, .42, 1]],
    4: [[.5, 1, .82, .6, 2], [.2, .68, .48, .42, 1], [.8, .63, .44, .42, 1], [.79, 1, .43, .43, 3]],
    5: [[.5, 1, .82, .58, 2], [.2, .64, .45, .41, 1], [.8, .61, .42, .41, 1], [.79, 1, .43, .43, 3], [.21, 1, .43, .43, 3]],
    6: [[.5, 1, .82, .56, 2], [.19, .64, .45, .4, 1], [.81, .61, .42, .4, 1], [.82, 1, .42, .38, 3], [.18, 1, .42, .38, 3], [.58, 1, .27, .3, 4]]
  };
  function layoutTpl() {
    var photos = objs.filter(function (o) { return o.tpl === 'photo' && onSide(o); }).sort(function (a, b) { return a.ord - b.ord; });
    var slots = SLOTS[Math.min(6, photos.length)] || [];
    var tag = objs.filter(function (o) { return o.tpl === 'tag' && onSide(o); }), fit_ = tag.length ? 1 - tag[0].h / H * .82 : 1;
    photos.forEach(function (o, i) {
      var im = imgs[o.imgId], s = slots[i]; o.hidden = !s; if (!s) return;
      var cut = o.cut && im.cut;
      if (cut) { o.crop = im.bbox || (im.bbox = bboxOf(im.cut)); o.feather = 0; } else { delete o.crop; o.feather = 28; }
      o.fadeB = edgePref === 'torn' ? 0 : .2;
      var c = o.crop || [0, 0, 1, 1], r = (im.el.naturalWidth * c[2]) / (im.el.naturalHeight * c[3]);
      o.h = Math.min(s[2] * H * fit_, s[3] * W / r); o.w = o.h * r; o.x = s[0] * W; o.y = s[1] * H * fit_ - o.h / 2; o.rot = 0; o.z = s[4];
    });
    photos.sort(function (a, b) { return (a.z || 9) - (b.z || 9); });
    var mine = function (o) { return onSide(o) && o.tpl; }, bg = tplBg();
    var title = objs.filter(function (o) { return o.tpl === 'title' && onSide(o); });
    var rest = objs.filter(function (o) { return !mine(o); });
    objs = (bg ? [bg] : []).concat(photos, title, tag, rest);
    if (!byId(selId)) selId = null;
    syncEditor(); commit();
  }
  var ordSeq = 1;
  function adoptPhoto(o, ord) {
    o.tpl = 'photo'; o.ord = ord || ordSeq++; selId = null; layoutTpl();
    if (autoCut() || (imgs[o.imgId] && imgs[o.imgId].cut)) applyCut(o, true).then(function () { var t = byId(o.id); if (t && t.tpl === 'photo') withSide(t.side || 'front', layoutTpl); });
  }
  function tagText(b) { return b.tag != null ? b.tag : FX.templateDefaultTagline(b.tplId); }
  var titleTok = 0;
  /* draws the name and the tagline for the current template, then lays everything out once */
  function renderTitle() {
    var bg = tplBg(); if (!bg) return Promise.resolve();
    var id = bg.tplId, t = q('tpltext').value.trim(), g = tagText(bg).trim(), tok = ++titleTok, sd = side;
    function make(kind, text, draw) {
      if (!text) return Promise.resolve(null);
      return draw(id, text).then(function (c) {
        var gid = 'g' + (nextId++), url = c.toDataURL('image/png');
        return loadImg(url).then(function (im) {
          imgs[gid] = { el: im, url: url, name: text, gen: true };
          var r = c.width / c.height, top = kind === 'title', w = W * (top ? .97 : .94), h = w / r, max = H * (top ? .27 : .115);
          if (h > max) { h = max; w = h * r; }
          return { id: nextId++, side: sd, type: 'image', tpl: kind, art: text, imgId: gid, x: W / 2, y: top ? H * .015 + h / 2 : H * .995 - h / 2, w: w, h: h, rot: 0, flip: false, opacity: 1, filter: 'none', feather: 0, name: text };
        });
      });
    }
    return Promise.all([make('title', t, FX.templateTitle), make('tag', g, FX.templateTagline)]).then(function (made) {
      if (tok !== titleTok || sd !== side || !tplId()) return;
      objs = objs.filter(function (o) { return !((o.tpl === 'title' || o.tpl === 'tag') && (o.side || 'front') === sd); });
      made.forEach(function (o) { if (o) objs.push(o); });
      layoutTpl();
    });
  }
  function clearTpl() {
    objs = objs.filter(function (o) { return !(onSide(o) && (o.tpl === 'bg' || o.tpl === 'title' || o.tpl === 'tag')); });
    objs.forEach(function (o) { if (onSide(o) && o.tpl === 'photo') { delete o.tpl; delete o.fadeB; o.feather = 0; o.hidden = false; } });
    if (!byId(selId)) selId = null;
    syncEditor(); commit();
  }
  var pickTok = 0;
  function setTpl(id) {
    var old = tplBg(), sd = side, tok = ++pickTok, o = { id: nextId++, side: sd, type: 'image', bg: true, tpl: 'bg', tplId: id, forColour: colourName(variant), flip: false, opacity: 1, filter: 'none', feather: 0, name: 'Template background' };
    if (old && old.tag != null) o.tag = old.tag;
    return bgImage(o).then(function (nb) {
      if (sd !== side || tok !== pickTok) return;
      var fresh = !tplId();
      objs = objs.filter(function (o) { return !(onSide(o) && (o.bg || o.tpl === 'bg')); });
      objs.unshift(nb);
      selId = null;
      if (fresh) {
        var mine = objs.filter(function (o) { return onSide(o) && o.type === 'image' && !imgs[o.imgId].gen; });
        layoutTpl(); mine.forEach(function (m) { adoptPhoto(m); });
      }
      return renderTitle();
    });
  }
  function pickTpl(id) {
    if (tplId() === id) { clearTpl(); return; }
    setTpl(id);
  }
  /* a template that is already on the product changes with the product colour */
  function followColour() {
    var b = tplBg(), c = colourName(variant); if (!b || b.forColour === c) return Promise.resolve();
    var best = FX.templateFor(c);
    if (!best || best === b.tplId) { b.forColour = c; ++pickTok; return Promise.resolve(); }
    return setTpl(best);
  }
  function syncTpl() {
    var box = q('tpls'); if (!box) return;
    var id = tplId(), best = P ? FX.templateFor(colourName(variant)) : null;
    qa('[data-tpl]').forEach(function (b) {
      var m = b.getAttribute('data-tpl') === best, tag = b.querySelector('em'); b.classList.toggle('is-match', m);
      if (m && !tag && D.matchLabel) { tag = document.createElement('em'); tag.textContent = D.matchLabel; b.appendChild(tag); } else if (!m && tag) tag.remove();
    });
    q('tplform').hidden = !id;
    qa('[data-tpl]').forEach(function (b) { var on = b.getAttribute('data-tpl') === id; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on); });
    var inp = q('tpltext'), t = objs.filter(function (o) { return o.tpl === 'title' && onSide(o); })[0];
    if (document.activeElement !== inp && (t || !id)) inp.value = t ? t.art : '';
    var tg = q('tpltag'), b = tplBg();
    if (tg && document.activeElement !== tg) tg.value = b ? tagText(b) : '';
  }
  if (q('tpls')) {
    FX.templates.forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-tpl', t.id);
      var im = document.createElement('img'); im.alt = ''; var sp = document.createElement('span'); sp.textContent = t.name; b.appendChild(im); b.appendChild(sp);
      FX.templateThumb(t).then(function (u) { im.src = u; });
      b.addEventListener('click', function () { pickTpl(t.id); });
      q('tpls').appendChild(b);
    });
    var tt = null;
    q('tpltext').addEventListener('input', function () { clearTimeout(tt); tt = setTimeout(renderTitle, 350); });
    var tg = null;
    if (q('tpltag')) q('tpltag').addEventListener('input', function () {
      var b = tplBg(); if (!b) return;
      b.tag = this.value; clearTimeout(tg); tg = setTimeout(renderTitle, 350);
    });
    q('tplup').addEventListener('click', function () { el.file.click(); });
  }

  /* ---------- text option 1 and 2 ---------- */
  function slotObj(n) { return objs.filter(function (o) { return o.type === 'text' && o.slot === n && onSide(o); })[0]; }
  function syncSlots() {
    qa('[data-cz-slot]').forEach(function (inp) {
      var n = +inp.getAttribute('data-cz-slot'), o = slotObj(n);
      if (document.activeElement !== inp) inp.value = o ? o.text : '';
      q('count' + n).textContent = inp.value.length + '/' + inp.maxLength;
    });
  }
  function fitText(o) { var w = textInfo(o).w; if (w > W * .94) { var f = W * .94 / w; o.size *= f; o.strokeW *= f; } }
  qa('[data-cz-slot]').forEach(function (inp) {
    var n = +inp.getAttribute('data-cz-slot');
    inp.addEventListener('input', function () {
      var o = slotObj(n), v = inp.value;
      if (!v.trim()) { if (o) { objs.splice(objs.indexOf(o), 1); if (selId === o.id) selId = null; } }
      else {
        if (!o) { o = { id: nextId++, side: side, slot: n, type: 'text', text: v, font: D.fonts[0] || 'Bungee', size: n === 1 ? 140 : 90, color: '#ffffff', stroke: '#111111', strokeW: n === 1 ? 5 : 3, spacing: 0, curve: 0, bold: false, italic: false, upper: false, x: W / 2, y: H * (n === 1 ? .15 : .88), rot: 0, opacity: 1 }; objs.push(o); }
        o.text = v; o.size = n === 1 ? 140 : 90; o.strokeW = n === 1 ? 5 : 3; fitText(o); ensureFont(o);
      }
      dirty = true; syncSlots(); renderLayers(); render();
    });
    inp.addEventListener('change', commit);
  });

  /* ---------- word art, stickers, masks, backgrounds ---------- */
  function addArtwork(c, name, frac, props) {
    var id = 'g' + (nextId++), url = c.toDataURL('image/png');
    return loadImg(url).then(function (im) {
      imgs[id] = { el: im, url: url, name: name, gen: true };
      var r = c.width / c.height, w = W * frac, h = w / r;
      if (h > H * frac) { h = H * frac; w = h * r; }
      var o = { type: 'image', imgId: id, x: W / 2, y: H / 2, w: w, h: h, rot: 0, flip: false, opacity: 1, filter: 'none', feather: 0, name: name };
      for (var p in props || {}) o[p] = props[p];
      return addObj(o);
    });
  }
  function buildExtras() {
    var grid = q('artgrid');
    FX.art.forEach(function (a, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'p2g-cz__artstyle' + (a.id === artStyle ? ' is-active' : ''); b.hidden = i >= 10; b.title = a.name;
      var im = document.createElement('img'); im.alt = ''; var sp = document.createElement('span'); sp.textContent = a.name; b.appendChild(im); b.appendChild(sp);
      FX.wordArtThumb(a).then(function (u) { im.src = u; });
      b.addEventListener('click', function () { artStyle = a.id; qa('.p2g-cz__artstyle').forEach(function (x) { x.classList.toggle('is-active', x === b); }); if (!q('arttext').value.trim()) q('arttext').focus(); });
      grid.appendChild(b);
    });
    var more = q('artmore'); more.hidden = FX.art.length <= 10;
    more.addEventListener('click', function () { qa('.p2g-cz__artstyle').forEach(function (x) { x.hidden = false; }); more.hidden = true; });
    function addArt() {
      var inp = q('arttext'), t = inp.value.trim(); if (!t) { inp.focus(); return; }
      FX.wordArt(artStyle, t).then(function (c) { return addArtwork(c, t.slice(0, 24), .85, { art: t }); }).then(function () { inp.value = ''; });
    }
    q('artadd').addEventListener('click', addArt);
    q('arttext').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addArt(); } });
    FX.stickers.forEach(function (st, i) {
      var b = document.createElement('button'); b.type = 'button'; b.title = st.name; b.setAttribute('aria-label', st.name);
      var im = document.createElement('img'); im.alt = ''; im.src = st.src; b.appendChild(im);
      b.addEventListener('click', function () { FX.sticker(i).then(function (c) { addArtwork(c, st.name, .32); }); });
      q('stickers').appendChild(b);
    });
    FX.masks.forEach(function (m) {
      var b = document.createElement('button'); b.type = 'button'; b.title = m.name; b.setAttribute('aria-label', m.name); b.setAttribute('data-mask', m.id); b.textContent = m.icon;
      b.addEventListener('click', function () {
        function ok(x) { return x && x.type === 'image' && !x.bg && !x.hidden && onSide(x) && imgs[x.imgId] && !imgs[x.imgId].gen; }
        var o = byId(selId);
        if (!ok(o)) o = objs.filter(ok).pop();
        if (!o) { say('Upload a photo first, then pick a mask to shape it.'); return; }
        o.mask = o.mask === m.id ? '' : m.id; selId = o.id; syncEditor(); commit();
      });
      q('masks').appendChild(b);
    });
    FX.backgrounds.forEach(function (bg, i) {
      var b = document.createElement('button'); b.type = 'button'; b.title = bg.name; b.setAttribute('aria-label', bg.name);
      var im = document.createElement('img'); im.alt = ''; im.src = FX.background(i, 160, 160).toDataURL('image/jpeg', .8); b.appendChild(im);
      b.addEventListener('click', function () {
        var same = objs.filter(function (o) { return o.bg && onSide(o) && o.name === bg.name; }).length;
        objs = objs.filter(function (o) { return !(o.bg && onSide(o)); });
        if (same) { if (!byId(selId)) selId = null; syncEditor(); commit(); return; }
        bgImage({ id: nextId++, side: side, type: 'image', bg: true, bgi: i, flip: false, opacity: 1, filter: 'none', feather: 0, name: bg.name }).then(function (nb) {
          objs = objs.filter(function (o) { return !(o.bg && onSide(o)); });
          objs.unshift(nb);
          selId = null; syncEditor(); commit();
        });
      });
      if (q('bgs')) q('bgs').appendChild(b);
    });
  }
  buildExtras();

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
    var o = byId(selId); q('editcard').hidden = !o; syncSlots(); if (!o) return;
    if (o.type === 'image') { q('cut').checked = !!o.cut; q('cutrow').hidden = !D.bgRemove || !imgs[o.imgId] || !!imgs[o.imgId].gen; }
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
      render(); renderLayers(); syncSlots();
    }
    inp.addEventListener('input', apply); inp.addEventListener('change', function () { apply(); commit(); });
  });
  function act(n, fn) { q(n).addEventListener('click', function () { var o = byId(selId); if (o) fn(o); }); }
  act('dup', function (o) { var c = JSON.parse(JSON.stringify(Object.keys(o).reduce(function (a, x) { if (x.charAt(0) !== '_') a[x] = o[x]; return a; }, {}))); c.x += 30; c.y += 30; c.name = o.name; delete c.slot; delete c.bg; addObj(c); });
  act('front', function (o) { objs.splice(objs.indexOf(o), 1); objs.push(o); commit(); });
  act('back', function (o) { objs.splice(objs.indexOf(o), 1); objs.unshift(o); commit(); });
  act('center', function (o) { o.x = W / 2; o.y = H / 2; syncEditor(); commit(); });
  act('flip', function (o) { o.flip = !o.flip; commit(); });
  act('del', function (o) { remove(o.id); });
  function remove(id) { objs = objs.filter(function (o) { return o.id !== id; }); if (selId === id) selId = null; syncEditor(); commit(); }

  /* ---------- layers ---------- */
  function renderLayers() {
    syncSlots(); syncTpl(); syncEdge();
    el.layers.innerHTML = ''; q('layercard').hidden = !objs.length;
    objs.slice().reverse().forEach(function (o) {
      var li = document.createElement('li'); if (o.id === selId) li.className = 'is-sel';
      var th;
      if (o.type === 'image' && imgs[o.imgId]) { th = document.createElement('img'); th.src = imgs[o.imgId].url; th.alt = ''; } else { th = document.createElement('span'); th.textContent = 'T'; }
      th.className = 'th';
      var nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = (o.type === 'text' ? (o.text || 'Text').replace(/\n/g, ' ') : (o.name || 'Photo')) + ((o.side || 'front') === 'back' ? ' (back)' : '');
      li.appendChild(th); li.appendChild(nm);
      function btn(t, label, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-label', label); b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); li.appendChild(b); }
      btn(o.hidden ? '○' : '●', 'Show or hide', function () { o.hidden = !o.hidden; commit(); });
      btn('↑', 'Move up', function () { var i = objs.indexOf(o); if (i < objs.length - 1) { objs.splice(i, 1); objs.splice(i + 1, 0, o); commit(); } });
      btn('↓', 'Move down', function () { var i = objs.indexOf(o); if (i > 0) { objs.splice(i, 1); objs.splice(i - 1, 0, o); commit(); } });
      btn('✕', 'Delete', function () { remove(o.id); });
      li.addEventListener('click', function () { selId = o.id; if (!onSide(o)) setSide(o.side || 'front'); syncEditor(); renderLayers(); render(); });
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
      var o = objs[i]; if (o.hidden || !onSide(o) || (o.bg && o.id !== selId)) continue;
      var b = box(o), l = local(o, u);
      if (Math.abs(l.x) <= b.w / 2 && Math.abs(l.y - b.cy) <= b.h / 2) return o;
    }
    return null;
  }
  el.canvas.addEventListener('pointerdown', function (e) {
    if (!area) return; var p = pt(e), u = toU(p), s = byId(selId), mode = null, o = null;
    if (s && !s.hidden) { var h = hitHandle(s, u); if (h) { mode = h; o = s; } }
    if (!o) { o = hitObj(u); mode = o ? 'move' : null; }
    if (!o) {
      if (selId) { selId = null; syncEditor(); renderLayers(); render(); }
      if (zoom > 1) { var wr = el.stage.parentNode; drag = { mode: 'pan', cx: e.clientX, cy: e.clientY, sl: wr.scrollLeft, st: wr.scrollTop }; el.canvas.setPointerCapture(e.pointerId); }
      return;
    }
    if (o.id !== selId) { selId = o.id; syncEditor(); renderLayers(); }
    drag = { mode: mode, o: o, u0: u, x0: o.x, y0: o.y, w0: o.w, h0: o.h, size0: o.size, sw0: o.strokeW, sp0: o.spacing, rot0: o.rot || 0, d0: Math.hypot(u.x - o.x, u.y - o.y) || 1, moved: false };
    el.canvas.setPointerCapture(e.pointerId); e.preventDefault(); render();
  });
  el.canvas.addEventListener('pointermove', function (e) {
    var p = pt(e), u = toU(p);
    if (drag && drag.mode === 'pan') { var wr = el.stage.parentNode; wr.scrollLeft = drag.sl - (e.clientX - drag.cx); wr.scrollTop = drag.st - (e.clientY - drag.cy); return; }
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
  el.canvas.addEventListener('dblclick', function (e) { var o = hitObj(toU(pt(e))); if (o && o.type === 'text') { selId = o.id; syncEditor(); el.panel.scrollTop = 0; var ta = root.querySelector('[data-cz-prop="text"]'); ta.focus(); ta.select(); } });
  el.canvas.addEventListener('wheel', function (e) { var o = byId(selId); if (!o || !e.ctrlKey && !e.altKey) return; e.preventDefault(); var f = e.deltaY < 0 ? 1.05 : .95; if (o.type === 'image') { o.w *= f; o.h *= f; } else o.size = clamp(o.size * f, 12, 600); render(); }, { passive: false });
  document.addEventListener('keydown', function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    var typing = /INPUT|TEXTAREA|SELECT/.test(tag) && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox';
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { if (typing) return; e.preventDefault(); (e.shiftKey ? el.redo : el.undo).click(); return; }
    if (typing) return; var o = byId(selId); if (!o) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(o.id); }
    else if (/^Arrow/.test(e.key)) { e.preventDefault(); var d = e.shiftKey ? 10 : 2; if (e.key === 'ArrowLeft') o.x -= d; if (e.key === 'ArrowRight') o.x += d; if (e.key === 'ArrowUp') o.y -= d; if (e.key === 'ArrowDown') o.y += d; render(); clearTimeout(restore.t); restore.t = setTimeout(commit, 400); }
  });

  /* ---------- close ---------- */
  q('continue').addEventListener('click', function () { el.add.click(); });
  q('close').addEventListener('click', function (e) {
    e.preventDefault();
    if (dirty && !confirm('Leave the customiser? Your design will be lost.')) return;
    if (overlay) { closeOverlay(); return; }
    dirty = false;
    var same = document.referrer && new URL(document.referrer).origin === location.origin;
    if (same && history.length > 1) history.back(); else location.href = P ? '/products/' + P.handle : D.shopUrl;
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- export + cart ---------- */
  function renderTo(w, withMock, mockImg, sd) {
    sd = sd || side; var ar = areaFor(sd) || area, Hs = W / ar.ratio, c = document.createElement('canvas'), sc, x;
    var list = objs.filter(function (o) { return (o.side || 'front') === sd; });
    if (withMock) {
      var kS = mockMode === 'sample' && sampleKind(), S = kS && samples[kS + '|' + sd], r = S ? S.w / S.h : (parseFloat(el.stage.dataset.ratio) || .8);
      c.width = w; c.height = Math.round(w / r); x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); if (mockImg) x.drawImage(mockImg, 0, 0, c.width, c.height); else drawBlank(x, c.width, c.height, sd);
      sc = (c.width * ar.width / 100) / W; x.save(); x.beginPath(); x.rect(c.width * ar.left / 100, c.height * ar.top / 100, W * sc, Hs * sc); x.clip();
      drawScene(x, list, sc, c.width * ar.left / 100, c.height * ar.top / 100); x.restore();
    } else {
      sc = w / W; c.width = w; c.height = Math.round(Hs * sc); x = c.getContext('2d');
      drawScene(x, list, sc, 0, 0);
    }
    return c;
  }
  function blobOf(c, name) { return new Promise(function (res) { try { c.toBlob(function (b) { res(b ? new File([b], name, { type: 'image/png' }) : null); }, 'image/png'); } catch (e) { res(null); } }); }
  function exportPreview(sd) {
    sd = sd || side;
    return new Promise(function (res) {
      if (blankMode) { try { blobOf(renderTo(1000, true, null, sd), 'p2g-preview.png').then(res); } catch (e) { res(null); } return; }
      var im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = function () { try { blobOf(renderTo(1000, true, im, sd), 'p2g-preview.png').then(res); } catch (e) { res(null); } };
      im.onerror = function () { res(null); }; im.src = el.mock.src;
    });
  }
  /* ---------- preview: the finished design as mockups ---------- */
  var pv = { views: [], cur: 'front', tok: 0 };
  function silhouette(S_) {
    /* garment alpha = recolour mask with any enclosed holes (e.g. the neck label) filled in */
    if (S_.sil) return S_.sil;
    var w = S_.w, h = S_.h, n = w * h, out = new Uint8Array(n), st = new Int32Array(n), sp = 0, i;
    function push(j) { if (!out[j] && S_.mask[j] < 128) { out[j] = 1; st[sp++] = j; } }
    for (i = 0; i < w; i++) { push(i); push(n - w + i); }
    for (i = 0; i < h; i++) { push(i * w); push(i * w + w - 1); }
    while (sp) { var j = st[--sp], x = j % w; if (x) push(j - 1); if (x < w - 1) push(j + 1); if (j >= w) push(j - w); if (j < n - w) push(j + w); }
    var c = document.createElement('canvas'); c.width = w; c.height = h; var cx = c.getContext('2d'), id = cx.createImageData(w, h);
    for (i = 0; i < n; i++) id.data[i * 4 + 3] = out[i] ? S_.mask[i] : 255;
    cx.putImageData(id, 0, 0); S_.sil = c; return c;
  }
  function baseShot(sd) {
    if (blankMode) return Promise.resolve(renderTo(1400, true, null, sd));
    return loadImg(el.mock.src, true).then(function (im) { return renderTo(1400, true, im, sd); });
  }
  function closeUp(shot, sd) {
    var ar = areaFor(sd) || area, aw = shot.width * ar.width / 100, ah = aw / ar.ratio, pad = aw * .1;
    var c = document.createElement('canvas'); c.width = 1200; c.height = Math.round(1200 * (ah + pad * 2) / (aw + pad * 2));
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(shot, shot.width * ar.left / 100 - pad, shot.height * ar.top / 100 - pad, aw + pad * 2, ah + pad * 2, 0, 0, c.width, c.height);
    return c;
  }
  function scene(shot, S_, kind) {
    var N = 1400, c = document.createElement('canvas'); c.width = c.height = N; var x = c.getContext('2d'), i;
    if (kind === 'wood') {
      var r = 7, rnd = function () { r = (r * 16807) % 2147483647; return r / 2147483647; };
      for (i = 0; i < 7; i++) {
        x.fillStyle = 'hsl(30,' + (30 + rnd() * 8) + '%,' + (66 + rnd() * 9) + '%)'; x.fillRect(i * N / 7, 0, N / 7 + 1, N);
        for (var g = 0; g < 26; g++) {
          var gx = i * N / 7 + rnd() * N / 7; x.strokeStyle = 'rgba(110,70,35,' + (.05 + rnd() * .1) + ')'; x.lineWidth = 1 + rnd() * 3; x.beginPath(); x.moveTo(gx, 0);
          x.bezierCurveTo(gx + (rnd() - .5) * 60, N * .33, gx + (rnd() - .5) * 60, N * .66, gx + (rnd() - .5) * 30, N); x.stroke();
        }
        x.fillStyle = 'rgba(70,40,15,.28)'; x.fillRect(i * N / 7, 0, 3, N);
      }
    } else {
      var bg = x.createLinearGradient(0, 0, 0, N); bg.addColorStop(0, '#d9d3ca'); bg.addColorStop(.72, '#eee9e2'); bg.addColorStop(.721, '#d5cdc1'); bg.addColorStop(1, '#e6dfd5'); x.fillStyle = bg; x.fillRect(0, 0, N, N);
      var li = x.createRadialGradient(N * .3, N * .18, 0, N * .3, N * .18, N * .9); li.addColorStop(0, 'rgba(255,252,240,.75)'); li.addColorStop(1, 'rgba(255,252,240,0)'); x.fillStyle = li; x.fillRect(0, 0, N, N);
    }
    var cut = document.createElement('canvas'); cut.width = shot.width; cut.height = shot.height;
    var cx = cut.getContext('2d'); cx.drawImage(shot, 0, 0); cx.globalCompositeOperation = 'destination-in'; cx.drawImage(silhouette(S_), 0, 0, cut.width, cut.height);
    var s = N * .96 / Math.max(cut.width, cut.height), w = cut.width * s, h = cut.height * s;
    x.save(); x.translate(N / 2, N / 2); if (kind === 'wood') x.rotate(-.075);
    x.shadowColor = 'rgba(0,0,0,.38)'; x.shadowBlur = kind === 'wood' ? 38 : 70; x.shadowOffsetX = kind === 'wood' ? 16 : 34; x.shadowOffsetY = kind === 'wood' ? 24 : 42;
    x.drawImage(cut, -w / 2, -h / 2, w, h); x.restore();
    return c;
  }
  function toUrl(c) { return c.toDataURL('image/jpeg', .88); }
  function pvShow(id) {
    var v = pv.views.filter(function (x) { return x.id === id; })[0] || pv.views[0]; if (!v) return;
    pv.cur = v.id; q('pvimg').src = v.url; q('pvimg').alt = v.name;
    qa('[data-pv]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-pv') === v.id); });
  }
  function pvBuild() {
    var tok = ++pv.tok, sides = designSides(); if (sides.indexOf('front') < 0) sides.unshift('front');
    return Promise.all(sides.map(baseShot)).then(function (shots) {
      if (tok !== pv.tok) return;
      var views = [], names = { front: 'Front', back: 'Back' };
      var focus = designSides()[0], main = shots[focus ? sides.indexOf(focus) : 0];
      shots.forEach(function (sh, i) { views.push({ id: sides[i], name: names[sides[i]], url: toUrl(sh) }); });
      if (focus) views.push({ id: 'close', name: 'Close-up', url: toUrl(closeUp(shots[sides.indexOf(focus)], focus)) });
      var kind = mockMode === 'sample' && sampleKind(), S_ = kind && samples[kind + '|' + (focus || 'front')];
      if (S_) { views.push({ id: 'wood', name: 'Flat lay', url: toUrl(scene(main, S_, 'wood')) }); views.push({ id: 'studio', name: 'Studio', url: toUrl(scene(main, S_, 'studio')) }); }
      pv.views = views;
      var t = q('pvthumbs'); t.innerHTML = '';
      views.forEach(function (v) {
        var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-pv', v.id);
        var im = document.createElement('img'); im.alt = ''; im.src = v.url; var sp = document.createElement('span'); sp.textContent = v.name; b.appendChild(im); b.appendChild(sp);
        b.addEventListener('click', function () { pvShow(v.id); }); t.appendChild(b);
      });
      pvShow(pv.cur);
      var cb = q('pvcolours'), ci = idxOf(/colou?r/i); cb.innerHTML = '';
      if (ci > -1 && kind && P.options[ci].values.length > 1) P.options[ci].values.forEach(function (name) {
        var b = document.createElement('button'); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.className = name === sel[ci] ? 'is-active' : '';
        var d = document.createElement('i'); d.style.background = hexForColour(name); b.appendChild(d);
        b.addEventListener('click', function () { Promise.resolve(chooseOption(ci, name)).then(pvBuild); }); cb.appendChild(b);
      });
    }).catch(function (e) { if (window.console) console.warn('[p2g] preview failed', e); q('pv').hidden = true; say('We couldn\u2019t build the preview. You can still continue with your order.'); });
  }
  function pvClose() { q('pv').hidden = true; pv.tok++; }
  if (q('pvbtn')) q('pvbtn').addEventListener('click', function () {
    if (!P || working) return;
    selId = null; syncEditor(); renderLayers(); render();
    pv.cur = designSides()[0] || 'front'; q('pvimg').removeAttribute('src'); q('pvthumbs').innerHTML = ''; q('pvcolours').innerHTML = '';
    q('pv').hidden = false; pvBuild();
  });
  q('pvclose').addEventListener('click', pvClose); q('pvedit').addEventListener('click', pvClose);
  q('pv').addEventListener('click', function (e) { if (e.target === q('pv')) pvClose(); });
  q('pvgo').addEventListener('click', function () { pvClose(); el.add.click(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !q('pv').hidden) pvClose(); });

  /* ---------- order steps: review -> colours & sizes -> done ---------- */
  function designSides() { return ['front', 'back'].filter(function (sd) { return liveObjs().some(function (o) { return (o.side || 'front') === sd; }); }); }
  var previews = {};
  var sheet = q('sheet'), step = 'confirm', plain = false, previewFile = null, previewUrl = '', qtys = {}, stepColour = null, upsCache = null, building = false;
  var tiers = String(D.tiers || '').split(',').map(function (t) { var m = t.split(':'); return { q: +m[0], p: +m[1] }; }).filter(function (t) { return t.q > 0 && t.p > 0; }).sort(function (a, b) { return a.q - b.q; });
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : t; return d.innerHTML; }
  function money(c) { return fmtr.format(c / 100); }
  function liveObjs() { return objs.filter(function (o) { return !o.hidden && ((o.side || 'front') !== 'back' || hasBack()); }); }
  function setStep(n) {
    step = n; if (n === 'options' && window.p2gGiftLoad) window.p2gGiftLoad();
    qa('[data-cz-step]').forEach(function (x) { x.hidden = x.getAttribute('data-cz-step') !== n; });
    var t = n === 'options' ? S.optionsTitle : n === 'done' ? S.doneTitle : (plain || !liveObjs().length ? S.emptyTitle : S.reviewTitle);
    q('stitle').textContent = t; q('sback').hidden = n !== 'options';
    sheet.querySelector('.p2g-cz__sheet').scrollTop = 0;
  }
  function openSheet() { sheet.hidden = false; }
  function closeSheet() { sheet.hidden = true; }
  q('sclose').addEventListener('click', closeSheet);
  q('sedit').addEventListener('click', closeSheet); q('sedit2').addEventListener('click', closeSheet);
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  q('sback').addEventListener('click', function () { setStep('confirm'); });

  q('scontinue').dataset.label = q('scontinue').textContent; q('splain').dataset.label = q('splain').textContent;
  el.add.addEventListener('click', function () {
    if (busy || working || !P || !variant) return;
    plain = !liveObjs().length;
    selId = null; render(); syncEditor();
    var agree = q('agree'); agree.checked = false;
    q('confirmdesign').hidden = plain; q('confirmempty').hidden = !plain;
    q('splain').hidden = plain; q('scontinue').disabled = !plain;
    q('scontinue').textContent = plain ? q('splain').dataset.label : q('scontinue').dataset.label;
    var th = q('prevthumb'); th.removeAttribute('src');
    setStep('confirm'); openSheet();
    var th2 = q('prevthumb2'); th2.hidden = true; th2.removeAttribute('src'); previews = {};
    if (plain) { th.src = plainThumb(); return; }
    var sides = designSides();
    Promise.all(sides.map(function (sd) { return exportPreview(sd); })).then(function (fs) {
      fs.forEach(function (f, i) { previews[sides[i]] = f; });
      previewFile = fs[0];
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (fs[0]) { previewUrl = URL.createObjectURL(fs[0]); th.src = previewUrl; }
      else { try { previewUrl = renderTo(600, false, null, sides[0]).toDataURL('image/png'); th.src = previewUrl; } catch (e) { th.src = plainThumb(); } }
      if (fs[1]) { th2.src = URL.createObjectURL(fs[1]); th2.hidden = false; }
    });
  });
  q('agree').addEventListener('change', function () { q('scontinue').disabled = !this.checked; });
  q('scontinue').addEventListener('click', function () { if (q('scontinue').disabled) return; qtysInit(); renderOptionsStep(); setStep('options'); });
  q('splain').addEventListener('click', function () { plain = true; qtysInit(); renderOptionsStep(); setStep('options'); });

  function idxOf(re) { for (var i = 0; i < P.options.length; i++) if (re.test(optName(P.options[i]))) return i; return -1; }
  function vFor(colour, size) {
    var ci = idxOf(/colou?r/i), si = idxOf(/size/i);
    return P.variants.filter(function (v) {
      return sel.every(function (x, i) { var val = v['option' + (i + 1)]; if (i === ci) return val === colour; if (i === si) return val === size; return val === x; });
    })[0];
  }
  function qtysInit() { qtys = {}; if (variant) qtys[variant.id] = 1; var ci = idxOf(/colou?r/i); stepColour = ci > -1 ? variant['option' + (ci + 1)] : null; }
  function colourQty(c) { var ci = idxOf(/colou?r/i), n = 0; P.variants.forEach(function (v) { if (qtys[v.id] && (ci < 0 || v['option' + (ci + 1)] === c)) n += qtys[v.id]; }); return n; }
  function totals() {
    var n = 0, sub = 0; P.variants.forEach(function (v) { var x = qtys[v.id] || 0; n += x; sub += x * v.price; });
    var pct = 0; tiers.forEach(function (t) { if (n >= t.q) pct = t.p; });
    return { n: n, sub: sub, pct: pct, disc: Math.round(sub * pct / 100) };
  }
  function renderOptionsStep() {
    var ci = idxOf(/colou?r/i), si = idxOf(/size/i), cbox = q('colours'), sbox = q('sizes');
    cbox.innerHTML = ''; sbox.innerHTML = '';
    if (ci > -1) {
      var cvals = P.options[ci].values || [];
      cbox.hidden = false;
      cvals.forEach(function (c) {
        var sample = P.variants.filter(function (v) { return v['option' + (ci + 1)] === c && sel.every(function (x, i) { return i === ci || i === si || v['option' + (i + 1)] === x; }); })[0] || P.variants.filter(function (v) { return v['option' + (ci + 1)] === c; })[0];
        var b = document.createElement('button'); b.type = 'button'; b.className = 'p2g-cz__cthumb' + (c === stepColour ? ' is-active' : ''); b.title = c; b.setAttribute('aria-label', c);
        var bl = blankFor(c), src = bl ? bl.url.replace(/width=1400/, 'width=160') : (D.fallback === 'variant' ? (sample && sample.featured_image ? fixUrl(sample.featured_image.src) : fixUrl(P.featured_image)) : '');
        if (!bl && mockMode === 'sample') { var kk1 = sampleKind(), S1 = samples[kk1 + '|front']; if (S1) { var cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; var cx = cv.getContext('2d'), sc1 = Math.min(128 / S1.w, 128 / S1.h); cx.drawImage(tinted(S1, hexForColour(c)), (128 - S1.w * sc1) / 2, (128 - S1.h * sc1) / 2, S1.w * sc1, S1.h * sc1); cv.setAttribute('aria-hidden', 'true'); b.appendChild(cv); src = ''; } }
        if (src && bl) { var im0 = document.createElement('img'); im0.alt = ''; im0.src = src; b.appendChild(im0); }
        else if (src) { var im = document.createElement('img'); im.alt = ''; im.src = src + (src.indexOf('?') > -1 ? '&' : '?') + 'width=160'; b.appendChild(im); }
        else { var d = document.createElement('i'); d.style.background = colours[c.toLowerCase()] || cssColor(c); b.appendChild(d); }
        var n = colourQty(c); if (n) { var bd = document.createElement('span'); bd.className = 'bd'; bd.textContent = n; b.appendChild(bd); }
        b.addEventListener('click', function () { stepColour = c; renderOptionsStep(); });
        cbox.appendChild(b);
      });
    } else cbox.hidden = true;
    var svals = si > -1 ? (P.options[si].values || []) : [null];
    svals.forEach(function (sz) {
      var v = vFor(stepColour, sz), row = document.createElement('div'); row.className = 'p2g-cz__srow';
      var q0 = v ? (qtys[v.id] || 0) : 0; if (q0) row.classList.add('is-on');
      var label = sz || (v ? (v.public_title || v.title) : '');
      row.innerHTML = '<div class="nm"><b>' + esc(label) + '</b><span>' + (v ? (v.available ? money(v.price) : esc(S.soldOut)) : '') + '</span></div>' +
        '<div class="stp"><button type="button" data-d="-1" aria-label="Fewer"' + (q0 ? '' : ' disabled') + '>−</button><input type="number" min="0" max="99" value="' + q0 + '" inputmode="numeric" aria-label="Quantity ' + esc(label) + '"><button type="button" data-d="1" aria-label="More"' + (v && v.available ? '' : ' disabled') + '>+</button></div>';
      if (v) {
        var inp = row.querySelector('input'); if (!v.available) inp.disabled = true;
        function setQ(n) { n = clamp(Math.round(+n || 0), 0, 99); if (n) qtys[v.id] = n; else delete qtys[v.id]; renderOptionsStep(); }
        row.querySelectorAll('button').forEach(function (bt) { bt.addEventListener('click', function () { setQ((qtys[v.id] || 0) + (+bt.getAttribute('data-d'))); }); });
        inp.addEventListener('change', function () { setQ(inp.value); });
      }
      sbox.appendChild(row);
    });
    var t = totals();
    q('sumitems').textContent = t.n ? (t.n + (new Set(P.variants.filter(function (v) { return qtys[v.id]; }).map(function (v) { return v.price; })).size === 1 ? ' × ' + money(P.variants.filter(function (v) { return qtys[v.id]; })[0].price) + ' ea' : '')) : '0';
    q('sumdisc').hidden = !t.disc; q('sumdiscv').textContent = '−' + money(t.disc);
    q('sumtotal').textContent = money(t.sub - t.disc);
    q('sadd').disabled = !t.n;
    var box = q('tierbox'); box.hidden = !tiers.length;
    if (tiers.length) {
      var next = tiers.filter(function (x) { return t.n < x.q; })[0], txt;
      if (!next) txt = S.tierDone.replace('{p}', t.pct);
      else if (!t.n || t.pct === 0) txt = S.tierStart.replace('{n}', next.q - t.n).replace('{p}', next.p);
      else txt = S.tierNext.replace('{n}', next.q - t.n).replace('{p}', next.p);
      q('tiertext').innerHTML = txt.replace(/(\d+%?)/g, '<b>$1</b>');
      var bars = q('tierbars'); bars.innerHTML = '';
      tiers.forEach(function (x, i) {
        var prev = i ? tiers[i - 1].q : 0, f = clamp((t.n - prev) / (x.q - prev), 0, 1);
        var c = document.createElement('div'); c.className = 'tb';
        c.innerHTML = '<div class="bar"><i style="width:' + Math.round(f * 100) + '%"></i></div><span>' + (t.n >= x.q ? '' : '🔒 ') + x.p + '%</span>';
        bars.appendChild(c);
      });
    }
  }
  /* gift message: prefilled from the product page, sent as a line property */
  var giftChk = q('giftchk'), giftTxt = q('gifttext');
  function giftVal() { return giftChk && giftChk.checked && giftTxt ? giftTxt.value.trim().slice(0, 200) : ''; }
  function giftSync() { if (!giftChk) return; q('giftbox').hidden = !giftChk.checked; q('giftcount').textContent = giftTxt.value.length; try { sessionStorage.setItem('p2g_gift', giftChk.checked ? giftTxt.value : ''); } catch (e) {} }
  if (giftChk) {
    giftChk.addEventListener('change', function () { giftSync(); if (giftChk.checked) giftTxt.focus(); });
    giftTxt.addEventListener('input', giftSync);
  }
  /* pick up a message typed on the product page */
  function giftLoad() {
    if (!giftChk || giftChk.checked) return;
    var g0 = ''; try { g0 = sessionStorage.getItem('p2g_gift') || ''; } catch (e) {}
    if (g0) { giftTxt.value = g0; giftChk.checked = true; giftSync(); }
  }
  giftLoad(); window.p2gGiftLoad = giftLoad;
  var gb = q('guidebtn'); if (gb) gb.addEventListener('click', function () { var g = q('guide'); g.hidden = !g.hidden; });

  function oerr(t) { var e = q('oerr'); e.textContent = t || ''; e.hidden = !t; }
  q('sadd').addEventListener('click', function () {
    if (busy || !P) return;
    var lines = P.variants.filter(function (v) { return qtys[v.id] > 0; }).map(function (v) { return { v: v, q: qtys[v.id] }; });
    if (!lines.length) return;
    busy = true; oerr(''); var btn = q('sadd'), old = btn.textContent; btn.disabled = true; btn.textContent = S.adding;
    var drawer = document.querySelector('cart-drawer'), live = liveObjs();
    var lastRes = null, props = null, firstDone;
    function post(fd) {
      return fetch(D.addUrl, { method: 'POST', body: fd, headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } }).then(function (r) { return r.json(); })
        .then(function (res) { if (res.status || res.errors) throw new Error(res.description || res.message || 'Could not add to cart.'); return res; });
    }
    function files() {
      var sides = plain ? ['front'] : designSides();
      return Promise.all(sides.map(function (sd) {
        var pc = null; if (!plain) { try { pc = renderTo(2400, false, null, sd); } catch (e) { pc = null; } }
        return Promise.all([pc ? blobOf(pc, 'p2g-print-' + sd + '.png') : null, previews[sd] ? Promise.resolve(previews[sd]) : exportPreview(sd)]).then(function (r) { if (r[1]) previews[sd] = r[1]; return { sd: sd, print: r[0], prev: r[1] }; });
      }));
    }
    firstDone = files().then(function (list) {
      var fd = new FormData(); fd.append('id', lines[0].v.id); fd.append('quantity', lines[0].q);
      list.forEach(function (it, i) {
        if (it.prev) fd.append('properties[' + (i === 0 ? '_Preview' : '_PreviewBack') + ']', it.prev, 'p2g-preview-' + it.sd + '.png');
        if (it.print) fd.append('properties[Print file' + (list.length > 1 || it.sd === 'back' ? ' (' + it.sd + ')' : '') + ']', it.print, 'p2g-print-' + it.sd + '.png');
      });
      if (plain) fd.append('properties[_Plain]', '1');
      if (giftVal()) fd.append('properties[Gift message]', giftVal());
      if (!plain) {
        var used = []; live.forEach(function (o) { if (o.type === 'image' && !imgs[o.imgId].gen && used.indexOf(o.imgId) < 0) used.push(o.imgId); });
        used.slice(0, 6).forEach(function (id, i) { var f = imgs[id].file; if (f) fd.append('properties[Photo ' + (i + 1) + ']', f, f.name); });
        var texts = live.filter(function (o) { return o.type === 'text' || o.art; }).map(function (o) { return (o.art || o.text).replace(/\n/g, ' / '); });
        if (texts.length) fd.append('properties[Text]', texts.join(' | ').slice(0, 200));
        fd.append('properties[_Layout]', JSON.stringify(live.map(function (o) { return o.type === 'text' ? { s: o.side || 'front', t: 'text', text: o.text, font: o.font, size: Math.round(o.size), color: o.color, x: Math.round(o.x), y: Math.round(o.y), r: +(o.rot || 0).toFixed(2) } : { s: o.side || 'front', t: 'img', x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), h: Math.round(o.h), r: +(o.rot || 0).toFixed(2), f: o.filter }; })));
      }
      if (lines.length === 1 && drawer && typeof drawer.getSectionsToRender === 'function') { fd.append('sections', drawer.getSectionsToRender().map(function (s) { return s.id; }).join(',')); fd.append('sections_url', window.location.pathname); }
      return post(fd);
    }).then(function (res) { lastRes = res; props = res.properties || {}; return res; });
    lines.slice(1).forEach(function (ln, i) {
      firstDone = firstDone.then(function () {
        var fd = new FormData(); fd.append('id', ln.v.id); fd.append('quantity', ln.q);
        Object.keys(props || {}).forEach(function (k) { if (props[k] != null && props[k] !== '') fd.append('properties[' + k + ']', props[k]); });
        if (i === lines.length - 2 && drawer && typeof drawer.getSectionsToRender === 'function') { fd.append('sections', drawer.getSectionsToRender().map(function (s) { return s.id; }).join(',')); fd.append('sections_url', window.location.pathname); }
        return post(fd).then(function (res) { lastRes = res; });
      });
    });
    firstDone.then(function () {
      dirty = false; noSave = true; draftClear();
      if (giftChk) { giftChk.checked = false; giftTxt.value = ''; giftSync(); }
      if (typeof publish === 'function' && window.PUB_SUB_EVENTS) { try { publish(PUB_SUB_EVENTS.cartUpdate, { source: 'p2g-customiser', productVariantId: lines[0].v.id, cartData: lastRes }); } catch (e) {} }
      renderDone(lines); setStep('done');
    }).catch(function (e) { oerr(e && e.message ? e.message : 'Could not add to cart.'); })
      .then(function () { busy = false; btn.textContent = old; btn.disabled = !totals().n; });
  });

  function renderDone(lines) {
    var ul = q('doneitems'); ul.innerHTML = '';
    var pf = !plain && previews[designSides()[0]], thumb = plain ? plainThumb() : (pf ? URL.createObjectURL(pf) : (previewUrl || plainThumb()));
    lines.forEach(function (ln) {
      var li = document.createElement('li');
      li.innerHTML = '<img alt="" src="' + esc(thumb) + '"><div><b>' + esc(P.title) + '</b><span>' + esc(ln.v.public_title || ln.v.title || '') + '</span></div><em>× ' + ln.q + '</em>';
      ul.appendChild(li);
    });
    var withDesign = !plain && liveObjs().length && others.filter(function (p) { return p.handle !== P.handle; }).length > 0;
    fetch('/cart.js', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (c) { q('cartcount').textContent = c.item_count; if (withDesign) upsNudge(c.item_count); }).catch(function () {});
    if (withDesign) drawDesignUpsell(); else { restoreUpsellText(); loadUpsell(); }
  }
  /* "see your design on another product": every other product shown with the customer's own design, one tap to order it */
  function restoreUpsellText() {
    var box = q('upsell'), h = box.querySelector('h3'), hint = q('upshint'), n = q('upsnudge');
    if (h.dataset.orig) h.textContent = h.dataset.orig; if (hint.dataset.orig) hint.textContent = hint.dataset.orig; n.hidden = true;
  }
  function upsNudge(n) {
    var box = q('upsnudge'); if (!tiers.length || !S.upsDesign) { box.hidden = true; return; }
    var next = tiers.filter(function (x) { return n < x.q; })[0], pct = 0; tiers.forEach(function (x) { if (n >= x.q) pct = x.p; });
    var txt = !next ? S.tierDone.replace('{p}', pct) : (pct ? S.tierNext : S.tierStart).replace('{n}', next.q - n).replace('{p}', next.p);
    box.innerHTML = txt.replace(/(\d+%?)/g, '<b>$1</b>'); box.hidden = false;
  }
  function drawDesignUpsell() {
    var box = q('upsell'), ul = q('upslist'), more = q('upsmore'), h = box.querySelector('h3'), hint = q('upshint');
    if (!h.dataset.orig) { h.dataset.orig = h.textContent; hint.dataset.orig = hint.textContent; }
    if (S.upsHeading) h.textContent = S.upsHeading; if (S.upsDesign) hint.textContent = S.upsDesign;
    ul.innerHTML = ''; more.hidden = true;
    var list = others.filter(function (p) { return p.handle !== P.handle; }); box.hidden = !list.length; if (!list.length) return;
    var src = source();
    list.forEach(function (p) {
      var v = variantFor(p), li = document.createElement('li');
      li.innerHTML = '<canvas width="240" height="240" aria-hidden="true"></canvas><div><b></b><span></span></div><button type="button" class="p2g-cz__ghost p2g-cz__ups-add"></button>';
      li.querySelector('b').textContent = p.title; li.querySelector('span').textContent = money(v.price);
      var bt = li.querySelector('button'); bt.textContent = S.upsAdd || 'Add this design';
      bt.addEventListener('click', function () { addDesignTo(p.handle, v.id, bt); });
      ul.appendChild(li); drawTile(li.querySelector('canvas'), p, v, src);
    });
  }
  function addDesignTo(h, vid, bt) {
    if (busy || switching || working) return;
    var old = bt.textContent; qa('.p2g-cz__ups-add').forEach(function (b) { b.disabled = true; }); bt.textContent = S.adding;
    Promise.resolve(switchProduct(h, vid)).then(function () {
      if (!P || P.handle !== h) return;
      plain = false; previews = {}; previewFile = null; if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
      qtysInit(); renderOptionsStep(); setStep('options');
    }).then(function () { qa('.p2g-cz__ups-add').forEach(function (b) { b.disabled = false; }); bt.textContent = old; });
  }
  function loadUpsell() {
    var box = q('upsell'); if (!D.upsellLimit || !P.id) return;
    if (upsCache && upsCache.id === P.id) return drawUpsell(upsCache.list);
    fetch('/recommendations/products.json?product_id=' + P.id + '&limit=' + D.upsellLimit + '&intent=related', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); }).then(function (j) { upsCache = { id: P.id, list: j.products || [] }; drawUpsell(upsCache.list); }).catch(function () { box.hidden = true; });
  }
  function drawUpsell(list) {
    var box = q('upsell'), ul = q('upslist'), more = q('upsmore'); ul.innerHTML = ''; box.hidden = !list.length; if (!list.length) return;
    list.forEach(function (p, i) {
      var pr = typeof p.price === 'string' && p.price.indexOf('.') > -1 ? Math.round(parseFloat(p.price) * 100) : +p.price;
      var li = document.createElement('li'); if (i >= 3) li.hidden = true;
      var img = p.featured_image ? fixUrl(typeof p.featured_image === 'string' ? p.featured_image : p.featured_image.url) : '';
      li.innerHTML = '<img alt="" src="' + esc(img ? img + (img.indexOf('?') > -1 ? '&' : '?') + 'width=160' : '') + '"><div><b>' + esc(p.title) + '</b><span>' + (pr ? money(pr) : '') + '</span></div><a class="p2g-cz__ghost" href="' + esc(p.url) + (p.url.indexOf('?') > -1 ? '&' : '?') + 'customise=1">' + esc(S.chooseOptions) + '</a>';
      ul.appendChild(li);
    });
    if (list.length > 3) { more.hidden = false; more.textContent = S.moreProducts.replace('{n}', list.length - 3); more.onclick = function () { ul.querySelectorAll('li[hidden]').forEach(function (l) { l.hidden = false; }); more.hidden = true; }; } else more.hidden = true;
  }
  q('snew').addEventListener('click', function () {
    objs = []; selId = null; hist = ['[]']; hi = 0; qtys = {}; plain = false; previewFile = null; dirty = false; noSave = true; draftClear(); syncUndo(); syncEditor(); renderLayers(); render(); closeSheet(); el.panel.scrollTop = 0;
  });


  /* ---------- save my design: autosaved on this device, offered again on the next visit ---------- */
  var DRAFT_MAX = 30 * 864e5, saveSig = '', saving = false, noSave = false, savedT = null;
  function idb() { return new Promise(function (res, rej) { if (!window.indexedDB) return rej(); try { var r = indexedDB.open('p2g-customiser', 1); r.onupgradeneeded = function () { r.result.createObjectStore('d'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(); }; } catch (e) { rej(); } }); }
  function idbDo(mode, fn) { return idb().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction('d', mode), r = fn(t.objectStore('d')); t.oncomplete = function () { res(r && r.result); db.close(); }; t.onerror = t.onabort = function () { rej(); db.close(); }; }); }); }
  function draftGet() { return idbDo('readonly', function (s) { return s.get('draft'); }).then(function (d) { return d && d.v === 1 && Date.now() - d.t < DRAFT_MAX ? d : null; }, function () { return null; }); }
  function draftClear() { try { localStorage.removeItem('p2g_draft'); } catch (e) {} saveSig = ''; return idbDo('readwrite', function (s) { return s.delete('draft'); }).catch(function () {}); }
  function savedFlash() { var n = q('saved'); if (!n) return; n.hidden = false; clearTimeout(savedT); savedT = setTimeout(function () { n.hidden = true; }, 2600); }
  function blobFromCanvas(c) { return new Promise(function (res) { try { c.toBlob(function (b) { res(b); }, 'image/png'); } catch (e) { res(null); } }); }
  function saveDraft() {
    if (saving || noSave || busy || switching || drag || working || !P || !variant || !objs.length) return;
    var sig = serial(); if (sig === saveSig) return;
    saving = true;
    var used = {}; objs.forEach(function (o) { if (o.imgId) used[o.imgId] = 1; }); uploads.forEach(function (id) { used[id] = 1; });
    var rec = { v: 1, t: Date.now(), handle: P.handle, objs: JSON.parse(sig), areas: areasOf(P, variant), nextId: nextId, ordSeq: ordSeq, uploads: uploads.slice(), edge: edgePref, imgs: {}, thumb: '' };
    var jobs = Object.keys(used).filter(function (id) { return imgs[id]; }).map(function (id) {
      var im = imgs[id], r = rec.imgs[id] = { name: im.name };
      if (im.gen) { r.url = im.url; return null; }
      r.blob = im.file; r.fname = im.file ? im.file.name : 'photo.jpg';
      if (!im.cut) return null;
      if (im._cutBlob) { r.cut = im._cutBlob; return null; }
      return blobFromCanvas(im.cut).then(function (b) { im._cutBlob = b; r.cut = b; });
    });
    try { rec.thumb = renderTo(280, false, null, 'front').toDataURL('image/png'); } catch (e) {}
    Promise.all(jobs).then(function () { return idbDo('readwrite', function (s) { return s.put(rec, 'draft'); }); })
      .then(function () { saveSig = sig; try { localStorage.setItem('p2g_draft', JSON.stringify({ t: rec.t })); } catch (e) {} savedFlash(); })
      .catch(function () {}).then(function () { saving = false; });
  }
  setInterval(saveDraft, 3000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) saveDraft(); });
  window.addEventListener('pagehide', saveDraft);
  function restoreDraft(d) {
    var ids = Object.keys(d.imgs);
    return Promise.all(ids.map(function (id) {
      var r = d.imgs[id];
      if (r.url) return loadImg(r.url).then(function (im) { imgs[id] = { el: im, url: r.url, name: r.name, gen: true }; });
      if (!r.blob) return null;
      var url = URL.createObjectURL(r.blob);
      return loadImg(url).then(function (im) {
        var o = imgs[id] = { el: im, file: new File([r.blob], r.fname || 'photo.jpg', { type: r.blob.type || 'image/jpeg' }), url: url, name: r.name };
        if (!r.cut) return;
        var cu = URL.createObjectURL(r.cut); o._cutBlob = r.cut;
        return loadImg(cu).then(function (ci) { var c = document.createElement('canvas'); c.width = ci.naturalWidth; c.height = ci.naturalHeight; c.getContext('2d').drawImage(ci, 0, 0); o.cut = c; URL.revokeObjectURL(cu); });
      });
    })).then(function () {
      var to = areasOf(P, variant), c = colourName(variant);
      objs = adapt(d.objs, d.areas, to).filter(function (o) { return !o.imgId || imgs[o.imgId]; });
      nextId = Math.max(nextId, d.nextId || 1); ordSeq = Math.max(ordSeq, d.ordSeq || 1);
      uploads = (d.uploads || []).filter(function (id) { return imgs[id]; });
      if (d.edge) edgePref = d.edge;
      objs.forEach(function (o) { if (o.tpl === 'bg') o.forColour = c; if (o.type === 'text') ensureFont(o); });
      derived = serial(); saveSig = derived; hist = [derived]; hi = 0; syncUndo(); noSave = false;
      selId = null; side = 'front'; backOn = false; qtys = {}; previews = {}; previewFile = null;
      applySide(); syncEditor(); renderLayers(); renderUploads(); syncSlots(); fit(); render(); drawProducts();
      if (!hasBack() && D.noBack && objs.some(function (o) { return o.side === 'back' && !o.hidden; })) say(D.noBack);
    });
  }
  function checkDraft() {
    var box = q('resume'); if (!box || objs.length) return;
    var auto = false; try { auto = sessionStorage.getItem('p2g_resume') === '1'; sessionStorage.removeItem('p2g_resume'); } catch (e) {}
    draftGet().then(function (d) {
      if (!d || objs.length || !P) return;
      if (auto) { restoreDraft(d); return; }
      q('resumeimg').src = d.thumb || ''; q('resumeimg').hidden = !d.thumb;
      q('resumedate').textContent = new Date(d.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      box.hidden = false;
      q('resumego').onclick = function () { box.hidden = true; restoreDraft(d); };
      q('resumeno').onclick = function () { box.hidden = true; draftClear(); };
    });
  }
  window.p2gCheckDraft = checkDraft;
  function closeOverlay() { root.hidden = true; document.body.classList.remove('p2g-cz-open'); closeSheet(); }
  window.p2gCustomiser = {
    open: function (handle, vid) {
      root.hidden = false; document.body.classList.add('p2g-cz-open');
      if (P && P.handle !== handle && objs.length) { switchProduct(handle, vid); }
      else if (!P || P.handle !== handle) { loadProduct(handle, vid); }
      else { if (vid) { var v = P.variants.filter(function (x) { return x.id === +vid; })[0]; if (v) { variant = v; sel = [v.option1, v.option2, v.option3].slice(0, P.options.length); renderOptions(); showPrice(); setMock(); } } checkDraft(); }
      requestAnimationFrame(function () { fit(); setTimeout(fit, 80); });
    },
    close: closeOverlay
  };
  function showInspo() {
    var g = el.inspogrid; g.innerHTML = '';
    var ci = idxOf(/colou?r/i), si = idxOf(/size/i);
    function src(u, w) { u = fixUrl(typeof u === 'object' && u ? u.src : u); return u ? u + (u.indexOf('?') > -1 ? '&' : '?') + 'width=' + w : ''; }
    if (ci > -1) {
      (P.options[ci].values || []).forEach(function (c) {
        var sample = P.variants.filter(function (v) { return v['option' + (ci + 1)] === c && sel.every(function (x, i) { return i === ci || i === si || v['option' + (i + 1)] === x; }); })[0] || P.variants.filter(function (v) { return v['option' + (ci + 1)] === c; })[0];
        var b = document.createElement('button'); b.type = 'button'; b.className = 'p2g-cz__inspotile' + (c === sel[ci] ? ' is-active' : ''); b.setAttribute('aria-pressed', c === sel[ci]);
        var u = sample && sample.featured_image ? src(sample.featured_image, 500) : src(P.featured_image, 500);
        if (u) { var im = document.createElement('img'); im.alt = ''; im.src = u; b.appendChild(im); } else { var d = document.createElement('i'); d.style.background = hexForColour(c); b.appendChild(d); }
        var sp = document.createElement('span'); sp.textContent = c; b.appendChild(sp);
        b.addEventListener('click', function () { chooseOption(ci, c); el.inspopanel.hidden = true; });
        g.appendChild(b);
      });
    } else {
      (P.images || []).slice(0, 10).forEach(function (u) { var im = document.createElement('img'); im.alt = ''; im.src = src(u, 900); g.appendChild(im); });
    }
    el.inspopanel.hidden = false;
  }
  el.inspo.addEventListener('click', showInspo);
  q('inspoclose').addEventListener('click', function () { el.inspopanel.hidden = true; });
  el.inspopanel.addEventListener('click', function (e) { if (e.target === el.inspopanel) el.inspopanel.hidden = true; });
  q('backadd').addEventListener('click', function () { backOn = true; syncSides(); el.panel.scrollTop = 0; });
  q('backskip').addEventListener('click', function () { setSide('front'); });
  q('backdel').addEventListener('click', function () {
    var had = objs.some(function (o) { return o.side === 'back'; });
    objs = objs.filter(function (o) { return o.side !== 'back'; });
    selId = null; if (had) commit();
    setSide('front'); el.panel.scrollTop = 0;
    if (had) say(D.backRemoved);
  });
  qa('[data-cz-side]').forEach(function (b) { b.addEventListener('click', function () { if (b.getAttribute('data-cz-side') !== side) setSide(b.getAttribute('data-cz-side')); }); });
  if (!overlay) { document.body.classList.add('p2g-cz-open'); loadProduct(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
})();
