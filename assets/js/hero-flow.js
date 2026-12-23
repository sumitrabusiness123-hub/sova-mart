/* Sova Mart — flowing gradient behind the homepage hero (WebGPU).
 * Optional layer over the light rays of hero-premium.js. The rays stay as the fallback: they show when the browser has
 * no WebGPU, when Save-Data is on, or if the graphics device is lost. While the gradient runs, the rays are paused.
 * Reduced motion gets one still frame. Drawing stops while the hero is off screen; phones draw at most 30 frames a second.
 * ?flow=0 in the address turns it off.
 */
(function () {
  "use strict";
  const COLORS = ["#211a38", "#a3123f", "#e8456b", "#ffb400"];   // exactly 4, in blend order
  const SPEED = 0.06;   // palette cycles per second
  const ANGLE = 25;     // direction of travel, degrees
  const WARP = 0.22;    // 0 = straight bands, higher = more liquid

  if (!navigator.gpu || (navigator.connection && navigator.connection.saveData) || new URLSearchParams(location.search).get("flow") === "0") return;

  const WGSL = `
struct Uniforms {
  resolution : vec2f,
  time       : f32,
  speed      : f32,
  direction  : vec2f,
  warp       : f32,
  _pad       : f32,             // keeps the colour array 16-byte aligned
  colors     : array<vec4f, 4>, // linear RGB
};
@group(0) @binding(0) var<uniform> u : Uniforms;

// One triangle that covers the canvas: no vertex buffer needed.
@vertex fn vs(@builtin(vertex_index) i : u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

// Looping palette: colour 3 blends back into colour 0, so there is no seam.
fn palette(t : f32) -> vec3f {
  let x = fract(t) * 4.0;
  let i = u32(x) % 4u;
  return mix(u.colors[i].rgb, u.colors[(i + 1u) % 4u].rgb, smoothstep(0.0, 1.0, fract(x)));
}
fn toSrgb(c : vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
fn hash(p : vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let d = q + dot(q, q.yx + 33.33);
  return fract((d.x + d.y) * d.x);
}
@fragment fn fs(@builtin(position) pos : vec4f) -> @location(0) vec4f {
  var p = (pos.xy - 0.5 * u.resolution) / min(u.resolution.x, u.resolution.y);
  let t = u.time;
  // Bend the coordinates with slow, layered waves, then slide the palette along the direction.
  p += u.warp * vec2f(sin(p.y * 2.3 + t * 0.31), cos(p.x * 1.9 - t * 0.27));
  p += u.warp * 0.5 * vec2f(sin(p.y * 4.1 - t * 0.43), cos(p.x * 3.7 + t * 0.37));
  let color = toSrgb(palette(dot(p, u.direction) * 0.45 - t * u.speed));
  return vec4f(color + (hash(pos.xy) - 0.5) / 255.0, 1.0);   // faint noise hides colour banding
}`;

  const toLinear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

  async function mount(hero) {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "low-power" });
    if (!adapter) return;
    const device = await adapter.requestDevice();
    const canvas = document.createElement("canvas");
    canvas.className = "sh-flow";
    canvas.setAttribute("aria-hidden", "true");
    const context = canvas.getContext("webgpu");
    if (!context) return device.destroy();
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });
    const module = device.createShaderModule({ code: WGSL });
    const pipeline = await device.createRenderPipelineAsync({ layout: "auto", vertex: { module, entryPoint: "vs" }, fragment: { module, entryPoint: "fs", targets: [{ format }] } });

    const data = new Float32Array(24), a = (ANGLE * Math.PI) / 180;   // 8 numbers + 4 colours
    data.set([0, 0, 0, SPEED, Math.cos(a), Math.sin(a), WARP, 0]);
    COLORS.forEach((c, i) => data.set([...toLinear(c), 1], 8 + i * 4));
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }] });

    const calm = matchMedia("(prefers-reduced-motion: reduce)"), phone = matchMedia("(max-width: 760px)");
    const rays = hero.querySelector(".sh-rays");
    let raf = 0, last = 0, time = 0, visible = true, lost = false, raysSpeed = 0;
    const pauseRays = () => { const m = rays && rays.paperShaderMount; if (m && m.speed) { raysSpeed = m.speed; m.setSpeed(0); } };

    const draw = () => {
      const dpr = Math.min(devicePixelRatio || 1, phone.matches ? 1 : 1.5), max = device.limits.maxTextureDimension2D;
      const w = Math.max(1, Math.min(max, Math.round(canvas.clientWidth * dpr))), h = Math.max(1, Math.min(max, Math.round(canvas.clientHeight * dpr)));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      data[0] = w; data[1] = h; data[2] = time;
      device.queue.writeBuffer(buffer, 0, data);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store" }] });
      pass.setPipeline(pipeline); pass.setBindGroup(0, bindGroup); pass.draw(3); pass.end();
      device.queue.submit([encoder.finish()]);
    };
    const frame = (now) => {
      raf = 0;
      if (lost || !visible) return;
      if (calm.matches) return draw();
      schedule();
      const gap = now - last;
      if (phone.matches && gap < 30) return;
      last = now;
      time += Math.min(gap, 100) / 1000;   // no jump after a pause
      pauseRays();
      draw();
    };
    const schedule = () => { if (!raf && !lost) raf = requestAnimationFrame(frame); };

    device.lost.then(() => {
      lost = true;
      canvas.remove();
      hero.classList.remove("flow-on");
      if (raysSpeed) rays.paperShaderMount.setSpeed(raysSpeed);
    });
    if (rays) rays.after(canvas); else hero.prepend(canvas);   // same layer as the rays, painted after them
    new ResizeObserver(schedule).observe(canvas);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) schedule(); }).observe(hero);
    calm.addEventListener("change", schedule);
    draw();
    hero.classList.add("flow-on");
  }

  // app.js builds the hero after the shop data has loaded.
  const find = () => { const hero = document.querySelector("#home .sova-hero"); if (hero) mount(hero).catch(() => { /* the rays stay */ }); return !!hero; };
  if (!find()) {
    const mo = new MutationObserver(() => { if (find()) mo.disconnect(); });
    mo.observe(document.body, { childList: true, subtree: true });
  }
})();
