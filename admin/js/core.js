/* Sova Mart Admin — core: API client, router, layout, auth screens and shared UI helpers. */
(function () {
  "use strict";

  /* ---------------- HTML templating with automatic escaping ---------------- */
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };
  const esc = (v) => (v === null || v === undefined ? "" : String(v).replace(/[&<>"'`]/g, (c) => ESC[c]));
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const raw = (s) => new Raw(s);
  const part = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join("") : v === false || v === null || v === undefined ? "" : esc(v));
  /** html`...${value}...` escapes every value unless it is raw() or another html`` result. */
  const html = (strings, ...vals) => raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? part(vals[i]) : ""), ""));

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------------- formatting ---------------- */
  const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
  const fmt = {
    money: (n) => (n === null || n === undefined || n === "" ? "—" : "₹" + inr.format(Number(n))),
    num: (n) => (n === null || n === undefined ? "—" : inr.format(Number(n))),
    pct: (n) => (n === null || n === undefined ? "—" : Number(n).toFixed(1) + "%"),
    date: (d) => (d ? new Date(String(d).replace(" ", "T")).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"),
    dt: (d) => (d ? new Date(String(d).replace(" ", "T")).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"),
    ago: (d) => {
      if (!d) return "—";
      const s = (Date.now() - new Date(String(d).replace(" ", "T")).getTime()) / 1000;
      if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago";
      if (s < 86400 * 7) return Math.floor(s / 86400) + " d ago"; return fmt.date(d);
    },
    bytes: (b) => (b > 1e9 ? (b / 1e9).toFixed(1) + " GB" : b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : b > 1e3 ? Math.round(b / 1e3) + " KB" : (b || 0) + " B"),
    today: () => new Date().toISOString().slice(0, 10),
    daysAgo: (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10),
    monthStart: () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1, 12).toISOString().slice(0, 10); },
    localInput: (d) => (d ? String(d).replace(" ", "T").slice(0, 16) : ""),
  };

  const STATUS = {
    new: ["New order", "info"], confirmed: ["Confirmed", "info"], processing: ["Processing", "warn"], packed: ["Packed", "warn"],
    shipped: ["Shipped", "gold"], delivered: ["Delivered", "ok"], cancelled: ["Cancelled", "bad"], returned: ["Returned", "bad"],
    published: ["Published", "ok"], draft: ["Draft", ""], unpublished: ["Unpublished", "warn"], scheduled: ["Scheduled", "info"],
    pending: ["Pending", "warn"], paid: ["Paid", "ok"], failed: ["Failed", "bad"], refunded: ["Refunded", "bad"], partially_refunded: ["Part refunded", "warn"],
    success: ["Success", "ok"], active: ["Active", "ok"], blocked: ["Blocked", "bad"], disabled: ["Disabled", "bad"], live: ["Live", "ok"],
    inactive: ["Inactive", ""], expired: ["Expired", "bad"], applied: ["Applied", "ok"], ok: ["In stock", "ok"], low: ["Low stock", "warn"], out: ["Out of stock", "bad"],
  };
  const badge = (s, label) => { const [l, c] = STATUS[s] || [s, ""]; return html`<span class="badge dotted ${c}">${label || l}</span>`; };

  /* ---------------- API client ---------------- */
  const state = { me: null, csrf: "", perms: new Set(), settings: null, unread: 0 };
  class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data || {}; } }

  async function api(method, path, body, opts = {}) {
    const init = { method, credentials: "same-origin", headers: { Accept: "application/json" } };
    if (method !== "GET") init.headers["X-CSRF-Token"] = state.csrf;
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    let res;
    try { res = await fetch("../api" + path, init); } catch (e) { throw new ApiError("Network error — check your internet connection.", 0); }
    if (opts.raw) return res;
    let data = null;
    const ct = res.headers.get("Content-Type") || "";
    if (ct.includes("json")) data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = (data && data.error) || `Request failed (${res.status})`;
      if (res.status === 401 && !opts.noAuthRedirect) { state.me = null; renderLogin(); }
      if (res.status === 403 && data && data.must_change_password) { renderForcePassword(); }
      if (res.status === 403 && data && data.two_factor_setup) { renderForce2fa(); }
      if (res.status === 419) toast("Your session expired. Please refresh.", "err");
      throw new ApiError(msg, res.status, data);
    }
    return data;
  }
  const GET = (p, o) => api("GET", p, undefined, o);
  const qs = (o) => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => { if (v !== "" && v !== null && v !== undefined) p.set(k, v); }); const s = p.toString(); return s ? "?" + s : ""; };
  const can = (p) => state.perms.has(p);

  /* ---------------- toasts, modals, confirm ---------------- */
  function toast(msg, type = "ok") {
    const el = document.createElement("div");
    el.className = "toast " + type;
    el.innerHTML = html`<span>${type === "err" ? "⚠️" : type === "ok" ? "✅" : "ℹ️"}</span><div>${msg}</div>`;
    $("#toasts").appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = "opacity .3s"; setTimeout(() => el.remove(), 300); }, type === "err" ? 6000 : 3200);
  }
  const fail = (e) => { toast(e.message || String(e), "err"); if (e.data && e.data.errors) markErrors(e.data.errors); };

  function markErrors(errors, root = document) {
    Object.entries(errors).forEach(([k, msg]) => {
      const inp = root.querySelector(`[name="${CSS.escape(k)}"]`);
      if (!inp) return;
      inp.classList.add("invalid");
      const lab = inp.closest("label.f");
      if (lab && !lab.querySelector(".err")) lab.insertAdjacentHTML("beforeend", html`<span class="err">${msg}</span>`.s);
      inp.addEventListener("input", () => { inp.classList.remove("invalid"); const e = lab && lab.querySelector(".err"); if (e) e.remove(); }, { once: true });
    });
  }

  /**
   * modal({title, body, size, actions:[{label, cls, onClick(close, root) → false keeps open}], onOpen(root)})
   * Returns a promise that resolves with the value passed to close().
   */
  function modal({ title, body, size = "", actions = [{ label: "Close", cls: "ghost" }], onOpen, dismissable = true }) {
    return new Promise((resolve) => {
      const root = document.createElement("div");
      root.className = "overlay";
      root.innerHTML = html`<div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${title}">
        <div class="modal-head"><h2>${title}</h2>${dismissable ? html`<button class="x" data-x aria-label="Close">×</button>` : ""}</div>
        <div class="modal-body">${body}</div>
        ${actions.length ? html`<div class="modal-foot">${actions.map((a, i) => html`<button class="btn ${a.cls || ""}" data-a="${i}">${a.label}</button>`)}</div>` : ""}
      </div>`.s;
      $("#modalRoot").appendChild(root);
      const prevFocus = document.activeElement;
      const close = (v) => { root.remove(); document.removeEventListener("keydown", onKey); if (prevFocus && prevFocus.focus) prevFocus.focus(); resolve(v); };
      const onKey = (e) => { if (e.key === "Escape" && dismissable) close(undefined); };
      document.addEventListener("keydown", onKey);
      root.addEventListener("mousedown", (e) => { if (e.target === root && dismissable) close(undefined); });
      root.addEventListener("click", async (e) => {
        if (e.target.closest("[data-x]")) return close(undefined);
        const b = e.target.closest("[data-a]");
        if (!b) return;
        const a = actions[Number(b.dataset.a)];
        if (!a.onClick) return close(a.value);
        b.disabled = true;
        try { const r = await a.onClick(close, root); if (r !== false && document.body.contains(root)) close(r); }
        catch (err) { fail(err); }
        finally { b.disabled = false; }
      });
      if (onOpen) onOpen(root, close);
      const first = root.querySelector("input:not([type=hidden]), select, textarea");
      if (first) setTimeout(() => first.focus(), 30);
    });
  }

  function confirmBox(message, { title = "Are you sure?", ok = "Confirm", danger = false, typeToConfirm = "" } = {}) {
    return modal({
      title, body: html`<p>${message}</p>${typeToConfirm ? html`<label class="f">Type <b>${typeToConfirm}</b> to confirm<input data-confirm autocomplete="off"></label>` : ""}`,
      actions: [{ label: "Cancel", cls: "ghost", value: false },
        { label: ok, cls: danger ? "danger" : "", onClick: (close, root) => { if (typeToConfirm && $("[data-confirm]", root).value.trim() !== typeToConfirm) { toast(`Type ${typeToConfirm} to confirm.`, "err"); return false; } close(true); } }],
    });
  }

  function passwordBox(message, title = "Confirm with your password") {
    return modal({
      title, body: html`<p>${message}</p><label class="f">Your password<input type="password" data-pw autocomplete="current-password"></label>`,
      actions: [{ label: "Cancel", cls: "ghost", value: null }, { label: "Confirm", cls: "danger", onClick: (close, root) => close($("[data-pw]", root).value) }],
    });
  }

  /** Read a form's named fields into an object (checkboxes → booleans, number inputs → numbers). */
  function formData(root) {
    const out = {};
    $$("[name]", root).forEach((el) => {
      if (el.disabled || el.dataset.skip !== undefined) return;
      if (el.type === "checkbox") out[el.name] = el.checked;
      else if (el.type === "radio") { if (el.checked) out[el.name] = el.value; }
      else if (el.type === "number") out[el.name] = el.value === "" ? null : Number(el.value);
      else out[el.name] = el.value;
    });
    return out;
  }

  /* ---------------- file helpers & exports ---------------- */
  function download(name, content, type) {
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const csvCell = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""') + '"' : s; };
  /** columns: [{key,label}] or string keys. */
  function exportRows(format, name, columns, rows, meta = {}) {
    const cols = columns.map((c) => (typeof c === "string" ? { key: c, label: c } : c));
    const matrix = rows.map((r) => cols.map((c) => (r[c.key] === null || r[c.key] === undefined ? "" : r[c.key])));
    const stamp = fmt.today();
    if (format === "csv") {
      const csv = "﻿" + [cols.map((c) => csvCell(c.label)).join(","), ...matrix.map((r) => r.map(csvCell).join(","))].join("\r\n");
      return download(`${name}-${stamp}.csv`, csv, "text/csv;charset=utf-8");
    }
    if (format === "xlsx") {
      if (!window.XLSX) return toast("Excel library is still loading, try again in a moment.", "err");
      const ws = XLSX.utils.aoa_to_sheet([cols.map((c) => c.label), ...matrix.map((r) => r.map((v, i) => (cols[i].type === "money" || cols[i].type === "number" || cols[i].type === "percent") && v !== "" ? Number(v) : v))]);
      ws["!cols"] = cols.map((c) => ({ wch: Math.min(40, Math.max(10, c.label.length + 2)) }));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
      return XLSX.writeFile(wb, `${name}-${stamp}.xlsx`);
    }
    if (format === "pdf") {
      if (!window.jspdf) return toast("PDF library is still loading, try again in a moment.", "err");
      const doc = new jspdf.jsPDF({ orientation: cols.length > 6 ? "landscape" : "portrait", unit: "pt", format: "a4" });
      doc.setFontSize(15); doc.text(meta.title || name, 40, 40);
      doc.setFontSize(9); doc.setTextColor(110); doc.text(`${state.settings ? "Sova Mart" : ""}  ·  ${meta.subtitle || ""}  ·  Generated ${new Date().toLocaleString("en-IN")}`, 40, 56);
      const fmtCell = (v, c) => (v === "" ? "" : c.type === "money" ? "Rs " + inr.format(Number(v)) : c.type === "percent" ? v + "%" : String(v));
      const body = matrix.map((r) => r.map((v, i) => fmtCell(v, cols[i])));
      if (meta.totals) body.push(cols.map((c, i) => (i === 0 ? "Total" : meta.totals[c.key] !== undefined ? fmtCell(meta.totals[c.key], c) : "")));
      doc.autoTable({ head: [cols.map((c) => c.label)], body, startY: 70, styles: { fontSize: 8, cellPadding: 4 }, headStyles: { fillColor: [31, 79, 209] },
        alternateRowStyles: { fillColor: [245, 247, 251] }, columnStyles: Object.fromEntries(cols.map((c, i) => [i, { halign: ["money", "number", "percent"].includes(c.type) ? "right" : "left" }])),
        didParseCell: (d) => { if (meta.totals && d.row.index === body.length - 1 && d.section === "body") d.cell.styles.fontStyle = "bold"; } });
      return doc.save(`${name}-${stamp}.pdf`);
    }
  }
  const exportMenu = (id) => html`<div class="row" style="gap:6px"><button class="btn ghost sm" data-export="xlsx" data-for="${id}">⬇ Excel</button><button class="btn ghost sm" data-export="csv" data-for="${id}">CSV</button><button class="btn ghost sm" data-export="pdf" data-for="${id}">PDF</button></div>`;

  /** Parse an uploaded CSV/XLSX file into an array of objects (first row = headers). */
  function readSheet(file) {
    return new Promise((resolve, reject) => {
      if (!window.XLSX) return reject(new Error("Spreadsheet library is still loading, try again in a moment."));
      const r = new FileReader();
      r.onload = () => {
        try {
          const wb = XLSX.read(new Uint8Array(r.result), { type: "array" });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
          resolve(rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase().replace(/\s+/g, "_"), v]))));
        } catch (e) { reject(new Error("Could not read this file. Use .xlsx or .csv.")); }
      };
      r.onerror = () => reject(new Error("Could not read the file."));
      r.readAsArrayBuffer(file);
    });
  }

  function pickFiles({ multiple = true, accept = "image/*" } = {}) {
    return new Promise((resolve) => {
      const i = document.createElement("input");
      i.type = "file"; i.multiple = multiple; i.accept = accept;
      i.onchange = () => resolve(Array.from(i.files || []));
      i.click();
    });
  }

  /** Make a drop zone element accept files; calls onFiles(File[]). */
  function dropzone(el, onFiles, accept = "image/*,video/mp4,video/webm") {
    el.addEventListener("click", async () => { const f = await pickFiles({ accept }); if (f.length) onFiles(f); });
    ["dragenter", "dragover"].forEach((ev) => el.addEventListener(ev, (e) => { e.preventDefault(); el.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => el.addEventListener(ev, (e) => { e.preventDefault(); el.classList.remove("over"); }));
    el.addEventListener("drop", (e) => { const f = Array.from(e.dataTransfer.files || []); if (f.length) onFiles(f); });
  }

  /** Make children of a container drag-sortable. onDrop(orderedIds). */
  function sortable(container, itemSel, onDrop) {
    let dragEl = null;
    $$(itemSel, container).forEach((el) => {
      el.draggable = true;
      el.addEventListener("dragstart", (e) => { dragEl = el; el.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; });
      el.addEventListener("dragend", () => { el.classList.remove("dragging"); $$(".over", container).forEach((x) => x.classList.remove("over")); });
      el.addEventListener("dragover", (e) => { e.preventDefault(); if (el !== dragEl) el.classList.add("over"); });
      el.addEventListener("dragleave", () => el.classList.remove("over"));
      el.addEventListener("drop", (e) => {
        e.preventDefault(); el.classList.remove("over");
        if (!dragEl || dragEl === el) return;
        const items = $$(itemSel, container);
        if (items.indexOf(dragEl) < items.indexOf(el)) el.after(dragEl); else el.before(dragEl);
        onDrop($$(itemSel, container).map((x) => x.dataset.id));
      });
    });
  }

  /** Upload files with FormData; returns server response. */
  async function upload(path, files, extra = {}, field = "files[]") {
    const fd = new FormData();
    files.forEach((f) => fd.append(field, f));
    Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
    return api("POST", path, fd);
  }

  /** Media library picker modal → resolves to array of media rows. */
  async function pickMedia({ multiple = false, folder = "" } = {}) {
    let selected = new Map();
    let curFolder = folder;
    return modal({
      title: "Choose from media library", size: "xwide",
      body: html`<div class="row" style="margin-bottom:12px"><select data-folder style="width:auto"></select><input type="search" data-q placeholder="Search files…" style="max-width:260px">
        <button class="btn ghost sm" data-upload>⬆ Upload new</button><span class="muted small" data-count></span></div><div data-grid class="media-grid"><div class="loading"><div class="spinner"></div></div></div>`,
      actions: [{ label: "Cancel", cls: "ghost", value: null }, { label: multiple ? "Use selected" : "Use image", onClick: (close) => { if (!selected.size) { toast("Select an image first.", "err"); return false; } close([...selected.values()]); } }],
      onOpen: async (root) => {
        const load = async () => {
          const data = await GET("/admin/media" + qs({ folder: curFolder, q: $("[data-q]", root).value, type: "image", per_page: 120 }));
          $("[data-folder]", root).innerHTML = html`<option value="">All folders</option>${data.folders.map((f) => html`<option value="${f.name}" ${f.name === curFolder ? raw("selected") : ""}>${f.name} (${f.count})</option>`)}`.s;
          $("[data-grid]", root).innerHTML = data.items.length ? data.items.map((m) => html`<div class="mitem ${selected.has(String(m.id)) ? "sel" : ""}" data-id="${m.id}"><div class="mimg"><img src="../${m.thumb_path || m.path}" alt="" loading="lazy"></div><div class="mcap">${m.original_name}</div></div>`).join("") : html`<div class="empty"><div class="big">🖼️</div>No images yet. Upload some.</div>`.s;
          $$(".mitem", root).forEach((el) => el.addEventListener("click", () => {
            const m = data.items.find((x) => String(x.id) === el.dataset.id);
            if (!multiple) { selected.clear(); $$(".mitem.sel", root).forEach((x) => x.classList.remove("sel")); }
            if (selected.has(el.dataset.id)) { selected.delete(el.dataset.id); el.classList.remove("sel"); } else { selected.set(el.dataset.id, m); el.classList.add("sel"); }
            $("[data-count]", root).textContent = selected.size ? selected.size + " selected" : "";
          }));
        };
        $("[data-folder]", root).addEventListener("change", (e) => { curFolder = e.target.value; load().catch(fail); });
        $("[data-q]", root).addEventListener("input", debounce(() => load().catch(fail), 300));
        $("[data-upload]", root).addEventListener("click", async () => {
          const files = await pickFiles({ multiple: true });
          if (!files.length) return;
          try { await upload("/admin/media", files, { folder: curFolder || folder || "general" }); toast("Uploaded"); load(); } catch (e) { fail(e); }
        });
        load().catch(fail);
      },
    });
  }

  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  /** Pagination bar. */
  function pager(total, page, per, onGo) {
    const pages = Math.max(1, Math.ceil(total / per));
    const el = document.createElement("div");
    el.className = "pager";
    el.innerHTML = html`<span>${fmt.num(total)} result${total === 1 ? "" : "s"}${pages > 1 ? ` · page ${page} of ${pages}` : ""}</span>
      <div class="row" style="gap:6px"><button class="btn ghost sm" data-p="${page - 1}" ${page <= 1 ? raw("disabled") : ""}>← Prev</button>
      <button class="btn ghost sm" data-p="${page + 1}" ${page >= pages ? raw("disabled") : ""}>Next →</button></div>`.s;
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b && !b.disabled) onGo(Number(b.dataset.p)); });
    return el;
  }

  /* ---------------- router & layout ---------------- */
  const routes = [];
  const nav = [];
  /** route('#/products/:id', handler(params, el), {nav:{label, icon, group, perm}}) */
  function route(pattern, handler, opts = {}) {
    const keys = [];
    const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
    routes.push({ re, keys, handler, perm: opts.perm });
    if (opts.nav) nav.push({ href: pattern, ...opts.nav, perm: opts.perm });
  }

  const ICON = (s) => raw(`<span class="ico" aria-hidden="true">${s}</span>`);
  const NAV_GROUPS = ["Overview", "Catalog", "Sales", "Website", "Insights", "Administration"];

  function renderShell() {
    const u = state.me.user;
    const groups = NAV_GROUPS.map((g) => {
      const items = nav.filter((n) => n.group === g && (!n.perm || can(n.perm)));
      if (!items.length) return "";
      return html`<div class="nav-group">${g}</div>${items.map((n) => html`<a href="${n.href}" data-nav="${n.href}">${ICON(n.icon)}<span>${n.label}</span>${n.badge ? html`<span class="count" data-badge="${n.badge}" hidden></span>` : ""}</a>`)}`;
    });
    $("#app").innerHTML = html`<div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand"><div class="brand-mark">S</div><div>Sova Mart<small>Control Centre</small></div></div>
        <nav class="nav">${groups}</nav>
        <div class="sidebar-foot"><a href="../" target="_blank" rel="noopener">↗ View live website</a><div class="faint" style="margin-top:4px">v${state.me.version}</div></div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu">☰</button>
          <div class="gsearch"><span class="si">🔍</span><input id="gsearch" type="search" placeholder="Search products, orders, customers, pages…" autocomplete="off" aria-label="Global search"><kbd>/</kbd><div class="dropdown" id="gresults" hidden></div></div>
          <div class="top-actions">
            <div style="position:relative"><button class="btn gold sm" id="quickBtn">＋ <span class="hide-sm">Quick add</span></button><div class="pop" id="quickPop" hidden style="width:240px"><div class="menu">
              ${can("products.edit") ? html`<a href="#/products/new">📦 Add product</a>` : ""}
              ${can("inventory.manage") ? html`<a href="#/inventory?entry=purchase">📥 Purchase entry</a>` : ""}
              ${can("orders.view") ? html`<a href="#/orders?status=new">🧾 New orders</a>` : ""}
              ${can("offers.manage") ? html`<a href="#/offers?new=coupon">🏷️ Create coupon</a><a href="#/offers?new=offer">🔥 Create offer</a>` : ""}
              ${can("design.manage") ? html`<a href="#/banners">🖼️ Change banners</a>` : ""}
              ${can("media.manage") ? html`<a href="#/media">⬆ Upload images</a>` : ""}
            </div></div></div>
            <button class="icon-btn" id="themeBtn" aria-label="Toggle dark mode" title="Dark / light mode">🌓</button>
            <div style="position:relative"><button class="icon-btn" id="bellBtn" aria-label="Notifications">🔔<span class="dot" id="bellDot" hidden></span></button><div class="pop" id="bellPop" hidden></div></div>
            <div style="position:relative"><button class="profile-btn" id="profileBtn"><span class="avatar">${(u.name || "?").slice(0, 1).toUpperCase()}</span><span><div class="pn">${u.name}</div><div class="pr">${u.role}</div></span></button>
              <div class="pop" id="profilePop" hidden style="width:240px"><div class="menu">
                <a href="#/profile">👤 My profile & security</a>
                <a href="../" target="_blank" rel="noopener">🌐 View website</a>
                <button id="logoutBtn">↩ Sign out</button></div></div></div>
          </div>
        </header>
        <main class="content" id="view"></main>
      </div>
    </div>`.s;

    const sb = $("#sidebar");
    $("#menuBtn").onclick = () => { sb.classList.toggle("open"); if (sb.classList.contains("open")) { const s = document.createElement("div"); s.className = "scrim"; s.onclick = () => { sb.classList.remove("open"); s.remove(); }; document.body.appendChild(s); } };
    sb.addEventListener("click", (e) => { if (e.target.closest("a") && window.innerWidth < 900) { sb.classList.remove("open"); $$(".scrim").forEach((s) => s.remove()); } });
    $("#themeBtn").onclick = () => {
      const cur = document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("sm_admin_theme", next); } catch (e) { /* ignore */ }
      document.dispatchEvent(new Event("themechange"));
    };
    const pops = [["#quickBtn", "#quickPop"], ["#bellBtn", "#bellPop"], ["#profileBtn", "#profilePop"]];
    pops.forEach(([b, p]) => $(b).addEventListener("click", (e) => {
      e.stopPropagation();
      const open = $(p).hidden;
      pops.forEach(([, q]) => ($(q).hidden = true));
      $(p).hidden = !open;
      if (p === "#bellPop" && open) loadNotifications(true);
    }));
    document.addEventListener("click", (e) => { if (!e.target.closest(".pop")) pops.forEach(([, q]) => { const el = $(q); if (el) el.hidden = true; }); if (!e.target.closest(".gsearch")) { const g = $("#gresults"); if (g) g.hidden = true; } });
    $("#quickPop").addEventListener("click", () => ($("#quickPop").hidden = true));
    $("#profilePop").addEventListener("click", (e) => { if (e.target.closest("a")) $("#profilePop").hidden = true; });
    $("#logoutBtn").onclick = async () => { await api("POST", "/auth/logout").catch(() => {}); state.me = null; renderLogin(); };
    setupSearch();
    loadNotifications(false);
    clearInterval(state.poll);
    state.poll = setInterval(() => loadNotifications(false), 60000);
  }

  function setupSearch() {
    const input = $("#gsearch"), box = $("#gresults");
    let hl = -1;
    const run = debounce(async () => {
      const q = input.value.trim();
      if (q.length < 2) { box.hidden = true; return; }
      try {
        const res = await GET("/admin/search" + qs({ q }));
        hl = -1;
        box.innerHTML = res.length ? res.map((r) => html`<a href="${r.link}"><span class="tag">${r.type}</span><span><b>${r.title}</b><br><span class="small muted">${r.sub}</span></span></a>`).join("") : html`<div class="empty small">No results for “${q}”.</div>`.s;
        box.hidden = false;
      } catch (e) { /* ignore */ }
    }, 220);
    input.addEventListener("input", run);
    input.addEventListener("keydown", (e) => {
      const links = $$("a", box);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); hl = Math.max(0, Math.min(links.length - 1, hl + (e.key === "ArrowDown" ? 1 : -1))); links.forEach((l, i) => l.classList.toggle("hl", i === hl)); }
      if (e.key === "Enter" && links[hl >= 0 ? hl : 0]) { location.hash = links[hl >= 0 ? hl : 0].getAttribute("href"); box.hidden = true; input.blur(); }
      if (e.key === "Escape") { box.hidden = true; input.blur(); }
    });
    box.addEventListener("click", () => { box.hidden = true; input.value = ""; });
    document.addEventListener("keydown", (e) => { if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); } });
  }

  const NOTIF_ICON = { order: "🧾", stock: "📦", security: "🛡️", error: "⚠️", backup: "💾", refund: "↩️" };
  async function loadNotifications(render) {
    try {
      const d = await GET("/admin/notifications", { noAuthRedirect: true });
      state.unread = d.unread;
      const dot = $("#bellDot");
      if (dot) { dot.hidden = !d.unread; dot.textContent = d.unread > 99 ? "99+" : d.unread; }
      const nb = $('[data-badge="orders"]');
      if (nb && can("orders.view")) { const n = d.items.filter((x) => x.type === "order" && !x.is_read).length; nb.hidden = !n; nb.textContent = n; }
      if (!render) return;
      $("#bellPop").innerHTML = html`<div class="pop-head"><b>Notifications</b>${d.unread ? html`<button class="linkbtn small" id="readAll">Mark all read</button>` : ""}</div>
        <div class="pop-body">${d.items.length ? d.items.map((n) => html`<a class="notif ${n.is_read ? "" : "unread"}" href="${n.link || "#/"}" data-nid="${n.id}"><span class="ni">${NOTIF_ICON[n.type] || "🔔"}</span><span><b>${n.title}</b><br><span class="small muted">${n.body || ""}</span><br><span class="small faint">${fmt.ago(n.created_at)}</span></span></a>`) : html`<div class="empty small">You're all caught up.</div>`}</div>`.s;
      const ra = $("#readAll");
      if (ra) ra.onclick = async (e) => { e.stopPropagation(); await api("POST", "/admin/notifications/read", {}); loadNotifications(true); };
      $$("[data-nid]", $("#bellPop")).forEach((a) => a.addEventListener("click", () => { api("POST", "/admin/notifications/read", { id: Number(a.dataset.nid) }).catch(() => {}); $("#bellPop").hidden = true; }));
    } catch (e) { /* ignore */ }
  }

  let navToken = 0;
  async function dispatch() {
    if (!state.me) return;
    const full = location.hash.replace(/^#/, "") || "/";
    const [path, query] = full.split("?");
    const params = Object.fromEntries(new URLSearchParams(query || ""));
    const hashPath = "#" + path;
    for (const r of routes) {
      const m = hashPath.match(r.re);
      if (!m) continue;
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      $$("[data-nav]").forEach((a) => {
        const href = a.dataset.nav;
        a.classList.toggle("active", href === "#/" ? hashPath === "#/" : hashPath === href || hashPath.startsWith(href + "/"));
      });
      const view = $("#view");
      if (r.perm && !can(r.perm)) { view.innerHTML = html`<div class="card empty"><div class="big">🔒</div><h2>No access</h2><p>Your role doesn't include this section. Ask a Super Admin for access.</p></div>`.s; return; }
      const token = ++navToken;
      view.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
      window.scrollTo(0, 0);
      try {
        await r.handler(params, view, () => token !== navToken);
      } catch (e) {
        if (token !== navToken) return;
        if (e.status === 401 || (e.data && (e.data.must_change_password || e.data.two_factor_setup))) return;
        view.innerHTML = html`<div class="card empty"><div class="big">⚠️</div><h2>Couldn't load this page</h2><p>${e.message}</p><button class="btn" onclick="location.reload()">Try again</button></div>`.s;
      }
      return;
    }
    $("#view").innerHTML = html`<div class="card empty"><div class="big">🧭</div><h2>Page not found</h2><a href="#/">Go to dashboard</a></div>`.s;
  }

  /* ---------------- auth screens ---------------- */
  function authLayout(formHtml) {
    $("#app").innerHTML = html`<div class="auth">
      <div class="auth-art">
        <div class="brand" style="border:0;padding:0"><div class="brand-mark">S</div><div>Sova Mart<small>Control Centre</small></div></div>
        <div><h1>One login. One dashboard. Complete control.</h1><p>Manage products, prices, stock, orders, customers, offers and every part of the Sova Mart website — changes go live instantly.</p>
          <ul><li>Secure sign-in with two-factor codes</li><li>Role-based access for your team</li><li>Every change recorded in the audit log</li></ul></div>
        <div class="small" style="color:#8f9cc4">© ${new Date().getFullYear()} Sova Mart · Dhupguri, West Bengal</div>
      </div>
      <div class="auth-form">${formHtml}</div></div>`.s;
  }

  function renderLogin(needCode = false, email = "") {
    clearInterval(state.poll);
    authLayout(html`<form id="loginForm" autocomplete="on">
      <div><h1>Sign in</h1><p class="muted">Sova Mart administration</p></div>
      <div id="loginMsg"></div>
      <label class="f">Email<input name="email" type="email" required autocomplete="username" value="${email}"></label>
      <label class="f">Password<input name="password" type="password" required autocomplete="current-password"></label>
      <label class="f" ${needCode ? "" : raw("hidden")} id="codeWrap"><span id="codeLabel">6-digit code from your authenticator app</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="24"><button class="linkbtn" type="button" id="useRecovery" style="justify-self:start;padding:8px 0">Lost your phone? Use your recovery code</button></label>
      <button class="btn" type="submit" style="padding:11px">Sign in</button>
      <p class="small muted">Forgot your password? Ask a Super Admin to reset it from Admin users.</p>
    </form>`);
    const f = $("#loginForm");
    $("#useRecovery").onclick = (e) => { e.target.hidden = true; $("#codeLabel").textContent = "Recovery code"; const c = $("[name=code]", f); c.inputMode = "text"; c.autocomplete = "off"; c.value = ""; c.focus(); };
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = formData(f);
      const btn = $("button[type=submit]", f);
      btn.disabled = true; btn.textContent = "Signing in…";
      try {
        const r = await api("POST", "/auth/login", { email: d.email, password: d.password, code: d.code || undefined }, { noAuthRedirect: true });
        if (r.two_factor_required) { $("#codeWrap").hidden = false; $("[name=code]", f).focus(); $("#loginMsg").innerHTML = html`<div class="alert info">Enter the 6-digit code from your authenticator app.</div>`.s; return; }
        await boot();
      } catch (err) {
        $("#loginMsg").innerHTML = html`<div class="alert err">${err.message}</div>`.s;
      } finally { btn.disabled = false; btn.textContent = "Sign in"; }
    });
  }

  function renderForcePassword() {
    authLayout(html`<form id="pwForm">
      <div><h1>Set a new password</h1><p class="muted">For security, choose your own password before continuing.</p></div>
      <div id="pwMsg"></div>
      <label class="f">Current (temporary) password<input name="current" type="password" required autocomplete="current-password"></label>
      <label class="f">New password<input name="password" type="password" required autocomplete="new-password" minlength="10"><span class="hint">At least 10 characters with upper-case, lower-case letters and a number.</span></label>
      <label class="f">Repeat new password<input name="password2" type="password" required autocomplete="new-password"></label>
      <button class="btn" type="submit" style="padding:11px">Save and continue</button>
      <button class="linkbtn" type="button" id="pwLogout">Sign out</button>
    </form>`);
    $("#pwLogout").onclick = async () => { await api("POST", "/auth/logout").catch(() => {}); renderLogin(); };
    $("#pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      if (d.password !== d.password2) { $("#pwMsg").innerHTML = html`<div class="alert err">The new passwords don't match.</div>`.s; return; }
      try { await api("POST", "/auth/password", { current: d.current, password: d.password }); toast("Password updated"); await boot(); }
      catch (err) { $("#pwMsg").innerHTML = html`<div class="alert err">${err.message}</div>`.s; }
    });
  }

  /** Two-factor setup inside `box`: QR code, first code, recovery code, then done(). */
  async function setup2fa(box, password, done) {
    const s = await api("POST", "/auth/2fa/setup", { password });
    box.innerHTML = html`<ol><li>Open your authenticator app and scan this QR code, or enter the key. If the app is on this phone, press the button.</li><li>Enter the 6-digit code it shows.</li></ol><div id="qr" style="background:#fff;padding:10px;display:inline-block;border-radius:8px"></div>
      <p class="small">Key: <span class="mono">${s.secret.match(/.{1,4}/g).join(" ")}</span></p><p><a class="btn ghost" id="tfaApp" href="${s.otpauth}">Open in my authenticator app</a></p><form id="tfaForm" class="row"><input name="code" aria-label="6-digit code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" style="max-width:140px"><button class="btn">Verify & turn on</button></form>`.s;
    if (window.QRCode) new QRCode($("#qr"), { text: s.otpauth, width: 180, height: 180 }); else $("#qr").textContent = "Enter the key manually.";
    $("#tfaForm").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await api("POST", "/auth/2fa/enable", { ...formData(e.target), secret: s.secret, password });
        box.innerHTML = html`<div class="alert info">Two-factor sign-in is on.</div><p><b>Your recovery code</b></p><p class="mono" id="recCode" style="font-size:20px;letter-spacing:.04em;overflow-wrap:anywhere">${r.recovery_code}</p>
          <p>If you lose your phone, this code lets you sign in once. Write it on paper and keep it safe. It is not shown again.</p><button class="btn" id="recDone">I have written it down</button>`.s;
        $("#recDone").onclick = done;
      } catch (err) { fail(err); }
    };
  }

  function renderForce2fa() {
    if ($("#need2fa")) return;
    clearInterval(state.poll);
    authLayout(html`<div id="need2fa" class="stack"><div><h1>Set up two-factor sign-in</h1><p class="muted">A Super Admin needs a code from a phone app as well as the password. Install Google Authenticator, Microsoft Authenticator or Authy first.</p></div>
      <div id="tfaBox"><form id="tfaStart" class="stack"><label class="f">Your password<input name="password" type="password" required autocomplete="current-password"></label><button class="btn" type="submit" style="padding:11px">Continue</button></form></div>
      <button class="linkbtn" type="button" id="tfaLogout">Sign out</button></div>`);
    $("#tfaLogout").onclick = async () => { await api("POST", "/auth/logout").catch(() => {}); renderLogin(); };
    $("#tfaStart").onsubmit = async (e) => { e.preventDefault(); try { await setup2fa($("#tfaBox"), formData(e.target).password, boot); } catch (err) { fail(err); } };
  }

  async function boot() {
    try {
      state.me = await GET("/auth/me", { noAuthRedirect: true });
    } catch (e) {
      if (e.status === 401) return renderLogin();
      $("#app").innerHTML = html`<div class="boot"><div class="big">⚠️</div><h2>Can't reach the server</h2><p>${e.message}</p><button class="btn" onclick="location.reload()">Retry</button></div>`.s;
      return;
    }
    state.csrf = state.me.csrf;
    state.perms = new Set(state.me.permissions);
    if (state.me.user.must_change_password) return renderForcePassword();
    if (state.me.user.two_factor_setup) return renderForce2fa();
    renderShell();
    dispatch();
  }

  window.addEventListener("hashchange", dispatch);
  window.addEventListener("error", (e) => {
    if (!e.message || /ResizeObserver|Script error/.test(e.message)) return;
    fetch("../api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: e.message.slice(0, 480), source: (e.filename || "").slice(-250), line: e.lineno || 0, page: "admin " + location.hash }) }).catch(() => {});
  });

  /* Delegate export buttons: element with data-export + data-for → registered exporter. */
  const exporters = {};
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-export]");
    if (!b) return;
    const fn = exporters[b.dataset.for];
    if (fn) Promise.resolve(fn(b.dataset.export)).catch(fail);
  });

  /* Chart.js theme helper. */
  function chartColors() {
    const cs = getComputedStyle(document.documentElement);
    return { primary: cs.getPropertyValue("--primary").trim(), gold: cs.getPropertyValue("--gold").trim(), ok: cs.getPropertyValue("--ok").trim(),
      muted: cs.getPropertyValue("--muted").trim(), line: cs.getPropertyValue("--line").trim(), ink: cs.getPropertyValue("--ink").trim() };
  }

  window.Admin = {
    start: boot, route, api, GET, qs, can, state, html, raw, esc, $, $$, fmt, badge, STATUS, toast, fail, modal, confirmBox, passwordBox, setup2fa, download,
    formData, markErrors, exportRows, exportMenu, exporters, readSheet, pickFiles, dropzone, sortable, upload, pickMedia, debounce, pager, chartColors,
    reloadMe: async () => { state.me = await GET("/auth/me"); state.csrf = state.me.csrf; state.perms = new Set(state.me.permissions); },
  };
})();
