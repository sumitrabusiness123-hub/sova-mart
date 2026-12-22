/* Website design control, SEO & marketing — settings saved as draft, previewed, then published. */
(function () {
  "use strict";
  const { route, api, GET, html, raw, $, $$, fmt, can, toast, fail, modal, confirmBox, pickMedia, sortable } = Admin;

  const FONTS = ["Poppins", "Inter", "Nunito", "Montserrat", "Lato", "Roboto", "Baloo 2", "Quicksand"];
  /** Field schema per settings section: [key, label, type, hint]. */
  const SCHEMA = {
    general: ["Store identity", [["store_name", "Store name", "text"], ["legal_name", "Business / legal name", "text", "Shown on invoices"], ["tagline", "Tagline", "text"], ["site_title", "Website title (browser tab & Google)", "text"], ["site_description", "Website description (Google snippet)", "textarea"]]],
    design: ["Branding & header", [["theme", "Website theme", "select", "Playful = bright toy-box colours · Cinematic = dark film look · Classic = simple white", [["cinematic", "🎬 Cinematic (dark & golden)"], ["playful", "🎈 Playful (bright & colourful)"], ["classic", "⬜ Classic (simple white)"]]], ["logo", "Logo", "media", "Square or wide PNG. Leave empty to use the “S” badge."], ["favicon", "Favicon (browser tab icon)", "media"], ["brand_color", "Main colour", "color"], ["accent_color", "Accent colour", "color"], ["ink_color", "Text colour", "color"], ["font", "Font", "font"],
      ["announcement_enabled", "Show announcement bar", "bool"], ["announcement", "Announcement bar text", "text"], ["footer_text", "Footer text", "text"], ["menu_extra", "Extra menu links (after categories)", "links"]]],
    home: ["Homepage", [["hero_title", "Hero heading", "text"], ["hero_highlight", "Hero highlighted words", "text"], ["hero_text", "Hero text", "textarea"], ["hero_emojis", "Hero icons (space separated)", "text", "Shown when there are no slider banners"], ["hero_only_banners", "Top slider shows only the banner pictures below (hides the logo slide, videos and other slider banners)", "bool"], ["hero_banner_1", "Top banner picture 1", "media", "Wide picture, about 1800×640"], ["hero_banner_1_link", "Banner 1 link", "text", "e.g. shop.html or shop.html?q=lego"], ["hero_banner_2", "Top banner picture 2", "media"], ["hero_banner_2_link", "Banner 2 link", "text"], ["hero_banner_3", "Top banner picture 3", "media"], ["hero_banner_3_link", "Banner 3 link", "text"], ["brand_hero", "Show the animated SOVA MART logo slide first in the hero", "bool"], ["hero_video", "Hero video (MP4/WebM, plays as a slide)", "video", "Leave empty for no video slide. Wide videos (e.g. 1920×720) look best."], ["hero_video_poster", "Video poster image (shown before the video loads)", "media"], ["hero_video_2", "Second hero video (plays after the first)", "video", "Leave empty for no second video."], ["hero_video_2_poster", "Second video poster image", "media"], ["products_per_section", "Products per section", "number"], ["sections", "Homepage sections (drag to reorder)", "sections"]]],
    contact: ["Contact & WhatsApp", [["phone", "Phone", "text"], ["whatsapp", "WhatsApp number (with 91)", "text", "Orders and chats go to this number"], ["whatsapp_button", "Show floating WhatsApp button", "bool"], ["email", "Email", "text"], ["address", "Address", "text"], ["city", "City line", "text"], ["hours", "Opening hours", "text"]]],
    social: ["Social media", [["instagram", "Instagram link", "text"], ["facebook", "Facebook link", "text"], ["youtube", "YouTube link", "text"], ["google_review", "Google review link", "text", "From Google Business Profile → Ask for reviews. Leave empty to open a Google Maps search for the shop."]]],
    payment: ["Payment methods", [["cod_enabled", "Cash on Delivery", "bool"], ["upi_enabled", "UPI payment", "bool"], ["upi_id", "UPI ID", "text"], ["upi_name", "UPI payee name", "text"], ["upi_qr", "UPI QR code image", "media"],
      ["online_enabled", "Online payment gateway", "bool", "Turn on only after a gateway (e.g. Razorpay) is connected"], ["online_provider", "Gateway name", "text"], ["online_note", "Gateway notes (internal)", "textarea"]]],
    shipping: ["Delivery charges", [["free_above", "Free delivery above (₹)", "number"], ["fee", "Delivery fee (₹)", "number"], ["cod_fee", "Extra COD fee (₹)", "number"]]],
    seo: ["SEO & marketing", [["og_image", "Default social share image", "media"], ["robots_index", "Allow search engines to index the website", "bool"], ["robots_extra", "Extra robots.txt rules", "textarea", "Advanced — e.g. Disallow: /some-page.html"],
      ["sitemap_products", "Include products in sitemap", "bool"], ["sitemap_categories", "Include categories in sitemap", "bool"], ["google_verification", "Google Search Console verification code", "text", "Only the code from the HTML tag method"],
      ["ga4_id", "Google Analytics 4 measurement ID", "text", "Looks like G-XXXXXXXXXX"], ["meta_pixel_id", "Meta (Facebook) Pixel ID", "text"]]],
    maintenance: ["Maintenance mode", [["enabled", "Maintenance mode (website shows a “back soon” page to customers)", "bool"], ["message", "Message to customers", "textarea"]]],
  };

  function fieldHtml(section, [key, label, type, hint, options], v) {
    const name = `${section}.${key}`;
    const h = hint ? html`<span class="hint">${hint}</span>` : "";
    if (type === "bool") return html`<div class="full"><label class="switch"><input type="checkbox" name="${name}" ${v ? raw("checked") : ""}> ${label}</label>${hint ? html`<div class="small muted" style="margin:2px 0 0 48px">${hint}</div>` : ""}</div>`;
    if (type === "textarea") return html`<label class="f full">${label}<textarea name="${name}" rows="3">${v || ""}</textarea>${h}</label>`;
    if (type === "color") return html`<label class="f">${label}<div class="row" style="flex-wrap:nowrap"><input type="color" name="${name}" value="${v || "#000000"}" style="width:60px"><input data-mirror="${name}" value="${v || ""}" maxlength="9"></div></label>`;
    if (type === "number") return html`<label class="f">${label}<input type="number" min="0" step="1" name="${name}" value="${v}">${h}</label>`;
    if (type === "select") return html`<label class="f">${label}<select name="${name}">${options.map(([val, text]) => html`<option value="${val}" ${val === v ? raw("selected") : ""}>${text}</option>`)}</select>${h}</label>`;
    if (type === "font") return html`<label class="f">${label}<select name="${name}">${FONTS.map((f) => html`<option ${f === v ? raw("selected") : ""}>${f}</option>`)}</select></label>`;
    if (type === "video") return html`<label class="f full">${label}<div class="row" style="flex-wrap:nowrap"><span class="thumb">🎬</span><input name="${name}" value="${v || ""}" placeholder="assets/video/... or uploads/..."><button type="button" class="btn ghost sm" data-video="${name}">⬆ Upload video</button>${v ? html`<a class="btn ghost sm" href="../${v}" target="_blank" rel="noopener">▶ Play</a>` : ""}</div>${h}</label>`;
    if (type === "media") return html`<label class="f full">${label}<div class="row" style="flex-wrap:nowrap">${v ? html`<img class="thumb" src="../${v}" alt="" data-prev="${name}">` : html`<span class="thumb" data-prev="${name}">🖼️</span>`}<input name="${name}" value="${v || ""}" placeholder="Choose an image"><button type="button" class="btn ghost sm" data-media="${name}">Choose</button></div>${h}</label>`;
    if (type === "links") return html`<div class="full"><div class="f" style="margin-bottom:6px">${label}</div><div data-links="${name}">${(v || []).map((l) => linkRow(l))}</div><button type="button" class="btn ghost sm" data-addlink="${name}">＋ Add link</button></div>`;
    if (type === "sections") return html`<div class="full"><div class="f" style="margin-bottom:6px">${label}</div><div data-sections="${name}">${(v || []).map((s) => html`<div class="sortable-item" data-id="${s.key}" data-label="${s.label}"><span class="drag-handle">⠿</span><span class="grow">${s.label}</span><label class="switch"><input type="checkbox" data-sec ${s.enabled ? raw("checked") : ""}> Show</label></div>`)}</div></div>`;
    return html`<label class="f">${label}<input name="${name}" value="${v ?? ""}">${h}</label>`;
  }
  const linkRow = (l = { label: "", url: "" }) => html`<div class="row" data-linkrow style="margin-bottom:6px;flex-wrap:nowrap"><input data-ll placeholder="Label" value="${l.label}"><input data-lu placeholder="Link, e.g. about.html" value="${l.url}"><button type="button" class="btn ghost sm icon" data-rmlink>✕</button></div>`;

  /** Collect values for the given sections from a rendered settings form. */
  function collect(root, sections) {
    const out = {};
    sections.forEach((s) => (out[s] = {}));
    $$("[name]", root).forEach((el) => {
      const [s, k] = el.name.split(".");
      if (!out[s]) return;
      out[s][k] = el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value || 0) : el.value;
    });
    $$("[data-links]", root).forEach((box) => { const [s, k] = box.dataset.links.split("."); out[s][k] = $$("[data-linkrow]", box).map((r) => ({ label: $("[data-ll]", r).value, url: $("[data-lu]", r).value })).filter((l) => l.label && l.url); });
    $$("[data-sections]", root).forEach((box) => { const [s, k] = box.dataset.sections.split("."); out[s][k] = $$(".sortable-item", box).map((r) => ({ key: r.dataset.id, label: r.dataset.label, enabled: $("[data-sec]", r).checked })); });
    return out;
  }

  /** Render an editable settings form for some sections into `body`. Shared with Payments & System pages. */
  async function settingsForm(body, sections, opts = {}) {
    const st = await GET("/admin/settings");
    const editable = sections.filter((s) => st.editable.includes(s));
    const drafts = st.drafts.filter((s) => sections.includes(s));
    body.innerHTML = html`<form data-sf>${drafts.length ? html`<div class="notice-bar" style="margin:16px 18px 0">📝 Unpublished draft changes in: <b>${drafts.join(", ")}</b>. Preview them, then publish.</div>` : ""}
      ${sections.map((s) => html`<div class="card-body" style="border-bottom:1px solid var(--line)"><h2>${SCHEMA[s][0]}</h2><div class="form-grid">${SCHEMA[s][1].map((f) => fieldHtml(s, f, st.draft[s][f[0]]))}</div></div>`)}
      <div class="sticky-actions">${opts.preview !== false ? html`<button type="button" class="btn ghost" data-draft>Save draft</button><button type="button" class="btn ghost" data-preview>👁 Live preview</button>` : ""}
        ${drafts.length ? html`<button type="button" class="btn ghost" data-discard>Discard draft</button>` : ""}<button type="submit" class="btn">Publish to website</button></div></form>`.s;
    const form = $("[data-sf]", body);
    if (!editable.length) $$("input,select,textarea,button", form).forEach((x) => (x.disabled = true));
    form.addEventListener("input", (e) => {
      if (e.target.type === "color") { const m = $(`[data-mirror="${e.target.name}"]`, form); if (m) m.value = e.target.value; }
      if (e.target.dataset.mirror && /^#[0-9a-f]{6}$/i.test(e.target.value)) form.elements[e.target.dataset.mirror].value = e.target.value;
    });
    form.addEventListener("click", async (e) => {
      const m = e.target.closest("[data-media]"), al = e.target.closest("[data-addlink]"), rl = e.target.closest("[data-rmlink]"), vu = e.target.closest("[data-video]");
      if (vu) {
        const [file] = await Admin.pickFiles({ multiple: false, accept: "video/mp4,video/webm" });
        if (!file) return;
        toast("Uploading video…", "info");
        try { const [up] = await Admin.upload("/admin/media", [file], { folder: "sliders" }); form.elements[vu.dataset.video].value = up.path; toast("Video uploaded — press Publish to show it"); } catch (err) { fail(err); }
      }
      if (m) { const r = await pickMedia({ folder: "branding" }); if (r) { form.elements[m.dataset.media].value = r[0].path; const pv = $(`[data-prev="${m.dataset.media}"]`, form); if (pv) pv.outerHTML = html`<img class="thumb" src="../${r[0].thumb_path || r[0].path}" alt="" data-prev="${m.dataset.media}">`.s; } }
      if (al) $(`[data-links="${al.dataset.addlink}"]`, form).insertAdjacentHTML("beforeend", linkRow().s);
      if (rl) rl.closest("[data-linkrow]").remove();
    });
    $$("[data-sections]", form).forEach((b) => sortable(b, ".sortable-item", () => {}));
    const save = async (publish) => {
      const data = collect(form, editable);
      for (const s of editable) await api("PUT", "/admin/settings/" + s, { data: data[s], publish });
    };
    const d = $("[data-draft]", form); if (d) d.onclick = async () => { try { await save(false); toast("Draft saved — not visible to customers yet"); settingsForm(body, sections, opts); } catch (e) { fail(e); } };
    const p = $("[data-preview]", form); if (p) p.onclick = async () => { try { await save(false); preview(); } catch (e) { fail(e); } };
    const dc = $("[data-discard]", form); if (dc) dc.onclick = async () => { if (await confirmBox("Discard all unpublished changes?", { ok: "Discard", danger: true })) { await api("POST", "/admin/settings/discard"); toast("Draft discarded"); settingsForm(body, sections, opts); } };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (sections.includes("maintenance") && form.elements["maintenance.enabled"] && form.elements["maintenance.enabled"].checked && !(await confirmBox("Customers will see the maintenance page instead of the store. Continue?", { ok: "Turn on maintenance" }))) return;
      try { await save(true); toast("Published — the website is updated"); settingsForm(body, sections, opts); } catch (err) { fail(err); }
    };
  }
  Admin.settingsForm = settingsForm;

  function preview(page = "") {
    const src = `../${page}${page.includes("?") ? "&" : "?"}preview=1&t=${Date.now()}`;
    modal({ title: "Live preview (draft — customers can't see this yet)", size: "xwide",
      body: html`<div class="row" style="margin-bottom:10px"><div class="seg" data-dev><button class="on" data-w="100%">🖥 Desktop</button><button data-w="820px">Tablet</button><button data-w="390px">📱 Mobile</button></div><span class="grow"></span><a class="btn ghost sm" href="${src}" target="_blank" rel="noopener">Open in new tab ↗</a></div>
        <div style="display:grid;place-items:center"><iframe class="preview-frame" src="${src}" title="Website preview"></iframe></div>`,
      actions: [{ label: "Close", cls: "ghost" }, { label: "Publish to website", onClick: async () => { const r = await api("POST", "/admin/settings/publish"); toast(r.published.length ? "Published — the website is updated" : "Nothing to publish"); window.dispatchEvent(new HashChangeEvent("hashchange")); } }],
      onOpen: (r) => $$("[data-dev] button", r).forEach((b) => (b.onclick = () => { $$("[data-dev] button", r).forEach((x) => x.classList.toggle("on", x === b)); $("iframe", r).style.width = b.dataset.w; })) });
  }
  Admin.preview = preview;

  /* ================= WEBSITE DESIGN ================= */
  route("#/design", async (params, el) => {
    const tabs = [["brand", "Branding & header", ["general", "design"]], ["home", "Homepage", ["home"]], ["contact", "Contact & social", ["contact", "social"]]];
    let tab = params.tab || "brand";
    el.innerHTML = html`<div class="page-head"><div><h1>Website design</h1><p>Logo, colours, fonts, header, footer, menu, homepage layout and contact details. Save a draft, preview it, then publish.</p></div>
      <div class="row"><button class="btn ghost" id="pv">👁 Preview website</button><a class="btn ghost" href="#/banners">🎞️ Banners & sliders</a></div></div>
      <div class="card"><div class="tabs">${tabs.map(([k, l]) => html`<button data-t="${k}">${l}</button>`)}</div><div id="dbody"></div></div>`.s;
    const setTab = (t) => { tab = t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === t)); settingsForm($("#dbody"), tabs.find((x) => x[0] === t)[2]).catch(fail); };
    $$("[data-t]").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));
    $("#pv").onclick = () => preview();
    setTab(tab);
  }, { perm: "design.manage", nav: { label: "Website design", icon: "🎨", group: "Website" } });

  /* ================= SEO & MARKETING ================= */
  route("#/seo", async (params, el) => {
    let tab = params.tab || "site";
    el.innerHTML = html`<div class="page-head"><div><h1>SEO & marketing</h1><p>How Sova Mart appears on Google and social media, plus analytics tracking.</p></div>
      <div class="row"><button class="btn gold" id="indexNow" title="Tells Bing, Yahoo, DuckDuckGo and other IndexNow search engines about every page">🚀 Notify search engines now</button><a class="btn ghost" href="../sitemap.xml" target="_blank" rel="noopener">sitemap.xml ↗</a><a class="btn ghost" href="../robots.txt" target="_blank" rel="noopener">robots.txt ↗</a></div></div>
      <div class="card"><div class="tabs"><button data-t="site">Website SEO & tracking</button>${can("products.edit") ? html`<button data-t="products">Product SEO</button>` : ""}<button data-t="announce">Announcements</button></div><div id="sbody"></div></div>`.s;
    const setTab = async (t) => {
      tab = t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === t));
      const body = $("#sbody");
      try {
        if (t === "site") await settingsForm(body, ["seo"], { preview: false });
        if (t === "announce") {
          await settingsForm(body, can("design.manage") ? ["design"] : [], {});
          body.insertAdjacentHTML("afterbegin", html`<div class="card-body"><div class="alert info">The announcement bar appears at the top of every page. Offers can also show their own announcement — set it in Offers & coupons.</div></div>`.s);
        }
        if (t === "products") await productSeo(body);
      } catch (e) { fail(e); }
    };
    $$("[data-t]").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));
    $("#indexNow").onclick = async (e) => { e.target.disabled = true; try { const r = await api("POST", "/admin/seo/indexnow"); toast(`${r.submitted} pages sent to search engines`); } catch (err) { fail(err); } finally { e.target.disabled = false; } };
    setTab(tab);

    async function productSeo(body) {
      const d = await GET("/admin/products?per_page=500&sort=name");
      body.innerHTML = html`<div class="toolbar"><span class="grow muted">Edit search titles, descriptions, keywords and URL slugs. Empty fields fall back to the product name and description.</span><button class="btn" id="saveSeo">Save changes</button></div>
        <div class="table-wrap"><table class="t"><thead><tr><th>Product</th><th>SEO title</th><th>Meta description</th><th>Keywords</th><th>URL slug</th></tr></thead><tbody>
        ${d.items.map((p) => html`<tr data-id="${p.id}"><td style="min-width:180px"><b>${p.name}</b><br><span class="small muted">${p.sku}</span></td>
          <td><input data-k="seo_title" maxlength="160" value="${p.seo_title || ""}" placeholder="${p.name}" style="min-width:200px"></td>
          <td><textarea data-k="meta_description" maxlength="320" rows="2" style="min-width:260px;min-height:0">${p.meta_description || ""}</textarea></td>
          <td><input data-k="seo_keywords" maxlength="320" value="${p.seo_keywords || ""}" style="min-width:160px"></td>
          <td><input data-k="slug" maxlength="200" value="${p.slug}" style="min-width:160px"></td></tr>`)}</tbody></table></div>`.s;
      body.querySelector("tbody").addEventListener("input", (e) => (e.target.closest("tr").dataset.dirty = "1"));
      $("#saveSeo").onclick = async () => {
        const rows = $$("tr[data-dirty]", body).map((tr) => ({ id: Number(tr.dataset.id), ...Object.fromEntries($$("[data-k]", tr).map((i) => [i.dataset.k, i.value])) }));
        if (!rows.length) return toast("Nothing changed.", "info");
        try { const r = await api("POST", "/admin/products/bulk-edit", { rows }); const bad = r.results.filter((x) => !x.ok); bad.length ? toast(bad[0].error, "err") : toast(`SEO updated for ${rows.length} product(s)`); productSeo(body); } catch (e) { fail(e); }
      };
    }
  }, { perm: "seo.manage", nav: { label: "SEO & marketing", icon: "📣", group: "Website" } });
})();
