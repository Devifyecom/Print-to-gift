/* Redesign cart: reward bar, drawer add-on cards and the automatic free gift.
   Works on top of ptg-cart.js (which owns the drawer and /cart requests). */
(function () {
  "use strict";
  if (window.ErCart) return;
  window.ErCart = true;

  var PTG = window.PTG || {};

  function config() {
    try {
      return JSON.parse(document.getElementById("ErCartConfig").textContent);
    } catch (e) {
      return [];
    }
  }
  function rate() {
    return parseFloat((window.Shopify && window.Shopify.currency && window.Shopify.currency.rate) || 1) || 1;
  }
  function money(cents) {
    return PTG.formatMoney ? PTG.formatMoney(cents) : (cents / 100).toFixed(2);
  }
  function url(name, fallback) {
    return (PTG.cart && PTG.cart.url && PTG.cart.url[name]) || fallback;
  }

  /* "[amount] to go for [reward]" with the two values in their own elements */
  function fill(el, template, values) {
    el.textContent = "";
    String(template || "")
      .split(/(\[amount\]|\[reward\])/)
      .forEach(function (part) {
        if (part === "[amount]" || part === "[reward]") {
          var node = document.createElement("strong");
          node.className = part === "[amount]" ? "er-pill" : "er-rewardname";
          node.textContent = values[part];
          el.appendChild(node);
        } else if (part) el.appendChild(document.createTextNode(part));
      });
  }

  /* ---------------- Reward bar + upsell text ---------------- */
  function paint() {
    var r = rate();
    var total = 0;
    var steps = [];
    document.querySelectorAll("[data-er-rewards]").forEach(function (box) {
      total = Number(box.getAttribute("data-total")) || 0;
      steps = [].map.call(box.querySelectorAll("[data-er-step]"), function (li) {
        return { el: li, at: Math.round(li.getAttribute("data-er-step") * r), label: li.getAttribute("data-label") };
      });
      box.querySelectorAll("[data-er-money]").forEach(function (el) {
        el.textContent = money(Math.round(el.getAttribute("data-er-money") * r));
      });

      /* each level takes an equal share of the bar */
      var previous = 0;
      var done = 0;
      var next = null;
      steps.forEach(function (s) {
        var reached = total >= s.at;
        s.el.classList.toggle("is-reached", reached);
        if (reached) done += 1;
        else if (!next) {
          next = s;
          done += Math.max(0, total - previous) / Math.max(1, s.at - previous);
        }
        previous = s.at;
      });
      var bar = box.querySelector("[data-er-rewards-bar]");
      if (bar) bar.style.width = Math.min(100, (done / steps.length) * 100) + "%";

      var text = box.querySelector("[data-er-rewards-text]");
      if (!text) return;
      if (next) fill(text, box.getAttribute("data-text"), { "[amount]": money(next.at - total), "[reward]": next.label });
      else text.textContent = box.getAttribute("data-done") || "";
    });

    document.querySelectorAll("[data-er-upsell-text]").forEach(function (el) {
      var next = steps.filter(function (s) {
        return s.at > total;
      })[0];
      el.hidden = !next;
      if (!next) return;
      var price = Math.round(Number(el.getAttribute("data-price")) || 0);
      var tpl = el.getAttribute(total + price >= next.at ? "data-unlock" : "data-text");
      fill(el, tpl, { "[amount]": money(next.at - total), "[reward]": next.label });
    });
  }

  /* ---------------- Keep typed text across drawer re-renders ---------------- */
  var kept = {};
  function count(field) {
    var box = field.parentElement;
    var out = box && box.querySelector("[data-er-count]");
    if (out) out.textContent = field.value.length + "/" + field.maxLength;
    var card = field.closest("[data-er-card]");
    var add = card && card.querySelector("[data-er-card-add]");
    if (add) add.disabled = !field.value.trim();
  }
  function openMessage(card) {
    card.querySelector("[data-er-more]").hidden = false;
    card.querySelector("[data-er-card-add]").hidden = false;
    var write = card.querySelector("[data-er-write]");
    write.hidden = true;
    write.setAttribute("aria-expanded", "true");
  }
  function restore() {
    document.querySelectorAll("[data-er-keep]").forEach(function (field) {
      var value = kept[field.getAttribute("data-er-keep")];
      if (value === undefined) return;
      field.value = value;
      if (field.tagName === "SELECT") return;
      if (field.tagName === "TEXTAREA") openMessage(field.closest("[data-er-card]"));
      count(field);
    });
  }

  document.addEventListener("input", function (e) {
    var field = e.target && e.target.closest && e.target.closest("[data-er-keep]");
    if (!field) return;
    kept[field.getAttribute("data-er-keep")] = field.value;
    if (field.hasAttribute("data-er-input")) count(field);
  });

  /* ---------------- Card buttons ---------------- */
  function publishTheme() {
    return fetch(url("cart", "/cart.js"), { headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json();
      })
      .then(function (cart) {
        if (PTG.emit) PTG.emit("ptg:cart:updated", { cart: cart });
        try {
          if (window.publish && typeof PUB_SUB_EVENTS !== "undefined") {
            window.publish(PUB_SUB_EVENTS.cartUpdate, { source: "ptg-cart", cartData: cart });
          }
        } catch (e) {
          /* theme events unavailable */
        }
      });
  }

  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;

    var write = t.closest("[data-er-write]");
    if (write) {
      var card = write.closest("[data-er-card]");
      openMessage(card);
      card.querySelector("textarea").focus();
      return;
    }

    var add = t.closest("[data-er-card-add]");
    if (!add || add.disabled || !PTG.cart) return;
    var box = add.closest("[data-er-card]");
    var item = { id: Number(add.getAttribute("data-er-card-add")), quantity: 1 };
    var select = box.querySelector("[data-er-variant]");
    if (select) item.id = Number(select.value);
    var field = box.querySelector("[data-er-input]");
    if (field) {
      var value = field.value.trim();
      if (!value) return;
      item.properties = {};
      item.properties[field.getAttribute("data-er-input")] = value;
    }
    add.disabled = true;
    add.classList.add("is-loading");
    var error = box.querySelector("[data-er-error]");
    if (error) error.remove();
    PTG.cart
      .addItems([item])
      .then(function () {
        if (field) delete kept[field.getAttribute("data-er-keep")];
        return publishTheme();
      })
      .catch(function (err) {
        add.disabled = false;
        var p = document.createElement("p");
        p.className = "er-cartcard__error";
        p.setAttribute("role", "alert");
        p.setAttribute("data-er-error", "");
        p.textContent = err.message;
        box.appendChild(p);
      })
      .then(function () {
        add.classList.remove("is-loading");
      });
  });

  /* ---------------- Automatic free gift ----------------
     Adds a level's gift variant once the level is reached and removes it when
     the cart drops below. A gift that Shopify does not discount to zero is
     taken out again, so a missing discount never charges the customer. */
  var running = false;
  var again = false;

  function store(key, value) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else if (value !== undefined) sessionStorage.setItem(key, value);
      return sessionStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function post(to, body) {
    return fetch(to, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    }).then(function (r) {
      if (!r.ok) throw new Error("cart " + r.status);
      return r.json();
    });
  }
  function getCart() {
    return fetch(url("cart", "/cart.js"), { headers: { Accept: "application/json" } }).then(function (r) {
      return r.json();
    });
  }
  function counted(cart) {
    return cart.items.reduce(function (sum, item) {
      var p = item.properties || {};
      return p._ptg_protection || p._er_gift ? sum : sum + item.final_line_price;
    }, 0);
  }

  function syncGift(level) {
    var flag = "er-gift-" + level.variant;
    return getCart().then(function (cart) {
      var line = cart.items.filter(function (i) {
        return i.variant_id === level.variant && i.properties && i.properties._er_gift;
      })[0];
      var reached = counted(cart) >= Math.round(level.threshold * rate());
      var change = url("change", "/cart/change.js");

      if (!reached) {
        store(flag, null);
        return line ? post(change, { id: line.key, quantity: 0 }).then(yes) : false;
      }
      if (line) {
        if (line.final_line_price > 0 && line.quantity === 1) {
          store(flag, "blocked");
          return post(change, { id: line.key, quantity: 0 }).then(yes);
        }
        return line.quantity > 1 ? post(change, { id: line.key, quantity: 1 }).then(yes) : false;
      }
      /* "added" with no line means the customer removed it */
      if (store(flag)) return false;
      return post(url("add", "/cart/add.js"), { items: [{ id: level.variant, quantity: 1, properties: { _er_gift: "1" } }] })
        .then(function () {
          store(flag, "added");
          return getCart();
        })
        .then(function (after) {
          var added = after.items.filter(function (i) {
            return i.variant_id === level.variant && i.properties && i.properties._er_gift;
          })[0];
          if (added && added.final_line_price > 0) {
            store(flag, "blocked");
            console.warn("Free gift not discounted; check the automatic discount for variant " + level.variant);
            return post(change, { id: added.key, quantity: 0 }).then(function () {
              return false;
            });
          }
          return true;
        });
    });
  }
  function yes() {
    return true;
  }

  function syncGifts() {
    var levels = config().filter(function (l) {
      return l.variant;
    });
    if (!levels.length) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    var changed = false;
    levels
      .reduce(function (chain, level) {
        return chain.then(function () {
          return syncGift(level).then(function (did) {
            changed = changed || did;
          });
        });
      }, Promise.resolve())
      .then(function () {
        if (!changed) return;
        if (PTG.config && PTG.config.template === "cart") window.location.reload();
        else if (PTG.cart) return PTG.cart.refresh();
      })
      .catch(function () {})
      .then(function () {
        running = false;
        if (again) {
          again = false;
          syncGifts();
        }
      });
  }

  /* ---------------- Boot ---------------- */
  document.addEventListener("ptg:cart:rendered", function () {
    restore();
    paint();
  });
  document.addEventListener("ptg:cart:added", syncGifts);
  document.addEventListener("ptg:cart:updated", syncGifts);
  document.addEventListener("shopify:section:load", paint);

  function boot() {
    PTG = window.PTG || PTG;
    paint();
    syncGifts();
    try {
      if (window.subscribe && typeof PUB_SUB_EVENTS !== "undefined") {
        window.subscribe(PUB_SUB_EVENTS.cartUpdate, function () {
          /* the cart page swaps its HTML after this event */
          setTimeout(function () {
            paint();
            syncGifts();
          }, 600);
        });
      }
    } catch (e) {
      /* theme events unavailable */
    }
  }
  if (document.readyState === "complete") boot();
  else window.addEventListener("load", boot);
})();
