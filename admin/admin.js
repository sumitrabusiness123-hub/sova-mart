// Asks for confirmation before destructive admin actions (replaces inline onclick, so the CSP can block inline scripts).
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-confirm]");
  if (b && !window.confirm(b.dataset.confirm)) e.preventDefault();
});
