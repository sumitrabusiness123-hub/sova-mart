<?php
/** Admin: downloadable reports. Each returns {title, columns, rows, totals}; the UI exports to Excel/CSV/PDF. */
declare(strict_types=1);

function report_catalog(): array
{
    return [
        'sales_daily' => ['Daily sales', 'reports.view'], 'sales_monthly' => ['Monthly sales', 'reports.view'], 'sales_annual' => ['Annual sales', 'reports.view'],
        'product_sales' => ['Product-wise sales', 'reports.view'], 'category_sales' => ['Category-wise sales', 'reports.view'],
        'profit' => ['Profit report', 'reports.financial'], 'inventory' => ['Inventory report', 'reports.view'], 'low_stock' => ['Low stock report', 'reports.view'],
        'orders' => ['Order report', 'reports.view'], 'customers' => ['Customer report', 'reports.view'], 'discounts' => ['Discount report', 'reports.view'],
        'payments' => ['Payments & refunds', 'reports.financial'], 'stock_movements' => ['Stock movement report', 'reports.view'],
    ];
}

route('GET', '/admin/reports', function () {
    require_perm('reports.view');
    $out = [];
    foreach (report_catalog() as $k => [$t, $perm]) if (can($perm)) $out[] = ['key' => $k, 'title' => $t];
    return $out;
});

route('GET', '/admin/reports/{type}', function ($p) {
    require_perm('reports.view');
    $cat = report_catalog();
    $type = $p['type'];
    if (!isset($cat[$type])) throw new HttpError(404, 'Unknown report.');
    if (!can($cat[$type][1])) throw new HttpError(403, "You don't have permission to see this report.");
    $from = qp('from', date('Y-m-01')); $to = qp('to', date('Y-m-d'));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) throw new HttpError(422, 'Use dates like 2026-11-01.');
    $range = [$from . ' 00:00:00', $to . ' 23:59:59'];
    $fin = can('reports.financial');
    $S = SALE_STATUSES_SQL;
    $money = fn($k, $l) => ['key' => $k, 'label' => $l, 'type' => 'money'];
    $num = fn($k, $l) => ['key' => $k, 'label' => $l, 'type' => 'number'];
    $txt = fn($k, $l) => ['key' => $k, 'label' => $l, 'type' => 'text'];

    switch ($type) {
        case 'sales_daily': case 'sales_monthly': case 'sales_annual':
            $fmt = ['sales_daily' => '%Y-%m-%d', 'sales_monthly' => '%Y-%m', 'sales_annual' => '%Y'][$type];
            if ($type === 'sales_annual' && !qp('from')) $range[0] = date('Y-01-01', strtotime('-4 years')) . ' 00:00:00';
            if ($type === 'sales_monthly' && !qp('from')) $range[0] = date('Y-m-01', strtotime('-11 months')) . ' 00:00:00';
            $rows = all("SELECT DATE_FORMAT(confirmed_at, '$fmt') AS period, COUNT(*) AS orders, SUM(subtotal) AS gross, SUM(discount) AS discount,
                           SUM(shipping) AS shipping, SUM(total) AS net FROM orders WHERE status IN $S AND confirmed_at BETWEEN ? AND ? GROUP BY period ORDER BY period", $range);
            $cols = [$txt('period', 'Period'), $num('orders', 'Orders'), $money('gross', 'Gross sales'), $money('discount', 'Discounts'), $money('shipping', 'Shipping'), $money('net', 'Net sales')];
            break;
        case 'product_sales':
            $rows = all("SELECT oi.sku, oi.name, SUM(oi.qty) AS units, SUM(oi.line_total) AS revenue" . ($fin ? ', SUM(oi.unit_cost * oi.qty) AS cost, SUM(oi.line_total - oi.unit_cost * oi.qty) AS profit' : '') . "
                         FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status IN $S AND o.confirmed_at BETWEEN ? AND ? GROUP BY oi.sku, oi.name ORDER BY revenue DESC", $range);
            $cols = [$txt('sku', 'SKU'), $txt('name', 'Product'), $num('units', 'Units sold'), $money('revenue', 'Revenue')];
            if ($fin) array_push($cols, $money('cost', 'Cost'), $money('profit', 'Profit'));
            break;
        case 'category_sales':
            $rows = all("SELECT COALESCE(c.name, 'Uncategorised') AS category, SUM(oi.qty) AS units, SUM(oi.line_total) AS revenue" . ($fin ? ', SUM(oi.line_total - oi.unit_cost * oi.qty) AS profit' : '') . "
                         FROM order_items oi JOIN orders o ON o.id = oi.order_id LEFT JOIN categories c ON c.id = oi.category_id
                         WHERE o.status IN $S AND o.confirmed_at BETWEEN ? AND ? GROUP BY category ORDER BY revenue DESC", $range);
            $cols = [$txt('category', 'Category'), $num('units', 'Units sold'), $money('revenue', 'Revenue')];
            if ($fin) $cols[] = $money('profit', 'Profit');
            break;
        case 'profit':
            $rows = all("SELECT DATE_FORMAT(o.confirmed_at, '%Y-%m-%d') AS day, COUNT(DISTINCT o.id) AS orders, SUM(oi.line_total) AS revenue,
                           SUM(oi.unit_cost * oi.qty) AS cost, SUM(oi.line_total - oi.unit_cost * oi.qty) AS gross_profit
                         FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.status IN $S AND o.confirmed_at BETWEEN ? AND ? GROUP BY day ORDER BY day", $range);
            $disc = array_column(all("SELECT DATE_FORMAT(confirmed_at, '%Y-%m-%d') AS day, SUM(discount) AS d FROM orders WHERE status IN $S AND confirmed_at BETWEEN ? AND ? GROUP BY day", $range), 'd', 'day');
            foreach ($rows as &$r) {
                $r['coupon_discount'] = (float) ($disc[$r['day']] ?? 0);
                $r['net_profit'] = round((float) $r['gross_profit'] - $r['coupon_discount'], 2);
                $r['margin'] = (float) $r['revenue'] > 0 ? round($r['net_profit'] / (float) $r['revenue'] * 100, 1) : 0;
            }
            unset($r);
            $cols = [$txt('day', 'Date'), $num('orders', 'Orders'), $money('revenue', 'Revenue'), $money('cost', 'Cost of goods'), $money('gross_profit', 'Gross profit'),
                $money('coupon_discount', 'Coupon discounts'), $money('net_profit', 'Net profit'), ['key' => 'margin', 'label' => 'Margin %', 'type' => 'percent']];
            break;
        case 'inventory':
            $rows = all('SELECT p.sku, p.name, c.name AS category, p.stock, p.min_stock, p.selling_price, (GREATEST(p.stock,0) * p.selling_price) AS retail_value' .
                ($fin ? ', (p.purchase_price + p.additional_expenses) AS unit_cost, (GREATEST(p.stock,0) * (p.purchase_price + p.additional_expenses)) AS cost_value' : '') .
                ' FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY c.name, p.name');
            $cols = [$txt('sku', 'SKU'), $txt('name', 'Product'), $txt('category', 'Category'), $num('stock', 'Stock'), $num('min_stock', 'Alert level'), $money('selling_price', 'Price'), $money('retail_value', 'Retail value')];
            if ($fin) array_push($cols, $money('unit_cost', 'Unit cost'), $money('cost_value', 'Cost value'));
            break;
        case 'low_stock':
            $rows = all('SELECT p.sku, p.name, c.name AS category, p.stock, p.min_stock, (p.min_stock * 2 - p.stock) AS suggested_reorder FROM products p LEFT JOIN categories c ON c.id = p.category_id
                         WHERE p.stock <= p.min_stock ORDER BY p.stock, p.name');
            $cols = [$txt('sku', 'SKU'), $txt('name', 'Product'), $txt('category', 'Category'), $num('stock', 'Stock'), $num('min_stock', 'Alert level'), $num('suggested_reorder', 'Suggested reorder')];
            break;
        case 'orders':
            $rows = all('SELECT order_no, DATE_FORMAT(created_at, "%Y-%m-%d %H:%i") AS placed, customer_name, city, status, payment_method, payment_status, subtotal, discount, shipping, total
                         FROM orders WHERE created_at BETWEEN ? AND ? ORDER BY id DESC', $range);
            $cols = [$txt('order_no', 'Order'), $txt('placed', 'Placed'), $txt('customer_name', 'Customer'), $txt('city', 'City'), $txt('status', 'Status'), $txt('payment_method', 'Payment'),
                $txt('payment_status', 'Payment status'), $money('subtotal', 'Subtotal'), $money('discount', 'Discount'), $money('shipping', 'Shipping'), $money('total', 'Total')];
            break;
        case 'customers':
            $rows = all("SELECT c.name, c.city, DATE_FORMAT(c.created_at, '%Y-%m-%d') AS registered, c.status, COUNT(o.id) AS orders,
                           COALESCE(SUM(CASE WHEN o.status IN $S THEN o.total END),0) AS total_spent, MAX(o.created_at) AS last_order
                         FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id ORDER BY total_spent DESC");
            $cols = [$txt('name', 'Customer'), $txt('city', 'City'), $txt('registered', 'Registered'), $txt('status', 'Status'), $num('orders', 'Orders'), $money('total_spent', 'Total spent'), $txt('last_order', 'Last order')];
            break;
        case 'discounts':
            $rows = all("SELECT COALESCE(coupon_code, '—') AS coupon, COUNT(*) AS orders, SUM(discount) AS coupon_discount, SUM(total) AS revenue
                         FROM orders WHERE status IN $S AND confirmed_at BETWEEN ? AND ? AND discount > 0 GROUP BY coupon ORDER BY coupon_discount DESC", $range);
            $offerRows = all("SELECT 'Offers & sale prices' AS coupon, COUNT(DISTINCT o.id) AS orders, SUM((oi.mrp - oi.unit_price) * oi.qty) AS coupon_discount, SUM(oi.line_total) AS revenue
                              FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status IN $S AND o.confirmed_at BETWEEN ? AND ? AND oi.mrp > oi.unit_price", $range);
            if ($offerRows && $offerRows[0]['orders']) $rows[] = $offerRows[0];
            $cols = [$txt('coupon', 'Coupon / source'), $num('orders', 'Orders'), $money('coupon_discount', 'Discount given'), $money('revenue', 'Revenue')];
            break;
        case 'payments':
            $rows = all('SELECT DATE_FORMAT(pm.created_at, "%Y-%m-%d %H:%i") AS date, o.order_no, pm.type, pm.method, pm.amount, pm.status, pm.reference, IF(pm.reconciled, "Yes", "No") AS reconciled
                         FROM payments pm JOIN orders o ON o.id = pm.order_id WHERE pm.created_at BETWEEN ? AND ? ORDER BY pm.id DESC', $range);
            $cols = [$txt('date', 'Date'), $txt('order_no', 'Order'), $txt('type', 'Type'), $txt('method', 'Method'), $money('amount', 'Amount'), $txt('status', 'Status'), $txt('reference', 'Reference'), $txt('reconciled', 'Reconciled')];
            break;
        case 'stock_movements':
            $rows = all('SELECT DATE_FORMAT(m.created_at, "%Y-%m-%d %H:%i") AS date, p.sku, p.name, m.type, m.qty, m.balance_after, m.reference, m.note, a.name AS by_admin
                         FROM stock_movements m JOIN products p ON p.id = m.product_id LEFT JOIN admin_users a ON a.id = m.admin_id WHERE m.created_at BETWEEN ? AND ? ORDER BY m.id DESC', $range);
            $cols = [$txt('date', 'Date'), $txt('sku', 'SKU'), $txt('name', 'Product'), $txt('type', 'Type'), $num('qty', 'Qty'), $num('balance_after', 'Balance'), $txt('reference', 'Reference'), $txt('note', 'Note'), $txt('by_admin', 'By')];
            break;
    }
    $totals = [];
    foreach ($cols as $c) if (in_array($c['type'], ['money', 'number'], true) && !in_array($c['key'], ['min_stock', 'balance_after', 'selling_price', 'unit_cost'], true)) {
        $totals[$c['key']] = round(array_sum(array_map(fn($r) => (float) ($r[$c['key']] ?? 0), $rows)), 2);
    }
    audit('report.view', 'report', $type, "Viewed {$cat[$type][0]} ($from to $to)");
    return ['title' => $cat[$type][0], 'from' => $from, 'to' => $to, 'columns' => $cols, 'rows' => $rows, 'totals' => $totals, 'generated_at' => now()];
});
