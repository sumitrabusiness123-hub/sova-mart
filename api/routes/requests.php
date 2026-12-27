<?php
/**
 * Order requests: a customer sends a list from the catalogue, the shop agrees prices and delivery, then confirms.
 * For the main shop only. Nothing here changes stock, orders or sales reports.
 */
declare(strict_types=1);

/** What the customer sees after sending. */
function request_receipt(array $r): array
{
    $items = all('SELECT name, sku, qty, unit_price, note FROM order_request_items WHERE request_id = ? ORDER BY id', [$r['id']]);
    return ['request_no' => $r['request_no'], 'total' => (float) $r['total'], 'unpriced' => (int) $r['unpriced'], 'lines' => array_map(fn($i) => [
        'name' => $i['name'], 'sku' => $i['sku'], 'qty' => (int) $i['qty'], 'note' => $i['note'],
        'unit_price' => $i['unit_price'] === null ? null : (float) $i['unit_price'],
        'line_total' => $i['unit_price'] === null ? null : money_round($i['unit_price'] * $i['qty']),
    ], $items)];
}

route('POST', '/order-requests', function () {
    if (!requests_on()) throw new HttpError(404, 'Not found.');
    rate_limit('request:' . client_ip(), 10, 600);
    if (setting('maintenance.enabled') && !load_session()) throw new HttpError(503, 'The store is under maintenance. Please try again later.');
    $in = validate(body(), ['key' => 'str|required|max:64', 'name' => 'str|required|max:120', 'phone' => 'phone|required',
        'area' => 'str|max:120', 'note' => 'text|max:500', 'items' => 'json|required']);
    if (!preg_match('/^[A-Za-z0-9-]{20,64}$/', $in['key'])) throw new HttpError(422, 'Please reload the page and try again.');

    // The browser makes one random key per submission, so a double tap or a retry finds the request already saved.
    $hash = hash('sha256', $in['key']);
    $saved = fn() => one('SELECT * FROM order_requests WHERE submit_hash = ?', [$hash]);
    if ($r = $saved()) return request_receipt($r);

    $want = [];
    foreach ($in['items'] as $it) {
        if (!is_array($it) || !is_numeric($it['id'] ?? null) || !is_numeric($it['qty'] ?? null)) throw new HttpError(422, 'Your list could not be read. Please reload the page.');
        if ((int) $it['id'] < 1 || (int) $it['qty'] < 1) continue;
        $note = is_string($it['note'] ?? null) ? trim((string) preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $it['note'])) : '';
        $want[(int) $it['id']] = ['qty' => min(99, (int) $it['qty']), 'note' => $note === '' ? null : mb_substr($note, 0, 200),
            'seen' => is_numeric($it['price'] ?? null) ? (float) $it['price'] : null];
    }
    if (!$want) throw new HttpError(422, 'Your list is empty.');
    if (count($want) > 50) throw new HttpError(422, 'A list can have up to 50 different items. Please send the rest as a second list.');

    // Names and prices come from the database. The price the customer saw is only compared, never used.
    $byId = array_column(all('SELECT * FROM products WHERE id IN (' . in_list(array_keys($want)) . ')', array_keys($want)), null, 'id');
    $lines = []; $changes = []; $total = 0.0; $unpriced = 0;
    foreach ($want as $id => $w) {
        $p = $byId[$id] ?? null;
        if (!$p || !is_live($p)) { $changes[] = ['id' => $id, 'reason' => 'gone', 'name' => $p['name'] ?? null]; continue; }
        $price = (float) $p['selling_price'] > 0 ? effective_price($p)['price'] : null;
        if ($price === null ? $w['seen'] !== null : ($w['seen'] === null || abs($price - $w['seen']) > 0.001)) $changes[] = ['id' => $id, 'reason' => 'price', 'name' => $p['name']];
        elseif ($price !== null && (int) $p['stock'] < $w['qty']) $changes[] = ['id' => $id, 'reason' => 'stock', 'name' => $p['name'], 'stock' => max(0, (int) $p['stock'])];
        if ($price === null) $unpriced++; else $total += money_round($price * $w['qty']);
        $lines[] = ['product_id' => $id, 'name' => $p['name'], 'sku' => $p['sku'], 'qty' => $w['qty'], 'unit_price' => $price, 'note' => $w['note']];
    }
    if ($changes) throw new HttpError(409, 'Some items changed since you opened the page.', ['changes' => $changes]);

    try {
        $r = tx(function () use ($in, $hash, $lines, $total, $unpriced) {
            do { $no = 'R' . date('ymd') . str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT); }
            while (val('SELECT id FROM order_requests WHERE request_no = ?', [$no]));
            $id = insert('order_requests', ['request_no' => $no, 'submit_hash' => $hash, 'customer_name' => $in['name'], 'phone' => $in['phone'],
                'area' => $in['area'] ?? null, 'customer_note' => $in['note'] ?? null, 'total' => money_round($total), 'unpriced' => $unpriced]);
            foreach ($lines as $l) insert('order_request_items', ['request_id' => $id] + $l);
            insert('order_request_history', ['request_id' => $id, 'to_status' => 'new', 'note' => 'Sent from the catalogue']);
            return one('SELECT * FROM order_requests WHERE id = ?', [$id]);
        });
    } catch (PDOException $e) {
        if ($e->getCode() === '23000' && ($r = $saved())) return request_receipt($r); // the same submission arrived twice at once
        throw $e;
    }
    notify('request', "New order request {$r['request_no']}", count($lines) . ' item(s)' . ($unpriced ? ", $unpriced without a price" : '') . " · {$in['name']}", "#/requests/{$r['id']}", 'orders.view');
    return request_receipt($r);
});

/* ---------------- admin ---------------- */

function require_requests(string $perm): array
{
    $a = require_perm($perm);
    if (!requests_on()) throw new HttpError(404, 'Order requests are not turned on.');
    return $a;
}

function find_request(int $id, bool $lock = false): array
{
    $r = one('SELECT id, request_no, customer_name, phone, area, customer_note, status, total, unpriced, created_at, updated_at FROM order_requests WHERE id = ?' . ($lock ? ' FOR UPDATE' : ''), [$id]);
    if (!$r) throw new HttpError(404, 'Order request not found.');
    return $r;
}

route('GET', '/admin/requests', function () {
    require_perm('orders.view');
    if (in_array(site_host(), OTHER_SHOPS, true)) throw new HttpError(404, 'Not found.');
    if (!requests_on()) return ['on' => false];
    $where = ['1=1']; $args = [];
    if ($s = qp('q')) { $where[] = '(request_no LIKE ? OR customer_name LIKE ? OR phone LIKE ?)'; array_push($args, "%$s%", "%$s%", "%$s%"); }
    if ($st = qp('status')) { $where[] = 'status = ?'; $args[] = $st; }
    $w = implode(' AND ', $where); $per = 25; $page = max(1, (int) qp('page', 1));
    $rows = all("SELECT r.id, request_no, customer_name, phone, area, status, total, unpriced, created_at, (SELECT SUM(qty) FROM order_request_items i WHERE i.request_id = r.id) AS item_count
                 FROM order_requests r WHERE $w ORDER BY r.id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $args);
    return ['on' => true, 'total' => (int) val("SELECT COUNT(*) FROM order_requests WHERE $w", $args), 'page' => $page, 'per_page' => $per,
        'status_counts' => array_column(all('SELECT status, COUNT(*) n FROM order_requests GROUP BY status'), 'n', 'status'), 'items' => array_map('mask_pii', $rows)];
});

/* Turn the feature on: back up the database, then add the new tables. */
route('POST', '/admin/requests/enable', function () {
    require_perm('system.manage');
    if (in_array(site_host(), OTHER_SHOPS, true)) throw new HttpError(404, 'Not found.');
    if (requests_on()) return ['ok' => true];
    require_once __DIR__ . '/../lib/install.php';
    $backup = create_backup('beforerequests');
    run_migrations();
    cache_bust();
    audit('requests.enable', null, null, "Turned on order requests (backup $backup)");
    return ['ok' => true, 'backup' => $backup];
});

route('GET', '/admin/requests/{id}', function ($p) {
    require_requests('orders.view');
    $r = mask_pii(find_request((int) $p['id']));
    $r['items'] = all('SELECT i.*, (SELECT COALESCE(thumb_path, path) FROM product_images m WHERE m.product_id = i.product_id ORDER BY is_primary DESC, sort_order LIMIT 1) AS thumb
                       FROM order_request_items i WHERE request_id = ? ORDER BY i.id', [$r['id']]);
    $r['history'] = all('SELECT h.to_status, h.note, h.created_at, a.name AS admin_name FROM order_request_history h LEFT JOIN admin_users a ON a.id = h.admin_id WHERE request_id = ? ORDER BY h.id', [$r['id']]);
    $r['store_name'] = setting('general.store_name');
    return $r;
});

/* Agreed prices: {prices: {item id: price, or null when still open}}. The server works out the total. */
route('POST', '/admin/requests/{id}/prices', function ($p) {
    $a = require_requests('orders.manage');
    $in = validate(body(), ['prices' => 'json|required']);
    return tx(function () use ($p, $in, $a) {
        $r = find_request((int) $p['id'], true);
        if (!in_array($r['status'], ['new', 'contacted'], true)) throw new HttpError(409, 'Prices can only be changed before the request is confirmed or cancelled.');
        $total = 0.0; $unpriced = 0; $log = [];
        foreach (all('SELECT * FROM order_request_items WHERE request_id = ?', [$r['id']]) as $i) {
            $old = $i['unit_price'] === null ? null : (float) $i['unit_price']; $new = $old;
            if (array_key_exists($i['id'], $in['prices'])) {
                $v = $in['prices'][$i['id']];
                if ($v !== null && $v !== '' && (!is_numeric($v) || $v <= 0 || $v > 9999999)) throw new HttpError(422, "Enter a price above 0 for “{$i['name']}”, or leave it empty.");
                $new = $v === null || $v === '' ? null : money_round($v);
            }
            if ($new !== $old) {
                update('order_request_items', ['unit_price' => $new], 'id = ?', [$i['id']]);
                $log[] = $i['name'] . ': ' . ($old === null ? 'no price' : "₹$old") . ' → ' . ($new === null ? 'no price' : "₹$new");
            }
            if ($new === null) $unpriced++; else $total += money_round($new * $i['qty']);
        }
        if (!$log) return ['ok' => true];
        update('order_requests', ['total' => money_round($total), 'unpriced' => $unpriced], 'id = ?', [$r['id']]);
        insert('order_request_history', ['request_id' => $r['id'], 'to_status' => $r['status'], 'note' => mb_substr('Prices: ' . implode('; ', $log), 0, 500), 'admin_id' => $a['id']]);
        audit('request.prices', 'order_request', $r['id'], "Changed prices in request {$r['request_no']}");
        return ['ok' => true];
    });
});

route('POST', '/admin/requests/{id}/status', function ($p) {
    $a = require_requests('orders.manage');
    $in = validate(body(), ['status' => 'str|required|in:contacted,confirmed,cancelled', 'note' => 'str|max:500']);
    return tx(function () use ($p, $in, $a) {
        $r = find_request((int) $p['id'], true); $to = $in['status'];
        if ($r['status'] === $to) return ['ok' => true];
        if ($r['status'] === 'cancelled') throw new HttpError(409, 'A cancelled request cannot be changed.');
        if ($r['status'] === 'confirmed' && $to !== 'cancelled') throw new HttpError(409, 'A confirmed request can only be cancelled.');
        if ($to === 'confirmed' && (int) $r['unpriced'] > 0) throw new HttpError(409, 'Enter a price for every item before confirming.');
        update('order_requests', ['status' => $to], 'id = ?', [$r['id']]);
        insert('order_request_history', ['request_id' => $r['id'], 'to_status' => $to, 'note' => $in['note'] ?? null, 'admin_id' => $a['id']]);
        audit('request.status', 'order_request', $r['id'], "Request {$r['request_no']}: {$r['status']} → $to", ['status' => $r['status']], ['status' => $to]);
        return ['ok' => true];
    });
});
