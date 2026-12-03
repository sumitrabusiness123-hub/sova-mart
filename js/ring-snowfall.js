/* Gold ring snowfall: wedding rings drift down over every page like snow.
   One fixed, click-through canvas. Pauses when the tab is hidden; off for reduced motion. */
(function () {
  'use strict';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'ring-snow';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:30';
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');

  var dpr = 1, W = 0, H = 0, rings = [], last = 0, running = true;

  function rand(a, b) { return a + Math.random() * (b - a); }

  function makeRing(startAnywhere) {
    var r = rand(7, 17);
    return {
      x: rand(0, W),
      y: startAnywhere ? rand(-H, H) : rand(-80, -20),
      r: r,
      band: r * rand(0.22, 0.32),          // thickness of the band
      vy: rand(22, 52) * (r / 12),          // bigger rings fall a bit faster
      sway: rand(14, 34),                   // side-to-side drift in px
      swaySpeed: rand(0.5, 1.2),
      phase: rand(0, Math.PI * 2),
      spin: rand(0.8, 2.2) * (Math.random() < 0.5 ? -1 : 1),  // 3D flip speed
      tilt: rand(-0.6, 0.6),
      gem: Math.random() < 0.35,            // some rings carry a diamond
      alpha: rand(0.55, 0.95)
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = W < 720 ? 16 : W < 1100 ? 24 : 32;
    while (rings.length < target) rings.push(makeRing(true));
    rings.length = target;
  }

  function drawRing(g, t) {
    var flip = Math.cos(t * g.spin + g.phase);      // -1..1, ring turning in 3D
    var rx = g.r, ry = g.r * Math.max(0.18, Math.abs(flip));
    var x = g.x + Math.sin(t * g.swaySpeed + g.phase) * g.sway;

    ctx.save();
    ctx.translate(x, g.y);
    ctx.rotate(g.tilt + Math.sin(t * 0.7 + g.phase) * 0.25);
    ctx.globalAlpha = g.alpha;

    // Gold band: a gradient stroke that brightens as the ring faces the light.
    var grad = ctx.createLinearGradient(-rx, -ry, rx, ry);
    var shine = 0.5 + 0.5 * flip;
    grad.addColorStop(0, '#8a6424');
    grad.addColorStop(0.35 + 0.2 * shine, '#f7e3a1');
    grad.addColorStop(0.7, '#c9a45c');
    grad.addColorStop(1, '#7a561c');
    ctx.lineWidth = g.band;
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Thin highlight on the inner edge.
    ctx.lineWidth = Math.max(0.8, g.band * 0.25);
    ctx.strokeStyle = 'rgba(255,250,225,' + (0.35 + 0.45 * shine).toFixed(2) + ')';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx - g.band * 0.35, Math.max(0.5, ry - g.band * 0.35), 0, Math.PI * 1.1, Math.PI * 1.7);
    ctx.stroke();

    if (g.gem) {
      // Small diamond on top of the band, with a twinkle.
      var gy = -ry - g.band * 0.4, s = g.r * 0.32;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.moveTo(0, gy - s); ctx.lineTo(s * 0.8, gy); ctx.lineTo(0, gy + s * 0.7); ctx.lineTo(-s * 0.8, gy);
      ctx.closePath(); ctx.fill();
      var tw = Math.max(0, Math.sin(t * 3 + g.phase * 2));
      if (tw > 0.6) {
        ctx.strokeStyle = 'rgba(255,255,255,' + ((tw - 0.6) * 2.2).toFixed(2) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-s * 1.8, gy); ctx.lineTo(s * 1.8, gy);
        ctx.moveTo(0, gy - s * 1.8); ctx.lineTo(0, gy + s * 1.8);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function frame(now) {
    if (!running) return;
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    var t = now / 1000;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < rings.length; i++) {
      var g = rings[i];
      g.y += g.vy * dt;
      if (g.y - g.r * 2 > H) { rings[i] = makeRing(false); continue; }
      drawRing(g, t);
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
