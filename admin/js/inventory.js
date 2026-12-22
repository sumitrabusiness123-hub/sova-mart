/* Inventory & stock: levels, valuation, stock entries, movement history and stock audit. */
(function () {
  "use strict";
  const { route, api, GET, qs, html, raw, $, $$, fmt, badge, can, toast, fail, modal, confirmBox, exportRows, debounce } = Admin;

  const TYPES = { purchase: "📥 Purchase entry", stock_in: "➕ Stock in", stock_out: "➖ Stock out", damaged: "💥 Damaged stock", return: "↩️ Customer return", adjustment: "⚖️ Adjustment (±)" };

  route("#/inventory", async (params, el) => {
    await Admin.loadCategories();
    let tab = params.product ? "movements" : params.tab || "stock";
    const f = { q: "", category: "", stock: params.stock || "" };
    let data = null;
    el.innerHTML = html`<div class="page-head"><div><h1>Inventory</h1><p>Stock updates automatically when orders are confirmed, cancelled or returned. Every change is recorded.</p></div>
      ${can("inventory.manage") ? html`<div class="row">${Object.entries(TYPES).slice(0, 4).map(([k, l]) => html`<button class="btn ${k === "purchase" ? "" : "ghost"}" data-entry="${k}">${l}</button>`)}<select id="moreEntry" style="width:auto"><option value="">More…</option><option value="return">↩️ Customer return</option><option value="adjustment">⚖️ Adjustment</option></select></div>` : ""}</div>
      <div class="stats" id="invStats"></div><div class="sp"></div>
      <div class="card"><div class="tabs"><button data-t="stock">Stock levels</button><button data-t="movements">Movement history</button>${can("inventory.manage") ? html`<button data-t="audit">Stock audit</button>` : ""}</div><div id="ibody"></div></div>`.s;
    const setTab = (t) => { tab = t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === t)); render().catch(fail); };
    $$("[data-t]").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-entry]"); if (b) entry(b.dataset.entry); });
    const me = $("#moreEntry"); if (me) me.onchange = () => { if (me.value) entry(me.value); me.value = ""; };

    async function render() {
      const body = $("#ibody");
      body.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
      if (tab === "stock") {
        data = await GET("/admin/inventory" + qs(f));
        const s = data.summary;
        $("#invStats").innerHTML = html`<div class="stat gold"><div class="label"><span class="si">🏷️</span>Stock value ${s.value_cost !== null ? "(cost)" : "(retail)"}</div><div class="value">${fmt.money(s.value_cost ?? s.value_retail)}</div><div class="hint">${s.value_cost !== null ? "Retail value " + fmt.money(s.value_retail) : ""}</div></div>
          <div class="stat"><div class="label"><span class="si">📦</span>Units in stock</div><div class="value">${fmt.num(s.units)}</div><div class="hint">${s.products} products</div></div>
          <div class="stat warn"><div class="label"><span class="si">⚠️</span>Low stock</div><div class="value">${s.low}</div></div>
          <div class="stat alert"><div class="label"><span class="si">⛔</span>Out of stock</div><div class="value">${s.out}</div></div>`.s;
        body.innerHTML = html`<div class="toolbar"><input type="search" id="iq" placeholder="Search name, SKU or barcode…" value="${f.q}"><select id="icat">${Admin.catOptions(f.category, { blank: "All categories" })}</select>
          <select id="istock"><option value="">All stock levels</option><option value="low" ${f.stock === "low" ? raw("selected") : ""}>Low stock</option><option value="out" ${f.stock === "out" ? raw("selected") : ""}>Out of stock</option></select><span class="grow"></span>${Admin.exportMenu("inv")}</div>
          <div class="table-wrap"><table class="t"><thead><tr><th>Product</th><th class="hide-sm">Category</th><th class="num">Opening</th><th class="num">In</th><th class="num">Out</th><th class="num">Current</th><th class="num">Alert at</th><th>State</th><th class="num">Value</th><th>Last movement</th>${can("inventory.manage") ? raw("<th></th>") : ""}</tr></thead><tbody>
          ${data.items.map((r) => html`<tr><td><a href="#/products/${r.id}?tab=inventory"><b>${r.name}</b></a><br><span class="small muted">${r.sku}${r.barcode ? " · " + r.barcode : ""}</span></td><td class="hide-sm">${r.category_name || "—"}</td>
            <td class="num">${r.opening_stock}</td><td class="num" style="color:var(--ok)">+${r.total_in}</td><td class="num" style="color:var(--bad)">−${r.total_out}</td><td class="num"><b>${r.stock}</b></td><td class="num">${r.min_stock}</td><td>${badge(r.state)}</td>
            <td class="num">${fmt.money(r.value_cost ?? r.value_retail)}</td><td class="small muted">${fmt.ago(r.last_movement)}</td>
            ${can("inventory.manage") ? html`<td class="nowrap"><button class="btn ghost sm" data-quick="${r.id}">± Stock</button> <button class="linkbtn small" data-hist="${r.id}">History</button></td>` : ""}</tr>`)}
          </tbody></table></div>`.s;
        Admin.exporters.inv = (fm) => exportRows(fm, "sovamart-inventory", [{ key: "sku", label: "SKU" }, { key: "name", label: "Product" }, { key: "category_name", label: "Category" }, { key: "opening_stock", label: "Opening", type: "number" }, { key: "total_in", label: "In", type: "number" }, { key: "total_out", label: "Out", type: "number" }, { key: "stock", label: "Current stock", type: "number" }, { key: "min_stock", label: "Alert at", type: "number" }, { key: "state", label: "State" }, { key: data.summary.value_cost !== null ? "value_cost" : "value_retail", label: "Value", type: "money" }], data.items, { title: "Inventory report" });
        $("#iq").addEventListener("input", debounce((e) => { f.q = e.target.value; render().catch(fail); }, 300));
        $("#icat").onchange = (e) => { f.category = e.target.value; render().catch(fail); };
        $("#istock").onchange = (e) => { f.stock = e.target.value; render().catch(fail); };
        body.onclick = (e) => {
          const q = e.target.closest("[data-quick]"), h = e.target.closest("[data-hist]");
          if (q) entry("adjustment", Number(q.dataset.quick));
          if (h) { params.product = h.dataset.hist; setTab("movements"); }
        };
      }
      if (tab === "movements") {
        const mf = { product_id: params.product || "", type: "", from: "", to: "" };
        const draw = async () => {
          const d = await GET("/admin/inventory/movements" + qs({ ...mf, per_page: 300 }));
          $("#mlist").innerHTML = html`${d.items.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Product</th><th>Type</th><th class="num">Qty</th><th class="num">Balance</th><th class="num">Unit cost</th><th>Reference / note</th><th>By</th></tr></thead><tbody>
            ${d.items.map((m) => html`<tr><td class="nowrap">${fmt.dt(m.created_at)}</td><td><a href="#/products/${m.product_id}">${m.product_name}</a><br><span class="small muted">${m.sku}</span></td><td>${d.labels[m.type] || m.type}</td>
              <td class="num" style="color:${m.qty > 0 ? "var(--ok)" : "var(--bad)"}"><b>${m.qty > 0 ? "+" : ""}${m.qty}</b></td><td class="num">${m.balance_after}</td><td class="num">${m.unit_cost !== null ? fmt.money(m.unit_cost) : "—"}</td>
              <td class="small">${m.reference ? html`<b>${m.reference}</b><br>` : ""}${m.note || ""}</td><td class="small">${m.admin_name || "system"}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">No movements for these filters.</div>`}`.s;
          Admin.exporters.mov = (fm) => exportRows(fm, "sovamart-stock-movements", [{ key: "created_at", label: "When" }, { key: "sku", label: "SKU" }, { key: "product_name", label: "Product" }, { key: "type", label: "Type" }, { key: "qty", label: "Qty", type: "number" }, { key: "balance_after", label: "Balance", type: "number" }, { key: "reference", label: "Reference" }, { key: "note", label: "Note" }, { key: "admin_name", label: "By" }], d.items, { title: "Stock movement history" });
        };
        body.innerHTML = html`<div class="toolbar"><select id="mtype"><option value="">All types</option>${Object.entries({ opening: "Opening stock", purchase: "Purchase", stock_in: "Stock in", stock_out: "Stock out", sale: "Sale", adjustment: "Adjustment", damaged: "Damaged", return: "Return", cancel_restore: "Cancelled order" }).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select>
          <input type="date" id="mfrom"><input type="date" id="mto">${mf.product_id ? html`<span class="pill">Product #${mf.product_id} <button id="mclr">✕</button></span>` : ""}<span class="grow"></span>${Admin.exportMenu("mov")}</div><div id="mlist"></div>`.s;
        $("#mtype").onchange = (e) => { mf.type = e.target.value; draw().catch(fail); };
        $("#mfrom").onchange = (e) => { mf.from = e.target.value; draw().catch(fail); };
        $("#mto").onchange = (e) => { mf.to = e.target.value; draw().catch(fail); };
        const clr = $("#mclr"); if (clr) clr.onclick = () => { params.product = ""; render().catch(fail); };
        await draw();
      }
      if (tab === "audit") await audit(body);
    }

    /** Stock entry dialog with multiple product lines. */
    async function entry(type, productId) {
      const all = (await GET("/admin/products?per_page=500&sort=name")).items;
      const showCost = type === "purchase" && all.length && all[0].purchase_price !== undefined;
      const lineHtml = (pid = "") => html`<tr data-line><td><select data-p style="min-width:240px"><option value="">Choose product…</option>${all.map((p) => html`<option value="${p.id}" ${String(pid) === String(p.id) ? raw("selected") : ""}>${p.name} (${p.sku}) — stock ${p.stock}</option>`)}</select></td>
        <td><input type="number" data-q step="1" ${type === "adjustment" ? "" : raw('min="1"')} style="width:90px" placeholder="${type === "adjustment" ? "± qty" : "qty"}"></td>${showCost ? html`<td><input type="number" data-c min="0" step="0.01" style="width:100px" placeholder="₹ / unit"></td>` : ""}<td><button type="button" class="btn ghost sm icon" data-rm>✕</button></td></tr>`;
      const ok = await modal({ title: TYPES[type], size: "wide",
        body: html`<div class="form-grid"><label class="f">Type<select data-type>${Object.entries(TYPES).map(([k, l]) => html`<option value="${k}" ${k === type ? raw("selected") : ""}>${l}</option>`)}</select></label>
          <label class="f">Reference (bill / invoice no.)<input data-ref maxlength="120" placeholder="${type === "purchase" ? "Supplier bill number" : "Optional"}"></label></div><div class="sp"></div>
          <table class="t"><thead><tr><th>Product</th><th>Quantity</th>${showCost ? html`<th>Unit cost</th>` : ""}<th></th></tr></thead><tbody data-lines>${lineHtml(productId || params.product || "")}</tbody></table>
          <button type="button" class="btn ghost sm" data-add style="margin-top:8px">＋ Add line</button><div class="sp"></div>
          <label class="f">Note ${["damaged", "stock_out", "adjustment"].includes(type) ? "*" : ""}<input data-note maxlength="500" placeholder="${type === "damaged" ? "What happened?" : type === "adjustment" ? "Reason for adjustment" : "Optional"}"></label>
          ${showCost && can("pricing.manage") ? html`<label class="check" style="margin-top:10px"><input type="checkbox" data-upd checked> Update product purchase cost with these unit costs</label>` : ""}
          <p class="small muted" style="margin-top:10px">${type === "adjustment" ? "Use positive numbers to add and negative numbers to remove." : ["stock_out", "damaged"].includes(type) ? "These quantities are removed from stock." : "These quantities are added to stock."}</p>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: "Save entry", onClick: async (close, r) => {
          const items = $$("[data-line]", r).map((tr) => ({ product_id: Number($("[data-p]", tr).value), qty: Number($("[data-q]", tr).value), unit_cost: $("[data-c]", tr) && $("[data-c]", tr).value !== "" ? Number($("[data-c]", tr).value) : undefined })).filter((l) => l.product_id && l.qty);
          if (!items.length) { toast("Add at least one product and quantity.", "err"); return false; }
          const res = await api("POST", "/admin/inventory/entries", { type: $("[data-type]", r).value, reference: $("[data-ref]", r).value, note: $("[data-note]", r).value, items, update_cost: !!($("[data-upd]", r) || {}).checked });
          toast(`Stock updated for ${res.lines.length} product(s) — website availability updated`); close(true);
        } }],
        onOpen: (r) => {
          $("[data-add]", r).onclick = () => $("[data-lines]", r).insertAdjacentHTML("beforeend", lineHtml().s);
          $("[data-lines]", r).addEventListener("click", (e) => { if (e.target.closest("[data-rm]") && $$("[data-line]", r).length > 1) e.target.closest("tr").remove(); });
          $("[data-type]", r).onchange = (e) => { const v = e.target.value; setTimeout(() => entry(v), 0); r.querySelector("[data-x]").click(); };
        } });
      if (ok) { setTab(tab === "audit" ? "stock" : tab); }
    }

    async function audit(body) {
      const d = await GET("/admin/inventory");
      body.innerHTML = html`<div class="card-body"><p>Count the physical stock and enter the numbers below. Leave blank to skip a product. Preview the differences, then apply to post adjustments.</p>
        <div class="row"><input type="search" id="aq" placeholder="Filter…" style="max-width:280px"><span class="grow"></span><button class="btn ghost" id="aprev">Preview differences</button><button class="btn" id="aapply">Apply adjustments</button></div></div>
        <div class="table-wrap"><table class="t"><thead><tr><th>Product</th><th class="num">System stock</th><th>Counted</th><th class="num">Difference</th></tr></thead><tbody>
        ${d.items.map((r) => html`<tr data-aid="${r.id}" data-an="${(r.name + " " + r.sku).toLowerCase()}"><td><b>${r.name}</b><br><span class="small muted">${r.sku}</span></td><td class="num">${r.stock}</td><td><input type="number" min="0" step="1" data-count style="width:100px"></td><td class="num" data-diff></td></tr>`)}
        </tbody></table></div><div id="aresult"></div>`.s;
      $("#aq").oninput = (e) => $$("[data-an]", body).forEach((tr) => (tr.hidden = !tr.dataset.an.includes(e.target.value.toLowerCase())));
      body.addEventListener("input", (e) => { const tr = e.target.closest("[data-aid]"); if (!tr) return; const sys = Number(tr.children[1].textContent), c = e.target.value; const dEl = $("[data-diff]", tr); if (c === "") { dEl.textContent = ""; return; } const diff = Number(c) - sys; dEl.textContent = (diff > 0 ? "+" : "") + diff; dEl.style.color = diff === 0 ? "" : diff > 0 ? "var(--ok)" : "var(--bad)"; });
      const counts = () => $$("[data-aid]", body).filter((tr) => $("[data-count]", tr).value !== "").map((tr) => ({ product_id: Number(tr.dataset.aid), counted: Number($("[data-count]", tr).value) }));
      const run = async (apply) => {
        const c = counts();
        if (!c.length) return toast("Enter at least one counted quantity.", "err");
        if (apply && !(await confirmBox(`Post stock adjustments for ${c.length} counted product(s)?`, { ok: "Apply" }))) return;
        try {
          const r = await api("POST", "/admin/inventory/audit", { counts: c, apply });
          const diffs = r.lines.filter((l) => l.difference !== 0);
          $("#aresult").innerHTML = html`<div class="card-body"><div class="alert ${diffs.length ? "warn" : "ok"}">${apply ? "Applied. " : ""}${diffs.length} product(s) differ from system stock.${diffs.length && r.lines[0].value_difference !== null ? html` Value difference: <b>${fmt.money(diffs.reduce((s, l) => s + l.value_difference, 0))}</b>` : ""}</div></div>`.s;
          Admin.exporters.audit = (fm) => exportRows(fm, "sovamart-stock-audit", [{ key: "sku", label: "SKU" }, { key: "name", label: "Product" }, { key: "system", label: "System", type: "number" }, { key: "counted", label: "Counted", type: "number" }, { key: "difference", label: "Difference", type: "number" }, { key: "value_difference", label: "Value difference", type: "money" }], r.lines, { title: "Stock audit report" });
          $("#aresult").insertAdjacentHTML("beforeend", html`<div class="card-body" style="padding-top:0">${Admin.exportMenu("audit")}</div>`.s);
          if (apply) toast("Stock audit applied");
        } catch (e) { fail(e); }
      };
      $("#aprev").onclick = () => run(false);
      $("#aapply").onclick = () => run(true);
    }
    setTab(tab);
    if (params.entry && can("inventory.manage")) entry(params.entry, params.product);
  }, { perm: "inventory.view", nav: { label: "Inventory", icon: "📒", group: "Catalog" } });
})();
