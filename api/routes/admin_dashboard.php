<?php
/** Admin: dashboard statistics, charts, global search and notification centre. */
declare(strict_types=1);

const SALE_STATUSES_SQL = "('confirmed','processing','packed','shipped','delivered')";

route('GET', '/admin/dashboard', function () {
    require_perm('dashboard.view');
    $fin = can('reports.financial');
    $sum = fn(string $cond) => (float) val("SELECT COALESCE(SUM(total),0) FROM orders WHERE status IN " . SALE_STATUSES_SQL . " AND $cond");
    $cards = [
        'total_sales' => $sum('1=1'),
        'today_sales' => $sum('DATE(confirmed_at) = CURDATE()'),
        'month_sales' => $sum("confirmed_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')"),
        'total_products' => (int) val('SELECT COUNT(*) FROM products'),
        'active_products' => (int) val("SELECT COUNT(*) FROM products WHERE status = 'published' AND (publish_at IS NULL OR publish_at <= NOW())"),
        'out_of_stock' => (int) val('SELECT COUNT(*) FROM products WHERE stock <= 0'),
        'low_stock' => (int) val('SELECT COUNT(*) FROM products WHERE stock > 0 AND stock <= min_stock'),
        'total_categories' => (int) val('SELECT COUNT(*) FROM categories'),
        'total_orders' => (int) val('SELECT COUNT(*) FROM orders'),
        'pending_orders' => (int) val("SELECT COUNT(*) FROM orders WHERE status IN ('new','confirmed','processing','packed','shipped')"),
        'new_orders' => (int) val("SELECT COUNT(*) FROM orders WHERE status = 'new'"),
        'completed_orders' => (int) val("SELECT COUNT(*) FROM orders WHERE status = 'delivered'"),
        'total_customers' => (int) val('SELECT COUNT(*) FROM customers'),
        'visitors_today' => (int) val('SELECT COALESCE(visitors,0) FROM daily_stats WHERE day = CURDATE()'),
        'visitors_30d' => (int) val('SELECT COALESCE(SUM(visitors),0) FROM daily_stats WHERE day > CURDATE() - INTERVAL 30 DAY'),
        'page_views_30d' => (int) val('SELECT COALESCE(SUM(page_views),0) FROM daily_stats WHERE day > CURDATE() - INTERVAL 30 DAY'),
        'inventory_value_retail' => (float) val('SELECT COALESCE(SUM(GREATEST(stock,0) * selling_price),0) FROM products'),
        'inventory_value_cost' => $fin || can('inventory.manage') ? (float) val('SELECT COALESCE(SUM(GREATEST(stock,0) * (purchase_price + additional_expenses)),0) FROM products') : null,
    ];
    if (!can('orders.view') && !can('reports.view')) foreach (['total_sales', 'today_sales', 'month_sales'] as $k) $cards[$k] = null;
    return [
        'cards' => $cards,
        'recent_orders' => can('orders.view') ? array_map('mask_pii', all('SELECT id, order_no, customer_name, phone, total, status, payment_method, payment_status, created_at FROM orders ORDER BY id DESC LIMIT 8')) : [],
        'low_stock' => can('inventory.view') || can('products.view') ? all('SELECT id, name, sku, stock, min_stock FROM products WHERE stock <= min_stock ORDER BY stock, name LIMIT 10') : [],
        'recent_products' => can('products.view') ? all('SELECT p.id, p.name, p.sku, p.status, p.selling_price, p.stock, p.updated_at, a.name AS updated_by_name FROM products p LEFT JOIN admin_users a ON a.id = p.updated_by ORDER BY p.updated_at DESC LIMIT 8') : [],
        'top_products' => can('reports.view') || can('orders.view') ? all("SELECT oi.product_id, oi.name, SUM(oi.qty) AS units, SUM(oi.line_total) AS revenue FROM order_items oi JOIN orders o ON o.id = oi.order_id
                                     WHERE o.status IN " . SALE_STATUSES_SQL . " AND o.created_at > NOW() - INTERVAL 90 DAY GROUP BY oi.product_id, oi.name ORDER BY units DESC LIMIT 5") : [],
        'status_breakdown' => can('orders.view') ? array_column(all('SELECT status, COUNT(*) n FROM orders GROUP BY status'), 'n', 'status') : [],
    ];
});

/* Sales chart: range = daily (30 days) | weekly (12 weeks) | monthly (12 months) | yearly (5 years). Zero-filled. */
route('GET', '/admin/dashboard/chart', function () {
    require_perm('dashboard.view');
    if (!can('orders.view') && !can('reports.view')) throw new HttpError(403, "You don't have permission to see sales.");
    $range = qp('range', 'daily');
    [$fmt, $start, $step, $n, $label] = match ($range) {
        'weekly' => ['%x-W%v', strtotime('monday this week -11 weeks'), '+1 week', 12, 'o-\WW'],
        'monthly' => ['%Y-%m', strtotime(date('Y-m-01') . ' -11 months'), '+1 month', 12, 'Y-m'],
        'yearly' => ['%Y', strtotime(date('Y-01-01') . ' -4 years'), '+1 year', 5, 'Y'],
        default => ['%Y-%m-%d', strtotime('today -29 days'), '+1 day', 30, 'Y-m-d'],
    };
    $rows = all("SELECT DATE_FORMAT(o.confirmed_at, '$fmt') AS k, COUNT(DISTINCT o.id) AS orders, SUM(o.total) AS revenue FROM orders o
                 WHERE o.status IN " . SALE_STATUSES_SQL . " AND o.confirmed_at >= ? GROUP BY k", [date('Y-m-d', $start)]);
    $profitRows = can('reports.financial') ? all("SELECT DATE_FORMAT(o.confirmed_at, '$fmt') AS k, SUM(oi.line_total - oi.unit_cost * oi.qty) AS profit FROM orders o JOIN order_items oi ON oi.order_id = o.id
                 WHERE o.status IN " . SALE_STATUSES_SQL . " AND o.confirmed_at >= ? GROUP BY k", [date('Y-m-d', $start)]) : [];
    $by = array_column($rows, null, 'k'); $pr = array_column($profitRows, 'profit', 'k');
    $visits = $range === 'daily' ? array_column(all('SELECT day, visitors FROM daily_stats WHERE day >= ?', [date('Y-m-d', $start)]), 'visitors', 'day') : [];
    $out = []; $t = $start;
    for ($i = 0; $i < $n; $i++) {
        $k = date($label, $t);
        $out[] = ['key' => $k, 'revenue' => (float) ($by[$k]['revenue'] ?? 0), 'orders' => (int) ($by[$k]['orders'] ?? 0),
            'profit' => isset($pr[$k]) ? round((float) $pr[$k], 2) : (can('reports.financial') ? 0.0 : null), 'visitors' => (int) ($visits[$k] ?? 0)];
        $t = strtotime($step, $t);
    }
    return ['range' => $range, 'points' => $out];
});

/* Global search across the admin panel (only what the admin may see). */
route('GET', '/admin/search', function () {
    require_admin();
    $s = trim((string) qp('q', ''));
    if (mb_strlen($s) < 2) return [];
    $like = "%$s%"; $out = [];
    [$orderMatch, $orderArgs] = search_where($s, ['order_no', 'customer_name'], ['phone']);
    [$customerMatch, $customerArgs] = search_where($s, ['name'], ['phone', 'email']);
    if (can('products.view')) foreach (all('SELECT id, name, sku, stock FROM products WHERE name LIKE ? OR sku LIKE ? OR barcode LIKE ? LIMIT 6', [$like, $like, $like]) as $r)
        $out[] = ['type' => 'Product', 'title' => $r['name'], 'sub' => "{$r['sku']} · stock {$r['stock']}", 'link' => "#/products/{$r['id']}"];
    if (can('orders.view')) foreach (all("SELECT id, order_no, customer_name, total, status FROM orders WHERE $orderMatch ORDER BY id DESC LIMIT 6", $orderArgs) as $r)
        $out[] = ['type' => 'Order', 'title' => $r['order_no'], 'sub' => "{$r['customer_name']} · ₹{$r['total']} · {$r['status']}", 'link' => "#/orders/{$r['id']}"];
    if (can('customers.view')) foreach (all("SELECT id, name, phone, city FROM customers WHERE $customerMatch LIMIT 5", $customerArgs) as $r)
        $out[] = ['type' => 'Customer', 'title' => $r['name'], 'sub' => mask_pii($r)['phone'] . ($r['city'] ? " · {$r['city']}" : ''), 'link' => "#/customers/{$r['id']}"];
    foreach (all('SELECT id, name FROM categories WHERE name LIKE ? LIMIT 4', [$like]) as $r)
        $out[] = ['type' => 'Category', 'title' => $r['name'], 'sub' => 'Category', 'link' => '#/categories'];
    if (can('offers.manage')) foreach (all('SELECT id, code, description FROM coupons WHERE code LIKE ? LIMIT 3', [$like]) as $r)
        $out[] = ['type' => 'Coupon', 'title' => $r['code'], 'sub' => (string) $r['description'], 'link' => '#/offers'];
    $pages = ['Dashboard' => ['#/', 'dashboard.view'], 'Products' => ['#/products', 'products.view'], 'Add product' => ['#/products/new', 'products.edit'],
        'Media library' => ['#/media', 'media.manage'], 'Categories' => ['#/categories', 'categories.manage'], 'Pricing' => ['#/pricing', 'pricing.manage'],
        'Inventory' => ['#/inventory', 'inventory.view'], 'Orders' => ['#/orders', 'orders.view'], 'Customers' => ['#/customers', 'customers.view'],
        'Website design' => ['#/design', 'design.manage'], 'Banners' => ['#/banners', 'design.manage'], 'Offers & coupons' => ['#/offers', 'offers.manage'],
        'Payments' => ['#/payments', 'payments.view'], 'SEO & marketing' => ['#/seo', 'seo.manage'], 'Reports' => ['#/reports', 'reports.view'],
        'Admin users & roles' => ['#/users', 'users.manage'], 'Audit log' => ['#/audit', 'audit.view'], 'System & backups' => ['#/system', 'system.manage']];
    foreach ($pages as $t => [$link, $perm]) if (stripos($t, $s) !== false && can($perm)) $out[] = ['type' => 'Page', 'title' => $t, 'sub' => 'Go to page', 'link' => $link];
    return $out;
});

/* Notification centre. */
route('GET', '/admin/notifications', function () {
    $a = require_admin();
    $perms = $a['permissions'];
    $rows = all('SELECT * FROM notifications ORDER BY id DESC LIMIT 100');
    $rows = array_values(array_filter($rows, fn($n) => !$n['permission'] || in_array($n['permission'], $perms, true)));
    return ['unread' => count(array_filter($rows, fn($n) => !$n['is_read'])), 'items' => array_slice($rows, 0, 40)];
});

route('POST', '/admin/notifications/read', function () {
    require_admin();
    $id = (int) (body()['id'] ?? 0);
    if ($id) q('UPDATE notifications SET is_read = 1 WHERE id = ?', [$id]);
    else q('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
    return ['ok' => true];
});
