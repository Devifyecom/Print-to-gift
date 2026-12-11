/* Print to Gift: product page extras for the main-product blocks
   "PTG: Personalisation field", "PTG: Personalisation preview",
   "PTG: Delivery estimate" and "PTG: Order cut-off dates".
   Loaded before ptg-personalize.js (snippets/ptg-head.liquid) so required
   fields are checked before anything is added to the cart. */
(function () {
  "use strict";
  var PTG = (window.PTG = window.PTG || {});
  if (PTG.productExtras) return;

  var FONTS = {
    script: '"Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive',
    heading: "var(--ptg-font-heading)",
    body: "var(--ptg-font-body)"
  };

  function fieldInputs(field) {
    return field.querySelectorAll("input, select");
  }

  function fieldValue(field) {
    if (field.dataset.type === "swatch") {
      var c = field.querySelector("input:checked");
      return c ? c.value : "";
    }
    var el = field.querySelector("input, select");
    return el ? el.value : "";
  }

  function fieldForm(field) {
    var el = field.querySelector("[form]");
    return el ? document.getElementById(el.getAttribute("form")) : null;
  }

  function setError(field, on) {
    var err = field.querySelector("[data-ptg-field-error]");
    if (err) err.hidden = !on;
    field.classList.toggle("is-invalid", on);
    fieldInputs(field).forEach(function (el) {
      if (on) el.setAttribute("aria-invalid", "true");
      else el.removeAttribute("aria-invalid");
    });
  }

  /* Checks the required fields that belong to form; returns true when all are filled */
  function validate(form) {
    var first = null;
    document.querySelectorAll("[data-ptg-field][data-required]").forEach(function (field) {
      if (fieldForm(field) !== form) return;
      var empty = fieldValue(field) === "";
      setError(field, empty);
      if (empty && !first) first = field;
    });
    if (first) {
      first.scrollIntoView({ behavior: "smooth", block: "center" });
      var target = first.querySelector("input:not([type=radio]), select") || first.querySelector("input");
      if (target) target.focus({ preventScroll: true });
      return false;
    }
    return true;
  }

  function initField(field) {
    if (field.__ptgField) return;
    field.__ptgField = true;
    var count = field.querySelector("[data-ptg-field-count]");
    var chosen = field.querySelector("[data-ptg-field-chosen]");
    var update = function () {
      var input = field.querySelector("input[type=text]");
      if (count && input) count.textContent = input.value.length + "/" + input.maxLength;
      if (chosen) chosen.textContent = fieldValue(field);
      field.classList.toggle("has-value", fieldValue(field) !== "");
      if (fieldValue(field) !== "") setError(field, false);
    };
    field.addEventListener("input", update);
    field.addEventListener("change", update);
    update();
  }

  /* ---------------- Preview ---------------- */

  function initPreview(wrap) {
    if (wrap.__ptgPreview) return;
    var btn = wrap.querySelector("[data-ptg-preview-open]");
    var dlgEl = wrap.querySelector("[data-ptg-preview-dialog]") || document.getElementById(btn && btn.getAttribute("aria-controls"));
    var dataEl = wrap.querySelector("[data-ptg-preview-images]");
    if (!btn || !dlgEl || !dataEl || !PTG.Dialog) return;
    wrap.__ptgPreview = true;
    var images = {};
    try {
      images = JSON.parse(dataEl.textContent);
    } catch (e) {
      images = {};
    }
    // Out of the product column (it is transformed, which breaks position: fixed)
    var old = document.getElementById(dlgEl.id);
    if (old && old !== dlgEl && old.parentNode === document.body) old.remove();
    document.body.appendChild(dlgEl);
    var dialog = new PTG.Dialog(dlgEl);
    var section = wrap.closest(".shopify-section") || document;
    var form = section.querySelector('form[data-type="add-to-cart-form"]');

    btn.addEventListener("click", function () {
      render(dlgEl, section, form, images);
      dialog.open(btn);
    });
  }

  function render(dlgEl, section, form, images) {
    var stage = dlgEl.querySelector("[data-ptg-preview-stage]");
    var img = dlgEl.querySelector("[data-ptg-preview-img]");
    var tint = dlgEl.querySelector("[data-ptg-preview-tint]");
    var list = dlgEl.querySelector("[data-ptg-preview-list]");
    var idInput = form && form.querySelector('[name="id"]');
    var src = (idInput && images.variants && images.variants[idInput.value]) || images.fallback;
    if (src) img.src = src;
    img.hidden = !src;

    stage.querySelectorAll(".ptg-preview__text").forEach(function (el) {
      el.remove();
    });
    tint.hidden = true;
    list.textContent = "";

    section.querySelectorAll("[data-ptg-field]").forEach(function (field) {
      var value = fieldValue(field);
      if (value !== "" && value.trim() !== "") {
        var li = document.createElement("li");
        var b = document.createElement("span");
        b.textContent = field.dataset.label + ": ";
        var v = document.createElement("strong");
        v.textContent = value;
        li.appendChild(b);
        li.appendChild(v);
        list.appendChild(li);
      }
      if (field.dataset.preview === "text" && value.trim() !== "") {
        var t = document.createElement("span");
        t.className = "ptg-preview__text";
        t.textContent = value;
        t.style.left = (field.dataset.x || 50) + "%";
        t.style.top = (field.dataset.y || 50) + "%";
        t.style.setProperty("--ptg-preview-size", field.dataset.size || 8);
        t.style.color = field.dataset.color || "#1a1e3a";
        t.style.fontFamily = FONTS[field.dataset.font] || FONTS.script;
        stage.appendChild(t);
      }
      if (field.dataset.preview === "tint" && tint.hidden) {
        var c = field.querySelector("input:checked");
        if (c && c.dataset.color) {
          tint.style.backgroundColor = c.dataset.color;
          tint.hidden = false;
        }
      }
    });
    list.hidden = !list.children.length;
  }

  /* ---------------- Delivery estimate ---------------- */

  function addDays(date, n, skipWeekends) {
    var d = new Date(date.getTime());
    var left = n;
    if (skipWeekends) {
      while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    }
    while (left > 0) {
      d.setDate(d.getDate() + 1);
      if (skipWeekends && (d.getDay() === 0 || d.getDay() === 6)) continue;
      left--;
    }
    return d;
  }

  function flag(iso) {
    if (!/^[A-Z]{2}$/.test(iso || "")) return "";
    return String.fromCodePoint(0x1f1e6 + iso.charCodeAt(0) - 65, 0x1f1e6 + iso.charCodeAt(1) - 65);
  }

  function initDelivery(el) {
    if (el.__ptgDelivery) return;
    el.__ptgDelivery = true;
    var skip = el.dataset.skipWeekends === "true";
    var production = parseInt(el.dataset.production, 10) || 0;
    var lang = document.documentElement.lang || undefined;
    var fmtDay, fmtMonthDay;
    try {
      fmtDay = new Intl.DateTimeFormat(lang, { day: "numeric" });
      fmtMonthDay = new Intl.DateTimeFormat(lang, { month: "short", day: "numeric" });
    } catch (e) {
      fmtDay = new Intl.DateTimeFormat(undefined, { day: "numeric" });
      fmtMonthDay = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
    }
    var today = new Date();
    today.setHours(12, 0, 0, 0);
    var ready = addDays(today, production, skip);

    var country = el.querySelector("[data-iso]");
    if (country && !country.__ptgFlag) {
      var f = flag(country.dataset.iso);
      if (f) country.textContent = f + " " + country.textContent;
      country.__ptgFlag = true;
    }

    el.querySelectorAll("[data-min]").forEach(function (item) {
      var min = parseInt(item.dataset.min, 10) || 0;
      var max = Math.max(parseInt(item.dataset.max, 10) || 0, min);
      var a = addDays(ready, min, skip);
      var b = addDays(ready, max, skip);
      var text = fmtMonthDay.format(a);
      if (b.getTime() !== a.getTime()) {
        text += " – " + (a.getMonth() === b.getMonth() ? fmtDay.format(b) : fmtMonthDay.format(b));
      }
      item.querySelector("[data-ptg-delivery-dates]").textContent = text;
    });
  }

  /* ---------------- Cut-off box ---------------- */

  function parseDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0) : null;
  }

  /* Latest order day whose slowest arrival (production + max transit) is on or before target */
  function lastOrderDay(target, production, max, skip) {
    var d = new Date(target.getTime());
    for (var i = 0; i < 200; i++) {
      if (addDays(addDays(d, production, skip), max, skip) <= target) return d;
      d.setDate(d.getDate() - 1);
    }
    return null;
  }

  function fillCutoff(el) {
    var list = el.querySelector("[data-ptg-cutoff-auto]");
    var target = parseDay(el.dataset.arriveBy);
    var section = el.closest(".shopify-section") || document;
    var delivery = section.querySelector("[data-ptg-delivery]") || document.querySelector("[data-ptg-delivery]");
    list.textContent = "";
    if (!target || !delivery) return 0;
    var skip = delivery.dataset.skipWeekends === "true";
    var production = parseInt(delivery.dataset.production, 10) || 0;
    var today = new Date();
    today.setHours(12, 0, 0, 0);
    var fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { month: "short", day: "numeric" });
    delivery.querySelectorAll("[data-min]").forEach(function (item) {
      var max = Math.max(parseInt(item.dataset.max, 10) || 0, parseInt(item.dataset.min, 10) || 0);
      var day = lastOrderDay(target, production, max, skip);
      if (!day || day < today) return;
      var name = item.querySelector(".ptg-delivery__name");
      var li = document.createElement("li");
      li.className = "ptg-cutoff__row";
      var label = document.createElement("span");
      label.textContent = (name ? name.textContent.replace(/,\s*$/, "") : "") + ", " + el.dataset.orderBy + ":";
      var when = document.createElement("strong");
      when.textContent = fmt.format(day);
      li.appendChild(label);
      li.appendChild(document.createTextNode(" "));
      li.appendChild(when);
      list.appendChild(li);
    });
    return list.children.length;
  }

  function initCutoff(el) {
    var design = window.Shopify && window.Shopify.designMode;
    if (el.querySelector("[data-ptg-cutoff-auto]") && !fillCutoff(el) && !design) {
      el.hidden = true;
      return;
    }
    var end = parseDay(el.dataset.hideAfter);
    if (!end || design) return;
    end.setHours(23, 59, 59);
    if (new Date() > end) el.hidden = true;
  }

  /* ---------------- Boot ---------------- */

  function init(root) {
    root = root || document;
    root.querySelectorAll("[data-ptg-field]").forEach(initField);
    root.querySelectorAll("[data-ptg-preview]").forEach(initPreview);
    root.querySelectorAll("[data-ptg-delivery]").forEach(initDelivery);
    // After the delivery estimate: calculated cut-offs read its methods
    document.querySelectorAll("[data-ptg-cutoff]").forEach(initCutoff);
  }

  // Capture on window: runs before Wonder's product-form, the PTG cart
  // drawer and PTG personalisation (registered later), and stops them all
  // while a required field is empty.
  window.addEventListener(
    "submit",
    function (e) {
      var form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      // getAttribute: the product form has an input named "id", which shadows form.id
      var formId = form.getAttribute("id");
      if (!formId || !document.querySelector('[data-ptg-field][data-required] [form="' + CSS.escape(formId) + '"]')) return;
      if (!validate(form)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

  PTG.productExtras = { init: init, validate: validate };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      init();
    });
  } else {
    init();
  }
  document.addEventListener("shopify:section:load", function (e) {
    init(e.target);
  });
})();
