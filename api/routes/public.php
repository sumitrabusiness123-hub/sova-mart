<?php
/** Public website endpoints (no login). */
declare(strict_types=1);

/* Store bootstrap: settings, categories, products, banners, offers. Cached; busted on every admin change. */
route('GET', '/store', function () {
    $preview = qp('preview') === '1' && load_session();
    if ($preview) {
        $data = store_payload(true);
    } else {
        $data = cache_get('store', 300);
        if (!$data) { $data = store_payload(false); cache_put('store', $data); }
    }
    $m = $data['settings']['maintenance'];
    if (!empty($m['enabled']) && !load_session()) {
        return ['maintenance' => true, 'message' => $m['message'], 'settings' => ['general' => $data['settings']['general'], 'contact' => $data['settings']['contact'], 'design' => $data['settings']['design']]];
    }
    header('Cache-Control: no-cache');
    json_out($data);
    return null;
});

route('POST', '/coupons/validate', function () {
    rate_limit('coupon:' . client_ip(), 30, 600);
    $in = validate(body(), ['code' => 'str|required|max:40', 'items' => 'json|required']);
    $cart = price_cart($in['items'], $in['code']);
    return ['code' => $cart['coupon']['code'], 'discount' => $cart['discount'], 'subtotal' => $cart['subtotal'], 'shipping' => $cart['shipping'], 'total' => $cart['total']];
});

/* Price a cart server-side (used by cart/checkout pages to show authoritative totals). */
route('POST', '/cart/price', function () {
    rate_limit('cart:' . client_ip(), 120, 600);
    $in = validate(body(), ['items' => 'json|required', 'coupon' => 'str|max:40']);
    $cart = price_cart($in['items'], $in['coupon'] ?? null);
    return ['subtotal' => $cart['subtotal'], 'discount' => $cart['discount'], 'shipping' => $cart['shipping'], 'total' => $cart['total'],
        'lines' => array_map(fn($l) => ['id' => $l['product']['slug'], 'qty' => $l['qty'], 'unit_price' => $l['unit_price'], 'line_total' => $l['line_total']], $cart['lines'])];
});

/** What the customer sees after ordering. */
function order_receipt(array $o): array
{
    return ['order_no' => $o['order_no'], 'subtotal' => (float) $o['subtotal'], 'discount' => (float) $o['discount'], 'coupon' => $o['coupon_code'],
        'shipping' => (float) $o['shipping'], 'total' => (float) $o['total'], 'payment' => $o['payment_method'],
        'lines' => array_map(fn($l) => ['name' => $l['name'], 'qty' => (int) $l['qty'], 'unit_price' => (float) $l['unit_price'], 'line_total' => (float) $l['line_total']],
            all('SELECT name, qty, unit_price, line_total FROM order_items WHERE order_id = ? ORDER BY id', [$o['id']]))];
}

/* Place an order. Prices, stock and coupon are verified on the server inside a transaction. */
route('POST', '/orders', function () {
    rate_limit('order:' . client_ip(), 10, 600);
    if (setting('maintenance.enabled') && !load_session()) throw new HttpError(503, 'The store is under maintenance. Please try again later.');
    $in = validate(body(), [
        'name' => 'str|required|max:120', 'phone' => 'phone|required', 'email' => 'email|max:190',
        'address' => 'str|required|max:500', 'landmark' => 'str|max:200', 'city' => 'str|required|max:100',
        'state' => 'str|required|max:100', 'pincode' => 'str|required|max:10', 'payment' => 'str|required|in:COD,UPI,ONLINE',
        'gift_wrap' => 'bool', 'notes' => 'str|max:1000', 'coupon' => 'str|max:40', 'items' => 'json|required', 'key' => 'str|max:64',
    ]);
    if (!preg_match('/^[1-9]\d{5}$/', $in['pincode'])) throw new HttpError(422, 'Enter a valid 6-digit pincode.', ['errors' => ['pincode' => 'Invalid']]);
    // The browser makes one random key per order, so a double tap or a retry finds the order already saved.
    // Keys are kept for a week in rate_limits, with the order's id in "hits".
    $key = $in['key'] ?? '';
    if ($key !== '' && !preg_match('/^[A-Za-z0-9-]{20,64}$/', $key)) throw new HttpError(422, 'Please reload the page and try again.');
    $bucket = $key === '' ? null : 'orderkey:' . hash('sha256', $key);
    $saved = fn() => $bucket ? one('SELECT o.* FROM rate_limits r JOIN orders o ON o.id = r.hits WHERE r.bucket = ?', [$bucket]) : null;
    if ($o = $saved()) return order_receipt($o);
    q("DELETE FROM rate_limits WHERE bucket LIKE 'orderkey:%' AND window_start < NOW() - INTERVAL 7 DAY");

    $pay = setting('payment');
    $enabled = ['COD' => $pay['cod_enabled'], 'UPI' => $pay['upi_enabled'], 'ONLINE' => $pay['online_enabled']];
    if (empty($enabled[$in['payment']])) throw new HttpError(422, 'This payment method is not available.');

    $place = function () use ($in, $bucket) {
        if ($bucket) q('INSERT INTO rate_limits (bucket, hits, window_start) VALUES (?, 0, NOW())', [$bucket]);
        $cart = price_cart($in['items'], $in['coupon'] ?? null);
        $cust = one('SELECT * FROM customers WHERE phone = ? FOR UPDATE', [$in['phone']]);
        if ($cust && $cust['status'] === 'blocked') throw new HttpError(403, 'We could not place this order. Please contact us on WhatsApp.');
        $custData = ['name' => $in['name'], 'email' => $in['email'] ?? null, 'address' => $in['address'], 'landmark' => $in['landmark'] ?? null,
            'city' => $in['city'], 'state' => $in['state'], 'pincode' => $in['pincode']];
        // Anyone can type a phone number, so an order never changes a saved customer here. Its details are saved when staff confirm it (change_order_status).
        if ($cust) $cid = (int) $cust['id'];
        else $cid = insert('customers', $custData + ['phone' => $in['phone']]);
        $no = next_order_no();
        $oid = insert('orders', [
            'order_no' => $no, 'customer_id' => $cid, 'customer_name' => $in['name'], 'phone' => $in['phone'], 'email' => $in['email'] ?? null,
            'address' => $in['address'], 'landmark' => $in['landmark'] ?? null, 'city' => $in['city'], 'state' => $in['state'], 'pincode' => $in['pincode'],
            'subtotal' => $cart['subtotal'], 'discount' => $cart['discount'], 'coupon_code' => $cart['coupon']['code'] ?? null,
            'shipping' => $cart['shipping'], 'total' => $cart['total'], 'payment_method' => $in['payment'],
            'gift_wrap' => $in['gift_wrap'] ?? 0, 'customer_notes' => $in['notes'] ?? null,
        ]);
        foreach ($cart['lines'] as $l) {
            $p = $l['product'];
            insert('order_items', ['order_id' => $oid, 'product_id' => $p['id'], 'category_id' => $p['category_id'], 'name' => $p['name'], 'sku' => $p['sku'],
                'unit_price' => $l['unit_price'], 'mrp' => $p['mrp'], 'unit_cost' => (float) $p['purchase_price'] + (float) $p['additional_expenses'],
                'qty' => $l['qty'], 'line_total' => $l['line_total']]);
        }
        // Checked again while counting, so simultaneous orders cannot go over the limit.
        if ($cart['coupon'] && !q('UPDATE coupons SET used_count = used_count + 1 WHERE id = ? AND (usage_limit IS NULL OR used_count < usage_limit)', [$cart['coupon']['id']])->rowCount()) {
            throw new HttpError(422, 'This coupon has been fully used.');
        }
        insert('order_status_history', ['order_id' => $oid, 'from_status' => null, 'to_status' => 'new', 'note' => 'Placed on website']);
        if ($bucket) q('UPDATE rate_limits SET hits = ? WHERE bucket = ?', [$oid, $bucket]);
        return one('SELECT * FROM orders WHERE id = ?', [$oid]);
    };
    try {
        $order = tx($place, 5);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000' && ($o = $saved())) return order_receipt($o); // the same order arrived twice at once
        throw $e;
    }
    notify('order', "New order {$order['order_no']}", "₹" . number_format((float) $order['total']) . " · {$in['payment']} · {$in['name']}", "#/orders/{$order['id']}", 'orders.view');
    return order_receipt($order);
});

/* Anonymous visitor counter (no personal data: a random browser id, hashed). */
route('POST', '/visit', function () {
    rate_limit('visit:' . client_ip(), 300, 600);
    $vid = preg_replace('/[^a-zA-Z0-9-]/', '', (string) (body()['vid'] ?? ''));
    if (strlen($vid) < 8) return ['ok' => true];
    $hash = hash('sha256', $vid . (string) config('app_key'));
    $new = q('INSERT IGNORE INTO visitor_days (day, visitor_hash) VALUES (CURDATE(), ?)', [$hash])->rowCount();
    q('INSERT INTO daily_stats (day, visitors, page_views) VALUES (CURDATE(), ?, 1) ON DUPLICATE KEY UPDATE visitors = visitors + ?, page_views = page_views + 1', [$new, $new]);
    return ['ok' => true];
});

/* Dynamic sitemap and robots, controlled from SEO settings. */
route('GET', '/sitemap.xml', function () {
    $base = rtrim((string) config('site_url', 'https://www.sovamart.in'), '/') . '/';
    $seo = setting('seo');
    // A second shop shows only the catalogue, so its product addresses are there.
    $catalogueOnly = in_array(site_host(), OTHER_SHOPS, true);
    $product = $base . ($catalogueOnly ? 'catalogue/?p=' : 'product.html?id=');
    $urls = $catalogueOnly ? [] : [[$base, '1.0', 'daily', null], [$base . 'shop.html', '0.9', 'daily', null]];
    if ($seo['sitemap_categories'] && !$catalogueOnly) foreach (all("SELECT c.slug, c.updated_at FROM categories c WHERE c.is_active = 1 AND EXISTS (SELECT 1 FROM products p WHERE (p.category_id = c.id OR p.subcategory_id = c.id) AND p.status = 'published' AND (p.publish_at IS NULL OR p.publish_at <= NOW()))") as $c) $urls[] = [$base . 'shop.html?cat=' . $c['slug'], '0.8', 'weekly', $c['updated_at']];
    if ($seo['sitemap_products']) foreach (all("SELECT slug, updated_at FROM products WHERE status = 'published' AND (publish_at IS NULL OR publish_at <= NOW())") as $p) $urls[] = [$product . rawurlencode($p['slug']), '0.7', 'weekly', $p['updated_at']];
    foreach (['catalogue/' => '0.8', 'about.html' => '0.5', 'contact.html' => '0.5', 'policies.html' => '0.3'] as $u => $pr) $urls[] = [$base . $u, $pr, 'monthly', null];
    // Product photos are listed too, so they can appear in Google Images.
    $imgs = [];
    foreach (all("SELECT p.slug, p.name, i.path FROM product_images i JOIN products p ON p.id = i.product_id WHERE p.status = 'published' ORDER BY i.is_primary DESC, i.sort_order") as $r) {
        $imgs[$product . rawurlencode($r['slug'])][] = [$base . $r['path'], $r['name']];
    }
    header('Content-Type: application/xml; charset=utf-8');
    echo "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:image=\"http://www.google.com/schemas/sitemap-image/1.1\">\n";
    foreach ($urls as [$loc, $pr, $cf, $mod]) {
        $im = '';
        foreach (array_slice($imgs[$loc] ?? [], 0, 10) as [$src, $title]) $im .= '<image:image><image:loc>' . htmlspecialchars($src, ENT_XML1) . '</image:loc><image:title>' . htmlspecialchars($title, ENT_XML1) . '</image:title></image:image>';
        echo '  <url><loc>' . htmlspecialchars($loc, ENT_XML1) . '</loc><lastmod>' . date('Y-m-d', $mod ? strtotime($mod) : time()) . "</lastmod><changefreq>$cf</changefreq><priority>$pr</priority>$im</url>\n";
    }
    echo "</urlset>\n";
    return null;
});

route('GET', '/robots.txt', function () {
    $seo = setting('seo');
    $base = rtrim((string) config('site_url', 'https://www.sovamart.in'), '/');
    header('Content-Type: text/plain; charset=utf-8');
    echo "User-agent: *\n";
    echo $seo['robots_index'] ? "Allow: /\nDisallow: /admin/\nDisallow: /api/\nAllow: /api/sitemap.xml\nAllow: /api/store\nDisallow: /cart.html\nDisallow: /checkout.html\nDisallow: /order-success.html\n" : "Disallow: /\n";
    if (trim((string) $seo['robots_extra']) !== '') echo trim(str_replace("\r", '', (string) $seo['robots_extra'])) . "\n";
    echo "\nSitemap: $base/sitemap.xml\n";
    return null;
});

route('GET', '/health', fn() => ['ok' => true, 'time' => now()]);

/* IndexNow key file (served at /<key>.txt). */
route('GET', '/indexnow-key/{key}', function ($p) {
    if (!hash_equals(indexnow_key(), (string) $p['key'])) throw new HttpError(404, 'Not found.');
    header('Content-Type: text/plain; charset=utf-8');
    echo indexnow_key();
    return null;
});
