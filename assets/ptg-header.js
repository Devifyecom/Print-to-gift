/*
 * Print to Gift: header, mega menu, mobile drawer, predictive search,
 * announcement bar. Requires ptg-core.js (loaded before, deferred).
 */
(function () {
  "use strict";

  var PTG = window.PTG;
  if (!PTG || !PTG.dialog) return;

  /* ================================================================== */
  /* Sticky header: shrink on scroll, optional hide-on-scroll-down        */
  /* ================================================================== */
  function initHeader(host) {
    if (!host || host.__ptgHeader) return;
    host.__ptgHeader = true;

    var section = host.closest(".shopify-section") || host;
    var sticky = host.getAttribute("data-sticky") === "true";
    var hideOnScroll = host.getAttribute("data-hide-on-scroll") === "true";
    var header = host.querySelector(".ptg-header");

    if (sticky) section.classList.add("ptg-sticky-host");

    var lastY = window.scrollY;
    var ticking = false;

    function navOpen() {
      return !!host.querySelector(".ptg-nav__item.is-open") ||
        !!host.querySelector(".ptg-search.is-active");
    }

    function onScroll() {
      var y = window.scrollY;
      host.classList.toggle("is-scrolled", y > 24);
      if (sticky && hideOnScroll) {
        var headerH = header ? header.offsetHeight : 120;
        var goingDown = y > lastY + 4;
        var goingUp = y < lastY - 4;
        if (goingDown && y > headerH * 1.5 && !navOpen()) {
          section.classList.add("ptg-header-hidden");
        } else if (goingUp || y <= headerH) {
          section.classList.remove("ptg-header-hidden");
        }
      }
      lastY = y;
      ticking = false;
      updateHeightVar();
    }

    function updateHeightVar() {
      if (!header) return;
      var visible = sticky && !section.classList.contains("ptg-header-hidden");
      document.documentElement.style.setProperty(
        "--ptg-header-offset",
        (visible ? header.getBoundingClientRect().bottom : 0) + "px"
      );
    }

    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(onScroll);
        }
      },
      { passive: true }
    );
    window.addEventListener("resize", PTG.debounce(updateHeightVar, 150));
    onScroll();

    initDesktopNav(host);
  }

  /* ================================================================== */
  /* Desktop nav: hover intent + keyboard focus                          */
  /* ================================================================== */
  function initDesktopNav(host) {
    var items = host.querySelectorAll("[data-ptg-nav-item]");
    var backdrop = host.querySelector("[data-ptg-nav-backdrop]");
    var OPEN_DELAY = 120;
    var CLOSE_DELAY = 220;
    var current = null;

    function setOpen(item, open) {
      var link = item.querySelector(".ptg-nav__link");
      item.classList.toggle("is-open", open);
      if (link) link.setAttribute("aria-expanded", open ? "true" : "false");
    }

    function openItem(item) {
      if (current && current !== item) setOpen(current, false);
      current = item;
      setOpen(item, true);
      if (backdrop && item.classList.contains("ptg-nav__item--mega")) {
        backdrop.classList.add("is-visible");
      }
    }

    function closeItem(item) {
      setOpen(item, false);
      if (current === item) current = null;
      if (!current && backdrop) backdrop.classList.remove("is-visible");
    }

    function closeAll() {
      items.forEach(function (i) {
        setOpen(i, false);
      });
      current = null;
      if (backdrop) backdrop.classList.remove("is-visible");
    }

    items.forEach(function (item) {
      var openTimer;
      var closeTimer;
      var link = item.querySelector(".ptg-nav__link");

      item.addEventListener("mouseenter", function () {
        if (!PTG.isDesktop()) return;
        clearTimeout(closeTimer);
        openTimer = setTimeout(function () {
          openItem(item);
        }, current ? 0 : OPEN_DELAY);
      });
      item.addEventListener("mouseleave", function () {
        clearTimeout(openTimer);
        closeTimer = setTimeout(function () {
          closeItem(item);
        }, CLOSE_DELAY);
      });

      if (link) {
        link.addEventListener("focus", function () {
          if (PTG.isDesktop()) openItem(item);
        });
        // Touch devices with desktop width: first tap opens, second follows
        link.addEventListener("click", function (e) {
          if (
            PTG.isDesktop() &&
            window.matchMedia("(hover: none)").matches &&
            !item.classList.contains("is-open")
          ) {
            e.preventDefault();
            openItem(item);
          }
        });
      }

      item.addEventListener("focusout", function (e) {
        if (!item.contains(e.relatedTarget)) closeItem(item);
      });

      item.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && item.classList.contains("is-open")) {
          e.stopPropagation();
          closeItem(item);
          if (link) link.focus();
        }
      });
    });

    if (backdrop) backdrop.addEventListener("mouseenter", closeAll);
    document.addEventListener("click", function (e) {
      if (current && !current.contains(e.target)) closeAll();
    });

    // Theme editor: show a mega menu while its block is selected
    host.addEventListener("shopify:block:select", function (e) {
      var panel = e.target.closest("[data-ptg-nav-panel]");
      var item = panel && panel.closest("[data-ptg-nav-item]");
      if (item) openItem(item);
    });
    host.addEventListener("shopify:block:deselect", closeAll);
  }

  /* ================================================================== */
  /* Mobile drawer + accordions                                          */
  /* ================================================================== */
  document.addEventListener("click", function (e) {
    var toggle = e.target.closest("[data-ptg-accordion-toggle]");
    if (!toggle) return;
    var panel = document.getElementById(toggle.getAttribute("aria-controls"));
    if (!panel) return;
    var open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    panel.hidden = !open;
  });

  function initMobileNav(root) {
    if (!root) return;
    var dialog = PTG.dialog(root);
    // Close the drawer when a link inside it is followed (same-page anchors)
    root.addEventListener("click", function (e) {
      var a = e.target.closest("a[href]");
      if (a && a.getAttribute("href").charAt(0) === "#") dialog.close();
    });
    // Close when resizing to desktop
    window.matchMedia("(min-width: 990px)").addEventListener("change", function (mq) {
      if (mq.matches && dialog.isOpen) dialog.close({ restoreFocus: false });
    });
  }

  /* ================================================================== */
  /* Predictive search                                                   */
  /* ================================================================== */
  var searchCount = 0;

  if (!customElements.get("ptg-predictive-search")) {
    customElements.define(
      "ptg-predictive-search",
      class PtgPredictiveSearch extends HTMLElement {
        connectedCallback() {
          if (this.__ready) return;
          this.__ready = true;
          searchCount += 1;
          this.uid = "ptgps" + searchCount;
          this.input = this.querySelector('input[type="search"]');
          this.results = this.querySelector("[data-ptg-search-results]");
          this.status = this.querySelector("[data-ptg-search-status]");
          this.clearBtn = this.querySelector(".ptg-search__clear");
          this.form = this.querySelector("form");
          this.cache = {};
          this.controller = null;
          this.activeIndex = -1;
          if (!this.input || !this.results) return;

          this.onInput = PTG.debounce(this.search.bind(this), 250);
          this.input.addEventListener("input", this.onInput);
          this.input.addEventListener("input", this.toggleClear.bind(this));
          this.input.addEventListener("focus", this.onFocus.bind(this));
          this.input.addEventListener("keydown", this.onKeydown.bind(this));
          this.addEventListener("focusout", this.onFocusOut.bind(this));
          if (this.form) {
            this.form.addEventListener("reset", this.onReset.bind(this));
          }
          this.toggleClear();
        }

        toggleClear() {
          if (this.clearBtn) this.clearBtn.hidden = !this.input.value.length;
        }

        onReset() {
          var self = this;
          setTimeout(function () {
            self.toggleClear();
            self.close();
            self.input.focus();
          });
        }

        onFocus() {
          this.classList.add("is-active");
          if (this.input.value.trim().length && this.results.innerHTML.trim()) {
            this.open();
          }
        }

        onFocusOut(e) {
          var self = this;
          setTimeout(function () {
            if (!self.contains(document.activeElement)) {
              self.close();
              self.classList.remove("is-active");
            }
          });
          return e;
        }

        options() {
          return Array.prototype.slice.call(
            this.results.querySelectorAll('[role="option"]')
          );
        }

        onKeydown(e) {
          var opts = this.options();
          if (e.key === "Escape") {
            if (!this.results.hidden) {
              e.preventDefault();
              e.stopPropagation();
              this.close();
            }
            return;
          }
          if (!opts.length || this.results.hidden) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            var dir = e.key === "ArrowDown" ? 1 : -1;
            var next = this.activeIndex + dir;
            if (next < 0) next = opts.length - 1;
            if (next >= opts.length) next = 0;
            this.setActive(next);
          } else if (e.key === "Enter" && this.activeIndex > -1) {
            var link = opts[this.activeIndex].querySelector("a");
            if (link) {
              e.preventDefault();
              link.click();
            }
          }
        }

        setActive(index) {
          var opts = this.options();
          opts.forEach(function (o, i) {
            o.setAttribute("aria-selected", i === index ? "true" : "false");
            o.classList.toggle("is-active", i === index);
          });
          this.activeIndex = index;
          if (opts[index]) {
            this.input.setAttribute("aria-activedescendant", opts[index].id);
            opts[index].scrollIntoView({ block: "nearest" });
          } else {
            this.input.removeAttribute("aria-activedescendant");
          }
        }

        search() {
          var self = this;
          var q = this.input.value.trim();
          if (!q.length) {
            this.close();
            return;
          }
          if (this.cache[q]) {
            this.render(this.cache[q]);
            return;
          }
          if (this.controller) this.controller.abort();
          this.controller = "AbortController" in window ? new AbortController() : null;
          this.classList.add("is-loading");

          var url =
            (PTG.config.routes.predictiveSearch || "/search/suggest") +
            "?q=" + encodeURIComponent(q) +
            "&" + encodeURIComponent("resources[type]") + "=product,collection,page,query" +
            "&" + encodeURIComponent("resources[limit]") + "=" + (this.getAttribute("data-limit") || 4) +
            "&" + encodeURIComponent("resources[limit_scope]") + "=each" +
            "&section_id=ptg-predictive-search";

          fetch(url, this.controller ? { signal: this.controller.signal } : {})
            .then(function (res) {
              if (!res.ok) throw new Error(res.status);
              return res.text();
            })
            .then(function (text) {
              var doc = PTG.parseHTML(text);
              var node = doc.querySelector(".ptg-ps");
              var html = node ? node.outerHTML : "";
              self.cache[q] = html;
              // Ignore stale responses
              if (self.input.value.trim() === q) self.render(html);
            })
            .catch(function (err) {
              if (err && err.name === "AbortError") return;
              self.close();
            })
            .finally(function () {
              self.classList.remove("is-loading");
            });
        }

        render(html) {
          var self = this;
          this.results.innerHTML = html;
          // Unique ids per instance (desktop + mobile forms)
          this.options().forEach(function (o, i) {
            o.id = self.uid + "-opt-" + i;
          });
          this.results.querySelectorAll("[id^='PtgPs']").forEach(function (el) {
            var old = el.id;
            el.id = self.uid + "-" + old;
            var grp = self.results.querySelector('[aria-labelledby="' + old + '"]');
            if (grp) grp.setAttribute("aria-labelledby", el.id);
          });
          var countEl = this.results.querySelector("[data-ptg-ps-count]");
          var empty = this.results.querySelector(".ptg-ps__empty");
          if (this.status) {
            this.status.textContent = empty
              ? empty.textContent.trim()
              : countEl
                ? (PTG.strings.searchResults || "[number]").replace(
                    "[number]",
                    String(Number(countEl.getAttribute("data-ptg-ps-count")) || 0)
                  )
                : "";
          }
          this.activeIndex = -1;
          this.input.removeAttribute("aria-activedescendant");
          if (html) this.open();
          else this.close();
        }

        open() {
          this.results.hidden = false;
          this.input.setAttribute("aria-expanded", "true");
          this.classList.add("is-open");
        }

        close() {
          this.results.hidden = true;
          this.input.setAttribute("aria-expanded", "false");
          this.input.removeAttribute("aria-activedescendant");
          this.classList.remove("is-open");
          this.activeIndex = -1;
        }
      }
    );
  }

  /* ================================================================== */
  /* Announcement bar                                                    */
  /* ================================================================== */
  function initAnnouncement(root) {
    if (!root || root.__ptgAnn) return;
    root.__ptgAnn = true;
    var slides = root.querySelectorAll("[data-ptg-ann-slide]");
    var prev = root.querySelector("[data-ptg-ann-prev]");
    var next = root.querySelector("[data-ptg-ann-next]");
    var interval = Number(root.getAttribute("data-interval")) || 5000;
    var autoplay = root.getAttribute("data-autoplay") === "true" && !PTG.reducedMotion();
    var index = 0;
    var timer = null;
    var paused = false;

    function show(i) {
      if (!slides.length) return;
      index = (i + slides.length) % slides.length;
      slides.forEach(function (s, n) {
        var active = n === index;
        s.classList.toggle("is-active", active);
        s.setAttribute("aria-hidden", active ? "false" : "true");
        var link = s.querySelector("a");
        if (link) link.tabIndex = active ? 0 : -1;
      });
    }
    function start() {
      stop();
      if (autoplay && slides.length > 1 && !paused) {
        timer = setInterval(function () {
          show(index + 1);
        }, interval);
      }
    }
    function stop() {
      if (timer) clearInterval(timer);
      timer = null;
    }

    if (prev) prev.addEventListener("click", function () { show(index - 1); start(); });
    if (next) next.addEventListener("click", function () { show(index + 1); start(); });
    root.addEventListener("mouseenter", function () { paused = true; stop(); });
    root.addEventListener("mouseleave", function () { paused = false; start(); });
    root.addEventListener("focusin", function () { paused = true; stop(); });
    root.addEventListener("focusout", function (e) {
      if (!root.contains(e.relatedTarget)) { paused = false; start(); }
    });
    root.addEventListener("shopify:block:select", function (e) {
      var i = Array.prototype.indexOf.call(slides, e.target);
      if (i > -1) { paused = true; stop(); show(i); }
    });
    start();

    root.querySelectorAll("[data-ptg-countdown]").forEach(initCountdown);
  }

  /* "YYYY-MM-DD HH:MM" in the store's time zone (data-tz = +HHMM) */
  function parseStoreDate(str, tz) {
    var m = String(str).trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/);
    if (!m) return null;
    var tzm = String(tz || "+0000").match(/^([+-])(\d{2})(\d{2})$/);
    var offsetMin = tzm ? (tzm[1] === "-" ? -1 : 1) * (Number(tzm[2]) * 60 + Number(tzm[3])) : 0;
    var utc = Date.UTC(
      Number(m[1]), Number(m[2]) - 1, Number(m[3]),
      Number(m[4] || 23), Number(m[5] || 59), m[4] ? 0 : 59
    );
    return utc - offsetMin * 60000;
  }

  function initCountdown(el) {
    var end = parseStoreDate(el.getAttribute("data-ptg-countdown"), el.getAttribute("data-tz"));
    if (!end) return;
    var units = {};
    el.querySelectorAll("[data-unit]").forEach(function (u) {
      units[u.getAttribute("data-unit")] = u;
    });
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    function tick() {
      var diff = end - Date.now();
      if (diff <= 0) {
        el.hidden = true;
        clearInterval(t);
        return;
      }
      el.hidden = false;
      var s = Math.floor(diff / 1000);
      if (units.d) units.d.textContent = pad(Math.floor(s / 86400));
      if (units.h) units.h.textContent = pad(Math.floor((s % 86400) / 3600));
      if (units.m) units.m.textContent = pad(Math.floor((s % 3600) / 60));
      if (units.s) units.s.textContent = pad(s % 60);
    }
    var t = setInterval(tick, 1000);
    tick();
  }

  /* ================================================================== */
  /* Boot + theme editor support                                         */
  /* ================================================================== */
  function boot(scope) {
    (scope || document).querySelectorAll("[data-ptg-header]").forEach(initHeader);
    (scope || document).querySelectorAll("[data-ptg-mobile-nav]").forEach(initMobileNav);
    (scope || document).querySelectorAll("[data-ptg-announcement]").forEach(initAnnouncement);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { boot(); });
  } else {
    boot();
  }
  document.addEventListener("shopify:section:load", function (e) {
    boot(e.target);
  });
})();
