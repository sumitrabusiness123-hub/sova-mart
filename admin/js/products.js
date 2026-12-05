/* Products: list, filters, bulk actions, bulk edit, import/export, and the full product editor. */
(function () {
  "use strict";
  const { route, api, GET, qs, html, raw, $, $$, fmt, badge, can, toast, fail, modal, confirmBox, formData, markErrors, exportRows, readSheet, pickFiles, dropzone, sortable, upload, pickMedia, debounce, pager } = Admin;

  let categories = [];
  async function loadCategories() { categories = await GET("/admin/categories"); return categories; }
  const catOptions = (sel, { parentsOnly = false, childrenOf = null, blank = "— None —" } = {}) => {
    const parents = categories.filter((c) => !c.parent_id);
    const opt = (c, pre = "") => html`<option value="${c.id}" ${String(sel) === String(c.id) ? raw("selected") : ""}>${pre}${c.name}</option>`;
    if (childrenOf !== null) return html`<option value="">${blank}</option>${categories.filter((c) => String(c.parent_id) === String(childrenOf)).map((c) => opt(c))}`;
    if (parentsOnly) return html`<option value="">${blank}</option>${parents.map((c) => opt(c))}`;
    return html`<option value="">${blank}</option>${parents.map((p) => html`${opt(p)}${categories.filter((c) => c.parent_id === p.id).map((c) => opt(c, "— "))}`)}`;
  };
  Admin.catOptions = catOptions;
  Admin.loadCategories = loadCategories;

  const thumb = (p) => (p.thumb ? html`<img class="thumb" src="../${p.thumb}" alt="" loading="lazy">` : html`<span class="thumb">${p.emoji || "📦"}</span>`);

  /* ================= LIST ================= */
  route("#/products", async (params, el, stale) => {
    await loadCategories();
    if (stale()) return;
    const f = { q: params.q || "", category: params.category || "", status: params.status || "", stock: params.stock || "", sort: params.sort || "updated", featured: params.featured || "", bestseller: params.bestseller || "", new: params.new || "", page: 1, per_page: 25 };
    const selected = new Set();
    let items = [];
    let editMode = false;

    el.innerHTML = html`<div class="page-head"><div><h1>Products</h1><p>Everything listed here controls what customers see on the website.</p></div>
      <div class="row">
        ${can("products.import") ? html`<button class="btn ghost" id="importBtn">⬆ Import</button><button class="btn ghost" id="exportBtn">⬇ Export</button>` : ""}
        ${can("products.edit") ? html`<button class="btn ghost" id="editModeBtn">✏️ Bulk edit</button><a class="btn" href="#/products/new">＋ Add product</a>` : ""}</div></div>
      <div class="card">
        <div class="toolbar">
          <input type="search" id="fq" placeholder="Search name, SKU, barcode, brand…" value="${f.q}">
          <select id="fcat">${catOptions(f.category, { blank: "All categories" })}</select>
          <select id="fstatus"><option value="">Any status</option>${["published", "draft", "unpublished", "scheduled"].map((s) => html`<option value="${s}" ${f.status === s ? raw("selected") : ""}>${Admin.STATUS[s][0]}</option>`)}</select>
          <select id="fstock"><option value="">Any stock</option><option value="in" ${f.stock === "in" ? raw("selected") : ""}>In stock</option><option value="low" ${f.stock === "low" ? raw("selected") : ""}>Low stock</option><option value="out" ${f.stock === "out" ? raw("selected") : ""}>Out of stock</option></select>
          <select id="fflag"><option value="">All products</option><option value="featured">Featured</option><option value="bestseller">Bestsellers</option><option value="new">New arrivals</option></select>
          <select id="fsort">${[["updated", "Recently updated"], ["created", "Newest"], ["name", "Name A–Z"], ["price_low", "Price: low → high"], ["price_high", "Price: high → low"], ["stock_low", "Stock: low → high"], ["sku", "SKU"]].map(([v, l]) => html`<option value="${v}" ${f.sort === v ? raw("selected") : ""}>${l}</option>`)}</select>
        </div>
        <div class="bulkbar" id="bulkbar" hidden><b id="selCount"></b>
          <button class="btn sm" data-bulk="publish">Publish</button><button class="btn ghost sm" data-bulk="unpublish">Unpublish</button><button class="btn ghost sm" data-bulk="draft">Move to draft</button>
          <select id="bulkMore" style="width:auto"><option value="">More actions…</option><option value="feature">⭐ Mark featured</option><option value="unfeature">Remove featured</option>
            <option value="bestseller">🏆 Mark bestseller</option><option value="unbestseller">Remove bestseller</option><option value="new">🆕 Mark new arrival</option><option value="unnew">Remove new arrival</option>
            <option value="category">🗂️ Change category…</option><option value="min_stock">⚠️ Set low-stock alert…</option></select>
          ${can("products.delete") ? html`<button class="btn soft-danger sm" data-bulk="delete">🗑 Delete</button>` : ""}
          <button class="linkbtn" id="clearSel">Clear selection</button></div>
        <div id="listBody"><div class="loading"><div class="spinner"></div></div></div>
        <div id="listPager"></div>
      </div>`.s;

    const load = async () => {
      const q = { ...f };
      if (q.featured === "" && $("#fflag").value) q[$("#fflag").value] = 1;
      const d = await GET("/admin/products" + qs(q));
      items = d.items;
      renderTable();
      const pg = $("#listPager"); pg.innerHTML = ""; pg.appendChild(pager(d.total, d.page, d.per_page, (n) => { f.page = n; load().catch(fail); }));
    };

    const renderTable = () => {
      if (!items.length) { $("#listBody").innerHTML = html`<div class="empty"><div class="big">📦</div><p>No products match these filters.</p>${can("products.edit") ? html`<a class="btn" href="#/products/new">Add a product</a>` : ""}</div>`.s; return; }
      if (editMode) return renderEditGrid();
      $("#listBody").innerHTML = html`<div class="table-wrap"><table class="t"><thead><tr>
        ${can("products.edit") ? html`<th class="cb"><input type="checkbox" id="selAll" aria-label="Select all"></th>` : ""}
        <th>Product</th><th class="hide-sm">Category</th><th class="num">Price</th><th class="num">Stock</th><th>Status</th><th class="hide-sm">Tags</th><th class="right">Actions</th></tr></thead><tbody>
        ${items.map((p) => html`<tr class="${selected.has(p.id) ? "sel" : ""}" data-id="${p.id}">
          ${can("products.edit") ? html`<td class="cb"><input type="checkbox" data-sel="${p.id}" ${selected.has(p.id) ? raw("checked") : ""} aria-label="Select"></td>` : ""}
          <td><div class="pcell">${thumb(p)}<span><a href="#/products/${p.id}"><b>${p.name}</b></a><small>${p.sku}${p.brand ? " · " + p.brand : ""}</small></span></div></td>
          <td class="hide-sm">${p.category_name || html`<span class="faint">—</span>`}${p.subcategory_name ? html`<br><span class="small muted">${p.subcategory_name}</span>` : ""}</td>
          <td class="num"><b>${fmt.money(p.live_price)}</b>${p.live_price < p.selling_price ? html`<br><span class="small muted"><s>${fmt.money(p.selling_price)}</s> offer</span>` : p.mrp > p.selling_price ? html`<br><span class="small muted"><s>${fmt.money(p.mrp)}</s> ${p.pricing.discount_percent}% off</span>` : ""}</td>
          <td class="num">${p.stock}<br>${p.stock_state !== "ok" ? badge(p.stock_state) : ""}</td>
          <td>${p.status === "draft" && p.publish_at ? badge("scheduled", "Scheduled " + fmt.date(p.publish_at)) : badge(p.status)}</td>
          <td class="hide-sm">${p.is_featured ? html`<span class="badge gold">Featured</span> ` : ""}${p.is_bestseller ? html`<span class="badge info">Bestseller</span> ` : ""}${p.is_new ? html`<span class="badge ok">New</span>` : ""}</td>
          <td class="right nowrap"><a class="btn ghost sm" href="#/products/${p.id}">Edit</a>
            ${can("products.edit") ? html`<button class="btn ghost sm icon" data-dup="${p.id}" title="Duplicate">⧉</button><button class="btn ghost sm icon" data-toggle="${p.id}" title="${p.status === "published" ? "Unpublish" : "Publish"}">${p.status === "published" ? "🙈" : "👁"}</button>` : ""}
            ${can("products.delete") ? html`<button class="btn ghost sm icon" data-del="${p.id}" title="Delete">🗑</button>` : ""}</td></tr>`)}
        </tbody></table></div>`.s;
      const sa = $("#selAll");
      if (sa) sa.onchange = () => { items.forEach((p) => (sa.checked ? selected.add(p.id) : selected.delete(p.id))); renderTable(); updateBulk(); };
    };

    const renderEditGrid = () => {
      const pr = can("pricing.manage"), inv = can("inventory.manage");
      $("#listBody").innerHTML = html`<div class="notice-bar" style="margin:12px 18px 0">✏️ Bulk edit mode — change values in the grid, then press <b>Save changes</b>. Only changed rows are saved.</div>
        <div class="table-wrap"><table class="t"><thead><tr><th>Product</th><th>Name</th>${pr ? html`<th class="num">MRP</th><th class="num">Selling price</th>` : ""}${inv ? html`<th class="num">Stock</th>` : ""}<th class="num">Alert at</th><th>Status</th><th>Featured</th><th>Bestseller</th><th>New</th></tr></thead><tbody>
        ${items.map((p) => html`<tr data-row="${p.id}"><td><div class="pcell" style="min-width:0">${thumb(p)}<small>${p.sku}</small></div></td>
          <td><input name="name" value="${p.name}" style="min-width:200px"></td>
          ${pr ? html`<td><input type="number" name="mrp" value="${p.mrp}" step="1" min="0" style="width:90px"></td><td><input type="number" name="selling_price" value="${p.selling_price}" step="1" min="0" style="width:90px"></td>` : ""}
          ${inv ? html`<td><input type="number" name="stock" value="${p.stock}" step="1" min="0" style="width:80px"></td>` : ""}
          <td><input type="number" name="min_stock" value="${p.min_stock}" min="0" style="width:70px"></td>
          <td><select name="status">${["published", "draft", "unpublished"].map((s) => html`<option ${p.status === s ? raw("selected") : ""} value="${s}">${Admin.STATUS[s][0]}</option>`)}</select></td>
          <td class="center"><input type="checkbox" name="is_featured" ${p.is_featured ? raw("checked") : ""}></td><td class="center"><input type="checkbox" name="is_bestseller" ${p.is_bestseller ? raw("checked") : ""}></td><td class="center"><input type="checkbox" name="is_new" ${p.is_new ? raw("checked") : ""}></td></tr>`)}
        </tbody></table></div><div class="sticky-actions"><button class="btn ghost" id="cancelEdit">Cancel</button><button class="btn" id="saveGrid">Save changes</button></div>`.s;
      $("#cancelEdit").onclick = () => { editMode = false; $("#editModeBtn").textContent = "✏️ Bulk edit"; renderTable(); };
      $("#saveGrid").onclick = async () => {
        const rows = [];
        $$("[data-row]").forEach((tr) => {
          const id = Number(tr.dataset.row), orig = items.find((x) => x.id === id), d = formData(tr), ch = { id };
          Object.entries(d).forEach(([k, v]) => { const o = typeof v === "boolean" ? !!orig[k] : orig[k]; if (String(o) !== String(typeof v === "boolean" ? v : v)) ch[k] = v; });
          if (Object.keys(ch).length > 1) rows.push(ch);
        });
        if (!rows.length) return toast("Nothing changed.", "info");
        try {
          const r = await api("POST", "/admin/products/bulk-edit", { rows });
          const bad = r.results.filter((x) => !x.ok);
          if (bad.length) toast(`${rows.length - bad.length} saved, ${bad.length} failed: ${bad.map((b) => b.error).join("; ")}`, "err"); else toast(`${rows.length} product(s) saved — live on the website.`);
          editMode = false; $("#editModeBtn").textContent = "✏️ Bulk edit"; load();
        } catch (e) { fail(e); }
      };
    };

    const updateBulk = () => { $("#bulkbar").hidden = !selected.size; $("#selCount").textContent = `${selected.size} selected`; };
    const refilter = Admin.debounce(() => { f.page = 1; load().catch(fail); }, 250);
    $("#fq").addEventListener("input", (e) => { f.q = e.target.value; refilter(); });
    [["#fcat", "category"], ["#fstatus", "status"], ["#fstock", "stock"], ["#fsort", "sort"]].forEach(([s, k]) => $(s).addEventListener("change", (e) => { f[k] = e.target.value; f.page = 1; load().catch(fail); }));
    $("#fflag").addEventListener("change", () => { f.featured = ""; f.bestseller = ""; f.new = ""; f.page = 1; load().catch(fail); });

    $("#listBody").addEventListener("change", (e) => {
      const cb = e.target.closest("[data-sel]");
      if (!cb) return;
      const id = Number(cb.dataset.sel);
      cb.checked ? selected.add(id) : selected.delete(id);
      cb.closest("tr").classList.toggle("sel", cb.checked);
      updateBulk();
    });
    $("#listBody").addEventListener("click", async (e) => {
      const dup = e.target.closest("[data-dup]"), tog = e.target.closest("[data-toggle]"), del = e.target.closest("[data-del]");
      try {
        if (dup) { const c = await api("POST", `/admin/products/${dup.dataset.dup}/duplicate`); toast("Duplicated as a draft"); location.hash = "#/products/" + c.id; }
        if (tog) { const p = items.find((x) => x.id === Number(tog.dataset.toggle)); await api("PUT", `/admin/products/${p.id}`, { status: p.status === "published" ? "unpublished" : "published" }); toast(p.status === "published" ? "Hidden from the website" : "Now live on the website"); load(); }
        if (del) {
          const p = items.find((x) => x.id === Number(del.dataset.del));
          if (await confirmBox(html`Delete <b>${p.name}</b>? It will disappear from the website. Past orders keep their details. This cannot be undone.`, { title: "Delete product", ok: "Delete", danger: true })) {
            await api("DELETE", `/admin/products/${p.id}`); toast("Product deleted"); selected.delete(p.id); updateBulk(); load();
          }
        }
      } catch (err) { fail(err); }
    });
    $("#bulkbar").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-bulk]");
      if (b) runBulk(b.dataset.bulk);
      if (e.target.id === "clearSel") { selected.clear(); updateBulk(); renderTable(); }
    });
    $("#bulkMore").addEventListener("change", (e) => { const v = e.target.value; e.target.value = ""; if (v) runBulk(v); });

    async function runBulk(action) {
      const ids = [...selected];
      let value;
      if (action === "category") {
        value = await modal({ title: "Move to category", body: html`<label class="f">Category<select data-v>${catOptions("", { blank: "Choose…" })}</select></label>`,
          actions: [{ label: "Cancel", cls: "ghost", value: null }, { label: "Move", onClick: (c, r) => c($("[data-v]", r).value || null) }] });
        if (!value) return;
      }
      if (action === "min_stock") {
        value = await modal({ title: "Set low-stock alert level", body: html`<label class="f">Alert when stock is at or below<input type="number" min="0" data-v value="5"></label>`,
          actions: [{ label: "Cancel", cls: "ghost", value: null }, { label: "Apply", onClick: (c, r) => c($("[data-v]", r).value) }] });
        if (value === null || value === undefined) return;
      }
      if (action === "delete" && !(await confirmBox(`Delete ${ids.length} product(s)? They will disappear from the website. This cannot be undone.`, { title: "Delete products", ok: "Delete", danger: true, typeToConfirm: "DELETE" }))) return;
      try { const r = await api("POST", "/admin/products/bulk", { ids, action, value }); toast(`${r.updated} product(s) updated`); selected.clear(); updateBulk(); load(); } catch (err) { fail(err); }
    }

    const eb = $("#editModeBtn");
    if (eb) eb.onclick = () => { editMode = !editMode; eb.textContent = editMode ? "✕ Exit bulk edit" : "✏️ Bulk edit"; renderTable(); };
    const exp = $("#exportBtn");
    if (exp) exp.onclick = async () => {
      const fmtChoice = await modal({ title: "Export products", body: html`<p>Download every product with prices and stock. You can edit the file and import it back.</p>`,
        actions: [{ label: "Cancel", cls: "ghost", value: null }, { label: "CSV", cls: "ghost", value: "csv" }, { label: "Excel (.xlsx)", value: "xlsx" }] });
      if (!fmtChoice) return;
      try { const d = await GET("/admin/products/export"); exportRows(fmtChoice, "sovamart-products", d.columns.map((c) => ({ key: c, label: c })), d.rows); } catch (err) { fail(err); }
    };
    const imp = $("#importBtn");
    if (imp) imp.onclick = () => importDialog(() => load());
    await load();
  }, { perm: "products.view", nav: { label: "Products", icon: "📦", group: "Catalog" } });

  /* ================= IMPORT ================= */
  async function importDialog(onDone) {
    let rows = null;
    await modal({
      title: "Import products from Excel or CSV", size: "wide",
      body: html`<p>Use the same columns as the export. Rows are matched by <b>sku</b>: existing SKUs are updated, new ones are created. Missing categories are created automatically.</p>
        <p class="small muted">Columns: sku, name, category, subcategory, brand, barcode, description, purchase_price, additional_expenses, mrp, selling_price, stock, min_stock, weight_grams, dimensions, status (published/draft/unpublished), is_featured, is_bestseller, is_new, tags, emoji, age_group, seo_title, meta_description, seo_keywords</p>
        <div class="row"><button class="btn ghost sm" data-template>⬇ Download template</button></div><div class="sp"></div>
        <div class="dropzone" data-drop>📄 Drop an .xlsx or .csv file here, or click to choose</div><div data-result class="sp"></div>`,
      actions: [{ label: "Close", cls: "ghost" }, { label: "Check file", cls: "ghost", onClick: async (c, root) => { await run(root, true); return false; } }, { label: "Import now", onClick: async (c, root) => { const ok = await run(root, false); if (ok) { onDone(); } return false; } }],
      onOpen: (root) => {
        $("[data-template]", root).onclick = () => exportRows("xlsx", "sovamart-import-template", ["sku", "name", "category", "subcategory", "brand", "barcode", "description", "purchase_price", "additional_expenses", "mrp", "selling_price", "stock", "min_stock", "status", "is_featured", "is_bestseller", "is_new", "tags", "emoji"].map((k) => ({ key: k, label: k })),
          [{ sku: "SM-1001", name: "Example Teddy", category: "Toys", subcategory: "Soft Toys", brand: "", barcode: "", description: "Soft and cuddly", purchase_price: 250, additional_expenses: 20, mrp: 599, selling_price: 499, stock: 10, min_stock: 3, status: "draft", is_featured: 0, is_bestseller: 0, is_new: 1, tags: "teddy, gift", emoji: "🧸" }]);
        dropzone($("[data-drop]", root), async (files) => {
          try { rows = await readSheet(files[0]); $("[data-drop]", root).textContent = `📄 ${files[0].name} — ${rows.length} row(s) ready. Press “Check file” or “Import now”.`; } catch (e) { fail(e); }
        }, ".xlsx,.xls,.csv");
      },
    });
    async function run(root, dry) {
      if (!rows) { toast("Choose a file first.", "err"); return false; }
      try {
        const r = await api("POST", "/admin/products/import", { rows, dry_run: dry });
        $("[data-result]", root).innerHTML = html`<div class="alert ${r.errors.length ? "warn" : "ok"}">${dry ? "Check complete: " : "Imported: "}<b>${r.created}</b> new, <b>${r.updated}</b> updated, <b>${r.errors.length}</b> with errors.${dry ? "" : " Changes are live on the website."}</div>
          ${r.errors.length ? html`<div class="table-wrap" style="max-height:220px;margin-top:10px"><table class="t"><thead><tr><th>Row</th><th>SKU</th><th>Problem</th></tr></thead><tbody>${r.errors.map((x) => html`<tr><td>${x.row}</td><td>${x.sku}</td><td>${x.error}</td></tr>`)}</tbody></table></div>` : ""}`.s;
        return !dry;
      } catch (e) { fail(e); return false; }
    }
  }

  /* ================= EDITOR ================= */
  route("#/products/:id", async (params, el, stale) => {
    await loadCategories();
    const isNew = params.id === "new";
    let p = isNew ? { name: "", sku: "", status: "draft", min_stock: 5, stock: 0, mrp: 0, selling_price: 0, purchase_price: 0, additional_expenses: 0, images: [], is_featured: 0, is_bestseller: 0, is_new: 1, price_history: [], movements: [], activity: [], scheduled_prices: [], pricing: {} } : await GET("/admin/products/" + params.id);
    if (stale()) return;
    const costs = p.purchase_price !== undefined;
    const pr = can("pricing.manage"), inv = can("inventory.manage"), edit = can("products.edit");
    const tab = params.tab || "basic";
    const tabs = [["basic", "Basic info"], ["pricing", "Pricing"], ["inventory", "Inventory"], ["media", "Images & video"], ["seo", "SEO"], ["visibility", "Visibility"], ...(isNew ? [] : [["history", "History"]])];
    const parentOf = (id) => { const c = categories.find((x) => String(x.id) === String(id)); return c && c.parent_id ? c.parent_id : id; };
    if (p.category_id && !p.subcategory_id) { const c = categories.find((x) => x.id === p.category_id); if (c && c.parent_id) { p.subcategory_id = p.category_id; p.category_id = c.parent_id; } }

    el.innerHTML = html`<div class="crumbs"><a href="#/products">Products</a> › ${isNew ? "New product" : p.name}</div>
      <div class="page-head"><div><h1>${isNew ? "Add product" : p.name}</h1><p>${isNew ? "Fill in the details and publish when ready." : html`${p.sku} · ${p.is_live ? badge("published", "Live on website") : badge(p.status)} ${p.active_offer ? html`<span class="badge gold">Offer: ${p.active_offer.name}</span>` : ""}`}</p></div>
        <div class="row">${!isNew && p.is_live ? html`<a class="btn ghost" target="_blank" rel="noopener" href="../product.html?id=${p.slug}">↗ View on website</a>` : ""}
          ${!isNew && edit ? html`<button class="btn ghost" id="dupBtn">⧉ Duplicate</button>` : ""}
          ${!isNew && can("products.delete") ? html`<button class="btn soft-danger" id="delBtn">🗑 Delete</button>` : ""}</div></div>
      <form class="card" id="pform" novalidate>
        <div class="tabs">${tabs.map(([k, l]) => html`<button type="button" data-tab="${k}" class="${tab === k ? "on" : ""}">${l}</button>`)}</div>
        <div class="card-body">
          <section data-pane="basic" class="form-grid">
            <label class="f full">Product name *<input name="name" required maxlength="200" value="${p.name}"></label>
            <label class="f">SKU<input name="sku" maxlength="64" value="${p.sku}" placeholder="Auto-generated if empty"><span class="hint">Your unique stock code</span></label>
            <label class="f">Barcode<input name="barcode" maxlength="64" value="${p.barcode || ""}" placeholder="EAN / UPC"></label>
            <label class="f">Category<select name="category_id" id="catSel">${catOptions(parentOf(p.category_id || ""), { parentsOnly: true, blank: "— Choose category —" })}</select></label>
            <label class="f">Subcategory<select name="subcategory_id" id="subSel">${catOptions(p.subcategory_id || "", { childrenOf: parentOf(p.category_id || "") })}</select></label>
            <label class="f">Brand<input name="brand" maxlength="120" value="${p.brand || ""}"></label>
            <label class="f">Suitable age<input name="age_group" maxlength="60" value="${p.age_group || ""}" placeholder="e.g. 3+ years"></label>
            <label class="f full">Description<textarea name="description" rows="6" maxlength="20000">${p.description || ""}</textarea></label>
            <label class="f">Tags<input name="tags" maxlength="500" value="${p.tags || ""}" placeholder="birthday, teddy, gift"><span class="hint">Comma-separated, helps website search</span></label>
            <label class="f">Icon (shown when there is no photo)<input name="emoji" maxlength="16" value="${p.emoji || ""}" placeholder="🧸"></label>
          </section>
          <section data-pane="pricing" hidden>
            ${pr ? "" : html`<div class="alert warn">You can view prices but need pricing permission to change them.</div><div class="sp"></div>`}
            <div class="grid" style="grid-template-columns: minmax(0,1.3fr) minmax(0,1fr)">
              <div class="form-grid">
                ${costs ? html`<label class="f">Purchase cost (₹)<input type="number" name="purchase_price" min="0" step="0.01" value="${p.purchase_price}" ${pr ? "" : raw("disabled")}></label>
                <label class="f">Additional expenses (₹)<input type="number" name="additional_expenses" min="0" step="0.01" value="${p.additional_expenses}" ${pr ? "" : raw("disabled")}><span class="hint">Freight, packing, etc. per unit</span></label>` : ""}
                <label class="f">MRP (₹)<input type="number" name="mrp" min="0" step="0.01" value="${p.mrp}" ${pr ? "" : raw("disabled")}></label>
                <label class="f">Selling price (₹) *<input type="number" name="selling_price" min="0" step="0.01" value="${p.selling_price}" ${pr ? "" : raw("disabled")}></label>
                ${pr ? html`<label class="f">Set price by discount on MRP (%)<input type="number" data-skip id="discPct" min="0" max="100" step="0.1" placeholder="e.g. 20"></label>
                ${costs ? html`<label class="f">Set price by markup on cost (%)<input type="number" data-skip id="markPct" min="0" step="0.1" placeholder="e.g. 60"></label>` : ""}` : ""}
                ${!isNew && pr ? html`<div class="full"><button type="button" class="btn ghost sm" id="schedBtn">🕒 Schedule a price change</button> ${p.scheduled_prices.length ? html`<span class="small muted">${p.scheduled_prices.length} scheduled: ${p.scheduled_prices.map((s) => `${fmt.money(s.new_price)} on ${fmt.dt(s.run_at)}`).join(", ")}</span>` : ""}</div>` : ""}
              </div>
              <div class="calc" id="calc"></div>
            </div>
          </section>
          <section data-pane="inventory" hidden class="form-grid">
            <label class="f">${isNew ? "Opening stock" : "Available stock"}<input type="number" name="stock" min="0" step="1" value="${p.stock}" ${isNew || inv ? "" : raw("disabled")}><span class="hint">${isNew ? "Recorded as opening stock" : inv ? "Changes are recorded as a stock adjustment" : "Use Inventory to change stock"}</span></label>
            <label class="f">Low-stock alert at<input type="number" name="min_stock" min="0" step="1" value="${p.min_stock}"></label>
            <label class="f">Weight (grams)<input type="number" name="weight_grams" min="0" step="1" value="${p.weight_grams || ""}"></label>
            <label class="f">Dimensions<input name="dimensions" maxlength="80" value="${p.dimensions || ""}" placeholder="L × W × H cm"></label>
            ${!isNew ? html`<div class="full"><a class="btn ghost sm" href="#/inventory?product=${p.id}">📒 Stock movement history</a> ${inv ? html`<a class="btn ghost sm" href="#/inventory?entry=purchase&product=${p.id}">📥 Purchase entry</a>` : ""}</div>` : ""}
          </section>
          <section data-pane="media" hidden>
            ${isNew ? html`<div class="alert info">Save the product first, then add images.</div>` : html`
            <div class="row between"><p class="muted" style="margin:0">Drag images to reorder. The first image is the main photo on the website.</p>
              <div class="row"><button type="button" class="btn ghost sm" id="libBtn">🖼️ Choose from library</button></div></div><div class="sp"></div>
            <div class="media-grid" id="imgGrid"></div><div class="sp"></div>
            <div class="dropzone" id="imgDrop">⬆ Drop images here or click to upload (JPG, PNG, WebP — compressed automatically)</div>
            <div class="sp"></div>
            <label class="f">Product video<input name="video_url" maxlength="255" value="${p.video_url || ""}" placeholder="YouTube link, or upload an MP4 below"></label>
            <div class="row" style="margin-top:8px"><button type="button" class="btn ghost sm" id="vidBtn">⬆ Upload MP4 video</button>${p.video_url ? html`<a class="small" target="_blank" rel="noopener" href="${/^https?:/.test(p.video_url) ? p.video_url : "../" + p.video_url}">Preview video ↗</a>` : ""}</div>`}
          </section>
          <section data-pane="seo" hidden class="form-grid">
            <label class="f full">SEO title<input name="seo_title" maxlength="160" value="${p.seo_title || ""}" placeholder="${p.name ? p.name + " — Sova Mart" : ""}"><span class="hint">Shown in Google results. Leave empty to use the product name.</span></label>
            <label class="f full">Meta description<textarea name="meta_description" maxlength="320" rows="3">${p.meta_description || ""}</textarea><span class="hint">About 150 characters describing the product for search results.</span></label>
            <label class="f">SEO keywords<input name="seo_keywords" maxlength="320" value="${p.seo_keywords || ""}"></label>
            <label class="f">URL slug<div class="input-group"><span>product.html?id=</span><input name="slug" maxlength="200" value="${p.slug || ""}" placeholder="auto from name"></div></label>
            <label class="f full">Social share image<div class="row"><input name="og_image" maxlength="255" value="${p.og_image || ""}" placeholder="Uses the main product photo if empty"><button type="button" class="btn ghost sm" id="ogBtn">Choose</button></div></label>
          </section>
          <section data-pane="visibility" hidden class="form-grid">
            <label class="f">Status<select name="status">${[["published", "Published — visible on website"], ["draft", "Draft — not visible"], ["unpublished", "Unpublished — hidden"]].map(([v, l]) => html`<option value="${v}" ${p.status === v ? raw("selected") : ""}>${l}</option>`)}</select></label>
            <label class="f">Schedule publishing (optional)<input type="datetime-local" name="publish_at" value="${fmt.localInput(p.publish_at)}"><span class="hint">Leave status as Draft — it goes live automatically at this time.</span></label>
            <div class="full stack">
              <label class="switch"><input type="checkbox" name="is_featured" ${p.is_featured ? raw("checked") : ""}> ⭐ Featured product (shown on the homepage)</label>
              <label class="switch"><input type="checkbox" name="is_bestseller" ${p.is_bestseller ? raw("checked") : ""}> 🏆 Bestseller badge</label>
              <label class="switch"><input type="checkbox" name="is_new" ${p.is_new ? raw("checked") : ""}> 🆕 New arrival badge</label>
            </div>
          </section>
          ${!isNew ? html`<section data-pane="history" hidden>
            <div class="grid g2">
              <div><h3>Sales</h3><p>${fmt.num(p.sales.units)} unit(s) sold · ${fmt.money(p.sales.revenue)} revenue</p>
                <h3>Price history</h3>${p.price_history.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th class="num">MRP</th><th class="num">Price</th>${costs ? html`<th class="num">Cost</th>` : ""}<th>By / reason</th></tr></thead><tbody>
                ${p.price_history.map((h) => html`<tr><td class="nowrap">${fmt.dt(h.created_at)}</td><td class="num">${h.old_mrp !== null && h.old_mrp !== h.new_mrp ? html`<s class="faint">${fmt.money(h.old_mrp)}</s> ` : ""}${fmt.money(h.new_mrp)}</td><td class="num">${h.old_price !== null && h.old_price !== h.new_price ? html`<s class="faint">${fmt.money(h.old_price)}</s> ` : ""}<b>${fmt.money(h.new_price)}</b></td>${costs ? html`<td class="num">${fmt.money(h.new_purchase)}</td>` : ""}<td class="small">${h.admin_name || "system"}<br><span class="muted">${h.reason}</span></td></tr>`)}
                </tbody></table></div>` : html`<p class="muted">No price changes yet.</p>`}</div>
              <div><h3>Stock movements</h3>${p.movements.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Type</th><th class="num">Qty</th><th class="num">Balance</th></tr></thead><tbody>
                ${p.movements.map((m) => html`<tr><td class="nowrap">${fmt.dt(m.created_at)}</td><td>${m.type}<br><span class="small muted">${m.reference || ""} ${m.note || ""}</span></td><td class="num" style="color:${m.qty > 0 ? "var(--ok)" : "var(--bad)"}">${m.qty > 0 ? "+" : ""}${m.qty}</td><td class="num">${m.balance_after}</td></tr>`)}
                </tbody></table></div>` : html`<p class="muted">No stock movements.</p>`}
                <h3 style="margin-top:16px">Activity</h3>${p.activity.map((a) => html`<div class="small" style="padding:6px 0;border-bottom:1px solid var(--line-2)"><b>${a.admin_name}</b> — ${a.summary}<br><span class="faint">${fmt.dt(a.created_at)}</span></div>`)}</div>
            </div></section>` : ""}
        </div>
        ${edit ? html`<div class="sticky-actions"><span class="small muted grow" id="dirtyNote"></span><a class="btn ghost" href="#/products">Cancel</a>
          ${isNew ? html`<button class="btn ghost" type="submit" data-publish="0">Save as draft</button><button class="btn" type="submit" data-publish="1">Save & publish</button>` : html`<button class="btn" type="submit">Save changes</button>`}</div>` : ""}
      </form>`.s;

    const form = $("#pform");
    if (!edit) $$("input,select,textarea", form).forEach((x) => (x.disabled = true));
    const show = (k) => { $$("[data-tab]", form).forEach((b) => b.classList.toggle("on", b.dataset.tab === k)); $$("[data-pane]", form).forEach((s) => (s.hidden = s.dataset.pane !== k)); };
    show(tab);
    $$("[data-tab]", form).forEach((b) => (b.onclick = () => show(b.dataset.tab)));
    $("#catSel").addEventListener("change", (e) => { $("#subSel").innerHTML = catOptions("", { childrenOf: e.target.value || -1 }).s; });
    form.addEventListener("input", () => { const n = $("#dirtyNote"); if (n) n.textContent = "Unsaved changes"; });

    /* live pricing calculator */
    const num = (n) => Number((form.elements[n] || {}).value || 0);
    const calc = () => {
      const pc = num("purchase_price"), ex = num("additional_expenses"), mrp = num("mrp"), sp = num("selling_price");
      const landed = pc + ex, disc = Math.max(0, mrp - sp), profit = sp - landed;
      const rows = [
        ...(costs ? [["Purchase cost", fmt.money(pc)], ["Additional expenses", fmt.money(ex)], ["Landed cost", html`<b>${fmt.money(landed)}</b>`]] : []),
        ["MRP", fmt.money(mrp)], ["Selling price", html`<b>${fmt.money(sp)}</b>`],
        ["Discount amount", fmt.money(disc)], ["Discount", mrp > 0 ? (disc / mrp * 100).toFixed(1) + "%" : "—"],
        ...(costs ? [["Gross profit / unit", html`<b class="${profit >= 0 ? "pos" : "neg"}">${fmt.money(profit)}</b>`], ["Profit margin", sp > 0 ? (profit / sp * 100).toFixed(1) + "%" : "—"], ["Markup", landed > 0 ? (profit / landed * 100).toFixed(1) + "%" : "—"]] : []),
      ];
      $("#calc").innerHTML = html`<h3>Price breakdown</h3>${rows.map(([k, v]) => html`<div class="ci"><span>${k}</span>${v}</div>`)}
        ${mrp > 0 && sp > mrp ? html`<div class="alert err" style="margin-top:10px">Selling price is higher than MRP.</div>` : ""}${costs && sp > 0 && profit < 0 ? html`<div class="alert err" style="margin-top:10px">Selling below cost.</div>` : ""}
        ${p.active_offer ? html`<div class="small" style="margin-top:10px;color:#f3d77a">Live offer “${p.active_offer.name}” → customers pay ${fmt.money(p.live_price)}</div>` : ""}`.s;
    };
    form.addEventListener("input", (e) => { if (["purchase_price", "additional_expenses", "mrp", "selling_price"].includes(e.target.name)) calc(); });
    const dp = $("#discPct"), mp = $("#markPct");
    if (dp) dp.addEventListener("input", () => { if (dp.value !== "" && num("mrp") > 0) { form.elements.selling_price.value = Math.round(num("mrp") * (1 - Number(dp.value) / 100)); calc(); } });
    if (mp) mp.addEventListener("input", () => { if (mp.value !== "") { form.elements.selling_price.value = Math.round((num("purchase_price") + num("additional_expenses")) * (1 + Number(mp.value) / 100)); calc(); } });
    calc();

    /* images */
    const renderImages = () => {
      const g = $("#imgGrid");
      if (!g) return;
      g.innerHTML = p.images.length ? p.images.map((im, i) => html`<div class="mitem" data-id="${im.id}"><div class="mimg"><img src="../${im.thumb_path || im.path}" alt=""></div>
        ${i === 0 ? html`<span class="badge gold mtag">★ Main photo</span>` : ""}
        <div class="mact"><button type="button" data-primary="${im.id}" title="Make main photo">★</button><button type="button" data-replace="${im.id}" title="Replace">⟳</button><button type="button" data-rm="${im.id}" title="Remove">✕</button></div>
        <div class="mcap">${i + 1}. drag to reorder</div></div>`).join("") : html`<div class="empty" style="grid-column:1/-1"><div class="big">🖼️</div>No photos yet. The website shows the icon ${p.emoji || "📦"} instead.</div>`.s;
      sortable(g, ".mitem[data-id]", async (ids) => { try { p = { ...p, ...(await api("PUT", `/admin/products/${p.id}/images/order`, { ids: ids.map(Number) })) }; renderImages(); toast("Image order saved"); } catch (e) { fail(e); } });
    };
    if (!isNew) {
      renderImages();
      $("#imgGrid").addEventListener("click", async (e) => {
        const pri = e.target.closest("[data-primary]"), rep = e.target.closest("[data-replace]"), rm = e.target.closest("[data-rm]");
        try {
          if (pri) { p = { ...p, ...(await api("POST", `/admin/product-images/${pri.dataset.primary}/primary`)) }; toast("Main photo updated"); }
          if (rep) { const [file] = await pickFiles({ multiple: false }); if (!file) return; p = { ...p, ...(await upload(`/admin/product-images/${rep.dataset.replace}/replace`, [file], {}, "file")) }; toast("Image replaced"); }
          if (rm) { if (!(await confirmBox("Remove this photo from the product?", { ok: "Remove", danger: true }))) return; p = { ...p, ...(await api("DELETE", `/admin/product-images/${rm.dataset.rm}`)) }; toast("Photo removed"); }
          renderImages();
        } catch (err) { fail(err); }
      });
      dropzone($("#imgDrop"), async (files) => {
        const imgs = files.filter((f) => f.type.startsWith("image/"));
        if (!imgs.length) return toast("Please choose image files.", "err");
        $("#imgDrop").textContent = `Uploading ${imgs.length} image(s)…`;
        try { p = { ...p, ...(await upload(`/admin/products/${p.id}/images`, imgs)) }; toast(`${imgs.length} image(s) added — live on the website`); renderImages(); }
        catch (err) { fail(err); } finally { $("#imgDrop").textContent = "⬆ Drop images here or click to upload (JPG, PNG, WebP — compressed automatically)"; }
      }, "image/*");
      $("#libBtn").onclick = async () => { const ms = await pickMedia({ multiple: true, folder: "products" }); if (!ms) return; try { p = { ...p, ...(await api("POST", `/admin/products/${p.id}/images`, { media_ids: ms.map((m) => m.id) })) }; renderImages(); toast("Images added"); } catch (e) { fail(e); } };
      $("#vidBtn").onclick = async () => { const [v] = await pickFiles({ multiple: false, accept: "video/mp4,video/webm" }); if (!v) return; toast("Uploading video…", "info"); try { const r = await upload(`/admin/products/${p.id}/images`, [v]); form.elements.video_url.value = r.video_url; p.video_url = r.video_url; toast("Video uploaded"); } catch (e) { fail(e); } };
    }
    const ogb = $("#ogBtn");
    if (ogb) ogb.onclick = async () => { const ms = await pickMedia({ folder: "products" }); if (ms) form.elements.og_image.value = ms[0].path; };
    const sb = $("#schedBtn");
    if (sb) sb.onclick = () => schedulePrice([p.id], p.selling_price).then((ok) => ok && dispatchReload());

    /* save */
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = formData(form);
      if (!d.name || !d.name.trim()) { show("basic"); markErrors({ name: "Enter a product name" }, form); return; }
      if (d.subcategory_id) { /* keep both */ }
      ["category_id", "subcategory_id"].forEach((k) => { if (d[k] === "") d[k] = null; });
      d.publish_at = d.publish_at ? d.publish_at.replace("T", " ") + ":00" : null;
      if (isNew && e.submitter && e.submitter.dataset.publish === "1") d.status = "published";
      if (!pr) PRICE_KEYS.forEach((k) => delete d[k]);
      if (!isNew && !inv) delete d.stock;
      const btns = $$("button[type=submit]", form); btns.forEach((b) => (b.disabled = true));
      try {
        const saved = isNew ? await api("POST", "/admin/products", d) : await api("PUT", "/admin/products/" + p.id, d);
        toast(saved.is_live ? "Saved — changes are live on the website" : "Saved");
        if (isNew) location.hash = "#/products/" + saved.id + "?tab=media"; else dispatchReload();
      } catch (err) {
        fail(err);
        if (err.data && err.data.errors) { const k = Object.keys(err.data.errors)[0]; const pane = form.querySelector(`[name="${k}"]`); if (pane) show(pane.closest("[data-pane]").dataset.pane); }
      } finally { btns.forEach((b) => (b.disabled = false)); }
    });
    const dup = $("#dupBtn");
    if (dup) dup.onclick = async () => { try { const c = await api("POST", `/admin/products/${p.id}/duplicate`); toast("Duplicated as a draft"); location.hash = "#/products/" + c.id; } catch (e) { fail(e); } };
    const del = $("#delBtn");
    if (del) del.onclick = async () => {
      if (!(await confirmBox(html`Delete <b>${p.name}</b>? It disappears from the website immediately. This cannot be undone.`, { title: "Delete product", ok: "Delete", danger: true }))) return;
      try { await api("DELETE", "/admin/products/" + p.id); toast("Product deleted"); location.hash = "#/products"; } catch (e) { fail(e); }
    };
  }, { perm: "products.view" });

  const PRICE_KEYS = ["purchase_price", "additional_expenses", "mrp", "selling_price"];
  function dispatchReload() { window.dispatchEvent(new HashChangeEvent("hashchange")); }

  /** Schedule a future price change for one or more products. */
  async function schedulePrice(ids, current) {
    return modal({
      title: "Schedule a price change",
      body: html`<p class="muted">The new price is applied automatically at the chosen time and recorded in price history.</p>
        <div class="form-grid"><label class="f">New selling price (₹)<input type="number" min="0" step="1" data-price value="${ids.length === 1 && current ? current : ""}"></label>
        <label class="f">…or change by %<input type="number" step="0.1" data-pct placeholder="e.g. -10 or 5"></label>
        <label class="f">New MRP (optional)<input type="number" min="0" step="1" data-mrp></label>
        <label class="f">When<input type="datetime-local" data-at></label>
        <label class="f full">Note<input data-note maxlength="200" placeholder="e.g. Diwali sale ends"></label></div>`,
      actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: "Schedule", onClick: async (close, r) => {
        const at = $("[data-at]", r).value;
        if (!at) { toast("Choose a date and time.", "err"); return false; }
        const body = { product_ids: ids, run_at: at.replace("T", " ") + ":00", note: $("[data-note]", r).value };
        if ($("[data-price]", r).value !== "") body.new_price = Number($("[data-price]", r).value); else if ($("[data-pct]", r).value !== "") body.percent = Number($("[data-pct]", r).value);
        if ($("[data-mrp]", r).value !== "") body.new_mrp = Number($("[data-mrp]", r).value);
        const res = await api("POST", "/admin/pricing/scheduled", body);
        toast(`${res.scheduled} price change(s) scheduled`);
        close(true);
      } }],
    });
  }
  Admin.schedulePrice = schedulePrice;
})();
