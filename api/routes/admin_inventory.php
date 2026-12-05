<?php
/** Admin: inventory, stock movements, purchase entries, adjustments and stock audit. */
declare(strict_types=1);

const MOVEMENT_LABELS = [
    'opening' => 'Opening stock', 'purchase' => 'Purchase entry', 'stock_in' => 'Stock in', 'stock_out' => 'Stock out', 'sale' => 'Sale',
    'adjustment' => 'Adjustment', 'damaged' => 'Damaged', 'return' => 'Customer return', 'cancel_restore' => 'Order cancelled (restored)',
];

route('GET', '/admin/inventory', function () {
    require_perm('inventory.view');
    $costs = can_see_costs();
    $where = ['1=1']; $args = [];
    if ($s = qp('q')) { $where[] = '(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)'; array_push($args, "%$s%", "%$s%", "%$s%"); }
    if ($c = qp('category')) { $where[] = '(p.category_id = ? OR p.subcategory_id = ?)'; array_push($args, (int) $c, (int) $c); }
    $st = qp('stock');
    if ($st === 'out') $where[] = 'p.stock <= 0';
    if ($st === 'low') $where[] = 'p.stock > 0 AND p.stock <= p.min_stock';
    $rows = all('SELECT p.id, p.sku, p.barcode, p.name, p.stock, p.opening_stock, p.min_stock, p.status, p.purchase_price, p.additional_expenses, p.selling_price, c.name AS category_name,
                   (SELECT COALESCE(SUM(CASE WHEN qty > 0 THEN qty END),0) FROM stock_movements m WHERE m.product_id = p.id) AS total_in,
                   (SELECT COALESCE(-SUM(CASE WHEN qty < 0 THEN qty END),0) FROM stock_movements m WHERE m.product_id = p.id) AS total_out,
                   (SELECT MAX(created_at) FROM stock_movements m WHERE m.product_id = p.id) AS last_movement
                 FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ' . implode(' AND ', $where) . ' ORDER BY p.stock <= p.min_stock DESC, p.name', $args);
    $summary = ['products' => 0, 'units' => 0, 'value_cost' => 0.0, 'value_retail' => 0.0, 'low' => 0, 'out' => 0];
    foreach ($rows as &$r) {
        foreach (['id', 'stock', 'opening_stock', 'min_stock', 'total_in', 'total_out'] as $k) $r[$k] = (int) $r[$k];
        $cost = (float) $r['purchase_price'] + (float) $r['additional_expenses'];
        $r['state'] = $r['stock'] <= 0 ? 'out' : ($r['stock'] <= $r['min_stock'] ? 'low' : 'ok');
        $r['value_retail'] = money_round(max(0, $r['stock']) * (float) $r['selling_price']);
        $summary['products']++; $summary['units'] += max(0, $r['stock']);
        $summary['value_retail'] += $r['value_retail'];
        $summary['value_cost'] += max(0, $r['stock']) * $cost;
        if ($r['state'] === 'low') $summary['low']++;
        if ($r['state'] === 'out') $summary['out']++;
        if ($costs) $r['value_cost'] = money_round(max(0, $r['stock']) * $cost);
        else unset($r['purchase_price'], $r['additional_expenses']);
    }
    $summary['value_cost'] = $costs ? money_round($summary['value_cost']) : null;
    $summary['value_retail'] = money_round($summary['value_retail']);
    return ['summary' => $summary, 'items' => $rows];
});

route('GET', '/admin/inventory/movements', function () {
    require_perm('inventory.view');
    $where = ['1=1']; $args = [];
    if ($pid = qp('product_id')) { $where[] = 'm.product_id = ?'; $args[] = (int) $pid; }
    if ($t = qp('type')) { $where[] = 'm.type = ?'; $args[] = $t; }
    if ($f = qp('from')) { $where[] = 'm.created_at >= ?'; $args[] = $f . ' 00:00:00'; }
    if ($to = qp('to')) { $where[] = 'm.created_at <= ?'; $args[] = $to . ' 23:59:59'; }
    $per = min(500, max(1, (int) qp('per_page', 100))); $page = max(1, (int) qp('page', 1));
    $w = implode(' AND ', $where);
    return ['total' => (int) val("SELECT COUNT(*) FROM stock_movements m WHERE $w", $args), 'labels' => MOVEMENT_LABELS,
        'items' => all("SELECT m.*, p.name AS product_name, p.sku, a.name AS admin_name FROM stock_movements m JOIN products p ON p.id = m.product_id
                        LEFT JOIN admin_users a ON a.id = m.admin_id WHERE $w ORDER BY m.id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $args)];
});

/**
 * Record stock entries. Body: {type, reference, note, items: [{product_id, qty, unit_cost}]}
 * qty is always positive here; the type decides the direction.
 */
route('POST', '/admin/inventory/entries', function () {
    require_perm('inventory.manage');
    $in = validate(body(), ['type' => 'str|required|in:purchase,stock_in,stock_out,damaged,return,adjustment', 'reference' => 'str|max:120',
        'note' => 'str|max:500', 'items' => 'json|required', 'update_cost' => 'bool']);
    if (!$in['items'] || count($in['items']) > 300) throw new HttpError(422, 'Add between 1 and 300 lines.');
    if (in_array($in['type'], ['damaged', 'stock_out', 'adjustment'], true) && empty($in['note'])) throw new HttpError(422, 'Please add a note explaining this stock change.', ['errors' => ['note' => 'Required']]);
    $sign = in_array($in['type'], ['stock_out', 'damaged'], true) ? -1 : 1;
    $done = tx(function () use ($in, $sign) {
        $out = [];
        foreach ($in['items'] as $line) {
            $l = validate((array) $line, ['product_id' => 'int|required', 'qty' => 'int|required', 'unit_cost' => 'num|min:0']);
            $qty = $in['type'] === 'adjustment' ? $l['qty'] : $sign * abs($l['qty']);
            if ($qty === 0) continue;
            $bal = move_stock($l['product_id'], $in['type'], $qty, ['unit_cost' => $l['unit_cost'] ?? null, 'reference' => $in['reference'] ?? null, 'note' => $in['note'] ?? null]);
            if ($in['type'] === 'purchase' && !empty($in['update_cost']) && isset($l['unit_cost']) && can('pricing.manage')) {
                save_product($l['product_id'], ['purchase_price' => $l['unit_cost']], 'Purchase entry ' . ($in['reference'] ?? ''));
            }
            $out[] = ['product_id' => $l['product_id'], 'qty' => $qty, 'balance' => $bal];
        }
        return $out;
    });
    $label = MOVEMENT_LABELS[$in['type']];
    audit('stock.' . $in['type'], 'product', implode(',', array_column($done, 'product_id')),
        "$label: " . count($done) . ' line(s), ' . array_sum(array_map('abs', array_column($done, 'qty'))) . ' unit(s)' . (!empty($in['reference']) ? " — ref {$in['reference']}" : ''), null, $done);
    return ['lines' => $done];
});

/* Stock audit: compare counted quantities with system stock and post adjustments. */
route('POST', '/admin/inventory/audit', function () {
    require_perm('inventory.manage');
    $in = validate(body(), ['counts' => 'json|required', 'note' => 'str|max:300', 'apply' => 'bool']);
    $report = [];
    foreach ($in['counts'] as $c) {
        $c = validate((array) $c, ['product_id' => 'int|required', 'counted' => 'int|required|min:0']);
        $p = one('SELECT id, name, sku, stock, purchase_price, additional_expenses FROM products WHERE id = ?', [$c['product_id']]);
        if (!$p) continue;
        $diff = $c['counted'] - (int) $p['stock'];
        $report[] = ['product_id' => (int) $p['id'], 'name' => $p['name'], 'sku' => $p['sku'], 'system' => (int) $p['stock'], 'counted' => $c['counted'], 'difference' => $diff,
            'value_difference' => can_see_costs() ? money_round($diff * ((float) $p['purchase_price'] + (float) $p['additional_expenses'])) : null];
    }
    if (!empty($in['apply'])) {
        $ref = 'AUDIT-' . date('Ymd-Hi');
        tx(function () use ($report, $ref, $in) {
            foreach ($report as $r) if ($r['difference'] !== 0) move_stock($r['product_id'], 'adjustment', $r['difference'], ['reference' => $ref, 'note' => 'Stock audit' . (!empty($in['note']) ? ': ' . $in['note'] : '')]);
        });
        audit('stock.audit', 'product', null, "Stock audit $ref applied: " . count(array_filter($report, fn($r) => $r['difference'] !== 0)) . ' product(s) adjusted', null, $report);
    }
    return ['applied' => !empty($in['apply']), 'lines' => $report];
});
