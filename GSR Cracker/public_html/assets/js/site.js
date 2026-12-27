/* GSR Fireworks: public site behaviour. No dependencies. */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Google Analytics 4 (only when an ID is configured in admin) ---------- */
  var gaId = document.body.getAttribute('data-ga');
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  if (gaId) {
    gtag('js', new Date());
    gtag('config', gaId, { anonymize_ip: true });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-track]');
    if (a && gaId) gtag('event', 'contact_click', { method: a.getAttribute('data-track') });
  });

  /* ---------- Mobile navigation ---------- */
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  var header = document.querySelector('.site-header');
  function setNavTop() {
    if (header) document.documentElement.style.setProperty('--nav-top', header.getBoundingClientRect().bottom + 'px');
  }
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      setNavTop();
      var open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      toggle.setAttribute('aria-label', open ? 'Open menu' : 'Close menu');
      nav.classList.toggle('is-open', !open);
      document.body.style.overflow = open ? '' : 'hidden';
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) { toggle.click(); toggle.focus(); }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1040 && nav.classList.contains('is-open')) toggle.click();
    });
  }

  /* ---------- Reveal on scroll ---------- */
  var reveals = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        // Also reveal anything the visitor has already jumped past (anchor links, fast scrolling).
        if (en.isIntersecting || en.boundingClientRect.top < 0) { en.target.classList.add('is-visible'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(function (el) { io.observe(el); });
    // Fail-safe: content must never stay hidden.
    setTimeout(function () { reveals.forEach(function (el) { el.classList.add('is-visible'); }); }, 3000);
  } else {
    reveals.forEach(function (el) { el.classList.add('is-visible'); });
  }

  /* ---------- Hero background video ---------- */
  var heroVideo = document.querySelector('[data-hero-video]');
  if (heroVideo) {
    var saveData = navigator.connection && navigator.connection.saveData;
    if (reduceMotion || saveData) {
      // Keep the still poster image only; do not download the video.
      heroVideo.removeAttribute('autoplay');
      heroVideo.pause();
      heroVideo.querySelectorAll('source').forEach(function (s) { s.remove(); });
      heroVideo.load();
    } else {
      var p = heroVideo.play();
      if (p && p.catch) p.catch(function () { /* autoplay blocked: poster stays visible */ });
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (en) {
          if (en[0].isIntersecting) { var q = heroVideo.play(); if (q && q.catch) q.catch(function () {}); } else heroVideo.pause();
        }).observe(heroVideo);
      }
    }
  }

  /* ---------- Hero banner slider ---------- */
  var slider = document.querySelector('[data-slider]');
  if (slider) {
    var slides = slider.querySelectorAll('.hero-slide');
    var dots = document.querySelectorAll('.hero-dots button');
    var idx = 0, timer = null;
    var show = function (n) {
      slides[idx].classList.remove('is-active');
      if (dots[idx]) dots[idx].setAttribute('aria-selected', 'false');
      idx = (n + slides.length) % slides.length;
      slides[idx].classList.add('is-active');
      if (dots[idx]) dots[idx].setAttribute('aria-selected', 'true');
      var img = slides[idx].querySelector('img');
      if (img) { img.style.animation = 'none'; void img.offsetWidth; img.style.animation = ''; }
    };
    var start = function () { if (slides.length > 1 && !reduceMotion) timer = setInterval(function () { show(idx + 1); }, 6000); };
    dots.forEach(function (d) {
      d.addEventListener('click', function () { clearInterval(timer); show(+d.getAttribute('data-slide')); start(); });
    });
    start();
  }

  /* ---------- Fireworks canvas ---------- */
  function Sky(canvas) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var high = canvas.getAttribute('data-intensity') === 'high';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, rockets = [], sparks = [], stars = [], running = false, visible = true, last = 0, nextLaunch = 0;
    var palette = ['#f3d27a', '#ffd34d', '#e5283f', '#ff6a3d', '#ffffff', '#c08bff', '#7ad7ff', '#5ef0a0'];
    var maxSparks = high ? 900 : 380;

    function resize() {
      var r = canvas.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = [];
      var n = Math.round((W * H) / (high ? 9000 : 14000));
      for (var i = 0; i < n; i++) stars.push({ x: Math.random() * W, y: Math.random() * H * 0.75, r: Math.random() * 1.2 + .2, t: Math.random() * 6.28 });
    }
    function launch() {
      var x = W * (0.15 + Math.random() * 0.7);
      rockets.push({ x: x, y: H + 10, vx: (Math.random() - .5) * 1.2, vy: -(H * 0.0105 + Math.random() * H * 0.0045 + 4), color: palette[(Math.random() * palette.length) | 0], trail: [] });
    }
    function burst(x, y, color) {
      var count = high ? 70 + ((Math.random() * 50) | 0) : 40 + ((Math.random() * 25) | 0);
      if (sparks.length > maxSparks) count = 20;
      var ring = Math.random() < .3, alt = palette[(Math.random() * palette.length) | 0];
      var speed = (high ? 3.2 : 2.4) * (0.8 + Math.random() * 0.5) * Math.min(1.4, Math.max(.6, W / 900));
      for (var i = 0; i < count; i++) {
        var a = (i / count) * Math.PI * 2 + Math.random() * .1;
        var s = ring ? speed : speed * (0.25 + Math.random() * 0.85);
        sparks.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: 0.009 + Math.random() * 0.012, color: Math.random() < .25 ? alt : color, size: Math.random() * 1.6 + .8 });
      }
    }
    function frame(t) {
      if (!running) return;
      var dt = Math.min(2.5, (t - last) / 16.67 || 1); last = t;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i]; st.t += 0.02 * dt;
        ctx.globalAlpha = 0.35 + Math.sin(st.t) * 0.3;
        ctx.fillStyle = '#fff6dc';
        ctx.fillRect(st.x, st.y, st.r, st.r);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      if (t > nextLaunch) { launch(); nextLaunch = t + (high ? 650 + Math.random() * 900 : 1300 + Math.random() * 1600); }
      for (var r = rockets.length - 1; r >= 0; r--) {
        var k = rockets[r];
        k.trail.push([k.x, k.y]); if (k.trail.length > 8) k.trail.shift();
        k.x += k.vx * dt; k.y += k.vy * dt; k.vy += 0.09 * dt;
        ctx.strokeStyle = k.color; ctx.lineWidth = 2; ctx.globalAlpha = .8;
        ctx.beginPath(); ctx.moveTo(k.trail[0][0], k.trail[0][1]); ctx.lineTo(k.x, k.y); ctx.stroke();
        if (k.vy >= -0.6 || k.y < H * 0.12) { burst(k.x, k.y, k.color); rockets.splice(r, 1); }
      }
      for (var p = sparks.length - 1; p >= 0; p--) {
        var s = sparks[p];
        s.vx *= Math.pow(0.985, dt); s.vy = s.vy * Math.pow(0.985, dt) + 0.035 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= s.decay * dt;
        if (s.life <= 0) { sparks.splice(p, 1); continue; }
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.size * (0.6 + s.life * 0.6), 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(frame);
    }
    function play() { if (!running && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
    function pause() { running = false; }

    resize();
    if (reduceMotion) {
      // A single still burst instead of animation.
      burst(W * .3, H * .3, '#f3d27a'); burst(W * .7, H * .25, '#e5283f');
      sparks.forEach(function (s) { s.x += s.vx * 18; s.y += s.vy * 18; s.life = .8; });
      ctx.globalCompositeOperation = 'lighter';
      sparks.forEach(function (s) { ctx.globalAlpha = s.life; ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(s.x, s.y, s.size, 0, 6.283); ctx.fill(); });
      return;
    }
    var ro = window.ResizeObserver ? new ResizeObserver(function () { resize(); }) : null;
    if (ro) ro.observe(canvas); else window.addEventListener('resize', resize);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; visible ? play() : pause(); }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () { document.hidden ? pause() : play(); });
    play();
  }
  document.querySelectorAll('canvas.sky').forEach(function (c) { new Sky(c); });

  /* ---------- Lightbox ---------- */
  var groups = document.querySelectorAll('[data-lightbox]');
  if (groups.length) {
    var box = document.createElement('div');
    box.className = 'lightbox'; box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Image viewer');
    box.innerHTML = '<figure><img alt=""><figcaption></figcaption></figure>' +
      '<button type="button" class="lb-close" aria-label="Close">✕</button>' +
      '<button type="button" class="lb-prev" aria-label="Previous image">‹</button>' +
      '<button type="button" class="lb-next" aria-label="Next image">›</button>';
    document.body.appendChild(box);
    var lbImg = box.querySelector('img'), lbCap = box.querySelector('figcaption');
    var items = [], cur = 0, opener = null;
    var render = function () {
      var a = items[cur];
      lbImg.src = a.getAttribute('href');
      lbImg.alt = (a.querySelector('img') || {}).alt || '';
      var cap = a.getAttribute('data-caption') || '';
      var link = a.getAttribute('data-link');
      lbCap.textContent = cap;
      if (link) {
        var l = document.createElement('a'); l.href = link; l.textContent = ' View product →'; l.className = 'link-arrow';
        lbCap.appendChild(document.createTextNode(' ')); lbCap.appendChild(l);
      }
      box.querySelector('.lb-prev').hidden = box.querySelector('.lb-next').hidden = items.length < 2;
    };
    var close = function () { box.hidden = true; document.body.style.overflow = ''; if (opener) opener.focus(); };
    groups.forEach(function (g) {
      g.addEventListener('click', function (e) {
        var a = e.target.closest('a[href]');
        if (!a || !g.contains(a)) return;
        e.preventDefault();
        items = Array.prototype.slice.call(g.querySelectorAll('a[href]'));
        cur = items.indexOf(a); opener = a;
        render(); box.hidden = false; document.body.style.overflow = 'hidden';
        box.querySelector('.lb-close').focus();
      });
    });
    box.querySelector('.lb-close').addEventListener('click', close);
    box.querySelector('.lb-prev').addEventListener('click', function () { cur = (cur - 1 + items.length) % items.length; render(); });
    box.querySelector('.lb-next').addEventListener('click', function () { cur = (cur + 1) % items.length; render(); });
    box.addEventListener('click', function (e) { if (e.target === box) close(); });
    document.addEventListener('keydown', function (e) {
      if (box.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') box.querySelector('.lb-prev').click();
      if (e.key === 'ArrowRight') box.querySelector('.lb-next').click();
    });
    var sx = null;
    box.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (sx === null) return;
      var dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 50 && items.length > 1) box.querySelector(dx > 0 ? '.lb-prev' : '.lb-next').click();
    });
  }

  /* ---------- Enquiry form: friendly checks before sending (the server checks again) ---------- */
  document.querySelectorAll('[data-enquiry]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      var problems = [];
      var name = form.querySelector('[name="name"]'), mobile = form.querySelector('[name="mobile"]');
      var subject = form.querySelector('[name="subject"]'), message = form.querySelector('[name="message"]');
      var consent = form.querySelector('[name="consent"]'), email = form.querySelector('[name="email"]');
      form.querySelectorAll('.field-error.js-err').forEach(function (n) { n.remove(); });
      form.querySelectorAll('[aria-invalid]').forEach(function (n) { n.removeAttribute('aria-invalid'); });
      var digits = (mobile.value || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
      if (name.value.trim().length < 2) problems.push([name, 'Please enter your name.']);
      if (!/^[6-9]\d{9}$/.test(digits)) problems.push([mobile, 'Please enter a valid 10-digit Indian mobile number.']);
      if (email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) problems.push([email, 'Please check your email address.']);
      if (subject.value.trim().length < 3) problems.push([subject, 'Please add a short subject.']);
      if (message.value.trim().length < 10) problems.push([message, 'Please write at least 10 characters.']);
      if (!consent.checked) problems.push([consent, 'Please tick the box to agree.']);
      if (problems.length) {
        e.preventDefault();
        problems.forEach(function (p) {
          p[0].setAttribute('aria-invalid', 'true');
          var msg = document.createElement('p'); msg.className = 'field-error js-err'; msg.textContent = p[1];
          (p[0].closest('.field') || p[0].parentNode).appendChild(msg);
        });
        problems[0][0].focus();
      } else {
        var btn = form.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      }
    });
  });
})();
