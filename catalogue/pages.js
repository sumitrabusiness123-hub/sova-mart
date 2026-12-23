/* About, Contact and Policies of Siliguri Toys (api/lib/siliguri_page.php): the message form and the visit count. */
(function () {
  "use strict";
  const form = document.getElementById("contactForm");
  if (form) form.addEventListener("submit", (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    window.open(`https://wa.me/${form.dataset.wa}?text=${encodeURIComponent(`Hi ${form.dataset.storeName}, I'm ${d.name} (${d.phone}).\n${d.message}`)}`, "_blank", "noopener");
  });
  // Same visit count as assets/js/app.js.
  try {
    let vid = localStorage.getItem("sovamart_vid");
    if (!vid) localStorage.setItem("sovamart_vid", vid = crypto.randomUUID());
    fetch("/api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vid }), keepalive: true }).catch(() => {});
  } catch (e) { /* storage blocked: no count */ }
})();
