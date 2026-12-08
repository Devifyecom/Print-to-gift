/*
 * Print to Gift: photo studio for the product customizer.
 *
 *  - Live mockup: the customer's photo is drawn into the print area of the
 *    selected variant's mockup (gallery view, upload thumbnail, editor).
 *  - Editor dialog: move (drag / arrow keys), zoom (pinch / wheel / slider),
 *    rotate (two fingers / slider / 90° buttons), fit, fill, reset, replace,
 *    remove. Every change re-renders immediately.
 *  - Order data: a rendered preview image plus the crop of each photo in the
 *    original photo's pixels, added as line item properties.
 *  - Desktop camera (getUserMedia) and Google Drive import (Picker API).
 *
 * Loaded before ptg-customizer.js on the product.ptg-custom template; the
 * customizer creates one PTG.PhotoStudio, PTG.PhotoCamera and PTG.PhotoDrive.
 */
(function () {
  "use strict";

  var PTG = window.PTG;
  if (!PTG) return;

  var EDIT_MAX = 2400; // longest side kept in memory while editing
  var PREVIEW_MAX = 1200; // longest side of the preview saved on the order
  var MIN_SCALE = 0.25;
  var MAX_SCALE = 5;
  var PAPER = "#ffffff";
  var DRIVE_MIME =
    "image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/gif,image/bmp,image/tiff";

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }
  function fill(str, map) {
    return String(str || "").replace(/\[(\w+)\]/g, function (m, k) {
      return map[k] !== undefined ? map[k] : m;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Helpers                                                              */
  /* ------------------------------------------------------------------ */
  var imageCache = {};
  function loadImage(src) {
    if (!imageCache[src]) {
      imageCache[src] = new Promise(function (resolve, reject) {
        var tries = 0;
        function attempt(cors) {
          var img = new Image();
          if (cors) img.crossOrigin = "anonymous";
          img.decoding = "async";
          img.onload = function () {
            img.ptgTainted = !cors;
            resolve(img);
          };
          img.onerror = function () {
            tries++;
            // Without CORS headers the preview still shows; only the export
            // of the finished preview image is skipped.
            if (cors && tries === 1) attempt(false);
            else {
              delete imageCache[src];
              reject(new Error("mockup"));
            }
          };
          img.src = src;
        }
        attempt(true);
      });
    }
    return imageCache[src];
  }

  /* "left,top,width,height" in % (string or array) -> fractions */
  function parseArea(value) {
    if (value == null || value === "") return null;
    var parts = Array.isArray(value) ? value : String(value).split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 4) return null;
    var n = parts.map(function (p) {
      return parseFloat(String(p).replace("%", ""));
    });
    if (n.some(isNaN)) return null;
    var x = clamp(n[0], 0, 100) / 100;
    var y = clamp(n[1], 0, 100) / 100;
    var w = Math.min(n[2] / 100, 1 - x);
    var h = Math.min(n[3] / 100, 1 - y);
    if (w < 0.01 || h < 0.01) return null;
    return { x: x, y: y, w: w, h: h };
  }

  /* '12"×18"', '30 x 40 cm', '8x10' -> width / height */
  function parseRatio(value) {
    var m = String(value || "")
      .toLowerCase()
      .replace(/×/g, "x")
      .match(/(\d+(?:\.\d+)?)\s*(?:["″”']|in|cm|mm)?\s*x\s*(\d+(?:\.\d+)?)/);
    if (!m) return null;
    var w = parseFloat(m[1]);
    var h = parseFloat(m[2]);
    return w > 0 && h > 0 ? w / h : null;
  }

  function sizeCanvas(canvas) {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(rect.width * dpr));
    var h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return { w: w, h: h, dpr: dpr, cssW: rect.width, cssH: rect.height, left: rect.left, top: rect.top };
  }

  /* Rect of aspect `ratio` contained in (w, h), centred */
  function contain(w, h, ratio) {
    if (w / h > ratio) {
      var cw = h * ratio;
      return { x: (w - cw) / 2, y: 0, w: cw, h: h };
    }
    var ch = w / ratio;
    return { x: 0, y: (h - ch) / 2, w: w, h: ch };
  }

  /* Photo state helpers. cx/cy: image centre in slot units (0.5 = centred);
     scale: 1 = just covers the slot; quarter: 90° steps; fine: −45…45°. */
  function newPhoto(src, w, h, ow, oh) {
    return { src: src, w: w, h: h, ow: ow, oh: oh, cx: 0.5, cy: 0.5, scale: 1, quarter: 0, fine: 0 };
  }
  function rotation(p) {
    return p.quarter * 90 + p.fine;
  }
  function baseScale(p, slot, mode, quarter) {
    var q = quarter == null ? p.quarter : quarter;
    var swap = q % 2 !== 0;
    var iw = swap ? p.h : p.w;
    var ih = swap ? p.w : p.h;
    return mode === "fit" ? Math.min(slot.w / iw, slot.h / ih) : Math.max(slot.w / iw, slot.h / ih);
  }
  function drawPhoto(ctx, p, slot, clip) {
    var k = baseScale(p, slot, "cover") * p.scale;
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(slot.x, slot.y, slot.w, slot.h);
      ctx.clip();
    }
    ctx.translate(slot.x + p.cx * slot.w, slot.y + p.cy * slot.h);
    ctx.rotate((rotation(p) * Math.PI) / 180);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(p.src, (-p.w * k) / 2, (-p.h * k) / 2, p.w * k, p.h * k);
    ctx.restore();
  }

  /* ================================================================== */
  /* Studio                                                               */
  /* ================================================================== */
  function Studio(cz) {
    this.cz = cz;
    this.cfg = cz.cfg.studio || {};
    this.s = cz.s;
    this.uid = cz.uid;
    this.photos = {};
    this.active = 1;
    this.mockupSrc = undefined;
    this.mockupImg = null;
    this.mockupPromise = null;
    this.designVisible = false;
    this.editorOpen = false;
    this.ghostUntil = 0;
    this.pointers = {};
    this.lowShown = null;

    var root = cz.root;
    this.el = {
      gallery: root.querySelector("[data-ptg-gallery]"),
      design: root.querySelector("[data-ptg-design]"),
      designCanvas: root.querySelector("[data-ptg-design-canvas]"),
      chip: root.querySelector("[data-ptg-design-show]"),
      chipImg: root.querySelector("[data-ptg-design-show] [data-ptg-yourphoto-img]"),
      dialog: document.getElementById("PtgStudio-" + this.uid),
    };
    var d = this.el.dialog;
    if (d) {
      this.el.stage = d.querySelector("[data-ptg-studio-stage]");
      this.el.canvas = d.querySelector("[data-ptg-studio-canvas]");
      this.el.tabs = d.querySelector("[data-ptg-studio-tabs]");
      this.el.msg = d.querySelector("[data-ptg-studio-msg]");
      this.el.zoom = d.querySelector("[data-ptg-studio-zoom-range]");
      this.el.rotate = d.querySelector("[data-ptg-studio-rotate-range]");
    }
    this.bind();
    this.refresh();
  }

  /* ---------- geometry ---------- */
  Studio.prototype.count = function () {
    if (this.cfg.layout === "first") return 1;
    var n = this.cz.cfg.upload && this.cz.cfg.upload.enabled ? this.cz.subjectsCount() : 1;
    return Math.max(1, Math.min(4, n || 1));
  };

  Studio.prototype.inLayout = function (index) {
    return index >= 1 && index <= this.count();
  };

  Studio.prototype.mockupSize = function () {
    var img = this.mockupImg;
    return img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: 1000, h: 1000 };
  };

  /* Slots of the print area inside the mockup rect (X, Y, W, H) */
  Studio.prototype.slots = function (X, Y, W, H) {
    var a = this.area;
    var r = { x: X + a.x * W, y: Y + a.y * H, w: a.w * W, h: a.h * H };
    if (this.ratio) {
      var ratio = this.ratio;
      if ((r.w > r.h && ratio < 1) || (r.w < r.h && ratio > 1)) ratio = 1 / ratio;
      var inner = contain(r.w, r.h, ratio);
      r = { x: r.x + inner.x, y: r.y + inner.y, w: inner.w, h: inner.h };
    }
    var n = this.count();
    var cols = 1;
    var rows = 1;
    if (n === 4) {
      cols = 2;
      rows = 2;
    } else if (n > 1) {
      if (r.w >= r.h) cols = n;
      else rows = n;
    }
    var gap = n > 1 ? Math.min(r.w, r.h) * 0.02 : 0;
    var sw = (r.w - gap * (cols - 1)) / cols;
    var sh = (r.h - gap * (rows - 1)) / rows;
    var out = [];
    for (var i = 0; i < n; i++) {
      var c = i % cols;
      var row = Math.floor(i / cols);
      out.push({ x: r.x + c * (sw + gap), y: r.y + row * (sh + gap), w: sw, h: sh });
    }
    return out;
  };

  /* Slot of photo `index` in the mockup's own pixels */
  Studio.prototype.naturalSlot = function (index) {
    if (!this.inLayout(index)) return null;
    var m = this.mockupSize();
    return this.slots(0, 0, m.w, m.h)[index - 1];
  };

  /* ---------- state ---------- */
  Studio.prototype.refresh = function () {
    var self = this;
    var v = this.cz.variant;
    this.area = parseArea(v && v.area) || parseArea(this.cfg.area) || { x: 0.2, y: 0.15, w: 0.6, h: 0.7 };
    var zi = this.cz.idx("size");
    this.ratio = this.cfg.followSize && zi > -1 ? parseRatio(this.cz.selection[zi]) : null;
    var src = (v && v.mockup) || null;
    if (src !== this.mockupSrc) {
      this.mockupSrc = src;
      this.mockupImg = null;
      this.mockupPromise = src
        ? loadImage(src).then(
            function (img) {
              if (self.mockupSrc === src) {
                self.mockupImg = img;
                self.sizeStage();
                self.sync();
              }
              return img;
            },
            function () {
              return null;
            }
          )
        : Promise.resolve(null);
    }
    // A new variant shows its own mockup, so bring the design back into view
    var vid = v ? v.id : null;
    if (vid !== this.variantId) {
      this.variantId = vid;
      if (this.hasPhotos()) this.designVisible = true;
    }
    this.sync();
  };

  Studio.prototype.hasPhotos = function () {
    for (var i = 1; i <= this.count(); i++) if (this.photos[i]) return true;
    return false;
  };

  Studio.prototype.firstPhoto = function () {
    for (var i = 1; i <= this.count(); i++) if (this.photos[i]) return i;
    return 0;
  };

  Studio.prototype.setPhoto = function (index, img, box, opts) {
    var ow = img.naturalWidth || img.width;
    var oh = img.naturalHeight || img.height;
    if (!ow || !oh) return;
    var src = img;
    var w = ow;
    var h = oh;
    var long = Math.max(ow, oh);
    if (long > EDIT_MAX) {
      var f = EDIT_MAX / long;
      var c = document.createElement("canvas");
      c.width = Math.round(ow * f);
      c.height = Math.round(oh * f);
      var cctx = c.getContext("2d");
      cctx.imageSmoothingQuality = "high";
      cctx.drawImage(img, 0, 0, c.width, c.height);
      src = c;
      w = c.width;
      h = c.height;
    }
    this.photos[index] = newPhoto(src, w, h, ow, oh);

    var thumb = box && box.querySelector("[data-ptg-thumb-wrap]");
    if (thumb) {
      var tc = document.createElement("canvas");
      tc.className = "ptg-upload__img";
      tc.width = 128;
      tc.height = 128;
      tc.setAttribute("aria-hidden", "true");
      thumb.innerHTML = "";
      thumb.appendChild(tc);
      this.photos[index].thumb = tc;
    }

    this.designVisible = true;
    this.sync();
    if (this.cfg.autoOpen && this.inLayout(index) && !(opts && opts.silent)) {
      this.openEditor(index, box && box.querySelector("[data-ptg-file-edit]"));
    }
  };

  Studio.prototype.removePhoto = function (index) {
    delete this.photos[index];
    if (!this.hasPhotos()) this.designVisible = false;
    if (this.editorOpen && !this.photos[this.active]) {
      var next = this.firstPhoto();
      if (next) this.active = next;
      this.buildTabs();
    }
    this.sync();
  };

  /* Visibility of the gallery view, chip and Adjust buttons */
  Studio.prototype.sync = function () {
    var self = this;
    var has = this.hasPhotos() && !this.cz.sendLater();
    var sample = !!this.cfg.designMode && !has;
    var showDesign = (has && this.designVisible) || sample;
    if (this.el.design) {
      this.el.design.hidden = !showDesign;
      this.el.design.classList.toggle("is-sample", sample);
    }
    if (this.el.chip) {
      var first = this.cz.files[this.firstPhoto()];
      if (first && first.objectUrl && this.el.chipImg) this.el.chipImg.src = first.objectUrl;
      this.el.chip.hidden = !(has && !showDesign);
    }
    this.cz.el.uploads.forEach(function (box) {
      var i = Number(box.getAttribute("data-ptg-upload"));
      var btn = box.querySelector("[data-ptg-file-edit]");
      if (btn) btn.hidden = !(self.photos[i] && self.inLayout(i));
    });
    if (this.editorOpen) this.syncControls();
    this.queue();
  };

  Studio.prototype.showDesign = function () {
    this.designVisible = true;
    this.sync();
  };

  Studio.prototype.hideDesign = function () {
    if (!this.designVisible) return;
    this.designVisible = false;
    this.sync();
  };

  /* ---------- rendering ---------- */
  Studio.prototype.queue = function () {
    if (this.raf) return;
    var self = this;
    this.raf = requestAnimationFrame(function () {
      self.raf = 0;
      self.renderAll();
    });
  };

  Studio.prototype.renderAll = function () {
    if (this.el.design && !this.el.design.hidden) this.renderInto(this.el.designCanvas, {});
    if (this.editorOpen && this.el.canvas) {
      this.renderInto(this.el.canvas, { editor: true, ghost: Date.now() < this.ghostUntil });
      if (Date.now() < this.ghostUntil) this.queue();
    }
    for (var i = 1; i <= 4; i++) {
      var p = this.photos[i];
      if (p && p.thumb) this.renderThumb(i, p);
    }
  };

  /* Draws the full composite into canvas, the mockup contained (no crop) */
  Studio.prototype.renderInto = function (canvas, opts) {
    if (!canvas) return null;
    var size = sizeCanvas(canvas);
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size.w, size.h);
    var m = this.mockupSize();
    var r = contain(size.w, size.h, m.w / m.h);
    opts.dpr = size.dpr;
    opts.sample = !!this.cfg.designMode && !this.hasPhotos();
    this.paint(ctx, r.x, r.y, r.w, r.h, opts);
    return { size: size, rect: r };
  };

  Studio.prototype.paint = function (ctx, X, Y, W, H, opts) {
    opts = opts || {};
    var self = this;
    var img = this.mockupImg;
    var under = this.cfg.mode === "under" && img;
    var multiply = this.cfg.blend === "multiply" && !under;
    var slots = this.slots(X, Y, W, H);
    var dpr = opts.dpr || 1;

    if (img && !under) ctx.drawImage(img, X, Y, W, H);
    if (!img) {
      ctx.fillStyle = "#eef0f4";
      ctx.fillRect(X, Y, W, H);
    }
    slots.forEach(function (slot, n) {
      var p = self.photos[n + 1];
      if (p) {
        if (!multiply) {
          ctx.fillStyle = PAPER;
          ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
        }
        ctx.save();
        if (multiply) ctx.globalCompositeOperation = "multiply";
        drawPhoto(ctx, p, slot, true);
        ctx.restore();
      } else if (opts.sample || opts.editor || slots.length > 1) {
        self.paintEmpty(ctx, slot, n + 1, opts.sample, dpr);
      }
    });
    if (under) ctx.drawImage(img, X, Y, W, H);

    if (opts.editor) {
      var active = slots[this.active - 1];
      var ap = this.photos[this.active];
      if (active && ap && opts.ghost) {
        // The part of the photo outside the print area, faded, while moving
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.rect(active.x, active.y, active.w, active.h);
        ctx.clip("evenodd");
        ctx.globalAlpha = 0.35;
        drawPhoto(ctx, ap, active, false);
        ctx.restore();
      }
      slots.forEach(function (slot, n) {
        var isActive = n + 1 === self.active;
        ctx.save();
        ctx.lineWidth = (isActive ? 2 : 1) * dpr;
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
        ctx.setLineDash([6 * dpr, 4 * dpr]);
        ctx.strokeStyle = isActive ? "rgba(15,17,21,0.9)" : "rgba(15,17,21,0.35)";
        ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
        ctx.restore();
      });
    }
    return slots;
  };

  Studio.prototype.paintEmpty = function (ctx, slot, index, sample, dpr) {
    ctx.save();
    ctx.fillStyle = sample ? "rgba(46,125,255,0.28)" : "rgba(255,255,255,0.7)";
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.lineWidth = 2 * dpr;
    ctx.setLineDash([6 * dpr, 4 * dpr]);
    ctx.strokeStyle = sample ? "rgba(46,125,255,0.95)" : "rgba(15,17,21,0.4)";
    ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
    var label = sample ? this.s.sampleArea : fill(this.s.photoN, { n: index });
    var fs = Math.max(10 * dpr, Math.min(slot.w, slot.h) * 0.09);
    ctx.font = "600 " + Math.round(fs) + "px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = sample ? "rgba(20,60,140,0.95)" : "rgba(15,17,21,0.6)";
    ctx.fillText(label || "", slot.x + slot.w / 2, slot.y + slot.h / 2, slot.w * 0.9);
    ctx.restore();
  };

  /* Upload box thumbnail: the photo exactly as cropped for its slot */
  Studio.prototype.renderThumb = function (index, p) {
    var c = p.thumb;
    var ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    var ns = this.naturalSlot(index);
    var ratio = ns ? ns.w / ns.h : 1;
    var r = contain(c.width, c.height, ratio);
    ctx.fillStyle = PAPER;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    drawPhoto(ctx, p, r, true);
  };

  Studio.prototype.sizeStage = function () {
    if (!this.el.stage) return;
    var m = this.mockupSize();
    this.el.stage.style.setProperty("--ptg-studio-ratio", String(m.w / m.h));
  };

  /* ---------- editor ---------- */
  Studio.prototype.openEditor = function (index, opener) {
    if (!this.el.dialog) return;
    var i = this.photos[index] && this.inLayout(index) ? index : this.firstPhoto();
    if (!i) return;
    this.active = i;
    this.lowShown = null;
    this.sizeStage();
    this.buildTabs();
    this.syncControls();
    this.editorOpen = true;
    PTG.dialog(this.el.dialog).open(opener || null);
    this.queue();
  };

  Studio.prototype.buildTabs = function () {
    var tabs = this.el.tabs;
    if (!tabs) return;
    var n = this.count();
    tabs.hidden = n < 2;
    tabs.innerHTML = "";
    if (n < 2) return;
    for (var i = 1; i <= n; i++) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "ptg-studio__tab";
      b.setAttribute("data-ptg-studio-tab", String(i));
      b.setAttribute("aria-pressed", i === this.active ? "true" : "false");
      b.disabled = !this.photos[i];
      b.textContent = fill(this.s.photoN, { n: i });
      tabs.appendChild(b);
    }
  };

  Studio.prototype.setActive = function (i) {
    if (!this.photos[i] || !this.inLayout(i)) return;
    this.active = i;
    this.lowShown = null;
    if (this.el.tabs) {
      this.el.tabs.querySelectorAll("[data-ptg-studio-tab]").forEach(function (b) {
        b.setAttribute("aria-pressed", Number(b.getAttribute("data-ptg-studio-tab")) === i ? "true" : "false");
      });
    }
    this.syncControls();
    this.queue();
  };

  /* Effective source pixels across the short side of the slot */
  Studio.prototype.effectivePx = function (index) {
    var p = this.photos[index];
    var slot = this.naturalSlot(index);
    if (!p || !slot) return Infinity;
    var k = baseScale(p, slot, "cover") * p.scale;
    return (Math.min(slot.w, slot.h) / k) * (p.ow / p.w);
  };

  Studio.prototype.isLow = function (index) {
    var min = Number(this.cz.cfg.upload.minPx) || 500;
    var p = this.photos[index];
    // Only flag zoom-related loss; a small original already has its own message.
    if (!p || Math.min(p.ow, p.oh) < min) return false;
    return this.effectivePx(index) < min;
  };

  Studio.prototype.syncControls = function () {
    var p = this.photos[this.active];
    if (!p) return;
    if (this.el.zoom) this.el.zoom.value = String(Math.round(p.scale * 100));
    if (this.el.rotate) this.el.rotate.value = String(Math.round(p.fine));
    var low = this.isLow(this.active);
    if (this.el.msg && low !== this.lowShown) {
      this.lowShown = low;
      this.el.msg.hidden = !low;
      this.el.msg.className = "ptg-upload__msg" + (low ? " ptg-upload__msg--warning" : "");
      this.el.msg.textContent = low ? this.s.photoZoomLow : "";
    }
  };

  /* Slot of the active photo in the editor canvas' CSS pixels */
  Studio.prototype.cssSlots = function () {
    var c = this.el.canvas;
    var rect = c.getBoundingClientRect();
    var m = this.mockupSize();
    var r = contain(rect.width, rect.height, m.w / m.h);
    return { rect: rect, slots: this.slots(r.x, r.y, r.w, r.h) };
  };

  Studio.prototype.changed = function (ghost) {
    if (ghost) this.ghostUntil = Date.now() + 600;
    this.syncControls();
    this.queue();
  };

  Studio.prototype.moveBy = function (dx, dy, slot) {
    var p = this.photos[this.active];
    if (!p || !slot) return;
    p.cx = clamp(p.cx + dx / slot.w, -0.5, 1.5);
    p.cy = clamp(p.cy + dy / slot.h, -0.5, 1.5);
  };

  /* Zoom by factor f about point (fx, fy) given in the same units as slot */
  Studio.prototype.zoomAt = function (f, fx, fy, slot) {
    var p = this.photos[this.active];
    if (!p || !slot) return;
    var ns = clamp(p.scale * f, MIN_SCALE, MAX_SCALE);
    f = ns / p.scale;
    p.scale = ns;
    var px = slot.x + p.cx * slot.w;
    var py = slot.y + p.cy * slot.h;
    px = fx + (px - fx) * f;
    py = fy + (py - fy) * f;
    p.cx = clamp((px - slot.x) / slot.w, -0.5, 1.5);
    p.cy = clamp((py - slot.y) / slot.h, -0.5, 1.5);
  };

  /* Fine rotation; past ±45° it folds into a 90° step without a jump */
  Studio.prototype.rotateBy = function (deg, fx, fy, slot) {
    var p = this.photos[this.active];
    if (!p || !slot) return;
    p.fine += deg;
    while (p.fine > 45 || p.fine < -45) {
      var dir = p.fine > 45 ? 1 : -1;
      var nq = (p.quarter + dir + 4) % 4;
      p.scale = clamp((p.scale * baseScale(p, slot, "cover")) / baseScale(p, slot, "cover", nq), MIN_SCALE, MAX_SCALE);
      p.quarter = nq;
      p.fine -= dir * 90;
    }
    if (fx != null) {
      var a = (deg * Math.PI) / 180;
      var px = slot.x + p.cx * slot.w - fx;
      var py = slot.y + p.cy * slot.h - fy;
      var rx = px * Math.cos(a) - py * Math.sin(a) + fx;
      var ry = px * Math.sin(a) + py * Math.cos(a) + fy;
      p.cx = clamp((rx - slot.x) / slot.w, -0.5, 1.5);
      p.cy = clamp((ry - slot.y) / slot.h, -0.5, 1.5);
    }
  };

  Studio.prototype.activeCssSlot = function () {
    if (!this.el.canvas) return null;
    var g = this.cssSlots();
    return g.slots[this.active - 1] || null;
  };

  Studio.prototype.boxFor = function (index) {
    return this.cz.root.querySelector('[data-ptg-upload="' + index + '"]');
  };

  Studio.prototype.bindCanvas = function () {
    var self = this;
    var c = this.el.canvas;
    if (!c) return;
    var last = {};

    function pt(e, rect) {
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    c.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      var g = self.cssSlots();
      var p = pt(e, g.rect);
      if (Object.keys(self.pointers).length === 0) {
        // Tap a different photo's area to switch to it
        g.slots.forEach(function (s, n) {
          if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h && n + 1 !== self.active && self.photos[n + 1]) {
            self.setActive(n + 1);
          }
        });
      }
      self.pointers[e.pointerId] = p;
      last = JSON.parse(JSON.stringify(self.pointers));
      try {
        c.setPointerCapture(e.pointerId);
      } catch (err) {}
      c.classList.add("is-dragging");
      e.preventDefault();
    });

    c.addEventListener("pointermove", function (e) {
      if (!self.pointers[e.pointerId]) return;
      var g = self.cssSlots();
      var slot = g.slots[self.active - 1];
      self.pointers[e.pointerId] = pt(e, g.rect);
      var ids = Object.keys(self.pointers);
      if (ids.length === 1) {
        var a = self.pointers[ids[0]];
        var b = last[ids[0]] || a;
        self.moveBy(a.x - b.x, a.y - b.y, slot);
      } else if (ids.length >= 2) {
        var p1 = self.pointers[ids[0]];
        var p2 = self.pointers[ids[1]];
        var q1 = last[ids[0]] || p1;
        var q2 = last[ids[1]] || p2;
        var d0 = Math.hypot(q2.x - q1.x, q2.y - q1.y);
        var d1 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        var a0 = Math.atan2(q2.y - q1.y, q2.x - q1.x);
        var a1 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        var m0 = { x: (q1.x + q2.x) / 2, y: (q1.y + q2.y) / 2 };
        var m1 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        self.moveBy(m1.x - m0.x, m1.y - m0.y, slot);
        if (d0 > 0) self.zoomAt(d1 / d0, m1.x, m1.y, slot);
        var da = ((a1 - a0) * 180) / Math.PI;
        if (da > 180) da -= 360;
        if (da < -180) da += 360;
        self.rotateBy(da, m1.x, m1.y, slot);
      }
      last = JSON.parse(JSON.stringify(self.pointers));
      self.changed(true);
    });

    function end(e) {
      if (!self.pointers[e.pointerId]) return;
      delete self.pointers[e.pointerId];
      last = JSON.parse(JSON.stringify(self.pointers));
      if (!Object.keys(self.pointers).length) c.classList.remove("is-dragging");
      self.changed(true);
    }
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    c.addEventListener("lostpointercapture", end);

    c.addEventListener(
      "wheel",
      function (e) {
        var g = self.cssSlots();
        var slot = g.slots[self.active - 1];
        if (!slot || !self.photos[self.active]) return;
        e.preventDefault();
        var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        var p = pt(e, g.rect);
        self.zoomAt(Math.exp(-dy * 0.0015), p.x, p.y, slot);
        self.changed(true);
      },
      { passive: false }
    );

    c.addEventListener("keydown", function (e) {
      var slot = self.activeCssSlot();
      if (!slot) return;
      var step = (e.shiftKey ? 0.05 : 0.01) * Math.max(slot.w, slot.h);
      var cxp = slot.x + slot.w / 2;
      var cyp = slot.y + slot.h / 2;
      var handled = true;
      switch (e.key) {
        case "ArrowLeft":
          self.moveBy(-step, 0, slot);
          break;
        case "ArrowRight":
          self.moveBy(step, 0, slot);
          break;
        case "ArrowUp":
          self.moveBy(0, -step, slot);
          break;
        case "ArrowDown":
          self.moveBy(0, step, slot);
          break;
        case "+":
        case "=":
          self.zoomAt(1.1, cxp, cyp, slot);
          break;
        case "-":
        case "_":
          self.zoomAt(1 / 1.1, cxp, cyp, slot);
          break;
        case "[":
          self.rotateBy(e.shiftKey ? -15 : -1, null, null, slot);
          break;
        case "]":
          self.rotateBy(e.shiftKey ? 15 : 1, null, null, slot);
          break;
        default:
          handled = false;
      }
      if (handled) {
        e.preventDefault();
        self.changed(true);
      }
    });
  };

  Studio.prototype.bindDialog = function () {
    var self = this;
    var d = this.el.dialog;
    if (!d) return;
    this.bindCanvas();

    d.addEventListener("click", function (e) {
      var t = e.target;
      var p = self.photos[self.active];
      var slot = self.activeCssSlot();
      var tab = t.closest("[data-ptg-studio-tab]");
      if (tab) {
        self.setActive(Number(tab.getAttribute("data-ptg-studio-tab")));
        return;
      }
      if (!p || !slot) return;
      var cxp = slot.x + slot.w / 2;
      var cyp = slot.y + slot.h / 2;
      var zoomBtn = t.closest("[data-ptg-studio-zoom]");
      var rotBtn = t.closest("[data-ptg-studio-rotate]");
      if (zoomBtn) {
        var dir = Number(zoomBtn.getAttribute("data-ptg-studio-zoom"));
        self.zoomAt(dir > 0 ? 1.15 : 1 / 1.15, cxp, cyp, slot);
        self.changed(false);
      } else if (rotBtn) {
        var q = Number(rotBtn.getAttribute("data-ptg-studio-rotate")) > 0 ? 1 : 3;
        p.quarter = (p.quarter + q) % 4;
        self.changed(false);
      } else if (t.closest("[data-ptg-studio-fit]")) {
        p.fine = 0;
        p.cx = 0.5;
        p.cy = 0.5;
        p.scale = clamp(baseScale(p, slot, "fit") / baseScale(p, slot, "cover"), MIN_SCALE, MAX_SCALE);
        self.changed(false);
      } else if (t.closest("[data-ptg-studio-fill]")) {
        p.fine = 0;
        p.cx = 0.5;
        p.cy = 0.5;
        p.scale = 1;
        self.changed(false);
      } else if (t.closest("[data-ptg-studio-reset]")) {
        p.fine = 0;
        p.quarter = 0;
        p.cx = 0.5;
        p.cy = 0.5;
        p.scale = 1;
        self.changed(false);
      } else if (t.closest("[data-ptg-studio-replace]")) {
        var rb = self.boxFor(self.active);
        var input = rb && rb.querySelector("[data-ptg-file]:not([data-ptg-camera-input])");
        if (input) input.click();
      } else if (t.closest("[data-ptg-studio-remove]")) {
        var box = self.boxFor(self.active);
        if (!box) return;
        PTG.dialog(d).close({ restoreFocus: false });
        self.cz.clearFile(box);
        self.cz.save();
        var first = box.querySelector("[data-ptg-file]");
        if (first) first.focus();
      }
    });

    d.addEventListener("input", function (e) {
      var t = e.target;
      var p = self.photos[self.active];
      var slot = self.activeCssSlot();
      if (!p || !slot) return;
      if (t === self.el.zoom) {
        self.zoomAt(Number(t.value) / 100 / p.scale, slot.x + slot.w / 2, slot.y + slot.h / 2, slot);
        self.changed(true);
      } else if (t === self.el.rotate) {
        p.fine = clamp(Number(t.value), -45, 45);
        self.changed(true);
      }
    });

    d.addEventListener("ptg:close", function () {
      self.editorOpen = false;
      self.pointers = {};
      // Carry the zoom check into the upload box messages
      for (var i = 1; i <= self.count(); i++) {
        var box = self.boxFor(i);
        if (box && self.photos[i]) self.cz.photoMsg(box, self.isLow(i));
      }
      self.queue();
    });
  };

  Studio.prototype.bind = function () {
    var self = this;
    this.cz.root.addEventListener("click", function (e) {
      var t = e.target;
      var edit = t.closest("[data-ptg-design-edit], [data-ptg-design-canvas]");
      if (edit) {
        if (self.hasPhotos()) self.openEditor(self.active, edit);
        return;
      }
      var fileEdit = t.closest("[data-ptg-file-edit]");
      if (fileEdit) {
        self.openEditor(Number(fileEdit.closest("[data-ptg-upload]").getAttribute("data-ptg-upload")), fileEdit);
        return;
      }
      if (t.closest("[data-ptg-design-hide]")) {
        self.hideDesign();
        if (self.el.chip && !self.el.chip.hidden) self.el.chip.focus();
        return;
      }
      if (t.closest("[data-ptg-design-show]")) {
        self.showDesign();
        var btn = self.el.design && self.el.design.querySelector("[data-ptg-design-edit]");
        if (btn) btn.focus();
        return;
      }
      if (self.el.gallery && self.el.gallery.contains(t) && t.closest("[data-ptg-gallery-prev], [data-ptg-gallery-next], [data-ptg-thumb]")) {
        self.hideDesign();
      }
    });
    this.bindDialog();

    var targets = [this.el.design, this.el.stage].filter(Boolean);
    if ("ResizeObserver" in window) {
      var ro = new ResizeObserver(function () {
        self.queue();
      });
      targets.forEach(function (t) {
        ro.observe(t);
      });
    } else {
      window.addEventListener("resize", PTG.debounce(function () { self.queue(); }, 100));
    }
  };

  /* ---------- order data ---------- */
  /* Crop of photo `index` in its original pixels: centre, size, rotation */
  Studio.prototype.cropInfo = function (index) {
    var p = this.photos[index];
    var slot = this.naturalSlot(index);
    if (!p || !slot) return null;
    var k = baseScale(p, slot, "cover") * p.scale;
    var toOrig = p.ow / p.w;
    var deg = rotation(p);
    var a = (deg * Math.PI) / 180;
    var dx = (0.5 - p.cx) * slot.w;
    var dy = (0.5 - p.cy) * slot.h;
    var ix = (dx * Math.cos(a) + dy * Math.sin(a)) / k;
    var iy = (-dx * Math.sin(a) + dy * Math.cos(a)) / k;
    return {
      center: [Math.round((p.w / 2 + ix) * toOrig), Math.round((p.h / 2 + iy) * toOrig)],
      size: [Math.round((slot.w / k) * toOrig), Math.round((slot.h / k) * toOrig)],
      rotate: Math.round(deg * 10) / 10,
      image: [p.ow, p.oh],
    };
  };

  Studio.prototype.cropProperties = function (photoProp) {
    var out = [];
    for (var i = 1; i <= this.count(); i++) {
      var info = this.cropInfo(i);
      if (info) out.push(["_" + photoProp + " " + i + " crop", JSON.stringify(info)]);
    }
    return out;
  };

  /* The finished preview (mockup + photos) as a JPEG File, or null */
  Studio.prototype.exportPreview = function () {
    var self = this;
    if (!this.hasPhotos()) return Promise.resolve(null);
    return (this.mockupPromise || Promise.resolve(null)).then(function () {
      var img = self.mockupImg;
      if (img && img.ptgTainted) return null;
      var m = self.mockupSize();
      var f = Math.min(1, PREVIEW_MAX / Math.max(m.w, m.h));
      var c = document.createElement("canvas");
      c.width = Math.round(m.w * f);
      c.height = Math.round(m.h * f);
      var ctx = c.getContext("2d");
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, c.width, c.height);
      self.paint(ctx, 0, 0, c.width, c.height, {});
      return new Promise(function (resolve) {
        try {
          c.toBlob(
            function (blob) {
              resolve(blob ? new File([blob], "preview-" + Date.now() + ".jpg", { type: "image/jpeg" }) : null);
            },
            "image/jpeg",
            0.9
          );
        } catch (e) {
          resolve(null);
        }
      });
    });
  };

  /* ================================================================== */
  /* Desktop camera (phones and tablets use the native camera input)      */
  /* ================================================================== */
  function Camera(cz) {
    this.cz = cz;
    this.s = cz.s;
    this.dialog = document.getElementById("PtgCamera-" + cz.uid);
    this.stream = null;
    this.facing = "user";
    if (!this.dialog) return;
    var d = this.dialog;
    this.el = {
      video: d.querySelector("[data-ptg-camera-video]"),
      still: d.querySelector("[data-ptg-camera-still]"),
      status: d.querySelector("[data-ptg-camera-status]"),
      shoot: d.querySelector("[data-ptg-camera-shoot]"),
      retake: d.querySelector("[data-ptg-camera-retake]"),
      use: d.querySelector("[data-ptg-camera-use]"),
      swap: d.querySelector("[data-ptg-camera-switch]"),
      files: d.querySelector("[data-ptg-camera-files]"),
    };
    var self = this;
    d.addEventListener("click", function (e) {
      var t = e.target;
      if (t.closest("[data-ptg-camera-shoot]")) self.shoot();
      else if (t.closest("[data-ptg-camera-retake]")) self.live();
      else if (t.closest("[data-ptg-camera-use]")) self.use();
      else if (t.closest("[data-ptg-camera-switch]")) {
        self.facing = self.facing === "user" ? "environment" : "user";
        self.start();
      } else if (t.closest("[data-ptg-camera-files]")) {
        PTG.dialog(d).close({ restoreFocus: false });
        var input = self.box && self.box.querySelector("[data-ptg-file]:not([data-ptg-camera-input])");
        if (input) input.click();
      }
    });
    d.addEventListener("ptg:close", function () {
      self.stop();
    });
  }

  Camera.prototype.open = function (box, opener) {
    this.box = box;
    var coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    var gum = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext);
    var nativeInput = box.querySelector("[data-ptg-camera-input]");
    if (coarse || !gum || !this.dialog) {
      if (nativeInput) nativeInput.click();
      return;
    }
    PTG.dialog(this.dialog).open(opener);
    this.start();
  };

  Camera.prototype.status = function (text) {
    var st = this.el.status;
    st.textContent = text || "";
    st.hidden = !text;
  };

  Camera.prototype.live = function () {
    var el = this.el;
    el.still.hidden = true;
    el.video.hidden = false;
    el.retake.hidden = true;
    el.use.hidden = true;
    el.shoot.hidden = false;
    el.swap.hidden = !this.multi;
    if (!el.shoot.disabled) el.shoot.focus();
  };

  Camera.prototype.start = function () {
    var self = this;
    var el = this.el;
    this.stop();
    this.live();
    el.files.hidden = true;
    el.shoot.disabled = true;
    this.status(this.s.cameraStarting);
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: this.facing, width: { ideal: 1920 }, height: { ideal: 1440 } },
      })
      .then(function (stream) {
        if (!PTG.dialog(self.dialog).isOpen) {
          stream.getTracks().forEach(function (tr) { tr.stop(); });
          return;
        }
        self.stream = stream;
        el.video.srcObject = stream;
        el.video.classList.toggle("is-mirrored", self.facing === "user");
        var play = el.video.play();
        if (play && play.catch) play.catch(function () {});
        self.status("");
        el.shoot.disabled = false;
        el.shoot.focus();
        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices.enumerateDevices().then(function (list) {
            self.multi = list.filter(function (dv) { return dv.kind === "videoinput"; }).length > 1;
            el.swap.hidden = !self.multi || !el.use.hidden;
          });
        }
      })
      .catch(function () {
        self.status(self.s.cameraError);
        el.shoot.hidden = true;
        el.files.hidden = false;
        el.files.focus();
      });
  };

  Camera.prototype.stop = function () {
    if (this.stream) {
      this.stream.getTracks().forEach(function (tr) { tr.stop(); });
      this.stream = null;
    }
    if (this.el && this.el.video) this.el.video.srcObject = null;
  };

  Camera.prototype.shoot = function () {
    var el = this.el;
    var v = el.video;
    var w = v.videoWidth;
    var h = v.videoHeight;
    if (!w || !h) return;
    el.still.width = w;
    el.still.height = h;
    var ctx = el.still.getContext("2d");
    ctx.save();
    if (this.facing === "user") {
      // Keep the picture as the customer saw it in the preview
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0, w, h);
    ctx.restore();
    el.still.hidden = false;
    v.hidden = true;
    el.shoot.hidden = true;
    el.swap.hidden = true;
    el.retake.hidden = false;
    el.use.hidden = false;
    el.use.focus();
  };

  Camera.prototype.use = function () {
    var self = this;
    this.el.still.toBlob(
      function (blob) {
        if (!blob) return;
        var file = new File([blob], "camera-photo-" + Date.now() + ".jpg", { type: "image/jpeg" });
        PTG.dialog(self.dialog).close({ restoreFocus: false });
        self.cz.handleFile(self.box, file);
        var next = self.box.querySelector("[data-ptg-file-edit]:not([hidden]), [data-ptg-file-change]");
        if (next) next.focus();
      },
      "image/jpeg",
      0.92
    );
  };

  /* ================================================================== */
  /* Google Drive (Picker API + drive.file scope)                         */
  /* ================================================================== */
  var scripts = {};
  function loadScript(src) {
    if (!scripts[src]) {
      scripts[src] = new Promise(function (resolve, reject) {
        var el = document.createElement("script");
        el.src = src;
        el.async = true;
        el.onload = resolve;
        el.onerror = function () {
          delete scripts[src];
          el.remove();
          reject(new Error("script"));
        };
        document.head.appendChild(el);
      });
    }
    return scripts[src];
  }

  function Drive(cz) {
    this.cz = cz;
    this.cfg = cz.cfg.drive;
    this.token = null;
    this.expires = 0;
    this.ready = null;
  }

  Drive.prototype.preload = function () {
    var self = this;
    if (!this.ready) {
      this.ready = Promise.all([
        loadScript("https://apis.google.com/js/api.js"),
        loadScript("https://accounts.google.com/gsi/client"),
      ]).then(function () {
        return new Promise(function (resolve, reject) {
          window.gapi.load("picker", { callback: resolve, onerror: reject });
        });
      });
      this.ready.catch(function () {
        self.ready = null;
      });
    }
    return this.ready;
  };

  Drive.prototype.getToken = function () {
    var self = this;
    if (this.token && Date.now() < this.expires) return Promise.resolve(this.token);
    return new Promise(function (resolve, reject) {
      var client = window.google.accounts.oauth2.initTokenClient({
        client_id: self.cfg.clientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: function (resp) {
          if (resp && resp.access_token) {
            self.token = resp.access_token;
            self.expires = Date.now() + ((Number(resp.expires_in) || 3600) - 60) * 1000;
            resolve(self.token);
          } else {
            reject(new Error("auth"));
          }
        },
        error_callback: function (err) {
          reject(new Error(err && err.type === "popup_closed" ? "cancel" : "auth"));
        },
      });
      client.requestAccessToken(self.token ? { prompt: "" } : {});
    });
  };

  Drive.prototype.pick = function (box) {
    var self = this;
    var cz = this.cz;
    var token;
    cz.boxMsg(box, "info", cz.s.driveLoading);
    return this.preload()
      .then(function () {
        return self.getToken();
      })
      .then(function (t) {
        token = t;
        return new Promise(function (resolve) {
          var gp = window.google.picker;
          var view = new gp.DocsView(gp.ViewId.DOCS_IMAGES).setIncludeFolders(true).setMimeTypes(DRIVE_MIME);
          new gp.PickerBuilder()
            .addView(view)
            .setOAuthToken(token)
            .setDeveloperKey(self.cfg.apiKey)
            .setAppId(self.cfg.appId)
            .setOrigin(window.location.protocol + "//" + window.location.host)
            .setCallback(function (data) {
              var action = data[gp.Response.ACTION];
              if (action === gp.Action.PICKED) resolve(data[gp.Response.DOCUMENTS][0]);
              else if (action === gp.Action.CANCEL) resolve(null);
            })
            .build()
            .setVisible(true);
        });
      })
      .then(function (doc) {
        if (!doc) {
          cz.boxMsg(box, "", "");
          return;
        }
        var gd = window.google.picker.Document;
        var maxMB = Number(cz.cfg.upload.maxMB) || 15;
        if (Number(doc.sizeBytes) > maxMB * 1024 * 1024) {
          cz.boxMsg(box, "error", fill(cz.s.photoSize, { size: maxMB }));
          return;
        }
        var url = "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(doc[gd.ID]) + "?alt=media";
        return fetch(url, { headers: { Authorization: "Bearer " + token } })
          .then(function (r) {
            if (!r.ok) throw new Error("download");
            return r.blob();
          })
          .then(function (blob) {
            var name = doc[gd.NAME] || "drive-photo";
            var file = new File([blob], name, { type: doc[gd.MIME_TYPE] || blob.type });
            cz.boxMsg(box, "", "");
            cz.handleFile(box, file);
          });
      })
      .catch(function (err) {
        if (err && err.message === "cancel") cz.boxMsg(box, "", "");
        else cz.boxMsg(box, "error", cz.s.driveError);
      });
  };

  PTG.PhotoStudio = Studio;
  PTG.PhotoCamera = Camera;
  PTG.PhotoDrive = Drive;
})();
