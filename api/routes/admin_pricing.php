<?php
/** Admin: pricing control, bulk price updates, scheduled prices, offers and coupons. */
declare(strict_types=1);

/* Pricing sheet: every product with its full cost/price breakdown. */
route('GET', '/admin/pricing', function () {
    require_perm('pricing.manage');
    $where = ['1=1']; $args = [];
    if ($c = qp('category')) { $where[] = '(p.category_id = ? OR p.subcategory_id = ?)'; array_push($args, (int) $c, (int) $c); }
    if ($s = qp('q')) { $where[] = '(p.name LIKE ? OR p.sku LIKE ?)'; array_push($args, "%$s%", "%$s%"); }
    $rows = all('SELECT p.id, p.sku, p.name, p.category_id, p.subcategory_id, p.purchase_price, p.additional_expenses, p.mrp, p.selling_price, p.status, c.name AS category_name
                 FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ' . implode(' AND ', $where) . ' ORDER BY c.name, p.name', $args);
    return array_map(function ($r) {
        $ep = effective_price($r);
        return ['id' => (int) $r['id'], 'sku' => $r['sku'], 'name' => $r['name'], 'category_name' => $r['category_name'], 'status' => $r['status'],
            'live_price' => $ep['price'], 'offer' => $ep['offer']['name'] ?? null] + price_breakdown($r);
    }, $rows);
});

/* Quick calculator used by the product form (also available to the UI offline). */
route('POST', '/admin/pricing/calculate', function () {
    require_perm('pricing.manage');
    $in = validate(body(), ['purchase_price' => 'num|min:0', 'additional_expenses' => 'num|min:0', 'mrp' => 'num|min:0', 'selling_price' => 'num|min:0',
        'markup_percent' => 'num', 'discount_percent' => 'num|min:0|max:100']);
    $landed = ($in['purchase_price'] ?? 0) + ($in['additional_expenses'] ?? 0);
    if (isset($in['markup_percent']) && !isset($in['selling_price'])) $in['selling_price'] = round($landed * (1 + $in['markup_percent'] / 100));
    if (isset($in['discount_percent']) && !isset($in['selling_price']) && !empty($in['mrp'])) $in['selling_price'] = round($in['mrp'] * (1 - $in['discount_percent'] / 100));
    return price_breakdown($in);
});

/**
 * Bulk price update.
 *  scope: all | category | products     mode: percent | fixed | markup | discount_from_mrp | round
 *  field: selling_price | mrp | purchase_price
 */
route('POST', '/admin/pricing/bulk', function () {
    require_perm('pricing.manage');
    $in = validate(body(), ['scope' => 'str|required|in:all,category,products', 'category_id' => 'int', 'ids' => 'json',
        'mode' => 'str|required|in:percent,fixed,markup,discount_from_mrp,round', 'value' => 'num', 'field' => 'str|in:selling_price,mrp,purchase_price',
        'reason' => 'str|max:200', 'preview' => 'bool']);
    $field = $in['field'] ?? 'selling_price';
    $where = '1=1'; $args = [];
    if ($in['scope'] === 'category') { if (empty($in['category_id'])) throw new HttpError(422, 'Choose a category.'); $where = '(category_id = ? OR subcategory_id = ?)'; $args = [$in['category_id'], $in['category_id']]; }
    if ($in['scope'] === 'products') { $ids = array_map('intval', $in['ids'] ?? []); if (!$ids) throw new HttpError(422, 'Choose products.'); $where = 'id IN (' . in_list($ids) . ')'; $args = $ids; }
    $v = (float) ($in['value'] ?? 0);
    $changes = [];
    foreach (all("SELECT * FROM products WHERE $where", $args) as $p) {
        $old = (float) $p[$field];
        $landed = (float) $p['purchase_price'] + (float) $p['additional_expenses'];
        $new = match ($in['mode']) {
            'percent' => $old * (1 + $v / 100),
            'fixed' => $old + $v,
            'markup' => $landed * (1 + $v / 100),
            'discount_from_mrp' => (float) $p['mrp'] * (1 - $v / 100),
            'round' => $v > 0 ? round($old / $v) * $v : round($old),
        };
        $new = max(0, round($new, $in['mode'] === 'round' ? 2 : 0));
        if ($field === 'selling_price' && (float) $p['mrp'] > 0 && $new > (float) $p['mrp']) $new = (float) $p['mrp'];
        if ($new !== $old) $changes[] = ['id' => (int) $p['id'], 'name' => $p['name'], 'old' => $old, 'new' => $new];
    }
    if (!empty($in['preview'])) return ['preview' => true, 'changes' => $changes];
    $reason = $in['reason'] ?? 'Bulk price update';
    tx(function () use ($changes, $field, $reason) {
        foreach ($changes as $c) save_product($c['id'], [$field => $c['new']], $reason);
    });
    audit('price.bulk_update', 'product', null, count($changes) . " price(s) updated: $reason");
    return ['updated' => count($changes), 'changes' => $changes];
});

/* Price history across all products. */
route('GET', '/admin/pricing/history', function () {
    require_perm('pricing.manage');
    $args = []; $w = '1=1';
    if ($pid = qp('product_id')) { $w = 'h.product_id = ?'; $args[] = (int) $pid; }
    return all("SELECT h.*, p.name AS product_name, p.sku, a.name AS admin_name FROM price_history h JOIN products p ON p.id = h.product_id
                LEFT JOIN admin_users a ON a.id = h.admin_id WHERE $w ORDER BY h.id DESC LIMIT 300", $args);
});

/* Scheduled (future) price changes. */
route('GET', '/admin/pricing/scheduled', function () {
    require_perm('pricing.manage');
    return all('SELECT s.*, p.name AS product_name, p.sku, p.selling_price AS current_price, p.mrp AS current_mrp, a.name AS admin_name
                FROM scheduled_price_changes s JOIN products p ON p.id = s.product_id LEFT JOIN admin_users a ON a.id = s.created_by
                ORDER BY (s.status = "scheduled") DESC, s.run_at DESC LIMIT 300');
});

route('POST', '/admin/pricing/scheduled', function () {
    $a = require_perm('pricing.manage');
    $in = validate(body(), ['product_ids' => 'json|required', 'new_price' => 'num|min:0', 'percent' => 'num', 'new_mrp' => 'num|min:0',
        'run_at' => 'date|required', 'note' => 'str|max:200']);
    if (strtotime($in['run_at']) <= time()) throw new HttpError(422, 'Choose a future date and time.');
    if (!isset($in['new_price']) && !isset($in['percent'])) throw new HttpError(422, 'Enter a new price or a percentage change.');
    $n = 0;
    foreach (array_map('intval', $in['product_ids']) as $pid) {
        $p = one('SELECT id, selling_price, mrp FROM products WHERE id = ?', [$pid]);
        if (!$p) continue;
        $price = isset($in['new_price']) ? $in['new_price'] : round((float) $p['selling_price'] * (1 + $in['percent'] / 100));
        insert('scheduled_price_changes', ['product_id' => $pid, 'new_price' => max(0, $price), 'new_mrp' => $in['new_mrp'] ?? null,
            'run_at' => $in['run_at'], 'note' => $in['note'] ?? null, 'created_by' => $a['id']]);
        $n++;
    }
    audit('price.schedule', 'product', null, "Scheduled $n price change(s) for {$in['run_at']}");
    return ['scheduled' => $n];
});

route('DELETE', '/admin/pricing/scheduled/{id}', function ($p) {
    require_perm('pricing.manage');
    update('scheduled_price_changes', ['status' => 'cancelled'], 'id = ? AND status = "scheduled"', [(int) $p['id']]);
    audit('price.schedule_cancel', 'scheduled_price', $p['id'], 'Cancelled a scheduled price change');
    return ['ok' => true];
});

/* ---------------- offers (automatic discounts) ---------------- */

const OFFER_RULES = [
    'name' => 'str|required|max:150', 'kind' => 'str|in:campaign,festival,flash,product,category', 'discount_type' => 'str|required|in:percent,flat',
    'discount_value' => 'num|required|min:0', 'scope' => 'str|required|in:all,category,product', 'scope_ids' => 'json',
    'starts_at' => 'date', 'ends_at' => 'date', 'is_active' => 'bool', 'badge_text' => 'str|max:40', 'banner_text' => 'str|max:200', 'priority' => 'int',
];

function offer_status(array $o): string
{
    if (!$o['is_active']) return 'inactive';
    if ($o['starts_at'] && strtotime($o['starts_at']) > time()) return 'scheduled';
    if ($o['ends_at'] && strtotime($o['ends_at']) < time()) return 'expired';
    return 'live';
}

route('GET', '/admin/offers', function () {
    require_perm('offers.manage');
    return array_map(fn($o) => $o + ['state' => offer_status($o), 'scope_ids_list' => json_decode((string) $o['scope_ids'], true) ?: []],
        all('SELECT o.*, a.name AS admin_name FROM offers o LEFT JOIN admin_users a ON a.id = o.created_by ORDER BY o.id DESC'));
});

function save_offer(?int $id, array $raw): array
{
    $in = validate($raw, OFFER_RULES, $id !== null);
    if (($in['discount_type'] ?? null) === 'percent' && ($in['discount_value'] ?? 0) > 90) throw new HttpError(422, 'Percentage discount cannot exceed 90%.');
    if (isset($in['scope_ids'])) $in['scope_ids'] = json_encode(array_values(array_map('intval', $in['scope_ids'])));
    if (!empty($in['starts_at']) && !empty($in['ends_at']) && strtotime($in['ends_at']) <= strtotime($in['starts_at'])) throw new HttpError(422, 'End date must be after the start date.');
    $before = $id ? one('SELECT * FROM offers WHERE id = ?', [$id]) : null;
    if ($id) update('offers', $in, 'id = ?', [$id]); else { $in['created_by'] = current_admin()['id']; $id = insert('offers', $in); }
    $after = one('SELECT * FROM offers WHERE id = ?', [$id]);
    audit($before ? 'offer.update' : 'offer.create', 'offer', $id, ($before ? 'Updated' : 'Created') . " offer “{$after['name']}” ({$after['discount_value']}" . ($after['discount_type'] === 'percent' ? '%' : ' ₹') . ')', $before, $after);
    cache_bust();
    return $after;
}

route('POST', '/admin/offers', function () { require_perm('offers.manage'); return save_offer(null, body()); });
route('PUT', '/admin/offers/{id}', function ($p) { require_perm('offers.manage'); return save_offer((int) $p['id'], body()); });
route('DELETE', '/admin/offers/{id}', function ($p) {
    require_perm('offers.manage');
    $o = one('SELECT * FROM offers WHERE id = ?', [(int) $p['id']]);
    if (!$o) throw new HttpError(404, 'Offer not found.');
    q('DELETE FROM offers WHERE id = ?', [$o['id']]);
    audit('offer.delete', 'offer', $o['id'], "Deleted offer “{$o['name']}”", $o, null);
    cache_bust();
    return ['ok' => true];
});

/* ---------------- coupons ---------------- */

const COUPON_RULES = [
    'code' => 'str|required|max:40', 'description' => 'str|max:200', 'discount_type' => 'str|required|in:percent,flat', 'discount_value' => 'num|required|min:0',
    'min_order' => 'num|min:0', 'max_discount' => 'num|min:0', 'usage_limit' => 'int|min:1', 'starts_at' => 'date', 'ends_at' => 'date', 'is_active' => 'bool',
];

route('GET', '/admin/coupons', function () {
    require_perm('offers.manage');
    return array_map(fn($c) => $c + ['state' => offer_status($c),
        'revenue' => (float) val('SELECT COALESCE(SUM(total),0) FROM orders WHERE coupon_code = ? AND status NOT IN ("cancelled","returned")', [$c['code']]),
        'discount_given' => (float) val('SELECT COALESCE(SUM(discount),0) FROM orders WHERE coupon_code = ? AND status NOT IN ("cancelled","returned")', [$c['code']])],
        all('SELECT * FROM coupons ORDER BY id DESC'));
});

function save_coupon(?int $id, array $raw): array
{
    $in = validate($raw, COUPON_RULES, $id !== null);
    if (isset($in['code'])) {
        $in['code'] = strtoupper(preg_replace('/[^A-Za-z0-9_-]/', '', $in['code']));
        if (strlen($in['code']) < 3) throw new HttpError(422, 'Coupon code must be at least 3 letters or numbers.');
        if (val('SELECT id FROM coupons WHERE code = ?' . ($id ? ' AND id <> ?' : ''), $id ? [$in['code'], $id] : [$in['code']])) throw new HttpError(422, 'This code already exists.');
    }
    if (($in['discount_type'] ?? null) === 'percent' && ($in['discount_value'] ?? 0) > 90) throw new HttpError(422, 'Percentage discount cannot exceed 90%.');
    $before = $id ? one('SELECT * FROM coupons WHERE id = ?', [$id]) : null;
    if ($id) update('coupons', $in, 'id = ?', [$id]); else { $in['created_by'] = current_admin()['id']; $id = insert('coupons', $in); }
    $after = one('SELECT * FROM coupons WHERE id = ?', [$id]);
    audit($before ? 'coupon.update' : 'coupon.create', 'coupon', $id, ($before ? 'Updated' : 'Created') . " coupon {$after['code']}", $before, $after);
    return $after;
}

route('POST', '/admin/coupons', function () { require_perm('offers.manage'); return save_coupon(null, body()); });
route('PUT', '/admin/coupons/{id}', function ($p) { require_perm('offers.manage'); return save_coupon((int) $p['id'], body()); });
route('DELETE', '/admin/coupons/{id}', function ($p) {
    require_perm('offers.manage');
    $c = one('SELECT * FROM coupons WHERE id = ?', [(int) $p['id']]);
    if (!$c) throw new HttpError(404, 'Coupon not found.');
    q('DELETE FROM coupons WHERE id = ?', [$c['id']]);
    audit('coupon.delete', 'coupon', $c['id'], "Deleted coupon {$c['code']}", $c, null);
    return ['ok' => true];
});
