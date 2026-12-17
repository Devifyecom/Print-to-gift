/* p2g-customiser-fx: background removal, word art, stickers, photo masks and print backgrounds for the P2G customiser.
   Everything is generated in the browser. Background removal lazy-loads transformers.js + the Apache-2.0 "ormbg" model. */
(function () {
  'use strict';
  var FX = window.P2GFX = {};
  function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  /* ---------- background removal ---------- */
  var worker = null, jobs = {}, jobId = 0;
  function getWorker() {
    if (worker) return worker;
    var code = [
      "let p;",
      "async function get(){ const t = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5'); t.env.allowLocalModels = false;",
      "  return t.pipeline('background-removal', 'onnx-community/ormbg-ONNX', { dtype: 'q8' }); }",
      "let chain = Promise.resolve();",
      "onmessage = (e) => { chain = chain.then(async () => {",
      "  try { if (!p) p = get().catch(x => { p = null; throw x; });",
      "    if (e.data.warm) { await p; return; }",
      "    const out = await (await p)(e.data.url); const im = Array.isArray(out) ? out[0] : out;",
      "    postMessage({ id: e.data.id, w: im.width, h: im.height, data: im.data });",
      "  } catch (x) { postMessage({ id: e.data.id, err: String(x) }); }",
      "}); };"
    ].join('\n');
    var u = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    worker = new Worker(u, { type: 'module' });
    worker.onmessage = function (e) { var j = jobs[e.data.id]; if (!j) return; delete jobs[e.data.id]; clearTimeout(j.t); e.data.err ? j.rej(new Error(e.data.err)) : j.res(e.data); };
    worker.onerror = function () { var all = jobs; jobs = {}; worker = null; Object.keys(all).forEach(function (k) { clearTimeout(all[k].t); all[k].rej(new Error('worker')); }); };
    return worker;
  }
  /* start downloading the model before the customer has finished picking a photo */
  FX.warm = function () { try { getWorker().postMessage({ warm: 1 }); } catch (e) {} };
  /* returns a canvas with a transparent background */
  FX.removeBackground = function (img) {
    var sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    var src = cv(Math.round(img.naturalWidth * sc), Math.round(img.naturalHeight * sc));
    var sx = src.getContext('2d'); sx.drawImage(img, 0, 0, src.width, src.height);
    return new Promise(function (res, rej) {
      src.toBlob(function (b) {
        if (!b) return rej(new Error('encode'));
        var url = URL.createObjectURL(b), id = ++jobId;
        function done(fn) { return function (v) { URL.revokeObjectURL(url); fn(v); }; }
        var ok = done(function (d) {
          var px = new Uint8ClampedArray(d.data), solid = 0;
          for (var i = 3; i < px.length; i += 4) if (px[i] > 40) solid++;
          if (solid < d.w * d.h * .005) return rej(new Error('empty'));
          var c = cv(d.w, d.h); c.getContext('2d').putImageData(new ImageData(px, d.w, d.h), 0, 0); res(c);
        }), no = done(rej);
        jobs[id] = { res: ok, rej: no, t: setTimeout(function () { delete jobs[id]; no(new Error('timeout')); }, 300000) };
        try { getWorker().postMessage({ id: id, url: url }); } catch (e) { clearTimeout(jobs[id].t); delete jobs[id]; no(e); }
      }, 'image/png');
    });
  };

  /* ---------- word art ---------- */
  var ART = FX.art = [
    { id: 'serifchrome', name: 'Serif Chrome', font: 'Cinzel', weight: 900, fill: ['#ffffff', '#8d9299', '#f4f6f8', '#5d636b', '#e9ecef'], stroke: '#2b2e33', sw: .025 },
    { id: 'y2k', name: 'Y2K', font: 'Audiowide', fill: ['#fff0fb', '#f0a6e8', '#b58cff', '#ffffff'], stroke: '#4b2a7b', sw: .04, skew: -.22, glow: '#e879f9', sparkle: 1 },
    { id: 'bedazzled', name: 'Bedazzled', font: 'UnifrakturCook', weight: 700, fill: ['#ffffff', '#cfd6df'], stroke: '#6b7280', sw: .03, dots: 1 },
    { id: 'metal', name: 'Heavy Metal', font: 'Metal Mania', fill: ['#f5f5f5', '#8a8f98', '#e5e7eb', '#4b5563'], stroke: '#0b0b0b', sw: .045, arch: .18 },
    { id: 'blockchrome', name: 'Block Chrome', font: 'Anton', fill: ['#dbeafe', '#60a5fa', '#ffffff', '#b45309', '#fde68a'], stroke: '#1f2937', sw: .04 },
    { id: 'collegiate', name: 'Collegiate', font: 'Graduate', fill: ['#1e2a4a'], stroke: '#d6b25e', sw: .07, arch: .28 },
    { id: 'miami', name: 'Miami Script', font: 'Yellowtail', fill: ['#ff4fa7', '#d9268a'], stroke: '#4a0b32', sw: .025, shadow: '#22d3ee', depth: .06, rot: -.12 },
    { id: 'pixel', name: 'Pixel Block', font: 'Press Start 2P', fill: ['#3b82f6'], stroke: '#0f2a66', sw: .03 },
    { id: 'action', name: 'Action Movie', font: 'Bungee', fill: ['#fde047', '#f97316', '#dc2626'], stroke: '#3b0a02', sw: .035, skew: -.18, shadow: '#7c2d12', depth: .12 },
    { id: 'airbrush', name: 'Chrome Airbrush', font: 'Rubik Mono One', fill: ['#c7d2fe', '#818cf8', '#ffffff', '#f472b6', '#7c2d92'], stroke: '#1e1b4b', sw: .04 },
    { id: 'neon', name: 'Neon Sign', font: 'Monoton', fill: ['#fdf4ff'], stroke: '#e879f9', sw: .025, glow: '#d946ef' },
    { id: 'horror', name: 'Horror', font: 'Creepster', fill: ['#bef264', '#4d7c0f'], stroke: '#0c1503', sw: .04, shadow: '#000000', depth: .07 },
    { id: 'retro', name: 'Retro Sunset', font: 'Lobster', fill: ['#fde68a', '#fb923c', '#e11d48'], stroke: '#4c0519', sw: .035, shadow: '#4c0519', depth: .1, rot: -.08 },
    { id: 'comic', name: 'Comic Pop', font: 'Bangers', fill: ['#facc15'], stroke: '#111111', sw: .06, shadow: '#dc2626', depth: .1 },
    { id: 'gold', name: 'Luxe Gold', font: 'Playfair Display', weight: 900, fill: ['#fff3b0', '#c9921a', '#ffe58a', '#8a5a00', '#f5d061'], stroke: '#4a3000', sw: .02 },
    { id: 'bubble', name: 'Bubble', font: 'Fredoka', weight: 700, fill: ['#fbcfe8', '#f472b6'], stroke: '#ffffff', sw: .09, shadow: '#be185d', depth: .08 }
  ];
  var fontsReady = null;
  function loadFonts() {
    if (fontsReady) return fontsReady;
    fontsReady = new Promise(function (res) {
      var l = document.createElement('link'); l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?' + ART.map(function (a) { return 'family=' + a.font.replace(/ /g, '+') + (a.weight ? ':wght@' + a.weight : ''); }).join('&') + '&family=Graduate&family=Barlow+Semi+Condensed:wght@800&display=swap';
      l.onload = l.onerror = res; document.head.appendChild(l);
    }).then(function () {
      if (!document.fonts || !document.fonts.load) return;
      return Promise.all(ART.concat([{ font: 'Barlow Semi Condensed', weight: 800 }]).map(function (a) { return document.fonts.load((a.weight || 400) + ' 40px "' + a.font + '"').catch(function () {}); }));
    });
    return fontsReady;
  }
  function trim(c) {
    var w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (var y = 0; y < h; y += 2) for (var x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0 || y1 <= y0) return c;
    x0 = Math.max(0, x0 - 6); y0 = Math.max(0, y0 - 6); x1 = Math.min(w, x1 + 8); y1 = Math.min(h, y1 + 8);
    var o = cv(x1 - x0, y1 - y0); o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o;
  }
  function drawArt(a, text, size) {
    var font = (a.weight || 400) + ' ' + size + 'px "' + a.font + '", sans-serif';
    var m = cv(1, 1).getContext('2d'); m.font = font;
    var tw = Math.ceil(m.measureText(text).width), pad = size, w = tw + pad * 2, h = Math.ceil(size * 2.6 * (a.sy || 1) + tw * (Math.abs(a.rot || 0) + (a.arch || 0)));
    var c = cv(w, h), x = c.getContext('2d');
    function each(fn) {
      x.save(); x.translate(w / 2, h / 2); if (a.sy) x.scale(1, a.sy); if (a.rot) x.rotate(a.rot); if (a.skew) x.transform(1, 0, a.skew, 1, 0, 0);
      x.font = font; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.miterLimit = 2;
      if (!a.arch) { x.textAlign = 'center'; fn(text, 0, 0); }
      else {
        x.textAlign = 'center';
        var chars = Array.from(text), th = a.arch * Math.PI, R = tw / th, pos = 0, sag = R * (1 - Math.cos(th / 2));
        chars.forEach(function (ch) {
          var cw = x.measureText(ch).width, ang = (pos + cw / 2) / tw * th - th / 2;
          x.save(); x.translate(R * Math.sin(ang), R * (1 - Math.cos(ang)) - sag / 2); x.rotate(ang); fn(ch, 0, 0); x.restore(); pos += cw;
        });
      }
      x.restore();
    }
    if (a.depth) {
      var steps = 10;
      for (var i = steps; i > 0; i--) { var o = a.depth * size * i / steps; x.save(); x.translate(o, o); x.fillStyle = a.shadow; x.strokeStyle = a.shadow; x.lineWidth = a.sw * size * 2; each(function (t, px, py) { x.strokeText(t, px, py); x.fillText(t, px, py); }); x.restore(); }
    }
    x.save(); if (a.glow) { x.shadowColor = a.glow; x.shadowBlur = size * .22; }
    x.strokeStyle = a.stroke; x.lineWidth = a.sw * size * 2; each(function (t, px, py) { x.strokeText(t, px, py); }); x.restore();
    var f = a.fill[0];
    if (a.fill.length > 1) { f = x.createLinearGradient(0, -size * .48, 0, size * .48); a.fill.forEach(function (col, i) { f.addColorStop(i / (a.fill.length - 1), col); }); }
    each(function (t, px, py) { x.fillStyle = f; x.fillText(t, px, py); });
    if (a.dots) {
      var d = cv(w, h), dx = d.getContext('2d'), r = rng(7);
      for (var n = 0; n < w * h / (size * size) * 260; n++) { dx.beginPath(); dx.fillStyle = ['#ffffff', '#9aa5b4', '#e0e7ff', '#6b7280'][n & 3]; dx.arc(r() * w, r() * h, size * (.012 + r() * .022), 0, 7); dx.fill(); }
      x.save(); x.globalCompositeOperation = 'source-atop'; x.drawImage(d, 0, 0); x.restore();
    }
    if (a.sparkle) {
      x.fillStyle = '#ffffff';
      [[pad * .7, h * .36, .2], [w - pad * .65, h * .64, .16], [w - pad * 1.1, h * .3, .1]].forEach(function (s) {
        var R2 = s[2] * size; x.beginPath(); x.moveTo(s[0], s[1] - R2);
        x.quadraticCurveTo(s[0], s[1], s[0] + R2, s[1]); x.quadraticCurveTo(s[0], s[1], s[0], s[1] + R2);
        x.quadraticCurveTo(s[0], s[1], s[0] - R2, s[1]); x.quadraticCurveTo(s[0], s[1], s[0], s[1] - R2); x.fill();
      });
    }
    return trim(c);
  }
  FX.wordArt = function (id, text) {
    var a = ART.filter(function (x) { return x.id === id; })[0] || ART[0];
    return loadFonts().then(function () { return drawArt(a, text, Math.round(Math.min(300, 3600 / Math.max(6, text.length)))); });
  };
  FX.wordArtThumb = function (a) {
    return loadFonts().then(function () {
      var t = drawArt(a, a.id === 'miami' ? 'Abcd' : 'ABCD', 70), c = cv(200, 200), x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, 200, 200);
      var s = Math.min(176 / t.width, 120 / t.height); x.drawImage(t, (200 - t.width * s) / 2, (200 - t.height * s) / 2, t.width * s, t.height * s);
      return c.toDataURL('image/png');
    });
  };

  /* ---------- poster templates (bootleg style): storm background + chrome title ---------- */
  function poster(dark, mid, glow, core) {
    core = core || '255,255,255';
    return function (x, w, h, r) {
      x.fillStyle = grad(x, h, [dark, mid, mid, dark]); x.fillRect(0, 0, w, h);
      blobs(x, w, h, r, 30, glow, .2, .28);
      for (var s = 0; s < 7; s++) {
        var lx = w * (.08 + r() * .84), ly = h * (.08 + r() * .5), R = w * (.025 + r() * .035), g = x.createRadialGradient(lx, ly, 0, lx, ly, R);
        g.addColorStop(0, 'rgba(' + core + ',.95)'); g.addColorStop(.25, 'rgba(' + glow + ',.5)'); g.addColorStop(1, 'rgba(' + glow + ',0)'); x.fillStyle = g; x.fillRect(lx - R, ly - R, R * 2, R * 2);
      }
      x.save(); x.lineCap = 'round'; x.lineJoin = 'round'; x.shadowColor = 'rgb(' + glow + ')'; x.shadowBlur = w * .035;
      function bolt(px, py, dir, len, lw) {
        var pts = [[px, py]], end = py + len;
        while (py < end) { px += (r() - .5 + dir) * w * .11; py += h * (.025 + r() * .045); pts.push([px, py]); if (lw > w * .0035 && r() < .28) bolt(px, py, (r() - .5) * 1.6, len * .35, lw * .55); }
        [['rgba(' + glow + ',.8)', lw * 2.6], ['rgba(' + core + ',.95)', lw]].forEach(function (L) {
          x.strokeStyle = L[0]; x.lineWidth = L[1]; x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); }); x.stroke();
        });
      }
      [[.12, .12, .25], [.3, .06, -.2], [.7, .06, .2], [.88, .14, -.3], [.06, .45, .2], [.94, .42, -.2]].forEach(function (b) { bolt(w * b[0], h * b[1], b[2], h * (.3 + r() * .28), w * .0055); });
      x.restore();
    };
  }
  function chrome(fill, stroke, shadow) { return { font: 'Playfair Display', weight: 900, sy: 1.38, fill: fill, stroke: stroke, sw: .022, shadow: shadow, depth: .075, sparkle: 1 }; }
  function glow(dark, mid, light, bolts) {
    return function (x, w, h, r) {
      x.fillStyle = grad(x, h, [dark, mid, mid, dark]); x.fillRect(0, 0, w, h);
      blobs(x, w, h, r, 26, light, .24, .3);
      var g = x.createRadialGradient(w / 2, h * .46, 0, w / 2, h * .46, w * .62);
      g.addColorStop(0, 'rgba(' + light + ',.6)'); g.addColorStop(1, 'rgba(' + light + ',0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.save(); x.lineCap = 'round'; x.lineJoin = 'round'; x.shadowColor = 'rgb(' + light + ')'; x.shadowBlur = w * .04;
      function bolt(px, py, dir, len, lw) {
        var pts = [[px, py]], end = py + len;
        while (py < end) { px += (r() - .5 + dir) * w * .12; py += h * (.025 + r() * .045); pts.push([px, py]); if (lw > w * .0035 && r() < .3) bolt(px, py, (r() - .5) * 1.7, len * .38, lw * .55); }
        [['rgba(' + light + ',.85)', lw * 2.8], ['rgba(255,255,255,.95)', lw]].forEach(function (L) {
          x.strokeStyle = L[0]; x.lineWidth = L[1]; x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); }); x.stroke();
        });
      }
      if (bolts) [[.1, .1, .3], [.34, .3, -.35], [.66, .28, .35], [.9, .1, -.3], [.06, .5, .25], [.94, .48, -.25], [.4, .6, -.2], [.62, .58, .25]].forEach(function (b) { bolt(w * b[0], h * b[1], b[2], h * (.28 + r() * .26), w * .006); });
      for (var s = 0, n = bolts ? 12 : 26; s < n; s++) {
        var sx = w * (.05 + r() * .9), sy = h * (.05 + r() * .88), R = w * (.014 + r() * (bolts ? .026 : .04));
        var sg = x.createRadialGradient(sx, sy, 0, sx, sy, R * 1.5);
        sg.addColorStop(0, 'rgba(255,255,255,.75)'); sg.addColorStop(1, 'rgba(' + light + ',0)'); x.fillStyle = sg; x.fillRect(sx - R * 1.5, sy - R * 1.5, R * 3, R * 3);
        x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(sx, sy - R);
        var k = R * .12;
        x.quadraticCurveTo(sx + k, sy - k, sx + R, sy); x.quadraticCurveTo(sx + k, sy + k, sx, sy + R);
        x.quadraticCurveTo(sx - k, sy + k, sx - R, sy); x.quadraticCurveTo(sx - k, sy - k, sx, sy - R); x.fill();
      }
      x.restore();
    };
  }
  function poster12(id, name, match, shirt, tagline, bg, title, tag, edge) {
    function art(c, o) { var a = { fill: c, stroke: edge[0], shadow: edge[1] }; for (var k in o) a[k] = o[k]; return a; }
    return { id: id, name: name, match: match, shirt: shirt, tagline: tagline, draw: glow.apply(null, bg),
      art: art(title, { font: 'Playfair Display', weight: 900, sy: 1.5, sw: .024, depth: .065, sparkle: 1 }),
      tagArt: art(tag, { font: 'Barlow Semi Condensed', weight: 800, skew: -.2, sw: .045, depth: .06 }) };
  }
  /* `match` picks the template for the selected product colour (first hit in FX.templateFor wins) */
  FX.templates = [
    poster12('superstar', 'Superstar', /black|charcoal|washed|dark gr[ae]y/, '#2f3032', 'Little Superstar', ['#041026', '#0b4f9a', '60,190,255', 1], ['#c9f6ff', '#43c3f0', '#1766c2', '#0b3f94'], ['#d8f6ff', '#4bb2ee'], ['#06234f', '#020d24']),
    poster12('blessing', 'Blessing', /cream|natural|ivory|bone|ecru|off.?white/, '#eee7db', 'Our Little Blessing', ['#f3c3b5', '#f7b9ae', '255,226,208', 0], ['#e9b184', '#d98079', '#c25f70', '#9c4054'], ['#d98f86', '#a84d5b'], ['#6d2b34', '#4f1c25']),
    poster12('loved', 'Forever Loved', /green|olive|forest|emerald|sage/, '#285b40', 'Forever Loved', ['#3a3305', '#8f7a14', '255,224,96', 1], ['#fff4b8', '#e2bd47', '#b8891a', '#8a6207'], ['#fff5c2', '#e0bd4f'], ['#3c2d03', '#1f1701']),
    poster12('shine', 'Born to Shine', /navy|midnight/, '#1d2b4a', 'Born to Shine', ['#3f1204', '#b7480e', '255,160,70', 0], ['#ffd29a', '#f98b37', '#dd4f12', '#a92d05'], ['#ffd8a8', '#f58a3a'], ['#46140a', '#210803']),
    poster12('precious', 'Precious', /maroon|burgundy|wine|plum/, '#63242f', 'Our Precious One', ['#210d38', '#6c3f9e', '205,160,255', 1], ['#f2e4ff', '#c99af0', '#9360c9', '#66339a'], ['#f1e2ff', '#bd93e4'], ['#341251', '#1a0729']),
    poster12('champ', 'Little Champ', /yellow|gold|mustard|honey/, '#d9a842', 'Little Champ', ['#05323b', '#0f7d8c', '110,225,230', 1], ['#9ff0ee', '#27b6c0', '#0d7887', '#07505e'], ['#b4f4f0', '#2eabb5'], ['#042f37', '#021b20']),
    poster12('star', 'A Star is Born', /slate|steel|denim|indigo|light blue|sky/, '#5a7391', 'A Star is Born', ['#5b1726', '#d85a63', '255,160,150', 0], ['#ffc7b5', '#f98d82', '#e25560', '#b7323f'], ['#ffc5bb', '#f47d7d'], ['#571720', '#2c090e']),
    poster12('treasure', 'Family Treasure', /sand|tan|beige|khaki|camel|brown|coffee|mocha/, '#cdb491', 'Family Treasure', ['#3b1704', '#9b5220', '240,165,100', 0], ['#eeb27a', '#c26d2d', '#954411', '#672b07'], ['#e5a169', '#a75216'], ['#3b1704', '#210c01']),
    poster12('legend', 'Little Legend', /royal|cobalt|blue/, '#2b579f', 'Little Legend', ['#3d0636', '#b51e98', '255,110,225', 1], ['#ffc4f2', '#f267d4', '#d32aa8', '#99157c'], ['#ffc9f3', '#ee63cf'], ['#47083b', '#24031d']),
    poster12('angel', 'Sweet Angel', /pink|rose|blush/, '#dbaaaa', 'Sweet Angel', ['#2e1538', '#80508f', '222,180,235', 0], ['#e7c5ef', '#ac72bc', '#7c428e', '#542463'], ['#e8cdee', '#9c64ab'], ['#361340', '#1d0823']),
    poster12('world', 'Whole World', /terracotta|rust|clay|brick|orange|coral|peach/, '#c0694e', 'Our Whole World', ['#06343a', '#14828a', '130,230,225', 1], ['#c2f7f1', '#48c2c1', '#158a92', '#095860'], ['#c8f5ef', '#49b6b6'], ['#052f34', '#021b1e']),
    poster12('hero', 'Little Hero', /gr[ae]y|heather|ash/, '#5b5d60', 'Little Hero', ['#032c24', '#0f8a5c', '120,245,150', 1], ['#d9fb63', '#5fdc62', '#19b59a', '#1976d2'], ['#d6f967', '#31c99b'], ['#04291f', '#021610']),
    { id: 'storm', match: /black/, name: 'Blue Storm', draw: poster('#0d0a26', '#4a2f8f', '168,132,255'), art: chrome(['#1c4f9f', '#4f98df', '#f2faff', '#1a58ad', '#62b0ee'], '#cfe8ff', '#0b2f6b') },
    { id: 'inferno', match: /red|burgundy|maroon/, name: 'Inferno', draw: poster('#1f0505', '#8f1c12', '255,128,72'), art: chrome(['#a3160b', '#f0702a', '#fff3c4', '#b7210c', '#f9a23b'], '#ffe3a8', '#4d0903') },
    { id: 'pink', match: /pink|rose/, name: 'Pink Haze', draw: poster('#240617', '#97286f', '255,120,210'), art: chrome(['#a81d72', '#f06bbd', '#fff0fa', '#b3247c', '#f794d2'], '#ffd9f0', '#510b36') },
    { id: 'midnight', match: /navy|blue/, name: 'Midnight', draw: poster('#050b1f', '#173f8a', '96,190,255'), art: chrome(['#0b6f9e', '#38c6e8', '#efffff', '#0a5f9a', '#5ad8f2'], '#d5fbff', '#062c52') },
    { id: 'gold', match: /yellow|gold|mustard|orange/, name: 'Gold Rush', draw: poster('#241702', '#9a6a08', '255,205,70'), art: chrome(['#8a5a00', '#e0a916', '#fff8cf', '#9a6500', '#f5cb45'], '#fff0a8', '#3f2900') },
    { id: 'emerald', match: /green|olive|khaki/, name: 'Emerald', draw: poster('#03140c', '#14694a', '90,240,170'), art: chrome(['#0b6b46', '#2fc48a', '#effff7', '#0a5f3e', '#58dca6'], '#cffff0', '#043322') },
    { id: 'smoke', match: /charcoal|dark gr/, name: 'Violet Smoke', draw: poster('#111114', '#4b3f5e', '214,150,255'), art: chrome(['#6b21a8', '#c084fc', '#fdf4ff', '#7e22ce', '#d8b4fe'], '#f3e8ff', '#2e0b4f') },
    { id: 'silver', match: /gr[ae]y|silver/, name: 'Silver Night', draw: poster('#08090c', '#3c434f', '190,210,235'), art: chrome(['#6d7580', '#c3cad3', '#ffffff', '#4f5864', '#d9dee5'], '#f1f5f9', '#1b1f26') },
    { id: 'snow', match: /white/, shirt: '#f1f1f1', name: 'Sky White', draw: poster('#a9cdf0', '#dcecfb', '70,130,220', '30,70,160'), art: chrome(['#0f3f8f', '#3b82d6', '#cfe6ff', '#0f4699', '#4b96e4'], '#0b2559', '#08214f') },
    { id: 'vintage', match: /cream|natural|sand|beige/, shirt: '#e8dfd0', name: 'Vintage', draw: poster('#c9a983', '#e9d6b8', '150,82,42', '96,44,18'), art: chrome(['#6e2f12', '#b7672f', '#f7dfbd', '#7a3515', '#c97c3e'], '#3f1b0a', '#3a1707') }
  ];
  FX.templateFor = function (colour) {
    var n = String(colour || '').toLowerCase(), order = ['superstar', 'blessing', 'loved', 'shine', 'precious', 'champ', 'star', 'treasure', 'legend', 'angel', 'world', 'hero', 'smoke', 'inferno', 'snow', 'silver'];
    for (var i = 0; i < order.length; i++) { var t = tpl(order[i]); if (t.match.test(n)) return t.id; }
    return null;
  };
  function tpl(id) { return FX.templates.filter(function (t) { return t.id === id; })[0] || FX.templates[0]; }
  FX.templateBackground = function (id, w, h, fade) {
    var c = cv(w, h); tpl(id).draw(c.getContext('2d'), w, h, rng(5)); if (fade) fadeEdges(c, fade); return c;
  };
  FX.templateTitle = function (id, text) {
    return loadFonts().then(function () { return drawArt(tpl(id).art, text.toUpperCase(), Math.round(Math.min(260, 2500 / Math.max(5, text.length)))); });
  };
  FX.templateTagline = function (id, text) {
    var t = tpl(id), a = t.tagArt;
    if (!a) a = { font: 'Barlow Semi Condensed', weight: 800, skew: -.2, sw: .045, depth: .06, fill: t.art.fill.slice(0, 3), stroke: t.art.stroke, shadow: t.art.shadow };
    return loadFonts().then(function () { return drawArt(a, text.toUpperCase(), Math.round(Math.min(160, 2900 / Math.max(10, text.length)))); });
  };
  FX.templateDefaultTagline = function (id) { return tpl(id).tagline || ''; };
  FX.templateThumb = function (t) {
    return loadFonts().then(function () {
      var c = cv(240, 275), x = c.getContext('2d'); x.fillStyle = t.shirt || '#111'; x.fillRect(0, 0, 240, 275);
      x.drawImage(FX.templateBackground(t.id, 240, 275, .2), 0, 0);
      x.fillStyle = t.shirt ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.3)';
      [[55, 150, 24], [185, 150, 24], [120, 125, 34]].forEach(function (p) {
        x.beginPath(); x.arc(p[0], p[1], p[2], 0, 7); x.fill();
        x.beginPath(); x.ellipse(p[0], p[1] + p[2] * 2.7, p[2] * 1.8, p[2] * 1.65, 0, Math.PI, 0); x.fill();
      });
      var a = drawArt(t.art, 'NAME', 90), s = 220 / a.width; x.drawImage(a, 10, 10, 220, a.height * s);
      if (t.tagline) { var g = drawArt(t.tagArt, t.tagline.toUpperCase(), 60), gs = Math.min(216 / g.width, 34 / g.height); x.drawImage(g, (240 - g.width * gs) / 2, 271 - g.height * gs, g.width * gs, g.height * gs); }
      return c.toDataURL('image/jpeg', .85);
    });
  };

  /* ---------- stickers (original SVG art) ---------- */
  function heart(x, y, s, fill) { return '<path transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M0 28C-34 4-38-26-18-30-8-32-2-25 0-17 2-25 8-32 18-30 38-26 34 4 0 28Z" fill="' + fill + '" stroke="#111" stroke-width="' + (3 / s) + '" stroke-linejoin="round"/>'; }
  function star(x, y, s, fill) { return '<path transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M0-30C5-9 9-5 30 0 9 5 5 9 0 30-5 9-9 5-30 0-9-5-5-9 0-30Z" fill="' + fill + '" stroke="#111" stroke-width="' + (3.2 / s) + '" stroke-linejoin="round"/>'; }
  var ST = FX.stickers = [
    ['Santa hat', '<path d="M14 72C18 36 38 14 58 14c14 0 24 10 28 34l-10 4 2 22Z" fill="#c8202b"/><path d="M44 26c-12 8-19 24-21 44" stroke="#8f121b" stroke-width="3" fill="none"/><rect x="8" y="66" width="76" height="22" rx="11" fill="#fff" stroke="#ddd" stroke-width="2"/><circle cx="84" cy="56" r="13" fill="#fff" stroke="#ddd" stroke-width="2"/>'],
    ['Gift', '<rect x="16" y="38" width="68" height="54" rx="4" fill="#4f7b5c"/><rect x="10" y="27" width="80" height="19" rx="4" fill="#5f9170"/><rect x="44" y="27" width="12" height="65" fill="#d9b76b"/><path d="M50 27C24 30 16 4 34 8c10 2 14 12 16 19 2-7 6-17 16-19 18-4 10 22-16 19Z" fill="#e7c97e" stroke="#a98530" stroke-width="2.5"/>'],
    ['Antlers', '<g fill="none" stroke="#7a5232" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M34 88C28 66 20 46 12 14M25 54 6 42M19 36 34 16M66 88c6-22 14-42 22-74M75 54l19-12M81 36 66 16"/></g>'],
    ['Red nose', '<defs><radialGradient id="g" cx=".35" cy=".3"><stop offset="0" stop-color="#ff7b7b"/><stop offset=".45" stop-color="#d51f26"/><stop offset="1" stop-color="#7e0b0f"/></radialGradient></defs><circle cx="50" cy="50" r="40" fill="url(#g)"/>'],
    ['Beard', '<path d="M12 18c12 14 24 8 38 8s26 6 38-8c6 28 2 58-14 66-6 12-16 6-24 12-8-6-18 0-24-12C10 76 6 46 12 18Z" fill="#fff" stroke="#c9c9c9" stroke-width="2.5"/><path d="M28 48c8-12 16-12 22-3 6-9 14-9 22 3-10 6-16 6-22 0-6 6-12 6-22 0Z" fill="#ececec" stroke="#bbb" stroke-width="2"/><path d="M30 64v14M42 70v18M58 70v18M70 64v14" stroke="#ddd" stroke-width="2.5" stroke-linecap="round"/>'],
    ['Heart arrow', '<path d="M8 26 92 82M8 26l15-1M8 26l5 14M92 82l-16 0M92 82l-6-15" stroke="#111" stroke-width="3" fill="none" stroke-linecap="round"/>' + heart(55, 56, 1.05, '#e08a78') + heart(24, 16, .32, '#e9b8d2')],
    ['Hearts coral', heart(60, 60, 1.05, '#e08a78') + heart(22, 26, .45, '#e08a78') + star(48, 13, .32, '#fff')],
    ['Hearts pink', heart(56, 66, 1.02, '#e9b8d2') + heart(58, 17, .42, '#e08a78') + star(20, 37, .3, '#fff')],
    ['Hearts trio', heart(27, 31, .6, '#e9b8d2') + heart(72, 68, .58, '#e08a78') + star(31, 77, .42, '#fff')],
    ['Gold sparkles', star(34, 54, 1.05, '#fbe23c') + star(70, 24, .55, '#fbe23c') + star(78, 72, .65, '#fbe23c')],
    ['Crown', '<path d="M10 40 30 58 46 22 58 56 80 40 72 84 20 90Z" fill="#fbe23c" stroke="#111" stroke-width="4" stroke-linejoin="round"/>' + star(83, 17, .55, '#fbe23c')],
    ['Red hearts', heart(48, 68, 1, '#e0413c') + heart(62, 20, .5, '#e0413c')],
    ['Rainbow', '<g fill="none" stroke-width="12"><path d="M12 84a38 38 0 0 1 76 0" stroke="#f08cb4"/><path d="M24 84a26 26 0 0 1 52 0" stroke="#fbe23c"/><path d="M36 84a14 14 0 0 1 28 0" stroke="#5cc6e6"/></g><g fill="none" stroke="#111" stroke-width="3"><path d="M6 84a44 44 0 0 1 88 0M42 84a8 8 0 0 1 16 0"/></g>' + star(75, 17, .48, '#fbe23c')],
    ['Sparkle pair', star(63, 58, 1.2, '#fff') + star(17, 18, .5, '#fff')],
    ['Sparkle', star(50, 50, 1.45, '#fff')],
    ['Twinkle', star(30, 36, .7, '#fff') + star(68, 64, 1.02, '#fff')],
    ['Twinkles', star(17, 17, .5, '#fff') + star(52, 49, 1.15, '#fff') + star(84, 84, .5, '#fff')]
  ].map(function (s) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 104 104" width="800" height="800">' + s[1] + '</svg>';
    return { name: s[0], src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) };
  });
  FX.sticker = function (i) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { var c = cv(800, 800); c.getContext('2d').drawImage(im, 0, 0, 800, 800); res(trim(c)); };
      im.onerror = rej; im.src = ST[i].src;
    });
  };

  /* ---------- photo masks: paths in a 100 x 100 box ---------- */
  FX.masks = [
    { id: 'fire', name: 'Fire', icon: '🔥', d: 'M50 0C58 16 66 22 70 34C76 30 78 24 78 16C92 32 98 48 96 64C94 86 76 100 50 100C24 100 6 86 4 64C2 46 12 32 24 22C24 34 28 40 34 42C32 26 38 12 50 0Z' },
    { id: 'bolt', name: 'Lightning', icon: '⚡', d: 'M64 0L8 58H42L32 100L92 36H56L76 0Z' },
    { id: 'sparkle', name: 'Sparkle', icon: '✨', d: 'M50 0C58 32 68 42 100 50C68 58 58 68 50 100C42 68 32 58 0 50C32 42 42 32 50 0Z' },
    { id: 'burst', name: 'Burst', icon: '💥', d: 'M50 0L61 20L84 8L80 32L100 40L83 55L97 75L72 74L68 100L50 82L32 100L28 74L3 75L17 55L0 40L20 32L16 8L39 20Z' },
    { id: 'cloud', name: 'Cloud', icon: '☁️', d: 'M24 90C10 90 0 80 0 66C0 53 9 44 21 43C20 22 35 8 53 8C69 8 81 19 83 35C93 38 100 48 100 61C100 77 89 90 73 90Z' }
  ];
  FX.applyMask = function (x, w, h, id) {
    var m = FX.masks.filter(function (k) { return k.id === id; })[0]; if (!m) return;
    var p = new Path2D(); p.addPath(new Path2D(m.d), new DOMMatrix([w / 100, 0, 0, h / 100, 0, 0]));
    x.save(); x.globalCompositeOperation = 'destination-in'; x.fill(p); x.restore();
  };

  /* ---------- print backgrounds (procedural) ---------- */
  function grad(x, h, stops) { var g = x.createLinearGradient(0, 0, 0, h); stops.forEach(function (c, i) { g.addColorStop(i / (stops.length - 1), c); }); return g; }
  function blobs(x, w, h, r, n, col, size, alpha) {
    for (var i = 0; i < n; i++) {
      var px = r() * w, py = r() * h, R = (.35 + r()) * size * w, g = x.createRadialGradient(px, py, 0, px, py, R);
      g.addColorStop(0, 'rgba(' + col + ',' + alpha + ')'); g.addColorStop(1, 'rgba(' + col + ',0)'); x.fillStyle = g; x.fillRect(px - R, py - R, R * 2, R * 2);
    }
  }
  function storm(dark, mid) {
    return function (x, w, h, r) {
      x.fillStyle = grad(x, h, [dark, mid, dark]); x.fillRect(0, 0, w, h);
      blobs(x, w, h, r, 26, '255,255,255', .22, .3);
      x.save(); x.strokeStyle = 'rgba(255,255,255,.85)'; x.shadowColor = '#fff'; x.shadowBlur = w * .025; x.lineCap = 'round';
      for (var b = 0; b < 7; b++) {
        var px = w * (.2 + r() * .6), py = r() * h * .25; x.lineWidth = w * (.0025 + r() * .004); x.beginPath(); x.moveTo(px, py);
        while (py < h * (.6 + r() * .4)) { px += (r() - .5) * w * .16; py += h * (.03 + r() * .06); x.lineTo(px, py); }
        x.stroke();
      }
      x.restore();
    };
  }
  function sky(top, bottom) {
    return function (x, w, h, r) {
      x.fillStyle = grad(x, h, [top, bottom]); x.fillRect(0, 0, w, h);
      for (var k = 0; k < 6; k++) {
        var cx = r() * w, cy = r() * h;
        for (var i = 0; i < 28; i++) {
          var px = cx + (r() - .5) * w * .55, py = cy + (r() - .5) * h * .16, R = w * (.05 + r() * .09), g = x.createRadialGradient(px, py, 0, px, py, R);
          g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(px - R, py - R, R * 2, R * 2);
        }
      }
    };
  }
  FX.backgrounds = [
    { name: 'Purple storm', draw: storm('#2c2578', '#8b82d9') },
    { name: 'Teal storm', draw: storm('#14565c', '#79bdbd') },
    { name: 'Pink storm', draw: storm('#8c1158', '#ee6fb0') },
    { name: 'Moon', draw: function (x, w, h, r) {
      x.fillStyle = grad(x, h * .42, ['#000', '#3f3f42']); x.fillRect(0, 0, w, h);
      var ex = w * .55, ey = h * .15, R = w * .14, g = x.createRadialGradient(ex - R * .4, ey - R * .4, 0, ex, ey, R);
      g.addColorStop(0, '#e0f2fe'); g.addColorStop(.5, '#3b82c4'); g.addColorStop(1, '#0b2545'); x.fillStyle = g; x.beginPath(); x.arc(ex, ey, R, 0, 7); x.fill();
      x.fillStyle = grad(x, h, ['#c9c9c9', '#c9c9c9', '#9b9b9b', '#5e5e5e']); x.fillRect(0, h * .4, w, h * .6);
      for (var i = 0; i < 70; i++) {
        var py = h * (.42 + r() * .58), cr = w * (.012 + r() * .07) * (py / h), px = r() * w;
        x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.ellipse(px, py, cr, cr * .4, 0, 0, 7); x.fill();
        x.fillStyle = 'rgba(255,255,255,.3)'; x.beginPath(); x.ellipse(px, py + cr * .28, cr * .9, cr * .16, 0, 0, 7); x.fill();
      }
    } },
    { name: 'Smoke', draw: function (x, w, h, r) { x.fillStyle = '#8b98a5'; x.fillRect(0, 0, w, h); blobs(x, w, h, r, 45, '255,255,255', .2, .28); blobs(x, w, h, r, 30, '40,50,65', .2, .22); } },
    { name: 'Light sky', draw: sky('#6fc0ea', '#bfe4f7') },
    { name: 'Blue sky', draw: sky('#2e63d6', '#7ea6ee') },
    { name: 'City sunset', draw: function (x, w, h, r) {
      x.fillStyle = grad(x, h, ['#e98e3f', '#f7b267', '#c86b3c', '#3b2a24']); x.fillRect(0, 0, w, h);
      var g = x.createRadialGradient(w * .72, h * .22, 0, w * .72, h * .22, w * .4); g.addColorStop(0, 'rgba(255,246,200,.95)'); g.addColorStop(1, 'rgba(255,246,200,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      [['#7b4a37', .5, .28], ['#4a2e28', .62, .38], ['#1f1614', .76, .3]].forEach(function (L) {
        for (var px = 0; px < w;) { var bw = w * (.04 + r() * .09), top = h * (L[1] - r() * L[2]); x.fillStyle = L[0]; x.fillRect(px, top, bw, h - top);
          x.fillStyle = 'rgba(255,214,130,.55)'; for (var k = 0; k < 9; k++) x.fillRect(px + r() * bw, top + r() * (h - top), w * .006, w * .009);
          px += bw + w * r() * .015; }
      });
    } },
    { name: 'Brick', draw: function (x, w, h, r) {
      x.fillStyle = '#cbbfb2'; x.fillRect(0, 0, w, h);
      var bw = w / 6, bh = bw * .42, gap = bw * .07;
      for (var row = 0, py = 0; py < h; row++, py += bh) for (var px = row % 2 ? -bw / 2 : 0; px < w; px += bw) {
        x.fillStyle = 'hsl(' + (12 + r() * 10) + ',' + (40 + r() * 15) + '%,' + (32 + r() * 14) + '%)'; x.fillRect(px + gap / 2, py + gap / 2, bw - gap, bh - gap);
      }
    } },
    { name: 'Marble', draw: function (x, w, h, r) {
      x.fillStyle = '#f4f4f5'; x.fillRect(0, 0, w, h); blobs(x, w, h, r, 24, '190,195,202', .25, .25);
      x.lineCap = 'round';
      for (var i = 0; i < 16; i++) {
        var px = r() * w, py = r() * h; x.strokeStyle = 'rgba(95,100,110,' + (.12 + r() * .35) + ')'; x.lineWidth = w * (.001 + r() * .005); x.beginPath(); x.moveTo(px, py);
        for (var k = 0; k < 5; k++) { var nx = px + w * (.05 + r() * .25), ny = py + h * (r() - .35) * .3; x.quadraticCurveTo(px + (r() - .5) * w * .2, ny, nx, ny); px = nx; py = ny; }
        x.stroke();
      }
    } },
    { name: 'Camo', draw: function (x, w, h, r) {
      x.fillStyle = '#8b8a5f'; x.fillRect(0, 0, w, h);
      ['#4d6b57', '#b59a72', '#2f3a2e', '#4d6b57', '#b59a72'].forEach(function (col) {
        x.fillStyle = col;
        for (var i = 0; i < 18; i++) {
          var cx = r() * w, cy = r() * h;
          for (var k = 0; k < 6; k++) { x.beginPath(); x.ellipse(cx + (r() - .5) * w * .22, cy + (r() - .5) * w * .14, w * (.03 + r() * .07), w * (.02 + r() * .04), r() * 3, 0, 7); x.fill(); }
        }
      });
    } },
    { name: 'Chain link', draw: function (x, w, h) {
      var s = w / 5, n = Math.ceil((w + h) / s) + 1;
      [['#6b7280', w * .012], ['#d1d5db', w * .004]].forEach(function (L) {
        x.strokeStyle = L[0]; x.lineWidth = L[1];
        for (var i = -n; i < n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s + h, h); x.moveTo(i * s, h); x.lineTo(i * s + h, 0); x.stroke(); }
      });
    } }
  ];
  function fadeEdges(c, amount) {
    var x = c.getContext('2d'), w = c.width, h = c.height, f = Math.min(w, h) * amount, id = x.getImageData(0, 0, w, h), d = id.data;
    function ramp(p, n) { var t = Math.min(1, Math.min(p + .5, n - p - .5) / f); return t * t * (3 - 2 * t); }
    var rx = new Float32Array(w); for (var i = 0; i < w; i++) rx[i] = ramp(i, w);
    for (var y = 0; y < h; y++) { var ry = ramp(y, h); for (var k = 0; k < w; k++) d[(y * w + k) * 4 + 3] *= rx[k] * ry; }
    x.putImageData(id, 0, 0);
  }
  /* distressed (torn) edge: an alpha mask with wavy, ripped sides. topFade > 0 fades the top out instead of tearing it. */
  var maskCache = {};
  FX.edgeMask = function (ratio, topFade) {
    var key = ratio.toFixed(3) + '|' + topFade; if (maskCache[key]) return maskCache[key];
    var w = 1000, h = Math.round(w / ratio), c = cv(w, h), x = c.getContext('2d'), id = x.createImageData(w, h), d = id.data, r = rng(23);
    var amp = Math.min(w, h) * .03;
    function side(n) {
      var out = new Float32Array(n);
      [[170, .55], [55, .45], [17, .38], [5, .28]].forEach(function (o) {
        var step = o[0], a = r();
        for (var s = 0; s < n; s += step) {
          var b = r();
          for (var k = 0; k < step && s + k < n; k++) { var t = k / step; t = t * t * (3 - 2 * t); out[s + k] += (a + (b - a) * t) * o[1] * amp; }
          a = b;
        }
      });
      return out;
    }
    var L = side(h), Rr = side(h), T = side(w), B = side(w);
    for (var py = 0; py < h; py++) for (var px = 0; px < w; px++) {
      var e = Math.min(px - L[py], w - 1 - px - Rr[py], h - 1 - py - B[px]);
      if (!topFade) e = Math.min(e, py - T[px]);
      var al = Math.max(0, Math.min(1, e / 1.6));
      if (al && e < amp * .9 && r() < .22 * Math.pow(1 - e / (amp * .9), 2)) al = 0;
      if (topFade) { var f = Math.min(1, py / (h * topFade)); al *= f * f * (3 - 2 * f); }
      d[(py * w + px) * 4 + 3] = al * 255;
    }
    x.putImageData(id, 0, 0); maskCache[key] = c; return c;
  };
  FX.background = function (i, w, h, fade) { var c = cv(w, h); FX.backgrounds[i].draw(c.getContext('2d'), w, h, rng(11 + i * 97)); if (fade) fadeEdges(c, fade); return c; };
})();
