/*
 * Print to Gift: AJAX cart drawer + header count.
 *
 * When Theme settings → Print to Gift → "Use the Print to Gift cart drawer"
 * is ON, this file intercepts (capture phase, before the theme's own
 * handlers run):
 *   - clicks on the cart icon (.wt-cart__trigger, #cart-icon-bubble, [data-ptg-cart-open])
 *   - submits of any product form posting to /cart/add (incl. the theme's <product-form>)
 * and opens the ptg drawer instead of the theme drawer / notification.
 * No theme code is removed; turning the setting OFF restores the original
 * behaviour, and this file then only keeps the ptg header count in sync.
 *
 * Public API (window.PTG.cart):
 *   open(opener), close(), refresh({ open }), addItems(items|FormData),
 *   changeLine(key, qty), renderSections(sectionsJSON), updateCount(n)
 * Events listened to: "ptg:cart:refresh" (detail: { open: bool }),
 *   theme pubsub "cart-update", "cart-drawer:refresh".
 * Events emitted: "ptg:cart:updated" (detail: { cart }), "ptg:cart:added".
 */
(function () {
  "use strict";

  var PTG = window.PTG;
  if (!PTG || !PTG.fetchJSON) return;

  var config = PTG.config || {};
  var routes = config.routes || {};
  var SECTION_ID = "ptg-cart-drawer";
  var enabled = config.cartDrawer === true;
  var root = (routes.cart || "/cart").replace(/\/cart\/?$/, "/");
  var url = {
    add: (routes.cartAdd || root + "cart/add") + ".js",
    change: (routes.cartChange || root + "cart/change") + ".js",
    update: (routes.cartUpdate || root + "cart/update") + ".js",
    cart: (routes.cart || root + "cart") + ".js",
  };
  var isCartPage = config.template === "cart";

  /* ------------------------------------------------------------------ */
  /* Count badge (always active)                                         */
  /* ------------------------------------------------------------------ */
  function updateCount(count) {
    count = Number(count) || 0;
    document.querySelectorAll("[data-ptg-cart-count]").forEach(function (el) {
      el.textContent = count;
      el.hidden = count === 0;
    });
    updateThemeBubble(count);
  }

  /*
   * The theme's own header cart icon (Wonder: a#cart-icon-bubble with a
   * .wt-header__panel__counter span that only exists when the cart is not
   * empty). Only the number is touched, so a custom bag icon stays as is.
   */
  function updateThemeBubble(count) {
    document.querySelectorAll("#cart-icon-bubble, .wt-cart__trigger").forEach(function (link) {
      var counter = link.querySelector(".wt-header__panel__counter");
      if (count > 0) {
        if (!counter) {
          counter = document.createElement("span");
          counter.className = "wt-header__panel__counter";
          var label = link.querySelector(".wt-header__panel__label");
          link.insertBefore(counter, label || null);
        }
        counter.textContent = count;
      } else if (counter) {
        counter.remove();
      }
    });
  }

  /* Delivery protection is not counted as an item */
  function itemCount(cart) {
    return (cart.items || []).reduce(function (n, item) {
      return item.properties && item.properties._ptg_protection ? n - item.quantity : n;
    }, cart.item_count);
  }

  function syncCountFromServer() {
    return PTG.fetchJSON(url.cart)
      .then(function (cart) {
        updateCount(itemCount(cart));
        return cart;
      })
      .catch(function () {});
  }

  /* ------------------------------------------------------------------ */
  /* Drawer                                                               */
  /* ------------------------------------------------------------------ */
  var drawer = null;
  var dialog = null;
  var busy = false;

  function getDrawer() {
    if (!drawer || !document.contains(drawer)) {
      drawer = document.getElementById("PtgCartDrawer");
      dialog = drawer ? PTG.dialog(drawer) : null;
      if (drawer && !drawer.__ptgBound) bindDrawer(drawer);
    }
    return drawer;
  }

  function announce(msg) {
    var el = drawer && drawer.querySelector("[data-ptg-cart-live]");
    if (!el) return;
    el.textContent = "";
    setTimeout(function () {
      el.textContent = msg;
    }, 50);
  }

  function showError(msg) {
    var el = drawer && drawer.querySelector("[data-ptg-cart-error]");
    if (!el) return;
    el.textContent = msg || PTG.strings.error;
    el.hidden = !msg;
  }

  function setBusy(state, line) {
    busy = state;
    if (!drawer) return;
    drawer.classList.toggle("is-busy", state);
    drawer.setAttribute("aria-busy", state ? "true" : "false");
    if (line) line.classList.toggle("is-updating", state);
  }

  function updateFreeShipping() {
    if (!drawer) return;
    var box = drawer.querySelector("[data-ptg-fs]");
    if (!box) return;
    if (PTG.config.freeShippingAll) {
      box.classList.add("is-unlocked");
      return;
    }
    var threshold = PTG.freeShippingThresholdCents();
    if (!threshold) {
      box.hidden = true;
      return;
    }
    var total = Number(box.getAttribute("data-total")) || 0;
    var remaining = threshold - total;
    var text = box.querySelector("[data-ptg-fs-text]");
    var bar = box.querySelector("[data-ptg-fs-bar]");
    var pct = Math.max(0, Math.min(100, Math.floor((total / threshold) * 100)));
    box.classList.toggle("is-unlocked", remaining <= 0);
    if (bar) bar.style.width = pct + "%";
    if (text) {
      if (remaining <= 0) {
        text.textContent = PTG.strings.freeShippingUnlocked || "";
      } else {
        text.textContent = (PTG.strings.freeShippingAway || "").replace(
          "[amount]",
          PTG.formatMoney(remaining)
        );
      }
    }
  }

  /* Swap the drawer's inner content with freshly rendered HTML. */
  function renderSections(sections) {
    getDrawer();
    if (!drawer || !sections || !sections[SECTION_ID]) return false;
    var doc = PTG.parseHTML(sections[SECTION_ID]);
    var fresh = doc.querySelector("[data-ptg-cart-inner]");
    var current = drawer.querySelector("[data-ptg-cart-inner]");
    if (!fresh || !current) return false;

    var active = document.activeElement;
    var focusId =
      active && drawer.contains(active)
        ? active.getAttribute("data-ptg-focus-id")
        : null;
    var scroller = current.querySelector(".ptg-cart__body");
    var scrollTop = scroller ? scroller.scrollTop : 0;

    current.replaceWith(fresh);

    var newScroller = fresh.querySelector(".ptg-cart__body");
    if (newScroller) newScroller.scrollTop = scrollTop;
    if (focusId) {
      var target = fresh.querySelector('[data-ptg-focus-id="' + focusId + '"]');
      (target || drawer.querySelector(".ptg-dialog__panel")).focus({ preventScroll: true });
    } else if (active && drawer.contains(active) && !document.contains(active)) {
      drawer.querySelector(".ptg-dialog__panel").focus({ preventScroll: true });
    }

    updateCount(fresh.getAttribute("data-count"));
    updateFreeShipping();
    PTG.initScrollers(fresh);
    PTG.emit("ptg:cart:rendered", { root: fresh });
    return true;
  }

  function sectionsPayload(body) {
    body.sections = SECTION_ID;
    body.sections_url = window.location.pathname;
    return body;
  }

  function refresh(opts) {
    opts = opts || {};
    if (!enabled || !getDrawer()) return syncCountFromServer();
    return PTG.fetchSections([SECTION_ID])
      .then(function (sections) {
        renderSections(sections);
        if (opts.open) open(opts.opener);
      })
      .catch(function () {
        return syncCountFromServer();
      });
  }

  function open(opener) {
    if (!getDrawer()) {
      window.location.href = routes.cart || "/cart";
      return;
    }
    showError("");
    dialog.open(opener);
  }

  function close() {
    if (dialog) dialog.close();
  }

  function publishTheme(cart) {
    PTG.emit("ptg:cart:updated", { cart: cart });
    var events = themeEvents();
    if (typeof window.publish === "function" && events) {
      try {
        window.publish(events.cartUpdate, {
          source: "ptg-cart",
          cartData: cart,
        });
      } catch (e) {
        /* theme pubsub unavailable: ignore */
      }
    }
  }

  /*
   * Add items.
   * - FormData: posted as-is (supports file uploads / line item properties)
   * - Array of { id, quantity, properties }: posted as JSON { items: [...] }
   * Resolves with the add.js response (which includes .sections when the
   * drawer exists).
   */
  function addItems(payload, options) {
    options = options || {};
    var body;
    if (payload instanceof FormData) {
      body = payload;
      if (enabled && getDrawer() && options.render !== false) {
        body.append("sections", SECTION_ID);
        body.append("sections_url", window.location.pathname);
      }
    } else {
      body = { items: payload };
      if (enabled && getDrawer() && options.render !== false) sectionsPayload(body);
    }
    return PTG.fetchJSON(url.add, { method: "POST", body: body }).then(function (res) {
      var rendered = options.render !== false && res && res.sections ? renderSections(res.sections) : false;
      if (res && typeof res === "object") {
        try {
          Object.defineProperty(res, "ptgRendered", { value: rendered === true });
        } catch (e) {
          /* frozen response: ignore */
        }
      }
      PTG.emit("ptg:cart:added", { response: res });
      return res;
    });
  }

  /* Update by line key; parent lines also update their add-ons */
  function changeLine(key, qty) {
    getDrawer();
    if (!drawer || busy) return Promise.resolve();
    var line = drawer.querySelector('[data-ptg-line][data-key="' + cssEscape(key) + '"]');
    var updates = {};
    updates[key] = qty;
    if (line && line.hasAttribute("data-bundle")) {
      var bundle = line.getAttribute("data-bundle");
      drawer
        .querySelectorAll('[data-child-of="' + cssEscape(bundle) + '"]')
        .forEach(function (child) {
          updates[child.getAttribute("data-key")] = qty;
        });
    }
    setBusy(true, line);
    showError("");
    announce(PTG.strings.cartUpdating);
    return PTG.fetchJSON(url.update, {
      method: "POST",
      body: sectionsPayload({ updates: updates }),
    })
      .then(function (cart) {
        renderSections(cart.sections);
        announce(PTG.strings.cartUpdated);
        publishTheme(cart);
        return cart;
      })
      .catch(function (err) {
        var lineErr = line && line.querySelector("[data-ptg-line-error]");
        if (lineErr) {
          lineErr.textContent = err.message;
          lineErr.hidden = false;
        } else {
          showError(err.message);
        }
        // Reset the visible quantity to the real one
        var input = line && line.querySelector("[data-ptg-qty]");
        if (input) input.value = line.getAttribute("data-qty");
      })
      .finally(function () {
        setBusy(false, line);
      });
  }

  function cssEscape(str) {
    return window.CSS && CSS.escape ? CSS.escape(str) : String(str).replace(/["\\]/g, "\\$&");
  }

  /* ------------------------------------------------------------------ */
  /* Drawer event delegation                                              */
  /* ------------------------------------------------------------------ */
  function bindDrawer(el) {
    el.__ptgBound = true;

    el.addEventListener("click", function (e) {
      var minus = e.target.closest("[data-ptg-qty-minus]");
      var plus = e.target.closest("[data-ptg-qty-plus]");
      var remove = e.target.closest("[data-ptg-remove]");
      var xsell = e.target.closest("[data-ptg-xsell-add]");
      var line = e.target.closest("[data-ptg-line]");

      if ((minus || plus) && line) {
        var input = line.querySelector("[data-ptg-qty]");
        var step = Number(input && input.step) || 1;
        var qty = Number(line.getAttribute("data-qty")) || 0;
        var next = minus ? Math.max(0, qty - step) : qty + step;
        if (input && input.max && next > Number(input.max)) return;
        if (input) input.value = next;
        changeLine(line.getAttribute("data-key"), next);
      } else if (remove && line) {
        changeLine(line.getAttribute("data-key"), 0);
      } else if (xsell) {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        xsell.disabled = true;
        addItems([{ id: Number(xsell.getAttribute("data-ptg-xsell-add")), quantity: 1 }])
          .then(function (res) {
            announce(PTG.strings.added);
            return syncCountFromServer().then(function (cart) {
              publishTheme(cart || res);
            });
          })
          .catch(function (err) {
            showError(err.message);
            xsell.disabled = false;
          })
          .finally(function () {
            setBusy(false);
          });
      }
    });

    el.addEventListener("change", function (e) {
      var input = e.target.closest("[data-ptg-qty]");
      if (input) {
        var line = input.closest("[data-ptg-line]");
        var qty = Math.max(0, parseInt(input.value, 10) || 0);
        if (line && String(qty) !== line.getAttribute("data-qty")) {
          changeLine(line.getAttribute("data-key"), qty);
        }
        return;
      }
      var protection = e.target.closest("[data-ptg-protection]");
      if (protection) {
        if (busy) {
          protection.checked = !protection.checked;
          return;
        }
        if (protection.checked) {
          setBusy(true);
          addItems([
            {
              id: Number(protection.getAttribute("data-ptg-protection")),
              quantity: 1,
              properties: { _ptg_protection: "1" },
            },
          ])
            .then(function () {
              announce(PTG.strings.cartUpdated);
              return syncCountFromServer();
            })
            .catch(function (err) {
              protection.checked = false;
              showError(err.message);
            })
            .finally(function () {
              setBusy(false);
            });
        } else {
          var key = protection.getAttribute("data-line-key");
          if (key) changeLine(key, 0);
        }
      }
    });

    el.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.matches("[data-ptg-qty]")) {
        e.preventDefault();
        e.target.blur();
      }
    });

    var saveNote = PTG.debounce(function (value) {
      PTG.fetchJSON(url.update, { method: "POST", body: { note: value } }).catch(function (err) {
        showError(err.message);
      });
    }, 500);
    el.addEventListener("input", function (e) {
      if (e.target.matches("[data-ptg-note]")) saveNote(e.target.value);
    });

    updateFreeShipping();
  }

  /* ------------------------------------------------------------------ */
  /* Intercept theme cart icon + product forms (capture phase)            */
  /* ------------------------------------------------------------------ */
  var CART_TRIGGERS = "[data-ptg-cart-open], .wt-cart__trigger, #cart-icon-bubble";

  function onTriggerClick(e) {
    var trigger = e.target.closest(CART_TRIGGERS);
    if (!trigger) return;
    // Old drawer internals keep their own behaviour
    if (trigger.closest("cart-drawer")) return;
    if (isCartPage) return; // follow the link to the cart page
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    open(trigger);
  }

  function findErrorTarget(form) {
    var scope = form.closest("product-form") || form.parentElement;
    var wrapper = scope && scope.querySelector(".product-form__error-message-wrapper");
    if (wrapper) {
      return {
        show: function (msg) {
          var text = wrapper.querySelector(".product-form__error-message");
          if (text) text.textContent = msg;
          wrapper.hidden = !msg;
          wrapper.toggleAttribute("hidden", !msg);
        },
      };
    }
    var el = form.querySelector("[data-ptg-form-error]");
    if (!el) {
      el = document.createElement("p");
      el.className = "ptg-scope ptg-form-error";
      el.setAttribute("data-ptg-form-error", "");
      el.setAttribute("role", "alert");
      el.hidden = true;
      form.appendChild(el);
    }
    return {
      show: function (msg) {
        el.textContent = msg || "";
        el.hidden = !msg;
      },
    };
  }

  function closeThemeQuickBuy() {
    var container = document.querySelector(".wt__quick-buy__container--open");
    if (!container) return;
    var product = container.querySelector(".wt-product");
    if (product) product.remove();
    container.classList.remove("wt__quick-buy__container--open");
    var overlay = document.querySelector(".wt__quick-buy--page-overlay");
    if (overlay) overlay.classList.remove("wt__quick-buy--page-overlay--open");
    document.body.classList.remove("quick-buy-page-overlay");
    var loader = container.querySelector(".wt__quick-buy-loader");
    if (loader) loader.classList.remove("hidden");
  }

  function onFormSubmit(e) {
    var form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    var action = form.getAttribute("action") || "";
    if (!/\/cart\/add(\.js)?(\?|$)/.test(action)) return;
    // The ptg customizer and forms opting out handle themselves
    if (form.hasAttribute("data-ptg-native") || form.closest("[data-ptg-customizer]")) return;
    if (isCartPage) return;
    if (!getDrawer()) return;

    e.preventDefault();
    e.stopImmediatePropagation();

    var submitter = e.submitter || form.querySelector('[type="submit"]');
    if (submitter && submitter.getAttribute("aria-disabled") === "true") return;
    var errors = findErrorTarget(form);
    errors.show("");

    var spinner = submitter && submitter.querySelector(".loading-overlay__spinner");
    if (submitter) {
      submitter.setAttribute("aria-disabled", "true");
      submitter.classList.add("loading", "ptg-is-loading");
    }
    if (spinner) spinner.classList.remove("hidden");

    var data = new FormData(form);
    addItems(data)
      .then(function (res) {
        closeThemeQuickBuy();
        // Drawer HTML came back with the add response: open it right away
        if (res && res.ptgRendered) {
          open(submitter);
          syncCountFromServer().then(publishTheme);
          return;
        }
        // No sections in the response: fetch the drawer, then open it
        return refresh({ open: true, opener: submitter }).then(function () {
          return syncCountFromServer().then(publishTheme);
        });
      })
      .catch(function (err) {
        errors.show(err.message);
      })
      .finally(function () {
        if (submitter) {
          submitter.removeAttribute("aria-disabled");
          submitter.classList.remove("loading", "ptg-is-loading");
        }
        if (spinner) spinner.classList.add("hidden");
      });
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                 */
  /* ------------------------------------------------------------------ */
  if (enabled) {
    document.addEventListener("click", onTriggerClick, true);
    document.addEventListener("submit", onFormSubmit, true);
  }

  document.addEventListener("ptg:cart:refresh", function (e) {
    refresh({ open: !!(e.detail && e.detail.open) });
  });
  // The theme (or another app) changed the cart
  document.addEventListener("cart-drawer:refresh", function () {
    refresh();
  });

  /* constants.js declares PUB_SUB_EVENTS with const (not on window) */
  function themeEvents() {
    try {
      // eslint-disable-next-line no-undef
      return typeof PUB_SUB_EVENTS !== "undefined" ? PUB_SUB_EVENTS : null;
    } catch (e) {
      return null;
    }
  }

  var subscribed = false;
  function subscribeTheme() {
    var events = themeEvents();
    if (subscribed || typeof window.subscribe !== "function" || !events) return;
    subscribed = true;
    window.subscribe(events.cartUpdate, function (evt) {
      if (evt && evt.source === "ptg-cart") return;
      refresh();
    });
  }

  // Back/forward cache can show a stale cart
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) refresh();
  });

  function boot() {
    getDrawer();
    subscribeTheme();
  }
  // DOMContentLoaded fires after every deferred theme script (pubsub.js) ran
  if (document.readyState === "complete") {
    boot();
  } else {
    document.addEventListener("DOMContentLoaded", boot);
    window.addEventListener("load", boot);
  }

  document.addEventListener("shopify:section:load", function (e) {
    if (e.target.querySelector && e.target.querySelector("#PtgCartDrawer")) {
      drawer = null;
      getDrawer();
    }
  });

  PTG.cart = {
    open: open,
    close: close,
    refresh: refresh,
    addItems: addItems,
    changeLine: changeLine,
    renderSections: renderSections,
    updateCount: updateCount,
    syncCount: syncCountFromServer,
    url: url,
    sectionId: SECTION_ID,
    enabled: enabled,
  };
})();
