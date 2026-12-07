/* Smart pricing control (sheet, bulk updates, scheduled prices, history) and offers & coupons. */
(function () {
  "use strict";
  const { route, api, GET, qs, html, raw, $, $$, fmt, badge, can, toast, fail, modal, confirmBox, formData, exportRows, debounce } = Admin;

  /* ================= PRICING ================= */
  route("#/pricing", async (params, el) => {
    await Admin.loadCategories();
    let tab = params.tab || "sheet";
    let filter = { q: "", category: "" };
    let rows = [];
    const selected = new Set();
    el.innerHTML = html`<div class="page-head"><div><h1>Pricing control</h1><p>Costs, prices, discounts and margins for every product. Saved prices go live on the website immediately.</p></div></div>
      <div class="card"><div class="tabs">${[["sheet", "Price sheet"], ["bulk", "Bulk price update"], ["scheduled", "Scheduled prices"], ["history", "Price history"]].map(([k, l]) => html`<button data-t="${k}" class="${tab === k ? "on" : ""}">${l}</button>`)}</div><div id="pbody"></div></div>`.s;
    $$("[data-t]").forEach((b) => (b.onclick = () => { tab = b.dataset.t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x === b)); render(); }));

    async function render() {
      const body = $("#pbody");
      body.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
      try {
        if (tab === "sheet") await sheet(body);
        if (tab === "bulk") bulk(body);
        if (tab === "scheduled") await scheduled(body);
        if (tab === "history") await history(body);
      } catch (e) { fail(e); }
    }

    async function sheet(body) {
      rows = await GET("/admin/pricing" + qs(filter));
      const tot = rows.reduce((a, r) => ({ cost: a.cost + r.landed_cost, sell: a.sell + r.selling_price, profit: a.profit + r.gross_profit }), { cost: 0, sell: 0, profit: 0 });
      body.innerHTML = html`<div class="toolbar"><input type="search" id="pq" placeholder="Search…" value="${filter.q}"><select id="pcat">${Admin.catOptions(filter.category, { blank: "All categories" })}</select><span class="grow"></span>
        <span class="small muted">Avg margin <b>${tot.sell ? (tot.profit / tot.sell * 100).toFixed(1) : 0}%</b></span>${Admin.exportMenu("pricing")}
        <button class="btn sm" id="saveSheet">Save changed prices</button></div>
        <div class="bulkbar" id="pbulk" hidden><b id="psel"></b><button class="btn sm" id="pschedule">🕒 Schedule price change</button><button class="btn ghost sm" id="pbulkGo">％ Bulk update selected</button></div>
        <div class="table-wrap"><table class="t"><thead><tr><th class="cb"><input type="checkbox" id="pall"></th><th>Product</th><th class="num">Purchase</th><th class="num">Expenses</th><th class="num">Landed</th><th class="num">MRP</th><th class="num">Selling</th><th class="num">Disc.</th><th class="num">Profit</th><th class="num">Margin</th><th class="num">Markup</th><th class="num">Customer pays</th></tr></thead><tbody>
        ${rows.map((r) => html`<tr data-id="${r.id}"><td class="cb"><input type="checkbox" data-s="${r.id}"></td><td><a href="#/products/${r.id}?tab=pricing"><b>${r.name}</b></a><br><span class="small muted">${r.sku} · ${r.category_name || "—"}</span></td>
          <td><input type="number" min="0" step="0.01" data-k="purchase_price" value="${r.purchase_cost}" style="width:84px"></td>
          <td><input type="number" min="0" step="0.01" data-k="additional_expenses" value="${r.additional_expenses}" style="width:74px"></td>
          <td class="num" data-o="landed">${fmt.money(r.landed_cost)}</td>
          <td><input type="number" min="0" step="1" data-k="mrp" value="${r.mrp}" style="width:84px"></td>
          <td><input type="number" min="0" step="1" data-k="selling_price" value="${r.selling_price}" style="width:84px"></td>
          <td class="num" data-o="disc">${r.discount_percent}%</td>
          <td class="num" data-o="profit" style="color:${r.gross_profit < 0 ? "var(--bad)" : "var(--ok)"}">${fmt.money(r.gross_profit)}</td>
          <td class="num" data-o="margin">${r.profit_margin}%</td><td class="num" data-o="markup">${r.markup_percent}%</td>
          <td class="num"><b>${fmt.money(r.live_price)}</b>${r.offer ? html`<br><span class="small badge gold">${r.offer}</span>` : ""}</td></tr>`)}
        </tbody></table></div>`.s;
      Admin.exporters.pricing = (f) => exportRows(f, "sovamart-pricing", [{ key: "sku", label: "SKU" }, { key: "name", label: "Product" }, { key: "category_name", label: "Category" }, { key: "purchase_cost", label: "Purchase", type: "money" }, { key: "additional_expenses", label: "Expenses", type: "money" }, { key: "landed_cost", label: "Landed cost", type: "money" }, { key: "mrp", label: "MRP", type: "money" }, { key: "selling_price", label: "Selling price", type: "money" }, { key: "discount_percent", label: "Discount %", type: "percent" }, { key: "gross_profit", label: "Profit", type: "money" }, { key: "profit_margin", label: "Margin %", type: "percent" }, { key: "markup_percent", label: "Markup %", type: "percent" }, { key: "live_price", label: "Customer pays", type: "money" }], rows, { title: "Price sheet" });
      $("#pq").addEventListener("input", debounce((e) => { filter.q = e.target.value; sheet(body).catch(fail); }, 300));
      $("#pcat").addEventListener("change", (e) => { filter.category = e.target.value; sheet(body).catch(fail); });
      body.querySelector("tbody").addEventListener("input", (e) => {
        const tr = e.target.closest("tr"); if (!tr) return;
        tr.dataset.dirty = "1";
        const v = (k) => Number($(`[data-k=${k}]`, tr).value || 0);
        const landed = v("purchase_price") + v("additional_expenses"), mrp = v("mrp"), sp = v("selling_price"), profit = sp - landed;
        $("[data-o=landed]", tr).textContent = fmt.money(landed);
        $("[data-o=disc]", tr).textContent = (mrp ? ((mrp - sp) / mrp * 100).toFixed(1) : 0) + "%";
        const pe = $("[data-o=profit]", tr); pe.textContent = fmt.money(profit); pe.style.color = profit < 0 ? "var(--bad)" : "var(--ok)";
        $("[data-o=margin]", tr).textContent = (sp ? (profit / sp * 100).toFixed(1) : 0) + "%";
        $("[data-o=markup]", tr).textContent = (landed ? (profit / landed * 100).toFixed(1) : 0) + "%";
      });
      const upd = () => { $("#pbulk").hidden = !selected.size; $("#psel").textContent = selected.size + " selected"; };
      body.addEventListener("change", (e) => { const s = e.target.closest("[data-s]"); if (s) { s.checked ? selected.add(Number(s.dataset.s)) : selected.delete(Number(s.dataset.s)); upd(); } });
      $("#pall").onchange = (e) => { $$("[data-s]", body).forEach((c) => { c.checked = e.target.checked; c.checked ? selected.add(Number(c.dataset.s)) : selected.delete(Number(c.dataset.s)); }); upd(); };
      $("#pschedule").onclick = async () => { if (await Admin.schedulePrice([...selected])) { tab = "scheduled"; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === "scheduled")); render(); } };
      $("#pbulkGo").onclick = () => { tab = "bulk"; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === "bulk")); render(); };
      $("#saveSheet").onclick = async () => {
        const dirty = $$("tr[data-dirty]", body);
        if (!dirty.length) return toast("Nothing changed.", "info");
        const out = dirty.map((tr) => ({ id: Number(tr.dataset.id), ...Object.fromEntries($$("[data-k]", tr).map((i) => [i.dataset.k, Number(i.value || 0)])) }));
        try {
          const r = await api("POST", "/admin/products/bulk-edit", { rows: out });
          const bad = r.results.filter((x) => !x.ok);
          bad.length ? toast(`${out.length - bad.length} saved; ${bad.length} failed: ${bad[0].error}`, "err") : toast(`${out.length} price(s) saved — live on the website`);
          sheet(body);
        } catch (e) { fail(e); }
      };
    }

    function bulk(body) {
      body.innerHTML = html`<div class="card-body"><div class="grid g2"><form class="stack" id="bform">
        <label class="f">Apply to<select name="scope"><option value="all">All products</option><option value="category">One category</option>${selected.size ? html`<option value="products" selected>Selected products (${selected.size})</option>` : ""}</select></label>
        <label class="f" data-catwrap hidden>Category<select name="category_id">${Admin.catOptions("", { blank: "Choose…" })}</select></label>
        <label class="f">Price to change<select name="field"><option value="selling_price">Selling price</option><option value="mrp">MRP</option><option value="purchase_price">Purchase cost</option></select></label>
        <label class="f">How<select name="mode">
          <option value="percent">Increase / decrease by %  (e.g. 10 or -15)</option><option value="fixed">Increase / decrease by ₹ amount</option>
          <option value="markup">Set price = landed cost + markup %</option><option value="discount_from_mrp">Set selling price = MRP − discount % (festival/promo pricing)</option>
          <option value="round">Round to nearest ₹ (e.g. 9, 10, 50)</option></select></label>
        <label class="f">Value<input type="number" step="0.01" name="value" required></label>
        <label class="f">Reason (saved in price history)<input name="reason" maxlength="200" placeholder="e.g. Diwali festival pricing"></label>
        <div class="row"><button class="btn ghost" type="button" id="bprev">Preview changes</button><button class="btn" type="submit">Apply to website</button></div>
        <p class="small muted">Selling prices are never set above MRP. Every change is saved in price history and the audit log. To revert later, run the opposite update or use scheduled prices.</p>
      </form><div id="bprevOut"><div class="empty"><div class="big">％</div>Preview shows each product's old and new price before anything changes.</div></div></div></div>`.s;
      const f = $("#bform");
      f.scope.onchange = () => ($("[data-catwrap]", f).hidden = f.scope.value !== "category");
      const payload = (preview) => { const d = formData(f); return { ...d, category_id: d.category_id ? Number(d.category_id) : null, ids: [...selected], value: Number(d.value), preview }; };
      $("#bprev").onclick = async () => {
        try {
          const r = await api("POST", "/admin/pricing/bulk", payload(true));
          $("#bprevOut").innerHTML = html`<h3>${r.changes.length} product(s) will change</h3><div class="table-wrap" style="max-height:420px"><table class="t"><thead><tr><th>Product</th><th class="num">Now</th><th class="num">New</th></tr></thead><tbody>
            ${r.changes.map((c) => html`<tr><td>${c.name}</td><td class="num">${fmt.money(c.old)}</td><td class="num"><b>${fmt.money(c.new)}</b></td></tr>`)}</tbody></table></div>`.s;
        } catch (e) { fail(e); }
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        if (!(await confirmBox("Apply this price update? New prices go live on the website immediately.", { ok: "Apply" }))) return;
        try { const r = await api("POST", "/admin/pricing/bulk", payload(false)); toast(`${r.updated} price(s) updated — live on the website`); selected.clear(); tab = "sheet"; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === "sheet")); render(); } catch (err) { fail(err); }
      };
    }

    async function scheduled(body) {
      const list = await GET("/admin/pricing/scheduled");
      body.innerHTML = html`<div class="toolbar"><span class="muted grow">Scheduled changes apply automatically at the set time. Select products in the Price sheet tab to schedule several at once.</span></div>
        ${list.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Product</th><th class="num">Now</th><th class="num">New price</th><th class="num">New MRP</th><th>When</th><th>Status</th><th>Note</th><th></th></tr></thead><tbody>
        ${list.map((s) => html`<tr><td><a href="#/products/${s.product_id}">${s.product_name}</a><br><span class="small muted">${s.sku}</span></td><td class="num">${fmt.money(s.current_price)}</td><td class="num"><b>${fmt.money(s.new_price)}</b></td><td class="num">${s.new_mrp ? fmt.money(s.new_mrp) : "—"}</td>
          <td class="nowrap">${fmt.dt(s.run_at)}</td><td>${badge(s.status)}</td><td class="small">${s.note || ""}<br><span class="faint">by ${s.admin_name || "—"}</span></td>
          <td>${s.status === "scheduled" ? html`<button class="btn ghost sm" data-cancel="${s.id}">Cancel</button>` : ""}</td></tr>`)}</tbody></table></div>` : html`<div class="empty"><div class="big">🕒</div>No scheduled price changes.</div>`}`.s;
      body.onclick = async (e) => { const c = e.target.closest("[data-cancel]"); if (c) { try { await api("DELETE", "/admin/pricing/scheduled/" + c.dataset.cancel); toast("Cancelled"); scheduled(body); } catch (err) { fail(err); } } };
    }

    async function history(body) {
      const list = await GET("/admin/pricing/history");
      body.innerHTML = html`<div class="toolbar"><span class="grow muted">Last 300 price changes — who changed what, when and why.</span>${Admin.exportMenu("phist")}</div>
        <div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Product</th><th class="num">Cost</th><th class="num">MRP</th><th class="num">Selling price</th><th>By</th><th>Reason</th></tr></thead><tbody>
        ${list.map((h) => html`<tr><td class="nowrap">${fmt.dt(h.created_at)}</td><td><a href="#/products/${h.product_id}">${h.product_name}</a><br><span class="small muted">${h.sku}</span></td>
          <td class="num">${h.old_purchase !== null && h.old_purchase !== h.new_purchase ? html`<s class="faint">${fmt.money(h.old_purchase)}</s> ` : ""}${fmt.money(h.new_purchase)}</td>
          <td class="num">${h.old_mrp !== null && h.old_mrp !== h.new_mrp ? html`<s class="faint">${fmt.money(h.old_mrp)}</s> ` : ""}${fmt.money(h.new_mrp)}</td>
          <td class="num">${h.old_price !== null && h.old_price !== h.new_price ? html`<s class="faint">${fmt.money(h.old_price)}</s> ` : ""}<b>${fmt.money(h.new_price)}</b></td><td>${h.admin_name || "system"}</td><td class="small">${h.reason}</td></tr>`)}</tbody></table></div>`.s;
      Admin.exporters.phist = (f) => exportRows(f, "sovamart-price-history", [{ key: "created_at", label: "When" }, { key: "sku", label: "SKU" }, { key: "product_name", label: "Product" }, { key: "old_price", label: "Old price", type: "money" }, { key: "new_price", label: "New price", type: "money" }, { key: "old_mrp", label: "Old MRP", type: "money" }, { key: "new_mrp", label: "New MRP", type: "money" }, { key: "admin_name", label: "By" }, { key: "reason", label: "Reason" }], list, { title: "Price history" });
    }
    render();
  }, { perm: "pricing.manage", nav: { label: "Pricing", icon: "💹", group: "Catalog" } });

  /* ================= OFFERS & COUPONS ================= */
  route("#/offers", async (params, el) => {
    await Admin.loadCategories();
    let tab = params.new === "coupon" ? "coupons" : "offers";
    el.innerHTML = html`<div class="page-head"><div><h1>Offers & coupons</h1><p>Automatic discounts show on the website straight away; coupons are entered by customers at checkout.</p></div>
      <div class="row"><button class="btn ghost" id="newCoupon">＋ Coupon</button><button class="btn" id="newOffer">＋ Offer / sale</button></div></div>
      <div class="card"><div class="tabs"><button data-t="offers">Offers & sales</button><button data-t="coupons">Coupon codes</button></div><div id="obody"></div></div>`.s;
    const setTab = (t) => { tab = t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === t)); render().catch(fail); };
    $$("[data-t]").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));
    $("#newOffer").onclick = () => editOffer(null);
    $("#newCoupon").onclick = () => editCoupon(null);
    let offers = [], coupons = [];
    async function render() {
      const body = $("#obody");
      if (tab === "offers") {
        offers = await GET("/admin/offers");
        body.innerHTML = offers.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Offer</th><th>Discount</th><th>Applies to</th><th>Runs</th><th>Status</th><th></th></tr></thead><tbody>
          ${offers.map((o) => html`<tr><td><b>${o.name}</b><br><span class="small muted">${o.kind}${o.badge_text ? " · badge “" + o.badge_text + "”" : ""}</span></td>
            <td><b>${o.discount_type === "percent" ? Number(o.discount_value) + "% off" : fmt.money(o.discount_value) + " off"}</b></td>
            <td>${o.scope === "all" ? "All products" : `${o.scope_ids_list.length} ${o.scope === "category" ? "categor" + (o.scope_ids_list.length === 1 ? "y" : "ies") : "product(s)"}`}</td>
            <td class="small nowrap">${o.starts_at ? fmt.dt(o.starts_at) : "Now"} → ${o.ends_at ? fmt.dt(o.ends_at) : "no end"}</td><td>${badge(o.state)}</td>
            <td class="right nowrap"><button class="btn ghost sm" data-toggle="${o.id}">${o.is_active ? "Deactivate" : "Activate"}</button><button class="btn ghost sm" data-edit="${o.id}">Edit</button><button class="btn ghost sm icon" data-del="${o.id}">🗑</button></td></tr>`)}</tbody></table></div>`.s
          : html`<div class="empty"><div class="big">🔥</div><p>No offers yet. Create a festival sale, flash sale, or a discount on a category or product.</p></div>`.s;
      } else {
        coupons = await GET("/admin/coupons");
        body.innerHTML = coupons.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Code</th><th>Discount</th><th>Min order</th><th>Used</th><th>Valid</th><th class="num">Discount given</th><th>Status</th><th></th></tr></thead><tbody>
          ${coupons.map((c) => html`<tr><td><b class="mono">${c.code}</b><br><span class="small muted">${c.description || ""}</span></td>
            <td>${c.discount_type === "percent" ? Number(c.discount_value) + "%" : fmt.money(c.discount_value)}${c.max_discount ? html`<br><span class="small muted">max ${fmt.money(c.max_discount)}</span>` : ""}</td>
            <td>${fmt.money(c.min_order)}</td><td>${c.used_count}${c.usage_limit ? " / " + c.usage_limit : ""}</td>
            <td class="small nowrap">${c.starts_at ? fmt.date(c.starts_at) : "Now"} → ${c.ends_at ? fmt.date(c.ends_at) : "no end"}</td><td class="num">${fmt.money(c.discount_given)}</td><td>${badge(c.state)}</td>
            <td class="right nowrap"><button class="btn ghost sm" data-ctoggle="${c.id}">${c.is_active ? "Deactivate" : "Activate"}</button><button class="btn ghost sm" data-cedit="${c.id}">Edit</button><button class="btn ghost sm icon" data-cdel="${c.id}">🗑</button></td></tr>`)}</tbody></table></div>`.s
          : html`<div class="empty"><div class="big">🏷️</div><p>No coupon codes yet.</p></div>`.s;
      }
    }
    $("#obody").addEventListener("click", async (e) => {
      const t = (a) => e.target.closest(`[data-${a}]`);
      try {
        if (t("edit")) editOffer(offers.find((o) => o.id === Number(t("edit").dataset.edit)));
        if (t("toggle")) { const o = offers.find((x) => x.id === Number(t("toggle").dataset.toggle)); await api("PUT", "/admin/offers/" + o.id, { is_active: !o.is_active }); toast(o.is_active ? "Offer deactivated — removed from website" : "Offer activated"); render(); }
        if (t("del") && (await confirmBox("Delete this offer? Prices on the website return to normal.", { ok: "Delete", danger: true }))) { await api("DELETE", "/admin/offers/" + t("del").dataset.del); toast("Offer deleted"); render(); }
        if (t("cedit")) editCoupon(coupons.find((c) => c.id === Number(t("cedit").dataset.cedit)));
        if (t("ctoggle")) { const c = coupons.find((x) => x.id === Number(t("ctoggle").dataset.ctoggle)); await api("PUT", "/admin/coupons/" + c.id, { is_active: !c.is_active }); toast("Coupon updated"); render(); }
        if (t("cdel") && (await confirmBox("Delete this coupon code?", { ok: "Delete", danger: true }))) { await api("DELETE", "/admin/coupons/" + t("cdel").dataset.cdel); toast("Coupon deleted"); render(); }
      } catch (err) { fail(err); }
    });

    async function editOffer(o) {
      const isNew = !o;
      o = o || { name: "", kind: "festival", discount_type: "percent", discount_value: 10, scope: "all", scope_ids_list: [], is_active: 1, badge_text: "", banner_text: "", priority: 0 };
      let products = [];
      const ok = await modal({ title: isNew ? "Create offer" : "Edit offer", size: "wide",
        body: html`<form class="form-grid" data-f>
          <label class="f">Offer name *<input name="name" required maxlength="150" value="${o.name}" placeholder="e.g. Diwali Dhamaka"></label>
          <label class="f">Type<select name="kind">${[["festival", "Festival offer"], ["campaign", "Discount campaign"], ["flash", "Flash sale"], ["category", "Category offer"], ["product", "Product offer"]].map(([v, l]) => html`<option value="${v}" ${o.kind === v ? raw("selected") : ""}>${l}</option>`)}</select></label>
          <label class="f">Discount<div class="row" style="flex-wrap:nowrap"><input type="number" name="discount_value" min="0" step="0.01" value="${o.discount_value}"><select name="discount_type" style="width:auto"><option value="percent" ${o.discount_type === "percent" ? raw("selected") : ""}>% off</option><option value="flat" ${o.discount_type === "flat" ? raw("selected") : ""}>₹ off each</option></select></div></label>
          <label class="f">Applies to<select name="scope"><option value="all" ${o.scope === "all" ? raw("selected") : ""}>All products</option><option value="category" ${o.scope === "category" ? raw("selected") : ""}>Selected categories</option><option value="product" ${o.scope === "product" ? raw("selected") : ""}>Selected products</option></select></label>
          <div class="full" data-scope></div>
          <label class="f">Starts (optional)<input type="datetime-local" name="starts_at" value="${fmt.localInput(o.starts_at)}"></label>
          <label class="f">Ends (optional)<input type="datetime-local" name="ends_at" value="${fmt.localInput(o.ends_at)}"></label>
          <label class="f">Badge on products<input name="badge_text" maxlength="40" value="${o.badge_text || ""}" placeholder="e.g. Diwali Sale"></label>
          <label class="f">Website announcement (optional)<input name="banner_text" maxlength="200" value="${o.banner_text || ""}" placeholder="e.g. 🎆 Diwali sale — 20% off all toys!"></label>
          <label class="f">Priority<input type="number" name="priority" value="${o.priority || 0}"><span class="hint">When several offers apply, the biggest discount wins.</span></label>
          <div class="stack" style="justify-content:end"><label class="switch"><input type="checkbox" name="is_active" ${o.is_active ? raw("checked") : ""}> Active</label></div></form>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: isNew ? "Create offer" : "Save", onClick: async (close, r) => {
          const d = formData($("[data-f]", r));
          d.scope_ids = $$("[data-sid]:checked", r).map((x) => Number(x.value));
          if (d.scope !== "all" && !d.scope_ids.length) { toast("Choose at least one " + (d.scope === "category" ? "category" : "product") + ".", "err"); return false; }
          ["starts_at", "ends_at"].forEach((k) => (d[k] = d[k] ? d[k].replace("T", " ") + ":00" : null));
          isNew ? await api("POST", "/admin/offers", d) : await api("PUT", "/admin/offers/" + o.id, d);
          toast("Offer saved — website prices updated"); close(true);
        } }],
        onOpen: async (r) => {
          const scopeSel = $("[name=scope]", r);
          const draw = async () => {
            const box = $("[data-scope]", r), s = scopeSel.value, sel = new Set(o.scope_ids_list.map(Number));
            if (s === "all") { box.innerHTML = ""; return; }
            if (s === "category") box.innerHTML = html`<div class="picker-list">${(await Admin.loadCategories()).map((c) => html`<label><input type="checkbox" data-sid value="${c.id}" ${sel.has(c.id) ? raw("checked") : ""}> ${c.parent_id ? "— " : ""}${c.name}</label>`)}</div>`.s;
            if (s === "product") {
              if (!products.length) products = (await GET("/admin/products?per_page=500&sort=name")).items;
              box.innerHTML = html`<input type="search" data-pf placeholder="Filter products…" style="margin-bottom:6px"><div class="picker-list">${products.map((p) => html`<label data-pn="${p.name.toLowerCase()} ${p.sku.toLowerCase()}"><input type="checkbox" data-sid value="${p.id}" ${sel.has(p.id) ? raw("checked") : ""}> ${p.name} <span class="faint">${p.sku} · ${fmt.money(p.selling_price)}</span></label>`)}</div>`.s;
              $("[data-pf]", box).oninput = (e) => $$("[data-pn]", box).forEach((l) => (l.hidden = !l.dataset.pn.includes(e.target.value.toLowerCase())));
            }
          };
          scopeSel.onchange = draw; draw().catch(fail);
        } });
      if (ok) { setTab("offers"); }
    }

    async function editCoupon(c) {
      const isNew = !c;
      c = c || { code: "", discount_type: "percent", discount_value: 10, min_order: 0, is_active: 1 };
      const ok = await modal({ title: isNew ? "Create coupon" : "Edit coupon", size: "wide",
        body: html`<form class="form-grid" data-f>
          <label class="f">Code *<input name="code" required maxlength="40" value="${c.code}" placeholder="e.g. WELCOME10" style="text-transform:uppercase"></label>
          <label class="f">Description<input name="description" maxlength="200" value="${c.description || ""}"></label>
          <label class="f">Discount<div class="row" style="flex-wrap:nowrap"><input type="number" name="discount_value" min="0" step="0.01" value="${c.discount_value}"><select name="discount_type" style="width:auto"><option value="percent" ${c.discount_type === "percent" ? raw("selected") : ""}>% off</option><option value="flat" ${c.discount_type === "flat" ? raw("selected") : ""}>₹ off</option></select></div></label>
          <label class="f">Maximum discount (₹, optional)<input type="number" name="max_discount" min="0" step="1" value="${c.max_discount || ""}"></label>
          <label class="f">Minimum order (₹)<input type="number" name="min_order" min="0" step="1" value="${c.min_order || 0}"></label>
          <label class="f">Total uses allowed (optional)<input type="number" name="usage_limit" min="1" step="1" value="${c.usage_limit || ""}"></label>
          <label class="f">Valid from (optional)<input type="datetime-local" name="starts_at" value="${fmt.localInput(c.starts_at)}"></label>
          <label class="f">Valid until (optional)<input type="datetime-local" name="ends_at" value="${fmt.localInput(c.ends_at)}"></label>
          <div class="full"><label class="switch"><input type="checkbox" name="is_active" ${c.is_active ? raw("checked") : ""}> Active</label></div></form>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: isNew ? "Create coupon" : "Save", onClick: async (close, r) => {
          const d = formData($("[data-f]", r));
          ["starts_at", "ends_at"].forEach((k) => (d[k] = d[k] ? d[k].replace("T", " ") + ":00" : null));
          isNew ? await api("POST", "/admin/coupons", d) : await api("PUT", "/admin/coupons/" + c.id, d);
          toast("Coupon saved — customers can use it at checkout"); close(true);
        } }] });
      if (ok) setTab("coupons");
    }
    setTab(tab);
    if (params.new === "offer") editOffer(null);
    if (params.new === "coupon") editCoupon(null);
  }, { perm: "offers.manage", nav: { label: "Offers & coupons", icon: "🏷️", group: "Sales" } });
})();
