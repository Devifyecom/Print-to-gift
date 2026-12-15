/* p2g-core: smooth-scroll for in-page anchors + header enhancement. Guarded, no globals besides window.p2gCore. */
(function () {
  if (window.p2gCore) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  function headerOffset() {
    var h = document.querySelector('.wt-header');
    return h ? h.getBoundingClientRect().height + 8 : 0;
  }
  function scrollToHash(hash) {
    var id = hash.replace(/^#/, '');
    if (!id) return false;
    var el = document.getElementById(id);
    if (!el) return false;
    var top = el.getBoundingClientRect().top + window.pageYOffset - headerOffset();
    window.scrollTo({ top: top, behavior: reduce.matches ? 'auto' : 'smooth' });
    if (el.tabIndex < 0) el.setAttribute('tabindex', '-1');
    try { el.focus({ preventScroll: true }); } catch (e) {}
    return true;
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href*="#"], [data-p2g-scroll]');
    if (!a) return;
    var href = a.getAttribute('data-p2g-scroll') || a.getAttribute('href') || '';
    var i = href.indexOf('#');
    if (i < 0) return;
    var path = href.slice(0, i);
    if (path && path !== window.location.pathname && path !== '') return;
    if (scrollToHash(href.slice(i))) {
      e.preventDefault();
      history.replaceState(null, '', href.slice(i));
    }
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-p2g-preset], [data-p2g-tier]');
    if (!a || !document.querySelector('[data-p2g-studio]')) return;
    e.preventDefault();
    var preset = a.getAttribute('data-p2g-preset'), tier = a.getAttribute('data-p2g-tier');
    if (preset) window.dispatchEvent(new CustomEvent('p2g:preset', { detail: { handle: preset, scroll: true } }));
    if (tier) window.dispatchEvent(new CustomEvent('p2g:tier', { detail: { qty: +tier, scroll: true } }));
  });
  function enhanceHeader() {
    var cfg = document.querySelector('[data-p2g-header-config]');
    var h = document.querySelector('.wt-header');
    if (!h) return;
    if (!cfg) { h.classList.remove('p2g-header-on'); return; }
    h.classList.add('p2g-header-on');
    h.style.setProperty('--p2g-bag-label', JSON.stringify(cfg.getAttribute('data-bag-label') || 'Gift Bag'));
  }
  document.addEventListener('DOMContentLoaded', enhanceHeader);
  document.addEventListener('shopify:section:load', enhanceHeader);
  document.addEventListener('shopify:section:unload', enhanceHeader);
  window.p2gCore = { scrollToHash: scrollToHash, enhanceHeader: enhanceHeader };
})();
