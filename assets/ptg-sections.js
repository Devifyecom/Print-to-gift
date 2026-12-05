/*
 * Print to Gift: shared section behaviour.
 * FAQ accordions, video lightbox, masonry review sorting / "show more",
 * photo-guide links, scroll-to-customizer links.
 * Requires ptg-core.js. Horizontal scrollers are handled by PTG.initScrollers.
 */
(function () {
  "use strict";

  var PTG = window.PTG;
  if (!PTG || !PTG.dialog) return;

  /* ------------------------------------------------------------------ */
  /* FAQ accordion                                                        */
  /* ------------------------------------------------------------------ */
  function setFaq(item, open) {
    var btn = item.querySelector("[data-ptg-faq-btn]");
    var panel = item.querySelector(".ptg-faq__panel");
    item.classList.toggle("is-open", open);
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (panel) {
      if (open) panel.removeAttribute("inert");
      else panel.setAttribute("inert", "");
    }
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-ptg-faq-btn]");
    if (!btn) return;
    var faq = btn.closest("[data-ptg-faq]");
    var item = btn.closest(".ptg-faq__item");
    var open = !item.classList.contains("is-open");
    if (open && faq && faq.getAttribute("data-single") === "true") {
      faq.querySelectorAll(".ptg-faq__item.is-open").forEach(function (other) {
        if (other !== item) setFaq(other, false);
      });
    }
    setFaq(item, open);
  });

  /* ------------------------------------------------------------------ */
  /* Scroll to the customizer (FAQ / How it works CTAs)                   */
  /* ------------------------------------------------------------------ */
  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-ptg-scroll-customizer]");
    if (!link || link.getAttribute("href") !== "#customize") return;
    var target = document.getElementById("customize") || document.querySelector("[data-ptg-customizer]");
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: PTG.reducedMotion() ? "auto" : "smooth", block: "start" });
    var focusable = document.querySelector("[data-ptg-customizer] .ptg-option__input:not(:disabled)");
    if (focusable) focusable.focus({ preventScroll: true });
  });

  /* ------------------------------------------------------------------ */
  /* Photo guide links                                                    */
  /* ------------------------------------------------------------------ */
  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-ptg-photo-guide-open]");
    if (!link) return;
    var modal = document.querySelector("[data-ptg-photo-guide]");
    if (!modal) return; // follow the fallback page link
    e.preventDefault();
    PTG.dialog(modal).open(link);
  });

  /* ------------------------------------------------------------------ */
  /* Video lightbox (Shopify video, MP4, YouTube, TikTok); load on click  */
  /* ------------------------------------------------------------------ */
  function youtubeId(url) {
    var m = String(url).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
    return m ? m[1] : null;
  }
  function tiktokId(url) {
    var m = String(url).match(/video\/(\d+)/);
    return m ? m[1] : null;
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-ptg-video-open]");
    if (!btn) return;
    var box = document.getElementById("PtgVideoLightbox");
    if (!box) return;
    var stage = box.querySelector("[data-ptg-video-stage]");
    var type = btn.getAttribute("data-type");
    var src = btn.getAttribute("data-src");
    var html = "";
    var label = PTG.escapeHTML(btn.getAttribute("aria-label") || "");

    if (type === "shopify") {
      var tpl = btn.parentElement.querySelector("template[data-ptg-video-template]");
      if (tpl) html = tpl.innerHTML;
    } else if (type === "youtube") {
      var yid = youtubeId(src);
      if (yid) {
        html =
          '<iframe class="ptg-video-lightbox__media" src="https://www.youtube-nocookie.com/embed/' + yid +
          '?autoplay=1&rel=0&playsinline=1" title="' + label +
          '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';
      }
    } else if (type === "tiktok") {
      var tid = tiktokId(src);
      if (tid) {
        html =
          '<iframe class="ptg-video-lightbox__media ptg-video-lightbox__media--tiktok" src="https://www.tiktok.com/embed/v2/' + tid +
          '" title="' + label + '" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>';
      }
    } else if (type === "mp4" && /^https?:\/\//i.test(src)) {
      html =
        '<video class="ptg-video-lightbox__media" src="' + PTG.escapeHTML(src) +
        '" controls autoplay playsinline preload="metadata"></video>';
    }
    if (!html) {
      if (src) window.open(src, "_blank", "noopener");
      return;
    }
    stage.innerHTML = html;
    var dlg = PTG.dialog(box);
    if (!box.__ptgVideoBound) {
      box.__ptgVideoBound = true;
      box.addEventListener("ptg:close", function () {
        // stop playback and free the player
        setTimeout(function () {
          stage.innerHTML = "";
        }, 250);
      });
    }
    dlg.open(btn);
  });

  /* ------------------------------------------------------------------ */
  /* Masonry reviews: sort + show more                                    */
  /* ------------------------------------------------------------------ */
  function initReviews(root) {
    if (root.__ptgReviews) return;
    root.__ptgReviews = true;
    var grid = root.querySelector("[data-ptg-reviews-grid]");
    if (!grid) return;
    var pageSize = Number(root.getAttribute("data-page-size")) || 8;
    var shown = pageSize;
    var moreWrap = root.querySelector("[data-ptg-reviews-more-wrap]");
    var moreBtn = root.querySelector("[data-ptg-reviews-more]");
    var cards = Array.prototype.slice.call(grid.querySelectorAll("[data-ptg-review]"));

    function paginate() {
      var list = Array.prototype.slice.call(grid.children);
      list.forEach(function (c, i) {
        c.hidden = i >= shown;
      });
      if (moreWrap) moreWrap.hidden = list.length <= shown;
    }

    function sortBy(mode) {
      var sorted = cards.slice().sort(function (a, b) {
        var ao = Number(a.getAttribute("data-order"));
        var bo = Number(b.getAttribute("data-order"));
        if (mode === "photos") {
          var d = Number(b.getAttribute("data-photo")) - Number(a.getAttribute("data-photo"));
          return d || ao - bo;
        }
        if (mode === "highest") {
          var r = Number(b.getAttribute("data-rating")) - Number(a.getAttribute("data-rating"));
          return r || ao - bo;
        }
        // most recent: by date desc when dates exist, else original order
        var ad = a.getAttribute("data-date") || "";
        var bd = b.getAttribute("data-date") || "";
        if (ad !== bd) return bd < ad ? -1 : 1;
        return ao - bo;
      });
      sorted.forEach(function (c) {
        grid.appendChild(c);
      });
      shown = pageSize;
      paginate();
    }

    root.querySelectorAll("[data-ptg-sort]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        root.querySelectorAll("[data-ptg-sort]").forEach(function (b) {
          var on = b === btn;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        sortBy(btn.getAttribute("data-ptg-sort"));
      });
    });

    if (moreBtn) {
      moreBtn.addEventListener("click", function () {
        var firstNew = grid.children[shown];
        shown += pageSize;
        paginate();
        if (firstNew) {
          var focusable = firstNew.querySelector("a") || firstNew;
          if (focusable === firstNew) firstNew.tabIndex = -1;
          focusable.focus({ preventScroll: true });
        }
      });
    }
    sortBy("recent");
  }

  /* ------------------------------------------------------------------ */
  /* Social-proof marquee: pause button (WCAG 2.2.2) + pause off-screen   */
  /* ------------------------------------------------------------------ */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-ptg-marquee-toggle]");
    if (!btn) return;
    var root = btn.closest("[data-ptg-marquee]");
    if (!root) return;
    var paused = !root.classList.contains("is-paused");
    root.classList.toggle("is-paused", paused);
    btn.setAttribute("aria-pressed", paused ? "true" : "false");
    btn.setAttribute("aria-label", btn.getAttribute(paused ? "data-label-play" : "data-label-pause") || "");
  });

  var marqueeObserver =
    "IntersectionObserver" in window
      ? new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            entry.target.classList.toggle("is-offscreen", !entry.isIntersecting);
          });
        })
      : null;

  function initMarquee(root) {
    if (root.__ptgMarquee) return;
    root.__ptgMarquee = true;
    if (marqueeObserver) marqueeObserver.observe(root);
  }

  function boot(scope) {
    (scope || document).querySelectorAll("[data-ptg-reviews]").forEach(initReviews);
    (scope || document).querySelectorAll("[data-ptg-marquee]").forEach(initMarquee);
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
