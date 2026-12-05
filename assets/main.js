// Shop details and categories come from api.php (edited in /admin). The static HTML is the fallback.
let WA_NUMBER = "919332500230";
const waUrl = (t) => "https://wa.me/" + (/^\d{10,15}$/.test(WA_NUMBER) ? WA_NUMBER : "") + "?text=" + encodeURIComponent(t);
const $ = (s) => document.querySelector(s), $$ = (s) => document.querySelectorAll(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const setWa = () => $$(".wa-link").forEach((a) => (a.href = waUrl("Hello Sova Mart, I have an enquiry.")));
setWa();
$("#yr").textContent = new Date().getFullYear();

const btn = $(".menu-btn"), nav = $("#nav");
btn.onclick = () => btn.setAttribute("aria-expanded", nav.classList.toggle("open"));
nav.onclick = (e) => { if (e.target.tagName === "A") { nav.classList.remove("open"); btn.setAttribute("aria-expanded", false); } };

const form = $("#form"), status = $("#status");
function bindCards() {
  $$("[data-item]").forEach((a) => a.addEventListener("click", () => {
    if (![...form.item.options].some((o) => o.value === a.dataset.item)) form.item.add(new Option(a.dataset.item));
    form.item.value = a.dataset.item;
  }));
}
$$(".chip").forEach((c) => (c.onclick = () => {
  $$(".chip").forEach((x) => x.classList.toggle("on", x === c));
  $$(".card").forEach((k) => (k.hidden = c.dataset.f !== "all" && k.dataset.tag !== c.dataset.f));
}));
bindCards();

fetch("api.php").then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => {
  const s = d.shop || {};
  if (s.whatsapp) { WA_NUMBER = s.whatsapp; setWa(); }
  ["address", "email", "hours"].forEach((k) => s[k] && ($("#s-" + k).textContent = s[k]));
  if (s.phone) { $("#s-phone").textContent = s.phone; $("#s-phone").href = "tel:" + s.phone.replace(/[^\d+]/g, ""); }
  if (Array.isArray(d.categories) && d.categories.length) {
    $("#grid").innerHTML = d.categories.map((c) =>
      `<article class="card" data-tag="${esc(c.tag)}"><div class="ico" style="--c:${/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : "#eee"}">${esc(c.icon)}</div>` +
      `<h3>${esc(c.name)}</h3><p>${esc(c.desc)}</p><a href="#enquiry" data-item="${esc(c.name)}">Ask about this →</a></article>`).join("");
    form.item.innerHTML = d.categories.map((c) => `<option>${esc(c.name)}</option>`).join("") + "<option>Something else</option>";
    bindCards();
  }
  renderVideos(d.videos);
}).catch(() => {});

// Videos (e.g. CapCut exports): a file in assets/videos/, a YouTube video/Short, or an Instagram reel.
function videoHtml(v) {
  const t = esc(v.title || "");
  if (v.type === "file" && /^[\w.-]+\.(mp4|webm)$/i.test(v.id))
    return `<video src="assets/videos/${v.id}" controls playsinline preload="metadata" aria-label="${t}"></video>`;
  if (v.type === "yt" && /^[\w-]{11}$/.test(v.id))
    return `<iframe src="https://www.youtube-nocookie.com/embed/${v.id}" title="${t}" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  if (v.type === "ig" && /^[\w-]{5,40}$/.test(v.id))
    return `<iframe src="https://www.instagram.com/reel/${v.id}/embed" title="${t}" loading="lazy" allowfullscreen></iframe>`;
  return "";
}
function renderVideos(list) {
  const html = (Array.isArray(list) ? list : []).map((v) => {
    const m = videoHtml(v);
    return m && `<figure class="vid">${m}${v.title ? `<figcaption>${esc(v.title)}</figcaption>` : ""}</figure>`;
  }).join("");
  $("#vgrid").innerHTML = html;
  $("#videos").hidden = $(".nav-videos").hidden = !html;
}

form.onsubmit = (e) => {
  e.preventDefault();
  let ok = true;
  [form.name, form.phone].forEach((f) => { const v = f.checkValidity() && f.value.trim(); f.classList.toggle("bad", !v); if (!v) ok = false; });
  if (!ok) { status.style.color = "#c0392b"; status.textContent = "Please enter your name and a valid phone number."; return; }
  const data = { name: form.name.value.trim(), phone: form.phone.value.trim(), item: form.item.value, msg: form.msg.value.trim(), website: form.website.value };
  const text = `Hello Sova Mart!\nName: ${data.name}\nPhone: ${data.phone}\nLooking for: ${data.item}\n${data.msg}`;
  // Save a copy for the admin panel (best effort), then open WhatsApp.
  fetch("api.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), keepalive: true }).catch(() => {});
  status.style.color = "#1e8449"; status.textContent = "Thank you! Opening WhatsApp…";
  window.open(waUrl(text), "_blank", "noopener");
  form.reset();
};
