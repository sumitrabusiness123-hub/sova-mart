/* Sova Mart — animated shader background for the homepage hero.
 * A lightweight WebGL1 flowing-silk gradient in the brand colours, drawn behind the
 * existing hero content. Text, buttons, layout and slider behaviour are untouched.
 *
 * Performance & compatibility:
 *  - WebGL1 (works in ~98% of browsers). No WebGL → CSS gradient fallback.
 *  - prefers-reduced-motion or Save-Data → a single still frame, no animation.
 *  - Phones/low-power devices: rendered at reduced resolution and ~30 fps.
 *  - Pauses when the hero is off-screen or the tab is hidden.
 */
(function () {
  "use strict";

  const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  // Domain-warped value noise (3 octaves) → soft flowing ribbons mixed from 4 brand colours.
  const FRAG = `
precision mediump float;
uniform vec2 r; uniform float t; uniform vec3 c1; uniform vec3 c2; uniform vec3 c3; uniform vec3 c4;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int k=0;k<3;k++){v+=a*n(p);p=p*2.02+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/r; vec2 p=uv*vec2(r.x/r.y,1.)*1.6;
  float s=t*.06;
  vec2 q=vec2(fbm(p+vec2(0.,s)),fbm(p+vec2(5.2,1.3)-s));
  vec2 w=vec2(fbm(p+2.*q+vec2(1.7,9.2)+s*1.3),fbm(p+2.*q+vec2(8.3,2.8)-s));
  float f=fbm(p+2.2*w);
  vec3 col=mix(c1,c2,clamp(f*f*2.2,0.,1.));
  col=mix(col,c3,clamp(length(q)*.55-.15,0.,1.)*.55);
  col=mix(col,c4,clamp(w.x*w.x*1.4,0.,1.)*.45);
  float silk=smoothstep(.45,.95,sin((uv.x*2.2+uv.y*1.3+f*3.)*3.1416+t*.25)*.5+.5);
  col+=silk*.08;
  col*=.82+.25*uv.y;
  gl_FragColor=vec4(col,1.);
}`;

  const hex = (c) => { const n = parseInt(String(c || "#000").replace("#", "").padEnd(6, "0").slice(0, 6), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  const mixHex = (a, b, k) => { const x = hex(a), y = hex(b); return x.map((v, i) => v + (y[i] - v) * k); };

  function cssFallback(host, cols) {
    host.classList.add("shader-fallback");
    host.style.setProperty("--sh1", cols[0]); host.style.setProperty("--sh2", cols[1]);
    host.style.setProperty("--sh3", cols[2]); host.style.setProperty("--sh4", cols[3]);
  }

  /**
   * mount(hostElement, { brand, accent, ink, gold }) — adds the shader behind the host's content.
   * Returns a function that removes it.
   */
  function mount(host, colors) {
    if (!host || host.querySelector(".hero-shader")) return () => {};
    const cols = [colors.ink || "#1f2235", colors.brand || "#e8456b", colors.accent || "#c427b7", colors.gold || "#f2b33d"];
    host.classList.add("has-shader");
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = navigator.connection && navigator.connection.saveData;
    const small = Math.min(screen.width, screen.height) < 768 || (navigator.hardwareConcurrency || 8) <= 4;

    const canvas = document.createElement("canvas");
    canvas.className = "hero-shader";
    canvas.setAttribute("aria-hidden", "true");
    let gl = null;
    try { gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, powerPreference: "low-power", preserveDrawingBuffer: false }); } catch (e) { gl = null; }
    if (!gl) { cssFallback(host, cols); return () => host.classList.remove("has-shader", "shader-fallback"); }

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    if (!vs || !fs) { cssFallback(host, cols); return () => {}; }
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cssFallback(host, cols); return () => {}; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (k) => gl.getUniformLocation(prog, k);
    const uR = U("r"), uT = U("t");
    // Deep ink base → brand pink → accent magenta → warm gold highlights.
    gl.uniform3fv(U("c1"), mixHex(cols[0], cols[2], 0.18));
    gl.uniform3fv(U("c2"), hex(cols[1]));
    gl.uniform3fv(U("c3"), hex(cols[2]));
    gl.uniform3fv(U("c4"), hex(cols[3]));
    host.insertBefore(canvas, host.firstChild);

    const scale = small ? 0.45 : Math.min(window.devicePixelRatio || 1, 1.5) * 0.75;
    const resize = () => {
      const w = Math.max(1, Math.round(host.clientWidth * scale)), h = Math.max(1, Math.round(host.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); gl.uniform2f(uR, w, h); }
    };
    let raf = 0, last = 0, visible = true, t0 = performance.now(), offset = 37.0;
    const minFrame = small ? 1000 / 30 : 1000 / 60;
    const draw = (now) => { gl.uniform1f(uT, offset + (now - t0) / 1000); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const loop = (now) => { raf = requestAnimationFrame(loop); if (now - last < minFrame) return; last = now; resize(); draw(now); };
    const start = () => { if (!raf && visible && !document.hidden && !reduce && !saveData) raf = requestAnimationFrame(loop); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };

    resize(); draw(performance.now());
    requestAnimationFrame(() => canvas.classList.add("on"));
    const ro = window.ResizeObserver ? new ResizeObserver(() => { resize(); if (!raf) draw(performance.now()); }) : null;
    if (ro) ro.observe(host);
    const io = window.IntersectionObserver ? new IntersectionObserver((e) => { visible = e[0].isIntersecting; visible ? start() : stop(); }) : null;
    if (io) io.observe(host);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stop(); canvas.remove(); cssFallback(host, cols); });
    start();

    return () => { stop(); if (ro) ro.disconnect(); if (io) io.disconnect(); document.removeEventListener("visibilitychange", onVis); canvas.remove(); host.classList.remove("has-shader"); };
  }

  window.SovaHeroShader = { mount };
})();
