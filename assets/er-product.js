/* Product page extras: price on the Add to cart button, note under it, mobile
   sticky bar, engraving colour that follows the chosen metal. */
(function () {
  "use strict";
  if (!window.customElements || customElements.get("er-product-tools")) return;

  customElements.define("er-product-tools", class extends HTMLElement {
    connectedCallback() {
      this.button = document.querySelector('.product-form__submit[name="add"]');
      if (!this.button) return;
      this.form = this.button.form;
      this.variants = JSON.parse(this.querySelector("[data-er-variants]").textContent);
      this.bar = this.querySelector("[data-er-buybar]");

      var note = this.querySelector("template[data-er-note]");
      var productForm = this.button.closest("product-form");
      if (note && productForm && !productForm.parentElement.querySelector(".er-note")) {
        productForm.parentElement.style.flexDirection = "column";
        productForm.after(note.content.cloneNode(true));
      }

      this.sync = () => {
        var variant = this.variants[this.form.querySelector('[name="id"]').value];
        var label = this.button.querySelector(":scope > span");
        if (label) {
          if (variant && variant.available) label.setAttribute("data-er-price", variant.price);
          else label.removeAttribute("data-er-price");
        }
        if (this.bar && variant) this.bar.querySelector("[data-er-price]").textContent = variant.price;
        this.tintEngraving();
      };
      this.onChange = () => { setTimeout(this.sync, 0); setTimeout(this.sync, 500); };
      document.addEventListener("change", this.onChange);
      this.sync();

      if (this.bar) {
        // A scroll check, not an observer: an observer misses a jump past the button
        var queued = false;
        this.onScroll = () => {
          if (queued) return;
          queued = true;
          requestAnimationFrame(() => {
            queued = false;
            var passed = this.button.getBoundingClientRect().bottom < 0;
            this.bar.hidden = !passed;
            document.body.classList.toggle("er-buybar-on", passed);
          });
        };
        window.addEventListener("scroll", this.onScroll, { passive: true });
        this.onScroll();
        this.bar.querySelector("[data-er-buy]").addEventListener("click", () => this.buy());
      }
    }
    disconnectedCallback() {
      document.removeEventListener("change", this.onChange);
      window.removeEventListener("scroll", this.onScroll);
      document.body.classList.remove("er-buybar-on");
    }
    /* Missing required personalisation: go to it. Otherwise press the real button. */
    buy() {
      var empty = Array.from(document.querySelectorAll("[data-ptg-rb-engraving][data-required] [data-ptg-rb-eng-input]")).find((i) => !i.value.trim());
      if (empty || this.button.disabled) {
        (empty || this.button).scrollIntoView({ behavior: "smooth", block: "center" });
        if (empty) empty.focus({ preventScroll: true });
        return;
      }
      this.button.click();
    }
    tintEngraving() {
      var chosen = Array.from(document.querySelectorAll(".ptg-rb-sw--color .ptg-rb-sw__input:checked + .ptg-rb-sw__chip"))
        .map((chip) => chip.style.getPropertyValue("--ptg-rb-sw-color").trim())
        .filter(Boolean)[0];
      if (!chosen) return;
      // A darker shade of the metal, so the text reads like an engraving
      var targets = document.querySelectorAll("[data-ptg-rb-engraving], .ptg-rb-zoom");
      targets.forEach((el) => el.style.setProperty("--ptg-rb-eng-color", "color-mix(in srgb, " + chosen + " 40%, #2a1a05)"));
    }
  });
})();
