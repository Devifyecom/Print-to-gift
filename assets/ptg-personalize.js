/*
 * Print to Gift: photo personalisation inside Wonder's Main product section
 * (Default product template). Markup: snippets/ptg-personalize.liquid.
 *
 * Reuses the ptg-custom code: upload handling, quality checks, provider
 * uploads and send-later come from PTG.Customizer.prototype (ptg-customizer.js);
 * the photo editor, desktop camera and Google Drive from ptg-photo-studio.js.
 *
 * Nothing in Wonder is replaced. When its Add to cart form is submitted, this
 * script (listening first, on window) checks the photos, finishes uploads,
 * writes the photos, crops and names into the form as line item properties,
 * then submits the form again so Wonder's product-form.js (or the PTG cart
 * drawer) adds it to the cart exactly as before.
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

  function Personalize(root) {
    var cfgEl = root.querySelector("[data-ptg-config]");
    if (!cfgEl) return;
    try {
      this.cfg = JSON.parse(cfgEl.textContent);
    } catch (e) {
      return;
    }
    this.root = root;
    this.form = findForm(root);
    if (!this.form) {
      root.hidden = true;
      return;
    }
    var cfg = this.cfg;
    this.uid = cfg.sectionId;
    this.s = cfg.strings;
    this.variants = cfg.variants || [];
    this.pos = cfg.positions || {};
    this.files = {};
    this.busy = false;
    this.el = {
      uploads: root.querySelectorAll("[data-ptg-upload]"),
      names: root.querySelectorAll("[data-ptg-name]"),
      laterInput: root.querySelector("[data-ptg-send-later]"),
      atcError: root.querySelector("[data-ptg-atc-error]"),
    };

    // Dialogs live under <body>: a transformed or sticky product column
    // would otherwise trap position: fixed.
    // In the theme editor the section re-renders: drop dialogs moved out by
    // the previous render before moving this render's own.
    var uid = this.uid;
    ["PtgStudio-", "PtgCamera-", "PtgPhotoGuide-", "PtgNoPhoto-"].forEach(function (prefix) {
      var all = document.querySelectorAll('[id="' + prefix + uid + '"]');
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

    this.syncVariant(true);
    if (cfg.studio && cfg.studio.enabled && PTG.PhotoStudio) this.studio = new PTG.PhotoStudio(this);
    if (PTG.PhotoCamera) this.camera = new PTG.PhotoCamera(this);
    if (cfg.drive && PTG.PhotoDrive) this.drive = new PTG.PhotoDrive(this);
    this.bind();
    this.updateSubjects();
    this.updateChoices();
  }

  // Shared with the ptg-custom customizer
  [
    "idx",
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

  Personalize.prototype.updateYourPhoto = function () {
    if (this.studio) this.studio.sync();
  };

  /* ---------- variant (read from Wonder's form) ---------- */
  Personalize.prototype.syncVariant = function (initial) {
    var input = this.form.querySelector('[name="id"]');
    var id = input ? Number(input.value) : 0;
    var v =
      this.variants.filter(function (x) {
        return x.id === id;
      })[0] || this.variants[0];
    if (!v) return;
    var changed = !this.variant || this.variant.id !== v.id;
    this.variant = v;
    this.selection = v.options.slice();
    if (changed && !initial) {
      this.updateSubjects();
      if (this.studio) this.studio.refresh();
      this.updateChoices();
    }
  };

  Personalize.prototype.updateSubjects = function () {
    var count = this.subjectsCount();
    this.el.uploads.forEach(function (box) {
      box.hidden = Number(box.getAttribute("data-ptg-upload")) > count;
    });
    this.root.querySelectorAll("[data-ptg-name-wrap]").forEach(function (wrap) {
      wrap.hidden = Number(wrap.getAttribute("data-ptg-name-wrap")) > count;
    });
  };

  Personalize.prototype.updateChoices = function () {
    var count = this.subjectsCount();
    var self = this;
    var set = function (step, text) {
      var el = self.root.querySelector('[data-ptg-step="' + step + '"] [data-ptg-step-choice]');
      if (el) el.textContent = text ? "· " + text : "";
    };
    if (this.sendLater()) set("upload", this.s.sendLaterChoice);
    else {
      var added = 0;
      for (var i = 1; i <= count; i++) if (this.files[i]) added++;
      set("upload", added && count > 1 ? fill(this.s.photosChoice, { count: added, total: count }) : "");
    }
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
    this.busy = true;
    if (submitter) submitter.classList.add("loading", "ptg-is-loading");
    Promise.all(pending)
      .then(function () {
        return self.preparePreview(useNative);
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
        self.showError(err && /upload|network|config/.test(err.message) ? self.s.photoUploadError : self.s.error);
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
      this.el.names.forEach(function (input) {
        var n = Number(input.getAttribute("data-ptg-name"));
        var val = input.value.trim();
        if (n <= count && val) {
          add(nameProp + " " + n, val);
          any = true;
        }
      });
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
    document.addEventListener("change", function () {
      setTimeout(function () { self.syncVariant(); }, 0);
    });

    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.matches("[data-ptg-file]")) {
        self.handleFile(t.closest("[data-ptg-upload]"), t.files && t.files[0]);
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
        var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) self.handleFile(box, file);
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
    (scope || document).querySelectorAll("[data-ptg-personalize]").forEach(function (root) {
      if (root.__ptgPz) return;
      root.__ptgPz = new Personalize(root);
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
})();
