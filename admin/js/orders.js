/* Orders, invoices, payments & refunds, customers, and payment/shipping settings. */
(function () {
  "use strict";
  const { route, api, GET, qs, html, raw, $, $$, fmt, badge, can, toast, fail, modal, confirmBox, passwordBox, formData, exportRows, debounce, pager } = Admin;
  const FLOW = ["new", "confirmed", "processing", "packed", "shipped", "delivered"];
  const LABEL = Object.fromEntries(Object.entries(Admin.STATUS).map(([k, v]) => [k, v[0]]));

  /* ================= ORDERS LIST ================= */
  route("#/orders", async (params, el) => {
    const f = { q: params.q || "", status: params.status || "", payment_status: "", payment_method: "", from: "", to: "", customer_id: params.customer || "", page: 1, per_page: 25 };
    const sel = new Set();
    el.innerHTML = html`<div class="page-head"><div><h1>Orders</h1><p>Orders placed on the website. Confirming an order deducts stock automatically.</p></div><div class="row">${Admin.exportMenu("orders")}</div></div>
      <div class="card"><div class="tabs" id="stabs"></div>
        <div class="toolbar"><input type="search" id="oq" placeholder="Order no., customer name or phone…" value="${f.q}"><select id="opay"><option value="">Any payment</option><option value="COD">Cash on Delivery</option><option value="UPI">UPI</option><option value="ONLINE">Online</option></select>
          <select id="ops"><option value="">Any payment status</option>${["pending", "paid", "failed", "refunded", "partially_refunded"].map((s) => html`<option value="${s}">${LABEL[s]}</option>`)}</select>
          <label class="row small" style="gap:6px">From <input type="date" id="ofrom" style="width:auto"></label><label class="row small" style="gap:6px">To <input type="date" id="oto" style="width:auto"></label></div>
        <div class="bulkbar" id="obulk" hidden><b id="osel"></b><span>Change status to</span><select id="obstatus" style="width:auto">${FLOW.concat(["cancelled"]).map((s) => html`<option value="${s}">${LABEL[s]}</option>`)}</select><button class="btn sm" id="obgo">Apply</button></div>
        <div id="olist"></div><div id="opager"></div></div>`.s;
    let last = [];
    const load = async () => {
      const d = await GET("/admin/orders" + qs(f));
      last = d.items;
      const counts = d.status_counts, total = Object.values(counts).reduce((a, b) => a + Number(b), 0);
      $("#stabs").innerHTML = html`<a href="#/orders" class="${!f.status ? "on" : ""}" data-s="">All <span class="n">${total}</span></a>${FLOW.concat(["cancelled", "returned"]).map((s) => html`<a href="#/orders?status=${s}" class="${f.status === s ? "on" : ""}" data-s="${s}">${LABEL[s]} <span class="n">${counts[s] || 0}</span></a>`)}`.s;
      $("#olist").innerHTML = html`${d.items.length ? html`<div class="table-wrap"><table class="t"><thead><tr>${can("orders.manage") ? html`<th class="cb"><input type="checkbox" id="oall"></th>` : ""}<th>Order</th><th>Customer</th><th class="num">Items</th><th class="num">Total</th><th>Payment</th><th>Status</th><th>Placed</th></tr></thead><tbody>
        ${d.items.map((o) => html`<tr>${can("orders.manage") ? html`<td class="cb"><input type="checkbox" data-o="${o.id}" ${sel.has(o.id) ? raw("checked") : ""}></td>` : ""}<td><a href="#/orders/${o.id}"><b>${o.order_no}</b></a>${o.gift_wrap ? " 🎀" : ""}</td>
          <td>${o.customer_name}<br><span class="small muted">${o.phone} · ${o.city}</span></td><td class="num">${o.item_count}</td><td class="num"><b>${fmt.money(o.total)}</b>${Number(o.discount) ? html`<br><span class="small muted">−${fmt.money(o.discount)} ${o.coupon_code || ""}</span>` : ""}</td>
          <td>${o.payment_method}<br>${badge(o.payment_status)}</td><td>${badge(o.status)}</td><td class="small nowrap">${fmt.dt(o.created_at)}</td></tr>`)}</tbody></table></div>` : html`<div class="empty"><div class="big">🧾</div>No orders match these filters.</div>`}`.s;
      const pg = $("#opager"); pg.innerHTML = ""; pg.appendChild(pager(d.total, d.page, d.per_page, (n) => { f.page = n; load().catch(fail); }));
      const all = $("#oall"); if (all) all.onchange = () => { d.items.forEach((o) => (all.checked ? sel.add(o.id) : sel.delete(o.id))); load(); upd(); };
    };
    const upd = () => { $("#obulk").hidden = !sel.size; $("#osel").textContent = sel.size + " selected"; };
    $("#olist").addEventListener("change", (e) => { const c = e.target.closest("[data-o]"); if (c) { c.checked ? sel.add(Number(c.dataset.o)) : sel.delete(Number(c.dataset.o)); upd(); } });
    $("#obgo").onclick = async () => {
      const s = $("#obstatus").value;
      if (!(await confirmBox(`Change ${sel.size} order(s) to “${LABEL[s]}”?${s === "confirmed" ? " Stock will be deducted." : s === "cancelled" ? " Stock will be restored." : ""}`))) return;
      try { const r = await api("POST", "/admin/orders/bulk-status", { ids: [...sel], status: s }); r.errors.length ? toast(`${r.updated} updated; ${r.errors.length} failed: ${r.errors[0].error}`, "err") : toast(`${r.updated} order(s) updated`); sel.clear(); upd(); load(); } catch (e) { fail(e); }
    };
    $("#oq").addEventListener("input", debounce((e) => { f.q = e.target.value; f.page = 1; load().catch(fail); }, 300));
    [["#opay", "payment_method"], ["#ops", "payment_status"], ["#ofrom", "from"], ["#oto", "to"]].forEach(([s, k]) => ($(s).onchange = (e) => { f[k] = e.target.value; f.page = 1; load().catch(fail); }));
    Admin.exporters.orders = async (fm) => {
      const d = await GET("/admin/orders" + qs({ ...f, page: 1, per_page: 500 }));
      exportRows(fm, "sovamart-orders", [{ key: "order_no", label: "Order" }, { key: "created_at", label: "Placed" }, { key: "customer_name", label: "Customer" }, { key: "phone", label: "Phone" }, { key: "city", label: "City" }, { key: "status", label: "Status" }, { key: "payment_method", label: "Payment" }, { key: "payment_status", label: "Payment status" }, { key: "subtotal", label: "Subtotal", type: "money" }, { key: "discount", label: "Discount", type: "money" }, { key: "shipping", label: "Shipping", type: "money" }, { key: "total", label: "Total", type: "money" }], d.items, { title: "Orders" });
    };
    await load();
  }, { perm: "orders.view", nav: { label: "Orders", icon: "🧾", group: "Sales", badge: "orders" } });

  /* ================= ORDER DETAIL ================= */
  route("#/orders/:id", async (params, el, stale) => {
    const o = await GET("/admin/orders/" + params.id);
    if (stale()) return;
    const closed = ["cancelled", "returned"].includes(o.status);
    const idx = FLOW.indexOf(o.status);
    const next = !closed && idx >= 0 && idx < FLOW.length - 1 ? FLOW[idx + 1] : null;
    const pc = o.items[0] && o.items[0].unit_cost !== undefined ? raw("<td></td>") : "";
    const wa = o.pii_hidden ? null : "https://wa.me/91" + o.phone + "?text=" + encodeURIComponent(`Hello ${o.customer_name}, this is Sova Mart about your order ${o.order_no}. `);
    el.innerHTML = html`<div class="crumbs"><a href="#/orders">Orders</a> › ${o.order_no}</div>
      <div class="page-head"><div><h1>Order ${o.order_no}</h1><p>Placed ${fmt.dt(o.created_at)} · ${badge(o.status)} ${badge(o.payment_status)}</p></div>
        <div class="row no-print"><button class="btn ghost" id="printInv">🖨 Print invoice</button><button class="btn ghost" id="pdfInv">⬇ Invoice PDF</button>${wa ? html`<a class="btn ghost" target="_blank" rel="noopener" href="${wa}">💬 WhatsApp customer</a>` : ""}</div></div>
      ${closed ? "" : html`<div class="card card-pad no-print" style="margin-bottom:16px"><div class="steps">${FLOW.map((s, i) => html`<div class="step ${i < idx ? "done" : i === idx ? "cur" : ""}">${LABEL[s]}</div>`)}</div>
        ${can("orders.manage") ? html`<div class="row" style="margin-top:10px">${next ? html`<button class="btn" data-status="${next}">Mark as ${LABEL[next]} →</button>` : ""}
          <select id="anyStatus" style="width:auto"><option value="">Change status…</option>${FLOW.concat(["cancelled", "returned"]).filter((s) => s !== o.status).map((s) => html`<option value="${s}">${LABEL[s]}</option>`)}</select>
          <span class="small muted">${o.stock_deducted ? "✅ Stock has been deducted for this order." : "Stock is deducted when the order is confirmed."}</span></div>` : ""}</div>`}
      <div class="grid" style="grid-template-columns: minmax(0,1.6fr) minmax(0,1fr)" id="odGrid">
        <div class="stack">
          <div class="card"><div class="card-head"><h2>Items</h2></div><div class="table-wrap"><table class="t"><thead><tr><th>Product</th><th class="num">Price</th><th class="num">Qty</th><th class="num">Total</th>${o.items[0] && o.items[0].unit_cost !== undefined ? html`<th class="num">Profit</th>` : ""}</tr></thead><tbody>
            ${o.items.map((it) => html`<tr><td><div class="pcell">${it.thumb ? html`<img class="thumb" src="../${it.thumb}" alt="">` : html`<span class="thumb">📦</span>`}<span>${it.product_id ? html`<a href="#/products/${it.product_id}"><b>${it.name}</b></a>` : html`<b>${it.name}</b>`}<small>${it.sku || ""}</small></span></div></td>
              <td class="num">${fmt.money(it.unit_price)}${it.mrp && Number(it.mrp) > Number(it.unit_price) ? html`<br><s class="small faint">${fmt.money(it.mrp)}</s>` : ""}</td><td class="num">${it.qty}</td><td class="num"><b>${fmt.money(it.line_total)}</b></td>
              ${it.unit_cost !== undefined ? html`<td class="num">${fmt.money(it.line_total - it.unit_cost * it.qty)}</td>` : ""}</tr>`)}</tbody>
            <tfoot><tr><td colspan="3">Subtotal</td><td class="num">${fmt.money(o.subtotal)}</td>${pc}</tr>
              ${Number(o.discount) ? html`<tr><td colspan="3">Discount ${o.coupon_code ? `(${o.coupon_code})` : ""}</td><td class="num">−${fmt.money(o.discount)}</td>${pc}</tr>` : ""}
              <tr><td colspan="3">Delivery</td><td class="num">${Number(o.shipping) ? fmt.money(o.shipping) : "FREE"}</td>${pc}</tr><tr><td colspan="3" style="font-size:15px">Total</td><td class="num" style="font-size:15px">${fmt.money(o.total)}</td>${pc}</tr></tfoot></table></div></div>
          <div class="card"><div class="card-head"><h2>Payments</h2><div class="row">${can("payments.manage") && !closed ? html`<button class="btn ghost sm" id="addPay">＋ Record payment</button>` : ""}${can("orders.refund") && o.paid - o.refunded > 0 ? html`<button class="btn soft-danger sm" id="refund">↩ Refund</button>` : ""}</div></div>
            <div class="card-body"><dl class="kv"><dt>Method</dt><dd>${o.payment_method === "COD" ? "Cash on Delivery" : o.payment_method}</dd><dt>Status</dt><dd>${badge(o.payment_status)}</dd><dt>Paid</dt><dd>${fmt.money(o.paid)}</dd>${o.refunded ? html`<dt>Refunded</dt><dd>${fmt.money(o.refunded)}</dd>` : ""}${o.payment_method === "UPI" ? html`<dt>Store UPI ID</dt><dd class="mono">${o.store.upi}</dd>` : ""}</dl></div>
            ${o.payments.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Type</th><th>Method</th><th class="num">Amount</th><th>Reference</th><th>By</th></tr></thead><tbody>${o.payments.map((pm) => html`<tr><td class="nowrap small">${fmt.dt(pm.created_at)}</td><td>${pm.type === "refund" ? badge("refunded", "Refund") : badge(pm.status)}</td><td>${pm.method}</td><td class="num">${fmt.money(pm.amount)}</td><td class="small mono">${pm.reference || "—"}<br><span class="muted">${pm.note || ""}</span></td><td class="small">${pm.recorded_by_name || "system"}${pm.authorized_by_name ? html`<br><span class="muted">authorised by ${pm.authorized_by_name}</span>` : ""}</td></tr>`)}</tbody></table></div>` : ""}</div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-head"><h2>Customer</h2>${o.customer_id ? html`<a href="#/customers/${o.customer_id}">Profile →</a>` : ""}</div><div class="card-body">
            ${o.pii_hidden ? html`<div class="alert warn small" style="margin-bottom:10px">Contact details are hidden for your role.</div>` : ""}
            <dl class="kv"><dt>Name</dt><dd>${o.customer_name}</dd><dt>Phone</dt><dd>${o.pii_hidden ? o.phone : html`<a href="tel:+91${o.phone}">${o.phone}</a>`}</dd>${o.email ? html`<dt>Email</dt><dd>${o.email}</dd>` : ""}
              <dt>Address</dt><dd>${o.address}${o.landmark ? html`<br>Landmark: ${o.landmark}` : ""}<br>${o.city}, ${o.state} – ${o.pincode}</dd>${o.gift_wrap ? html`<dt>Gift wrap</dt><dd>🎀 Yes</dd>` : ""}${o.customer_notes ? html`<dt>Customer note</dt><dd>${o.customer_notes}</dd>` : ""}</dl></div></div>
          <div class="card"><div class="card-head"><h2>Internal notes</h2></div><div class="card-body">${can("orders.manage") ? html`<form id="noteForm" class="row" style="flex-wrap:nowrap;margin-bottom:12px"><input name="note" placeholder="Add a note for your team (not visible to the customer)" maxlength="2000"><button class="btn sm">Add</button></form>` : ""}
            ${o.notes.length ? o.notes.map((n) => html`<div style="padding:8px 0;border-bottom:1px solid var(--line-2)"><div>${n.note}</div><div class="small faint">${n.admin_name} · ${fmt.dt(n.created_at)}</div></div>`) : html`<p class="muted small">No notes yet.</p>`}</div></div>
          <div class="card"><div class="card-head"><h2>Status history</h2></div><div class="card-body">${o.history.map((h) => html`<div style="padding:6px 0;border-bottom:1px solid var(--line-2)" class="small"><b>${h.from_status ? LABEL[h.from_status] + " → " : ""}${LABEL[h.to_status]}</b> ${h.note ? "· " + h.note : ""}<br><span class="faint">${h.admin_name || "Website"} · ${fmt.dt(h.created_at)}</span></div>`)}</div></div>
        </div></div>`.s;
    if (window.innerWidth < 1000) $("#odGrid").style.gridTemplateColumns = "1fr";
    const reload = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
    const setStatus = async (s) => {
      const note = await modal({ title: `Mark as ${LABEL[s]}`, body: html`<p>${s === "confirmed" && !o.stock_deducted ? "Stock will be deducted for every item. " : ""}${["cancelled", "returned"].includes(s) && o.stock_deducted ? "Stock will be added back. " : ""}${s === "delivered" && o.payment_method === "COD" && o.payment_status === "pending" ? (can("payments.manage") ? "The COD payment will be recorded as collected. " : "Someone who may record payments has to record the cash. ") : ""}</p><label class="f">Note (optional)<input data-n maxlength="500" placeholder="${s === "shipped" ? "Courier & tracking number" : ""}"></label>`,
        actions: [{ label: "Cancel", cls: "ghost", value: null }, { label: "Confirm", cls: ["cancelled", "returned"].includes(s) ? "danger" : "", onClick: (c, r) => c({ note: $("[data-n]", r).value }) }] });
      if (!note) return;
      try { await api("POST", `/admin/orders/${o.id}/status`, { status: s, note: note.note }); toast(`Order marked as ${LABEL[s]}`); reload(); } catch (e) { fail(e); }
    };
    $$("[data-status]").forEach((b) => (b.onclick = () => setStatus(b.dataset.status)));
    const any = $("#anyStatus"); if (any) any.onchange = () => { if (any.value) setStatus(any.value); any.value = ""; };
    const nf = $("#noteForm"); if (nf) nf.onsubmit = async (e) => { e.preventDefault(); const d = formData(nf); if (!d.note.trim()) return; try { await api("POST", `/admin/orders/${o.id}/notes`, d); toast("Note added"); reload(); } catch (err) { fail(err); } };
    const ap = $("#addPay"); if (ap) ap.onclick = async () => {
      const ok = await modal({ title: "Record payment", body: html`<form class="form-grid" data-f><label class="f">Method<select name="method">${["UPI", "COD", "CASH", "BANK", "ONLINE"].map((m) => html`<option ${m === o.payment_method ? raw("selected") : ""}>${m}</option>`)}</select></label>
          <label class="f">Amount (₹)<input type="number" name="amount" min="0.01" step="0.01" value="${Math.max(0, o.total - o.paid + o.refunded)}"></label>
          <label class="f full">Transaction reference / UTR<input name="reference" maxlength="120" placeholder="12-digit UPI reference from the payment screenshot"></label>
          <label class="f full">Note<input name="note" maxlength="500"></label></form><p class="small muted">Never store card numbers or UPI PINs. Only the transaction reference is needed.</p>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: "Save payment", onClick: async (c, r) => { await api("POST", `/admin/orders/${o.id}/payments`, formData($("[data-f]", r))); toast("Payment recorded"); c(true); } }] });
      if (ok) reload();
    };
    const rf = $("#refund"); if (rf) rf.onclick = async () => {
      const ok = await modal({ title: "Refund payment", body: html`<div class="alert warn">Refunds need your password as authorisation and are recorded in the audit log. Send the money to the customer first (UPI/bank), then record it here.</div><div class="sp"></div>
        <form class="form-grid" data-f><label class="f">Amount (₹)<input type="number" name="amount" min="0.01" step="0.01" max="${o.paid - o.refunded}" value="${o.paid - o.refunded}"></label>
          <label class="f">Refund method<select name="method"><option>UPI</option><option>BANK</option><option>CASH</option><option>ONLINE</option></select></label>
          <label class="f">Refund reference<input name="reference" maxlength="120"></label><label class="f">Reason *<input name="reason" required maxlength="500"></label>
          <label class="f full">Your password<input type="password" name="password" autocomplete="current-password"></label></form>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: "Authorise refund", cls: "danger", onClick: async (c, r) => { await api("POST", `/admin/orders/${o.id}/refund`, formData($("[data-f]", r))); toast("Refund recorded"); c(true); } }] });
      if (ok) reload();
    };
    const invHtml = () => invoice(o);
    $("#printInv").onclick = () => { const w = window.open("", "_blank"); if (!w) return toast("Allow pop-ups to print the invoice.", "err"); w.document.write(invHtml()); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); };
    $("#pdfInv").onclick = () => invoicePdf(o);
  }, { perm: "orders.view" });

  function invoice(o) {
    const e = Admin.esc;
    const rows = o.items.map((it, i) => `<tr><td>${i + 1}</td><td>${e(it.name)}<br><small>${e(it.sku || "")}</small></td><td class="r">₹${fmt.num(it.unit_price)}</td><td class="r">${it.qty}</td><td class="r">₹${fmt.num(it.line_total)}</td></tr>`).join("");
    return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${e(o.order_no)}</title><style>
      body{font-family:Inter,Arial,sans-serif;color:#111a33;margin:32px;font-size:13px} h1{margin:0;font-size:22px;color:#1f4fd1} .top{display:flex;justify-content:space-between;border-bottom:3px solid #c9a227;padding-bottom:14px;margin-bottom:18px}
      table{width:100%;border-collapse:collapse;margin-top:14px} th{background:#0b1736;color:#fff;text-align:left;padding:8px} td{padding:8px;border-bottom:1px solid #e6e9f2} .r{text-align:right} .tot td{border:0;padding:4px 8px} .grand td{font-size:16px;font-weight:700;border-top:2px solid #0b1736}
      .muted{color:#63708f} .box{display:flex;gap:40px;margin-top:6px}</style></head><body>
      <div class="top"><div><h1>${e(o.store.name)}</h1><div class="muted">${e(o.store.legal_name)}<br>${e(o.store.address)}<br>${e(o.store.phone)} · ${e(o.store.email)}</div></div>
      <div style="text-align:right"><h2 style="margin:0">INVOICE</h2><div>No. <b>${e(o.order_no)}</b><br>Date: ${e(fmt.date(o.created_at))}<br>Payment: ${e(o.payment_method)} (${e(o.payment_status)})</div></div></div>
      <div class="box"><div><b>Bill to</b><br>${e(o.customer_name)}<br>${e(o.phone)}<br>${e(o.address)}<br>${e(o.city)}, ${e(o.state)} – ${e(o.pincode)}</div></div>
      <table><thead><tr><th>#</th><th>Item</th><th class="r">Price</th><th class="r">Qty</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
      <table style="width:300px;margin-left:auto"><tbody class="tot"><tr><td>Subtotal</td><td class="r">₹${fmt.num(o.subtotal)}</td></tr>${Number(o.discount) ? `<tr><td>Discount ${e(o.coupon_code || "")}</td><td class="r">−₹${fmt.num(o.discount)}</td></tr>` : ""}
      <tr><td>Delivery</td><td class="r">${Number(o.shipping) ? "₹" + fmt.num(o.shipping) : "FREE"}</td></tr><tr class="grand"><td>Total</td><td class="r">₹${fmt.num(o.total)}</td></tr></tbody></table>
      <p class="muted" style="margin-top:30px">Thank you for shopping with ${e(o.store.name)}! Prices include all taxes. This is a computer-generated invoice.</p></body></html>`;
  }

  function invoicePdf(o) {
    if (!window.jspdf) return toast("PDF library is still loading, try again in a moment.", "err");
    const doc = new jspdf.jsPDF({ unit: "pt", format: "a4" });
    const rs = (n) => "Rs " + fmt.num(n);
    doc.setFillColor(11, 23, 54); doc.rect(0, 0, 595, 90, "F");
    doc.setTextColor(255); doc.setFontSize(20); doc.text(o.store.name, 40, 45);
    doc.setFontSize(9); doc.text(`${o.store.legal_name} · ${o.store.address}`, 40, 62); doc.text(`${o.store.phone} · ${o.store.email}`, 40, 75);
    doc.setFontSize(16); doc.text("INVOICE", 555, 45, { align: "right" }); doc.setFontSize(9); doc.text(`No. ${o.order_no}`, 555, 62, { align: "right" }); doc.text(`Date ${fmt.date(o.created_at)}`, 555, 75, { align: "right" });
    doc.setTextColor(17, 26, 51); doc.setFontSize(10); doc.text("Bill to", 40, 120);
    doc.setFontSize(9); [o.customer_name, o.phone, o.address, `${o.city}, ${o.state} - ${o.pincode}`].forEach((l, i) => doc.text(String(l), 40, 135 + i * 12, { maxWidth: 300 }));
    doc.text(`Payment: ${o.payment_method} (${o.payment_status})`, 555, 135, { align: "right" });
    doc.autoTable({ startY: 195, head: [["#", "Item", "Price", "Qty", "Amount"]], body: o.items.map((it, i) => [i + 1, it.name + (it.sku ? `\n${it.sku}` : ""), rs(it.unit_price), it.qty, rs(it.line_total)]),
      headStyles: { fillColor: [31, 79, 209] }, styles: { fontSize: 9 }, columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } } });
    let y = doc.lastAutoTable.finalY + 18;
    const line = (l, v, bold) => { doc.setFont(undefined, bold ? "bold" : "normal"); doc.text(l, 380, y); doc.text(v, 555, y, { align: "right" }); y += 16; };
    line("Subtotal", rs(o.subtotal)); if (Number(o.discount)) line(`Discount ${o.coupon_code || ""}`, "-" + rs(o.discount)); line("Delivery", Number(o.shipping) ? rs(o.shipping) : "FREE"); doc.setFontSize(12); line("Total", rs(o.total), true);
    doc.setFontSize(8); doc.setFont(undefined, "normal"); doc.setTextColor(99, 112, 143); doc.text(`Thank you for shopping with ${o.store.name}! Prices include all taxes. Computer-generated invoice.`, 40, 800);
    doc.save(`invoice-${o.order_no}.pdf`);
  }

  /* ================= CUSTOMERS ================= */
  route("#/customers", async (params, el) => {
    const f = { q: "", status: "", sort: "recent", page: 1, per_page: 25 };
    el.innerHTML = html`<div class="page-head"><div><h1>Customers</h1><p>Created automatically from website orders.${can("customers.pii") ? "" : " Contact details are hidden for your role."}</p></div>${can("customers.export") && can("customers.pii") ? html`<div class="row">${Admin.exportMenu("customers")}</div>` : ""}</div>
      <div class="card"><div class="toolbar"><input type="search" id="cq" placeholder="Name, phone, email or city…"><select id="cst"><option value="">All</option><option value="active">Active</option><option value="blocked">Blocked</option></select>
        <select id="csort"><option value="recent">Newest</option><option value="spent">Top spenders</option><option value="orders">Most orders</option><option value="name">Name</option></select></div><div id="clist"></div><div id="cpager"></div></div>`.s;
    const load = async () => {
      const d = await GET("/admin/customers" + qs(f));
      $("#clist").innerHTML = html`${d.items.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Customer</th><th>Contact</th><th>City</th><th class="num">Orders</th><th class="num">Total spent</th><th>Last order</th><th>Since</th><th>Status</th></tr></thead><tbody>
        ${d.items.map((c) => html`<tr><td><a href="#/customers/${c.id}"><b>${c.name}</b></a></td><td class="small">${c.phone}${c.email ? html`<br>${c.email}` : ""}</td><td>${c.city || "—"}</td><td class="num">${c.order_count}</td><td class="num"><b>${fmt.money(c.total_spent)}</b></td><td class="small">${fmt.ago(c.last_order_at)}</td><td class="small">${fmt.date(c.created_at)}</td><td>${badge(c.status)}</td></tr>`)}</tbody></table></div>` : html`<div class="empty"><div class="big">👥</div>No customers yet.</div>`}`.s;
      const pg = $("#cpager"); pg.innerHTML = ""; pg.appendChild(pager(d.total, f.page, f.per_page, (n) => { f.page = n; load().catch(fail); }));
    };
    $("#cq").addEventListener("input", debounce((e) => { f.q = e.target.value; f.page = 1; load().catch(fail); }, 300));
    $("#cst").onchange = (e) => { f.status = e.target.value; load().catch(fail); };
    $("#csort").onchange = (e) => { f.sort = e.target.value; load().catch(fail); };
    Admin.exporters.customers = async (fm) => { const d = await GET("/admin/customers/export"); exportRows(fm, "sovamart-customers", d.columns.map((c) => ({ key: c, label: c, type: c === "total_spent" ? "money" : c === "orders" ? "number" : "text" })), d.rows, { title: "Customers" }); };
    await load();
  }, { perm: "customers.view", nav: { label: "Customers", icon: "👥", group: "Sales" } });

  route("#/customers/:id", async (params, el, stale) => {
    const c = await GET("/admin/customers/" + params.id);
    if (stale()) return;
    el.innerHTML = html`<div class="crumbs"><a href="#/customers">Customers</a> › ${c.name}</div>
      <div class="page-head"><div><h1>${c.name}</h1><p>Customer since ${fmt.date(c.created_at)} · ${badge(c.status)}</p></div>
        ${can("customers.manage") ? html`<button class="btn ${c.status === "blocked" ? "" : "soft-danger"}" id="blockBtn">${c.status === "blocked" ? "Unblock customer" : "Block customer"}</button>` : ""}</div>
      <div class="stats"><div class="stat gold"><div class="label">Total spent</div><div class="value">${fmt.money(c.stats.total_spent)}</div></div><div class="stat"><div class="label">Orders</div><div class="value">${c.stats.orders}</div></div>
        <div class="stat"><div class="label">First order</div><div class="value" style="font-size:16px">${fmt.date(c.stats.first_order)}</div></div><div class="stat"><div class="label">Last order</div><div class="value" style="font-size:16px">${fmt.date(c.stats.last_order)}</div></div></div><div class="sp"></div>
      <div class="grid g2"><div class="card"><div class="card-head"><h2>Details</h2></div><div class="card-body"><dl class="kv"><dt>Phone</dt><dd>${c.phone}</dd><dt>Email</dt><dd>${c.email || "—"}</dd><dt>Address</dt><dd>${c.address || "—"}${c.city ? html`<br>${c.city}, ${c.state} – ${c.pincode}` : ""}</dd></dl>
        ${can("customers.manage") ? html`<div class="sp"></div><label class="f">Internal notes<textarea id="cnotes" rows="3">${c.notes || ""}</textarea></label><button class="btn sm" id="saveNotes" style="margin-top:8px">Save notes</button>` : ""}</div></div>
      <div class="card"><div class="card-head"><h2>Order history</h2></div>${c.orders.length ? html`<div class="table-wrap"><table class="t"><tbody>${c.orders.map((o) => html`<tr><td><a href="#/orders/${o.id}"><b>${o.order_no}</b></a><br><span class="small muted">${fmt.dt(o.created_at)}</span></td><td>${badge(o.status)}</td><td>${o.payment_method}</td><td class="num"><b>${fmt.money(o.total)}</b></td></tr>`)}</tbody></table></div>` : html`<div class="empty">No orders.</div>`}</div></div>`.s;
    const bb = $("#blockBtn"); if (bb) bb.onclick = async () => {
      const block = c.status !== "blocked";
      if (block && !(await confirmBox(`Block ${c.name}? They won't be able to place new orders.`, { ok: "Block", danger: true }))) return;
      try { await api("PUT", "/admin/customers/" + c.id, { status: block ? "blocked" : "active" }); toast(block ? "Customer blocked" : "Customer unblocked"); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (e) { fail(e); }
    };
    const sn = $("#saveNotes"); if (sn) sn.onclick = async () => { try { await api("PUT", "/admin/customers/" + c.id, { notes: $("#cnotes").value }); toast("Notes saved"); } catch (e) { fail(e); } };
  }, { perm: "customers.view" });

  /* ================= PAYMENTS ================= */
  route("#/payments", async (params, el) => {
    let tab = params.tab || "ledger";
    const f = { from: fmt.monthStart(), to: fmt.today(), method: "" };
    el.innerHTML = html`<div class="page-head"><div><h1>Payments</h1><p>Payment status, transaction references, reconciliation and payment settings. Card numbers and UPI PINs are never stored.</p></div></div>
      <div class="card"><div class="tabs"><button data-t="ledger">Payment ledger</button><button data-t="pending">Awaiting payment</button>${can("payments.manage") ? html`<button data-t="settings">Payment & delivery settings</button>` : ""}</div><div id="paybody"></div></div>`.s;
    const setTab = (t) => { tab = t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === t)); render().catch(fail); };
    $$("[data-t]").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));
    async function render() {
      const body = $("#paybody");
      if (tab === "settings") return Admin.settingsForm(body, ["payment", "shipping"]);
      const d = await GET("/admin/payments" + qs(f));
      if (tab === "pending") {
        body.innerHTML = html`${d.pending_orders.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Order</th><th>Customer</th><th>Method</th><th>Status</th><th class="num">Total</th><th>Placed</th></tr></thead><tbody>${d.pending_orders.map((o) => html`<tr><td><a href="#/orders/${o.id}"><b>${o.order_no}</b></a></td><td>${o.customer_name}</td><td>${o.payment_method}</td><td>${badge(o.status)}</td><td class="num">${fmt.money(o.total)}</td><td class="small">${fmt.dt(o.created_at)}</td></tr>`)}</tbody></table></div>` : html`<div class="empty"><div class="big">✅</div>No orders awaiting payment.</div>`}`.s;
        return;
      }
      const s = d.summary;
      body.innerHTML = html`<div class="toolbar"><label class="row small" style="gap:6px">From <input type="date" id="pf" value="${f.from}" style="width:auto"></label><label class="row small" style="gap:6px">To <input type="date" id="pt" value="${f.to}" style="width:auto"></label>
        <select id="pm"><option value="">All methods</option>${["UPI", "COD", "CASH", "BANK", "ONLINE"].map((m) => html`<option ${f.method === m ? raw("selected") : ""}>${m}</option>`)}</select><span class="grow"></span>
        <span>Received <b>${fmt.money(s.received)}</b> · Refunded <b>${fmt.money(s.refunded)}</b> · Unreconciled <b>${s.unreconciled}</b></span>${Admin.exportMenu("pay")}</div>
        ${d.items.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Order</th><th>Type</th><th>Method</th><th class="num">Amount</th><th>Reference</th><th>Status</th><th>Reconciled</th></tr></thead><tbody>
        ${d.items.map((p) => html`<tr><td class="small nowrap">${fmt.dt(p.created_at)}</td><td><a href="#/orders/${p.order_id}">${p.order_no}</a><br><span class="small muted">${p.customer_name}</span></td><td>${p.type === "refund" ? badge("refunded", "Refund") : "Payment"}</td><td>${p.method}</td><td class="num"><b>${fmt.money(p.amount)}</b></td><td class="mono small">${p.reference || "—"}</td><td>${badge(p.status)}</td>
          <td>${can("payments.manage") ? html`<label class="switch"><input type="checkbox" data-rec="${p.id}" ${Number(p.reconciled) ? raw("checked") : ""}></label>` : Number(p.reconciled) ? "Yes" : "No"}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">No payments in this period.</div>`}`.s;
      Admin.exporters.pay = (fm) => exportRows(fm, "sovamart-payments", [{ key: "created_at", label: "When" }, { key: "order_no", label: "Order" }, { key: "type", label: "Type" }, { key: "method", label: "Method" }, { key: "amount", label: "Amount", type: "money" }, { key: "reference", label: "Reference" }, { key: "status", label: "Status" }, { key: "reconciled", label: "Reconciled" }], d.items, { title: "Payments", subtitle: `${f.from} to ${f.to}` });
      $("#pf").onchange = (e) => { f.from = e.target.value; render().catch(fail); };
      $("#pt").onchange = (e) => { f.to = e.target.value; render().catch(fail); };
      $("#pm").onchange = (e) => { f.method = e.target.value; render().catch(fail); };
      body.onchange = async (e) => { const r = e.target.closest("[data-rec]"); if (r) { try { await api("POST", `/admin/payments/${r.dataset.rec}/reconcile`, { reconciled: r.checked }); toast(r.checked ? "Marked reconciled" : "Marked unreconciled"); } catch (err) { fail(err); r.checked = !r.checked; } } };
    }
    setTab(tab);
  }, { perm: "payments.view", nav: { label: "Payments", icon: "💳", group: "Sales" } });
})();
