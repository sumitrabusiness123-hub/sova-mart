// Replace with your WhatsApp number in international format, digits only (e.g. 91XXXXXXXXXX).
const WA_NUMBER = "[WHATSAPP_NUMBER]";
const waUrl = (t) => "https://wa.me/" + (/^\d{10,15}$/.test(WA_NUMBER) ? WA_NUMBER : "") + "?text=" + encodeURIComponent(t);
document.querySelectorAll(".wa-link").forEach(a => a.href = waUrl("Hello Sova Mart, I have an enquiry."));
document.getElementById("yr").textContent = new Date().getFullYear();

const btn = document.querySelector(".menu-btn"), nav = document.getElementById("nav");
btn.onclick = () => btn.setAttribute("aria-expanded", nav.classList.toggle("open"));
nav.onclick = (e) => { if (e.target.tagName === "A") { nav.classList.remove("open"); btn.setAttribute("aria-expanded", false); } };

document.querySelectorAll(".chip").forEach(c => c.onclick = () => {
  document.querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === c));
  document.querySelectorAll(".card").forEach(k => k.hidden = c.dataset.f !== "all" && k.dataset.tag !== c.dataset.f);
});

const form = document.getElementById("form"), status = document.getElementById("status");
document.querySelectorAll("[data-item]").forEach(a => a.addEventListener("click", () => form.item.value = a.dataset.item));
form.onsubmit = (e) => {
  e.preventDefault();
  let ok = true;
  [form.name, form.phone].forEach(f => { const v = f.checkValidity() && f.value.trim(); f.classList.toggle("bad", !v); if (!v) ok = false; });
  if (!ok) { status.style.color = "#c0392b"; status.textContent = "Please enter your name and a valid phone number."; return; }
  const text = `Hello Sova Mart!\nName: ${form.name.value.trim()}\nPhone: ${form.phone.value.trim()}\nLooking for: ${form.item.value}\n${form.msg.value.trim()}`;
  status.style.color = "#1e8449"; status.textContent = "Opening WhatsApp…";
  window.open(waUrl(text), "_blank", "noopener");
  form.reset();
};
