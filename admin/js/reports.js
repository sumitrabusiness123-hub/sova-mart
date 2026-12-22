/* Reports & analytics: pick a report and date range, view totals and a chart, export to Excel/CSV/PDF. */
(function () {
  "use strict";
  const { route, GET, qs, html, raw, $, $$, fmt, toast, fail, exportRows } = Admin;
  let chart = null;

  route("#/reports", async (params, el) => {
    const list = await GET("/admin/reports");
    const f = { type: params.type || "sales_daily", from: fmt.monthStart(), to: fmt.today() };
    el.innerHTML = html`<div class="page-head"><div><h1>Reports</h1><p>Every figure comes from real orders, stock and payments in the database.</p></div></div>
      <div class="grid" style="grid-template-columns: 240px minmax(0,1fr)" id="rLayout">
        <div class="card" style="align-self:start"><div class="menu" id="rlist">${list.map((r) => html`<button data-r="${r.key}">${r.title}</button>`)}</div></div>
        <div class="card"><div class="toolbar"><h2 class="grow" id="rtitle" style="margin:0"></h2>
          <div class="seg" id="presets"><button data-p="today">Today</button><button data-p="7">7 days</button><button data-p="month" class="on">This month</button><button data-p="90">90 days</button><button data-p="year">This year</button></div>
          <input type="date" id="rfrom" value="${f.from}" style="width:auto"><input type="date" id="rto" value="${f.to}" style="width:auto">${Admin.exportMenu("report")}</div>
          <div id="rbody"><div class="loading"><div class="spinner"></div></div></div></div></div>`.s;
    if (window.innerWidth < 900) $("#rLayout").style.gridTemplateColumns = "1fr";
    const mark = () => $$("#rlist [data-r]").forEach((b) => (b.style.cssText = b.dataset.r === f.type ? "background:var(--primary-50);color:var(--primary);font-weight:650" : ""));
    let current = null;
    const run = async () => {
      mark();
      $("#rbody").innerHTML = '<div class="loading"><div class="spinner"></div></div>';
      try {
        const d = await GET("/admin/reports/" + f.type + qs({ from: f.from, to: f.to }));
        current = d;
        $("#rtitle").textContent = d.title;
        const cell = (c, v) => (v === null || v === undefined || v === "" ? html`<span class="faint">—</span>` : c.type === "money" ? fmt.money(v) : c.type === "number" ? fmt.num(v) : c.type === "percent" ? v + "%" : v);
        const chartable = /^sales_|profit$/.test(f.type) && d.rows.length;
        $("#rbody").innerHTML = html`${chartable ? html`<div class="chart-box" style="height:260px"><canvas id="rchart"></canvas></div>` : ""}
          <div class="row" style="padding:12px 18px;gap:24px">${Object.entries(d.totals).map(([k, v]) => { const c = d.columns.find((x) => x.key === k); return html`<div><div class="small muted">${c.label}</div><b style="font-size:17px">${cell(c, v)}</b></div>`; })}
            <span class="small muted" style="margin-left:auto">${d.rows.length} row(s) · ${fmt.date(d.from)} – ${fmt.date(d.to)}</span></div>
          ${d.rows.length ? html`<div class="table-wrap" style="max-height:60vh"><table class="t"><thead><tr>${d.columns.map((c) => html`<th class="${["money", "number", "percent"].includes(c.type) ? "num" : ""}">${c.label}</th>`)}</tr></thead><tbody>
            ${d.rows.map((r) => html`<tr>${d.columns.map((c) => html`<td class="${["money", "number", "percent"].includes(c.type) ? "num" : ""}">${cell(c, r[c.key])}</td>`)}</tr>`)}</tbody>
            ${Object.keys(d.totals).length ? html`<tfoot><tr>${d.columns.map((c, i) => html`<td class="${["money", "number", "percent"].includes(c.type) ? "num" : ""}">${i === 0 ? "Total" : d.totals[c.key] !== undefined ? cell(c, d.totals[c.key]) : ""}</td>`)}</tr></tfoot>` : ""}</table></div>`
            : html`<div class="empty"><div class="big">📊</div>No data for this period yet.</div>`}`.s;
        if (chartable && window.Chart) {
          const col = Admin.chartColors();
          const xKey = d.columns[0].key;
          const yCols = d.columns.filter((c) => c.type === "money" && /net|revenue|net_profit|gross_profit/.test(c.key)).slice(0, 2);
          if (chart) chart.destroy();
          chart = new Chart($("#rchart"), { type: "bar", data: { labels: d.rows.map((r) => r[xKey]), datasets: yCols.map((c, i) => ({ label: c.label, data: d.rows.map((r) => Number(r[c.key] || 0)), backgroundColor: i ? col.gold : col.primary, borderRadius: 5 })) },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: col.muted } } }, scales: { x: { grid: { display: false }, ticks: { color: col.muted } }, y: { grid: { color: col.line }, ticks: { color: col.muted } } } } });
        }
      } catch (e) { $("#rbody").innerHTML = html`<div class="empty">${e.message}</div>`.s; }
    };
    Admin.exporters.report = (fm) => { if (!current) return; exportRows(fm, "sovamart-" + f.type.replace(/_/g, "-"), current.columns, current.rows, { title: current.title, subtitle: `${current.from} to ${current.to}`, totals: current.totals }); };
    $("#rlist").onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) { f.type = b.dataset.r; run(); } };
    $("#rfrom").onchange = (e) => { f.from = e.target.value; $$("#presets button").forEach((x) => x.classList.remove("on")); run(); };
    $("#rto").onchange = (e) => { f.to = e.target.value; $$("#presets button").forEach((x) => x.classList.remove("on")); run(); };
    $("#presets").onclick = (e) => {
      const b = e.target.closest("[data-p]"); if (!b) return;
      $$("#presets button").forEach((x) => x.classList.toggle("on", x === b));
      const p = b.dataset.p, today = fmt.today();
      f.to = today;
      f.from = p === "today" ? today : p === "month" ? fmt.monthStart() : p === "year" ? new Date().getFullYear() + "-01-01" : fmt.daysAgo(Number(p) - 1);
      $("#rfrom").value = f.from; $("#rto").value = f.to;
      run();
    };
    run();
  }, { perm: "reports.view", nav: { label: "Reports", icon: "📊", group: "Insights" } });
})();
