<?php
/**
 * Shared business logic: pricing, offers, stock, orders, public store data, scheduler.
 * Used by both the public website API and the admin API so both always agree.
 */
declare(strict_types=1);

const ORDER_STATUSES = ['new', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
const STOCK_HOLDING_STATUSES = ['confirmed', 'processing', 'packed', 'shipped', 'delivered'];

/* ---------------- pricing ---------------- */

/** Full price breakdown for a product. */
function price_breakdown(array $p): array
{
    $purchase = (float) ($p['purchase_price'] ?? 0);
    $extra = (float) ($p['additional_expenses'] ?? 0);
    $mrp = (float) ($p['mrp'] ?? 0);
    $sell = (float) ($p['selling_price'] ?? 0);
    $landed = $purchase + $extra;
    $discount = max(0, $mrp - $sell);
    $profit = $sell - $landed;
    return [
        'purchase_cost' => money_round($purchase), 'additional_expenses' => money_round($extra), 'landed_cost' => money_round($landed),
        'mrp' => money_round($mrp), 'selling_price' => money_round($sell),
        'discount_amount' => money_round($discount), 'discount_percent' => $mrp > 0 ? round($discount / $mrp * 100, 1) : 0.0,
        'gross_profit' => money_round($profit), 'profit_margin' => $sell > 0 ? round($profit / $sell * 100, 1) : 0.0,
        'markup_percent' => $landed > 0 ? round($profit / $landed * 100, 1) : 0.0,
    ];
}

/** Offers that are switched on and inside their date window right now. */
function active_offers(): array
{
    static $rows = null;
    if ($rows !== null) return $rows;
    $rows = all('SELECT * FROM offers WHERE is_active = 1 AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at >= NOW())
                 ORDER BY priority DESC, id DESC');
    foreach ($rows as &$o) $o['scope_ids'] = array_map('intval', json_decode((string) $o['scope_ids'], true) ?: []);
    return $rows;
}

/** Best active offer for a product and the resulting customer price. */
function effective_price(array $p): array
{
    $base = (float) $p['selling_price']; // 0 = no price yet: shown as "Price on request", can't be ordered
    $best = null; $bestPrice = $base;
    foreach (active_offers() as $o) {
        $applies = $o['scope'] === 'all'
            || ($o['scope'] === 'product' && in_array((int) $p['id'], $o['scope_ids'], true))
            || ($o['scope'] === 'category' && (in_array((int) $p['category_id'], $o['scope_ids'], true) || in_array((int) ($p['subcategory_id'] ?? 0), $o['scope_ids'], true)));
        if (!$applies) continue;
        $price = $o['discount_type'] === 'percent' ? $base * (1 - (float) $o['discount_value'] / 100) : $base - (float) $o['discount_value'];
        $price = max(0, round($price, 0));
        if ($price < $bestPrice) { $bestPrice = $price; $best = $o; }
    }
    return [
        'price' => money_round($bestPrice), 'regular_price' => money_round($base),
        'offer' => $best ? ['id' => (int) $best['id'], 'name' => $best['name'], 'badge' => $best['badge_text'] ?: null, 'kind' => $best['kind'], 'ends_at' => $best['ends_at']] : null,
    ];
}

/* ---------------- stock ---------------- */

/**
 * Change a product's stock and record the movement. $qty is signed (+ in, − out).
 * Locks the product row so concurrent orders can't oversell.
 */
function move_stock(int $productId, string $type, int $qty, array $opts = []): int
{
    return tx(function () use ($productId, $type, $qty, $opts) {
        $p = one('SELECT id, name, stock, min_stock FROM products WHERE id = ? FOR UPDATE', [$productId]);
        if (!$p) throw new HttpError(404, 'Product not found.');
        $new = (int) $p['stock'] + $qty;
        if ($new < 0 && empty($opts['allow_negative'])) {
            throw new HttpError(409, "Not enough stock for “{$p['name']}” (available {$p['stock']}, needed " . abs($qty) . ').');
        }
        q('UPDATE products SET stock = ? WHERE id = ?', [$new, $productId]);
        insert('stock_movements', [
            'product_id' => $productId, 'type' => $type, 'qty' => $qty, 'balance_after' => $new,
            'unit_cost' => $opts['unit_cost'] ?? null, 'reference' => $opts['reference'] ?? null, 'note' => $opts['note'] ?? null,
            'admin_id' => current_admin()['id'] ?? null,
        ]);
        if ($new <= 0) {
            notify('stock', "Out of stock: {$p['name']}", 'Stock reached 0. The product shows as sold out on the website.', '#/inventory', 'inventory.view', "oos:$productId:" . date('Y-m-d'));
        } elseif ($new <= (int) $p['min_stock'] && (int) $p['stock'] > (int) $p['min_stock']) {
            notify('stock', "Low stock: {$p['name']}", "Only $new left (alert level {$p['min_stock']}).", '#/inventory', 'inventory.view', "low:$productId:" . date('Y-m-d'));
        }
        cache_bust();
        return $new;
    });
}

/* ---------------- orders ---------------- */

function next_order_no(): string
{
    do { $no = 'SM' . date('ymd') . str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT); }
    while (val('SELECT id FROM orders WHERE order_no = ?', [$no]));
    return $no;
}

/** Validate a coupon against a subtotal. Returns [coupon row, discount amount]. */
function apply_coupon(?string $code, float $subtotal): array
{
    if (!$code) return [null, 0.0];
    $c = one('SELECT * FROM coupons WHERE code = ? AND is_active = 1', [strtoupper(trim($code))]);
    if (!$c) throw new HttpError(422, 'This coupon code is not valid.', ['errors' => ['coupon' => 'Invalid code']]);
    if ($c['starts_at'] && strtotime($c['starts_at']) > time()) throw new HttpError(422, 'This coupon is not active yet.');
    if ($c['ends_at'] && strtotime($c['ends_at']) < time()) throw new HttpError(422, 'This coupon has expired.');
    if ($c['usage_limit'] !== null && (int) $c['used_count'] >= (int) $c['usage_limit']) throw new HttpError(422, 'This coupon has been fully used.');
    if ($subtotal < (float) $c['min_order']) throw new HttpError(422, 'Add items worth ₹' . number_format((float) $c['min_order']) . ' or more to use this coupon.');
    $d = $c['discount_type'] === 'percent' ? $subtotal * (float) $c['discount_value'] / 100 : (float) $c['discount_value'];
    if ($c['max_discount'] !== null) $d = min($d, (float) $c['max_discount']);
    return [$c, money_round(min($d, $subtotal))];
}

/** Price a cart server-side (never trust prices sent by the browser). */
function price_cart(array $items, ?string $coupon): array
{
    $lines = []; $subtotal = 0.0;
    $qtyById = [];
    foreach ($items as $it) {
        $id = (int) ($it['id'] ?? 0); $qty = (int) ($it['qty'] ?? 0);
        if ($id > 0 && $qty > 0) $qtyById[$id] = min(99, ($qtyById[$id] ?? 0) + $qty);
    }
    if (!$qtyById) throw new HttpError(422, 'Your cart is empty.');
    if (count($qtyById) > 50) throw new HttpError(422, 'Too many different items in one order.');
    $rows = all('SELECT * FROM products WHERE id IN (' . in_list(array_keys($qtyById)) . ')', array_keys($qtyById));
    $byId = array_column($rows, null, 'id');
    foreach ($qtyById as $id => $qty) {
        $p = $byId[$id] ?? null;
        if (!$p || !is_live($p)) throw new HttpError(409, 'An item in your cart is no longer available. Please review your cart.', ['unavailable' => $id]);
        if ((int) $p['stock'] < $qty) throw new HttpError(409, "Only {$p['stock']} of “{$p['name']}” left in stock.", ['unavailable' => $id]);
        if ((float) $p['selling_price'] <= 0) throw new HttpError(409, "Please ask us for the price of “{$p['name']}” on WhatsApp. It can't be ordered online yet.", ['unavailable' => $id]);
        $ep = effective_price($p);
        $line = money_round($ep['price'] * $qty);
        $subtotal += $line;
        $lines[] = ['product' => $p, 'qty' => $qty, 'unit_price' => $ep['price'], 'line_total' => $line];
    }
    $subtotal = money_round($subtotal);
    [$c, $discount] = apply_coupon($coupon, $subtotal);
    $ship = setting('shipping');
    $afterDiscount = $subtotal - $discount;
    $shipping = $afterDiscount >= (float) $ship['free_above'] ? 0.0 : (float) $ship['fee'];
    return ['lines' => $lines, 'subtotal' => $subtotal, 'discount' => $discount, 'coupon' => $c, 'shipping' => money_round($shipping),
        'total' => money_round($afterDiscount + $shipping)];
}

function is_live(array $p): bool
{
    return $p['status'] === 'published' && (!$p['publish_at'] || strtotime($p['publish_at']) <= time());
}

/** Staff confirmed the order, so its name and address become the customer's saved ones, unless a later order was confirmed already. */
function save_customer_details(array $o): void
{
    if (!$o['customer_id'] || val('SELECT id FROM orders WHERE customer_id = ? AND id > ? AND confirmed_at IS NOT NULL LIMIT 1', [$o['customer_id'], $o['id']])) return;
    $new = ['name' => $o['customer_name']] + array_intersect_key($o, array_flip(['email', 'address', 'landmark', 'city', 'state', 'pincode']));
    update('customers', array_filter($new, fn($v) => $v !== null), 'id = ?', [$o['customer_id']]);
}

/** Money received and given back for an order: [paid, refunded]. */
function order_money(int $orderId): array
{
    $r = one("SELECT COALESCE(SUM(CASE WHEN type = 'payment' THEN amount END), 0) AS paid, COALESCE(SUM(CASE WHEN type = 'refund' THEN amount END), 0) AS refunded
              FROM payments WHERE order_id = ? AND status = 'success'", [$orderId]);
    return [(float) $r['paid'], (float) $r['refunded']];
}

/** Work out an order's payment status from its payments and refunds. Call with the order row locked. */
function refresh_payment_status(array $o): string
{
    [$paid, $refunded] = order_money((int) $o['id']);
    $kept = $paid - $refunded;
    if ($refunded > 0 && $kept < 0.005) $status = 'refunded';
    elseif ($kept + 0.005 > (float) $o['total']) $status = 'paid';
    elseif ($refunded > 0) $status = 'partially_refunded';
    else $status = val("SELECT status FROM payments WHERE order_id = ? AND type = 'payment' ORDER BY id DESC LIMIT 1", [$o['id']]) === 'failed' ? 'failed' : 'pending';
    update('orders', ['payment_status' => $status], 'id = ?', [$o['id']]);
    return $status;
}

/** Move an order to a new status, deducting or restoring stock as needed. */
function change_order_status(int $orderId, string $to, ?string $note = null): array
{
    if (!in_array($to, ORDER_STATUSES, true)) throw new HttpError(422, 'Unknown order status.');
    return tx(function () use ($orderId, $to, $note) {
        $o = one('SELECT * FROM orders WHERE id = ? FOR UPDATE', [$orderId]);
        if (!$o) throw new HttpError(404, 'Order not found.');
        $from = $o['status'];
        if ($from === $to) return $o;
        if (in_array($from, ['cancelled', 'returned'], true)) throw new HttpError(409, 'Cancelled or returned orders cannot be changed.');
        if ($to === 'returned' && $from !== 'delivered' && $from !== 'shipped') throw new HttpError(409, 'Only shipped or delivered orders can be returned.');
        $items = all('SELECT * FROM order_items WHERE order_id = ?', [$orderId]);
        $upd = ['status' => $to];
        if (in_array($to, STOCK_HOLDING_STATUSES, true) && !$o['stock_deducted']) {
            foreach ($items as $it) if ($it['product_id']) move_stock((int) $it['product_id'], 'sale', -(int) $it['qty'], ['reference' => $o['order_no'], 'note' => 'Order confirmed']);
            $upd['stock_deducted'] = 1;
            $upd['confirmed_at'] = $o['confirmed_at'] ?: now();
            save_customer_details($o);
        }
        if (in_array($to, ['cancelled', 'returned'], true) && $o['stock_deducted']) {
            foreach ($items as $it) if ($it['product_id']) move_stock((int) $it['product_id'], $to === 'returned' ? 'return' : 'cancel_restore', (int) $it['qty'], ['reference' => $o['order_no'], 'note' => 'Order ' . $to]);
            $upd['stock_deducted'] = 0;
        }
        if ($to === 'cancelled') $upd['cancelled_at'] = now();
        if ($to === 'delivered') {
            $upd['delivered_at'] = now();
            if ($o['payment_method'] === 'COD' && $o['payment_status'] === 'pending') {
                // Only someone who may record payments confirms the cash. Otherwise the order waits in the payments list.
                if (can('payments.manage')) {
                    insert('payments', ['order_id' => $orderId, 'type' => 'payment', 'method' => 'COD', 'amount' => money_round((float) $o['total'] - order_money($orderId)[0]), 'status' => 'success',
                        'note' => 'Cash collected on delivery (recorded automatically)', 'recorded_by' => current_admin()['id'] ?? null]);
                    $upd['payment_status'] = 'paid';
                } else notify('payment', "Cash to record: {$o['order_no']}", 'Delivered with Cash on Delivery', "#/orders/$orderId", 'payments.manage');
            }
        }
        update('orders', $upd, 'id = ?', [$orderId]);
        insert('order_status_history', ['order_id' => $orderId, 'from_status' => $from, 'to_status' => $to, 'note' => $note, 'admin_id' => current_admin()['id'] ?? null]);
        audit('order.status', 'order', $orderId, "Order {$o['order_no']}: $from → $to" . ($note ? " ($note)" : ''), ['status' => $from], ['status' => $to]);
        return one('SELECT * FROM orders WHERE id = ?', [$orderId]);
    });
}

/** Order requests (routes/requests.php): main shop only, once the owner has turned them on in the admin. */
function requests_on(): bool
{
    static $on = null;
    if (in_array(site_host(), OTHER_SHOPS, true)) return false;
    if ($on !== null) return $on;
    try { return $on = (bool) val("SELECT 1 FROM schema_migrations WHERE version = '002_order_requests'"); } catch (PDOException $e) { return $on = false; }
}

/* ---------------- public store data ---------------- */

function product_images_map(array $productIds): array
{
    if (!$productIds) return [];
    $map = [];
    foreach (all('SELECT product_id, path, thumb_path, alt FROM product_images WHERE product_id IN (' . in_list($productIds) . ') ORDER BY is_primary DESC, sort_order, id', $productIds) as $r) {
        $map[(int) $r['product_id']][] = ['src' => $r['path'], 'thumb' => $r['thumb_path'] ?: $r['path'], 'alt' => $r['alt']];
    }
    return $map;
}

/** Everything the public website needs, in one cached response. Never includes costs. */
function store_payload(bool $draft = false): array
{
    $s = settings_all($draft);
    $cats = all('SELECT id, parent_id, name, slug, description, image, emoji, color, sort_order, show_in_menu, seo_title, meta_description
                 FROM categories WHERE is_active = 1 ORDER BY sort_order, name');
    $catSlug = array_column($cats, 'slug', 'id');
    $products = all("SELECT * FROM products WHERE status = 'published' AND (publish_at IS NULL OR publish_at <= NOW()) ORDER BY is_featured DESC, updated_at DESC");
    $imgs = product_images_map(array_map(fn($p) => (int) $p['id'], $products));
    $out = []; $counts = [];
    foreach ($products as $p) {
        $ep = effective_price($p);
        $id = (int) $p['id'];
        $cat = $catSlug[$p['category_id']] ?? null;
        if ($cat) $counts[$cat] = ($counts[$cat] ?? 0) + 1;
        $sub = $catSlug[$p['subcategory_id']] ?? null;
        if ($sub) $counts[$sub] = ($counts[$sub] ?? 0) + 1;
        $out[] = [
            'id' => $p['slug'], 'pid' => $id, 'sku' => $p['sku'], 'name' => $p['name'], 'category' => $cat, 'subcategory' => $sub,
            'brand' => $p['brand'], 'description' => $p['description'], 'price' => $ep['price'], 'regular_price' => $ep['regular_price'],
            'mrp' => (float) $p['mrp'] > $ep['price'] ? (float) $p['mrp'] : null, 'offer' => $ep['offer'],
            'stock' => max(0, (int) $p['stock']), 'images' => $imgs[$id] ?? [], 'emoji' => $p['emoji'], 'age' => $p['age_group'],
            'video' => $p['video_url'], 'weight' => $p['weight_grams'], 'dimensions' => $p['dimensions'],
            'featured' => (bool) $p['is_featured'], 'bestseller' => (bool) $p['is_bestseller'], 'new' => (bool) $p['is_new'],
            'tags' => array_values(array_filter(array_map('trim', explode(',', (string) $p['tags'])))),
            'seo' => ['title' => $p['seo_title'], 'description' => $p['meta_description'], 'keywords' => $p['seo_keywords'], 'image' => $p['og_image']],
        ];
    }
    $categories = array_map(fn($c) => [
        'id' => $c['slug'], 'cid' => (int) $c['id'], 'parent' => $c['parent_id'] ? ($catSlug[$c['parent_id']] ?? null) : null,
        'name' => $c['name'], 'description' => $c['description'], 'image' => $c['image'], 'emoji' => $c['emoji'] ?: '🎁',
        'color' => $c['color'] ?: '#f3f3f7', 'menu' => (bool) $c['show_in_menu'], 'count' => $counts[$c['slug']] ?? 0,
        'seo' => ['title' => $c['seo_title'], 'description' => $c['meta_description']],
    ], $cats);
    $banners = all('SELECT id, placement, title, subtitle, image, link_url, button_text, bg_color FROM banners
                    WHERE is_active = 1 AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at >= NOW()) ORDER BY sort_order, id');
    $offers = array_map(fn($o) => ['id' => (int) $o['id'], 'name' => $o['name'], 'kind' => $o['kind'], 'badge' => $o['badge_text'],
        'banner' => $o['banner_text'], 'type' => $o['discount_type'], 'value' => (float) $o['discount_value'], 'ends_at' => $o['ends_at'],
        'scope' => $o['scope']], active_offers());
    $pay = $s['payment'];
    unset($s['payment']['online_note']);
    return [
        'version' => time(), 'preview' => $draft,
        'settings' => $s, 'categories' => $categories, 'products' => $out, 'banners' => $banners, 'offers' => $offers,
        'payment' => ['cod' => (bool) $pay['cod_enabled'], 'upi' => (bool) $pay['upi_enabled'], 'online' => (bool) $pay['online_enabled']],
    ] + (requests_on() ? ['order_requests' => true] : []);
}

/* ---------------- scheduler ---------------- */

/** Runs time-based jobs. Called from cron and, throttled, from normal requests. */
function run_scheduler(bool $force = false): array
{
    $stamp = STORAGE_DIR . '/scheduler.stamp';
    if (!$force && is_file($stamp) && filemtime($stamp) > time() - 60) return [];
    @mkdir(STORAGE_DIR, 0750, true);
    @touch($stamp);
    $done = [];
    foreach (all("SELECT s.*, p.name, p.mrp, p.selling_price, p.purchase_price FROM scheduled_price_changes s JOIN products p ON p.id = s.product_id
                  WHERE s.status = 'scheduled' AND s.run_at <= NOW() LIMIT 200") as $s) {
        tx(function () use ($s) {
            $newMrp = $s['new_mrp'] !== null ? $s['new_mrp'] : $s['mrp'];
            update('products', ['selling_price' => $s['new_price'], 'mrp' => $newMrp], 'id = ?', [$s['product_id']]);
            insert('price_history', ['product_id' => $s['product_id'], 'old_purchase' => $s['purchase_price'], 'new_purchase' => $s['purchase_price'],
                'old_mrp' => $s['mrp'], 'new_mrp' => $newMrp, 'old_price' => $s['selling_price'], 'new_price' => $s['new_price'],
                'reason' => 'Scheduled price change' . ($s['note'] ? ': ' . $s['note'] : ''), 'admin_id' => $s['created_by']]);
            update('scheduled_price_changes', ['status' => 'applied', 'applied_at' => now()], 'id = ?', [$s['id']]);
            insert('audit_logs', ['admin_name' => 'scheduler', 'action' => 'price.scheduled_apply', 'entity_type' => 'product', 'entity_id' => (string) $s['product_id'],
                'summary' => "Scheduled price applied to {$s['name']}: ₹{$s['selling_price']} → ₹{$s['new_price']}"]);
        });
        $done[] = "price:{$s['id']}";
    }
    $published = q("UPDATE products SET status = 'published' WHERE status = 'draft' AND publish_at IS NOT NULL AND publish_at <= NOW()")->rowCount();
    if ($published) {
        $done[] = "published:$published";
        insert('audit_logs', ['admin_name' => 'scheduler', 'action' => 'product.scheduled_publish', 'summary' => "$published scheduled product(s) published"]);
    }
    // Offers/banners starting or ending change what the site shows: refresh the cache at least once a minute.
    $changed = val('SELECT COUNT(*) FROM offers WHERE (starts_at BETWEEN NOW() - INTERVAL 2 MINUTE AND NOW()) OR (ends_at BETWEEN NOW() - INTERVAL 2 MINUTE AND NOW())')
        + val('SELECT COUNT(*) FROM banners WHERE (starts_at BETWEEN NOW() - INTERVAL 2 MINUTE AND NOW()) OR (ends_at BETWEEN NOW() - INTERVAL 2 MINUTE AND NOW())');
    if ($done || $changed) cache_bust();
    return $done;
}
