/*
 * Print to Gift: product personalisation inside Wonder's Main product section
 * (Default product template). Each part is its own block in the theme editor
 * (PTG: Option cards, Photo upload, Names, Personal card, Price summary) and
 * may be hidden, moved or removed: this controller works on the whole
 * section and uses whichever parts are there. Markup:
 * snippets/ptg-personalize.liquid (+ ptg-pz-*.liquid, ptg-card-note.liquid).
 *
 * Reuses the ptg-custom code: variant matching, option-card prices, price
 * summary, upload handling, quality checks, provider uploads and send-later
 * come from PTG.Customizer.prototype (ptg-customizer.js); the photo editor,
 * desktop camera and Google Drive from ptg-photo-studio.js.
 *
 * Nothing in Wonder is replaced:
 * - Option cards tick the matching radio in Wonder's own (hidden) variant
 *   picker, so the theme still updates price, gallery, stock and the URL.
 * - When Wonder's Add to cart form is submitted, this script (listening first,
 *   on window) checks the photos, finishes uploads, adds the personal card,
 *   writes photos, crops, names and card into the form as line item
 *   properties, then submits the form again so Wonder's product-form.js (or
 *   the PTG cart drawer) adds it to the cart exactly as before.
 */
(function () {
  "use strict";

  var PTG = window.PTG;
  if (!PTG || !PTG.Customizer) return;
  var C = PTG.Customizer.prototype;

  function fill(str, map) {
    return String(str || "").replace(/\[(\w+)\]/g, function (m, k) {
      return map[k] !== undefined ? map[k] : m;
    });
  }

  var PICKER = "variant-options, variant-selects, variant-radios";

  /* The Add to cart form of the same Shopify section as the block. Wonder's
     price block has its own installment form (also /cart/add), so the
     add-to-cart form is looked up first. */
  function findForm(root) {
    var scope = root.closest(".shopify-section") || document;
    var main = scope.querySelector('form[data-type="add-to-cart-form"][action*="/cart/add"]');
    if (main && main.querySelector('[name="id"]')) return main;
    var forms = scope.querySelectorAll('form[action*="/cart/add"]:not([id^="product-form-installment"])');
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (f.closest("[data-ptg-customizer], [data-ptg-personalize]")) continue;
      if (f.querySelector('[name="id"]')) return f;
    }
    return null;
  }

  /* Dialogs live under <body>: a transformed or sticky product column would
     otherwise trap position: fixed. In the theme editor the section
     re-renders: drop dialogs moved out by the previous render first. */
  function portal(root, ids) {
    ids.forEach(function (id) {
      var all = document.querySelectorAll('[id="' + id + '"]');
      var own = null;
      all.forEach(function (d) {
        if (root.contains(d)) own = d;
      });
      if (!own) return;
      all.forEach(function (d) {
        if (d !== own && d.parentNode === document.body) d.remove();
      });
      document.body.appendChild(own);
    });
  }

  /* ==================================================================== */
  /* Personal card ("Write something personal")                             */
  /* ==================================================================== */
  function CardNote(pz, el) {
    this.pz = pz;
    this.el = el;
    this.cfg = pz.cfg.card || {};
    this.variantId = Number(el.getAttribute("data-variant-id")) || 0;
    this.price = Number(el.getAttribute("data-price")) || 0;
    this.compare = Number(el.getAttribute("data-compare")) || 0;
    this.data = null;
    this.dialogEl = document.getElementById("PtgCard-" + pz.uid);
    if (!this.dialogEl) return;
    this.dialog = PTG.dialog(this.dialogEl);
    this.form = this.dialogEl.querySelector("[data-ptg-card-form]");
    this.confirm = this.dialogEl.querySelector("[data-ptg-card-confirm]");
    this.fields = {};
    var self = this;
    this.dialogEl.querySelectorAll("[data-ptg-card-field]").forEach(function (f) {
      self.fields[f.getAttribute("data-ptg-card-field")] = f;
    });
    this.bind();
  }

  CardNote.prototype.isPaid = function () {
    return !!(this.cfg.paid && this.variantId);
  };

  CardNote.prototype.values = function () {
    var f = this.fields;
    return {
      to: f.to ? f.to.value.trim() : "",
      message: f.message ? f.message.value.trim() : "",
      from: f.from ? f.from.value.trim() : "",
    };
  };

  CardNote.prototype.updateDialog = function () {
    var self = this;
    Object.keys(this.fields).forEach(function (k) {
      var f = self.fields[k];
      var count = self.dialogEl.querySelector('[data-ptg-card-count="' + k + '"]');
      if (count) count.textContent = f.value.length + " / " + (Number(f.getAttribute("maxlength")) || 0);
    });
    if (this.confirm) this.confirm.disabled = !this.values().message;
  };

  CardNote.prototype.open = function (opener) {
    var d = this.data || { to: "", message: "", from: "" };
    var f = this.fields;
    if (f.to) f.to.value = d.to;
    if (f.message) f.message.value = d.message;
    if (f.from) f.from.value = d.from;
    if (this.confirm) {
      this.confirm.textContent = this.confirm.getAttribute(this.data ? "data-label-save" : "data-label-add");
    }
    this.updateDialog();
    this.dialog.open(opener);
  };

  CardNote.prototype.render = function () {
    var d = this.data;
    var q = function (el, sel) {
      return el.querySelector(sel);
    };
    var summary = q(this.el, "[data-ptg-card-summary]");
    var add = q(this.el, "[data-ptg-card-add]");
    this.el.classList.toggle("is-added", !!d);
    summary.hidden = !d;
    add.hidden = !!d;
    if (d) {
      var s = this.pz.s;
      var to = q(this.el, "[data-ptg-card-summary-to]");
      var from = q(this.el, "[data-ptg-card-summary-from]");
      to.textContent = d.to ? fill(s.cardTo, { name: d.to }) : "";
      to.hidden = !d.to;
      q(this.el, "[data-ptg-card-summary-message]").textContent = d.message;
      from.textContent = d.from ? fill(s.cardFrom, { name: d.from }) : "";
      from.hidden = !d.from;
    }
    this.pz.updateBreakdown();
  };

  CardNote.prototype.bind = function () {
    var self = this;
    this.el.addEventListener("click", function (e) {
      var open = e.target.closest("[data-ptg-card-open]");
      if (open) {
        self.open(open);
        return;
      }
      if (e.target.closest("[data-ptg-card-remove]")) {
        self.data = null;
        self.render();
        var add = self.el.querySelector("[data-ptg-card-add]");
        if (add) add.focus();
      }
    });
    this.dialogEl.addEventListener("input", function () {
      self.updateDialog();
    });
    this.form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = self.values();
      if (!v.message) {
        if (self.fields.message) self.fields.message.focus();
        return;
      }
      self.data = v;
      self.dialog.close({ restoreFocus: false });
      self.render();
      var edit = self.el.querySelector("[data-ptg-card-summary] [data-ptg-card-open]");
      if (edit) edit.focus({ preventScroll: true });
    });
  };

  /* Paid card: its own cart line, linked to the personalised item */
  CardNote.prototype.addToCart = function (bundleId) {
    var d = this.data;
    var c = this.cfg;
    var props = { _bundle_id: bundleId, _parent: this.pz.cfg.productTitle };
    if (d.to) props[c.toProperty || "To"] = d.to;
    props[c.messageProperty || "Message"] = d.message;
    if (d.from) props[c.fromProperty || "From"] = d.from;
    var items = [{ id: this.variantId, quantity: 1, properties: props }];
    var req = PTG.cart && PTG.cart.addItems
      ? PTG.cart.addItems(items, { render: false })
      : PTG.fetchJSON((PTG.config.routes.cartAdd || "/cart/add") + ".js", { method: "POST", body: { items: items } });
    return req.catch(function (err) {
      var e = new Error("card");
      e.ptgCard = true;
      e.cause = err;
      throw e;
    });
  };

  /* ==================================================================== */
  /* Personalisation                                                        */
  /* ==================================================================== */
  /* root: the element holding the PTG blocks and Wonder's form (the
     section's top-level child) */
  function Personalize(root, cfgEl) {
    try {
      this.cfg = JSON.parse(cfgEl.textContent);
    } catch (e) {
      return;
    }
    this.root = root;
    var parts = root.querySelectorAll("[data-ptg-pz-part]");
    this.form = findForm(cfgEl);
    if (!this.form) {
      parts.forEach(function (p) {
        p.hidden = true;
      });
      return;
    }
    var cfg = this.cfg;
    cfg.values = cfg.values || {};
    this.readParts();
    this.uid = cfg.sectionId;
    this.s = cfg.strings;
    this.variants = cfg.variants || [];
    this.pos = cfg.positions || {};
    this.files = {};
    this.busy = false;
    this.cartTotal = 0;
    this.section = root.closest(".shopify-section") || document;
    this.el = {
      uploads: root.querySelectorAll("[data-ptg-upload]"),
      names: root.querySelectorAll("[data-ptg-name]"),
      laterInput: root.querySelector("[data-ptg-send-later]"),
      atcError: this.errorEl(),
      bd: root.querySelector("[data-ptg-breakdown]"),
      extras: [],
    };

    var uid = this.uid;
    portal(root, ["PtgStudio-", "PtgCamera-", "PtgPhotoGuide-", "PtgNoPhoto-", "PtgCard-"].map(function (p) {
      return p + uid;
    }));
    if (cfg.hidePicker) this.hidePicker();

    this.syncVariant(true);
    if (cfg.studio && cfg.studio.enabled && PTG.PhotoStudio) {
      this.studio = new PTG.PhotoStudio(this);
      var studio = this.studio;
      var setPhoto = studio.setPhoto;
      var pz = this;
      studio.setPhoto = function (index, img, box, opts) {
        if (pz.quiet && pz.quiet[index]) {
          delete pz.quiet[index];
          opts = Object.assign({}, opts, { silent: true });
        }
        return setPhoto.call(studio, index, img, box, opts);
      };
    }
    if (PTG.PhotoCamera) this.camera = new PTG.PhotoCamera(this);
    if (cfg.drive && PTG.PhotoDrive) this.drive = new PTG.PhotoDrive(this);
    var cardEl = root.querySelector("[data-ptg-card-note]");
    if (cardEl) this.card = new CardNote(this, cardEl);
    this.bind();
    this.render();
    if (this.el.bd && !PTG.config.freeShippingAll && PTG.freeShippingThresholdCents() > 0) this.fetchCartTotal();
  }

  // Shared with the ptg-custom customizer
  [
    "idx",
    "findVariant",
    "valuesFor",
    "matchValue",
    "variantWith",
    "applyFrameRules",
    "nearest",
    "isDigital",
    "isNoneFrame",
    "noneFrameValue",
    "isDigitalSelected",
    "updateOptionCards",
    "syncRadios",
    "updateBreakdown",
    "fetchCartTotal",
    "subjectsCount",
    "sendLater",
    "setSendLater",
    "applySendLater",
    "boxMsg",
    "handleFile",
    "photoMsg",
    "resetInputs",
    "clearFile",
    "sendToProvider",
    "uploadToProvider",
    "missingPhotoBoxes",
    "openNoPhoto",
    "focusFirstMissing",
    "updateCounter",
    "updateNameField",
  ].forEach(function (k) {
    Personalize.prototype[k] = C[k];
  });

  Personalize.prototype.save = function () {};

  /* Photos: the Subjects option sets how many when the product has one;
     otherwise the PTG: Upload block's "Number of photos". */
  Personalize.prototype.subjectsCount = function () {
    var up = this.root.querySelector('[data-ptg-pz-part="upload"][data-fixed-count]');
    if (!up || this.idx("subjects") >= 0) return C.subjectsCount.call(this);
    return Number(up.getAttribute("data-count")) || 1;
  };

  /* Names: the same, from the PTG: Names block's "Number of names" */
  Personalize.prototype.namesCount = function () {
    var nm = this.root.querySelector('[data-ptg-pz-part="names"][data-fixed-count]');
    if (!nm || this.idx("subjects") >= 0) return C.subjectsCount.call(this);
    return Number(nm.getAttribute("data-count")) || 1;
  };

  /* "Every photo is required" off: one photo is enough */
  Personalize.prototype.missingPhotoBoxes = function () {
    var missing = C.missingPhotoBoxes.call(this);
    var up = this.root.querySelector('[data-ptg-pz-part="upload"]');
    if (!missing.length || !up || !up.hasAttribute("data-one-required")) return missing;
    var count = this.subjectsCount();
    for (var i = 1; i <= count; i++) if (this.files[i]) return [];
    return missing.slice(0, 1);
  };

  /* Several photos picked or dropped at once: the first goes in this box,
     the rest fill the next empty boxes in order. Only the first opens the
     photo editor; the others are in its tabs. */
  Personalize.prototype.handleFiles = function (box, list) {
    var files = Array.prototype.slice.call(list || []);
    if (files.length < 2) return this.handleFile(box, files[0]);
    var count = this.subjectsCount();
    var start = Number(box.getAttribute("data-ptg-upload"));
    var targets = [box];
    for (var step = 1; step < count && targets.length < files.length; step++) {
      var i = ((start - 1 + step) % count) + 1;
      if (!this.files[i]) targets.push(this.root.querySelector('[data-ptg-upload="' + i + '"]'));
    }
    var self = this;
    this.quiet = this.quiet || {};
    targets.forEach(function (target, n) {
      if (!target) return;
      if (n > 0) self.quiet[Number(target.getAttribute("data-ptg-upload"))] = true;
      self.handleFile(target, files[n]);
    });
    var up = this.root.querySelector('[data-ptg-pz-part="upload"]');
    var note = up && up.querySelector("[data-ptg-extra-msg]");
    if (note) {
      note.textContent = files.length > targets.length ? up.getAttribute("data-extra-msg") || "" : "";
      note.hidden = !note.textContent;
    }
  };

  /* Each block's own choices, from its markup */
  Personalize.prototype.readParts = function () {
    var cfg = this.cfg;
    var part = function (name) {
      return this.root.querySelector('[data-ptg-pz-part="' + name + '"]');
    }.bind(this);
    var up = part("upload");
    cfg.upload.enabled = !!up;
    cfg.required = !!(up && up.hasAttribute("data-required"));
    cfg.studio.enabled = !!(up && up.hasAttribute("data-editor"));
    cfg.studio.autoOpen = !!(up && up.hasAttribute("data-auto-open"));
    cfg.strings.sendLaterChoice = (up && up.getAttribute("data-send-later-choice")) || "";
    cfg.names.enabled = !!part("names");
    var opts = part("options");
    cfg.options = !!opts;
    cfg.hidePicker = !!(opts && opts.hasAttribute("data-hide-picker"));
    var card = this.root.querySelector("[data-ptg-card-note]");
    cfg.card = card ? { paid: Number(card.getAttribute("data-variant-id")) > 0 } : null;
  };

  /* One error line, just above the theme's Add to cart button */
  Personalize.prototype.errorEl = function () {
    var el = this.root.querySelector("[data-ptg-atc-error]");
    if (el) return el;
    el = document.createElement("p");
    el.className = "ptg-scope ptg-pz__error";
    el.setAttribute("data-ptg-atc-error", "");
    el.setAttribute("role", "alert");
    el.hidden = true;
    var anchor = this.form.closest("product-form") || this.form;
    anchor.parentNode.insertBefore(el, anchor);
    return el;
  };

  Personalize.prototype.updateYourPhoto = function () {
    if (this.studio) this.studio.sync();
  };

  /* ---------- the theme's variant picker ---------- */
  Personalize.prototype.picker = function () {
    return this.section.querySelector(PICKER);
  };

  /* Hidden, not removed: it keeps updating price, gallery, stock and URL */
  Personalize.prototype.hidePicker = function () {
    var vo = this.picker();
    if (!vo) return;
    var wrap = vo.closest("[data-block-id]") || vo;
    if (!wrap.contains(this.root)) wrap.hidden = true;
  };

  Personalize.prototype.onOption = function (position, value) {
    var idx = position - 1;
    var sel = this.selection.slice();
    sel[idx] = value;
    if (!this.findVariant(sel)) sel = this.nearest(sel, idx);
    var v = this.findVariant(sel);
    if (!v) {
      this.syncRadios();
      return;
    }
    this.selectVariant(v);
  };

  /* Tick the theme's radios (or selects) so it runs its own variant change,
     then make sure the form's id follows even without a picker */
  Personalize.prototype.selectVariant = function (v) {
    var picker = this.picker();
    if (picker) {
      var last = null;
      var selects = picker.querySelectorAll("select");
      v.options.forEach(function (val, i) {
        var radios = picker.querySelectorAll('input[type="radio"][data-position="' + (i + 1) + '"]');
        if (!radios.length) {
          var fieldsets = picker.querySelectorAll("fieldset");
          if (fieldsets[i]) radios = fieldsets[i].querySelectorAll('input[type="radio"]');
        }
        Array.prototype.forEach.call(radios, function (r) {
          if (r.value === val && !r.checked) {
            r.checked = true;
            last = r;
          }
        });
        var select = selects[i];
        if (!radios.length && select && select.value !== val) {
          select.value = val;
          last = select;
        }
      });
      if (last) last.dispatchEvent(new Event("change", { bubbles: true }));
    }
    var input = this.form.querySelector('[name="id"]');
    if (input && String(input.value) !== String(v.id)) {
      input.value = v.id;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    this.syncVariant();
  };

  /* ---------- variant (read from Wonder's form) ---------- */
  Personalize.prototype.syncVariant = function (initial) {
    var input = this.form.querySelector('[name="id"]');
    var id = input ? Number(input.value) : 0;
    var v =
      this.variants.filter(function (x) {
        return x.id === id;
      })[0] || this.variant || this.variants[0];
    if (!v) return;
    var changed = !this.variant || this.variant.id !== v.id;
    this.variant = v;
    this.selection = v.options.slice();
    if (changed && !initial) {
      this.updateSubjects();
      if (this.studio) this.studio.refresh();
      this.render();
    }
  };

  Personalize.prototype.render = function () {
    if (this.cfg.options) {
      this.syncRadios();
      this.updateOptionCards();
    }
    this.updateSubjects();
    this.updateChoices();
    this.updateBreakdown();
  };

  Personalize.prototype.updateSubjects = function () {
    var count = this.subjectsCount();
    this.el.uploads.forEach(function (box) {
      box.hidden = Number(box.getAttribute("data-ptg-upload")) > count;
    });
    var names = this.namesCount();
    this.root.querySelectorAll("[data-ptg-name-wrap]").forEach(function (wrap) {
      wrap.hidden = Number(wrap.getAttribute("data-ptg-name-wrap")) > names;
    });
  };

  Personalize.prototype.updateChoices = function () {
    var count = this.subjectsCount();
    var self = this;
    var set = function (step, text) {
      var el = self.root.querySelector('[data-ptg-step="' + step + '"] [data-ptg-step-choice]');
      if (el) el.textContent = text ? "· " + text : "";
    };
    this.root.querySelectorAll('[data-ptg-step="generic"]').forEach(function (step) {
      var p = Number(step.getAttribute("data-option-position"));
      var el = step.querySelector("[data-ptg-step-choice]");
      if (el && self.selection) el.textContent = "· " + self.selection[p - 1];
    });
    if (this.sendLater()) set("upload", this.s.sendLaterChoice);
    else {
      var added = 0;
      for (var i = 1; i <= count; i++) if (this.files[i]) added++;
      set("upload", added && count > 1 ? fill(this.s.photosChoice, { count: added, total: count }) : "");
    }
  };

  /* ---------- price summary ---------- */
  Personalize.prototype.quantity = function () {
    var q = this.form.elements.namedItem("quantity");
    if (q && !q.value && q.length) q = q[0];
    var n = q ? parseInt(q.value, 10) : 1;
    return n > 0 ? n : 1;
  };

  Personalize.prototype.totals = function () {
    var v = this.variant;
    if (!v) return null;
    var qty = this.quantity();
    var price = v.price * qty;
    var was = (v.compare > v.price ? v.compare : v.price) * qty;
    var card = this.card;
    if (card && card.data && card.isPaid()) {
      price += card.price;
      was += card.compare > card.price ? card.compare : card.price;
    }
    return { price: price, was: was, save: Math.max(0, was - price) };
  };

  Personalize.prototype.showError = function (msg) {
    var el = this.el.atcError;
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
  };

  /* Preview image only when a print area has been set for this product:
     without it the photo isn't placed on the product image. */
  Personalize.prototype.preparePreview = function (useNative) {
    this.preview = null;
    if (!this.variant || !this.variant.area) return Promise.resolve();
    return C.preparePreview.call(this, useNative);
  };

  /* ---------- add to cart ---------- */
  Personalize.prototype.useNative = function () {
    var p = this.cfg.upload.provider;
    return p !== "cloudinary" && p !== "uploadcare";
  };

  Personalize.prototype.onSubmit = function (submitter) {
    var self = this;
    if (this.busy) return;
    this.showError("");
    if (this.cfg.required && this.missingPhotoBoxes().length) {
      this.openNoPhoto(submitter);
      return;
    }
    var useNative = this.useNative();
    var pending = [];
    if (!useNative && !this.sendLater()) {
      for (var i = 1; i <= this.subjectsCount(); i++) {
        var st = this.files[i];
        if (!st) continue;
        if (st.status === "uploading" && st.promise) pending.push(st.promise);
        else if (st.status === "error" || !st.url) {
          st.status = "uploading";
          st.promise = this.uploadToProvider(this.root.querySelector('[data-ptg-upload="' + i + '"]'), st);
          pending.push(st.promise);
        }
      }
    }
    var card = this.card && this.card.data && this.card.isPaid() ? this.card : null;
    this.bundleId = card ? "ptg-" + PTG.uid() : null;
    this.busy = true;
    if (submitter) submitter.classList.add("loading", "ptg-is-loading");
    Promise.all(pending)
      .then(function () {
        return self.preparePreview(useNative);
      })
      .then(function () {
        // The card goes in first: the theme may leave the page right after
        // adding the main item
        if (card) return card.addToCart(self.bundleId);
      })
      .then(function () {
        self.writeFields(useNative);
        if (submitter) submitter.classList.remove("loading", "ptg-is-loading");
        // Next task: while the first submit event is still being dispatched
        // (no uploads to wait for), browsers ignore a new requestSubmit().
        return new Promise(function (resolve) {
          setTimeout(function () {
            self.resubmit(submitter);
            resolve();
          }, 0);
        });
      })
      .catch(function (err) {
        if (err && err.ptgCard) self.showError(self.s.cardError);
        else self.showError(err && /upload|network|config/.test(err.message) ? self.s.photoUploadError : self.s.error);
      })
      .finally(function () {
        self.busy = false;
        if (submitter) submitter.classList.remove("loading", "ptg-is-loading");
      });
  };

  /* Properties go into Wonder's form, so its own add to cart sends them */
  Personalize.prototype.writeFields = function (useNative) {
    var form = this.form;
    var cfg = this.cfg;
    form.querySelectorAll("[data-ptg-pz-field]").forEach(function (el) {
      el.remove();
    });
    function add(name, value) {
      var input = document.createElement("input");
      input.type = "hidden";
      input.name = "properties[" + name + "]";
      input.value = value;
      input.setAttribute("data-ptg-pz-field", "");
      form.appendChild(input);
    }
    function addFile(name, file) {
      var dt = new DataTransfer();
      dt.items.add(file);
      var input = document.createElement("input");
      input.type = "file";
      input.name = "properties[" + name + "]";
      input.hidden = true;
      input.setAttribute("data-ptg-pz-field", "");
      input.files = dt.files;
      form.appendChild(input);
    }

    var count = this.subjectsCount();
    var photoProp = cfg.upload.photoProperty || "Photo";
    var any = false;
    if (this.sendLater()) {
      add(photoProp, cfg.upload.sendLaterValue || "Sending later");
      any = true;
    } else {
      for (var i = 1; i <= count; i++) {
        var st = this.files[i];
        if (!st) continue;
        any = true;
        if (useNative) addFile(photoProp + " " + i, st.file);
        else add(photoProp + " " + i, st.url);
      }
      if (this.studio) {
        this.studio.cropProperties(photoProp).forEach(function (kv) {
          add(kv[0], kv[1]);
        });
        var pv = this.preview;
        var key = "_" + String(cfg.studio.previewProperty || "Preview").replace(/^_+/, "");
        if (pv && pv.url) add(key, pv.url);
        else if (pv && pv.file && useNative) addFile(key, pv.file);
      }
    }
    if (cfg.names && cfg.names.enabled) {
      var nameProp = cfg.names.property || "Name";
      var nameCount = this.namesCount();
      this.el.names.forEach(function (input) {
        var n = Number(input.getAttribute("data-ptg-name"));
        var val = input.value.trim();
        if (n <= nameCount && val) {
          add(nameProp + " " + n, val);
          any = true;
        }
      });
    }
    var card = this.card;
    if (card && card.data) {
      var c = cfg.card || {};
      if (card.isPaid()) {
        if (this.bundleId) add("_bundle_id", this.bundleId);
      } else {
        // Free card: the words travel on the item itself
        if (card.data.to) add(c.freeToProperty || "Card to", card.data.to);
        add(c.freeMessageProperty || "Card message", card.data.message);
        if (card.data.from) add(c.freeFromProperty || "Card from", card.data.from);
      }
      any = true;
    }
    if (any) add("_ptg", "1");
  };

  /* Submit again; this time the window listener lets it through */
  Personalize.prototype.resubmit = function (submitter) {
    var form = this.form;
    this.passThrough = true;
    try {
      if (form.requestSubmit) form.requestSubmit(submitter && submitter.form === form ? submitter : undefined);
      else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    } finally {
      this.passThrough = false;
    }
  };

  /* ---------- events ---------- */
  Personalize.prototype.bind = function () {
    var self = this;
    var root = this.root;
    var form = this.form;

    // Runs before Wonder's product-form and the PTG cart drawer
    window.addEventListener(
      "submit",
      function (e) {
        if (e.target !== form || self.passThrough) return;
        var submitter = e.submitter || form.querySelector('[type="submit"]');
        if (submitter && submitter.getAttribute("aria-disabled") === "true") return;
        e.preventDefault();
        e.stopImmediatePropagation();
        self.onSubmit(submitter);
      },
      true
    );

    // Wonder writes the chosen variant into the form's id input
    form.addEventListener("change", function (e) {
      if (e.target && e.target.name === "id") self.syncVariant();
    });
    // Quantity (the theme's input may sit outside the form, linked by form=)
    var onQty = function (e) {
      var t = e.target;
      if (t && t.name === "quantity" && (t.form === form || form.contains(t))) self.updateBreakdown();
    };
    this.section.addEventListener("change", onQty);
    this.section.addEventListener("input", onQty);

    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.matches("[data-ptg-option]")) {
        self.onOption(Number(t.getAttribute("data-ptg-option")), t.value);
      } else if (t.matches("[data-ptg-file]")) {
        self.handleFiles(t.closest("[data-ptg-upload]"), t.files);
      } else if (t.matches("[data-ptg-send-later]")) {
        self.applySendLater();
        if (t.checked) self.showError("");
      }
    });

    root.addEventListener("input", function (e) {
      if (e.target.matches("[data-ptg-name]")) self.updateNameField(e.target);
    });

    root.addEventListener("click", function (e) {
      var t = e.target;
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
        return;
      }
      var clear = t.closest("[data-ptg-name-clear]");
      if (clear) {
        var nameInput = clear.closest("[data-ptg-name-wrap]").querySelector("[data-ptg-name]");
        nameInput.value = "";
        self.updateNameField(nameInput);
        nameInput.focus();
      }
    });

    if (this.drive) {
      var warm = function (e) {
        if (e.target.closest && e.target.closest("[data-ptg-drive]")) self.drive.preload().catch(function () {});
      };
      root.addEventListener("pointerover", warm);
      root.addEventListener("focusin", warm);
      root.addEventListener("touchstart", warm, { passive: true });
    }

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
        var dropped = e.dataTransfer && e.dataTransfer.files;
        if (dropped && dropped.length) self.handleFiles(box, box.querySelector("[data-ptg-file][multiple]") ? dropped : [dropped[0]]);
      });
    });

    var modal = document.getElementById("PtgNoPhoto-" + this.uid);
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target.closest("[data-ptg-nophoto-upload]")) {
          PTG.dialog(modal).close({ restoreFocus: false });
          self.focusFirstMissing(true);
        } else if (e.target.closest("[data-ptg-nophoto-later]")) {
          PTG.dialog(modal).close({ restoreFocus: false });
          self.setSendLater(true);
          self.onSubmit(self.lastOpener || form.querySelector('[type="submit"]'));
        }
      });
    }
  };

  function boot(scope) {
    (scope || document).querySelectorAll("[data-ptg-pz-config]").forEach(function (cfgEl) {
      // Marked on the config, which is new after every theme editor re-render
      if (cfgEl.__ptgPz) return;
      // Root: the section's top-level child, replaced on every re-render, so
      // a previous instance's listeners go with the old markup
      var section = cfgEl.closest(".shopify-section");
      var root = cfgEl;
      while (root.parentElement && root.parentElement !== section) root = root.parentElement;
      if (!section) root = cfgEl.parentNode;
      cfgEl.__ptgPz = root.__ptgPz = new Personalize(root, cfgEl);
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

  PTG.Personalize = Personalize;
  PTG.CardNote = CardNote;
})();
