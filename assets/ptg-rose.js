/* Print to Gift: gift product page blocks and sections
   (snippets/ptg-rose-*.liquid, sections/ptg-rose-*.liquid).
   Works with the theme's own variant picker and Add to cart button: it ticks
   the theme's radios, and adds form fields / an add-on line before the
   theme's submit carries on. Vanilla JS, no dependencies beyond ptg-core.js. */
(function () {
  "use strict";
  var PTG = (window.PTG = window.PTG || {});
  if (PTG.rose) return;

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function money(cents) {
    if (PTG.formatMoney) return PTG.formatMoney(cents);
    return "$" + (cents / 100).toFixed(2);
  }

  function once(el, key) {
    if (el["__ptgRb" + key]) return false;
    el["__ptgRb" + key] = true;
    return true;
  }

  /* Move a dialog out of transformed parents (they break position: fixed) */
  function portal(dlg) {
    if (!dlg) return null;
    var old = document.getElementById(dlg.id);
    if (old && old !== dlg && old.parentNode === document.body) old.remove();
    document.body.appendChild(dlg);
    return PTG.Dialog ? new PTG.Dialog(dlg) : null;
  }

  /* ---------------- Rating: smooth scroll to reviews ---------------- */
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-ptg-rb-scroll]");
    if (!a) return;
    var id = (a.getAttribute("href") || "").slice(1);
    var target = id && document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  });

  /* ---------------- Option swatches ---------------- */
  function themeRadios(sw) {
    var formId = sw.getAttribute("data-form");
    var name = sw.getAttribute("data-option");
    return Array.prototype.filter.call(document.querySelectorAll('input[type="radio"][form="' + CSS.escape(formId) + '"]'), function (r) {
      return r.name === name && !sw.contains(r);
    });
  }

  function initSwatches(sw) {
    if (!once(sw, "Sw")) return;
    var radios = themeRadios(sw);
    var valueEl = sw.querySelector("[data-ptg-rb-sw-value]");
    if (!radios.length) {
      // The theme shows this option as a dropdown: keep its own picker
      sw.hidden = true;
      return;
    }
    var row = radios[0].closest(".wt-product__option") || radios[0].closest("fieldset");
    if (row && !row.contains(sw)) row.hidden = true;

    var sync = function () {
      var on = radios.filter(function (r) {
        return r.checked;
      })[0];
      if (!on) return;
      sw.querySelectorAll(".ptg-rb-sw__input").forEach(function (i) {
        i.checked = i.value === on.value;
      });
      if (valueEl) valueEl.textContent = on.value;
    };
    sw.addEventListener("change", function (e) {
      if (!e.target.matches(".ptg-rb-sw__input")) return;
      var match = radios.filter(function (r) {
        return r.value === e.target.value;
      })[0];
      if (valueEl) valueEl.textContent = e.target.value;
      if (match && !match.checked) {
        match.checked = true;
        match.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    document.addEventListener("change", function (e) {
      if (radios.indexOf(e.target) > -1) sync();
    });
    sync();
  }

  /* ---------------- Engraving ---------------- */
  function initEngraving(el) {
    if (!once(el, "Eng")) return;
    var inputs = el.querySelectorAll("[data-ptg-rb-eng-input]");
    var last = inputs[0];
    var dlg = el.querySelector("[data-ptg-rb-eng-dialog]");
    var dialog = portal(dlg);
    var outs = function () {
      return Array.prototype.slice.call(el.querySelectorAll("[data-ptg-rb-eng-out]")).concat(dlg ? Array.prototype.slice.call(dlg.querySelectorAll("[data-ptg-rb-eng-out]")) : []);
    };
    var update = function () {
      inputs.forEach(function (input) {
        var key = input.getAttribute("data-ptg-rb-eng-input");
        outs().forEach(function (o) {
          if (o.getAttribute("data-ptg-rb-eng-out") === key) o.textContent = input.value;
        });
        var field = input.closest("[data-ptg-rb-eng-field]");
        var count = field && field.querySelector("[data-ptg-rb-eng-count]");
        if (count) count.textContent = input.value.length + "/" + input.maxLength;
        if (input.value.trim()) field.classList.remove("is-invalid");
      });
      var err = el.querySelector("[data-ptg-rb-eng-error]");
      if (err && !el.querySelector(".is-invalid")) err.hidden = true;
    };
    inputs.forEach(function (input) {
      input.addEventListener("input", update);
      input.addEventListener("focus", function () {
        last = input;
      });
    });
    el.addEventListener("click", function (e) {
      var chip = e.target.closest(".ptg-rb-eng__chip");
      if (chip) {
        inputs.forEach(function (input) {
          var v = chip.getAttribute("data-" + input.getAttribute("data-ptg-rb-eng-input")) || "";
          input.value = v.slice(0, input.maxLength);
        });
        update();
        return;
      }
      var sym = e.target.closest("[data-symbol]");
      if (sym && last) {
        var s = sym.getAttribute("data-symbol");
        var start = last.selectionStart == null ? last.value.length : last.selectionStart;
        var end = last.selectionEnd == null ? start : last.selectionEnd;
        var next = last.value.slice(0, start) + s + last.value.slice(end);
        if (next.length <= last.maxLength) {
          last.value = next;
          last.focus();
          last.setSelectionRange(start + s.length, start + s.length);
          update();
        }
        return;
      }
      var zoom = e.target.closest("[data-ptg-rb-eng-zoom]");
      if (zoom && dialog) dialog.open(zoom);
    });
    update();
  }

  function engravingOk(form) {
    var ok = true;
    document.querySelectorAll("[data-ptg-rb-engraving][data-required]").forEach(function (el) {
      var mine = el.querySelector('[form="' + CSS.escape(form.getAttribute("id")) + '"]');
      if (!mine) return;
      var empty = null;
      el.querySelectorAll("[data-ptg-rb-eng-input]").forEach(function (input) {
        var bad = !input.value.trim();
        input.closest("[data-ptg-rb-eng-field]").classList.toggle("is-invalid", bad);
        input.setAttribute("aria-invalid", bad ? "true" : "false");
        if (bad && !empty) empty = input;
      });
      var err = el.querySelector("[data-ptg-rb-eng-error]");
      if (err) err.hidden = !empty;
      if (empty && ok) {
        ok = false;
        empty.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        empty.focus({ preventScroll: true });
      }
    });
    return ok;
  }

  /* ---------------- Add-on with message ---------------- */
  function initAddon(el) {
    if (!once(el, "Add")) return;
    var check = el.querySelector("[data-ptg-rb-addon-check]");
    var box = el.querySelector("[data-ptg-rb-addon-msg]");
    var text = el.querySelector("[data-ptg-rb-addon-text]");
    var count = el.querySelector("[data-ptg-rb-addon-count]");
    var err = el.querySelector("[data-ptg-rb-addon-error]");
    check.addEventListener("change", function () {
      box.hidden = !check.checked;
      el.classList.toggle("is-on", check.checked);
      if (check.checked) text.focus();
      else err.hidden = true;
    });
    var button = el.querySelector("[data-ptg-rb-addon-button]");
    if (button) {
      button.addEventListener("click", function () {
        if (!check.checked) check.click();
        else text.focus();
      });
      check.addEventListener("change", function () {
        button.hidden = check.checked;
      });
    }
    text.addEventListener("input", function () {
      count.textContent = text.value.length + "/" + text.maxLength;
      if (text.value.trim()) err.hidden = true;
    });
  }

  function addonFor(form) {
    var section = form.closest(".shopify-section") || document;
    var el = section.querySelector("[data-ptg-rb-addon]");
    return el && el.querySelector("[data-ptg-rb-addon-check]").checked ? el : null;
  }

  /* The product form (including form="…" fields such as engraving) as one cart line */
  function lineFromForm(form, bundle) {
    var line = { id: 0, quantity: 1, properties: { _bundle_id: bundle } };
    new FormData(form).forEach(function (value, key) {
      var prop = key.match(/^properties\[(.+)\]$/);
      if (prop && value !== "") line.properties[prop[1]] = value;
      else if (key === "id" || key === "quantity") line[key] = Number(value);
      else if (key === "selling_plan" && value) line.selling_plan = value;
    });
    return line;
  }

  var passThrough = false;
  window.addEventListener(
    "submit",
    function (e) {
      var form = e.target;
      if (passThrough || !(form instanceof HTMLFormElement) || form.getAttribute("data-type") !== "add-to-cart-form") return;
      if (!engravingOk(form)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      var addon = addonFor(form);
      if (!addon) return;
      var text = addon.querySelector("[data-ptg-rb-addon-text]");
      var err = addon.querySelector("[data-ptg-rb-addon-error]");
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!text.value.trim()) {
        err.textContent = err.getAttribute("data-empty") || err.textContent;
        err.hidden = false;
        text.focus();
        return;
      }
      var submitter = e.submitter || form.querySelector('[type="submit"]');
      if (addon.__ptgRbBusy) return;
      addon.__ptgRbBusy = true;
      if (submitter) submitter.setAttribute("aria-busy", "true");
      // One id on both lines: the PTG cart keeps the add-on with its item
      var bundle = "ptg-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      var props = { _bundle_id: bundle, _parent: addon.getAttribute("data-parent") };
      props[addon.getAttribute("data-property") || "Message"] = text.value.trim();
      var card = { id: Number(addon.getAttribute("data-variant-id")), quantity: 1, properties: props };
      if (PTG.cart && PTG.cart.addItems && PTG.config && PTG.config.cartDrawer) {
        PTG.cart
          .addItems([card, lineFromForm(form, bundle)])
          .then(function (res) {
            var check = addon.querySelector("[data-ptg-rb-addon-check]");
            check.click();
            if (res && res.ptgRendered) PTG.cart.open(submitter);
            else window.location.assign((window.routes && window.routes.cart_url) || "/cart");
          })
          .catch(function (error) {
            err.textContent = (error && error.description) || err.getAttribute("data-fail") || err.textContent;
            err.hidden = false;
          })
          .then(function () {
            addon.__ptgRbBusy = false;
            if (submitter) submitter.removeAttribute("aria-busy");
          });
        return;
      }
      fetch((window.routes && window.routes.cart_add_url ? window.routes.cart_add_url.replace(/\.js$/, "") : "/cart/add") + ".js", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ items: [card] }),
      })
        .then(function (r) {
          if (!r.ok) throw new Error("add-on");
          var hidden = document.createElement("input");
          hidden.type = "hidden";
          hidden.name = "properties[_bundle_id]";
          hidden.value = bundle;
          hidden.setAttribute("data-ptg-rb-tmp", "");
          form.appendChild(hidden);
          // Next task: a submit started inside a submit handler is ignored
          setTimeout(function () {
            passThrough = true;
            try {
              if (form.requestSubmit) form.requestSubmit(submitter && submitter.form === form ? submitter : undefined);
              else form.submit();
            } finally {
              passThrough = false;
              setTimeout(function () {
                form.querySelectorAll("[data-ptg-rb-tmp]").forEach(function (n) {
                  n.remove();
                });
              }, 0);
            }
          }, 0);
        })
        .catch(function () {
          err.textContent = err.getAttribute("data-fail") || err.textContent;
          err.hidden = false;
        })
        .then(function () {
          addon.__ptgRbBusy = false;
          if (submitter) submitter.removeAttribute("aria-busy");
        });
    },
    true
  );

  /* ---------------- Free gift progress ---------------- */
  var cartTotal = null;
  function loadCart() {
    return fetch("/cart.js", { headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json();
      })
      .then(function (c) {
        cartTotal = c.total_price || 0;
        document.querySelectorAll("[data-ptg-rb-gift]").forEach(renderGift);
      })
      .catch(function () {});
  }

  /* Reward levels from Theme settings (same as the cart), in the visitor's currency. */
  function cartLevels() {
    var node = document.getElementById("ErCartConfig");
    var rate = parseFloat((window.Shopify && window.Shopify.currency && window.Shopify.currency.rate) || 1) || 1;
    try {
      return JSON.parse(node.textContent).map(function (l) {
        return { threshold: Math.round(l.threshold * rate), label: l.label };
      });
    } catch (e) {
      return [];
    }
  }

  function renderGift(el) {
    var form = document.getElementById(el.getAttribute("data-form"));
    var prices = {};
    try {
      prices = JSON.parse(el.querySelector("[data-ptg-rb-gift-prices]").textContent);
    } catch (e) {
      prices = {};
    }
    var id = form && form.querySelector('[name="id"]');
    var qtyEl = form && form.querySelector('[name="quantity"]');
    var qty = Math.max(1, parseInt(qtyEl && qtyEl.value, 10) || 1);
    var item = (prices[id && id.value] || 0) * qty;
    var threshold = Number(el.getAttribute("data-threshold")) || 0;
    var have = (cartTotal || 0) + item;
    var gift = el.getAttribute("data-gift") || "";
    var levels = cartLevels();
    if (levels.length) {
      var next = levels.filter(function (l) {
        return l.threshold > have;
      })[0] || levels[levels.length - 1];
      threshold = next.threshold;
      gift = next.label || gift;
    }
    var left = threshold - have;
    var textEl = el.querySelector("[data-ptg-rb-gift-text]");
    var tpl = left > 0 ? el.getAttribute("data-text") : el.getAttribute("data-reached");
    var parts = (tpl || "").split(/(\[amount\]|\[gift\])/);
    textEl.textContent = "";
    parts.forEach(function (p) {
      if (p === "[amount]" || p === "[gift]") {
        var b = document.createElement("strong");
        b.textContent = p === "[amount]" ? money(Math.max(0, left)) : gift;
        textEl.appendChild(b);
      } else if (p) textEl.appendChild(document.createTextNode(p));
    });
    el.classList.toggle("is-reached", left <= 0);
    el.querySelector("[data-ptg-rb-gift-bar]").style.width = Math.min(100, threshold ? (have / threshold) * 100 : 0) + "%";
  }

  function initGift(el) {
    if (!once(el, "Gift")) return;
    var form = document.getElementById(el.getAttribute("data-form"));
    if (form) {
      form.addEventListener("change", function () {
        renderGift(el);
      });
      form.addEventListener("input", function () {
        renderGift(el);
      });
    }
    renderGift(el);
  }

  /* ---------------- Arrival date ---------------- */
  function initArrival(el) {
    if (!once(el, "Arr")) return;
    var skip = el.getAttribute("data-skip-weekends") === "true";
    var holidays = (el.getAttribute("data-holidays") || "").split(",").map(function (s) {
      return s.trim();
    });
    var pad = function (n) {
      return (n < 10 ? "0" : "") + n;
    };
    var off = function (d) {
      var key = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
      return (skip && (d.getDay() === 0 || d.getDay() === 6)) || holidays.indexOf(key) > -1;
    };
    var add = function (d, n) {
      d = new Date(d.getTime());
      while (n > 0) {
        d.setDate(d.getDate() + 1);
        if (!off(d)) n--;
      }
      return d;
    };
    var now = new Date();
    var start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    if (now.getHours() >= (parseInt(el.getAttribute("data-cutoff"), 10) || 24)) start.setDate(start.getDate() + 1);
    while (off(start)) start.setDate(start.getDate() + 1);
    var ready = add(start, parseInt(el.getAttribute("data-production"), 10) || 0);
    var min = parseInt(el.getAttribute("data-min"), 10) || 0;
    var max = Math.max(min, parseInt(el.getAttribute("data-max"), 10) || 0);
    var a = add(ready, min);
    var b = add(ready, max);
    var lang = document.documentElement.lang || undefined;
    var md = new Intl.DateTimeFormat(lang, { month: "short", day: "numeric" });
    var dd = new Intl.DateTimeFormat(lang, { day: "numeric" });
    var text = md.format(a);
    if (b.getTime() !== a.getTime()) text += " – " + (a.getMonth() === b.getMonth() ? dd.format(b) : md.format(b));
    el.querySelector("[data-ptg-rb-arrival-dates]").textContent = text;
    var c = el.querySelector("[data-iso]");
    var iso = c && c.getAttribute("data-iso");
    if (c && /^[A-Z]{2}$/.test(iso || "")) {
      c.textContent = String.fromCodePoint(0x1f1e6 + iso.charCodeAt(0) - 65, 0x1f1e6 + iso.charCodeAt(1) - 65) + " " + c.textContent;
    }
  }

  /* ---------------- Story bubbles ---------------- */
  function initStories(el) {
    if (!once(el, "Sto")) return;
    var dlgEl = el.querySelector("[data-ptg-rb-story-dialog]");
    var dialog = portal(dlgEl);
    if (!dialog) return;
    var stage = dlgEl.querySelector("[data-ptg-rb-story-stage]");
    var bars = dlgEl.querySelector("[data-ptg-rb-story-bars]");
    var stories = Array.prototype.slice.call(el.querySelectorAll("[data-ptg-rb-story]"));
    var current = 0;
    var frame = 0;
    var clear = function () {
      cancelAnimationFrame(frame);
      var v = stage.querySelector("video");
      if (v) v.pause();
      stage.textContent = "";
    };
    var show = function (index) {
      clear();
      if (index < 0) index = 0;
      if (index >= stories.length) {
        dialog.close();
        return;
      }
      current = index;
      var tpl = el.querySelector('[data-ptg-rb-story-video="' + stories[index].getAttribute("data-ptg-rb-story") + '"]');
      stage.appendChild(tpl.content.cloneNode(true));
      var fills = stories.map(function (_, i) {
        var bar = document.createElement("span");
        var fill = document.createElement("i");
        fill.style.transform = "scaleX(" + (i < index ? 1 : 0) + ")";
        bar.appendChild(fill);
        return bar;
      });
      bars.replaceChildren.apply(bars, fills);
      var fill = fills[index].firstChild;
      var v = stage.querySelector("video");
      if (v) {
        v.muted = false;
        var p = v.play();
        if (p && p.catch) {
          p.catch(function () {
            v.muted = true;
            v.play().catch(function () {});
          });
        }
      }
      // Videos run for their own length, photos for five seconds
      var start = performance.now();
      var tick = function (now) {
        var done = v ? (v.duration ? v.currentTime / v.duration : 0) : (now - start) / 5000;
        if ((v && v.ended) || done >= 1) {
          show(current + 1);
          return;
        }
        fill.style.transform = "scaleX(" + done + ")";
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    dlgEl.addEventListener("click", function (e) {
      if (e.target.closest("[data-ptg-close]")) return clear();
      var step = e.target.closest("[data-ptg-rb-story-step]");
      if (step) show(current + Number(step.getAttribute("data-ptg-rb-story-step")));
    });
    dlgEl.addEventListener("keydown", function (e) {
      if (e.key === "Escape") clear();
      if (e.key === "ArrowRight") show(current + 1);
      if (e.key === "ArrowLeft") show(current - 1);
    });
    dlgEl.addEventListener("ptg:close", clear);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ptg-rb-story]");
      if (!b) return;
      dialog = dlgEl.__ptgDialog || dialog;
      dialog.open(b);
      show(stories.indexOf(b));
    });
  }

  /* ---------------- Rotating reviewer name ---------------- */
  function initRotate(el) {
    if (!once(el, "Rot") || reduceMotion) return;
    var names = el.getAttribute("data-ptg-rb-rotate").split("|");
    var i = 0;
    setInterval(function () {
      el.classList.add("is-out");
      setTimeout(function () {
        i = (i + 1) % names.length;
        el.textContent = names[i];
        el.classList.remove("is-out");
      }, 250);
    }, 3000);
  }

  /* ---------------- One-open accordions ---------------- */
  function initAccordion(el) {
    if (!once(el, "Acc")) return;
    el.addEventListener(
      "toggle",
      function (e) {
        var d = e.target;
        if (!(d instanceof HTMLDetailsElement) || !d.open) return;
        el.querySelectorAll("details[open]").forEach(function (o) {
          if (o !== d) o.open = false;
        });
      },
      true
    );
  }

  /* ---------------- Video carousel ---------------- */
  function initUgc(el) {
    if (!once(el, "Ugc")) return;
    var track = el.querySelector("[data-ptg-rb-ugc-track]");
    var prev = el.querySelector("[data-ptg-rb-ugc-prev]");
    var next = el.querySelector("[data-ptg-rb-ugc-next]");
    var step = function (dir) {
      var card = track.querySelector(".ptg-rb-ugc__card");
      var w = card ? card.getBoundingClientRect().width + 16 : track.clientWidth;
      track.scrollBy({ left: dir * w * Math.max(1, Math.floor(track.clientWidth / w)), behavior: reduceMotion ? "auto" : "smooth" });
    };
    var arrows = function () {
      var over = track.scrollWidth > track.clientWidth + 4;
      prev.hidden = next.hidden = !over;
      prev.disabled = track.scrollLeft < 4;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    };
    prev.addEventListener("click", function () {
      step(-1);
    });
    next.addEventListener("click", function () {
      step(1);
    });
    track.addEventListener("scroll", arrows, { passive: true });
    window.addEventListener("resize", arrows);
    arrows();

    var videos = track.querySelectorAll("video");
    if ("IntersectionObserver" in window && !reduceMotion) {
      var io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (en) {
            var v = en.target;
            if (en.isIntersecting && en.intersectionRatio > 0.5) {
              if (v.preload === "none") v.preload = "metadata";
              var p = v.play();
              if (p && p.catch) p.catch(function () {});
            } else v.pause();
          });
        },
        { threshold: [0, 0.6] }
      );
      videos.forEach(function (v) {
        io.observe(v);
      });
    }
    track.addEventListener("click", function (e) {
      var card = e.target.closest(".ptg-rb-ugc__card");
      var v = card && card.querySelector("video");
      if (!v) return;
      if (e.target.closest("[data-ptg-rb-ugc-full]")) {
        if (v.requestFullscreen) v.requestFullscreen();
        else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
        v.muted = false;
        v.play();
        return;
      }
      // Tap: sound on for this one, off for the others
      var on = v.muted;
      videos.forEach(function (o) {
        o.muted = true;
        var b = o.closest(".ptg-rb-ugc__card").querySelector("[data-ptg-rb-ugc-sound]");
        if (b) b.setAttribute("aria-pressed", "false");
      });
      v.muted = !on;
      var btn = card.querySelector("[data-ptg-rb-ugc-sound]");
      if (btn) btn.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) {
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      }
    });
  }

  /* ---------------- Reviews: see more ---------------- */
  function initReviews(el) {
    if (!once(el, "Rev")) return;
    var grid = el.querySelector("[data-ptg-rb-rev-grid]");
    var more = el.querySelector("[data-ptg-rb-rev-more]");
    if (!grid || !more) return;
    var n = parseInt(el.getAttribute("data-initial"), 10) || 8;
    var cards = grid.children;
    if (cards.length <= n) return;
    Array.prototype.forEach.call(cards, function (c, i) {
      if (i >= n) c.hidden = true;
    });
    more.hidden = false;
    more.addEventListener("click", function () {
      var first = null;
      Array.prototype.forEach.call(cards, function (c) {
        if (c.hidden && !first) first = c;
        c.hidden = false;
      });
      more.hidden = true;
      if (first) {
        first.setAttribute("tabindex", "-1");
        first.focus();
      }
    });
  }

  /* ---------------- Complete the gift ---------------- */
  function initXsell(el) {
    if (!once(el, "Xs")) return;
    var grid = el.querySelector("[data-ptg-rb-xsell-grid]");
    var url = el.getAttribute("data-recommend");
    if (grid && !grid.children.length) {
      if (!url) {
        el.hidden = true;
      } else {
        fetch(url)
          .then(function (r) {
            return r.text();
          })
          .then(function (html) {
            var doc = new DOMParser().parseFromString(html, "text/html");
            var fresh = doc.querySelector("[data-ptg-rb-xsell-grid]");
            if (fresh && fresh.children.length) grid.innerHTML = fresh.innerHTML;
            else el.hidden = true;
          })
          .catch(function () {
            el.hidden = true;
          });
      }
    }
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ptg-rb-quick-add]");
      if (!b || b.disabled) return;
      b.disabled = true;
      var items = [{ id: Number(b.getAttribute("data-ptg-rb-quick-add")), quantity: 1 }];
      var done = function () {
        b.textContent = el.getAttribute("data-added-label") || b.textContent;
        setTimeout(function () {
          b.textContent = el.getAttribute("data-add-label") || b.textContent;
          b.disabled = false;
        }, 2000);
      };
      var req = PTG.cart && PTG.cart.addItems
        ? PTG.cart.addItems(items).then(function (res) {
            if (res && res.ptgRendered && PTG.cart.open) PTG.cart.open();
            else if (PTG.cart.syncCount) PTG.cart.syncCount();
          })
        : fetch("/cart/add.js", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ items: items }) }).then(function (r) {
            if (!r.ok) throw new Error("add");
          });
      req.then(done).catch(function () {
        b.disabled = false;
      });
    });
  }

  /* ---------------- Boot ---------------- */
  function init(root) {
    root = root || document;
    root.querySelectorAll("[data-ptg-rb-swatches]").forEach(initSwatches);
    root.querySelectorAll("[data-ptg-rb-engraving]").forEach(initEngraving);
    root.querySelectorAll("[data-ptg-rb-addon]").forEach(initAddon);
    root.querySelectorAll("[data-ptg-rb-gift]").forEach(initGift);
    root.querySelectorAll("[data-ptg-rb-arrival]").forEach(initArrival);
    root.querySelectorAll("[data-ptg-rb-stories]").forEach(initStories);
    root.querySelectorAll("[data-ptg-rb-rotate]").forEach(initRotate);
    root.querySelectorAll("[data-ptg-rb-accordion]").forEach(initAccordion);
    root.querySelectorAll("[data-ptg-rb-ugc]").forEach(initUgc);
    root.querySelectorAll("[data-ptg-rb-reviews]").forEach(initReviews);
    root.querySelectorAll("[data-ptg-rb-xsell]").forEach(initXsell);
    if (document.querySelector("[data-ptg-rb-gift]") && cartTotal === null) loadCart();
  }

  // Cart changes elsewhere: refresh the free gift progress
  document.addEventListener("ptg:cart:added", loadCart);
  if (typeof window.subscribe === "function" && window.PUB_SUB_EVENTS) {
    window.subscribe(window.PUB_SUB_EVENTS.cartUpdate, loadCart);
  }

  PTG.rose = { init: init };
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
