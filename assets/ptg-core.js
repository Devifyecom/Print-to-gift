/*
 * Print to Gift: shared core utilities (window.PTG).
 * Loaded deferred on every page before ptg-header.js / ptg-cart.js.
 * No dependencies. Does not touch any theme globals other than reading
 * window.Shopify (currency rate) when present.
 */
(function () {
  "use strict";

  var PTG = (window.PTG = window.PTG || {});
  PTG.config = PTG.config || {};
  PTG.strings = PTG.strings || {};

  /* ------------------------------------------------------------------ */
  /* Environment                                                         */
  /* ------------------------------------------------------------------ */
  var motionQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  PTG.reducedMotion = function () {
    return !!(motionQuery && motionQuery.matches);
  };
  PTG.isDesktop = function () {
    return window.matchMedia("(min-width: 990px)").matches;
  };

  /* ------------------------------------------------------------------ */
  /* Money (all maths in integer cents)                                  */
  /* ------------------------------------------------------------------ */
  function formatWithDelimiters(cents, precision, thousands, decimal) {
    thousands = thousands === undefined ? "," : thousands;
    decimal = decimal === undefined ? "." : decimal;
    if (isNaN(cents) || cents === null) return "0";
    var negative = cents < 0;
    var abs = Math.abs(Math.round(cents));
    var whole = Math.floor(abs / 100);
    var fraction = abs % 100;
    if (precision === 0) {
      whole = Math.round(abs / 100);
    }
    var wholeStr = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
    var out =
      precision === 0
        ? wholeStr
        : wholeStr + decimal + (fraction < 10 ? "0" : "") + fraction;
    return (negative ? "-" : "") + out;
  }

  PTG.formatMoney = function (cents, format) {
    if (typeof cents === "string") cents = parseInt(cents.replace(".", ""), 10);
    cents = Math.round(Number(cents) || 0);
    var fmt = format || PTG.config.moneyFormat || "${{amount}}";
    var placeholder = /\{\{\s*(\w+)\s*\}\}/;
    var match = fmt.match(placeholder);
    var value;
    switch (match ? match[1] : "amount") {
      case "amount_no_decimals":
        value = formatWithDelimiters(cents, 0);
        break;
      case "amount_with_comma_separator":
        value = formatWithDelimiters(cents, 2, ".", ",");
        break;
      case "amount_no_decimals_with_comma_separator":
        value = formatWithDelimiters(cents, 0, ".", ",");
        break;
      case "amount_with_apostrophe_separator":
        value = formatWithDelimiters(cents, 2, "'", ".");
        break;
      case "amount_no_decimals_with_space_separator":
        value = formatWithDelimiters(cents, 0, " ", "");
        break;
      case "amount_with_space_separator":
        value = formatWithDelimiters(cents, 2, " ", ",");
        break;
      case "amount_with_period_and_space_separator":
        value = formatWithDelimiters(cents, 2, " ", ".");
        break;
      default:
        value = formatWithDelimiters(cents, 2);
    }
    return fmt.replace(placeholder, value);
  };

  /* Free-shipping threshold converted to the customer's presentment currency */
  PTG.freeShippingThresholdCents = function () {
    var base = Number(PTG.config.freeShippingBaseCents) || 0;
    if (!base) return 0;
    var rate =
      window.Shopify && window.Shopify.currency && window.Shopify.currency.rate
        ? parseFloat(window.Shopify.currency.rate) || 1
        : 1;
    return Math.round(base * rate);
  };

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                        */
  /* ------------------------------------------------------------------ */
  PTG.debounce = function (fn, wait) {
    var t;
    return function () {
      var ctx = this;
      var args = arguments;
      clearTimeout(t);
      t = setTimeout(function () {
        fn.apply(ctx, args);
      }, wait);
    };
  };

  PTG.emit = function (name, detail, target) {
    (target || document).dispatchEvent(
      new CustomEvent(name, { bubbles: true, detail: detail || {} })
    );
  };

  PTG.escapeHTML = function (str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[c];
    });
  };

  PTG.uid = function () {
    return (
      Date.now().toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 8)
    );
  };

  /*
   * fetch wrapper for Shopify AJAX endpoints.
   * Resolves with parsed JSON; rejects with an Error whose .message is
   * Shopify's human-readable `description` when present.
   */
  PTG.fetchJSON = function (url, options) {
    options = options || {};
    var headers = options.headers || {};
    headers.Accept = "application/json";
    if (options.body && !(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      if (typeof options.body !== "string")
        options.body = JSON.stringify(options.body);
    }
    headers["X-Requested-With"] = "XMLHttpRequest";
    options.headers = headers;
    options.credentials = "same-origin";
    // Cart / section reads must never come from the browser cache
    if (!options.body && !options.cache) options.cache = "no-store";
    return fetch(url, options).then(
      function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (!res.ok || (data && data.status && data.status >= 400)) {
              var err = new Error(
                (data && (data.description || data.message)) ||
                  PTG.strings.error ||
                  "Error"
              );
              err.status = res.status || data.status;
              err.data = data;
              throw err;
            }
            return data;
          });
      },
      function () {
        var err = new Error(
          PTG.strings.networkError || PTG.strings.error || "Network error"
        );
        err.network = true;
        throw err;
      }
    );
  };

  /* Section Rendering API: resolves { sectionId: html } */
  PTG.fetchSections = function (ids, url) {
    var base = url || window.location.pathname;
    var sep = base.indexOf("?") === -1 ? "?" : "&";
    return PTG.fetchJSON(base + sep + "sections=" + ids.join(","));
  };

  PTG.parseHTML = function (html) {
    return new DOMParser().parseFromString(html || "", "text/html");
  };

  /* ------------------------------------------------------------------ */
  /* Scroll lock (ref-counted so stacked dialogs behave)                 */
  /* ------------------------------------------------------------------ */
  var lockCount = 0;
  PTG.lockScroll = function () {
    lockCount += 1;
    if (lockCount > 1) return;
    var scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.setProperty(
      "--ptg-scrollbar-width",
      scrollbar + "px"
    );
    document.documentElement.classList.add("ptg-scroll-locked");
  };
  PTG.unlockScroll = function () {
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount > 0) return;
    document.documentElement.classList.remove("ptg-scroll-locked");
    document.documentElement.style.removeProperty("--ptg-scrollbar-width");
  };

  /* ------------------------------------------------------------------ */
  /* Focus trap                                                           */
  /* ------------------------------------------------------------------ */
  var FOCUSABLE =
    'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, iframe, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

  PTG.focusable = function (container) {
    return Array.prototype.filter.call(
      container.querySelectorAll(FOCUSABLE),
      function (el) {
        if (el.closest("[hidden], [inert]")) return false;
        var style = window.getComputedStyle(el);
        return (
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          (el.offsetWidth > 0 ||
            el.offsetHeight > 0 ||
            el.getClientRects().length > 0)
        );
      }
    );
  };

  PTG.trapFocus = function (container) {
    function onKeydown(e) {
      if (e.key !== "Tab") return;
      var items = PTG.focusable(container);
      if (!items.length) {
        e.preventDefault();
        container.focus();
        return;
      }
      var first = items[0];
      var last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    container.addEventListener("keydown", onKeydown);
    return function release() {
      container.removeEventListener("keydown", onKeydown);
    };
  };

  /* ------------------------------------------------------------------ */
  /* Dialog controller: drawers + modals                                  */
  /*                                                                      */
  /* Markup contract:                                                     */
  /*   <div class="ptg-dialog" data-ptg-dialog hidden>                    */
  /*     <div class="ptg-dialog__overlay" data-ptg-close></div>           */
  /*     <div class="ptg-dialog__panel" role="dialog" aria-modal="true"   */
  /*          tabindex="-1"> … <button data-ptg-close> … </div>           */
  /*   </div>                                                             */
  /* ------------------------------------------------------------------ */
  var openStack = [];

  function Dialog(root, opts) {
    this.root = root;
    this.opts = opts || {};
    this.panel = root.querySelector(".ptg-dialog__panel") || root;
    this.isOpen = false;
    this.opener = null;
    this.release = null;
    var self = this;
    root.addEventListener("click", function (e) {
      var closer = e.target.closest("[data-ptg-close]");
      if (closer && root.contains(closer)) {
        e.preventDefault();
        self.close();
      }
    });
    root.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && self.isOpen && openStack[openStack.length - 1] === self) {
        e.stopPropagation();
        self.close();
      }
    });
    root.__ptgDialog = this;
  }

  Dialog.prototype.open = function (opener) {
    if (this.isOpen) return;
    var self = this;
    this.opener =
      opener ||
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    this.isOpen = true;
    openStack.push(this);
    this.root.hidden = false;
    this.root.removeAttribute("inert");
    // force reflow so the CSS transition runs
    void this.root.offsetWidth;
    this.root.classList.add("is-open");
    if (this.opener && this.opener.setAttribute && this.opener.hasAttribute("aria-expanded")) {
      this.opener.setAttribute("aria-expanded", "true");
    }
    PTG.lockScroll();
    this.release = PTG.trapFocus(this.panel);
    var target =
      this.panel.querySelector("[data-ptg-autofocus]") || this.panel;
    requestAnimationFrame(function () {
      target.focus({ preventScroll: true });
    });
    if (typeof this.opts.onOpen === "function") this.opts.onOpen(this);
    PTG.emit("ptg:dialog:open", { id: this.root.id }, this.root);
    self.root.dispatchEvent(new CustomEvent("ptg:open"));
  };

  Dialog.prototype.close = function (options) {
    if (!this.isOpen) return;
    var self = this;
    var restoreFocus = !(options && options.restoreFocus === false);
    this.isOpen = false;
    openStack = openStack.filter(function (d) {
      return d !== self;
    });
    this.root.classList.remove("is-open");
    if (this.release) this.release();
    PTG.unlockScroll();
    if (this.opener && this.opener.setAttribute && this.opener.hasAttribute("aria-expanded")) {
      this.opener.setAttribute("aria-expanded", "false");
    }
    var duration = PTG.reducedMotion() ? 0 : 240;
    setTimeout(function () {
      if (!self.isOpen) {
        self.root.hidden = true;
      }
    }, duration);
    if (restoreFocus && this.opener && document.contains(this.opener)) {
      var el = this.opener;
      requestAnimationFrame(function () {
        el.focus({ preventScroll: true });
      });
    }
    if (typeof this.opts.onClose === "function") this.opts.onClose(this);
    self.root.dispatchEvent(new CustomEvent("ptg:close"));
  };

  Dialog.prototype.toggle = function (opener) {
    if (this.isOpen) this.close();
    else this.open(opener);
  };

  PTG.Dialog = Dialog;
  PTG.dialog = function (root, opts) {
    if (!root) return null;
    return root.__ptgDialog || new Dialog(root, opts);
  };

  /* Generic openers: <button data-ptg-open="dialog-id"> */
  document.addEventListener("click", function (e) {
    var trigger = e.target.closest("[data-ptg-open]");
    if (!trigger) return;
    var target = document.getElementById(trigger.getAttribute("data-ptg-open"));
    if (!target) return;
    e.preventDefault();
    PTG.dialog(target).open(trigger);
  });

  /* Localization selects submit their form on change */
  document.addEventListener("change", function (e) {
    var select = e.target.closest("[data-ptg-autosubmit]");
    if (select && select.form) select.form.submit();
  });

  /* ------------------------------------------------------------------ */
  /* Horizontal scrollers with prev/next buttons                          */
  /* <div data-ptg-scroller> <div data-ptg-scroller-track>…</div>         */
  /*   <button data-ptg-scroller-prev> <button data-ptg-scroller-next>    */
  /* ------------------------------------------------------------------ */
  PTG.initScrollers = function (scope) {
    (scope || document)
      .querySelectorAll("[data-ptg-scroller]:not([data-ptg-ready])")
      .forEach(function (wrap) {
        wrap.setAttribute("data-ptg-ready", "");
        var track = wrap.querySelector("[data-ptg-scroller-track]");
        var prev = wrap.querySelector("[data-ptg-scroller-prev]");
        var next = wrap.querySelector("[data-ptg-scroller-next]");
        if (!track) return;
        function step() {
          var item = track.firstElementChild;
          return item ? item.getBoundingClientRect().width + 16 : track.clientWidth * 0.8;
        }
        function update() {
          var max = track.scrollWidth - track.clientWidth - 2;
          if (prev) prev.disabled = track.scrollLeft <= 2;
          if (next) next.disabled = track.scrollLeft >= max;
          wrap.classList.toggle("has-overflow", max > 2);
        }
        function go(dir) {
          var rtl = getComputedStyle(track).direction === "rtl" ? -1 : 1;
          track.scrollBy({
            left: dir * step() * rtl,
            behavior: PTG.reducedMotion() ? "auto" : "smooth",
          });
        }
        if (prev) prev.addEventListener("click", function () { go(-1); });
        if (next) next.addEventListener("click", function () { go(1); });
        track.addEventListener("scroll", PTG.debounce(update, 60), { passive: true });
        window.addEventListener("resize", PTG.debounce(update, 120));
        update();
      });
  };

  function boot() {
    PTG.initScrollers(document);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  document.addEventListener("shopify:section:load", function (e) {
    PTG.initScrollers(e.target);
  });
})();
