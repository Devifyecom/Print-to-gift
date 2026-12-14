/*
 * Print to Gift: collection page (sections/ptg-collection-grid.liquid).
 * - Filters + sort update the grid with the Section Rendering API and keep
 *   the URL in sync (pushState; back/forward re-render).
 * - Mobile (<990px): the filter sidebar becomes a focus-trapped drawer.
 * - "Load more" appends the next page; numbered pages swap in place.
 * Without JavaScript everything still works as plain GET forms and links.
 * Requires ptg-core.js.
 */
(function () {
  "use strict";

  var PTG = window.PTG;
  if (!PTG) return;

  var desktopQuery = window.matchMedia("(min-width: 990px)");

  /* data-drawer="always": filters stay a drawer on wide screens too */
  function isSidebar(root) {
    return desktopQuery.matches && root.getAttribute("data-drawer") !== "always";
  }

  function Collection(root) {
    this.root = root;
    this.sectionId = root.getAttribute("data-ptg-section-id");
    this.controller = null;
    this.drawerOpen = false;
    this.release = null;
    this.opener = null;
    this.priceTimer = null;
    this.lastHref = window.location.pathname + window.location.search;
    root.classList.add("is-js");
    this.bind();
  }

  Collection.prototype.q = function (sel) {
    return this.root.querySelector(sel);
  };

  /* ---------------------------------------------------------------- */
  /* Events (delegated: inner markup is replaced after each render)    */
  /* ---------------------------------------------------------------- */
  Collection.prototype.bind = function () {
    var self = this;
    var root = this.root;

    root.addEventListener("click", function (e) {
      var opener = e.target.closest("[data-ptg-filters-open]");
      if (opener) {
        e.preventDefault();
        self.openDrawer(opener);
        return;
      }
      if (e.target.closest("[data-ptg-filters-close]")) {
        e.preventDefault();
        self.closeDrawer();
        return;
      }
      var more = e.target.closest("[data-ptg-coll-more]");
      if (more) {
        e.preventDefault();
        self.loadMore(more);
        return;
      }
      var link = e.target.closest("a[data-ptg-filter-link]");
      if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault();
        var isPage = !!link.closest(".ptg-coll__pages, [data-ptg-coll-pages]");
        self.render(link.href, { scroll: isPage });
      }
    });

    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.matches("[data-ptg-sort]")) {
        var hidden = self.q("[data-ptg-filter-sort]");
        if (hidden) hidden.value = t.value;
        self.apply();
        return;
      }
      if (t.closest("[data-ptg-filter-form]")) {
        clearTimeout(self.priceTimer);
        self.apply();
      }
    });

    root.addEventListener("input", function (e) {
      if (!e.target.matches("[data-ptg-price]")) return;
      clearTimeout(self.priceTimer);
      self.priceTimer = setTimeout(function () {
        self.apply();
      }, 800);
    });

    root.addEventListener("submit", function (e) {
      var form = e.target;
      if (!form.matches("[data-ptg-filter-form], [data-ptg-sort-form]")) return;
      e.preventDefault();
      clearTimeout(self.priceTimer);
      var closing = self.drawerOpen;
      self.apply().then(function () {
        if (closing) self.closeDrawer();
      });
    });

    root.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && self.drawerOpen) {
        e.stopPropagation();
        self.closeDrawer();
      }
    });

    var onQuery = function () {
      if (isSidebar(self.root) && self.drawerOpen) self.closeDrawer({ restoreFocus: false });
    };
    if (desktopQuery.addEventListener) desktopQuery.addEventListener("change", onQuery);
    else if (desktopQuery.addListener) desktopQuery.addListener(onQuery);
  };

  /* ---------------------------------------------------------------- */
  /* URL building                                                     */
  /* ---------------------------------------------------------------- */
  Collection.prototype.currentParams = function () {
    var params = new URLSearchParams();
    var form = this.q("[data-ptg-filter-form]");
    if (form) {
      new FormData(form).forEach(function (value, key) {
        if (String(value).trim() !== "") params.append(key, value);
      });
    }
    var sort = this.q("[data-ptg-sort]");
    if (sort) params.set("sort_by", sort.value);
    return params;
  };

  Collection.prototype.apply = function () {
    var base = this.root.getAttribute("data-url") || window.location.pathname;
    var qs = this.currentParams().toString();
    return this.render(base + (qs ? "?" + qs : ""));
  };

  /* ---------------------------------------------------------------- */
  /* Section Rendering API                                            */
  /* ---------------------------------------------------------------- */
  Collection.prototype.fetchSection = function (url) {
    if (this.controller) this.controller.abort();
    var controller = "AbortController" in window ? new AbortController() : null;
    this.controller = controller;
    var u = new URL(url, window.location.origin);
    u.searchParams.set("section_id", this.sectionId);
    return fetch(u.toString(), {
      credentials: "same-origin",
      signal: controller ? controller.signal : undefined,
      headers: { Accept: "text/html" },
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.text();
    }).then(function (html) {
      return PTG.parseHTML(html);
    });
  };

  Collection.prototype.setBusy = function (busy) {
    var results = this.q("[data-ptg-coll-results]");
    this.root.classList.toggle("is-loading", busy);
    if (results) results.setAttribute("aria-busy", busy ? "true" : "false");
  };

  Collection.prototype.render = function (url, opts) {
    var self = this;
    opts = opts || {};
    this.setBusy(true);
    return this.fetchSection(url)
      .then(function (doc) {
        self.swap(doc);
        var clean = new URL(url, window.location.origin);
        clean.searchParams.delete("section_id");
        self.lastHref = clean.pathname + clean.search;
        if (opts.push !== false) {
          window.history.pushState({ ptgCollection: true }, "", self.lastHref);
        }
        if (opts.scroll) {
          var top = self.q("[data-ptg-coll-body], .ptg-coll__body");
          if (top) top.scrollIntoView({ behavior: PTG.reducedMotion() ? "auto" : "smooth", block: "start" });
        }
        PTG.emit("ptg:collection:updated", { url: url }, self.root);
      })
      .catch(function (err) {
        if (err && err.name === "AbortError") return;
        // fall back to a normal page load
        window.location.href = url;
      })
      .then(function () {
        self.setBusy(false);
      });
  };

  Collection.prototype.swap = function (doc) {
    var self = this;
    var src = doc.querySelector("[data-ptg-collection]");
    if (!src) throw new Error("Section missing");

    // remember which filter groups are open and what had focus
    var openGroups = {};
    this.root.querySelectorAll("[data-ptg-filter-group]").forEach(function (d) {
      openGroups[d.getAttribute("data-ptg-filter-group")] = d.open;
    });
    var active = document.activeElement;
    var focusId = active && this.root.contains(active) && active.id ? active.id : null;
    var groupsScroll = this.q(".ptg-coll__filters-panel");
    var scrollTop = groupsScroll ? groupsScroll.scrollTop : 0;

    [
      "[data-ptg-coll-count]",
      "[data-ptg-coll-active]",
      "[data-ptg-coll-results]",
      "[data-ptg-filter-groups]",
      "[data-ptg-show-results]",
      "[data-ptg-active-count]",
    ].forEach(function (sel) {
      var from = src.querySelector(sel);
      var to = self.q(sel);
      if (!from || !to) return;
      to.innerHTML = from.innerHTML;
      to.hidden = from.hidden;
    });

    // re-apply open groups the shopper toggled
    this.root.querySelectorAll("[data-ptg-filter-group]").forEach(function (d) {
      var key = d.getAttribute("data-ptg-filter-group");
      if (Object.prototype.hasOwnProperty.call(openGroups, key)) d.open = openGroups[key];
    });

    var srcSort = src.querySelector("[data-ptg-sort]");
    var sort = this.q("[data-ptg-sort]");
    if (srcSort && sort) sort.value = srcSort.value;
    var srcHidden = src.querySelector("[data-ptg-filter-sort]");
    var hidden = this.q("[data-ptg-filter-sort]");
    if (srcHidden && hidden) hidden.value = srcHidden.value;

    if (groupsScroll) groupsScroll.scrollTop = scrollTop;
    if (focusId) {
      var again = document.getElementById(focusId);
      if (again) again.focus({ preventScroll: true });
    }
  };

  /* ---------------------------------------------------------------- */
  /* Load more                                                        */
  /* ---------------------------------------------------------------- */
  Collection.prototype.loadMore = function (btn) {
    var self = this;
    if (btn.classList.contains("is-loading")) return;
    btn.classList.add("is-loading");
    btn.setAttribute("aria-disabled", "true");
    this.fetchSection(btn.href)
      .then(function (doc) {
        var grid = self.q("[data-ptg-coll-grid]");
        var newGrid = doc.querySelector("[data-ptg-coll-grid]");
        var wrap = self.q("[data-ptg-coll-more-wrap]");
        var newWrap = doc.querySelector("[data-ptg-coll-more-wrap]");
        if (!grid || !newGrid) throw new Error("Grid missing");
        var firstNew = null;
        Array.prototype.slice.call(newGrid.children).forEach(function (li) {
          var node = document.importNode(li, true);
          if (!firstNew) firstNew = node;
          grid.appendChild(node);
        });
        if (wrap) {
          if (newWrap) wrap.innerHTML = newWrap.innerHTML;
          else wrap.remove();
        }
        if (firstNew) {
          var link = firstNew.querySelector(".ptg-card__link, .er-card");
          if (link) link.focus({ preventScroll: true });
        }
        PTG.emit("ptg:collection:updated", { url: btn.href, append: true }, self.root);
      })
      .catch(function (err) {
        if (err && err.name === "AbortError") return;
        window.location.href = btn.href;
      });
  };

  /* ---------------------------------------------------------------- */
  /* Mobile filter drawer                                             */
  /* ---------------------------------------------------------------- */
  Collection.prototype.openDrawer = function (opener) {
    if (this.drawerOpen || isSidebar(this.root)) return;
    var wrap = this.q("[data-ptg-filters]");
    var panel = this.q("[data-ptg-filters-panel]");
    if (!wrap || !panel) return;
    this.drawerOpen = true;
    this.opener = opener || document.activeElement;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    wrap.classList.add("is-open");
    if (opener) opener.setAttribute("aria-expanded", "true");
    PTG.lockScroll();
    this.release = PTG.trapFocus(panel);
    requestAnimationFrame(function () {
      panel.focus({ preventScroll: true });
    });
  };

  Collection.prototype.closeDrawer = function (options) {
    if (!this.drawerOpen) return;
    var wrap = this.q("[data-ptg-filters]");
    var panel = this.q("[data-ptg-filters-panel]");
    this.drawerOpen = false;
    if (wrap) wrap.classList.remove("is-open");
    if (panel) {
      panel.removeAttribute("role");
      panel.removeAttribute("aria-modal");
    }
    if (this.release) this.release();
    this.release = null;
    PTG.unlockScroll();
    var opener = this.q("[data-ptg-filters-open]");
    if (opener) opener.setAttribute("aria-expanded", "false");
    if (!(options && options.restoreFocus === false) && opener) {
      requestAnimationFrame(function () {
        opener.focus({ preventScroll: true });
      });
    }
  };

  /* ---------------------------------------------------------------- */
  /* Boot                                                             */
  /* ---------------------------------------------------------------- */
  function init(scope) {
    (scope || document).querySelectorAll("[data-ptg-collection]").forEach(function (root) {
      if (!root.__ptgCollection) root.__ptgCollection = new Collection(root);
    });
  }

  window.addEventListener("popstate", function () {
    document.querySelectorAll("[data-ptg-collection]").forEach(function (root) {
      var c = root.__ptgCollection;
      if (c && c.lastHref !== window.location.pathname + window.location.search) {
        c.render(window.location.href, { push: false });
      }
    });
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { init(); });
  } else {
    init();
  }
  document.addEventListener("shopify:section:load", function (e) {
    init(e.target);
  });

  PTG.Collection = Collection;
})();
