<?php
declare(strict_types=1);

const ADMIN_PER_PAGE = 50;

function admin_dispatch(string $path): void
{
    header('Cache-Control: no-store');
    header('X-Frame-Options: DENY');
    header('X-Robots-Tag: noindex, nofollow');

    $p = substr($path, strlen('/admin')) ?: '/';
    if ((int)scalar('SELECT COUNT(*) FROM admins') === 0) {
        admin_setup();
        return;
    }
    if ($p === '/login') {
        admin_login();
        return;
    }
    if (!admin_user()) {
        redirect('admin/login');
    }
    if (is_post()) {
        csrf_check();
    }

    $m = [];
    match (true) {
        $p === '/' => admin_dashboard(),
        $p === '/logout' => admin_logout(),

        $p === '/products' => admin_products(),
        $p === '/products/new' => admin_product_form(null),
        $p === '/products/bulk' => admin_products_bulk(),
        $p === '/products/import' => admin_products_import(),
        $p === '/products/export' => admin_products_export(),
        (bool)preg_match('#^/products/(\d+)$#', $p, $m) => admin_product_form((int)$m[1]),
        (bool)preg_match('#^/products/(\d+)/delete$#', $p, $m) => admin_product_delete((int)$m[1]),
        (bool)preg_match('#^/products/(\d+)/toggle$#', $p, $m) => admin_product_toggle((int)$m[1]),
        (bool)preg_match('#^/images/(\d+)/delete$#', $p, $m) => admin_image_delete((int)$m[1]),
        (bool)preg_match('#^/images/(\d+)/main$#', $p, $m) => admin_image_main((int)$m[1]),

        $p === '/categories' => admin_categories(),
        $p === '/categories/new' => admin_category_form(null),
        (bool)preg_match('#^/categories/(\d+)$#', $p, $m) => admin_category_form((int)$m[1]),
        (bool)preg_match('#^/categories/(\d+)/delete$#', $p, $m) => admin_category_delete((int)$m[1]),

        $p === '/orders' => admin_orders(),
        $p === '/orders/export' => admin_orders_export(),
        (bool)preg_match('#^/orders/(\d+)$#', $p, $m) => admin_order((int)$m[1]),
        (bool)preg_match('#^/orders/(\d+)/print$#', $p, $m) => admin_order_print((int)$m[1]),

        $p === '/settings' => admin_settings(),
        $p === '/account' => admin_account(),
        $p === '/backup' => admin_backup(),
        default => not_found(),
    };
}

function admin_render(string $view, array $vars = []): void
{
    render('admin/' . $view, $vars, 'admin/layout');
}

function admin_user(): ?array
{
    static $user = false;
    if ($user !== false) {
        return $user;
    }
    $user = null;
    $id = (int)($_SESSION['admin_id'] ?? 0);
    if ($id) {
        $row = one('SELECT * FROM admins WHERE id = ?', [$id]);
        // Session is invalidated when the password changes.
        if ($row && hash_equals(admin_fingerprint($row), (string)($_SESSION['admin_fp'] ?? ''))) {
            $user = $row;
        }
    }
    return $user;
}

function admin_fingerprint(array $admin): string
{
    return hash('sha256', $admin['id'] . '|' . $admin['password_hash']);
}

function admin_sign_in(array $admin): void
{
    session_regenerate_id(true);
    $_SESSION['admin_id'] = (int)$admin['id'];
    $_SESSION['admin_fp'] = admin_fingerprint($admin);
}

function password_problem(string $pw, string $confirm): ?string
{
    if (strlen($pw) < 8) {
        return 'Password must be at least 8 characters.';
    }
    if ($pw !== $confirm) {
        return 'The two passwords do not match.';
    }
    return null;
}

function admin_setup(): void
{
    $error = null;
    if (is_post()) {
        csrf_check();
        $username = trim((string)($_POST['username'] ?? ''));
        $pw = (string)($_POST['password'] ?? '');
        $error = !preg_match('/^[A-Za-z0-9_.@-]{3,50}$/', $username)
            ? 'Username must be 3–50 letters, numbers or . _ - @'
            : password_problem($pw, (string)($_POST['password2'] ?? ''));
        if (!$error) {
            if ((int)scalar('SELECT COUNT(*) FROM admins') === 0) {
                $id = insert('admins', ['username' => $username, 'password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'created_at' => now()]);
                setting_save('shop_name', trim((string)($_POST['shop_name'] ?? '')) ?: 'Sova Mart');
                setting_save('whatsapp', trim((string)($_POST['whatsapp'] ?? '')));
                admin_sign_in(one('SELECT * FROM admins WHERE id = ?', [$id]));
                flash('success', 'Welcome! Your admin account is ready. Start by adding categories and products.');
            }
            redirect('admin');
        }
    }
    render('admin/setup', ['title' => 'Set up your shop', 'error' => $error], 'admin/bare');
}

function admin_login(): void
{
    if (admin_user()) {
        redirect('admin');
    }
    $error = null;
    if (is_post()) {
        csrf_check();
        $ip = client_ip();
        q('DELETE FROM login_attempts WHERE attempted_at < ?', [time() - 3600]);
        $recent = (int)scalar('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND attempted_at > ?', [$ip, time() - 900]);
        if ($recent >= 10) {
            $error = 'Too many failed attempts. Please wait 15 minutes and try again.';
        } else {
            $admin = one('SELECT * FROM admins WHERE username = ?', [trim((string)($_POST['username'] ?? ''))]);
            $pw = (string)($_POST['password'] ?? '');
            if ($admin && password_verify($pw, $admin['password_hash'])) {
                if (password_needs_rehash($admin['password_hash'], PASSWORD_DEFAULT)) {
                    update('admins', ['password_hash' => password_hash($pw, PASSWORD_DEFAULT)], (int)$admin['id']);
                    $admin = one('SELECT * FROM admins WHERE id = ?', [$admin['id']]);
                }
                q('DELETE FROM login_attempts WHERE ip = ?', [$ip]);
                admin_sign_in($admin);
                redirect('admin');
            }
            insert('login_attempts', ['ip' => $ip, 'attempted_at' => time()]);
            $error = 'Wrong username or password.';
        }
    }
    render('admin/login', ['title' => 'Admin login', 'error' => $error], 'admin/bare');
}

function admin_logout(): void
{
    if (is_post()) {
        $_SESSION = [];
        session_regenerate_id(true);
    }
    redirect('admin/login');
}

/* ---------------- Dashboard ---------------- */

function admin_dashboard(): void
{
    $today = date('Y-m-d');
    $month = date('Y-m') . '-01';
    admin_render('dashboard', [
        'title' => 'Dashboard',
        'stats' => [
            'new' => (int)scalar("SELECT COUNT(*) FROM orders WHERE status = 'new'"),
            'today' => (int)scalar('SELECT COUNT(*) FROM orders WHERE created_at >= ?', [$today]),
            'month_sales' => (float)scalar("SELECT COALESCE(SUM(total),0) FROM orders WHERE status <> 'cancelled' AND created_at >= ?", [$month]),
            'month_orders' => (int)scalar("SELECT COUNT(*) FROM orders WHERE status <> 'cancelled' AND created_at >= ?", [$month]),
            'products' => (int)scalar('SELECT COUNT(*) FROM products WHERE active = 1'),
            'categories' => (int)scalar('SELECT COUNT(*) FROM categories'),
        ],
        'recent' => all('SELECT * FROM orders ORDER BY id DESC LIMIT 10'),
        'lowStock' => all(product_select() . ' WHERE p.stock IS NOT NULL AND p.stock <= 5 AND p.active = 1 ORDER BY p.stock, p.name LIMIT 15'),
    ]);
}

/* ---------------- Products ---------------- */

function admin_products(): void
{
    $where = ['1=1'];
    $params = [];
    $term = trim((string)($_GET['q'] ?? ''));
    $cat = (string)($_GET['cat'] ?? '');
    $state = (string)($_GET['state'] ?? '');
    if ($term !== '') {
        $like = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $term) . '%';
        $where[] = "(p.name LIKE ? ESCAPE '!' OR p.sku LIKE ? ESCAPE '!')";
        array_push($params, $like, $like);
    }
    if ($cat === 'none') {
        $where[] = 'p.category_id IS NULL';
    } elseif ($cat !== '') {
        $where[] = 'p.category_id = ?';
        $params[] = (int)$cat;
    }
    match ($state) {
        'active' => $where[] = 'p.active = 1',
        'hidden' => $where[] = 'p.active = 0',
        'out' => $where[] = 'p.stock IS NOT NULL AND p.stock <= 0',
        'featured' => $where[] = 'p.featured = 1',
        default => null,
    };
    $w = implode(' AND ', $where);
    $page = max(1, (int)($_GET['page'] ?? 1));
    $total = (int)scalar("SELECT COUNT(*) FROM products p WHERE $w", $params);
    $offset = ($page - 1) * ADMIN_PER_PAGE;
    $rows = all(product_select() . " WHERE $w ORDER BY p.id DESC LIMIT " . ADMIN_PER_PAGE . " OFFSET $offset", $params);
    admin_render('products', [
        'title' => 'Products',
        'rows' => $rows,
        'total' => $total,
        'page' => $page,
        'pages' => max(1, (int)ceil($total / ADMIN_PER_PAGE)),
        'cats' => all('SELECT id, name FROM categories ORDER BY sort_order, name'),
        'catNames' => array_column(all('SELECT id, name FROM categories'), 'name', 'id'),
    ]);
}

function parse_money(string $v): ?float
{
    $v = trim(str_replace([',', '₹', ' '], '', $v));
    return $v === '' || !is_numeric($v) ? null : round((float)$v, 2);
}

function admin_product_form(?int $id): void
{
    $p = $id ? one('SELECT * FROM products WHERE id = ?', [$id]) : null;
    if ($id && !$p) {
        not_found();
    }
    $errors = [];
    if (is_post()) {
        $name = trim((string)($_POST['name'] ?? ''));
        $price = parse_money((string)($_POST['price'] ?? ''));
        $mrp = parse_money((string)($_POST['mrp'] ?? ''));
        $stockRaw = trim((string)($_POST['stock'] ?? ''));
        $catId = (int)($_POST['category_id'] ?? 0);
        if ($name === '') {
            $errors[] = 'Product name is required.';
        }
        if ($price === null || $price < 0) {
            $errors[] = 'Enter a valid selling price.';
        }
        if ($stockRaw !== '' && !preg_match('/^-?\d+$/', $stockRaw)) {
            $errors[] = 'Stock must be a whole number, or empty for unlimited.';
        }
        $data = [
            'name' => mb_substr($name, 0, 255),
            'slug' => slugify($name),
            'sku' => mb_substr(trim((string)($_POST['sku'] ?? '')), 0, 100) ?: null,
            'category_id' => $catId && one('SELECT id FROM categories WHERE id = ?', [$catId]) ? $catId : null,
            'price' => $price ?? 0,
            'mrp' => $mrp !== null && $price !== null && $mrp > $price ? $mrp : null,
            'stock' => $stockRaw === '' ? null : (int)$stockRaw,
            'description' => trim((string)($_POST['description'] ?? '')),
            'active' => isset($_POST['active']) ? 1 : 0,
            'featured' => isset($_POST['featured']) ? 1 : 0,
            'sort_order' => (int)($_POST['sort_order'] ?? 0),
            'updated_at' => now(),
        ];
        if (!$errors) {
            if ($p) {
                update('products', $data, $id);
            } else {
                $id = insert('products', $data + ['created_at' => now()]);
            }
            $next = (int)scalar('SELECT COALESCE(MAX(sort_order), 0) FROM product_images WHERE product_id = ?', [$id]);
            foreach (files_list('images') as $f) {
                try {
                    if ($path = save_upload($f, 'products')) {
                        insert('product_images', ['product_id' => $id, 'path' => $path, 'sort_order' => ++$next]);
                    }
                } catch (RuntimeException $ex) {
                    flash('error', $ex->getMessage());
                }
            }
            flash('success', 'Product saved.');
            redirect(isset($_POST['save_new']) ? 'admin/products/new' : 'admin/products/' . $id);
        }
        $p = array_merge($p ?? [], $data, ['stock_raw' => $stockRaw]);
    }
    admin_render('product_form', [
        'title' => $id ? 'Edit product' : 'Add product',
        'p' => $p,
        'id' => $id,
        'errors' => $errors,
        'images' => $id ? all('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [$id]) : [],
        'cats' => all('SELECT id, name FROM categories ORDER BY sort_order, name'),
        'defaultCat' => (int)($_GET['cat'] ?? 0),
    ]);
}

function delete_product(int $id): void
{
    foreach (all('SELECT path FROM product_images WHERE product_id = ?', [$id]) as $im) {
        delete_upload($im['path']);
    }
    q('DELETE FROM product_images WHERE product_id = ?', [$id]);
    q('DELETE FROM products WHERE id = ?', [$id]);
}

function admin_product_delete(int $id): void
{
    if (is_post()) {
        delete_product($id);
        flash('success', 'Product deleted.');
    }
    redirect('admin/products');
}

function admin_product_toggle(int $id): void
{
    if (is_post()) {
        q('UPDATE products SET active = 1 - active, updated_at = ? WHERE id = ?', [now(), $id]);
    }
    redirect(back_to('admin/products'));
}

function back_to(string $fallback): string
{
    $ref = (string)($_POST['back'] ?? '');
    return str_starts_with($ref, 'admin') && !str_contains($ref, '//') ? $ref : $fallback;
}

function admin_products_bulk(): void
{
    if (!is_post()) {
        redirect('admin/products');
    }
    $ids = array_values(array_filter(array_map('intval', (array)($_POST['ids'] ?? []))));
    $action = (string)($_POST['action'] ?? '');
    if (!$ids) {
        flash('error', 'Select at least one product first.');
        redirect(back_to('admin/products'));
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    switch ($action) {
        case 'show':
            q("UPDATE products SET active = 1 WHERE id IN ($in)", $ids);
            break;
        case 'hide':
            q("UPDATE products SET active = 0 WHERE id IN ($in)", $ids);
            break;
        case 'feature':
            q("UPDATE products SET featured = 1 WHERE id IN ($in)", $ids);
            break;
        case 'unfeature':
            q("UPDATE products SET featured = 0 WHERE id IN ($in)", $ids);
            break;
        case 'out':
            q("UPDATE products SET stock = 0 WHERE id IN ($in)", $ids);
            break;
        case 'unlimited':
            q("UPDATE products SET stock = NULL WHERE id IN ($in)", $ids);
            break;
        case 'delete':
            foreach ($ids as $id) {
                delete_product($id);
            }
            break;
        default:
            if (preg_match('/^move:(\d+)$/', $action, $mm)) {
                $cid = (int)$mm[1];
                q("UPDATE products SET category_id = ? WHERE id IN ($in)", [$cid ?: null, ...$ids]);
                break;
            }
            flash('error', 'Choose an action.');
            redirect(back_to('admin/products'));
    }
    flash('success', count($ids) . ' product(s) updated.');
    redirect(back_to('admin/products'));
}

function admin_image_delete(int $id): void
{
    $im = one('SELECT * FROM product_images WHERE id = ?', [$id]);
    if ($im && is_post()) {
        delete_upload($im['path']);
        q('DELETE FROM product_images WHERE id = ?', [$id]);
        flash('success', 'Photo removed.');
        redirect('admin/products/' . $im['product_id']);
    }
    redirect('admin/products');
}

function admin_image_main(int $id): void
{
    $im = one('SELECT * FROM product_images WHERE id = ?', [$id]);
    if ($im && is_post()) {
        $min = (int)scalar('SELECT COALESCE(MIN(sort_order), 0) FROM product_images WHERE product_id = ?', [$im['product_id']]);
        q('UPDATE product_images SET sort_order = ? WHERE id = ?', [$min - 1, $id]);
        redirect('admin/products/' . $im['product_id']);
    }
    redirect('admin/products');
}

const CSV_COLUMNS = ['id', 'name', 'category', 'price', 'mrp', 'stock', 'sku', 'description', 'active', 'featured'];

function admin_products_export(): void
{
    $cats = array_column(all('SELECT id, name FROM categories'), 'name', 'id');
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="products-' . date('Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF"); // so Excel reads ₹ and Bengali correctly
    fputcsv($out, CSV_COLUMNS);
    if (!isset($_GET['template'])) {
        foreach (all('SELECT * FROM products ORDER BY id') as $p) {
            fputcsv($out, [$p['id'], $p['name'], $cats[$p['category_id']] ?? '', $p['price'], $p['mrp'], $p['stock'], $p['sku'], $p['description'], $p['active'], $p['featured']]);
        }
    } else {
        fputcsv($out, ['', 'Remote control car', 'Remote toys', '499', '699', '10', 'RC-001', 'Rechargeable, 2.4 GHz', '1', '0']);
    }
    fclose($out);
    exit;
}

function admin_products_import(): void
{
    $report = null;
    if (is_post()) {
        $f = $_FILES['csv'] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) {
            flash('error', 'Please choose a CSV file.');
            redirect('admin/products/import');
        }
        $fh = fopen($f['tmp_name'], 'r');
        $head = fgetcsv($fh);
        if (!$head) {
            flash('error', 'The file is empty.');
            redirect('admin/products/import');
        }
        $head = array_map(fn($h) => strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string)$h))), $head);
        $col = array_flip($head);
        if (!isset($col['name'], $col['price'])) {
            flash('error', 'The first row must contain at least the column names "name" and "price". Download the template to see the format.');
            redirect('admin/products/import');
        }
        $catIds = [];
        foreach (all('SELECT id, name FROM categories') as $c) {
            $catIds[mb_strtolower(trim($c['name']))] = (int)$c['id'];
        }
        $report = ['created' => 0, 'updated' => 0, 'skipped' => [], 'cats' => 0];
        $line = 1;
        $pdo = db();
        $pdo->beginTransaction();
        try {
            while (($r = fgetcsv($fh)) !== false) {
                $line++;
                if (count(array_filter($r, fn($v) => trim((string)$v) !== '')) === 0) {
                    continue;
                }
                $get = fn(string $k) => isset($col[$k]) ? trim((string)($r[$col[$k]] ?? '')) : null;
                $name = (string)$get('name');
                $price = parse_money((string)$get('price'));
                if ($name === '' || $price === null) {
                    $report['skipped'][] = "Row $line: name or price missing";
                    continue;
                }
                $data = ['name' => mb_substr($name, 0, 255), 'slug' => slugify($name), 'price' => $price, 'updated_at' => now()];
                if (($mrp = $get('mrp')) !== null) {
                    $m = parse_money($mrp);
                    $data['mrp'] = $m !== null && $m > $price ? $m : null;
                }
                if (($stock = $get('stock')) !== null) {
                    $data['stock'] = preg_match('/^-?\d+$/', $stock) ? (int)$stock : null;
                }
                foreach (['sku', 'description'] as $k) {
                    if (($v = $get($k)) !== null) {
                        $data[$k] = $v === '' && $k === 'sku' ? null : $v;
                    }
                }
                foreach (['active', 'featured'] as $k) {
                    if (($v = $get($k)) !== null && $v !== '') {
                        $data[$k] = in_array(strtolower($v), ['1', 'yes', 'y', 'true'], true) ? 1 : 0;
                    }
                }
                if (($cn = $get('category')) !== null) {
                    if ($cn === '') {
                        $data['category_id'] = null;
                    } else {
                        $key = mb_strtolower($cn);
                        if (!isset($catIds[$key])) {
                            $catIds[$key] = insert('categories', ['name' => $cn, 'slug' => unique_cat_slug($cn), 'sort_order' => 0, 'active' => 1, 'created_at' => now()]);
                            $report['cats']++;
                        }
                        $data['category_id'] = $catIds[$key];
                    }
                }
                $existing = null;
                if (($pid = (int)$get('id')) > 0) {
                    $existing = one('SELECT id FROM products WHERE id = ?', [$pid]);
                }
                if (!$existing && !empty($data['sku'])) {
                    $existing = one('SELECT id FROM products WHERE sku = ?', [$data['sku']]);
                }
                if ($existing) {
                    update('products', $data, (int)$existing['id']);
                    $report['updated']++;
                } else {
                    insert('products', $data + ['created_at' => now(), 'active' => $data['active'] ?? 1]);
                    $report['created']++;
                }
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        fclose($fh);
    }
    admin_render('import', ['title' => 'Import products', 'report' => $report]);
}

/* ---------------- Categories ---------------- */

function unique_cat_slug(string $name, int $exceptId = 0): string
{
    $base = slugify($name, 'category');
    $slug = $base;
    $n = 2;
    while (one('SELECT id FROM categories WHERE slug = ? AND id <> ?', [$slug, $exceptId])) {
        $slug = $base . '-' . $n++;
    }
    return $slug;
}

function admin_categories(): void
{
    if (is_post() && isset($_POST['order'])) {
        foreach ((array)$_POST['order'] as $cid => $pos) {
            q('UPDATE categories SET sort_order = ? WHERE id = ?', [(int)$pos, (int)$cid]);
        }
        flash('success', 'Order saved.');
        redirect('admin/categories');
    }
    admin_render('categories', [
        'title' => 'Categories',
        'rows' => all('SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS n FROM categories c ORDER BY c.sort_order, c.name'),
        'uncategorised' => (int)scalar('SELECT COUNT(*) FROM products WHERE category_id IS NULL'),
    ]);
}

function admin_category_form(?int $id): void
{
    $c = $id ? one('SELECT * FROM categories WHERE id = ?', [$id]) : null;
    if ($id && !$c) {
        not_found();
    }
    $errors = [];
    if (is_post()) {
        $name = trim((string)($_POST['name'] ?? ''));
        if ($name === '') {
            $errors[] = 'Category name is required.';
        }
        $data = [
            'name' => mb_substr($name, 0, 200),
            'description' => trim((string)($_POST['description'] ?? '')),
            'sort_order' => (int)($_POST['sort_order'] ?? 0),
            'active' => isset($_POST['active']) ? 1 : 0,
        ];
        $slugIn = trim((string)($_POST['slug'] ?? ''));
        $data['slug'] = unique_cat_slug($slugIn !== '' ? $slugIn : $name, (int)$id);
        try {
            if ($img = save_upload($_FILES['image'] ?? ['error' => UPLOAD_ERR_NO_FILE], 'categories', 600)) {
                delete_upload($c['image'] ?? null);
                $data['image'] = $img;
            }
        } catch (RuntimeException $ex) {
            $errors[] = $ex->getMessage();
        }
        if (isset($_POST['remove_image']) && empty($data['image'])) {
            delete_upload($c['image'] ?? null);
            $data['image'] = null;
        }
        if (!$errors) {
            if ($c) {
                update('categories', $data, $id);
            } else {
                insert('categories', $data + ['created_at' => now()]);
            }
            flash('success', 'Category saved.');
            redirect('admin/categories');
        }
        $c = array_merge($c ?? [], $data);
    }
    admin_render('category_form', ['title' => $id ? 'Edit category' : 'Add category', 'c' => $c, 'id' => $id, 'errors' => $errors]);
}

function admin_category_delete(int $id): void
{
    if (is_post() && ($c = one('SELECT * FROM categories WHERE id = ?', [$id]))) {
        q('UPDATE products SET category_id = NULL WHERE category_id = ?', [$id]);
        delete_upload($c['image']);
        q('DELETE FROM categories WHERE id = ?', [$id]);
        flash('success', 'Category deleted. Its products are now uncategorised.');
    }
    redirect('admin/categories');
}

/* ---------------- Orders ---------------- */

function admin_orders(): void
{
    $where = ['1=1'];
    $params = [];
    $status = (string)($_GET['status'] ?? '');
    $term = trim((string)($_GET['q'] ?? ''));
    if (isset(ORDER_STATUSES[$status])) {
        $where[] = 'status = ?';
        $params[] = $status;
    }
    if ($term !== '') {
        $like = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $term) . '%';
        $where[] = "(code LIKE ? ESCAPE '!' OR customer_name LIKE ? ESCAPE '!' OR phone LIKE ? ESCAPE '!')";
        array_push($params, $like, $like, $like);
    }
    $w = implode(' AND ', $where);
    $page = max(1, (int)($_GET['page'] ?? 1));
    $total = (int)scalar("SELECT COUNT(*) FROM orders WHERE $w", $params);
    $offset = ($page - 1) * ADMIN_PER_PAGE;
    $counts = array_column(all('SELECT status, COUNT(*) AS n FROM orders GROUP BY status'), 'n', 'status');
    admin_render('orders', [
        'title' => 'Orders',
        'rows' => all("SELECT * FROM orders WHERE $w ORDER BY id DESC LIMIT " . ADMIN_PER_PAGE . " OFFSET $offset", $params),
        'total' => $total,
        'page' => $page,
        'pages' => max(1, (int)ceil($total / ADMIN_PER_PAGE)),
        'counts' => $counts,
        'status' => $status,
    ]);
}

function admin_order(int $id): void
{
    $o = one('SELECT * FROM orders WHERE id = ?', [$id]);
    if (!$o) {
        not_found();
    }
    if (is_post()) {
        $status = (string)($_POST['status'] ?? $o['status']);
        order_set_status($id, $status);
        q('UPDATE orders SET admin_note = ?, updated_at = ? WHERE id = ?', [trim((string)($_POST['admin_note'] ?? '')), now(), $id]);
        flash('success', 'Order updated.');
        redirect('admin/orders/' . $id);
    }
    $items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [$id]);
    $link = abs_url('order/' . $o['code'] . '?t=' . $o['token']);
    $msg = 'Hi ' . $o['customer_name'] . ', your ' . setting('shop_name') . ' order ' . $o['code'] . ' (' . money($o['total']) . ') is now: ' . status_label($o['status']) . ".\n" . $link;
    admin_render('order', [
        'title' => 'Order ' . $o['code'],
        'o' => $o,
        'items' => $items,
        'customerWa' => whatsapp_link($o['phone'], $msg),
        'link' => $link,
    ]);
}

function admin_order_print(int $id): void
{
    $o = one('SELECT * FROM orders WHERE id = ?', [$id]);
    if (!$o) {
        not_found();
    }
    echo view('admin/order_print', ['o' => $o, 'items' => all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [$id])]);
}

function admin_orders_export(): void
{
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="orders-' . date('Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, ['Order', 'Date', 'Status', 'Name', 'Phone', 'Email', 'Address', 'City', 'PIN', 'Items', 'Subtotal', 'Delivery', 'Total', 'Payment', 'Customer note', 'Admin note']);
    foreach (all('SELECT * FROM orders ORDER BY id DESC') as $o) {
        $items = all('SELECT name, qty FROM order_items WHERE order_id = ?', [$o['id']]);
        $itemsText = implode('; ', array_map(fn($i) => $i['name'] . ' x' . $i['qty'], $items));
        fputcsv($out, [$o['code'], $o['created_at'], status_label($o['status']), $o['customer_name'], $o['phone'], $o['email'], $o['address'], $o['city'], $o['pincode'], $itemsText, $o['subtotal'], $o['shipping'], $o['total'], $o['payment_method'], $o['note'], $o['admin_note']]);
    }
    fclose($out);
    exit;
}

/* ---------------- Settings & account ---------------- */

function admin_settings(): void
{
    $keys = array_keys(setting_defaults());
    $flags = ['require_address', 'allow_cod', 'allow_upi', 'allow_backorder', 'show_out_of_stock'];
    if (is_post()) {
        foreach ($keys as $k) {
            if (in_array($k, ['logo', 'banner_image'], true)) {
                continue;
            }
            if (in_array($k, $flags, true)) {
                setting_save($k, isset($_POST[$k]) ? '1' : '0');
            } elseif (array_key_exists($k, $_POST)) {
                $v = trim((string)$_POST[$k]);
                if (in_array($k, ['min_order', 'shipping_fee', 'free_shipping_above'], true)) {
                    $v = (string)(parse_money($v) ?? 0);
                }
                if ($k === 'theme_color' && !preg_match('/^#[0-9a-fA-F]{6}$/', $v)) {
                    $v = setting_defaults()['theme_color'];
                }
                if (in_array($k, ['instagram', 'facebook'], true) && $v !== '' && !preg_match('#^https?://#', $v)) {
                    $v = 'https://' . $v;
                }
                setting_save($k, $v);
            }
        }
        foreach (['logo' => 400, 'banner_image' => 1600] as $k => $size) {
            try {
                if ($path = save_upload($_FILES[$k] ?? ['error' => UPLOAD_ERR_NO_FILE], 'site', $size)) {
                    delete_upload(setting($k));
                    setting_save($k, $path);
                }
            } catch (RuntimeException $ex) {
                flash('error', $ex->getMessage());
            }
            if (isset($_POST['remove_' . $k])) {
                delete_upload(setting($k));
                setting_save($k, '');
            }
        }
        flash('success', 'Settings saved.');
        redirect('admin/settings');
    }
    admin_render('settings', ['title' => 'Shop settings']);
}

function admin_account(): void
{
    $me = admin_user();
    if (is_post()) {
        $action = (string)($_POST['action'] ?? '');
        if ($action === 'password') {
            if (!password_verify((string)($_POST['current'] ?? ''), $me['password_hash'])) {
                flash('error', 'Your current password is wrong.');
            } elseif ($err = password_problem((string)($_POST['password'] ?? ''), (string)($_POST['password2'] ?? ''))) {
                flash('error', $err);
            } else {
                update('admins', ['password_hash' => password_hash((string)$_POST['password'], PASSWORD_DEFAULT)], (int)$me['id']);
                admin_sign_in(one('SELECT * FROM admins WHERE id = ?', [$me['id']]));
                flash('success', 'Password changed. Other devices have been signed out.');
            }
        } elseif ($action === 'add') {
            $u = trim((string)($_POST['username'] ?? ''));
            if (!preg_match('/^[A-Za-z0-9_.@-]{3,50}$/', $u)) {
                flash('error', 'Username must be 3–50 letters, numbers or . _ - @');
            } elseif (one('SELECT id FROM admins WHERE username = ?', [$u])) {
                flash('error', 'That username already exists.');
            } elseif ($err = password_problem((string)($_POST['password'] ?? ''), (string)($_POST['password2'] ?? ''))) {
                flash('error', $err);
            } else {
                insert('admins', ['username' => $u, 'password_hash' => password_hash((string)$_POST['password'], PASSWORD_DEFAULT), 'created_at' => now()]);
                flash('success', "Admin “{$u}” added.");
            }
        } elseif ($action === 'remove') {
            $rid = (int)($_POST['id'] ?? 0);
            if ($rid === (int)$me['id']) {
                flash('error', 'You cannot remove your own account.');
            } else {
                q('DELETE FROM admins WHERE id = ?', [$rid]);
                flash('success', 'Admin removed.');
            }
        }
        redirect('admin/account');
    }
    admin_render('account', ['title' => 'Account & staff', 'me' => $me, 'admins' => all('SELECT id, username, created_at FROM admins ORDER BY id')]);
}

/** Download everything (except passwords) as one JSON file. */
function admin_backup(): void
{
    $data = ['app' => 'sova-mart', 'version' => APP_VERSION, 'exported_at' => now()];
    foreach (['settings', 'categories', 'products', 'product_images', 'orders', 'order_items'] as $t) {
        $data[$t] = all("SELECT * FROM $t");
    }
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="sova-mart-backup-' . date('Y-m-d') . '.json"');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}
