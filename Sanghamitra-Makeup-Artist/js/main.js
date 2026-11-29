/* Sanghamitra Makeup Artist: shared site script.
   Loads content (admin-managed API first, static JSON as fallback) and renders every section. */
(function () {
  'use strict';
  document.documentElement.classList.add('js');

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // Only allow relative asset paths or http(s) URLs in src/href built from content.
  var safeUrl = function (u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^(https?:)?\/\//i.test(u) || /^[a-z0-9_./-]+$/i.test(u)) return u;
    return '';
  };
  var icon = function (id) { return '<svg aria-hidden="true"><use href="#i-' + id + '"></use></svg>'; };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function loadContent() {
    var fromJson = function () { return fetch('data/content.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }); };
    return fetch('api/content.php', { cache: 'no-cache', headers: { Accept: 'application/json' } })
      .then(function (r) {
        var type = r.headers.get('content-type') || '';
        if (!r.ok || type.indexOf('json') === -1) throw new Error('no api');
        return r.json();
      })
      .catch(fromJson);
  }

  var Site = window.Site = {
    esc: esc, safeUrl: safeUrl, icon: icon,
    content: null,
    ready: null,
    waLink: function (text) {
      var n = (Site.content && Site.content.site.whatsapp) || '917679019032';
      return 'https://wa.me/' + encodeURIComponent(n) + (text ? '?text=' + encodeURIComponent(text) : '');
    }
  };

  /* ---------- Site-wide bindings ---------- */
  function bindSite(c) {
    var s = c.site;
    var tel = 'tel:' + s.phone.replace(/[^+\d]/g, '');
    $$('[data-bind="phone"]').forEach(function (el) { el.textContent = s.phone; });
    $$('[data-bind="followers"]').forEach(function (el) { el.textContent = s.followers; });
    $$('[data-bind="tagline"]').forEach(function (el) { el.textContent = s.tagline; });
    $$('[data-bind="email"]').forEach(function (el) { el.textContent = s.email; el.href = 'mailto:' + s.email; });
    $$('[data-bind="address"]').forEach(function (el) { el.textContent = s.address; });
    $$('[data-show-if]').forEach(function (el) {
      var key = el.getAttribute('data-show-if').split('.');
      var v = c[key[0]] && c[key[0]][key[1]];
      el.hidden = !v;
    });
    $$('[data-href="tel"]').forEach(function (a) { a.href = tel; });
    $$('[data-href="whatsapp"]').forEach(function (a) {
      a.href = Site.waLink(a.getAttribute('data-wa-text') || 'Hello Sanghamitra! I would like to book a makeup appointment.');
    });
    $$('[data-href="map"]').forEach(function (a) { a.href = safeUrl(s.mapUrl) || '#'; });
    ['facebook', 'instagram', 'youtube'].forEach(function (k) {
      var url = safeUrl(c.social[k]);
      $$('[data-social="' + k + '"]').forEach(function (a) { if (url) { a.href = url; a.hidden = false; } else { a.hidden = true; } });
    });
    $$('[data-bind="logo"]').forEach(function (img) { var u = safeUrl(s.logo); if (u) img.src = u; });
    var y = $('[data-bind="year"]'); if (y) y.textContent = new Date().getFullYear();
    if (document.body.hasAttribute('data-home') && c.seo) {
      if (c.seo.title) document.title = c.seo.title;
      var d = $('meta[name="description"]'); if (d && c.seo.description) d.setAttribute('content', c.seo.description);
    }
  }

  /* ---------- Section renderers ---------- */
  var R = {};

  R.hero = function (el, c) {
    var slides = (c.hero || []).filter(function (h) { return safeUrl(h.src); });
    if (!slides.length) { el.hidden = true; return; }
    el.innerHTML =
      '<div class="slider__track" tabindex="0" aria-label="Bridal photography">' +
      slides.map(function (h, i) {
        var sm = h.src.replace(/\.webp$/, '-sm.webp');
        var srcset = /assets\/images\/hero\//.test(h.src) && h.src.indexOf('/uploads/') === -1
          ? ' srcset="' + esc(sm) + ' 640w, ' + esc(h.src) + ' 1200w" sizes="(max-width: 720px) 80vw, 33vw"' : '';
        return '<figure class="slide" aria-roledescription="slide" aria-label="' + (i + 1) + ' of ' + slides.length + '">' +
          '<img src="' + esc(safeUrl(h.src)) + '"' + srcset + ' alt="' + esc(h.alt) + '"' + (i > 2 ? ' loading="lazy"' : ' fetchpriority="high"') + ' decoding="async"></figure>';
      }).join('') + '</div>' +
      '<button class="slider__btn slider__btn--prev" type="button" aria-label="Previous photo">' + icon('chev-left') + '</button>' +
      '<button class="slider__btn slider__btn--next" type="button" aria-label="Next photo">' + icon('chev-right') + '</button>' +
      '<div class="slider__dots" role="group" aria-label="Choose photo">' +
      slides.map(function (_, i) { return '<button type="button" aria-label="Photo ' + (i + 1) + '"></button>'; }).join('') + '</div>';
    initSlider(el);
  };

  function initSlider(el) {
    var track = $('.slider__track', el), items = $$('.slide', el), dots = $$('.slider__dots button', el);
    var current = 0, timer = null;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var go = function (i) {
      current = (i + items.length) % items.length;
      track.scrollTo({ left: items[current].offsetLeft - track.offsetLeft - parseFloat(getComputedStyle(track).paddingLeft), behavior: reduce ? 'auto' : 'smooth' });
    };
    var mark = function () {
      var x = track.scrollLeft, best = 0, d = Infinity;
      items.forEach(function (it, i) { var dd = Math.abs(it.offsetLeft - track.offsetLeft - parseFloat(getComputedStyle(track).paddingLeft) - x); if (dd < d) { d = dd; best = i; } });
      current = best;
      dots.forEach(function (b, i) { b.setAttribute('aria-current', i === best ? 'true' : 'false'); });
    };
    var maxed = function () { return track.scrollLeft + track.clientWidth >= track.scrollWidth - 4; };
    var next = function () { go(maxed() ? 0 : current + 1); };
    $('.slider__btn--prev', el).addEventListener('click', function () { go(current - 1); restart(); });
    $('.slider__btn--next', el).addEventListener('click', function () { next(); restart(); });
    dots.forEach(function (b, i) { b.addEventListener('click', function () { go(i); restart(); }); });
    track.addEventListener('scroll', function () { window.requestAnimationFrame(mark); }, { passive: true });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); }
    });
    function restart() { if (reduce) return; clearInterval(timer); timer = setInterval(next, 4500); }
    el.addEventListener('mouseenter', function () { clearInterval(timer); });
    el.addEventListener('mouseleave', restart);
    el.addEventListener('focusin', function () { clearInterval(timer); });
    mark(); restart();
  }

  R.intro = function (el, c) {
    var q = $('[data-part="quote"]', el), list = $('[data-part="highlights"]', el);
    if (q) q.textContent = c.intro.quote;
    if (list) list.innerHTML = (c.intro.highlights || []).map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('');
  };

  R.services = function (el, c) {
    var limit = parseInt(el.getAttribute('data-limit') || '0', 10);
    var list = c.services || [];
    if (limit) {
      // Home page: lead with services that have photos.
      list = list.slice().sort(function (a, b) { return (b.image ? 1 : 0) - (a.image ? 1 : 0); }).slice(0, limit);
    }
    el.innerHTML = list.map(function (s) {
      var img = safeUrl(s.image);
      var initials = s.name.split(/\s+/).filter(function (w) { return /^[A-Z]/.test(w); }).slice(0, 2).map(function (w) { return w[0]; }).join('');
      var msg = 'Hello Sanghamitra! I would like to know more about ' + s.name + '.';
      return '<article class="service-card reveal">' +
        '<div class="service-card__media">' + (img
          ? '<img src="' + esc(img) + '" alt="' + esc(s.name) + ' by Sanghamitra Makeup Artist" loading="lazy" decoding="async">'
          : '<span class="service-card__monogram" aria-hidden="true">' + esc(initials) + '</span>') + '</div>' +
        '<div class="service-card__body"><h3>' + esc(s.name) + '</h3><p>' + esc(s.desc) + '</p>' +
        (s.price ? '<p class="service-card__price">Starting from &#8377;' + esc(s.price) + '</p>' : '') +
        '<a class="service-card__link" href="' + esc(Site.waLink(msg)) + '" target="_blank" rel="noopener">Enquire on WhatsApp ' + icon('arrow') + '</a></div></article>';
    }).join('');
  };

  R.packages = function (el, c) {
    el.innerHTML = (c.packages || []).map(function (p) {
      var msg = 'Hello Sanghamitra! I am interested in the ' + p.name + ' Package (starting from Rs. ' + p.price + ').';
      return '<article class="package reveal' + (p.featured ? ' package--featured' : '') + '">' +
        (p.featured ? '<span class="package__tag">Most loved</span>' : '') +
        '<h3>' + esc(p.name) + ' Package</h3>' +
        '<p class="package__price"><small>Starting from</small>&#8377;' + esc(p.price) + '</p>' +
        '<ul>' + (p.features || []).map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' +
        '<a class="btn ' + (p.featured ? 'btn--primary' : 'btn--gold') + '" href="' + esc(Site.waLink(msg)) + '" target="_blank" rel="noopener">' + icon('whatsapp') + 'Book this package</a></article>';
    }).join('');
    var note = el.parentElement && $('[data-part="packages-note"]', el.parentElement);
    if (note) note.textContent = c.packagesNote || '';
  };

  R.why = function (el, c) {
    el.innerHTML = (c.why || []).map(function (w) { return '<li class="reveal">' + icon('sparkle') + '<span>' + esc(w) + '</span></li>'; }).join('');
  };

  R.about = function (el, c) {
    var a = c.about;
    var photo = $('[data-part="photo"]', el); if (photo && safeUrl(a.photo)) photo.src = safeUrl(a.photo);
    var h = $('[data-part="heading"]', el); if (h) h.textContent = a.heading;
    var p = $('[data-part="paragraphs"]', el); if (p) p.innerHTML = (a.paragraphs || []).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('');
    ['philosophy', 'products', 'academy'].forEach(function (k) { var n = $('[data-part="' + k + '"]', el); if (n) n.textContent = a[k] || ''; });
  };

  R.features = function (el, c) {
    var f = (c.about.features || []);
    var academy = c.about.academyPhoto ? [{ image: c.about.academyPhoto, title: "Sanghamitra's Makeup Studio & Academy", text: c.about.academy }] : [];
    var all = academy.concat(f).filter(function (x) { return x.title; });
    if (!all.length) { el.hidden = true; return; }
    el.innerHTML = all.map(function (x, i) {
      var img = safeUrl(x.image);
      return '<div class="feature-row reveal"' + (i % 2 ? ' style="direction:rtl"' : '') + '>' +
        (img ? '<img style="direction:ltr" src="' + esc(img) + '" alt="' + esc(x.title) + '" loading="lazy" decoding="async">' : '<div></div>') +
        '<div class="feature-row__text" style="direction:ltr"><span class="eyebrow">Milestone</span><h3>' + esc(x.title) + '</h3><p>' + esc(x.text) + '</p></div></div>';
    }).join('<div style="height:clamp(32px,5vw,64px)"></div>');
  };

  R['before-after'] = function (el, c) {
    var list = (c.beforeAfter || []).filter(function (b) { return safeUrl(b.before) && safeUrl(b.after); });
    var section = el.closest('section');
    if (!list.length) { if (section) section.hidden = true; return; }
    if (section) section.hidden = false;
    el.innerHTML = list.map(function (b, i) {
      return '<figure class="reveal" style="margin:0"><div class="ba">' +
        '<img src="' + esc(safeUrl(b.before)) + '" alt="Before: ' + esc(b.caption) + '" loading="lazy">' +
        '<img class="ba__after" src="' + esc(safeUrl(b.after)) + '" alt="After: ' + esc(b.caption) + '" loading="lazy">' +
        '<span class="ba__label ba__label--before">Before</span><span class="ba__label ba__label--after">After</span>' +
        '<span class="ba__handle"></span>' +
        '<label class="sr-only" for="ba-' + i + '">Compare before and after</label>' +
        '<input id="ba-' + i + '" type="range" min="0" max="100" value="50"></div>' +
        (b.caption ? '<figcaption class="empty-note" style="padding:12px 0 0">' + esc(b.caption) + '</figcaption>' : '') + '</figure>';
    }).join('');
    $$('.ba', el).forEach(function (ba) {
      var input = $('input', ba);
      input.addEventListener('input', function () { ba.style.setProperty('--pos', input.value + '%'); });
    });
  };

  R.testimonials = function (el, c) {
    var list = c.testimonials || [];
    var fb = safeUrl(c.social.facebook);
    if (!list.length) {
      el.innerHTML = '<div class="reviews-empty"><p>Brides share their experience on Sanghamitra\'s social pages. Read their reviews and see the latest looks there.</p>' +
        (fb ? '<a class="btn btn--outline" href="' + esc(fb) + '" target="_blank" rel="noopener">' + icon('facebook') + 'Read reviews on Facebook</a>' : '') + '</div>';
      return;
    }
    el.innerHTML = '<div class="reviews">' + list.map(function (t) {
      return '<figure class="review reveal"><blockquote>' + esc(t.text) + '</blockquote><figcaption>' + esc(t.name) +
        (t.event ? '<span>' + esc(t.event) + '</span>' : '') + '</figcaption></figure>';
    }).join('') + '</div>';
  };

  R.process = function (el, c) {
    el.innerHTML = (c.process || []).map(function (p) { return '<li class="reveal"><h3>' + esc(p.title) + '</h3><p>' + esc(p.text) + '</p></li>'; }).join('');
  };

  R.faq = function (el, c) {
    el.innerHTML = (c.faq || []).map(function (f, i) {
      return '<details' + (i === 0 ? ' open' : '') + '><summary>' + esc(f.q) + '</summary><p>' + esc(f.a) + '</p></details>';
    }).join('');
    // FAQPage structured data
    var ld = document.createElement('script'); ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: (c.faq || []).map(function (f) { return { '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }; }) });
    document.head.appendChild(ld);
  };

  R['service-options'] = function (el, c) {
    el.innerHTML = '<option value="">Choose a service</option>' +
      (c.packages || []).map(function (p) { return '<option>' + esc(p.name) + ' Package</option>'; }).join('') +
      (c.services || []).map(function (s) { return '<option>' + esc(s.name) + '</option>'; }).join('');
    var want = new URLSearchParams(location.search).get('service');
    if (want) el.value = want;
  };

  function render(c) {
    $$('[data-render]').forEach(function (el) {
      var fn = R[el.getAttribute('data-render')];
      if (fn) { try { fn(el, c); } catch (e) { console.warn('render', el.getAttribute('data-render'), e); } }
    });
  }

  /* ---------- UI behaviour ---------- */
  function initNav() {
    var btn = $('.nav-toggle'), nav = $('#site-nav');
    if (!btn || !nav) return;
    btn.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('a', nav).forEach(function (a) { a.addEventListener('click', function () { nav.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { nav.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); } });
  }

  function initReveal() {
    var els = $$('.reveal:not(.is-in)');
    if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (e) {
      // Anything already on screen shows immediately.
      var r = e.getBoundingClientRect();
      if (r.top < window.innerHeight) e.classList.add('is-in'); else io.observe(e);
    });
  }

  Site.ready = loadContent().then(function (c) {
    Site.content = c;
    bindSite(c);
    render(c);
    initReveal();
    document.dispatchEvent(new CustomEvent('site:ready', { detail: c }));
    return c;
  }).catch(function (e) { console.error('Content failed to load', e); });

  initNav();
})();
