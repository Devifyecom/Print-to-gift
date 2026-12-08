/*
 * Print to Gift: product customizer ("Create yours now").
 * Loaded only on the product.ptg-custom template. Requires ptg-core.js and
 * ptg-cart.js. Config comes from <script data-ptg-config> in
 * sections/ptg-product-customizer.liquid.
 *
 * Prices are never changed here: every figure is read from variant prices
 * (integer cents). Discounts are only previewed and labelled "applied at
 * checkout"; the real ones are Shopify automatic discounts.
 */
(function () {
  "use strict";

  var PTG = window.PTG;
  if (!PTG || !PTG.formatMoney) return;

  var ALLOWED_EXT = ["jpg", "jpeg", "png", "webp", "heic", "heif", "avif", "gif", "bmp", "tif", "tiff"];

  function lower(v) {
    return String(v == null ? "" : v).trim().toLowerCase();
  }
  function money(c) {
    return PTG.formatMoney(c);
  }
  function fill(str, map) {
    return String(str || "").replace(/\[(\w+)\]/g, function (m, k) {
      return map[k] !== undefined ? map[k] : m;
    });
  }

  function Customizer(root) {
    this.root = root;
    var cfgEl = root.querySelector("[data-ptg-config]");
    if (!cfgEl) return;
    try {
      this.cfg = JSON.parse(cfgEl.textContent);
    } catch (e) {
      return;
    }
    var cfg = this.cfg;
    this.uid = cfg.sectionId;
    this.s = cfg.strings;
    this.variants = cfg.variants || [];
    this.pos = cfg.positions || {};
    this.busy = false;
    this.files = {};
    this.prevFrame = null;
    this.cartTotal = 0;
    this.storageKey = "ptg:cz:" + cfg.productId;

    var current =
      this.variants.filter(function (v) {
        return v.id === cfg.currentVariantId;
      })[0] || this.variants[0];
    this.selection = current ? current.options.slice() : [];
    this.variant = current;

    this.el = {
      input: root.querySelector("[data-ptg-variant-input]"),
      form: root.querySelector("form.ptg-cz__form"),
      now: root.querySelector("[data-ptg-price-now]"),
      was: root.querySelector("[data-ptg-price-was]"),
      save: root.querySelector("[data-ptg-price-save]"),
      atcs: root.querySelectorAll("[data-ptg-atc]"),
      atcMain: root.querySelector(".ptg-cz__atc"),
      atcError: root.querySelector("[data-ptg-atc-error]"),
      laterInput: root.querySelector("[data-ptg-send-later]"),
      uploads: root.querySelectorAll("[data-ptg-upload]"),
      names: root.querySelectorAll("[data-ptg-name]"),
      extras: root.querySelectorAll("[data-ptg-extra]"),
      extrasAll: root.querySelector("[data-ptg-extras-all]"),
      extrasAllPrice: root.querySelector("[data-ptg-extras-all-price]"),
      extrasBundle: root.querySelector("[data-ptg-extras-bundle]"),
      bd: root.querySelector("[data-ptg-breakdown]"),
      yourPhoto: root.querySelector("[data-ptg-yourphoto]"),
      restored: root.querySelector("[data-ptg-restored]"),
      sticky: root.querySelector("[data-ptg-sticky]"),
      delivery: root.querySelector("[data-ptg-delivery]"),
    };

    // Live mockup + photo editor, desktop camera, Google Drive (ptg-photo-studio.js)
    if (cfg.studio && cfg.studio.enabled && PTG.PhotoStudio) this.studio = new PTG.PhotoStudio(this);
    if (PTG.PhotoCamera) this.camera = new PTG.PhotoCamera(this);
    if (cfg.drive && PTG.PhotoDrive) this.drive = new PTG.PhotoDrive(this);

    this.bind();
    this.restore();
    this.syncRadios();
    this.update({ initial: true });
    this.fetchCartTotal();
    this.initGallery();
    this.initTabs();
    this.initSticky();
    this.initStepAccordion();
    this.updateDelivery();
  }

  /* ================================================================== */
  /* Variant logic                                                       */
  /* ================================================================== */
  Customizer.prototype.idx = function (key) {
    return this.pos[key] ? this.pos[key] - 1 : -1;
  };

  Customizer.prototype.findVariant = function (opts) {
    for (var i = 0; i < this.variants.length; i++) {
      var v = this.variants[i];
      var ok = true;
      for (var j = 0; j < opts.length; j++) {
        if (v.options[j] !== opts[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return v;
    }
    return null;
  };

  Customizer.prototype.isDigital = function (sizeValue) {
    return !!this.cfg.values.digital && lower(sizeValue) === lower(this.cfg.values.digital);
  };
  Customizer.prototype.isNoneFrame = function (frameValue) {
    return !!this.cfg.values.frameNone && lower(frameValue) === lower(this.cfg.values.frameNone);
  };

  /* Actual option value strings, as they exist in variants */
  Customizer.prototype.valuesFor = function (idx) {
    var seen = [];
    this.variants.forEach(function (v) {
      if (seen.indexOf(v.options[idx]) === -1) seen.push(v.options[idx]);
    });
    return seen;
  };
  Customizer.prototype.noneFrameValue = function () {
    var f = this.idx("frame");
    if (f < 0) return null;
    var self = this;
    return this.valuesFor(f).filter(function (v) {
      return self.isNoneFrame(v);
    })[0] || null;
  };

  /*
   * Selection with the frame rules applied for a given (possibly hypothetical)
   * selection: digital → frame None; printed size with frame None → previous
   * or first valid frame.
   */
  Customizer.prototype.applyFrameRules = function (sel, remember) {
    var si = this.idx("size");
    var fi = this.idx("frame");
    if (si < 0 || fi < 0) return sel;
    var self = this;
    if (this.isDigital(sel[si])) {
      var none = this.noneFrameValue();
      if (!this.isNoneFrame(sel[fi])) {
        if (remember) this.prevFrame = sel[fi];
        if (none) sel[fi] = none;
      }
    } else if (this.isNoneFrame(sel[fi])) {
      var candidates = [this.prevFrame, this.cfg.values.unframed]
        .concat(this.valuesFor(fi))
        .filter(function (v) {
          return v && !self.isNoneFrame(v);
        });
      for (var i = 0; i < candidates.length; i++) {
        var trial = sel.slice();
        trial[fi] = this.matchValue(fi, candidates[i]);
        if (trial[fi] && this.findVariant(trial)) {
          sel[fi] = trial[fi];
          break;
        }
      }
    }
    return sel;
  };

  /* Case-insensitive lookup of a value string for an option index */
  Customizer.prototype.matchValue = function (idx, value) {
    var target = lower(value);
    return this.valuesFor(idx).filter(function (v) {
      return lower(v) === target;
    })[0] || null;
  };

  /* Variant for the current selection with one option overridden */
  Customizer.prototype.variantWith = function (idx, value) {
    var sel = this.selection.slice();
    sel[idx] = value;
    sel = this.applyFrameRules(sel, false);
    return this.findVariant(sel);
  };

  /* Nearest existing variant keeping the changed option */
  Customizer.prototype.nearest = function (sel, fixedIdx) {
    var best = null;
    var bestScore = -1;
    this.variants.forEach(function (v) {
      if (v.options[fixedIdx] !== sel[fixedIdx]) return;
      var score = 0;
      for (var i = 0; i < sel.length; i++) {
        if (v.options[i] === sel[i]) score += 2;
      }
      if (v.available) score += 1;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    });
    return best ? best.options.slice() : sel;
  };

  Customizer.prototype.onOptionChange = function (position, value) {
    var idx = position - 1;
    var sel = this.selection.slice();
    sel[idx] = value;
    if (idx === this.idx("frame") && !this.isNoneFrame(value)) this.prevFrame = value;
    sel = this.applyFrameRules(sel, true);
    if (!this.findVariant(sel)) sel = this.nearest(sel, idx);
    this.selection = sel;
    this.syncRadios();
    this.update();
  };

  Customizer.prototype.syncRadios = function () {
    var self = this;
    this.root.querySelectorAll("[data-ptg-option]").forEach(function (input) {
      var idx = Number(input.getAttribute("data-ptg-option")) - 1;
      input.checked = self.selection[idx] === input.value;
    });
  };

  Customizer.prototype.subjectsCount = function () {
    var max = Number(this.cfg.maxSubjects) || 1;
    var i = this.idx("subjects");
    if (i < 0) return 1;
    var n = parseInt(this.selection[i], 10);
    if (!n || n < 1) n = 1;
    return Math.min(n, max);
  };

  /* ================================================================== */
  /* Rendering                                                            */
  /* ================================================================== */
  Customizer.prototype.update = function (opts) {
    opts = opts || {};
    var v = this.findVariant(this.selection);
    this.variant = v;
    var s = this.s;

    // Hidden id input (+ change event for Shop Pay Installments)
    if (v && this.el.input && String(this.el.input.value) !== String(v.id)) {
      this.el.input.value = v.id;
      this.el.input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (v && !opts.initial && window.history && history.replaceState) {
      var url = new URL(window.location.href);
      url.searchParams.set("variant", v.id);
      history.replaceState(history.state, "", url.toString());
    }

    this.updateOptionCards();
    this.updateFrameStep();
    this.updateMainPrice();
    this.updateSubjects();
    this.updateExtras();
    this.updateBreakdown();
    this.updateChoices();
    this.updateSticky();

    // Button state
    var available = !!(v && v.available);
    var label = !v ? s.unavailable : available ? s.addToCart : s.soldOut;
    this.el.atcs.forEach(function (btn) {
      btn.disabled = !available;
      var l = btn.querySelector("[data-ptg-atc-label]");
      if (l && !btn.classList.contains("is-loading")) l.textContent = label;
    });

    if (this.studio) this.studio.refresh();
    if (v && v.media && !opts.initial) this.goToMedia(v.media);
    if (!opts.initial) this.save();
  };

  Customizer.prototype.updateOptionCards = function () {
    var self = this;
    var fi = this.idx("frame");
    var si = this.idx("subjects");
    var unframedBase = null;
    var subjectsBase = null;

    if (fi > -1) {
      var unframed = this.matchValue(fi, this.cfg.values.unframed);
      var uv = unframed ? this.variantWith(fi, unframed) : null;
      if (uv) unframedBase = uv.price;
      else {
        // Cheapest printed frame for this size
        this.valuesFor(fi).forEach(function (val) {
          if (self.isNoneFrame(val)) return;
          var fv = self.variantWith(fi, val);
          if (fv && (unframedBase === null || fv.price < unframedBase)) unframedBase = fv.price;
        });
      }
    }
    if (si > -1) {
      var first = this.valuesFor(si)[0];
      var sv = this.variantWith(si, first);
      if (sv) subjectsBase = sv.price;
    }

    this.root.querySelectorAll("[data-ptg-option]").forEach(function (input) {
      var idx = Number(input.getAttribute("data-ptg-option")) - 1;
      var card = input.closest(".ptg-option");
      if (!card) return;
      var priceEl = card.querySelector("[data-ptg-option-price]");
      var v = self.variantWith(idx, input.value);
      var text = "";
      card.classList.toggle("is-unavailable", !v);
      card.classList.toggle("is-soldout", !!v && !v.available);
      if (input.hasAttribute("data-ptg-frame-none")) return;
      input.disabled = !v && !(idx === fi && self.isDigitalSelected());

      if (!v) {
        text = self.s.unavailable;
      } else if (!v.available) {
        text = self.s.soldOut;
      } else if (idx === fi && unframedBase !== null) {
        var diff = v.price - unframedBase;
        text = diff > 0 ? "+" + money(diff) : diff < 0 ? "−" + money(-diff) : self.s.included;
      } else if (idx === si && subjectsBase !== null) {
        var d = v.price - subjectsBase;
        text = d > 0 ? "+" + money(d) : money(v.price);
      } else {
        text = money(v.price);
      }
      if (priceEl) priceEl.textContent = text;
    });
  };

  Customizer.prototype.isDigitalSelected = function () {
    var si = this.idx("size");
    return si > -1 && this.isDigital(this.selection[si]);
  };

  Customizer.prototype.updateFrameStep = function () {
    var step = this.root.querySelector('[data-ptg-step="frame"]');
    if (!step) return;
    var digital = this.isDigitalSelected();
    step.classList.toggle("is-disabled", digital);
    step.setAttribute("aria-disabled", digital ? "true" : "false");
    var note = step.querySelector("[data-ptg-frame-note]");
    if (note) note.hidden = !digital;
    step.querySelectorAll(".ptg-options [data-ptg-option]").forEach(function (input) {
      if (digital) input.disabled = true;
    });
  };

  Customizer.prototype.updateMainPrice = function () {
    var v = this.variant;
    if (!v) return;
    if (this.el.now) this.el.now.textContent = money(v.price);
    var onSale = v.compare > v.price;
    if (this.el.was) {
      this.el.was.hidden = !onSale;
      if (onSale) this.el.was.lastChild.textContent = money(v.compare);
    }
    if (this.el.save) {
      this.el.save.hidden = !onSale;
      if (onSale) this.el.save.textContent = fill(this.s.youSave, { amount: money(v.compare - v.price) });
    }
  };

  Customizer.prototype.updateSubjects = function () {
    var count = this.subjectsCount();
    this.el.uploads.forEach(function (box) {
      box.hidden = Number(box.getAttribute("data-ptg-upload")) > count;
    });
    this.root.querySelectorAll("[data-ptg-name-wrap]").forEach(function (wrap) {
      wrap.hidden = Number(wrap.getAttribute("data-ptg-name-wrap")) > count;
    });
    this.updateYourPhoto();
  };

  Customizer.prototype.visibleExtras = function () {
    return Array.prototype.filter.call(this.el.extras, function (x) {
      return !x.hidden;
    });
  };

  Customizer.prototype.updateExtras = function () {
    var digital = this.isDigitalSelected();
    this.el.extras.forEach(function (x) {
      if (x.getAttribute("data-kind") === "digital") {
        x.hidden = digital;
        if (digital) {
          var input = x.querySelector("[data-ptg-extra-input]");
          if (input) input.checked = false;
        }
      }
      var gift = x.querySelector("[data-ptg-gift]");
      var checked = x.querySelector("[data-ptg-extra-input]").checked;
      x.classList.toggle("is-checked", checked);
      if (gift) gift.hidden = !checked;
    });

    var visible = this.visibleExtras();
    var allSum = 0;
    var allChecked = visible.length > 0;
    visible.forEach(function (x) {
      allSum += Number(x.getAttribute("data-price")) || 0;
      if (!x.querySelector("[data-ptg-extra-input]").checked) allChecked = false;
    });
    if (this.el.extrasAll) this.el.extrasAll.checked = allChecked;
    if (this.el.extrasAllPrice) this.el.extrasAllPrice.textContent = allSum ? "+" + money(allSum) : "";

    var pct = Number(this.cfg.extrasBundlePct) || 0;
    if (this.el.extrasBundle) {
      if (pct > 0 && visible.length > 1 && allSum > 0) {
        var off = Math.round((allSum * pct) / 100);
        this.el.extrasBundle.textContent = fill(this.s.bundlePreview, {
          percent: pct,
          amount: money(off),
          applied: this.s.appliedAtCheckout,
        });
        this.el.extrasBundle.hidden = false;
      } else {
        this.el.extrasBundle.hidden = true;
      }
    }
  };

  Customizer.prototype.checkedExtras = function () {
    return this.visibleExtras().filter(function (x) {
      return x.querySelector("[data-ptg-extra-input]").checked;
    });
  };

  Customizer.prototype.totals = function () {
    var v = this.variant;
    if (!v) return null;
    var price = v.price;
    var was = v.compare > v.price ? v.compare : v.price;
    this.checkedExtras().forEach(function (x) {
      var p = Number(x.getAttribute("data-price")) || 0;
      var c = Number(x.getAttribute("data-compare")) || 0;
      price += p;
      was += c > p ? c : p;
    });
    return { price: price, was: was, save: Math.max(0, was - price) };
  };

  Customizer.prototype.updateBreakdown = function () {
    var bd = this.el.bd;
    var t = this.totals();
    if (!bd || !t) return;
    var q = function (sel) {
      return bd.querySelector(sel);
    };
    q("[data-ptg-bd-price]").textContent = money(t.price);
    q("[data-ptg-bd-pay]").textContent = money(t.price);
    q("[data-ptg-bd-was-row]").hidden = !(t.was > t.price);
    q("[data-ptg-bd-was]").textContent = money(t.was);
    var saveEl = q("[data-ptg-bd-save]");
    if (t.save > 0) {
      saveEl.hidden = false;
      saveEl.textContent = fill(this.s.youSavePct, {
        amount: money(t.save),
        percent: Math.round((t.save * 100) / t.was),
      });
    } else {
      saveEl.hidden = true;
    }

    var threshold = PTG.freeShippingThresholdCents();
    var shipRow = q("[data-ptg-bd-ship-row]");
    var freeItem = this.root.querySelector("[data-ptg-delivery-free]");
    if (PTG.config.freeShippingAll && shipRow) {
      shipRow.hidden = false;
      q("[data-ptg-bd-ship]").innerHTML = '<span class="ptg-badge ptg-badge--green">' + PTG.escapeHTML(this.s.free) + "</span>";
      if (freeItem) freeItem.hidden = false;
    } else if (threshold > 0 && shipRow) {
      var total = this.cartTotal + t.price;
      var ship = q("[data-ptg-bd-ship]");
      shipRow.hidden = false;
      if (total >= threshold) {
        ship.innerHTML = '<span class="ptg-badge ptg-badge--green">' + PTG.escapeHTML(this.s.free) + "</span>";
      } else {
        ship.textContent = fill(this.s.addForFree, { amount: money(threshold - total) });
      }
      if (freeItem) freeItem.hidden = total < threshold;
    } else if (shipRow) {
      shipRow.hidden = true;
      if (freeItem) freeItem.hidden = true;
    }
  };

  Customizer.prototype.choiceText = function (key) {
    var i = this.idx(key);
    return i > -1 ? this.selection[i] : "";
  };

  Customizer.prototype.updateChoices = function () {
    var self = this;
    var setChoice = function (step, text) {
      var el = self.root.querySelector('[data-ptg-step="' + step + '"] [data-ptg-step-choice]');
      if (el) el.textContent = text ? "· " + text : "";
    };
    setChoice("subjects", this.choiceText("subjects"));
    setChoice("size", this.choiceText("size"));
    setChoice("frame", this.isDigitalSelected() ? "" : this.choiceText("frame"));
    this.root.querySelectorAll('[data-ptg-step="generic"]').forEach(function (step) {
      var p = Number(step.getAttribute("data-option-position"));
      var el = step.querySelector("[data-ptg-step-choice]");
      if (el) el.textContent = "· " + self.selection[p - 1];
    });

    var count = this.subjectsCount();
    if (this.sendLater()) {
      setChoice("upload", this.s.sendLaterChoice);
    } else {
      var added = 0;
      for (var i = 1; i <= count; i++) if (this.files[i]) added++;
      setChoice("upload", added ? fill(this.s.photosChoice, { count: added, total: count }) : "");
    }

    var names = [];
    this.el.names.forEach(function (input) {
      var n = Number(input.getAttribute("data-ptg-name"));
      if (n <= count && input.value.trim()) names.push(input.value.trim());
    });
    setChoice("names", names.join(", "));
  };

  Customizer.prototype.summary = function () {
    var parts = [];
    var size = this.choiceText("size");
    if (size) parts.push(size);
    if (!this.isDigitalSelected()) {
      var frame = this.choiceText("frame");
      if (frame) parts.push(frame + " " + (this.s.frameSuffix || ""));
    }
    var subj = this.choiceText("subjects");
    if (subj) parts.unshift(subj);
    return parts.join(" · ").trim() || (this.variant ? this.variant.title : "");
  };

  Customizer.prototype.updateSticky = function () {
    var st = this.el.sticky;
    var t = this.totals();
    if (!st || !t) return;
    st.querySelector("[data-ptg-sticky-summary]").textContent = this.summary();
    st.querySelector("[data-ptg-sticky-pay]").textContent = money(t.price);
    var was = st.querySelector("[data-ptg-sticky-was]");
    was.hidden = !(t.was > t.price);
    was.textContent = money(t.was);
    var img = st.querySelector("[data-ptg-sticky-thumb] img");
    if (img && this.variant && this.variant.image) {
      img.removeAttribute("srcset");
      img.src = this.variant.image;
    }
  };

  /* ================================================================== */
  /* Delivery dates (business days, store time zone, cutoff, holidays)   */
  /* ================================================================== */
  Customizer.prototype.updateDelivery = function () {
    var d = this.cfg.delivery || {};
    var box = this.el.delivery;
    if (!box) return;
    var tz = String(d.tzOffset || "+0000").match(/^([+-])(\d{2})(\d{2})$/);
    var offsetMin = tz ? (tz[1] === "-" ? -1 : 1) * (Number(tz[2]) * 60 + Number(tz[3])) : 0;
    // "store clock" expressed in UTC fields
    var now = new Date(Date.now() + offsetMin * 60000);
    var holidays = String(d.holidays || "")
      .split(",")
      .map(function (x) {
        return x.trim();
      })
      .filter(Boolean);

    function key(date) {
      return date.toISOString().slice(0, 10);
    }
    function business(date) {
      var day = date.getUTCDay();
      return day !== 0 && day !== 6 && holidays.indexOf(key(date)) === -1;
    }
    function next(date) {
      return new Date(date.getTime() + 86400000);
    }

    var start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (now.getUTCHours() >= (Number(d.cutoffHour) || 0) || !business(start)) {
      start = next(start);
      while (!business(start)) start = next(start);
    }
    function add(n) {
      var date = start;
      var added = 0;
      while (added < n) {
        date = next(date);
        if (business(date)) added++;
      }
      return date;
    }
    var fmt;
    try {
      fmt = new Intl.DateTimeFormat(PTG.config.locale || undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
    } catch (e) {
      fmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
    }

    var previewEl = box.querySelector("[data-ptg-delivery-preview]");
    var shipEl = box.querySelector("[data-ptg-delivery-ship]");
    var fast = this.checkedExtras().filter(function (x) {
      return x.getAttribute("data-kind") === "priority";
    })[0];
    if (previewEl) {
      previewEl.textContent = fast
        ? fill(this.s.previewWithin, { hours: fast.getAttribute("data-fast-hours") || "24" })
        : fill(this.s.previewBy, { date: fmt.format(add(Number(d.previewDays) || 0)) });
    }
    if (shipEl) {
      shipEl.textContent = fill(this.s.shipsBy, { date: fmt.format(add(Number(d.shipDays) || 0)) });
    }
  };

  /* ================================================================== */
  /* Cart total (for the free-shipping line)                              */
  /* ================================================================== */
  Customizer.prototype.fetchCartTotal = function () {
    var self = this;
    var url = (PTG.cart && PTG.cart.url && PTG.cart.url.cart) || (PTG.config.routes.cart || "/cart") + ".js";
    PTG.fetchJSON(url)
      .then(function (cart) {
        self.cartTotal = Number(cart.total_price) || 0;
        self.updateBreakdown();
      })
      .catch(function () {});
  };

  /* ================================================================== */
  /* Photo upload                                                         */
  /* ================================================================== */
  Customizer.prototype.sendLater = function () {
    return !!(this.el.laterInput && this.el.laterInput.checked);
  };

  Customizer.prototype.setSendLater = function (on) {
    if (!this.el.laterInput) return;
    this.el.laterInput.checked = on;
    this.applySendLater();
  };

  Customizer.prototype.applySendLater = function () {
    var on = this.sendLater();
    this.el.uploads.forEach(function (box) {
      box.classList.toggle("is-disabled", on);
      box
        .querySelectorAll("[data-ptg-file], [data-ptg-file-change], [data-ptg-file-remove], [data-ptg-file-edit], [data-ptg-camera], [data-ptg-drive]")
        .forEach(function (el) {
          el.disabled = on;
        });
    });
    if (this.studio) this.studio.sync();
    this.updateChoices();
    this.save();
  };

  Customizer.prototype.boxMsg = function (box, type, text) {
    var msg = box.querySelector("[data-ptg-file-msg]");
    if (!msg) return;
    msg.className = "ptg-upload__msg" + (type ? " ptg-upload__msg--" + type : "");
    msg.textContent = text || "";
    msg.hidden = !text;
    msg.setAttribute("role", type === "error" ? "alert" : "status");
  };

  Customizer.prototype.handleFile = function (box, file) {
    var self = this;
    var index = Number(box.getAttribute("data-ptg-upload"));
    var up = this.cfg.upload;
    if (!file) return;

    var ext = (file.name.split(".").pop() || "").toLowerCase();
    var type = (file.type || "").toLowerCase();
    var typeOk = ALLOWED_EXT.indexOf(ext) > -1 || /^image\/(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff)$/.test(type);

    if (!typeOk) {
      this.boxMsg(box, "error", this.s.photoType);
      this.resetInputs(box);
      return;
    }
    if (file.size > (Number(up.maxMB) || 15) * 1024 * 1024) {
      this.boxMsg(box, "error", fill(this.s.photoSize, { size: up.maxMB }));
      this.resetInputs(box);
      return;
    }

    this.clearFile(box, true);
    if (this.sendLater()) this.setSendLater(false);

    var state = { file: file, url: null, status: "ready", objectUrl: null };
    this.files[index] = state;

    var preview = box.querySelector("[data-ptg-preview]");
    var thumb = box.querySelector("[data-ptg-thumb-wrap]");
    var nameEl = box.querySelector("[data-ptg-filename]");
    var res = box.querySelector("[data-ptg-res]");
    nameEl.textContent = file.name;
    res.hidden = true;
    thumb.innerHTML = "";
    preview.hidden = false;
    box.classList.add("has-file");

    // Every browser decodes JPG/PNG/WEBP/GIF; Safari also HEIC. Anything it
    // can't decode still uploads with the order, just without a preview.
    var url = URL.createObjectURL(file);
    state.objectUrl = url;
    var img = new Image();
    img.onload = function () {
      if (self.files[index] !== state) return;
      state.w = img.naturalWidth;
      state.h = img.naturalHeight;
      img.alt = "";
      img.className = "ptg-upload__img";
      thumb.innerHTML = "";
      thumb.appendChild(img);
      res.textContent = state.w + "×" + state.h;
      res.hidden = false;
      self.photoMsg(box, false);
      if (self.studio) self.studio.setPhoto(index, img, box);
      self.updateYourPhoto();
    };
    img.onerror = function () {
      if (self.files[index] !== state) return;
      state.noPreview = true;
      thumb.innerHTML =
        '<span class="ptg-upload__generic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg></span>';
      self.photoMsg(box, false);
    };
    img.src = url;

    if (up.provider === "cloudinary" || up.provider === "uploadcare") {
      state.status = "uploading";
      state.promise = this.uploadToProvider(box, state);
    }

    this.updateChoices();
    this.updateYourPhoto();
    this.save();
    var err = this.el.atcError;
    if (err) err.hidden = true;
  };

  /* Quality message for a box: original size first, then the editor's zoom */
  Customizer.prototype.photoMsg = function (box, zoomLow) {
    var st = this.files[Number(box.getAttribute("data-ptg-upload"))];
    if (!st) return;
    if (!st.w) {
      if (st.noPreview) this.boxMsg(box, "info", this.s.photoHeic);
      return;
    }
    var min = Number(this.cfg.upload.minPx) || 500;
    var small = st.w < min || st.h < min;
    box.classList.toggle("is-small", small || !!zoomLow);
    if (small) this.boxMsg(box, "warning", this.s.photoSmall);
    else if (zoomLow) this.boxMsg(box, "warning", this.s.photoZoomLow);
    else this.boxMsg(box, "success", this.s.photoGreat);
  };

  Customizer.prototype.resetInputs = function (box) {
    box.querySelectorAll("[data-ptg-file]").forEach(function (i) {
      i.value = "";
    });
  };

  Customizer.prototype.clearFile = function (box, keepMsg) {
    var index = Number(box.getAttribute("data-ptg-upload"));
    var state = this.files[index];
    if (state) {
      if (state.xhr) state.xhr.abort();
      if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    }
    delete this.files[index];
    this.resetInputs(box);
    box.classList.remove("has-file", "is-small", "is-uploading");
    var preview = box.querySelector("[data-ptg-preview]");
    if (preview) preview.hidden = true;
    var bar = box.querySelector("[data-ptg-progress]");
    if (bar) bar.hidden = true;
    if (!keepMsg) this.boxMsg(box, "", "");
    if (this.studio) this.studio.removePhoto(index);
    this.updateChoices();
    this.updateYourPhoto();
  };

  Customizer.prototype.updateYourPhoto = function () {
    if (this.studio) {
      this.studio.sync();
      return;
    }
    var wrap = this.el.yourPhoto;
    if (!wrap) return;
    var first = this.files[1];
    var img = wrap.querySelector("[data-ptg-yourphoto-img]");
    if (first && first.objectUrl && first.w) {
      img.src = first.objectUrl;
      wrap.hidden = false;
    } else {
      wrap.hidden = true;
    }
  };

  /* Browser → Cloudinary / Uploadcare. Resolves with the file's URL. */
  Customizer.prototype.sendToProvider = function (file, onProgress, state) {
    var up = this.cfg.upload;
    return new Promise(function (resolve, reject) {
      var fd = new FormData();
      var endpoint;
      if (up.provider === "cloudinary") {
        if (!up.cloudinaryCloud || !up.cloudinaryPreset) return reject(new Error("config"));
        endpoint = "https://api.cloudinary.com/v1_1/" + encodeURIComponent(up.cloudinaryCloud) + "/image/upload";
        fd.append("file", file);
        fd.append("upload_preset", up.cloudinaryPreset);
        fd.append("tags", "print-to-gift");
      } else {
        if (!up.uploadcareKey) return reject(new Error("config"));
        endpoint = "https://upload.uploadcare.com/base/";
        fd.append("UPLOADCARE_PUB_KEY", up.uploadcareKey);
        fd.append("UPLOADCARE_STORE", "auto");
        fd.append("file", file, file.name);
      }
      var xhr = new XMLHttpRequest();
      if (state) state.xhr = xhr;
      xhr.open("POST", endpoint);
      xhr.upload.onprogress = function (e) {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = function () {
        var data = {};
        try {
          data = JSON.parse(xhr.responseText);
        } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300) {
          var url =
            up.provider === "cloudinary"
              ? data.secure_url
              : data.file
                ? String(up.uploadcareCdn || "https://ucarecdn.com").replace(/\/$/, "") + "/" + data.file + "/"
                : null;
          if (url) return resolve(url);
        }
        reject(new Error("upload"));
      };
      xhr.onerror = function () {
        reject(new Error("network"));
      };
      xhr.onabort = function () {
        reject(new Error("abort"));
      };
      xhr.send(fd);
    });
  };

  /* Photo upload to the provider, with progress in the box */
  Customizer.prototype.uploadToProvider = function (box, state) {
    var self = this;
    var index = Number(box.getAttribute("data-ptg-upload"));
    var bar = box.querySelector("[data-ptg-progress]");
    var fillEl = box.querySelector("[data-ptg-progress-bar]");
    box.classList.add("is-uploading");
    if (bar) bar.hidden = false;

    return this.sendToProvider(
      state.file,
      function (pct) {
        if (fillEl) fillEl.style.width = pct + "%";
        self.boxMsg(box, "info", fill(self.s.photoUploading, { percent: pct }));
      },
      state
    ).then(
      function (url) {
        state.url = url;
        state.status = "ready";
        state.xhr = null;
        box.classList.remove("is-uploading");
        if (bar) bar.hidden = true;
        if (state.w || state.noPreview) self.photoMsg(box, self.studio ? self.studio.isLow(index) : false);
        else self.boxMsg(box, "", "");
        return url;
      },
      function (err) {
        state.xhr = null;
        if (err && err.message === "abort") throw err;
        state.status = "error";
        box.classList.remove("is-uploading");
        if (bar) bar.hidden = true;
        self.boxMsg(box, "error", self.s.photoUploadError);
        throw err;
      }
    );
  };

  /* Rendered preview (mockup + photos) for the order line. Never blocks the
     add to cart: without it the order still has every original photo. */
  Customizer.prototype.preparePreview = function (useNative) {
    var self = this;
    this.preview = null;
    if (!this.studio || this.sendLater() || !this.cfg.upload.enabled) return Promise.resolve();
    return this.studio
      .exportPreview()
      .then(function (file) {
        if (!file) return;
        if (useNative) {
          self.preview = { file: file };
          return;
        }
        return self.sendToProvider(file).then(function (url) {
          self.preview = { url: url };
        });
      })
      .catch(function () {
        self.preview = null;
      });
  };

  /* ================================================================== */
  /* Add to cart                                                          */
  /* ================================================================== */
  Customizer.prototype.missingPhotoBoxes = function () {
    if (!this.cfg.upload.enabled || this.sendLater()) return [];
    var count = this.subjectsCount();
    var self = this;
    return Array.prototype.filter.call(this.el.uploads, function (box) {
      var i = Number(box.getAttribute("data-ptg-upload"));
      return i <= count && !self.files[i];
    });
  };

  Customizer.prototype.setLoading = function (on, text) {
    var self = this;
    this.el.atcs.forEach(function (btn) {
      btn.classList.toggle("is-loading", on);
      btn.setAttribute("aria-busy", on ? "true" : "false");
      if (on) btn.disabled = true;
      var l = btn.querySelector("[data-ptg-atc-label]");
      if (l) l.textContent = on ? text || self.s.adding : self.s.addToCart;
    });
    if (!on) this.update({ initial: true });
  };

  Customizer.prototype.showError = function (msg) {
    var el = this.el.atcError;
    if (!el) return;
    el.textContent = msg || this.s.error;
    el.hidden = !msg;
  };

  Customizer.prototype.onAddToCart = function (opener) {
    var self = this;
    if (this.busy) return;
    var v = this.variant;
    if (!v || !v.available) return;
    this.showError("");

    var missing = this.missingPhotoBoxes();
    if (missing.length) {
      this.openNoPhoto(opener);
      return;
    }

    // Wait for provider uploads to finish
    var pending = [];
    var count = this.subjectsCount();
    var useNative = this.cfg.upload.provider !== "cloudinary" && this.cfg.upload.provider !== "uploadcare";
    if (!this.sendLater() && this.cfg.upload.enabled) {
      for (var i = 1; i <= count; i++) {
        var st = this.files[i];
        if (!st) continue;
        if (!useNative) {
          if (st.status === "uploading" && st.promise) pending.push(st.promise);
          else if (st.status === "error" || !st.url) {
            var box = this.root.querySelector('[data-ptg-upload="' + i + '"]');
            st.status = "uploading";
            st.promise = this.uploadToProvider(box, st);
            pending.push(st.promise);
          }
        }
      }
    }

    this.busy = true;
    this.setLoading(true, pending.length ? fill(this.s.uploading, { percent: 0 }) : this.s.adding);

    Promise.all(pending)
      .then(function () {
        return self.preparePreview(useNative);
      })
      .then(function () {
        return self.submit(useNative);
      })
      .catch(function (err) {
        if (err && (err.message === "upload" || err.message === "network" || err.message === "config")) {
          self.showError(self.s.photoUploadError);
          var bad = self.root.querySelector(".ptg-upload__msg--error");
          if (bad) bad.closest("[data-ptg-upload]").scrollIntoView({ block: "center", behavior: PTG.reducedMotion() ? "auto" : "smooth" });
        } else {
          self.showError(err && err.message ? err.message : self.s.error);
        }
      })
      .finally(function () {
        self.busy = false;
        self.setLoading(false);
      });
  };

  Customizer.prototype.buildFormData = function (useNative) {
    var cfg = this.cfg;
    var fd = new FormData();
    var v = this.variant;
    fd.append("id", v.id);
    fd.append("quantity", "1");

    var props = cfg.properties || {};
    var si = this.idx("subjects");
    var zi = this.idx("size");
    var fi = this.idx("frame");
    if (si > -1) fd.append("properties[" + (props.subjects || "Subjects") + "]", this.selection[si]);
    if (zi > -1) fd.append("properties[" + (props.size || "Size") + "]", this.selection[zi]);
    if (fi > -1) fd.append("properties[" + (props.frame || "Frame") + "]", this.selection[fi]);

    var count = this.subjectsCount();
    var photoProp = cfg.upload.photoProperty || "Photo";
    if (cfg.upload.enabled) {
      if (this.sendLater()) {
        fd.append("properties[" + photoProp + "]", cfg.upload.sendLaterValue || "Sending later");
      } else {
        for (var i = 1; i <= count; i++) {
          var st = this.files[i];
          if (!st) continue;
          var name = "properties[" + photoProp + " " + i + "]";
          if (useNative) fd.append(name, st.file, st.file.name);
          else fd.append(name, st.url);
        }
        if (this.studio) {
          // How each photo sits in the print area, in the original's pixels
          this.studio.cropProperties(photoProp).forEach(function (kv) {
            fd.append("properties[" + kv[0] + "]", kv[1]);
          });
          var pv = this.preview;
          // Private ("_") so it stays on the order but out of the cart
          var previewKey = String(cfg.studio.previewProperty || "Preview").replace(/^_+/, "");
          var previewName = "properties[_" + previewKey + "]";
          if (pv && pv.url) fd.append(previewName, pv.url);
          else if (pv && pv.file && useNative) fd.append(previewName, pv.file, pv.file.name);
        }
      }
    }

    if (cfg.names.enabled) {
      var nameProp = cfg.names.property || "Name";
      this.el.names.forEach(function (input) {
        var n = Number(input.getAttribute("data-ptg-name"));
        var val = input.value.trim();
        if (n <= count && val) fd.append("properties[" + nameProp + " " + n + "]", val);
      });
    }

    this.bundleId = "ptg-" + PTG.uid();
    fd.append("properties[_bundle_id]", this.bundleId);
    fd.append("properties[_ptg]", "1");
    return fd;
  };

  /* POST with upload progress (native file uploads can be large) */
  Customizer.prototype.postAdd = function (fd, hasFiles) {
    var self = this;
    var url = (PTG.cart && PTG.cart.url && PTG.cart.url.add) || (PTG.config.routes.cartAdd || "/cart/add") + ".js";
    if (!hasFiles) return PTG.fetchJSON(url, { method: "POST", body: fd });
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.setRequestHeader("Accept", "application/json");
      xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
      xhr.upload.onprogress = function (e) {
        if (!e.lengthComputable) return;
        var pct = Math.min(99, Math.round((e.loaded / e.total) * 100));
        self.el.atcs.forEach(function (btn) {
          var l = btn.querySelector("[data-ptg-atc-label]");
          if (l) l.textContent = fill(self.s.uploading, { percent: pct });
        });
      };
      xhr.onload = function () {
        var data = {};
        try {
          data = JSON.parse(xhr.responseText);
        } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300 && !data.status) resolve(data);
        else reject(new Error(data.description || data.message || self.s.error));
      };
      xhr.onerror = function () {
        reject(new Error(PTG.strings.networkError || self.s.error));
      };
      xhr.send(fd);
    });
  };

  Customizer.prototype.submit = function (useNative) {
    var self = this;
    var fd = this.buildFormData(useNative);
    var hasFiles = useNative && !this.sendLater() && Object.keys(this.files).length > 0;
    var extras = this.checkedExtras();
    var cartApi = PTG.cart;
    var useDrawer = !!(cartApi && cartApi.enabled && document.getElementById("PtgCartDrawer"));
    // Ask Shopify for the freshly rendered drawer in the same response, so
    // the new item shows the moment the drawer opens (no second request)
    if (useDrawer && !extras.length) {
      fd.append("sections", cartApi.sectionId || "ptg-cart-drawer");
      fd.append("sections_url", window.location.pathname);
    }

    return this.postAdd(fd, hasFiles).then(function (line) {
      var rendered = false;
      if (useDrawer && line && line.sections) rendered = cartApi.renderSections(line.sections) === true;
      self.el.atcs.forEach(function (btn) {
        var l = btn.querySelector("[data-ptg-atc-label]");
        if (l) l.textContent = self.s.adding;
      });
      var parentTitle = line.product_title || self.cfg.productTitle;
      var after;
      if (extras.length) {
        var items = extras.map(function (x) {
          var props = { _bundle_id: self.bundleId, _parent: parentTitle };
          var msg = x.querySelector("[data-ptg-gift-message]");
          if (msg && msg.value.trim()) props["Gift message"] = msg.value.trim();
          return {
            id: Number(x.getAttribute("data-variant-id")),
            quantity: 1,
            properties: props,
          };
        });
        var addExtras = cartApi
          ? cartApi.addItems(items, { render: useDrawer })
          : PTG.fetchJSON((PTG.config.routes.cartAdd || "/cart/add") + ".js", {
              method: "POST",
              body: { items: items },
            });
        after = addExtras.then(function (res) {
          if (res && res.ptgRendered) rendered = true;
        });
        after = after.catch(function (err) {
          // Roll back the main line so the cart never holds half a bundle
          var changeUrl = (cartApi && cartApi.url.change) || (PTG.config.routes.cartChange || "/cart/change") + ".js";
          return PTG.fetchJSON(changeUrl, {
            method: "POST",
            body: { id: line.key, quantity: 0 },
          })
            .catch(function () {})
            .then(function () {
              if (cartApi) cartApi.refresh();
              var e = new Error(self.s.error);
              e.cause = err;
              throw e;
            });
        });
      } else {
        after = Promise.resolve();
      }

      return after.then(function () {
        self.clearSaved();
        self.fetchCartTotal();
        PTG.emit("ptg:cart:updated", {});
        return self.openCart(useDrawer, rendered);
      });
    });
  };

  Customizer.prototype.openCart = function (useDrawer, alreadyRendered) {
    var opener = this.lastOpener || this.el.atcMain;
    var cartApi = PTG.cart;
    if (useDrawer) {
      if (alreadyRendered) {
        cartApi.syncCount();
        cartApi.open(opener);
        return Promise.resolve();
      }
      return cartApi.refresh({ open: true, opener: opener });
    }
    // PTG drawer off: hand back to the theme's own drawer, or the cart page
    var themeDrawer = document.querySelector("cart-drawer");
    if (themeDrawer && typeof themeDrawer.renderContents === "function" && themeDrawer.dataset.cartType === "drawer") {
      return PTG.fetchSections(["cart-drawer", "cart-icon-bubble"])
        .then(function (sections) {
          themeDrawer.renderContents({ sections: sections });
          if (cartApi) cartApi.syncCount();
        })
        .catch(function () {
          window.location.href = PTG.config.routes.cart || "/cart";
        });
    }
    window.location.href = PTG.config.routes.cart || "/cart";
    return Promise.resolve();
  };

  /* ================================================================== */
  /* No-photo modal                                                       */
  /* ================================================================== */
  Customizer.prototype.openNoPhoto = function (opener) {
    var modal = document.getElementById("PtgNoPhoto-" + this.uid);
    if (!modal) {
      this.focusFirstMissing(true);
      return;
    }
    this.lastOpener = opener;
    PTG.dialog(modal).open(opener);
  };

  Customizer.prototype.focusFirstMissing = function (openPicker) {
    var box = this.missingPhotoBoxes()[0];
    if (!box) return;
    box.scrollIntoView({ block: "center", behavior: PTG.reducedMotion() ? "auto" : "smooth" });
    var input = box.querySelector("[data-ptg-file]");
    if (input) {
      input.focus({ preventScroll: true });
      if (openPicker) input.click();
    }
  };

  /* ================================================================== */
  /* Session storage                                                      */
  /* ================================================================== */
  Customizer.prototype.save = function () {
    try {
      var names = {};
      this.el.names.forEach(function (i) {
        if (i.value) names[i.getAttribute("data-ptg-name")] = i.value;
      });
      var extras = {};
      this.el.extras.forEach(function (x, n) {
        if (x.querySelector("[data-ptg-extra-input]").checked) extras[n] = 1;
      });
      var gift = this.root.querySelector("[data-ptg-gift-message]");
      sessionStorage.setItem(
        this.storageKey,
        JSON.stringify({
          sel: this.selection,
          later: this.sendLater(),
          names: names,
          extras: extras,
          gift: gift ? gift.value : "",
          hadPhotos: Object.keys(this.files).length > 0,
        })
      );
    } catch (e) {
      /* storage unavailable (private mode): ignore */
    }
  };

  Customizer.prototype.clearSaved = function () {
    try {
      sessionStorage.removeItem(this.storageKey);
    } catch (e) {}
  };

  Customizer.prototype.restore = function () {
    var data;
    try {
      data = JSON.parse(sessionStorage.getItem(this.storageKey) || "null");
    } catch (e) {
      data = null;
    }
    if (!data) return;
    // URL ?variant= wins over saved selection
    var hasVariantParam = /[?&]variant=\d+/.test(window.location.search);
    if (!hasVariantParam && Array.isArray(data.sel) && this.findVariant(data.sel)) {
      this.selection = data.sel.slice();
    }
    var self = this;
    if (data.names) {
      this.el.names.forEach(function (i) {
        var val = data.names[i.getAttribute("data-ptg-name")];
        if (val) {
          i.value = val;
          self.updateNameField(i);
        }
      });
    }
    if (data.extras) {
      this.el.extras.forEach(function (x, n) {
        x.querySelector("[data-ptg-extra-input]").checked = !!data.extras[n];
      });
    }
    var gift = this.root.querySelector("[data-ptg-gift-message]");
    if (gift && data.gift) {
      gift.value = data.gift;
      this.updateCounter(gift, gift.closest("[data-ptg-gift]").querySelector("[data-ptg-gift-count]"));
    }
    if (data.later && this.el.laterInput) {
      this.el.laterInput.checked = true;
      this.applySendLater();
    }
    if (data.hadPhotos && !data.later && this.el.restored) this.el.restored.hidden = false;
  };

  /* ================================================================== */
  /* Names & counters                                                     */
  /* ================================================================== */
  Customizer.prototype.updateCounter = function (input, el) {
    if (!el) return;
    var max = Number(input.getAttribute("maxlength")) || 0;
    el.textContent = fill(this.s.charsLeft, { count: Math.max(0, max - input.value.length) });
  };

  Customizer.prototype.updateNameField = function (input) {
    var wrap = input.closest("[data-ptg-name-wrap]");
    if (!wrap) return;
    var clear = wrap.querySelector("[data-ptg-name-clear]");
    if (clear) clear.hidden = !input.value;
    this.updateCounter(input, wrap.querySelector("[data-ptg-name-count]"));
  };

  /* ================================================================== */
  /* Events                                                               */
  /* ================================================================== */
  Customizer.prototype.bind = function () {
    var self = this;
    var root = this.root;

    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.matches("[data-ptg-option]")) {
        self.onOptionChange(Number(t.getAttribute("data-ptg-option")), t.value);
      } else if (t.matches("[data-ptg-file]")) {
        self.handleFile(t.closest("[data-ptg-upload]"), t.files && t.files[0]);
      } else if (t.matches("[data-ptg-send-later]")) {
        self.applySendLater();
        if (t.checked) self.showError("");
      } else if (t.matches("[data-ptg-extra-input]")) {
        self.updateExtras();
        self.updateBreakdown();
        self.updateSticky();
        self.updateDelivery();
        self.save();
        if (t.checked) {
          var gift = t.closest("[data-ptg-extra]").querySelector("[data-ptg-gift-message]");
          if (gift) gift.focus();
        }
      } else if (t.matches("[data-ptg-extras-all]")) {
        self.visibleExtras().forEach(function (x) {
          x.querySelector("[data-ptg-extra-input]").checked = t.checked;
        });
        self.updateExtras();
        self.updateBreakdown();
        self.updateSticky();
        self.updateDelivery();
        self.save();
      }
    });

    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.matches("[data-ptg-name]")) {
        self.updateNameField(t);
        self.updateChoices();
        self.save();
      } else if (t.matches("[data-ptg-gift-message]")) {
        self.updateCounter(t, t.closest("[data-ptg-gift]").querySelector("[data-ptg-gift-count]"));
        self.save();
      }
    });

    root.addEventListener("click", function (e) {
      var t = e.target;
      var atc = t.closest("[data-ptg-atc]");
      if (atc) {
        e.preventDefault();
        self.lastOpener = atc;
        self.onAddToCart(atc);
        return;
      }
      var camera = t.closest("[data-ptg-camera]");
      if (camera) {
        var camBox = camera.closest("[data-ptg-upload]");
        if (self.camera) self.camera.open(camBox, camera);
        else {
          var camInput = camBox.querySelector("[data-ptg-camera-input]");
          if (camInput) camInput.click();
        }
        return;
      }
      var drive = t.closest("[data-ptg-drive]");
      if (drive) {
        if (self.drive) self.drive.pick(drive.closest("[data-ptg-upload]"));
        return;
      }
      var change = t.closest("[data-ptg-file-change]");
      if (change) {
        var input = change.closest("[data-ptg-upload]").querySelector("[data-ptg-file]");
        if (input) input.click();
        return;
      }
      var remove = t.closest("[data-ptg-file-remove]");
      if (remove) {
        var box = remove.closest("[data-ptg-upload]");
        self.clearFile(box);
        var first = box.querySelector("[data-ptg-file]");
        if (first) first.focus();
        self.save();
        return;
      }
      var clear = t.closest("[data-ptg-name-clear]");
      if (clear) {
        var nameInput = clear.closest("[data-ptg-name-wrap]").querySelector("[data-ptg-name]");
        nameInput.value = "";
        self.updateNameField(nameInput);
        self.updateChoices();
        self.save();
        nameInput.focus();
      }
    });

    // Load Google's scripts before the click, so the sign-in popup isn't blocked
    if (this.drive) {
      var warmDrive = function (e) {
        if (e.target.closest && e.target.closest("[data-ptg-drive]")) self.drive.preload().catch(function () {});
      };
      root.addEventListener("pointerover", warmDrive);
      root.addEventListener("focusin", warmDrive);
      root.addEventListener("touchstart", warmDrive, { passive: true });
    }

    // Enter in the product form = add to cart (never a plain submit)
    if (this.el.form) {
      this.el.form.addEventListener("submit", function (e) {
        e.preventDefault();
        self.onAddToCart(self.el.atcMain);
      });
    }

    // Drag and drop
    this.el.uploads.forEach(function (box) {
      var drop = box.querySelector("[data-ptg-drop]");
      if (!drop) return;
      ["dragenter", "dragover"].forEach(function (ev) {
        drop.addEventListener(ev, function (e) {
          if (box.classList.contains("is-disabled")) return;
          e.preventDefault();
          drop.classList.add("is-dragover");
        });
      });
      ["dragleave", "dragend", "drop"].forEach(function (ev) {
        drop.addEventListener(ev, function () {
          drop.classList.remove("is-dragover");
        });
      });
      drop.addEventListener("drop", function (e) {
        if (box.classList.contains("is-disabled")) return;
        e.preventDefault();
        var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) self.handleFile(box, file);
      });
    });

    // No-photo modal buttons
    var modal = document.getElementById("PtgNoPhoto-" + this.uid);
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target.closest("[data-ptg-nophoto-upload]")) {
          PTG.dialog(modal).close({ restoreFocus: false });
          self.focusFirstMissing(true);
        } else if (e.target.closest("[data-ptg-nophoto-later]")) {
          PTG.dialog(modal).close({ restoreFocus: false });
          self.setSendLater(true);
          self.onAddToCart(self.lastOpener || self.el.atcMain);
        }
      });
    }

    document.addEventListener("ptg:cart:updated", function () {
      self.fetchCartTotal();
    });

    // Size guide: highlight the selected size
    var sizeGuide = document.getElementById("PtgSizeGuide-" + this.uid);
    if (sizeGuide) {
      sizeGuide.addEventListener("ptg:open", function () {
        var current = self.choiceText("size");
        sizeGuide.querySelectorAll("[data-ptg-size-value]").forEach(function (el) {
          el.classList.toggle("is-active", el.getAttribute("data-ptg-size-value") === current);
        });
      });
    }
  };

  /* ================================================================== */
  /* Gallery: swipe/scroll-snap, arrows, thumbs, variant switching, zoom  */
  /* ================================================================== */
  Customizer.prototype.initGallery = function () {
    var self = this;
    var gallery = this.root.querySelector("[data-ptg-gallery]");
    if (!gallery) return;
    var track = gallery.querySelector("[data-ptg-gallery-track]");
    var slides = Array.prototype.slice.call(gallery.querySelectorAll("[data-ptg-slide]"));
    var thumbs = Array.prototype.slice.call(gallery.querySelectorAll("[data-ptg-thumb]"));
    this.gallery = { track: track, slides: slides, thumbs: thumbs, index: 0 };

    function setActive(i) {
      self.gallery.index = i;
      slides.forEach(function (s, n) {
        s.classList.toggle("is-active", n === i);
        s.setAttribute("aria-hidden", n === i ? "false" : "true");
      });
      thumbs.forEach(function (t, n) {
        t.classList.toggle("is-active", n === i);
        if (n === i) t.setAttribute("aria-current", "true");
        else t.removeAttribute("aria-current");
      });
      var activeThumb = thumbs[i];
      if (activeThumb && activeThumb.parentElement && activeThumb.parentElement.parentElement) {
        var list = activeThumb.parentElement.parentElement;
        var left = activeThumb.parentElement.offsetLeft - list.clientWidth / 2 + activeThumb.clientWidth / 2;
        list.scrollTo({ left: left, behavior: PTG.reducedMotion() ? "auto" : "smooth" });
      }
    }
    this.goTo = function (i, instant) {
      if (!slides[i]) return;
      track.scrollTo({
        left: slides[i].offsetLeft,
        behavior: instant || PTG.reducedMotion() ? "auto" : "smooth",
      });
      setActive(i);
    };

    var initial = slides.findIndex(function (s) {
      return s.classList.contains("is-active");
    });
    if (initial > 0) {
      requestAnimationFrame(function () {
        self.goTo(initial, true);
      });
    }

    track.addEventListener(
      "scroll",
      PTG.debounce(function () {
        var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
        if (i !== self.gallery.index && slides[i]) setActive(i);
      }, 80),
      { passive: true }
    );
    var prev = gallery.querySelector("[data-ptg-gallery-prev]");
    var next = gallery.querySelector("[data-ptg-gallery-next]");
    if (prev) prev.addEventListener("click", function () { self.goTo((self.gallery.index - 1 + slides.length) % slides.length); });
    if (next) next.addEventListener("click", function () { self.goTo((self.gallery.index + 1) % slides.length); });
    thumbs.forEach(function (t, n) {
      t.addEventListener("click", function () { self.goTo(n); });
    });

    // Zoom
    var zoom = document.getElementById("PtgZoom-" + this.uid);
    if (!zoom) return;
    var stage = zoom.querySelector("[data-ptg-zoom-stage]");
    var zoomBtns = Array.prototype.slice.call(gallery.querySelectorAll("[data-ptg-zoom-open]"));
    var zIndex = 0;
    function showZoom(i) {
      zIndex = (i + zoomBtns.length) % zoomBtns.length;
      var src = zoomBtns[zIndex].getAttribute("data-zoom-src");
      stage.classList.remove("is-zoomed");
      stage.innerHTML = "";
      var img = new Image();
      img.alt = "";
      img.className = "ptg-zoom__img";
      img.src = src;
      stage.appendChild(img);
    }
    gallery.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-ptg-zoom-open]");
      if (!btn) return;
      showZoom(zoomBtns.indexOf(btn));
      PTG.dialog(zoom).open(btn);
    });
    stage.addEventListener("click", function (e) {
      var img = stage.querySelector("img");
      if (!img) return;
      var rect = img.getBoundingClientRect();
      var px = (e.clientX - rect.left) / rect.width;
      var py = (e.clientY - rect.top) / rect.height;
      var zoomed = stage.classList.toggle("is-zoomed");
      if (zoomed) {
        requestAnimationFrame(function () {
          stage.scrollLeft = px * stage.scrollWidth - stage.clientWidth / 2;
          stage.scrollTop = py * stage.scrollHeight - stage.clientHeight / 2;
        });
      }
    });
    var zp = zoom.querySelector("[data-ptg-zoom-prev]");
    var zn = zoom.querySelector("[data-ptg-zoom-next]");
    if (zoomBtns.length < 2) {
      if (zp) zp.hidden = true;
      if (zn) zn.hidden = true;
    }
    if (zp) zp.addEventListener("click", function () { showZoom(zIndex - 1); });
    if (zn) zn.addEventListener("click", function () { showZoom(zIndex + 1); });
    zoom.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") showZoom(zIndex - 1);
      if (e.key === "ArrowRight") showZoom(zIndex + 1);
    });
    zoom.addEventListener("ptg:close", function () {
      setTimeout(function () { stage.innerHTML = ""; }, 260);
    });
  };

  Customizer.prototype.goToMedia = function (mediaId) {
    if (!this.gallery || !this.goTo) return;
    var i = this.gallery.slides.findIndex(function (s) {
      return String(s.getAttribute("data-media-id")) === String(mediaId);
    });
    if (i > -1 && i !== this.gallery.index) this.goTo(i);
  };

  /* ================================================================== */
  /* Tabs (desktop tablist / mobile accordion)                            */
  /* ================================================================== */
  Customizer.prototype.initTabs = function () {
    var wrap = this.root.querySelector("[data-ptg-tabs]");
    if (!wrap) return;
    var tabs = Array.prototype.slice.call(wrap.querySelectorAll("[data-ptg-tab]"));
    var accs = Array.prototype.slice.call(wrap.querySelectorAll("[data-ptg-tab-acc]"));
    var panels = Array.prototype.slice.call(wrap.querySelectorAll("[data-ptg-tab-panel]"));
    if (!panels.length) {
      wrap.hidden = true;
      return;
    }
    var selected = 0;
    var open = panels.map(function (_, i) { return i === 0; });
    var mq = window.matchMedia("(min-width: 750px)");

    function apply() {
      var desktop = mq.matches;
      panels.forEach(function (p, i) {
        p.hidden = desktop ? i !== selected : !open[i];
      });
      tabs.forEach(function (t, i) {
        t.setAttribute("aria-selected", i === selected ? "true" : "false");
        t.tabIndex = i === selected ? 0 : -1;
      });
      accs.forEach(function (a, i) {
        a.setAttribute("aria-expanded", open[i] ? "true" : "false");
      });
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () {
        selected = i;
        apply();
      });
      t.addEventListener("keydown", function (e) {
        var n = null;
        if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
        if (e.key === "ArrowLeft") n = (i - 1 + tabs.length) % tabs.length;
        if (e.key === "Home") n = 0;
        if (e.key === "End") n = tabs.length - 1;
        if (n === null) return;
        e.preventDefault();
        selected = n;
        apply();
        tabs[n].focus();
      });
    });
    accs.forEach(function (a, i) {
      a.addEventListener("click", function () {
        open[i] = !open[i];
        apply();
      });
    });
    mq.addEventListener("change", apply);
    apply();
  };

  /* ================================================================== */
  /* Collapsible steps on mobile (setting)                                */
  /* ================================================================== */
  Customizer.prototype.initStepAccordion = function () {
    var steps = this.root.querySelector("[data-ptg-steps]");
    if (!steps || !steps.classList.contains("ptg-cz__steps--accordion")) return;
    steps.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-ptg-step-toggle]");
      if (!btn) return;
      var step = btn.closest(".ptg-step");
      var collapsed = step.classList.toggle("is-collapsed");
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    });
  };

  /* ================================================================== */
  /* Sticky add-to-cart bar                                               */
  /* ================================================================== */
  Customizer.prototype.initSticky = function () {
    var bar = this.el.sticky;
    var main = this.el.atcMain;
    if (!bar || !main || !("IntersectionObserver" in window)) return;
    var mainOut = false;
    var footerIn = false;
    var btn = bar.querySelector("[data-ptg-sticky-btn]");
    function apply() {
      var show = mainOut && !footerIn;
      bar.classList.toggle("is-visible", show);
      bar.setAttribute("aria-hidden", show ? "false" : "true");
      if (btn) btn.tabIndex = show ? 0 : -1;
      if (show) bar.removeAttribute("inert");
      else bar.setAttribute("inert", "");
    }
    new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        mainOut = !en.isIntersecting && en.boundingClientRect.top < 0;
      });
      apply();
    }).observe(main);
    var footer =
      document.querySelector(".ptg-footer") ||
      document.querySelector(".shopify-section-group-footer-group") ||
      document.querySelector("footer");
    if (footer) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          footerIn = en.isIntersecting;
        });
        apply();
      }).observe(footer);
    }
    apply();
  };

  /* ================================================================== */
  /* Boot                                                                 */
  /* ================================================================== */
  function boot(scope) {
    (scope || document).querySelectorAll("[data-ptg-customizer]").forEach(function (root) {
      if (root.__ptgCz) return;
      root.__ptgCz = new Customizer(root);
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { boot(); });
  } else {
    boot();
  }
  document.addEventListener("shopify:section:load", function (e) {
    boot(e.target);
  });

  PTG.Customizer = Customizer;
})();
