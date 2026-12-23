/* Heart snowfall: love hearts drift down over every page like snow.
   One fixed, click-through canvas. Pauses when the tab is hidden; off for reduced motion. */
(function () {
  'use strict';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'heart-snow';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:30';
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');

  // Brand colours: rose pinks, deep red and champagne gold. [dark, mid, light]
  var PALETTES = [
    ['#b0284f', '#e0607e', '#ffc2d1'],   // rose
    ['#8f1d3c', '#c9344f', '#f58ca0'],   // bridal red
    ['#c9748e', '#e7a3b6', '#fde2ea'],   // blush
    ['#9a6f22', '#d4b06a', '#fbeac0']    // gold
  ];

  var dpr = 1, W = 0, H = 0, hearts = [], last = 0, running = true;
  function rand(a, b) { return a + Math.random() * (b - a); }

  function makeHeart(startAnywhere) {
    var size = rand(16, 32);
    return {
      x: rand(0, W),
      y: startAnywhere ? rand(-H * 0.2, H) : rand(-80, -20),
      s: size,
      vy: rand(20, 46) * (size / 18),
      sway: rand(14, 36),
      swaySpeed: rand(0.5, 1.2),
      phase: rand(0, Math.PI * 2),
      spin: rand(0.4, 1.1) * (Math.random() < 0.5 ? -1 : 1),
      tilt: rand(-0.5, 0.5),
      pal: PALETTES[Math.floor(Math.random() * PALETTES.length)],
      alpha: rand(0.6, 0.95)
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = W < 720 ? 16 : W < 1100 ? 24 : 32;
    while (hearts.length < target) hearts.push(makeHeart(true));
    hearts.length = target;
  }

  function heartPath(s) {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.22);
    ctx.bezierCurveTo(0, -s * 0.55, -s * 0.52, -s * 0.55, -s * 0.52, -s * 0.18);
    ctx.bezierCurveTo(-s * 0.52, s * 0.12, -s * 0.18, s * 0.3, 0, s * 0.5);
    ctx.bezierCurveTo(s * 0.18, s * 0.3, s * 0.52, s * 0.12, s * 0.52, -s * 0.18);
    ctx.bezierCurveTo(s * 0.52, -s * 0.55, 0, -s * 0.55, 0, -s * 0.22);
    ctx.closePath();
  }

  function drawHeart(h, t) {
    var flip = Math.cos(t * h.spin + h.phase);        // heart turning in 3D
    var sx = 0.35 + 0.65 * Math.abs(flip);
    var x = h.x + Math.sin(t * h.swaySpeed + h.phase) * h.sway;
    var shine = 0.5 + 0.5 * flip;

    ctx.save();
    ctx.translate(x, h.y);
    ctx.rotate(h.tilt + Math.sin(t * 0.8 + h.phase) * 0.3);
    ctx.scale(sx, 1);
    ctx.globalAlpha = h.alpha;

    var g = ctx.createLinearGradient(-h.s * 0.5, -h.s * 0.5, h.s * 0.5, h.s * 0.5);
    g.addColorStop(0, h.pal[1 + (shine > 0.5 ? 1 : 0)]);
    g.addColorStop(0.55, h.pal[1]);
    g.addColorStop(1, h.pal[0]);
    heartPath(h.s);
    ctx.fillStyle = g;
    ctx.fill();

    // Soft gloss on the upper-left lobe; brighter as the heart faces the light.
    ctx.globalAlpha = h.alpha * (0.25 + 0.5 * shine);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-h.s * 0.24, -h.s * 0.24, h.s * 0.11, h.s * 0.07, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function frame(now) {
    if (!running) return;
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    var t = now / 1000;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < hearts.length; i++) {
      var h = hearts[i];
      h.y += h.vy * dt;
      if (h.y - h.s > H) { hearts[i] = makeHeart(false); continue; }
      drawHeart(h, t);
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    if (running) { last = 0; requestAnimationFrame(frame); }
  });
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
})();
