/* PrintToGift: the offer shown after "Add to bag", before checkout: the same design on the other products, one tap to add.
   The discount itself lives in Shopify (a buy X get Y code). The theme settings only name it and give its end time, so
   nothing here can change a price; an ended code is refused by Shopify whatever this page shows. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = () => (PTG.catalog.routes && PTG.catalog.routes.root) || '/';
  const path = (p) => root().replace(/\/$/, '') + p;

  /** The running offer for a first purchase of `kind`, or null. Ends at a fixed moment, so a refresh cannot restart it. */
  function offer(kind) {
    const o = PTG.catalog.offer || {};
    if (!o.code || !(o.pct > 0) || !(o.ends * 1000 > Date.now())) return null;
    return { code: o.code + '-' + kind.toUpperCase(), pct: o.pct, ends: o.ends * 1000 };
  }
  const endLabel = (ms) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(ms) + ' Sydney time';
  function left(ms) {
    const s = Math.max(0, Math.floor((ms - Date.now()) / 1000)), d = Math.floor(s / 86400), two = (n) => String(n).padStart(2, '0');
    return (d ? d + 'd ' : '') + two(Math.floor(s / 3600) % 24) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
  }

  /**
   * api: { first, items: [{ kind, name, options: [{ key, label, values, ask }], start }], variant(kind, pick), preview(kind, pick),
   *        soft(kind, pick), add(kind, pick, progress) -> Promise }
   */
  function render(box, api) {
    const state = api.items.map((it) => ({ it, pick: Object.assign({}, it.start), added: false, busy: false, msg: '' }));
    let timer = 0;
    const discounted = () => state.some((s) => s.added && s.discounted);
    const ready = (s) => s.it.options.every((o) => !o.ask || s.pick[o.key]);
    box.innerHTML = '<h3 class="ptg-cf__h">Add the same design</h3><p class="ptg-off__deal" data-off-deal></p><div class="ptg-off__list">' +
      state.map((s, i) => '<div class="ptg-off__item" data-off="' + i + '"><div class="ptg-off__pic" data-off-pic></div><div class="ptg-off__info"><b>' + esc(s.it.name) + '</b>' +
        s.it.options.map((o) => '<select data-off-opt="' + esc(o.key) + '" aria-label="' + esc(s.it.name + ' ' + o.label) + '">' + (o.ask ? '<option value="">Choose ' + esc(o.label.toLowerCase()) + '</option>' : '') +
          o.values.map((v) => '<option value="' + esc(v) + '"' + (s.pick[o.key] === v ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>').join('') +
        '<p class="ptg-off__price" data-off-price></p><p class="ptg-cf__err" data-off-msg role="status"></p><button type="button" data-off-add></button></div></div>').join('') + '</div>';
    const card = (i) => box.querySelector('[data-off="' + i + '"]');
    const go = () => box.closest('.ptg-cf') && box.closest('.ptg-cf').querySelector('[data-cf-checkout]');

    function picture(i) {
      const holder = card(i).querySelector('[data-off-pic]'); holder.textContent = '';
      try { holder.appendChild(api.preview(state[i].it.kind, state[i].pick)); } catch (e) { console.error('PTG offer preview failed', e); }
    }
    function paint() {
      const o = offer(api.first), used = discounted();
      box.querySelector('[data-off-deal]').innerHTML = o
        ? '<b>' + o.pct + '% off one of these</b>' + (used ? ' applied.' : '') + '<br>Offer ends ' + esc(endLabel(o.ends)) + ' · <span data-off-left>' + left(o.ends) + '</span>'
        : (box.dataset.hadOffer ? 'The offer has ended. Regular prices apply.' : 'Same design, re-fitted and printed for each.');
      if (o) box.dataset.hadOffer = '1';
      state.forEach((s, i) => {
        const v = api.variant(s.it.kind, s.pick), el = card(i);
        const all = !ready(s) ? api.from(s.it.kind) : null;
        const price = v && ready(s) ? v.price : all;
        const off = o && !used ? Math.floor((price * o.pct) / 100) : 0;
        el.querySelector('[data-off-price]').innerHTML = price == null ? 'Sold out' : (ready(s) ? '' : 'From ') + (off ? '<s>' + PTG.money(price) + '</s> <b>' + PTG.money(price - off) + '</b> <em>Save ' + PTG.money(off) + '</em>' : '<b>' + PTG.money(price) + '</b>');
        const btn = el.querySelector('[data-off-add]');
        btn.disabled = s.busy || s.added || !ready(s) || !v || !v.available;
        if (!s.busy) btn.textContent = s.added ? 'Added ✓' : ready(s) && (!v || !v.available) ? 'Sold out' : 'Add';
        el.querySelectorAll('select').forEach((x) => { x.disabled = s.busy || s.added; });
        el.querySelector('[data-off-msg]').textContent = s.msg || (ready(s) && !s.added && api.soft(s.it.kind, s.pick) ? PTG.studio.SOFT_MSG : '');
      });
      const link = go();
      if (link) {
        link.href = o && used ? path('/discount/' + encodeURIComponent(o.code)) + '?redirect=' + encodeURIComponent(path('/checkout')) : path('/checkout');
        link.textContent = state.some((s) => s.added) ? 'Continue to checkout' : 'No thanks, continue to checkout';
      }
      clearInterval(timer);
      if (o) timer = setInterval(() => {
        if (!box.isConnected) return clearInterval(timer);
        if (o.ends <= Date.now()) return paint();
        const t = box.querySelector('[data-off-left]'); if (t) t.textContent = left(o.ends);
      }, 1000);
    }

    box.addEventListener('change', (e) => {
      const key = e.target.dataset.offOpt; if (!key) return;
      const i = +e.target.closest('[data-off]').dataset.off;
      state[i].pick[key] = e.target.value; state[i].msg = ''; picture(i); paint();
    });
    box.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-off-add]'); if (!btn) return;
      const i = +btn.closest('[data-off]').dataset.off, s = state[i];
      if (s.busy || s.added || !ready(s)) return;
      if (state.some((x) => x.busy)) { s.msg = 'One moment, still adding the last one.'; return paint(); }
      s.busy = true; s.msg = ''; btn.textContent = 'Adding…'; paint();
      try {
        const o = offer(api.first);
        // tell Shopify about the code first, so the bag shows the saving straight away
        let applied = false;
        if (o) applied = await fetch(path('/discount/' + encodeURIComponent(o.code)), { credentials: 'same-origin' }).then(() => true, () => false);
        await api.add(s.it.kind, s.pick, (m) => { btn.textContent = m; });
        s.added = true; s.discounted = applied || !!o; // the checkout link carries the code as well
      } catch (er) { console.error('PTG offer add failed', er); s.msg = er.message || 'Something went wrong. Please try again.'; }
      s.busy = false; paint();
    });

    state.forEach((s, i) => picture(i));
    paint();
  }

  PTG.offer = { render, current: offer };
})();
