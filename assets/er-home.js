/* Video carousel: play-in-view, arrows, drag, and a player dialog.
   A custom element, so it re-initialises itself in the theme editor. */
(function () {
  "use strict";
  if (!window.customElements || customElements.get("er-video-row")) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  customElements.define("er-video-row", class extends HTMLElement {
    connectedCallback() {
      this.track = this.querySelector("[data-er-track]");
      this.dialog = this.querySelector(".er-player");
      this.player = this.dialog.querySelector("video");
      var prev = this.querySelector("[data-er-prev]");
      var next = this.querySelector("[data-er-next]");

      var arrows = () => {
        var max = this.track.scrollWidth - this.track.clientWidth;
        prev.hidden = this.track.scrollLeft < 8;
        next.hidden = this.track.scrollLeft > max - 8;
      };
      var step = (dir) => this.track.scrollBy({ left: dir * this.track.clientWidth * 0.8, behavior: reduced.matches ? "auto" : "smooth" });
      prev.addEventListener("click", () => step(-1));
      next.addEventListener("click", () => step(1));
      this.track.addEventListener("scroll", arrows, { passive: true });
      this.resize = new ResizeObserver(arrows);
      this.resize.observe(this.track);
      this.drag();

      // Muted previews: create the <video> only when a card is on screen
      if (!reduced.matches && !(navigator.connection && navigator.connection.saveData)) {
        this.watch = new IntersectionObserver((entries) => entries.forEach((entry) => {
          var button = entry.target;
          var video = button.querySelector("video");
          if (!entry.isIntersecting) { if (video) video.pause(); return; }
          if (!video) {
            video = document.createElement("video");
            video.muted = video.loop = video.playsInline = true;
            video.src = button.dataset.erVideo;
            video.addEventListener("playing", () => video.classList.add("is-on"));
            button.appendChild(video);
          }
          if (!this.dialog.open) video.play().catch(() => {});
        }), { threshold: 0.6 });
        this.querySelectorAll("[data-er-video]:not([disabled])").forEach((b) => this.watch.observe(b));
      }

      this.addEventListener("click", (e) => {
        var play = e.target.closest("[data-er-video]");
        if (play && !this.dragged) return this.open(play);
        if (e.target.closest("[data-er-close]") || e.target === this.dialog) this.dialog.close();
      });
      this.dialog.addEventListener("close", () => {
        this.player.pause();
        this.player.removeAttribute("src");
        this.player.load();
        document.documentElement.style.overflow = "";
      });
      // ptg-cart.js takes over the submit and opens the drawer, which would sit
      // under this modal dialog, so close the player once the click has submitted
      this.dialog.addEventListener("click", (e) => {
        if (e.target.closest("form button[type=submit]")) setTimeout(() => this.dialog.close(), 0);
      });
    }
    disconnectedCallback() {
      if (this.watch) this.watch.disconnect();
      if (this.resize) this.resize.disconnect();
      document.documentElement.style.overflow = "";
    }
    open(button) {
      this.querySelectorAll(".er-vcard__play video").forEach((v) => v.pause());
      var buy = this.dialog.querySelector("[data-er-buy]");
      var tpl = button.parentElement.querySelector("template[data-er-video-buy]");
      buy.replaceChildren();
      if (tpl) buy.appendChild(tpl.content.cloneNode(true));
      this.player.src = button.dataset.erVideo;
      document.documentElement.style.overflow = "hidden";
      this.dialog.showModal();
      this.player.play().catch(() => {});
    }
    /* Mouse drag; touch already scrolls natively */
    drag() {
      var startX, startLeft, down = false;
      this.track.addEventListener("pointerdown", (e) => {
        this.dragged = false;
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        down = true; startX = e.clientX; startLeft = this.track.scrollLeft;
      });
      this.track.addEventListener("pointermove", (e) => {
        if (!down) return;
        if (Math.abs(e.clientX - startX) > 6) { this.dragged = true; this.track.classList.add("is-dragging"); }
        if (this.dragged) this.track.scrollLeft = startLeft - (e.clientX - startX);
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => this.track.addEventListener(ev, () => {
        down = false;
        this.track.classList.remove("is-dragging");
      }));
      this.track.addEventListener("click", (e) => { if (this.dragged) e.preventDefault(); }, true);
      this.track.addEventListener("dragstart", (e) => e.preventDefault());
    }
  });
})();
