/* Redesign chrome: announcement rotation, header dropdowns, footer accordions.
   Custom elements, so they re-initialise by themselves in the theme editor. */
(function () {
  "use strict";
  if (!window.customElements || customElements.get("er-header")) return;

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  customElements.define("er-announcement", class extends HTMLElement {
    connectedCallback() {
      this.slides = Array.from(this.querySelectorAll("[data-er-slide]"));
      this.index = 0;
      this.show(0);
      this.onSelect = (e) => {
        var i = this.slides.indexOf(e.target);
        if (i > -1) { this.stop(); this.show(i); }
      };
      this.addEventListener("shopify:block:select", this.onSelect);
      this.addEventListener("shopify:block:deselect", () => this.start());
      ["mouseenter", "focusin"].forEach((ev) => this.addEventListener(ev, () => this.stop()));
      ["mouseleave", "focusout"].forEach((ev) => this.addEventListener(ev, () => this.start()));
      this.start();
    }
    disconnectedCallback() { this.stop(); }
    show(i) {
      this.index = i;
      this.slides.forEach((slide, n) => {
        slide.classList.toggle("is-active", n === i);
        slide.inert = n !== i;
      });
    }
    start() {
      this.stop();
      if (this.slides.length < 2 || reduced.matches) return;
      var ms = (Number(this.dataset.interval) || 5) * 1000;
      this.timer = setInterval(() => this.show((this.index + 1) % this.slides.length), ms);
    }
    stop() { clearInterval(this.timer); }
  });

  customElements.define("er-header", class extends HTMLElement {
    connectedCallback() {
      this.section = this.closest(".shopify-section");
      this.items = Array.from(this.querySelectorAll("[data-er-dropdown]"));
      var hover = window.matchMedia("(hover: hover)");

      this.items.forEach((item) => {
        var link = item.querySelector(".er-nav__link");
        var timer;
        item.addEventListener("mouseenter", () => { clearTimeout(timer); this.toggle(item, true); });
        item.addEventListener("mouseleave", () => { timer = setTimeout(() => this.toggle(item, false), 200); });
        item.addEventListener("focusin", () => this.toggle(item, true));
        item.addEventListener("focusout", (e) => { if (!item.contains(e.relatedTarget)) this.toggle(item, false); });
        item.addEventListener("keydown", (e) => {
          if (e.key !== "Escape") return;
          link.focus();
          this.toggle(item, false);
        });
        // Touch at desktop width: first tap opens, second follows the link
        link.addEventListener("click", (e) => {
          if (!hover.matches && !item.classList.contains("is-open")) {
            e.preventDefault();
            this.toggle(item, true);
          }
        });
      });

      this.onDocClick = (e) => {
        this.items.forEach((item) => { if (!item.contains(e.target)) this.toggle(item, false); });
        if (e.target.closest("[data-er-search-open]") && this.section && this.section.contains(e.target)) {
          setTimeout(() => {
            var input = this.section.querySelector(".er-search input[type=search]");
            if (input) input.focus();
          }, 60);
        }
      };
      this.onScroll = () => this.classList.toggle("is-scrolled", window.scrollY > 8);
      document.addEventListener("click", this.onDocClick);
      window.addEventListener("scroll", this.onScroll, { passive: true });
      this.onScroll();
    }
    disconnectedCallback() {
      document.removeEventListener("click", this.onDocClick);
      window.removeEventListener("scroll", this.onScroll);
    }
    toggle(item, open) {
      if (open) this.items.forEach((other) => { if (other !== item) this.toggle(other, false); });
      item.classList.toggle("is-open", open);
      item.querySelector(".er-nav__link").setAttribute("aria-expanded", open ? "true" : "false");
    }
  });

  customElements.define("er-footer", class extends HTMLElement {
    connectedCallback() {
      this.query = window.matchMedia("(min-width: 750px)");
      this.cols = Array.from(this.querySelectorAll("[data-er-footer-col]"));
      this.sync = () => this.cols.forEach((col) => { col.open = this.query.matches; });
      this.cols.forEach((col) => col.querySelector("summary").addEventListener("click", (e) => {
        if (this.query.matches) e.preventDefault();
      }));
      this.query.addEventListener("change", this.sync);
      this.sync();
    }
    disconnectedCallback() { this.query.removeEventListener("change", this.sync); }
  });
})();
