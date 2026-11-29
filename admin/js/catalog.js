/* Categories, media library, banners & sliders. */
(function () {
  "use strict";
  const { route, api, GET, qs, html, raw, $, $$, fmt, badge, can, toast, fail, modal, confirmBox, formData, pickFiles, dropzone, sortable, upload, pickMedia, debounce } = Admin;

  const imgPreview = (path, emoji) => (path ? html`<img class="thumb" src="../${path}" alt="">` : html`<span class="thumb">${emoji || "🗂️"}</span>`);

  /* ================= CATEGORIES ================= */
  route("#/categories", async (p, el, stale) => {
    const cats = await Admin.loadCategories();
    if (stale()) return;
    const parents = cats.filter((c) => !c.parent_id);
    const kids = (id) => cats.filter((c) => c.parent_id === id);
    const editable = can("categories.manage");
    el.innerHTML = html`<div class="page-head"><div><h1>Categories</h1><p>Categories build the website menu and shop filters. Drag to change the order.</p></div>
      ${editable ? html`<button class="btn" id="addCat">＋ Add category</button>` : ""}</div>
      <div class="card"><div class="card-body" id="catList">
        ${parents.map((c) => html`<div class="sortable-item" data-id="${c.id}" style="flex-wrap:wrap">
          ${editable ? html`<span class="drag-handle" title="Drag to reorder">⠿</span>` : ""}${imgPreview(c.image, c.emoji)}
          <span class="grow"><b>${c.name}</b> <span class="small muted">/${c.slug}</span><br><span class="small muted">${c.live_count} live · ${c.product_count} total products</span>
            ${kids(c.id).length ? html`<div class="pill-list" style="margin-top:6px">${kids(c.id).map((k) => html`<span class="pill">${k.emoji || ""} ${k.name} <span class="faint">(${k.product_count})</span>${editable ? html`<button data-edit="${k.id}" title="Edit">✎</button>` : ""}</span>`)}</div>` : ""}</span>
          ${c.is_active ? badge("active", "Visible") : badge("inactive", "Hidden")}${c.show_in_menu ? "" : html`<span class="badge">Not in menu</span>`}
          ${editable ? html`<button class="btn ghost sm" data-sub="${c.id}">＋ Subcategory</button><button class="btn ghost sm" data-edit="${c.id}">Edit</button><button class="btn ghost sm icon" data-del="${c.id}" title="Delete">🗑</button>` : ""}
        </div>`)}
      </div></div>`.s;
    if (!editable) return;
    sortable($("#catList"), ".sortable-item", async (ids) => { try { await api("PUT", "/admin/categories-order", { ids: ids.map(Number) }); toast("Order saved — website menu updated"); } catch (e) { fail(e); } });
    $("#addCat").onclick = () => editCategory(null);
    $("#catList").addEventListener("click", async (e) => {
      const ed = e.target.closest("[data-edit]"), sub = e.target.closest("[data-sub]"), del = e.target.closest("[data-del]");
      if (ed) editCategory(cats.find((c) => c.id === Number(ed.dataset.edit)));
      if (sub) editCategory(null, Number(sub.dataset.sub));
      if (del) deleteCategory(cats.find((c) => c.id === Number(del.dataset.del)), cats);
    });

    async function editCategory(c, parentId) {
      const isNew = !c;
      c = c || { name: "", parent_id: parentId || "", is_active: 1, show_in_menu: 1, emoji: "", color: "#f3f3f7" };
      const ok = await modal({
        title: isNew ? (parentId ? "Add subcategory" : "Add category") : "Edit category", size: "wide",
        body: html`<form class="form-grid" data-f>
          <label class="f">Name *<input name="name" required maxlength="120" value="${c.name}"></label>
          <label class="f">Parent category<select name="parent_id"><option value="">— Top level —</option>${parents.filter((x) => x.id !== c.id).map((x) => html`<option value="${x.id}" ${String(c.parent_id) === String(x.id) ? raw("selected") : ""}>${x.name}</option>`)}</select></label>
          <label class="f">Icon (emoji)<input name="emoji" maxlength="16" value="${c.emoji || ""}" placeholder="🧸"></label>
          <label class="f">Tile colour<input type="color" name="color" value="${c.color || "#f3f3f7"}"></label>
          <label class="f full">Category image<div class="row"><span data-prev>${imgPreview(c.image, c.emoji)}</span><input name="image" value="${c.image || ""}" placeholder="Optional — shown on the category tile"><button type="button" class="btn ghost sm" data-pick>Choose</button><button type="button" class="btn ghost sm" data-up>Upload</button></div></label>
          <label class="f full">Description<textarea name="description" rows="3">${c.description || ""}</textarea></label>
          <label class="f">URL slug<input name="slug" value="${c.slug || ""}" placeholder="auto from name"></label>
          <div class="stack" style="justify-content:end"><label class="switch"><input type="checkbox" name="is_active" ${c.is_active ? raw("checked") : ""}> Visible on website</label>
            <label class="switch"><input type="checkbox" name="show_in_menu" ${c.show_in_menu ? raw("checked") : ""}> Show in navigation menu</label></div>
          <label class="f">SEO title<input name="seo_title" maxlength="160" value="${c.seo_title || ""}"></label>
          <label class="f">Meta description<input name="meta_description" maxlength="320" value="${c.meta_description || ""}"></label></form>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: isNew ? "Create" : "Save", onClick: async (close, root) => {
          const d = formData($("[data-f]", root));
          if (d.parent_id === "") d.parent_id = null;
          isNew ? await api("POST", "/admin/categories", d) : await api("PUT", "/admin/categories/" + c.id, d);
          toast("Saved — website navigation updated"); close(true);
        } }],
        onOpen: (root) => {
          const setImg = (path) => { $("[name=image]", root).value = path; $("[data-prev]", root).innerHTML = imgPreview(path, c.emoji).s; };
          $("[data-pick]", root).onclick = async () => { const m = await pickMedia({ folder: "categories" }); if (m) setImg(m[0].thumb_path || m[0].path); };
          $("[data-up]", root).onclick = async () => { const [f] = await pickFiles({ multiple: false }); if (!f) return; try { const [m] = await upload("/admin/media", [f], { folder: "categories" }); setImg(m.thumb_path || m.path); } catch (e) { fail(e); } };
        },
      });
      if (ok) window.dispatchEvent(new HashChangeEvent("hashchange"));
    }

    async function deleteCategory(c, all) {
      const total = c.product_count;
      const ok = await modal({
        title: "Delete category", body: html`<p>Delete <b>${c.name}</b>?${total ? html` It has <b>${total}</b> product(s); choose where to move them.` : ""} Subcategories become top-level categories.</p>
          ${total ? html`<label class="f">Move products to<select data-move>${all.filter((x) => x.id !== c.id).map((x) => html`<option value="${x.id}">${x.parent_id ? "— " : ""}${x.name}</option>`)}</select></label>` : ""}`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: "Delete", cls: "danger", onClick: async (close, r) => {
          const mv = $("[data-move]", r);
          await api("DELETE", `/admin/categories/${c.id}${mv ? "?move_to=" + mv.value : ""}`);
          toast("Category deleted"); close(true);
        } }],
      });
      if (ok) window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  }, { perm: "products.view", nav: { label: "Categories", icon: "🗂️", group: "Catalog" } });

  /* ================= MEDIA LIBRARY ================= */
  route("#/media", async (params, el) => {
    let folder = params.folder || "";
    let q = "";
    el.innerHTML = html`<div class="page-head"><div><h1>Media library</h1><p>Product photos, banners, sliders, category and promotional images. Images are resized and compressed automatically.</p></div>
      <div class="row"><button class="btn ghost" id="newFolder">📁 New folder</button></div></div>
      <div class="grid" style="grid-template-columns: 220px minmax(0,1fr)" id="mediaLayout">
        <div class="card" style="align-self:start"><div class="card-head"><h3>Folders</h3></div><div class="menu" id="folders"></div></div>
        <div class="card"><div class="toolbar"><input type="search" id="mq" placeholder="Search file names…"><span class="grow"></span><span class="small muted" id="mlimits"></span></div>
          <div class="card-body"><div class="dropzone" id="mdrop">⬆ Drop images or MP4 videos here, or click to upload into <b id="mfolder">general</b></div><div class="sp"></div>
          <div class="media-grid" id="mgrid"></div><div id="mpager"></div></div></div></div>`.s;
    if (window.innerWidth < 800) $("#mediaLayout").style.gridTemplateColumns = "1fr";
    let extraFolders = [];
    const load = async (page = 1) => {
      const d = await GET("/admin/media" + qs({ folder, q, page, per_page: 60 }));
      const folders = [...d.folders, ...extraFolders.filter((x) => !d.folders.some((f) => f.name === x)).map((n) => ({ name: n, count: 0 }))];
      $("#folders").innerHTML = html`<button data-folder="" class="${folder === "" ? "on" : ""}" style="${folder === "" ? "background:var(--primary-50);color:var(--primary)" : ""}">🗃️ All files</button>${folders.map((f) => html`<button data-folder="${f.name}" style="${folder === f.name ? "background:var(--primary-50);color:var(--primary)" : ""}">📁 ${f.name} <span class="faint" style="margin-left:auto">${f.count}</span></button>`)}`.s;
      $("#mfolder").textContent = folder || "general";
      $("#mlimits").textContent = `Max upload ${d.limits.upload_max}`;
      $("#mgrid").innerHTML = d.items.length ? d.items.map((m) => html`<div class="mitem" data-id="${m.id}"><div class="mimg">${m.mime.startsWith("image/") ? html`<img src="../${m.thumb_path || m.path}" alt="" loading="lazy">` : html`🎬`}</div>
        ${Number(m.used_by) ? html`<span class="badge ok mtag">In use</span>` : ""}<div class="mact"><button data-copy="${m.path}" title="Copy link">🔗</button><button data-mdel="${m.id}" title="Delete">✕</button></div>
        <div class="mcap" title="${m.original_name}">${m.original_name}<br>${m.width ? `${m.width}×${m.height} · ` : ""}${fmt.bytes(m.size_bytes)}</div></div>`).join("") : html`<div class="empty" style="grid-column:1/-1"><div class="big">🖼️</div>No files here yet.</div>`.s;
      const pg = $("#mpager"); pg.innerHTML = ""; pg.appendChild(Admin.pager(d.total, page, 60, (n) => load(n).catch(fail)));
      $$("#mgrid .mitem").forEach((it) => it.addEventListener("click", (e) => { if (!e.target.closest("button")) preview(d.items.find((x) => String(x.id) === it.dataset.id)); }));
    };
    $("#folders").addEventListener("click", (e) => { const b = e.target.closest("[data-folder]"); if (b) { folder = b.dataset.folder; load().catch(fail); } });
    $("#mq").addEventListener("input", debounce((e) => { q = e.target.value; load().catch(fail); }, 250));
    $("#newFolder").onclick = async () => {
      const name = await modal({ title: "New folder", body: html`<label class="f">Folder name<input data-n maxlength="40" placeholder="e.g. diwali-2026"></label>`, actions: [{ label: "Cancel", cls: "ghost", value: null }, { label: "Create", onClick: (c, r) => c($("[data-n]", r).value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-")) }] });
      if (name) { extraFolders.push(name); folder = name; load().catch(fail); toast(`Folder “${name}” ready — upload files into it.`); }
    };
    dropzone($("#mdrop"), async (files) => {
      $("#mdrop").textContent = `Uploading ${files.length} file(s)…`;
      try { await upload("/admin/media", files, { folder: folder || "general" }); toast(`${files.length} file(s) uploaded`); } catch (e) { fail(e); }
      $("#mdrop").innerHTML = html`⬆ Drop images or MP4 videos here, or click to upload into <b id="mfolder">${folder || "general"}</b>`.s;
      load().catch(fail);
    });
    $("#mgrid").addEventListener("click", async (e) => {
      const cp = e.target.closest("[data-copy]"), dl = e.target.closest("[data-mdel]");
      if (cp) { const url = new URL("../" + cp.dataset.copy, location.href).href; navigator.clipboard.writeText(url).then(() => toast("Link copied")).catch(() => toast(url, "info")); }
      if (dl) {
        if (!(await confirmBox("Delete this file permanently?", { ok: "Delete", danger: true }))) return;
        try { await api("DELETE", "/admin/media/" + dl.dataset.mdel); toast("File deleted"); load(); } catch (err) { fail(err); }
      }
    });
    async function preview(m) {
      const url = new URL("../" + m.path, location.href).href;
      await modal({ title: m.original_name || "File", size: "wide",
        body: html`<div class="grid g2"><div>${m.mime.startsWith("image/") ? html`<img src="../${m.path}" alt="" style="border-radius:10px;border:1px solid var(--line)">` : html`<video src="../${m.path}" controls style="width:100%;border-radius:10px"></video>`}</div>
          <div class="stack"><dl class="kv"><dt>Size</dt><dd>${fmt.bytes(m.size_bytes)}${m.width ? ` · ${m.width}×${m.height}px` : ""}</dd><dt>Uploaded</dt><dd>${fmt.dt(m.created_at)}</dd><dt>Used by</dt><dd>${m.used_by} product(s)</dd><dt>Link</dt><dd class="mono">${url}</dd></dl>
          <label class="f">Alt text (describes the image for accessibility & SEO)<input data-alt value="${m.alt || ""}" maxlength="200"></label>
          <label class="f">Folder<input data-folder value="${m.folder}" maxlength="40"></label></div></div>`,
        actions: [{ label: "Close", cls: "ghost" }, { label: "Save", onClick: async (c, r) => { await api("PUT", "/admin/media/" + m.id, { alt: $("[data-alt]", r).value, folder: $("[data-folder]", r).value }); toast("Saved"); load(); } }] });
    }
    await load();
  }, { perm: "media.manage", nav: { label: "Media library", icon: "🖼️", group: "Catalog" } });

  /* ================= BANNERS & SLIDERS ================= */
  route("#/banners", async (p, el, stale) => {
    const banners = await GET("/admin/banners");
    if (stale()) return;
    const groups = [["hero", "Homepage slider (hero)", "Large slides at the top of the homepage. If there are none, the default hero text from Website design is shown."], ["promo", "Promotional banners", "Coloured cards shown in the middle of the homepage."], ["category", "Category banners", "Shown at the top of the shop page."]];
    const live = (b) => b.is_active && (!b.starts_at || new Date(b.starts_at.replace(" ", "T")) <= new Date()) && (!b.ends_at || new Date(b.ends_at.replace(" ", "T")) >= new Date());
    el.innerHTML = html`<div class="page-head"><div><h1>Banners & sliders</h1><p>Changes appear on the website immediately. Drag to reorder.</p></div><button class="btn" id="addBanner">＋ Add banner</button></div>
      ${groups.map(([k, t, d]) => html`<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h2>${t}</h2><p class="small muted" style="margin:0">${d}</p></div><button class="btn ghost sm" data-add="${k}">＋ Add</button></div>
        <div class="card-body" data-group="${k}">${banners.filter((b) => b.placement === k).map((b) => html`<div class="sortable-item" data-id="${b.id}"><span class="drag-handle">⠿</span>
          ${b.image ? html`<img class="thumb" src="../${b.image}" alt="" style="width:96px;height:54px">` : html`<span class="thumb" style="width:96px;height:54px;background:${/^(#|linear-gradient)/.test(b.bg_color || "") ? b.bg_color : "var(--primary)"}"></span>`}
          <span class="grow"><b>${b.title}</b><br><span class="small muted">${b.subtitle || ""}</span><br><span class="small faint">${b.link_url || "no link"}${b.starts_at || b.ends_at ? ` · ${b.starts_at ? "from " + fmt.dt(b.starts_at) : ""} ${b.ends_at ? "until " + fmt.dt(b.ends_at) : ""}` : ""}</span></span>
          ${live(b) ? badge("live") : b.is_active ? badge("scheduled") : badge("inactive")}
          <button class="btn ghost sm" data-edit="${b.id}">Edit</button><button class="btn ghost sm icon" data-del="${b.id}">🗑</button></div>`)}
          ${banners.some((b) => b.placement === k) ? "" : html`<p class="muted">No banners yet.</p>`}</div></div>`)}`.s;
    $$("[data-group]").forEach((g) => sortable(g, ".sortable-item", async (ids) => { try { await api("PUT", "/admin/banners-order", { ids: ids.map(Number) }); toast("Order saved"); } catch (e) { fail(e); } }));
    $("#addBanner").onclick = () => edit(null, "hero");
    el.addEventListener("click", async (e) => {
      const a = e.target.closest("[data-add]"), ed = e.target.closest("[data-edit]"), dl = e.target.closest("[data-del]");
      if (a) edit(null, a.dataset.add);
      if (ed) edit(banners.find((b) => b.id === Number(ed.dataset.edit)));
      if (dl && (await confirmBox("Delete this banner? It disappears from the website.", { ok: "Delete", danger: true }))) { try { await api("DELETE", "/admin/banners/" + dl.dataset.del); toast("Banner deleted"); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (err) { fail(err); } }
    });
    async function edit(b, placement) {
      const isNew = !b;
      b = b || { placement, title: "", subtitle: "", image: "", link_url: "shop.html", button_text: "Shop now", bg_color: "#1f4fd1", is_active: 1 };
      const ok = await modal({ title: isNew ? "Add banner" : "Edit banner", size: "wide",
        body: html`<form class="form-grid" data-f>
          <label class="f">Placement<select name="placement">${groups.map(([k, t]) => html`<option value="${k}" ${b.placement === k ? raw("selected") : ""}>${t}</option>`)}</select></label>
          <label class="f">Title *<input name="title" required maxlength="200" value="${b.title}"></label>
          <label class="f full">Subtitle<input name="subtitle" maxlength="300" value="${b.subtitle || ""}"></label>
          <label class="f full">Image or video<div class="row"><input name="image" value="${b.image || ""}" placeholder="Wide image (1600×600) or MP4/WebM video"><button type="button" class="btn ghost sm" data-pick>Choose</button><button type="button" class="btn ghost sm" data-up>Upload</button></div></label>
          <label class="f">Button text<input name="button_text" maxlength="60" value="${b.button_text || ""}"></label>
          <label class="f">Button link<input name="link_url" maxlength="255" value="${b.link_url || ""}" placeholder="shop.html?cat=toys"></label>
          <label class="f">Background colour (when no image)<input type="color" name="bg_color" value="${/^#/.test(b.bg_color || "") ? b.bg_color : "#1f4fd1"}"></label>
          <div class="stack" style="justify-content:end"><label class="switch"><input type="checkbox" name="is_active" ${b.is_active ? raw("checked") : ""}> Active</label></div>
          <label class="f">Show from (optional)<input type="datetime-local" name="starts_at" value="${fmt.localInput(b.starts_at)}"></label>
          <label class="f">Show until (optional)<input type="datetime-local" name="ends_at" value="${fmt.localInput(b.ends_at)}"></label>
          <div class="full" data-prev></div></form>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: isNew ? "Add banner" : "Save", onClick: async (close, r) => {
          const d = formData($("[data-f]", r));
          ["starts_at", "ends_at"].forEach((k) => (d[k] = d[k] ? d[k].replace("T", " ") + ":00" : null));
          if (!isNew && /^linear-gradient/.test(b.bg_color || "") && d.bg_color === "#1f4fd1") d.bg_color = b.bg_color;
          isNew ? await api("POST", "/admin/banners", d) : await api("PUT", "/admin/banners/" + b.id, d);
          toast("Saved — banner is live on the website"); close(true);
        } }],
        onOpen: (r) => {
          const prev = () => { const d = formData($("[data-f]", r)); $("[data-prev]", r).innerHTML = html`<div class="small muted" style="margin-bottom:6px">Preview</div><div style="border-radius:12px;padding:26px;color:#fff;min-height:140px;display:flex;flex-direction:column;justify-content:center;gap:6px;background:${d.image ? `url('../${d.image}') center/cover` : d.bg_color}"><b style="font-size:20px;text-shadow:0 1px 6px rgba(0,0,0,.35)">${d.title || "Title"}</b><span style="text-shadow:0 1px 6px rgba(0,0,0,.35)">${d.subtitle}</span>${d.button_text ? html`<span><span class="btn sm" style="background:#fff;color:#111">${d.button_text}</span></span>` : ""}</div>`.s; };
          $("[data-f]", r).addEventListener("input", prev); prev();
          const setImg = (path) => { $("[name=image]", r).value = path; prev(); };
          $("[data-pick]", r).onclick = async () => { const m = await pickMedia({ folder: "banners" }); if (m) setImg(m[0].path); };
          $("[data-up]", r).onclick = async () => { const [f] = await pickFiles({ multiple: false, accept: "image/*,video/mp4,video/webm" }); if (!f) return; if (f.type.startsWith("video/")) toast("Uploading video…", "info"); try { const [m] = await upload("/admin/media", [f], { folder: placement === "hero" ? "sliders" : "banners" }); setImg(m.path); if (m.mime.startsWith("video/")) toast("Video ready — it plays as a slide on the website"); } catch (e) { fail(e); } };
        } });
      if (ok) window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  }, { perm: "design.manage", nav: { label: "Banners & sliders", icon: "🎞️", group: "Website" } });
})();
