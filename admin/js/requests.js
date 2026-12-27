/* Order requests: lists sent from the catalogue. Staff agree prices with the customer, then confirm or cancel. */
(function () {
  "use strict";
  const { route, api, GET, qs, html, $, $$, fmt, badge, can, toast, fail, modal, debounce, pager } = Admin;
  Admin.STATUS.contacted = ["Contacted", "warn"];
  const LABEL = { new: "New", contacted: "Contacted", confirmed: "Confirmed", cancelled: "Cancelled" };
  const mark = (s) => badge(s, LABEL[s]);
  const amount = (r) => html`${Number(r.total) || !r.unpriced ? html`<b>${fmt.money(r.total)}</b>` : ""}${r.unpriced ? html`<div class="small muted">${r.unpriced} without a price</div>` : ""}`;

  route("#/requests", async (params, el, stale) => {
    const f = { q: "", status: params.status || "", page: 1 };
    const first = await GET("/admin/requests" + qs(f));
    if (stale()) return;
    const title = html`<div class="page-head"><div><h1>Order requests</h1><p>Lists that customers send from the catalogue. They don't change stock, orders or reports.</p></div></div>`;
    if (!first.on) {
      el.innerHTML = html`${title}<div class="card card-pad"><h2>Not turned on yet</h2>
        <p>When this is on, customers can add any product to a list, even without a price, and send it with their name and phone number. The requests arrive here.</p>
        <p>Turning it on first makes a database backup, then adds three new tables. Products, customers and orders are not changed.</p>
        ${can("system.manage") ? html`<button class="btn" id="reqOn">Back up and turn on</button>` : html`<p class="muted">Ask a Super Admin to turn it on.</p>`}</div>`.s;
      const b = $("#reqOn");
      if (b) b.onclick = async () => {
        b.disabled = true;
        try { await api("POST", "/admin/requests/enable", {}); toast("Order requests are on"); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (e) { b.disabled = false; fail(e); }
      };
      return;
    }
    el.innerHTML = html`${title}<div class="card"><div class="tabs" id="rtabs"></div><div class="toolbar"><input type="search" id="rq" aria-label="Search requests" placeholder="Request no., customer name or phone…"></div><div id="rlist"></div><div id="rpager"></div></div>`.s;
    const show = (d) => {
      const n = d.status_counts, all = Object.values(n).reduce((a, b) => a + Number(b), 0);
      $("#rtabs").innerHTML = html`<a href="#/requests" class="${f.status ? "" : "on"}">All <span class="n">${all}</span></a>${Object.keys(LABEL).map((s) => html`<a href="#/requests?status=${s}" class="${f.status === s ? "on" : ""}">${LABEL[s]} <span class="n">${n[s] || 0}</span></a>`)}`.s;
      $("#rlist").innerHTML = html`${d.items.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Request</th><th>Customer</th><th class="num">Items</th><th class="num">Total</th><th>Status</th><th>Sent</th></tr></thead><tbody>
        ${d.items.map((r) => html`<tr><td><a href="#/requests/${r.id}"><b>${r.request_no}</b></a></td><td>${r.customer_name}<br><span class="small muted">${r.phone}${r.area ? " · " + r.area : ""}</span></td><td class="num">${r.item_count}</td><td class="num">${amount(r)}</td><td>${mark(r.status)}</td><td class="small nowrap">${fmt.dt(r.created_at)}</td></tr>`)}</tbody></table></div>`
        : html`<div class="empty"><div class="big">📝</div>No order requests here.</div>`}`.s;
      const pg = $("#rpager"); pg.innerHTML = ""; pg.appendChild(pager(d.total, d.page, d.per_page, (p) => { f.page = p; load(); }));
    };
    const load = () => GET("/admin/requests" + qs(f)).then((d) => { if (!stale()) show(d); }).catch(fail);
    $("#rq").addEventListener("input", debounce((e) => { f.q = e.target.value; f.page = 1; load(); }, 300));
    show(first);
  }, { perm: "orders.view", nav: { label: "Order requests", icon: "📝", group: "Sales" } });

  route("#/requests/:id", async (params, el, stale) => {
    const r = await GET("/admin/requests/" + params.id);
    if (stale()) return;
    const open = ["new", "contacted"].includes(r.status), edit = open && can("orders.manage");
    const total = (i) => (i.unit_price === null ? "—" : fmt.money(i.unit_price * i.qty));
    const text = `Hello ${r.customer_name}, this is ${r.store_name} about your order request ${r.request_no}.\n\n` + r.items.map((i, n) => `${n + 1}. ${i.name} × ${i.qty}${i.unit_price === null ? "" : " = " + fmt.money(i.unit_price * i.qty)}`).join("\n") + (r.unpriced ? "" : `\n\nItems total: ${fmt.money(r.total)}`);
    const wa = r.pii_hidden ? "" : "https://wa.me/91" + r.phone + "?text=" + encodeURIComponent(text);
    el.innerHTML = html`<div class="crumbs"><a href="#/requests">Order requests</a> › ${r.request_no}</div>
      <div class="page-head"><div><h1>Request ${r.request_no}</h1><p>Sent ${fmt.dt(r.created_at)} · ${mark(r.status)}</p></div>
        <div class="row">${wa ? html`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">💬 WhatsApp customer</a>` : ""}${can("orders.manage") ? html`${r.status === "new" ? html`<button class="btn ghost" data-to="contacted">Mark as contacted</button>` : ""}${open ? html`<button class="btn" data-to="confirmed">Confirm</button>` : ""}${r.status !== "cancelled" ? html`<button class="btn soft-danger" data-to="cancelled">Cancel request</button>` : ""}` : ""}</div></div>
      <div class="grid" style="grid-template-columns:${window.innerWidth < 1000 ? "minmax(0,1fr)" : "minmax(0,1.6fr) minmax(0,1fr)"}">
        <form class="card" id="prices"><div class="card-head"><h2>Items</h2>${edit ? html`<button class="btn sm">Save prices</button>` : ""}</div>
          <div class="table-wrap"><table class="t"><thead><tr><th>Product</th><th class="num">Qty</th><th class="num">Price each (₹)</th><th class="num">Total</th></tr></thead><tbody>
            ${r.items.map((i) => html`<tr><td><div class="pcell">${i.thumb ? html`<img class="thumb" src="../${i.thumb}" alt="">` : html`<span class="thumb">📦</span>`}<span>${i.product_id ? html`<a href="#/products/${i.product_id}"><b>${i.name}</b></a>` : html`<b>${i.name}</b>`}<small>${i.sku || ""}</small>${i.note ? html`<small style="display:block">Customer note: ${i.note}</small>` : ""}</span></div></td><td class="num">${i.qty}</td>
              <td class="num">${edit ? html`<input type="number" min="0.01" step="0.01" data-item="${i.id}" value="${i.unit_price === null ? "" : Number(i.unit_price)}" aria-label="Price of ${i.name}" style="width:110px;text-align:right">` : i.unit_price === null ? "—" : fmt.money(i.unit_price)}</td><td class="num"><b>${total(i)}</b></td></tr>`)}</tbody>
            <tfoot><tr><td colspan="3">${r.unpriced ? "Total of priced items" : "Items total"}</td><td class="num">${fmt.money(r.total)}</td></tr></tfoot></table></div>
          <div class="card-body small muted">${r.unpriced ? `${r.unpriced} item(s) still need a price before you can confirm.` : "Delivery is not included."} Confirming does not reduce stock.</div></form>
        <div class="stack"><div class="card"><div class="card-head"><h2>Customer</h2></div><div class="card-body"><dl class="kv"><dt>Name</dt><dd>${r.customer_name}</dd><dt>Phone</dt><dd>${r.pii_hidden ? r.phone : html`<a href="tel:+91${r.phone}">${r.phone}</a>`}</dd>${r.area ? html`<dt>Area</dt><dd>${r.area}</dd>` : ""}${r.customer_note ? html`<dt>Message</dt><dd style="white-space:pre-line">${r.customer_note}</dd>` : ""}</dl></div></div>
          <div class="card"><div class="card-head"><h2>History</h2></div><div class="card-body">${r.history.map((h) => html`<div style="padding:6px 0;border-bottom:1px solid var(--line-2)" class="small"><b>${LABEL[h.to_status]}</b> ${h.note ? "· " + h.note : ""}<br><span class="faint">${h.admin_name || "Website"} · ${fmt.dt(h.created_at)}</span></div>`)}</div></div></div></div>`.s;
    const reload = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
    const typed = () => Object.fromEntries($$("[data-item]").map((i) => [i.dataset.item, i.value === "" ? null : Number(i.value)]));
    const dirty = () => $$("[data-item]").some((i) => i.value !== i.defaultValue);
    const save = () => api("POST", `/admin/requests/${r.id}/prices`, { prices: typed() });
    $("#prices").onsubmit = async (e) => { e.preventDefault(); if (!edit) return; try { await save(); toast("Prices saved"); reload(); } catch (err) { fail(err); } };
    $$("[data-to]").forEach((b) => (b.onclick = async () => {
      const to = b.dataset.to;
      const ok = await modal({ title: { contacted: "Mark as contacted", confirmed: "Confirm this request", cancelled: "Cancel this request" }[to], body: html`${to === "cancelled" ? html`<p>A cancelled request can't be opened again.</p>` : ""}<label class="f">Note (optional)<input data-n maxlength="500"></label>`,
        actions: [{ label: "Back", cls: "ghost", value: null }, { label: { contacted: "Mark as contacted", confirmed: "Confirm", cancelled: "Cancel request" }[to], cls: to === "cancelled" ? "danger" : "", onClick: async (c, m) => { if (to !== "cancelled" && dirty()) await save(); await api("POST", `/admin/requests/${r.id}/status`, { status: to, note: $("[data-n]", m).value }); c(true); } }] });
      if (ok) { toast(`Request ${LABEL[to].toLowerCase()}`); reload(); }
    }));
  }, { perm: "orders.view" });
})();
