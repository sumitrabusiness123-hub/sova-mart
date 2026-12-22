/* Dashboard: overview cards, sales chart with filters, recent activity. */
(function () {
  "use strict";
  const { route, GET, html, raw, $, $$, fmt, badge, can } = Admin;
  let chart = null;

  route("#/", async (p, el, stale) => {
    const d = await GET("/admin/dashboard");
    if (stale()) return;
    const c = d.cards;
    const card = (label, value, icon, hint, href, cls = "") => html`<a class="stat ${cls}" href="${href || "#/"}"><div class="label"><span class="si">${icon}</span>${label}</div><div class="value">${value}</div>${hint ? html`<div class="hint">${hint}</div>` : ""}</a>`;
    const sales = c.total_sales !== null;
    el.innerHTML = html`
      <div class="page-head"><div><h1>Good ${greeting()}, ${Admin.state.me.user.name.split(" ")[0]} 👋</h1><p>Here's what's happening at Sova Mart today.</p></div>
        <div class="row">${can("products.edit") ? html`<a class="btn" href="#/products/new">＋ Add product</a>` : ""}${can("orders.view") ? html`<a class="btn ghost" href="#/orders?status=new">View new orders${c.new_orders ? ` (${c.new_orders})` : ""}</a>` : ""}<a class="btn ghost" href="../" target="_blank" rel="noopener">↗ Website</a></div></div>
      <div class="stats">
        ${sales ? card("Total sales", fmt.money(c.total_sales), "💰", "All confirmed orders", "#/reports", "gold") : ""}
        ${sales ? card("Today's sales", fmt.money(c.today_sales), "📅", new Date().toLocaleDateString("en-IN", { weekday: "long" }), "#/reports") : ""}
        ${sales ? card("This month", fmt.money(c.month_sales), "📈", new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" }), "#/reports") : ""}
        ${card("Total orders", fmt.num(c.total_orders), "🧾", `${fmt.num(c.completed_orders)} delivered`, "#/orders")}
        ${card("Pending orders", fmt.num(c.pending_orders), "⏳", `${fmt.num(c.new_orders)} new, awaiting confirmation`, "#/orders?status=new", c.new_orders ? "warn" : "")}
        ${card("Completed orders", fmt.num(c.completed_orders), "✅", "Delivered", "#/orders?status=delivered")}
        ${card("Total products", fmt.num(c.total_products), "📦", `${fmt.num(c.active_products)} live on website`, "#/products")}
        ${card("Active products", fmt.num(c.active_products), "🟢", "Published & visible", "#/products?status=published")}
        ${card("Out of stock", fmt.num(c.out_of_stock), "⛔", "Shown as sold out", "#/inventory?stock=out", c.out_of_stock ? "alert" : "")}
        ${card("Low stock alerts", fmt.num(c.low_stock), "⚠️", "At or below alert level", "#/inventory?stock=low", c.low_stock ? "warn" : "")}
        ${card("Categories", fmt.num(c.total_categories), "🗂️", "Including subcategories", "#/categories")}
        ${card("Customers", fmt.num(c.total_customers), "👥", "From website orders", "#/customers")}
        ${card("Website visitors", fmt.num(c.visitors_30d), "🌐", `${fmt.num(c.visitors_today)} today · ${fmt.num(c.page_views_30d)} page views (30 days)`, "#/reports")}
        ${card("Inventory value", fmt.money(c.inventory_value_cost ?? c.inventory_value_retail), "🏷️", c.inventory_value_cost !== null ? `At cost · ${fmt.money(c.inventory_value_retail)} at selling price` : "At selling price", "#/inventory")}
      </div>
      <div class="sp"></div>
      ${sales ? html`<div class="card"><div class="card-head"><h2>Sales overview</h2><div class="seg" id="rangeSeg">
          <button data-r="daily" class="on">Daily</button><button data-r="weekly">Weekly</button><button data-r="monthly">Monthly</button><button data-r="yearly">Yearly</button></div></div>
        <div class="row" style="padding:12px 18px 0;gap:22px" id="chartTotals"></div>
        <div class="chart-box"><canvas id="salesChart" aria-label="Sales chart"></canvas></div></div><div class="sp"></div>` : ""}
      <div class="grid g2">
        ${can("orders.view") ? html`<div class="card"><div class="card-head"><h2>Recent orders</h2><a href="#/orders">View all →</a></div>
          ${d.recent_orders.length ? html`<div class="table-wrap"><table class="t"><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>
            ${d.recent_orders.map((o) => html`<tr><td><a href="#/orders/${o.id}"><b>${o.order_no}</b></a><br><span class="small muted">${fmt.ago(o.created_at)} · ${o.payment_method}</span></td><td>${o.customer_name}</td><td>${badge(o.status)}</td><td class="num">${fmt.money(o.total)}</td></tr>`)}
          </tbody></table></div>` : html`<div class="empty"><div class="big">🧾</div>No orders yet. Orders placed on the website appear here.</div>`}</div>` : ""}
        <div class="card"><div class="card-head"><h2>Low stock alerts</h2><a href="#/inventory?stock=low">Inventory →</a></div>
          ${d.low_stock.length ? d.low_stock.map((p) => html`<div class="list-row"><span class="grow"><a href="#/products/${p.id}"><b>${p.name}</b></a><br><span class="small muted">${p.sku}</span></span>${p.stock <= 0 ? badge("out", "Out of stock") : badge("low", `${p.stock} left`)}<span class="small muted">alert at ${p.min_stock}</span></div>`) : html`<div class="empty"><div class="big">✅</div>All products are above their alert level.</div>`}</div>
        ${d.recent_products.length ? html`<div class="card"><div class="card-head"><h2>Recently updated products</h2><a href="#/products">Products →</a></div>
          ${d.recent_products.map((p) => html`<div class="list-row"><span class="grow"><a href="#/products/${p.id}"><b>${p.name}</b></a><br><span class="small muted">${fmt.ago(p.updated_at)}${p.updated_by_name ? " by " + p.updated_by_name : ""}</span></span>${badge(p.status)}<span class="nowrap"><b>${fmt.money(p.selling_price)}</b></span></div>`)}</div>` : ""}
        ${d.top_products.length || sales ? html`<div class="card"><div class="card-head"><h2>Top sellers (90 days)</h2></div>
          ${d.top_products.length ? d.top_products.map((p, i) => html`<div class="list-row"><span class="badge gold">#${i + 1}</span><span class="grow"><b>${p.name}</b></span><span class="muted small">${fmt.num(p.units)} sold</span><b>${fmt.money(p.revenue)}</b></div>`) : html`<div class="empty">Sales will appear here once orders are confirmed.</div>`}</div>` : ""}
      </div>`.s;
    if (sales) {
      $$("#rangeSeg button").forEach((b) => b.addEventListener("click", () => { $$("#rangeSeg button").forEach((x) => x.classList.toggle("on", x === b)); drawChart(b.dataset.r); }));
      drawChart("daily");
    }
  }, { perm: "dashboard.view", nav: { label: "Dashboard", icon: "🏠", group: "Overview" } });

  function greeting() { const h = new Date().getHours(); return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"; }

  async function drawChart(range) {
    const d = await GET("/admin/dashboard/chart?range=" + range).catch(Admin.fail);
    const canvas = $("#salesChart");
    if (!d || !canvas || !window.Chart) return;
    const col = Admin.chartColors();
    const pts = d.points;
    const label = (k) => (range === "daily" ? new Date(k + "T12:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : range === "monthly" ? new Date(k + "-15").toLocaleDateString("en-IN", { month: "short", year: "2-digit" }) : k);
    const sum = (k) => pts.reduce((s, x) => s + (x[k] || 0), 0);
    const hasProfit = pts.some((x) => x.profit !== null);
    $("#chartTotals").innerHTML = html`<div><div class="small muted">Revenue</div><b style="font-size:18px">${fmt.money(sum("revenue"))}</b></div><div><div class="small muted">Orders</div><b style="font-size:18px">${fmt.num(sum("orders"))}</b></div>
      ${hasProfit ? html`<div><div class="small muted">Gross profit</div><b style="font-size:18px">${fmt.money(sum("profit"))}</b></div>` : ""}
      ${range === "daily" ? html`<div><div class="small muted">Visitors</div><b style="font-size:18px">${fmt.num(sum("visitors"))}</b></div>` : ""}`.s;
    if (chart) chart.destroy();
    const ds = [
      { type: "bar", label: "Revenue (₹)", data: pts.map((x) => x.revenue), backgroundColor: col.primary + "cc", borderRadius: 6, yAxisID: "y", order: 2 },
      { type: "line", label: "Orders", data: pts.map((x) => x.orders), borderColor: col.gold, backgroundColor: col.gold, tension: 0.35, yAxisID: "y1", pointRadius: 3, order: 1 },
    ];
    if (hasProfit) ds.push({ type: "line", label: "Profit (₹)", data: pts.map((x) => x.profit), borderColor: col.ok, borderDash: [5, 4], tension: 0.35, yAxisID: "y", pointRadius: 0, order: 1 });
    chart = new Chart(canvas, {
      data: { labels: pts.map((x) => label(x.key)), datasets: ds },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        plugins: { legend: { labels: { color: col.muted, usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: (c) => c.dataset.label + ": " + (c.dataset.yAxisID === "y" ? fmt.money(c.raw) : c.raw) } } },
        scales: { x: { grid: { display: false }, ticks: { color: col.muted, maxRotation: 0, autoSkip: true } },
          y: { beginAtZero: true, grid: { color: col.line }, ticks: { color: col.muted, callback: (v) => "₹" + Intl.NumberFormat("en-IN", { notation: "compact" }).format(v) } },
          y1: { beginAtZero: true, position: "right", grid: { display: false }, ticks: { color: col.muted, precision: 0 } } } },
    });
  }
  document.addEventListener("themechange", () => { const on = document.querySelector("#rangeSeg .on"); if (on) drawChart(on.dataset.r); });
})();
