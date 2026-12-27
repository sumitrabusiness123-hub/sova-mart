<?php
/** Admin: orders, invoices, payments, refunds and customers. */
declare(strict_types=1);

/** Search condition. Contact details are searched only for admins who may see them, or searching would reveal them. */
function search_where(string $term, array $columns, array $contact): array
{
    if (can('customers.pii')) $columns = array_merge($columns, $contact);
    return ['(' . implode(' OR ', array_map(fn($c) => "$c LIKE ?", $columns)) . ')', array_fill(0, count($columns), "%$term%")];
}

function mask_pii(array $row): array
{
    if (can('customers.pii')) return $row;
    if (!empty($row['phone'])) $row['phone'] = substr($row['phone'], 0, 2) . '******' . substr($row['phone'], -2);
    if (!empty($row['email'])) $row['email'] = preg_replace('/^(.).*(@.*)$/', '$1***$2', $row['email']);
    foreach (['address', 'landmark'] as $k) if (!empty($row[$k])) $row[$k] = '•••• (hidden)';
    $row['pii_hidden'] = true;
    return $row;
}

/* ---------------- orders ---------------- */

route('GET', '/admin/orders', function () {
    require_perm('orders.view');
    $where = ['1=1']; $args = [];
    if ($s = qp('q')) { [$where[], $found] = search_where($s, ['o.order_no', 'o.customer_name'], ['o.phone']); array_push($args, ...$found); }
    if ($st = qp('status')) { $where[] = 'o.status = ?'; $args[] = $st; }
    if ($ps = qp('payment_status')) { $where[] = 'o.payment_status = ?'; $args[] = $ps; }
    if ($pm = qp('payment_method')) { $where[] = 'o.payment_method = ?'; $args[] = $pm; }
    if ($f = qp('from')) { $where[] = 'o.created_at >= ?'; $args[] = $f . ' 00:00:00'; }
    if ($t = qp('to')) { $where[] = 'o.created_at <= ?'; $args[] = $t . ' 23:59:59'; }
    if ($c = qp('customer_id')) { $where[] = 'o.customer_id = ?'; $args[] = (int) $c; }
    $per = min(500, max(1, (int) qp('per_page', 25))); $page = max(1, (int) qp('page', 1));
    $w = implode(' AND ', $where);
    $rows = all("SELECT o.*, (SELECT SUM(qty) FROM order_items i WHERE i.order_id = o.id) AS item_count FROM orders o WHERE $w ORDER BY o.id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $args);
    $counts = array_column(all('SELECT status, COUNT(*) n FROM orders GROUP BY status'), 'n', 'status');
    return ['total' => (int) val("SELECT COUNT(*) FROM orders o WHERE $w", $args), 'page' => $page, 'per_page' => $per,
        'status_counts' => $counts, 'items' => array_map('mask_pii', $rows)];
});

route('GET', '/admin/orders/{id}', function ($p) {
    require_perm('orders.view');
    $o = one('SELECT * FROM orders WHERE id = ?', [(int) $p['id']]);
    if (!$o) throw new HttpError(404, 'Order not found.');
    $o = mask_pii($o);
    $o['items'] = all('SELECT oi.*, (SELECT COALESCE(thumb_path, path) FROM product_images i WHERE i.product_id = oi.product_id ORDER BY is_primary DESC, sort_order LIMIT 1) AS thumb
                       FROM order_items oi WHERE order_id = ?', [$o['id']]);
    if (!can('reports.financial')) foreach ($o['items'] as &$it) unset($it['unit_cost']);
    unset($it);
    $o['history'] = all('SELECT h.*, a.name AS admin_name FROM order_status_history h LEFT JOIN admin_users a ON a.id = h.admin_id WHERE order_id = ? ORDER BY h.id', [$o['id']]);
    $o['notes'] = all('SELECT n.*, a.name AS admin_name FROM order_notes n LEFT JOIN admin_users a ON a.id = n.admin_id WHERE order_id = ? ORDER BY n.id DESC', [$o['id']]);
    $o['payments'] = can('payments.view') || can('orders.manage')
        ? all('SELECT pm.*, a.name AS recorded_by_name, b.name AS authorized_by_name FROM payments pm LEFT JOIN admin_users a ON a.id = pm.recorded_by LEFT JOIN admin_users b ON b.id = pm.authorized_by WHERE order_id = ? ORDER BY pm.id', [$o['id']]) : [];
    $o['paid'] = (float) val('SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ? AND type = "payment" AND status = "success"', [$o['id']]);
    $o['refunded'] = (float) val('SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ? AND type = "refund" AND status = "success"', [$o['id']]);
    $o['store'] = ['name' => setting('general.store_name'), 'legal_name' => setting('general.legal_name'), 'address' => setting('contact.address'),
        'phone' => setting('contact.phone'), 'email' => setting('contact.email'), 'upi' => setting('payment.upi_id')];
    return $o;
});

route('POST', '/admin/orders/{id}/status', function ($p) {
    require_perm('orders.manage');
    $in = validate(body(), ['status' => 'str|required|in:' . implode(',', ORDER_STATUSES), 'note' => 'str|max:500']);
    $o = change_order_status((int) $p['id'], $in['status'], $in['note'] ?? null);
    return mask_pii($o);
});

route('POST', '/admin/orders/bulk-status', function () {
    require_perm('orders.manage');
    $in = validate(body(), ['ids' => 'json|required', 'status' => 'str|required|in:' . implode(',', ORDER_STATUSES)]);
    $ok = 0; $errors = [];
    foreach (array_map('intval', $in['ids']) as $id) {
        try { change_order_status($id, $in['status']); $ok++; } catch (HttpError $e) { $errors[] = ['id' => $id, 'error' => $e->getMessage()]; }
    }
    return ['updated' => $ok, 'errors' => $errors];
});

route('POST', '/admin/orders/{id}/notes', function ($p) {
    $a = require_perm('orders.manage');
    $in = validate(body(), ['note' => 'str|required|max:2000']);
    if (!val('SELECT id FROM orders WHERE id = ?', [(int) $p['id']])) throw new HttpError(404, 'Order not found.');
    insert('order_notes', ['order_id' => (int) $p['id'], 'admin_id' => $a['id'], 'note' => $in['note']]);
    audit('order.note', 'order', $p['id'], 'Added an internal note');
    return ['ok' => true];
});

/* Record a payment (e.g. UPI received with transaction reference). */
route('POST', '/admin/orders/{id}/payments', function ($p) {
    $a = require_perm('payments.manage');
    $in = validate(body(), ['method' => 'str|required|in:COD,UPI,ONLINE,CASH,BANK', 'amount' => 'num|required|min:0.01', 'reference' => 'str|max:120',
        'status' => 'str|in:pending,success,failed', 'note' => 'str|max:500']);
    $o = one('SELECT * FROM orders WHERE id = ?', [(int) $p['id']]);
    if (!$o) throw new HttpError(404, 'Order not found.');
    if ($in['method'] === 'UPI' && empty($in['reference'])) throw new HttpError(422, 'Enter the UPI transaction reference (UTR) to record a UPI payment.', ['errors' => ['reference' => 'Required for UPI']]);
    tx(function () use ($in, $o, $a) {
        insert('payments', ['order_id' => $o['id'], 'type' => 'payment', 'method' => $in['method'], 'amount' => $in['amount'], 'status' => $in['status'] ?? 'success',
            'reference' => $in['reference'] ?? null, 'note' => $in['note'] ?? null, 'recorded_by' => $a['id']]);
        $paid = (float) val('SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ? AND type = "payment" AND status = "success"', [$o['id']]);
        $status = $paid + 0.001 >= (float) $o['total'] ? 'paid' : (($in['status'] ?? 'success') === 'failed' ? 'failed' : 'pending');
        update('orders', ['payment_status' => $status], 'id = ?', [$o['id']]);
    });
    audit('payment.record', 'order', $o['id'], "Recorded ₹{$in['amount']} {$in['method']} payment for {$o['order_no']}" . (!empty($in['reference']) ? " (ref {$in['reference']})" : ''));
    return ['ok' => true];
});

route('POST', '/admin/payments/{id}/reconcile', function ($p) {
    require_perm('payments.manage');
    $in = validate(body(), ['reconciled' => 'bool']);
    update('payments', ['reconciled' => $in['reconciled'] ?? 1], 'id = ?', [(int) $p['id']]);
    audit('payment.reconcile', 'payment', $p['id'], ($in['reconciled'] ?? 1) ? 'Marked payment as reconciled' : 'Marked payment as not reconciled');
    return ['ok' => true];
});

/* Refund: requires the refund permission AND re-entering the admin's password (authorisation). */
route('POST', '/admin/orders/{id}/refund', function ($p) {
    $a = require_perm('orders.refund');
    $in = validate(body(), ['amount' => 'num|required|min:0.01', 'method' => 'str|required|in:UPI,CASH,BANK,ONLINE', 'reference' => 'str|max:120',
        'reason' => 'str|required|max:500', 'password' => 'text|required|max:200']);
    confirm_password($a, $in['password'], 'Password is incorrect. Refund not authorised.');
    $o = one('SELECT * FROM orders WHERE id = ?', [(int) $p['id']]);
    if (!$o) throw new HttpError(404, 'Order not found.');
    $paid = (float) val('SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ? AND type = "payment" AND status = "success"', [$o['id']]);
    $refunded = (float) val('SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ? AND type = "refund" AND status = "success"', [$o['id']]);
    if ($in['amount'] > $paid - $refunded + 0.001) throw new HttpError(422, 'Refund cannot exceed the amount paid (₹' . number_format($paid - $refunded, 2) . ' refundable).');
    tx(function () use ($in, $o, $a, $paid, $refunded) {
        insert('payments', ['order_id' => $o['id'], 'type' => 'refund', 'method' => $in['method'], 'amount' => $in['amount'], 'status' => 'success',
            'reference' => $in['reference'] ?? null, 'note' => $in['reason'], 'recorded_by' => $a['id'], 'authorized_by' => $a['id']]);
        $total = $refunded + $in['amount'];
        update('orders', ['payment_status' => $total + 0.001 >= $paid ? 'refunded' : 'partially_refunded'], 'id = ?', [$o['id']]);
    });
    audit('payment.refund', 'order', $o['id'], "Refunded ₹{$in['amount']} for {$o['order_no']} via {$in['method']}: {$in['reason']}");
    notify('refund', "Refund issued: {$o['order_no']}", "₹{$in['amount']} by {$a['name']}", "#/orders/{$o['id']}", 'payments.view');
    return ['ok' => true];
});

/* Payments ledger for reconciliation. */
route('GET', '/admin/payments', function () {
    require_perm('payments.view');
    $where = ['1=1']; $args = [];
    if ($f = qp('from')) { $where[] = 'pm.created_at >= ?'; $args[] = $f . ' 00:00:00'; }
    if ($t = qp('to')) { $where[] = 'pm.created_at <= ?'; $args[] = $t . ' 23:59:59'; }
    if ($m = qp('method')) { $where[] = 'pm.method = ?'; $args[] = $m; }
    if (qp('reconciled') !== null) { $where[] = 'pm.reconciled = ?'; $args[] = (int) qp('reconciled'); }
    $w = implode(' AND ', $where);
    return ['items' => all("SELECT pm.*, o.order_no, o.customer_name, o.total AS order_total, a.name AS recorded_by_name FROM payments pm JOIN orders o ON o.id = pm.order_id
                            LEFT JOIN admin_users a ON a.id = pm.recorded_by WHERE $w ORDER BY pm.id DESC LIMIT 500", $args),
        'pending_orders' => all("SELECT id, order_no, customer_name, total, payment_method, status, created_at FROM orders WHERE payment_status = 'pending' AND status NOT IN ('cancelled','returned') ORDER BY id DESC LIMIT 200"),
        'summary' => one("SELECT COALESCE(SUM(CASE WHEN type='payment' AND status='success' THEN amount END),0) AS received,
                                 COALESCE(SUM(CASE WHEN type='refund' AND status='success' THEN amount END),0) AS refunded,
                                 COALESCE(SUM(CASE WHEN reconciled=0 AND status='success' THEN 1 END),0) AS unreconciled FROM payments pm WHERE $w", $args)];
});

/* ---------------- customers ---------------- */

route('GET', '/admin/customers', function () {
    require_perm('customers.view');
    $where = ['1=1']; $args = [];
    if ($s = qp('q')) { [$where[], $found] = search_where($s, ['c.name', 'c.city'], ['c.phone', 'c.email']); array_push($args, ...$found); }
    if ($st = qp('status')) { $where[] = 'c.status = ?'; $args[] = $st; }
    $per = min(500, max(1, (int) qp('per_page', 25))); $page = max(1, (int) qp('page', 1));
    $w = implode(' AND ', $where);
    $sorts = ['recent' => 'c.id DESC', 'spent' => 'total_spent DESC', 'orders' => 'order_count DESC', 'name' => 'c.name'];
    $order = $sorts[qp('sort', 'recent')] ?? 'c.id DESC';
    $rows = all("SELECT c.*, COUNT(o.id) AS order_count,
                   COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','returned') THEN o.total END),0) AS total_spent, MAX(o.created_at) AS last_order_at
                 FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE $w GROUP BY c.id ORDER BY $order LIMIT $per OFFSET " . (($page - 1) * $per), $args);
    return ['total' => (int) val("SELECT COUNT(*) FROM customers c WHERE $w", $args), 'items' => array_map('mask_pii', $rows)];
});

route('GET', '/admin/customers/export', function () {
    require_perm('customers.export', 'customers.pii');
    $rows = all("SELECT c.id, c.name, c.phone, c.email, c.address, c.city, c.state, c.pincode, c.status, c.created_at,
                   COUNT(o.id) AS orders, COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','returned') THEN o.total END),0) AS total_spent
                 FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id ORDER BY c.id");
    audit('customer.export', 'customer', null, 'Exported ' . count($rows) . ' customers (personal data)');
    return ['columns' => array_keys($rows[0] ?? ['id' => 1, 'name' => 1, 'phone' => 1]), 'rows' => $rows];
});

route('GET', '/admin/customers/{id}', function ($p) {
    require_perm('customers.view');
    $c = one('SELECT * FROM customers WHERE id = ?', [(int) $p['id']]);
    if (!$c) throw new HttpError(404, 'Customer not found.');
    $c = mask_pii($c);
    $c['orders'] = all('SELECT id, order_no, total, status, payment_status, payment_method, created_at FROM orders WHERE customer_id = ? ORDER BY id DESC', [$c['id']]);
    $c['stats'] = one("SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','returned') THEN total END),0) AS total_spent,
                              MIN(created_at) AS first_order, MAX(created_at) AS last_order FROM orders WHERE customer_id = ?", [$c['id']]);
    return $c;
});

route('PUT', '/admin/customers/{id}', function ($p) {
    require_perm('customers.manage');
    $in = validate(body(), ['status' => 'str|in:active,blocked', 'notes' => 'text|max:5000', 'name' => 'str|max:120'], true);
    $before = one('SELECT * FROM customers WHERE id = ?', [(int) $p['id']]);
    if (!$before) throw new HttpError(404, 'Customer not found.');
    update('customers', $in, 'id = ?', [$before['id']]);
    audit('customer.update', 'customer', $before['id'], "Updated customer {$before['name']}" . (isset($in['status']) && $in['status'] !== $before['status'] ? " (status → {$in['status']})" : ''));
    return ['ok' => true];
});
