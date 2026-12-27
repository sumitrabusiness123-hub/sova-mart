/* Admin users & roles, audit log & login activity, system health/backups/maintenance, and my profile/2FA. */
(function () {
  "use strict";
  const { route, api, GET, qs, html, raw, $, $$, fmt, badge, can, toast, fail, modal, confirmBox, passwordBox, formData, exportRows, debounce, pager } = Admin;

  /* ================= USERS & ROLES ================= */
  route("#/users", async (params, el) => {
    let tab = params.tab || "users";
    el.innerHTML = html`<div class="page-head"><div><h1>Admin users & roles</h1><p>Give each team member only the access they need. Every action is recorded in the audit log.</p></div>
      <div class="row"><button class="btn ghost" id="newRole">＋ Custom role</button><button class="btn" id="newUser">＋ Add admin</button></div></div>
      <div class="card"><div class="tabs"><button data-t="users">Admin users</button><button data-t="roles">Roles & permissions</button></div><div id="ubody"></div></div>`.s;
    let roles = [], catalog = {};
    const loadRoles = async () => { const r = await GET("/admin/roles"); roles = r.roles; catalog = r.catalog; };
    const setTab = async (t) => { tab = t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === t)); try { await loadRoles(); t === "users" ? await users() : rolesView(); } catch (e) { fail(e); } };
    $$("[data-t]").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));
    $("#newUser").onclick = () => editUser(null);
    $("#newRole").onclick = () => editRole(null);

    async function users() {
      const list = await GET("/admin/users");
      $("#ubody").innerHTML = html`<div class="table-wrap"><table class="t"><thead><tr><th>Admin</th><th>Role</th><th>Status</th><th>2FA</th><th>Last sign-in</th><th></th></tr></thead><tbody>
        ${list.map((u) => html`<tr><td><b>${u.name}</b>${u.id === Admin.state.me.user.id ? html` <span class="badge info">You</span>` : ""}<br><span class="small muted">${u.email}</span></td><td>${u.role_slug === "super_admin" ? html`<span class="badge gold">👑 ${u.role_name}</span>` : u.role_name}</td>
          <td>${badge(u.status)}${Number(u.must_change_password) ? html`<br><span class="small muted">must set password</span>` : ""}</td><td>${Number(u.totp_enabled) ? badge("active", "On") : html`<span class="faint">Off</span>`}</td>
          <td class="small">${u.last_login_at ? html`${fmt.dt(u.last_login_at)}<br><span class="faint">${u.last_login_ip}</span>` : "Never"}</td>
          <td class="right nowrap"><button class="btn ghost sm" data-eu="${u.id}">Edit</button>${u.id !== Admin.state.me.user.id ? html`<button class="btn ghost sm icon" data-du="${u.id}">🗑</button>` : ""}</td></tr>`)}</tbody></table></div>`.s;
      $("#ubody").onclick = async (e) => {
        const eu = e.target.closest("[data-eu]"), du = e.target.closest("[data-du]");
        if (eu) editUser(list.find((u) => u.id === Number(eu.dataset.eu)));
        if (du) { const u = list.find((x) => x.id === Number(du.dataset.du)); if (await confirmBox(html`Delete admin <b>${u.name}</b>? They lose access immediately.`, { ok: "Delete", danger: true })) { try { await api("DELETE", "/admin/users/" + u.id); toast("Admin deleted"); users(); } catch (err) { fail(err); } } }
      };
    }

    async function editUser(u) {
      const isNew = !u;
      const ok = await modal({ title: isNew ? "Add admin user" : "Edit " + u.name, size: "wide",
        body: html`<form class="form-grid" data-f><label class="f">Name<input name="name" required maxlength="120" value="${u ? u.name : ""}"></label><label class="f">Email (sign-in)<input type="email" name="email" required value="${u ? u.email : ""}"></label>
          <label class="f">Role<select name="role_id">${roles.map((r) => html`<option value="${r.id}" ${u && u.role_id === r.id ? raw("selected") : ""}>${r.name}</option>`)}</select><span class="hint">${roles.map((r) => `${r.name}: ${r.description || "custom"}`).join(" · ")}</span></label>
          ${isNew ? "" : html`<label class="f">Status<select name="status"><option value="active" ${u.status === "active" ? raw("selected") : ""}>Active</option><option value="disabled" ${u.status === "disabled" ? raw("selected") : ""}>Disabled</option></select></label>`}
          <label class="f full">${isNew ? "Temporary password" : "Reset password (optional)"}<div class="row" style="flex-wrap:nowrap"><input name="password" ${isNew ? raw("required") : ""} autocomplete="new-password"><button type="button" class="btn ghost sm" data-gen>Generate</button></div>
            <span class="hint">At least 10 characters with upper-case, lower-case and a number. They must change it at first sign-in. Share it privately.</span></label>
          ${!isNew && Number(u.totp_enabled) ? html`<label class="check full"><input type="checkbox" name="reset_2fa"> Reset two-factor sign-in (if they lost their phone)</label>` : ""}</form>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: isNew ? "Create admin" : "Save", onClick: async (c, r) => {
          const d = formData($("[data-f]", r)); d.role_id = Number(d.role_id); if (!d.password) delete d.password;
          isNew ? await api("POST", "/admin/users", d) : await api("PUT", "/admin/users/" + u.id, d);
          toast(isNew ? "Admin created — share the temporary password privately" : "Saved"); c(true);
        } }],
        onOpen: (r) => ($("[data-gen]", r).onclick = () => { const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789", rnd = crypto.getRandomValues(new Uint32Array(14)); let p = "Aa9"; rnd.forEach((n) => (p += a[n % a.length])); $("[name=password]", r).value = p; }) });
      if (ok) setTab("users");
    }

    function rolesView() {
      $("#ubody").innerHTML = html`<div class="card-body stack">${roles.map((r) => { const all = r.permissions.includes("*"); return html`<div class="perm-group"><div class="row between"><div><h3 style="margin:0">${all ? "👑 " : ""}${r.name} <span class="small muted">· ${r.users} user(s)</span></h3><p class="small muted" style="margin:0">${r.description || ""}</p></div>
        <div class="row">${all ? html`<span class="badge gold">Full access</span>` : html`<button class="btn ghost sm" data-er="${r.id}">Edit permissions</button>`}${!Number(r.is_system) ? html`<button class="btn ghost sm icon" data-dr="${r.id}">🗑</button>` : ""}</div></div>
        ${all ? "" : html`<div class="pill-list" style="margin-top:8px">${r.permissions.map((p) => html`<span class="pill">${p}</span>`)}</div>`}</div>`; })}</div>`.s;
      $("#ubody").onclick = async (e) => {
        const er = e.target.closest("[data-er]"), dr = e.target.closest("[data-dr]");
        if (er) editRole(roles.find((r) => r.id === Number(er.dataset.er)));
        if (dr && (await confirmBox("Delete this role?", { ok: "Delete", danger: true }))) { try { await api("DELETE", "/admin/roles/" + dr.dataset.dr); toast("Role deleted"); setTab("roles"); } catch (err) { fail(err); } }
      };
    }

    async function editRole(r) {
      if (!roles.length) await loadRoles();
      const isNew = !r; const have = new Set(r ? r.permissions : ["dashboard.view"]);
      const ok = await modal({ title: isNew ? "Create custom role" : "Permissions — " + r.name, size: "xwide",
        body: html`<div class="form-grid"><label class="f">Role name<input data-n value="${r ? r.name : ""}" maxlength="100"></label><label class="f">Description<input data-d value="${r ? r.description || "" : ""}" maxlength="255"></label></div><div class="sp"></div>
          <div class="perm-grid">${Object.entries(catalog).map(([g, perms]) => html`<div class="perm-group"><h4>${g}</h4>${Object.entries(perms).map(([k, l]) => html`<label><input type="checkbox" data-perm="${k}" ${have.has(k) ? raw("checked") : ""}> <span>${l}<br><span class="faint small mono">${k}</span></span></label>`)}</div>`)}</div>`,
        actions: [{ label: "Cancel", cls: "ghost", value: false }, { label: "Save role", onClick: async (c, root) => {
          const body = { name: $("[data-n]", root).value, description: $("[data-d]", root).value, permissions: $$("[data-perm]:checked", root).map((x) => x.dataset.perm) };
          isNew ? await api("POST", "/admin/roles", body) : await api("PUT", "/admin/roles/" + r.id, body);
          toast("Role saved — takes effect at the next page load for those admins"); c(true);
        } }] });
      if (ok) setTab("roles");
    }
    setTab(tab);
  }, { perm: "users.manage", nav: { label: "Users & roles", icon: "🛡️", group: "Administration" } });

  /* ================= AUDIT LOG & LOGIN ACTIVITY ================= */
  route("#/audit", async (params, el) => {
    let tab = params.tab || "audit";
    const f = { q: "", entity_type: "", action: "", from: "", to: "", page: 1, per_page: 50 };
    el.innerHTML = html`<div class="page-head"><div><h1>Audit log & security</h1><p>Who changed prices, deleted products, updated stock or changed website settings — and every sign-in.</p></div></div>
      <div class="card"><div class="tabs"><button data-t="audit">Audit log</button><button data-t="logins">Login activity</button></div><div id="abody"></div></div>`.s;
    const setTab = (t) => { tab = t; $$("[data-t]").forEach((x) => x.classList.toggle("on", x.dataset.t === t)); (t === "audit" ? audit() : logins()).catch(fail); };
    $$("[data-t]").forEach((b) => (b.onclick = () => setTab(b.dataset.t)));
    let items = [];
    async function audit() {
      const body = $("#abody");
      if (!$("#aq")) body.innerHTML = html`<div class="toolbar"><input type="search" id="aq" placeholder="Search summary, action or admin…"><select id="aent"><option value="">All areas</option>${["product", "category", "order", "settings", "offer", "coupon", "banner", "admin", "role", "media", "backup", "customer", "system"].map((e) => html`<option>${e}</option>`)}</select>
        <select id="aact"><option value="">All actions</option><option value="product.price">Price changes</option><option value="product.delete">Product deletions</option><option value="stock">Stock changes</option><option value="settings">Website settings</option><option value="auth">Sign-ins</option><option value="payment">Payments & refunds</option><option value="user">Admin users</option></select>
        <input type="date" id="afrom" style="width:auto"><input type="date" id="ato" style="width:auto"><span class="grow"></span>${Admin.exportMenu("audit")}</div><div id="alist"></div><div id="apager"></div>`.s;
      const d = await GET("/admin/audit" + qs(f));
      items = d.items;
      $("#alist").innerHTML = html`${items.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Details</th><th>IP</th></tr></thead><tbody>
        ${items.map((a) => html`<tr><td class="nowrap small">${fmt.dt(a.created_at)}</td><td>${a.admin_name || "system"}</td><td><span class="badge ${/delete|refund/.test(a.action) ? "bad" : /price/.test(a.action) ? "gold" : /stock/.test(a.action) ? "warn" : "info"}">${a.action}</span></td>
          <td>${a.summary}${a.before_json || a.after_json ? html` <button class="linkbtn small" data-diff="${a.id}">changes</button>` : ""}</td><td class="small faint">${a.ip}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">No matching entries.</div>`}`.s;
      const pg = $("#apager"); pg.innerHTML = ""; pg.appendChild(pager(d.total, f.page, f.per_page, (n) => { f.page = n; audit().catch(fail); }));
      const refresh = () => { f.page = 1; audit().catch(fail); };
      $("#aq").oninput = debounce((e) => { f.q = e.target.value; refresh(); }, 300);
      $("#aent").onchange = (e) => { f.entity_type = e.target.value; refresh(); };
      $("#aact").onchange = (e) => { f.action = e.target.value; refresh(); };
      $("#afrom").onchange = (e) => { f.from = e.target.value; refresh(); };
      $("#ato").onchange = (e) => { f.to = e.target.value; refresh(); };
      $("#alist").onclick = (e) => {
        const b = e.target.closest("[data-diff]"); if (!b) return;
        const a = items.find((x) => String(x.id) === b.dataset.diff);
        const pretty = (j) => { try { return JSON.stringify(JSON.parse(j), null, 2); } catch (er) { return j || "—"; } };
        modal({ title: a.action, size: "wide", body: html`<p>${a.summary}</p><p class="small muted">${a.admin_name} · ${fmt.dt(a.created_at)} · ${a.ip}<br>${a.user_agent}</p><div class="grid g2"><div><h3>Before</h3><div class="diff">${pretty(a.before_json)}</div></div><div><h3>After</h3><div class="diff">${pretty(a.after_json)}</div></div></div>` });
      };
      Admin.exporters.audit = (fm) => exportRows(fm, "sovamart-audit-log", [{ key: "created_at", label: "When" }, { key: "admin_name", label: "Admin" }, { key: "action", label: "Action" }, { key: "summary", label: "Details" }, { key: "ip", label: "IP" }], items, { title: "Audit log" });
    }
    async function logins() {
      const d = await GET("/admin/login-activity");
      $("#abody").innerHTML = html`<div class="card-body"><div class="stats"><div class="stat ${d.failed_24h ? "warn" : ""}"><div class="label">Failed sign-ins (24 h)</div><div class="value">${d.failed_24h}</div></div><div class="stat"><div class="label">Active sessions</div><div class="value">${d.sessions.length}</div></div></div>
        ${d.top_failed_ips.length ? html`<div class="sp"></div><h3>Most failed attempts (7 days)</h3><div class="pill-list">${d.top_failed_ips.map((x) => html`<span class="pill">${x.ip} · ${x.n}</span>`)}</div>` : ""}
        <div class="sp"></div><h3>Signed-in now</h3>${d.sessions.map((s) => html`<div class="small" style="padding:6px 0;border-bottom:1px solid var(--line-2)"><b>${s.name}</b> · ${s.ip} · since ${fmt.dt(s.created_at)} · active ${fmt.ago(s.last_seen_at)}<br><span class="faint">${s.user_agent}</span></div>`)}</div>
        <div class="table-wrap"><table class="t"><thead><tr><th>When</th><th>Email</th><th>Result</th><th>IP</th><th>Device</th></tr></thead><tbody>
        ${d.items.map((l) => html`<tr><td class="nowrap small">${fmt.dt(l.created_at)}</td><td>${l.email}${l.admin_name ? html`<br><span class="small muted">${l.admin_name}</span>` : ""}</td><td>${Number(l.success) ? badge("success", "Signed in") : badge("failed", (l.reason || "failed").replace(/_/g, " "))}</td><td class="small">${l.ip}</td><td class="small faint" style="max-width:320px">${l.user_agent}</td></tr>`)}</tbody></table></div>`.s;
    }
    setTab(tab);
  }, { perm: "audit.view", nav: { label: "Audit log", icon: "📜", group: "Administration" } });

  /* ================= SYSTEM ================= */
  route("#/system", async (params, el) => {
    el.innerHTML = html`<div class="page-head"><div><h1>System</h1><p>Health, maintenance mode, backups and error monitoring.</p></div>
      <div class="row"><button class="btn ghost" id="clearCache">🧹 Clear website cache</button><button class="btn ghost" id="runSched">⏱ Run scheduled jobs</button></div></div>
      <div class="grid g2" id="sysGrid"><div class="card"><div class="card-head"><h2>System health</h2></div><div class="card-body" id="health"><div class="spinner"></div></div></div>
        <div class="card"><div class="card-head"><h2>Maintenance mode</h2></div><div id="maint"></div></div></div><div class="sp"></div>
      <div class="card"><div class="card-head"><h2>Database backups</h2><div class="row"><button class="btn ghost sm" id="restoreUp">⬆ Restore from file</button><button class="btn sm" id="mkBackup">💾 Back up now</button></div></div><div id="backups"></div>
        <div class="card-body small muted">Automatic backups run daily (the last 30 are kept). Hostinger also keeps its own daily backups of files and databases under hPanel → Files → Backups. Download a copy regularly and keep it somewhere safe.</div></div><div class="sp"></div>
      <div class="card"><div class="card-head"><h2>Error log</h2><button class="btn ghost sm" id="clearErr">Clear</button></div><div id="errors"></div></div>`.s;
    if (window.innerWidth < 1000) $("#sysGrid").style.gridTemplateColumns = "1fr";
    const health = async () => {
      const h = await GET("/admin/system/health");
      $("#health").innerHTML = html`${h.checks.map((c) => html`<div class="health"><span class="hi ${c.ok ? "ok" : "bad"}">${c.ok ? "✓" : "!"}</span><span class="grow"><b>${c.name}</b><br><span class="small muted">${c.detail}</span></span></div>`)}
        <div class="sp"></div><dl class="kv small"><dt>App version</dt><dd>${h.app_version}</dd><dt>Server time</dt><dd>${h.server_time}</dd><dt>Database size</dt><dd>${fmt.bytes(h.db_size)}</dd><dt>Uploaded media</dt><dd>${fmt.bytes(h.uploads_size)}</dd>
        ${h.disk_free ? html`<dt>Free disk</dt><dd>${fmt.bytes(h.disk_free)}</dd>` : ""}<dt>Upload limit</dt><dd>${h.limits.upload_max} · memory ${h.limits.memory}</dd><dt>Migrations</dt><dd>${h.migrations.map((m) => m.version).join(", ")}</dd></dl>`.s;
    };
    const backups = async () => {
      const list = await GET("/admin/backups");
      $("#backups").innerHTML = html`${list.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Backup</th><th>Created</th><th class="num">Size</th><th></th></tr></thead><tbody>${list.map((b) => html`<tr><td class="mono">${b.name}</td><td>${fmt.dt(b.created_at)}</td><td class="num">${fmt.bytes(b.size)}</td>
        <td class="right nowrap"><a class="btn ghost sm" href="../api/admin/backups/download?name=${encodeURIComponent(b.name)}">⬇ Download</a><button class="btn ghost sm" data-restore="${b.name}">Restore</button><button class="btn ghost sm icon" data-bdel="${b.name}">🗑</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty">No backups yet. Press “Back up now”.</div>`}`.s;
    };
    const errors = async () => {
      const list = await GET("/admin/system/errors");
      $("#errors").innerHTML = html`${list.length ? html`<div class="table-wrap" style="max-height:400px"><table class="t"><thead><tr><th>When</th><th>Level</th><th>Message</th><th>Where</th></tr></thead><tbody>${list.map((e) => html`<tr><td class="nowrap small">${fmt.dt(e.created_at)}</td><td>${badge(e.level === "client" ? "warn" : "failed", e.level)}</td><td class="small">${e.message}</td><td class="small faint">${e.url || ""}<br>${e.file ? e.file + ":" + e.line : ""}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">✅ No errors recorded.</div>`}`.s;
    };
    await Promise.all([health(), backups(), errors(), Admin.settingsForm($("#maint"), ["maintenance"], { preview: false })]).catch(fail);
    $("#clearCache").onclick = async () => { try { await api("POST", "/admin/system/cache-clear"); toast("Website cache cleared"); } catch (e) { fail(e); } };
    $("#runSched").onclick = async () => { try { const r = await api("POST", "/admin/system/scheduler"); toast(r.ran.length ? "Ran: " + r.ran.join(", ") : "Nothing was due"); } catch (e) { fail(e); } };
    $("#mkBackup").onclick = async (e) => { e.target.disabled = true; try { const r = await api("POST", "/admin/backups"); toast("Backup created: " + r.name); backups(); health(); } catch (err) { fail(err); } finally { e.target.disabled = false; } };
    $("#clearErr").onclick = async () => { if (await confirmBox("Clear the error log?")) { await api("DELETE", "/admin/system/errors").catch(fail); errors(); } };
    $("#backups").onclick = async (e) => {
      const r = e.target.closest("[data-restore]"), d = e.target.closest("[data-bdel]");
      if (r) {
        const pw = await passwordBox(html`Restore the database to <b>${r.dataset.restore}</b>? Everything changed after that backup (orders, products, settings) will be replaced. A safety backup is taken first.`, "Restore backup");
        if (!pw) return;
        try { await api("POST", "/admin/backups/restore", { name: r.dataset.restore, password: pw }); toast("Database restored"); setTimeout(() => location.reload(), 800); } catch (err) { fail(err); }
      }
      if (d && (await confirmBox("Delete this backup file?", { ok: "Delete", danger: true }))) { try { await api("DELETE", "/admin/backups?name=" + encodeURIComponent(d.dataset.bdel)); toast("Backup deleted"); backups(); } catch (err) { fail(err); } }
    };
    $("#restoreUp").onclick = async () => {
      const [file] = await Admin.pickFiles({ multiple: false, accept: ".gz,application/gzip" });
      if (!file) return;
      const pw = await passwordBox(html`Restore the database from <b>${file.name}</b>? Current data will be replaced. A safety backup is taken first.`, "Restore from file");
      if (!pw) return;
      try { await Admin.upload("/admin/backups/restore", [file], { password: pw }, "file"); toast("Database restored"); setTimeout(() => location.reload(), 800); } catch (err) { fail(err); }
    };
  }, { perm: "system.manage", nav: { label: "System & backups", icon: "⚙️", group: "Administration" } });

  /* ================= MY PROFILE ================= */
  route("#/profile", async (params, el) => {
    const me = Admin.state.me.user;
    el.innerHTML = html`<div class="page-head"><div><h1>My profile & security</h1><p>${me.email} · ${me.role}</p></div></div>
      <div class="grid g2"><div class="card"><div class="card-head"><h2>Profile</h2></div><form class="card-body stack" id="profForm"><label class="f">Name<input name="name" value="${me.name}" maxlength="120"></label><div><button class="btn">Save</button></div></form>
        <div class="card-head" style="border-top:1px solid var(--line)"><h2>Change password</h2></div><form class="card-body stack" id="pwF"><label class="f">Current password<input type="password" name="current" autocomplete="current-password"></label>
          <label class="f">New password<input type="password" name="password" autocomplete="new-password"><span class="hint">At least 10 characters with upper-case, lower-case and a number.</span></label><div><button class="btn">Change password</button></div></form></div>
      <div class="card"><div class="card-head"><h2>Two-factor sign-in</h2>${me.totp_enabled ? badge("active", "On") : badge("inactive", "Off")}</div><div class="card-body" id="tfa">
        ${me.totp_enabled ? html`<p>Sign-in asks for a 6-digit code from your authenticator app.</p><button class="btn soft-danger" id="tfaOff">Turn off</button>`
          : html`<p>Protect your account with a code from Google Authenticator, Microsoft Authenticator or Authy.</p><button class="btn" id="tfaOn">Set up two-factor sign-in</button>`}</div></div></div>`.s;
    $("#profForm").onsubmit = async (e) => { e.preventDefault(); try { await api("PUT", "/auth/profile", formData(e.target)); await Admin.reloadMe(); toast("Profile saved"); } catch (err) { fail(err); } };
    $("#pwF").onsubmit = async (e) => { e.preventDefault(); try { await api("POST", "/auth/password", formData(e.target)); e.target.reset(); toast("Password changed. Other sessions were signed out."); } catch (err) { fail(err); } };
    const on = $("#tfaOn");
    if (on) on.onclick = async () => {
      const password = await passwordBox("Set up two-factor sign-in?");
      if (!password) return;
      try {
        const s = await api("POST", "/auth/2fa/setup", { password });
        $("#tfa").innerHTML = html`<ol><li>Open your authenticator app and scan this QR code (or enter the key).</li><li>Enter the 6-digit code it shows.</li></ol><div id="qr" style="background:#fff;padding:10px;display:inline-block;border-radius:8px"></div>
          <p class="small">Key: <span class="mono">${s.secret.match(/.{1,4}/g).join(" ")}</span></p><form id="tfaForm" class="row"><input name="code" inputmode="numeric" maxlength="6" placeholder="123456" style="max-width:140px"><button class="btn">Verify & turn on</button></form>`.s;
        if (window.QRCode) new QRCode($("#qr"), { text: s.otpauth, width: 180, height: 180 }); else $("#qr").textContent = "Enter the key manually.";
        $("#tfaForm").onsubmit = async (e) => { e.preventDefault(); try { await api("POST", "/auth/2fa/enable", { ...formData(e.target), secret: s.secret, password }); await Admin.reloadMe(); toast("Two-factor sign-in is on"); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (err) { fail(err); } };
      } catch (e) { fail(e); }
    };
    const off = $("#tfaOff");
    if (off) off.onclick = async () => { const pw = await passwordBox("Turn off two-factor sign-in?"); if (!pw) return; try { await api("POST", "/auth/2fa/disable", { password: pw }); await Admin.reloadMe(); toast("Two-factor sign-in turned off"); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (e) { fail(e); } };
  });
})();
