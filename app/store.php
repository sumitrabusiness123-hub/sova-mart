<?php
declare(strict_types=1);

const PER_PAGE = 24;

function store_dispatch(string $path): void
{
    $m = [];
    match (true) {
        $path === '/' => store_home(),
        (bool)preg_match('#^/c/([a-z0-9-]+)$#', $path, $m) => store_category($m[1]),
        (bool)preg_match('#^/p/(\d+)(?:-[a-z0-9-]*)?$#', $path, $m) => store_product((int)$m[1]),
        $path === '/search' => store_search(),
        $path === '/cart' => store_cart(),
        $path === '/checkout' => store_checkout(),
        (bool)preg_match('#^/order/([A-Z0-9]+)$#', $path, $m) => store_order($m[1]),
        $path === '/track' => store_track(),
        $path === '/api/cart' => api_cart(),
        default => not_found(),
    };
}

/** Sorting and paging shared by category and search pages. */
function list_products(string $where, array $params, string $sort, int $page): array
{
    $order = match ($sort) {
        'price_asc' => 'p.price ASC',
        'price_desc' => 'p.price DESC',
        'new' => 'p.id DESC',
        default => 'p.featured DESC, p.sort_order, p.id DESC',
    };
    if (setting('show_out_of_stock') !== '1' && setting('allow_backorder') !== '1') {
        $where .= ' AND (p.stock IS NULL OR p.stock > 0)';
    }
    $total = (int)scalar("SELECT COUNT(*) FROM products p WHERE $where", $params);
    $offset = ($page - 1) * PER_PAGE;
    $rows = all(product_select() . " WHERE $where ORDER BY $order LIMIT " . PER_PAGE . " OFFSET $offset", $params);
    return [$rows, $total, max(1, (int)ceil($total / PER_PAGE))];
}

function current_page(): int
{
    return max(1, (int)($_GET['page'] ?? 1));
}

function current_sort(): string
{
    $s = (string)($_GET['sort'] ?? '');
    return in_array($s, ['price_asc', 'price_desc', 'new'], true) ? $s : '';
}

function store_home(): void
{
    $featured = all(product_select() . ' WHERE p.active = 1 AND p.featured = 1 ORDER BY p.sort_order, p.id DESC LIMIT 12');
    $latest = all(product_select() . ' WHERE p.active = 1 ORDER BY p.id DESC LIMIT 12');
    render('store/home', [
        'categories' => categories_active(),
        'featured' => $featured,
        'latest' => $latest,
    ]);
}

function store_category(string $slug): void
{
    $cat = one('SELECT * FROM categories WHERE slug = ? AND active = 1', [$slug]);
    if (!$cat) {
        not_found();
    }
    $sort = current_sort();
    $page = current_page();
    [$products, $total, $pages] = list_products('p.active = 1 AND p.category_id = ?', [$cat['id']], $sort, $page);
    render('store/listing', [
        'title' => $cat['name'],
        'heading' => $cat['name'],
        'intro' => $cat['description'],
        'products' => $products,
        'total' => $total,
        'pages' => $pages,
        'page' => $page,
        'sort' => $sort,
        'activeCat' => (int)$cat['id'],
    ]);
}

function store_search(): void
{
    $term = trim((string)($_GET['q'] ?? ''));
    $sort = current_sort();
    $page = current_page();
    $products = [];
    $total = 0;
    $pages = 1;
    if ($term !== '') {
        $like = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $term) . '%';
        [$products, $total, $pages] = list_products(
            "p.active = 1 AND (p.name LIKE ? ESCAPE '!' OR p.sku LIKE ? ESCAPE '!' OR p.description LIKE ? ESCAPE '!')",
            [$like, $like, $like],
            $sort,
            $page
        );
    }
    render('store/listing', [
        'title' => $term === '' ? 'Search' : 'Search: ' . $term,
        'heading' => $term === '' ? 'Search' : 'Results for “' . $term . '”',
        'intro' => '',
        'products' => $products,
        'total' => $total,
        'pages' => $pages,
        'page' => $page,
        'sort' => $sort,
        'q' => $term,
    ]);
}

function store_product(int $id): void
{
    $p = one(product_select() . ' WHERE p.id = ? AND p.active = 1', [$id]);
    if (!$p) {
        not_found();
    }
    $images = all('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [$id]);
    $cat = $p['category_id'] ? one('SELECT * FROM categories WHERE id = ?', [$p['category_id']]) : null;
    $related = $p['category_id']
        ? all(product_select() . ' WHERE p.active = 1 AND p.category_id = ? AND p.id <> ? ORDER BY p.featured DESC, p.id DESC LIMIT 8', [$p['category_id'], $id])
        : [];
    render('store/product', [
        'title' => $p['name'],
        'p' => $p,
        'images' => $images,
        'cat' => $cat,
        'related' => $related,
        'ogImage' => $p['image'] ? abs_url($p['image']) : null,
        'metaDescription' => mb_substr(trim(strip_tags((string)$p['description'])) ?: $p['name'], 0, 160),
    ]);
}

function store_cart(): void
{
    render('store/cart', ['title' => 'Your cart']);
    unset($_SESSION['old']);
}

/** Live product info for the cart (prices always come from the database). */
function api_cart(): void
{
    $ids = array_slice(array_filter(array_map('intval', explode(',', (string)($_GET['ids'] ?? '')))), 0, 200);
    if (!$ids) {
        json_out(['items' => []]);
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    $rows = all(product_select() . " WHERE p.id IN ($in) AND p.active = 1", $ids);
    $items = array_map(fn($p) => [
        'id' => (int)$p['id'],
        'name' => $p['name'],
        'price' => (float)$p['price'],
        'mrp' => $p['mrp'] !== null ? (float)$p['mrp'] : null,
        'image' => img($p['image']),
        'url' => product_url($p),
        'stock' => $p['stock'] === null || setting('allow_backorder') === '1' ? null : (int)$p['stock'],
    ], $rows);
    json_out([
        'items' => $items,
        'shipping_fee' => (float)setting('shipping_fee'),
        'free_shipping_above' => (float)setting('free_shipping_above'),
        'min_order' => (float)setting('min_order'),
    ]);
}

function store_checkout(): void
{
    if (!is_post()) {
        redirect('cart');
    }
    csrf_check();
    $in = fn(string $k, int $max = 200) => mb_substr(trim((string)($_POST[$k] ?? '')), 0, $max);
    $data = [
        'customer_name' => $in('name', 120),
        'phone' => $in('phone', 20),
        'email' => $in('email', 150),
        'address' => $in('address', 500),
        'city' => $in('city', 80),
        'pincode' => $in('pincode', 10),
        'note' => $in('note', 1000),
        'payment_method' => $in('payment', 10),
    ];
    $_SESSION['old'] = $data;

    $errors = [];
    if ($data['customer_name'] === '') {
        $errors[] = 'Please enter your name.';
    }
    $ph = digits($data['phone']);
    if (strlen($ph) < 10 || strlen($ph) > 13) {
        $errors[] = 'Please enter a valid mobile number.';
    }
    if ($data['email'] !== '' && !filter_var($data['email'], FILTER_VALIDATE_EMAIL)) {
        $errors[] = 'Please enter a valid email address, or leave it empty.';
    }
    if (setting('require_address') === '1' && $data['address'] === '') {
        $errors[] = 'Please enter your delivery address.';
    }
    $methods = array_keys(available_payment_methods());
    if (!in_array($data['payment_method'], $methods, true)) {
        $data['payment_method'] = $methods[0] ?? 'cod';
    }

    // Cart arrives as {"productId": qty}; prices are taken from the database only.
    $cart = json_decode((string)($_POST['cart'] ?? ''), true);
    $qtys = [];
    if (is_array($cart)) {
        foreach ($cart as $id => $qty) {
            $id = (int)$id;
            $qty = (int)$qty;
            if ($id > 0 && $qty > 0) {
                $qtys[$id] = min($qty, 999);
            }
        }
    }
    if (!$qtys) {
        $errors[] = 'Your cart is empty.';
    }

    $lines = [];
    $subtotal = 0.0;
    if ($qtys) {
        $ids = array_keys($qtys);
        $ph2 = implode(',', array_fill(0, count($ids), '?'));
        $products = [];
        foreach (all("SELECT * FROM products WHERE id IN ($ph2) AND active = 1", $ids) as $p) {
            $products[(int)$p['id']] = $p;
        }
        foreach ($qtys as $id => $qty) {
            $p = $products[$id] ?? null;
            if (!$p) {
                $errors[] = 'An item in your cart is no longer available. Please remove it.';
                continue;
            }
            if ($p['stock'] !== null && setting('allow_backorder') !== '1' && (int)$p['stock'] < $qty) {
                $errors[] = (int)$p['stock'] > 0
                    ? sprintf('Only %d left of “%s”. Please reduce the quantity.', (int)$p['stock'], $p['name'])
                    : sprintf('“%s” is out of stock. Please remove it.', $p['name']);
                continue;
            }
            $line = round((float)$p['price'] * $qty, 2);
            $subtotal += $line;
            $lines[] = ['product_id' => $id, 'name' => $p['name'], 'sku' => $p['sku'], 'price' => (float)$p['price'], 'qty' => $qty, 'line_total' => $line];
        }
    }
    $min = (float)setting('min_order');
    if (!$errors && $min > 0 && $subtotal < $min) {
        $errors[] = 'Minimum order value is ' . money($min) . '.';
    }
    if ($errors) {
        foreach (array_unique($errors) as $err) {
            flash('error', $err);
        }
        redirect('cart');
    }

    $fee = (float)setting('shipping_fee');
    $freeAbove = (float)setting('free_shipping_above');
    $shipping = ($fee > 0 && !($freeAbove > 0 && $subtotal >= $freeAbove)) ? $fee : 0.0;

    $pdo = db();
    $pdo->beginTransaction();
    try {
        $ts = now();
        $token = bin2hex(random_bytes(16));
        $orderId = insert('orders', $data + [
            'token' => $token,
            'subtotal' => round($subtotal, 2),
            'shipping' => $shipping,
            'total' => round($subtotal + $shipping, 2),
            'status' => 'new',
            'created_at' => $ts,
            'updated_at' => $ts,
        ]);
        $code = 'SM' . (1000 + $orderId);
        q('UPDATE orders SET code = ? WHERE id = ?', [$code, $orderId]);
        foreach ($lines as $l) {
            insert('order_items', $l + ['order_id' => $orderId]);
            q('UPDATE products SET stock = stock - ? WHERE id = ? AND stock IS NOT NULL', [$l['qty'], $l['product_id']]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    unset($_SESSION['old']);
    $_SESSION['my_orders'][$code] = $token;
    $_SESSION['clear_cart'] = true;
    redirect('order/' . $code . '?t=' . $token);
}

function available_payment_methods(): array
{
    $m = [];
    if (setting('allow_upi') === '1' && setting('upi_id') !== '') {
        $m['upi'] = PAYMENT_METHODS['upi'];
    }
    if (setting('allow_cod') === '1' || !$m) {
        $m['cod'] = PAYMENT_METHODS['cod'];
    }
    return $m;
}

function store_order(string $code): void
{
    $order = one('SELECT * FROM orders WHERE code = ?', [$code]);
    $token = (string)($_GET['t'] ?? ($_SESSION['my_orders'][$code] ?? ''));
    if (!$order || $token === '' || !hash_equals($order['token'], $token)) {
        not_found();
    }
    $_SESSION['my_orders'][$code] = $order['token'];
    $items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [$order['id']]);
    $clear = !empty($_SESSION['clear_cart']);
    unset($_SESSION['clear_cart']);
    render('store/order', [
        'title' => 'Order ' . $order['code'],
        'order' => $order,
        'items' => $items,
        'clearCart' => $clear,
        'waText' => order_whatsapp_text($order, $items) . "\n\nOrder link: " . abs_url('order/' . $order['code'] . '?t=' . $order['token']),
    ]);
}

function store_track(): void
{
    if (is_post()) {
        csrf_check();
        $code = strtoupper(trim((string)($_POST['code'] ?? '')));
        $phone = substr(digits((string)($_POST['phone'] ?? '')), -10);
        $order = $code !== '' ? one('SELECT * FROM orders WHERE code = ?', [$code]) : null;
        if ($order && $phone !== '' && substr(digits($order['phone']), -10) === $phone) {
            redirect('order/' . $order['code'] . '?t=' . $order['token']);
        }
        flash('error', 'No order found with that order number and mobile number.');
        redirect('track');
    }
    $mine = [];
    foreach (array_keys($_SESSION['my_orders'] ?? []) as $c) {
        if ($o = one('SELECT code, token, total, status, created_at FROM orders WHERE code = ?', [$c])) {
            $mine[] = $o;
        }
    }
    render('store/track', ['title' => 'Track your order', 'mine' => array_reverse($mine)]);
}
