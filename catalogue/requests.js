/* Order requests: My list → your details → check and send → saved, then WhatsApp.
 * catalogue.js loads this file only when the shop has turned order requests on (see api/routes/requests.php). */
window.CatalogueRequests = function (kit) {
  "use strict";
  const { $, esc, money, picture, action, plural } = kit;
  const DRAFT = "sovamart_request", dlg = $("#list");
  let step = "list", notice = "", busy = false, done = null;

  /* What the customer typed, and the key of the last attempt, survive a page refresh in this tab. */
  let draft = {};
  try { draft = JSON.parse(sessionStorage.getItem(DRAFT)) || {}; } catch (e) { /* storage blocked */ }
  const keep = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify(draft)); } catch (e) { /* storage blocked */ } };
  const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, "0")).join("");

  const rows = () => kit.lines().map((i) => { const p = kit.product(i.id); return { p, qty: i.qty, note: i.note || "", price: p.regular_price > 0 ? p.price : null }; });
  const sums = (total, open) => (total || !open ? `<p class="sum"><span>${open ? "Total of priced items" : "Items total"}</span><span>${money(total)}</span></p>` : "")
    + (open ? `<p class="open-price"><b>${plural(open, "item")}:</b> the shop will confirm the price.</p>` : "");
  const totals = (r) => sums(r.reduce((n, x) => n + (x.price || 0) * x.qty, 0), r.filter((x) => x.price === null).length);
  const phoneOk = (v) => { const d = v.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""); return /^[6-9]\d{9}$/.test(d) ? d : ""; };
  const head = (title) => `<button class="x" data-close aria-label="Close">×</button><div class="in"><h2 tabindex="-1">${title}</h2>${notice ? `<div class="notice" role="alert">${notice}</div>` : ""}`;
  const shop = () => kit.settings().contact;
  const call = () => `<a href="tel:${esc(shop().phone.replace(/[^\d+]/g, ""))}">${esc(shop().phone)}</a>`;

  const views = {
    list(r) {
      return `${head("My list")}
        ${r.map(({ p, note, price }) => { const m = p.images[0]; return `<div class="row">${picture(m && (m.thumb || m.src), p.emoji)}<p><b>${esc(p.name)}</b>${price === null ? "Price on request" : `${money(price)} each`}</p><div data-act="${esc(p.id)}">${action(p)}</div>
          <div class="row-more"><input data-note="${esc(p.id)}" value="${esc(note)}" maxlength="200" placeholder="Note: colour, size…" aria-label="Note for ${esc(p.name)}"><button type="button" class="link" data-remove="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></div></div>`; }).join("")}
        ${totals(r)}<p class="muted">Delivery is confirmed by the shop.</p>
        <div class="stack"><button type="button" class="btn" data-step="details">Continue</button></div></div>`;
    },
    details() {
      const f = (name, label, attrs) => `<label>${label}<input name="${name}" value="${esc(draft[name] || "")}" ${attrs}></label>`;
      return `${head("Your details")}<form class="req" novalidate>
        ${f("name", "Name", 'required maxlength="120" autocomplete="name"')}
        ${f("phone", "Mobile number", 'required type="tel" inputmode="tel" maxlength="20" autocomplete="tel-national" placeholder="10-digit number"')}
        ${f("area", "Area or town (optional)", 'maxlength="120" autocomplete="address-level2"')}
        <label>Message to the shop (optional)<textarea name="note" rows="3" maxlength="500">${esc(draft.note || "")}</textarea></label>
        <p class="muted">Used only to contact you about this order. No payment now.</p>
        <div class="two"><button type="button" class="btn line" data-step="list">Back</button><button class="btn">Check order</button></div></form></div>`;
    },
    confirm(r) {
      return `${head("Send this order request?")}
        <ul class="brief">${r.map((x) => `<li><span>${esc(x.p.name)} × ${x.qty}${x.note ? `<small>${esc(x.note)}</small>` : ""}</span><span>${x.price === null ? "Price?" : money(x.price * x.qty)}</span></li>`).join("")}</ul>
        ${totals(r)}<p class="muted">${esc([draft.name, draft.phone, draft.area].filter(Boolean).join(" · "))}${draft.note ? `<br>${esc(draft.note)}` : ""}</p>
        <div class="two"><button type="button" class="btn line" data-step="details" ${busy ? "disabled" : ""}>Back</button><button type="button" class="btn" data-send ${busy ? "disabled" : ""}>${busy ? "Sending…" : "Yes, send"}</button></div></div>`;
    },
    done() {
      const store = kit.settings().general.store_name;
      const text = `Hello ${store}! My order request ${done.request_no}:\n\n` + done.lines.map((l, n) => `${n + 1}. ${l.name}${l.sku ? ` (${l.sku})` : ""} × ${l.qty} = ${l.line_total === null ? "price?" : money(l.line_total)}${l.note ? `\n   Note: ${l.note}` : ""}`).join("\n")
        + (done.total || !done.unpriced ? `\n\n${done.unpriced ? "Total of priced items" : "Items total"}: ${money(done.total)}` : "") + `\n\nName: ${done.name}` + (done.area ? `\nArea: ${done.area}` : "") + (done.note ? `\nMessage: ${done.note}` : "");
      return `${head("Order request sent")}<p class="req-no">Request number <b>${esc(done.request_no)}</b></p>
        <p>${esc(store)} has your list and will contact you on ${esc(done.phone)}. To talk about it now, send it on WhatsApp or call ${call()}.</p>
        <ul class="brief">${done.lines.map((l) => `<li><span>${esc(l.name)} × ${l.qty}${l.note ? `<small>${esc(l.note)}</small>` : ""}</span><span>${l.line_total === null ? "Price?" : money(l.line_total)}</span></li>`).join("")}</ul>${sums(done.total, done.unpriced)}
        <div class="stack no-print"><a class="btn wa" href="https://wa.me/${esc(shop().whatsapp)}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Send on WhatsApp</a><button type="button" class="btn line" data-print>Print or save as PDF</button></div></div>`;
    },
  };

  function draw(moved) {
    const r = rows();
    if (!r.length && step !== "done") { step = "list"; if (dlg.open) dlg.close(); return; }
    if (!moved && step === "details") return; // the list changed in another tab: keep what is being typed
    const top = dlg.scrollTop, on = document.activeElement, act = on && on.closest("#list [data-act]");
    const held = act ? [act.dataset.act, [...act.querySelectorAll("button")].indexOf(on)] : null;
    dlg.innerHTML = views[step](r);
    dlg.classList.toggle("sent", step === "done");
    if (moved) { dlg.scrollTop = 0; $("h2", dlg).focus(); return; }
    dlg.scrollTop = top;
    if (held) { const b = dlg.querySelectorAll(`[data-act="${CSS.escape(held[0])}"] button`); const t = b[held[1]] && !b[held[1]].disabled ? b[held[1]] : b[0] || $("[data-step]", dlg); if (t) t.focus(); }
  }
  const to = (s, message = "") => { step = s; notice = message; draw(true); };

  /* The shop changed a price, stock or product after the page was opened. */
  async function changed(list) {
    const before = new Map(kit.lines().map((i) => [kit.product(i.id).pid, kit.product(i.id).name]));
    await kit.reload();
    list.forEach((c) => { if (c.reason === "stock") { const p = kit.byPid(c.id); if (p) kit.setQty(p.id, c.stock); } });
    const say = (c) => { const n = esc(c.name || before.get(c.id) || "An item"); return c.reason === "gone" ? `${n} is no longer available and was removed.` : c.reason === "stock" ? (c.stock ? `Only ${c.stock} of ${n} left.` : `${n} is out of stock and was removed.`) : `The price of ${n} changed.`; };
    to("list", `Please check your list again.<br>${list.map(say).join("<br>")}`);
    if (!rows().length) kit.toast("The items in your list are no longer available.");
  }

  async function send() {
    if (busy) return;
    const body = { name: draft.name, phone: draft.phone, area: draft.area || "", note: draft.note || "", items: rows().map((x) => ({ id: x.p.pid, qty: x.qty, price: x.price, note: x.note })) };
    // A retry of the same list uses the same key, so the shop gets it once. A changed list is a new request.
    const same = JSON.stringify(body);
    if (draft.sent !== same) { draft.sent = same; draft.key = newKey(); keep(); }
    busy = true; notice = ""; draw();
    let res, data = {};
    try {
      res = await fetch("/api/order-requests", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, key: draft.key }) });
      data = await res.json();
    } catch (e) { res = res && !res.ok ? res : null; }
    busy = false;
    if (res && res.ok && data.request_no) {
      done = { ...data, name: body.name, phone: body.phone, area: body.area, note: body.note };
      delete draft.key; delete draft.sent; delete draft.note; keep();
      step = "done"; notice = "";
      kit.clear();
      draw(true);
      if (!dlg.open) dlg.showModal();
      return;
    }
    if (res && res.status === 409 && data.changes) { try { return await changed(data.changes); } catch (e) { data = {}; } }
    if (res && res.status === 422 && data.errors) return to("details", Object.entries(data.errors).map(([k, v]) => `${esc({ name: "Name", phone: "Mobile number", area: "Area", note: "Message" }[k] || "List")}: ${esc(v)}`).join("<br>"));
    notice = `${esc((res && data.error) || "Your request could not be sent. Check your internet connection.")} Your list is safe. Try again, or call ${call()}.`;
    draw();
  }

  dlg.addEventListener("click", (e) => {
    const s = e.target.closest("[data-step]"), rm = e.target.closest("[data-remove]");
    if (s) return to(s.dataset.step);
    if (rm) return kit.setQty(rm.dataset.remove, 0);
    if (e.target.closest("[data-send]")) return send();
    if (e.target.closest("[data-print]")) print();
  });
  dlg.addEventListener("input", (e) => {
    if (e.target.dataset.note) return kit.setNote(e.target.dataset.note, e.target.value);
    if (e.target.form) { draft[e.target.name] = e.target.value; keep(); }
  });
  dlg.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, phone = phoneOk(f.elements.phone.value);
    f.elements.name.setCustomValidity(f.elements.name.value.trim() ? "" : "Please enter your name.");
    f.elements.phone.setCustomValidity(phone ? "" : "Please enter a 10-digit mobile number.");
    if (!f.reportValidity()) { [...f.elements].forEach((el) => (el.oninput = () => el.setCustomValidity && el.setCustomValidity(""))); return; }
    ["name", "area", "note"].forEach((k) => (draft[k] = f.elements[k].value.trim()));
    draft.phone = phone; keep();
    to("confirm");
  });
  dlg.addEventListener("close", () => { if (!busy) { step = "list"; notice = ""; dlg.classList.remove("sent"); } });
  return { draw };
};
