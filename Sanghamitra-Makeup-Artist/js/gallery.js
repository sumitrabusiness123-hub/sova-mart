/* Gallery: category filters, masonry grid, lightbox with keyboard and swipe. */
(function () {
  'use strict';
  var root = document.querySelector('[data-gallery]');
  if (!root || !window.Site) return;
  var S = window.Site, esc = S.esc, safeUrl = S.safeUrl;
  var filtersEl = root.querySelector('.filters'), grid = root.querySelector('.masonry');
  var limit = parseInt(root.getAttribute('data-limit') || '0', 10);
  var items = [], shown = [], active = 'All', idx = 0, box = null, lastFocus = null;

  function build(c) {
    items = ((c.gallery && c.gallery.items) || []).filter(function (i) { return safeUrl(i.src); });
    var used = (c.gallery.categories || []).filter(function (cat) { return items.some(function (i) { return i.category === cat; }); });
    if (filtersEl) {
      filtersEl.innerHTML = ['All'].concat(used).map(function (cat) {
        return '<button type="button" aria-pressed="' + (cat === active) + '">' + esc(cat) + '</button>';
      }).join('');
      Array.prototype.forEach.call(filtersEl.children, function (b) {
        b.addEventListener('click', function () {
          active = b.textContent;
          Array.prototype.forEach.call(filtersEl.children, function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
          draw();
        });
      });
    }
    draw();
  }

  function draw() {
    shown = items.filter(function (i) { return active === 'All' || i.category === active; });
    if (limit) shown = shown.slice(0, limit);
    if (!shown.length) { grid.innerHTML = '<p class="empty-note">New photos for this category are coming soon.</p>'; return; }
    grid.innerHTML = shown.map(function (i, n) {
      return '<figure class="masonry__item"><button type="button" data-i="' + n + '" aria-label="Open photo: ' + esc(i.caption || i.alt) + '">' +
        '<img src="' + esc(safeUrl(i.src)) + '" alt="' + esc(i.alt) + '" loading="lazy" decoding="async"></button>' +
        (i.caption ? '<figcaption>' + esc(i.caption) + '</figcaption>' : '') + '</figure>';
    }).join('');
    Array.prototype.forEach.call(grid.querySelectorAll('button[data-i]'), function (b) {
      b.addEventListener('click', function () { open(parseInt(b.getAttribute('data-i'), 10)); });
    });
  }

  function open(i) {
    lastFocus = document.activeElement;
    idx = i;
    if (!box) {
      box = document.createElement('div');
      box.className = 'lightbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Photo viewer');
      box.innerHTML = '<img alt=""><p class="lightbox__caption"></p>' +
        '<button class="lightbox__btn lightbox__close" type="button" aria-label="Close">' + S.icon('close') + '</button>' +
        '<button class="lightbox__btn lightbox__prev" type="button" aria-label="Previous photo">' + S.icon('chev-left') + '</button>' +
        '<button class="lightbox__btn lightbox__next" type="button" aria-label="Next photo">' + S.icon('chev-right') + '</button>';
      document.body.appendChild(box);
      box.querySelector('.lightbox__close').addEventListener('click', close);
      box.querySelector('.lightbox__prev').addEventListener('click', function () { step(-1); });
      box.querySelector('.lightbox__next').addEventListener('click', function () { step(1); });
      box.addEventListener('click', function (e) { if (e.target === box) close(); });
      var x0 = null;
      box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      box.addEventListener('touchend', function (e) {
        if (x0 == null) return;
        var dx = e.changedTouches[0].clientX - x0; x0 = null;
        if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
      });
      document.addEventListener('keydown', function (e) {
        if (!box || box.hidden) return;
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
        if (e.key === 'Tab') { // keep focus inside
          var f = box.querySelectorAll('button'); var first = f[0], last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });
    }
    box.hidden = false;
    document.body.style.overflow = 'hidden';
    show();
    box.querySelector('.lightbox__close').focus();
  }
  function show() {
    var it = shown[idx];
    var img = box.querySelector('img');
    img.src = safeUrl(it.src); img.alt = it.alt || '';
    box.querySelector('.lightbox__caption').textContent = (it.caption || '') + '  ·  ' + (idx + 1) + ' / ' + shown.length;
  }
  function step(d) { idx = (idx + d + shown.length) % shown.length; show(); }
  function close() { box.hidden = true; document.body.style.overflow = ''; if (lastFocus) lastFocus.focus(); }

  if (S.content) build(S.content); else document.addEventListener('site:ready', function (e) { build(e.detail); });
})();
