<?php
declare(strict_types=1);

require APP_ROOT . '/lib/backup.php';

/** Admin routes. Every route except login requires a signed-in admin; every POST is CSRF-checked. */
function admin_dispatch(string $path): void
{
    header('X-Robots-Tag: noindex, nofollow');
    header('Cache-Control: no-store');
    $sub = substr($path, strlen('/admin')) ?: '/';

    if ($sub === '/login') {
        admin_login();
        return;
    }
    if ($sub === '/logout') {
        if (is_post()) {
            verify_csrf();
            logout_admin();
            flash('success', 'You have been signed out.');
        }
        redirect('/admin/login');
    }

    $admin = require_admin();
    if (is_post()) {
        verify_csrf();
    }

    $routes = [
        '#^/$#' => fn() => redirect('/admin/dashboard'),
        '#^/dashboard$#' => fn() => admin_dashboard(),
        '#^/products$#' => fn() => admin_products(),
        '#^/products/new$#' => fn() => admin_product_form(null),
        '#^/products/(\d+)$#' => fn($m) => admin_product_form((int) $m[1]),
        '#^/products/(\d+)/delete$#' => fn($m) => admin_product_delete((int) $m[1]),
        '#^/products/(\d+)/toggle$#' => fn($m) => admin_product_toggle((int) $m[1]),
        '#^/products/bulk$#' => fn() => admin_products_bulk(),
        '#^/gallery$#' => fn() => admin_gallery(),
        '#^/enquiries$#' => fn() => admin_enquiries(),
        '#^/enquiries/export$#' => fn() => admin_enquiries_export(),
        '#^/enquiries/(\d+)$#' => fn($m) => admin_enquiry((int) $m[1]),
        '#^/enquiries/(\d+)/delete$#' => fn($m) => admin_enquiry_delete((int) $m[1]),
        '#^/content$#' => fn() => redirect('/admin/content/general'),
        '#^/content/([a-z]+)$#' => fn($m) => admin_content($m[1]),
        '#^/profile$#' => fn() => admin_profile($admin),
        '#^/backup$#' => fn() => admin_backup(),
        '#^/(categories|banners|faqs|festivals)$#' => fn($m) => admin_resource_list($m[1]),
        '#^/(categories|banners|faqs|festivals)/new$#' => fn($m) => admin_resource_form($m[1], null),
        '#^/(categories|banners|faqs|festivals)/(\d+)$#' => fn($m) => admin_resource_form($m[1], (int) $m[2]),
        '#^/(categories|banners|faqs|festivals)/(\d+)/delete$#' => fn($m) => admin_resource_delete($m[1], (int) $m[2]),
    ];
    foreach ($routes as $re => $handler) {
        if (preg_match($re, $sub, $m)) {
            $handler($m);
            return;
        }
    }
    http_response_code(404);
    admin_render('Not found', '<div class="panel"><p>This admin page does not exist.</p><a class="btn" href="/admin/dashboard">Back to dashboard</a></div>');
}

function admin_render(string $title, string $content, string $section = ''): void
{
    header('Content-Type: text/html; charset=utf-8');
    echo view('admin/layout', ['title' => $title, 'content' => $content, 'section' => $section, 'admin' => current_admin()]);
}

function admin_view(string $name, array $vars = []): string
{
    return view('admin/' . $name, $vars);
}

/** Only POST may change data. */
function require_post(): void
{
    if (!is_post()) {
        http_response_code(405);
        exit('Method not allowed');
    }
}

function int_post(string $k, int $default = 0): int
{
    $v = post($k);
    return preg_match('/^-?\d{1,9}$/', $v) ? (int) $v : $default;
}

/* ---------- Login ---------- */

function admin_login(): void
{
    if (current_admin()) {
        redirect('/admin/dashboard');
    }
    $error = '';
    if (is_post()) {
        verify_csrf();
        $u = mb_substr(post('username'), 0, 60);
        $p = (string) ($_POST['password'] ?? '');
        if (login_blocked($u)) {
            $error = 'Too many failed attempts. Please wait 15 minutes and try again.';
        } elseif ($u === '' || $p === '' || !attempt_login($u, $p)) {
            usleep(random_int(200000, 500000));
            $error = 'Incorrect username or password.';
        } else {
            redirect('/admin/dashboard');
        }
    }
    $noAdmins = false;
    try {
        $noAdmins = (int) db_value('SELECT COUNT(*) FROM admins') === 0;
    } catch (PDOException) {
        $noAdmins = true;
    }
    header('Content-Type: text/html; charset=utf-8');
    echo view('admin/login', ['error' => $error, 'noAdmins' => $noAdmins]);
}

/* ---------- Dashboard ---------- */

function admin_dashboard(): void
{
    $stats = [
        'products' => (int) db_value('SELECT COUNT(*) FROM products'),
        'published' => (int) db_value('SELECT COUNT(*) FROM products WHERE is_published = 1'),
        'unpublished' => (int) db_value('SELECT COUNT(*) FROM products WHERE is_published = 0'),
        'featured' => (int) db_value('SELECT COUNT(*) FROM products WHERE is_featured = 1 AND is_published = 1'),
        'enquiries' => (int) db_value("SELECT COUNT(*) FROM enquiries WHERE status <> 'spam'"),
        'new_enquiries' => (int) db_value("SELECT COUNT(*) FROM enquiries WHERE status = 'new'"),
        'enquiries_30' => (int) db_value("SELECT COUNT(*) FROM enquiries WHERE status <> 'spam' AND created_at > ?", [date('Y-m-d H:i:s', time() - 30 * 86400)]),
        'categories' => (int) db_value('SELECT COUNT(*) FROM categories WHERE is_active = 1'),
        'gallery' => (int) db_value('SELECT COUNT(*) FROM gallery WHERE is_published = 1'),
    ];
    $recent = db_all("SELECT e.*, p.name AS product_name FROM enquiries e LEFT JOIN products p ON p.id = e.product_id WHERE e.status <> 'spam' ORDER BY e.id DESC LIMIT 8");
    $checklist = [
        ['Upload your logo', setting('logo') !== '', '/admin/content/general'],
        ['Add homepage banner photos', (int) db_value('SELECT COUNT(*) FROM banners WHERE is_active = 1') > 0 || setting('hero_image') !== '', '/admin/banners'],
        ['Add your products with photos', $stats['published'] > 0, '/admin/products/new'],
        ['Add gallery photos', $stats['gallery'] > 0, '/admin/gallery'],
        ['Add your shop photo to the About page', setting('about_image') !== '', '/admin/content/about'],
        ['Add your full address / PIN code and Google Maps link', setting('postal_code') !== '' && setting('map_link') !== '', '/admin/content/contact'],
        ['Add business email (optional)', setting('email') !== '', '/admin/content/contact'],
        ['Enter verified licence details', setting('licence_number') !== '', '/admin/content/legal'],
        ['Connect Google Analytics 4 (optional)', setting('ga4_id') !== '', '/admin/content/seo'],
    ];
    admin_render('Dashboard', admin_view('dashboard', ['stats' => $stats, 'recent' => $recent, 'checklist' => $checklist]), 'dashboard');
}

/* ---------- Products ---------- */

function admin_products(): void
{
    $q = mb_substr(query('q'), 0, 80);
    $cat = (int) query('category');
    $status = query('status');
    $where = [];
    $params = [];
    if ($q !== '') {
        $where[] = 'p.name LIKE ?';
        $params[] = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $q) . '%';
    }
    if ($cat > 0) {
        $where[] = 'p.category_id = ?';
        $params[] = $cat;
    }
    $statusSql = ['published' => 'p.is_published = 1', 'unpublished' => 'p.is_published = 0', 'featured' => 'p.is_featured = 1', 'unavailable' => "p.availability = 'out_of_stock'"];
    if (isset($statusSql[$status])) {
        $where[] = $statusSql[$status];
    }
    $sql = 'SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id'
        . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY p.sort_order, p.id DESC LIMIT 500';
    admin_render('Products', admin_view('products', [
        'products' => db_all($sql, $params),
        'categories' => db_all('SELECT id, name FROM categories ORDER BY sort_order, name'),
        'q' => $q, 'cat' => $cat, 'status' => $status,
    ]), 'products');
}

function admin_product_form(?int $id): void
{
    $product = $id ? db_one('SELECT * FROM products WHERE id = ?', [$id]) : null;
    if ($id && !$product) {
        not_found();
    }
    $errors = [];
    if (is_post()) {
        $data = [
            'name' => mb_substr(post('name'), 0, 160),
            'category_id' => int_post('category_id') ?: null,
            'short_description' => mb_substr(post('short_description'), 0, 300),
            'description' => mb_substr(post('description'), 0, 20000),
            'pack_size' => mb_substr(post('pack_size'), 0, 80),
            'price' => post('price'),
            'price_unit' => mb_substr(post('price_unit'), 0, 40),
            'show_price' => post('show_price') === '1' ? 1 : 0,
            'availability' => array_key_exists(post('availability'), availability_labels()) ? post('availability') : 'available',
            'is_green' => post('is_green') === '1' ? 1 : 0,
            'is_published' => post('is_published') === '1' ? 1 : 0,
            'is_featured' => post('is_featured') === '1' ? 1 : 0,
            'sort_order' => int_post('sort_order'),
            'seo_title' => mb_substr(post('seo_title'), 0, 160),
            'seo_description' => mb_substr(post('seo_description'), 0, 300),
        ];
        $slugIn = slugify(post('slug') !== '' ? post('slug') : $data['name']);
        if (mb_strlen($data['name']) < 2) {
            $errors['name'] = 'Enter a product name.';
        }
        if ($data['category_id'] !== null && !db_value('SELECT id FROM categories WHERE id = ?', [$data['category_id']])) {
            $errors['category_id'] = 'Choose a valid category.';
        }
        if ($data['price'] === '') {
            $data['price'] = null;
        } elseif (!preg_match('/^\d{1,8}(\.\d{1,2})?$/', $data['price'])) {
            $errors['price'] = 'Enter a price like 250 or 250.50, or leave it blank.';
        }
        $newImage = null;
        $extra = [];
        if (!$errors) {
            try {
                $newImage = optional_image_upload('image', 'products');
                foreach (array_slice(uploaded_files_list('gallery_images'), 0, 12) as $f) {
                    $extra[] = store_uploaded_image($f, 'products');
                }
            } catch (RuntimeException $ex) {
                $errors['image'] = $ex->getMessage();
            }
        }
        if (!$errors) {
            $now = date('Y-m-d H:i:s');
            $data['slug'] = unique_slug('products', $slugIn, $id);
            $data['updated_at'] = $now;
            if ($newImage) {
                if ($product) {
                    delete_uploaded_image($product['image']);
                }
                $data['image'] = $newImage;
            } elseif ($product && post('remove_image') === '1') {
                delete_uploaded_image($product['image']);
                $data['image'] = null;
            }
            if ($product) {
                db_update('products', $data, $id);
            } else {
                $data['created_at'] = $now;
                $id = db_insert('products', $data);
            }
            $sort = (int) db_value('SELECT COALESCE(MAX(sort_order), 0) FROM product_images WHERE product_id = ?', [$id]);
            foreach ($extra as $img) {
                db_insert('product_images', ['product_id' => $id, 'image' => $img, 'sort_order' => ($sort += 10)]);
            }
            foreach ($_POST['delete_images'] ?? [] as $imgId) {
                $img = db_one('SELECT * FROM product_images WHERE id = ? AND product_id = ?', [(int) $imgId, $id]);
                if ($img) {
                    delete_uploaded_image($img['image']);
                    db_exec('DELETE FROM product_images WHERE id = ?', [$img['id']]);
                }
            }
            flash('success', 'Product saved.' . ($data['is_published'] ? '' : ' It is not published yet, so visitors cannot see it.'));
            redirect(post('after') === 'new' ? '/admin/products/new' : '/admin/products/' . $id);
        }
        foreach (array_merge([$newImage], $extra) as $orphan) {
            delete_uploaded_image($orphan);
        }
        $product = array_merge($product ?? [], $data, ['slug' => $slugIn, 'price' => post('price')]);
    }
    admin_render($id ? 'Edit product' : 'Add product', admin_view('product-form', [
        'product' => $product,
        'id' => $id,
        'errors' => $errors,
        'categories' => db_all('SELECT id, name FROM categories ORDER BY sort_order, name'),
        'images' => $id ? db_all('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [$id]) : [],
    ]), 'products');
}

function admin_product_delete(int $id): void
{
    require_post();
    $p = db_one('SELECT * FROM products WHERE id = ?', [$id]);
    if ($p) {
        foreach (db_all('SELECT image FROM product_images WHERE product_id = ?', [$id]) as $img) {
            delete_uploaded_image($img['image']);
        }
        delete_uploaded_image($p['image']);
        db_exec('DELETE FROM products WHERE id = ?', [$id]);
        flash('success', 'Product “' . $p['name'] . '” deleted.');
    }
    redirect('/admin/products');
}

function admin_product_toggle(int $id): void
{
    require_post();
    $field = post('field');
    if (in_array($field, ['is_published', 'is_featured'], true)) {
        db_exec("UPDATE products SET {$field} = 1 - {$field}, updated_at = NOW() WHERE id = ?", [$id]);
    }
    redirect(safe_url(post('back')) ?: '/admin/products');
}

function admin_products_bulk(): void
{
    require_post();
    $ids = array_values(array_filter(array_map('intval', (array) ($_POST['ids'] ?? []))));
    $action = post('action');
    $map = ['publish' => 'is_published = 1', 'unpublish' => 'is_published = 0', 'feature' => 'is_featured = 1', 'unfeature' => 'is_featured = 0', 'available' => "availability = 'available'", 'unavailable' => "availability = 'out_of_stock'"];
    if ($ids && isset($map[$action])) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        db_exec("UPDATE products SET {$map[$action]}, updated_at = NOW() WHERE id IN ({$in})", $ids);
        flash('success', count($ids) . ' product(s) updated.');
    } elseif ($ids && $action === 'delete') {
        foreach ($ids as $id) {
            $p = db_one('SELECT image FROM products WHERE id = ?', [$id]);
            if (!$p) {
                continue;
            }
            foreach (db_all('SELECT image FROM product_images WHERE product_id = ?', [$id]) as $img) {
                delete_uploaded_image($img['image']);
            }
            delete_uploaded_image($p['image']);
            db_exec('DELETE FROM products WHERE id = ?', [$id]);
        }
        flash('success', count($ids) . ' product(s) deleted.');
    } else {
        flash('error', 'Select at least one product and an action.');
    }
    redirect(safe_url(post('back')) ?: '/admin/products');
}

/* ---------- Gallery ---------- */

function admin_gallery(): void
{
    if (is_post()) {
        $action = post('action');
        if ($action === 'upload') {
            $files = array_slice(uploaded_files_list('images'), 0, 30);
            $album = mb_substr(post('album'), 0, 80);
            $ok = 0;
            $fail = [];
            $sort = (int) db_value('SELECT COALESCE(MAX(sort_order), 0) FROM gallery');
            foreach ($files as $f) {
                try {
                    $path = store_uploaded_image($f, 'gallery');
                    $title = mb_substr(trim((string) preg_replace('/[_-]+/', ' ', pathinfo((string) $f['name'], PATHINFO_FILENAME))), 0, 160);
                    if (post('use_filenames') !== '1' || preg_match('/^(img|dsc|image|photo|wa|whatsapp|pxl)?[\s\d]*$/i', $title)) {
                        $title = '';
                    }
                    db_insert('gallery', ['title' => $title, 'album' => $album, 'image' => $path, 'sort_order' => ($sort += 10), 'is_published' => 1, 'created_at' => date('Y-m-d H:i:s')]);
                    $ok++;
                } catch (RuntimeException $ex) {
                    $fail[] = $f['name'] . ': ' . $ex->getMessage();
                }
            }
            if ($ok) {
                flash('success', "{$ok} photo(s) added to the gallery.");
            }
            foreach ($fail as $msg) {
                flash('error', $msg);
            }
            if (!$files) {
                flash('error', 'Choose one or more photos to upload.');
            }
        } elseif ($action === 'save') {
            foreach ((array) ($_POST['items'] ?? []) as $id => $item) {
                if (!is_array($item)) {
                    continue;
                }
                db_exec('UPDATE gallery SET title = ?, album = ?, sort_order = ?, is_published = ? WHERE id = ?', [
                    mb_substr(trim((string) ($item['title'] ?? '')), 0, 160),
                    mb_substr(trim((string) ($item['album'] ?? '')), 0, 80),
                    (int) ($item['sort_order'] ?? 0),
                    !empty($item['is_published']) ? 1 : 0,
                    (int) $id,
                ]);
            }
            flash('success', 'Gallery saved.');
        } elseif ($action === 'delete') {
            $g = db_one('SELECT * FROM gallery WHERE id = ?', [int_post('id')]);
            if ($g) {
                delete_uploaded_image($g['image']);
                db_exec('DELETE FROM gallery WHERE id = ?', [$g['id']]);
                flash('success', 'Photo deleted.');
            }
        }
        redirect('/admin/gallery');
    }
    admin_render('Gallery', admin_view('gallery', [
        'items' => db_all('SELECT * FROM gallery ORDER BY sort_order, id DESC'),
        'albums' => array_column(db_all("SELECT DISTINCT album FROM gallery WHERE album <> '' ORDER BY album"), 'album'),
    ]), 'gallery');
}

/* ---------- Enquiries ---------- */

function enquiry_filters(): array
{
    $q = mb_substr(query('q'), 0, 80);
    $status = query('status');
    $from = query('from');
    $to = query('to');
    $where = [];
    $params = [];
    if ($q !== '') {
        $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $q) . '%';
        $where[] = '(e.name LIKE ? OR e.mobile LIKE ? OR e.email LIKE ? OR e.subject LIKE ? OR e.message LIKE ?)';
        array_push($params, $like, $like, $like, $like, $like);
    }
    if (isset(enquiry_statuses()[$status])) {
        $where[] = 'e.status = ?';
        $params[] = $status;
    } else {
        $status = '';
        $where[] = "e.status <> 'spam'";
    }
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) {
        $where[] = 'e.created_at >= ?';
        $params[] = $from . ' 00:00:00';
    } else {
        $from = '';
    }
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)) {
        $where[] = 'e.created_at <= ?';
        $params[] = $to . ' 23:59:59';
    } else {
        $to = '';
    }
    return [' WHERE ' . implode(' AND ', $where), $params, compact('q', 'status', 'from', 'to')];
}

function admin_enquiries(): void
{
    [$whereSql, $params, $filters] = enquiry_filters();
    $perPage = 50;
    $page = max(1, (int) query('page', '1'));
    $total = (int) db_value('SELECT COUNT(*) FROM enquiries e' . $whereSql, $params);
    $rows = db_all('SELECT e.*, p.name AS product_name FROM enquiries e LEFT JOIN products p ON p.id = e.product_id' . $whereSql . ' ORDER BY e.id DESC LIMIT ' . $perPage . ' OFFSET ' . (($page - 1) * $perPage), $params);
    $counts = [];
    foreach (db_all('SELECT status, COUNT(*) AS n FROM enquiries GROUP BY status') as $r) {
        $counts[$r['status']] = (int) $r['n'];
    }
    admin_render('Enquiries', admin_view('enquiries', [
        'rows' => $rows, 'total' => $total, 'page' => $page, 'pages' => max(1, (int) ceil($total / $perPage)), 'filters' => $filters, 'counts' => $counts,
    ]), 'enquiries');
}

function admin_enquiry(int $id): void
{
    $enq = db_one('SELECT e.*, p.name AS product_name, p.slug AS product_slug FROM enquiries e LEFT JOIN products p ON p.id = e.product_id WHERE e.id = ?', [$id]);
    if (!$enq) {
        not_found();
    }
    if (is_post()) {
        $status = isset(enquiry_statuses()[post('status')]) ? post('status') : $enq['status'];
        db_exec('UPDATE enquiries SET status = ?, admin_note = ?, updated_at = NOW() WHERE id = ?', [$status, mb_substr(post('admin_note'), 0, 5000), $id]);
        flash('success', 'Enquiry updated.');
        redirect('/admin/enquiries/' . $id);
    }
    if ($enq['status'] === 'new') {
        db_exec("UPDATE enquiries SET status = 'in_progress', updated_at = NOW() WHERE id = ? AND status = 'new'", [$id]);
        $enq['status'] = 'in_progress';
    }
    admin_render('Enquiry #' . $id, admin_view('enquiry', ['e' => $enq]), 'enquiries');
}

function admin_enquiry_delete(int $id): void
{
    require_post();
    db_exec('DELETE FROM enquiries WHERE id = ?', [$id]);
    flash('success', 'Enquiry deleted.');
    redirect('/admin/enquiries');
}

function admin_enquiries_export(): void
{
    [$whereSql, $params] = enquiry_filters();
    $rows = db_all('SELECT e.id, e.created_at, e.name, e.mobile, e.email, e.subject, e.message, p.name AS product, e.status, e.admin_note FROM enquiries e LEFT JOIN products p ON p.id = e.product_id' . $whereSql . ' ORDER BY e.id DESC', $params);
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="gsr-enquiries-' . date('Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF"); // UTF-8 BOM so Excel shows Bengali/Hindi text correctly
    fputcsv($out, ['ID', 'Date', 'Name', 'Mobile', 'Email', 'Subject', 'Message', 'Product', 'Status', 'Note']);
    foreach ($rows as $r) {
        // Neutralise spreadsheet formulas in user-supplied text (CSV injection).
        fputcsv($out, array_map(fn($v) => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'" . $v : $v, array_values($r)));
    }
    fclose($out);
    exit;
}

/* ---------- Website content (settings) ---------- */

function admin_content(string $groupKey): void
{
    $groups = setting_groups();
    if (!isset($groups[$groupKey])) {
        not_found();
    }
    $group = $groups[$groupKey];
    $errors = [];
    if (is_post()) {
        foreach ($group['fields'] as $key => $field) {
            [$label, $type] = $field;
            if ($type === 'select') {
                $opts = $field[3] ?? [];
                if (array_key_exists(post($key), $opts)) {
                    save_setting($key, post($key));
                } else {
                    $errors[$key] = 'Choose one of the options.';
                }
                continue;
            }
            if ($type === 'image') {
                try {
                    $new = optional_image_upload($key, 'site');
                    if ($new) {
                        delete_uploaded_image(setting($key));
                        save_setting($key, $new);
                    } elseif (post('remove_' . $key) === '1') {
                        delete_uploaded_image(setting($key));
                        save_setting($key, '');
                    }
                } catch (RuntimeException $ex) {
                    $errors[$key] = $ex->getMessage();
                }
                continue;
            }
            $value = $type === 'bool' ? (post($key) === '1' ? '1' : '0') : str_replace("\r\n", "\n", post($key));
            $value = mb_substr($value, 0, $type === 'textarea' ? 30000 : 500);
            if (str_starts_with($key, 'social_') || in_array($key, ['map_link', 'catalogue_pdf', 'announcement_link'], true)) {
                if ($value !== '' && safe_url($value) === '') {
                    $errors[$key] = 'Enter a full link starting with https://';
                    continue;
                }
            }
            if ($key === 'map_embed' && $value !== '' && !preg_match('#^https://(www\.)?google\.com/maps/embed\?#', $value)) {
                // Accept a pasted <iframe> and pull out its src.
                if (preg_match('#src="(https://(www\.)?google\.com/maps/embed\?[^"]+)"#', $value, $m)) {
                    $value = html_entity_decode($m[1]);
                } else {
                    $errors[$key] = 'Paste the Google Maps "Embed a map" link or iframe code.';
                    continue;
                }
            }
            if (in_array($key, ['phone', 'whatsapp_number'], true) && strlen(digits_only($value)) < 10) {
                $errors[$key] = 'Enter a valid phone number with at least 10 digits.';
                continue;
            }
            if ($key === 'email' && $value !== '' && !filter_var($value, FILTER_VALIDATE_EMAIL)) {
                $errors[$key] = 'Enter a valid email address.';
                continue;
            }
            if ($key === 'ga4_id' && $value !== '' && !preg_match('/^G-[A-Z0-9]{4,20}$/', $value)) {
                $errors[$key] = 'The Measurement ID looks like G-XXXXXXXXXX.';
                continue;
            }
            if ($key === 'gsc_verification' && preg_match('/content="([^"]+)"/', $value, $m)) {
                $value = $m[1];
            }
            save_setting($key, trim($value));
        }
        if ($errors) {
            flash('error', 'Some fields were not saved. Please check the highlighted fields.');
            $_SESSION['content_errors'] = $errors;
        } else {
            flash('success', $group['label'] . ' saved.');
        }
        redirect('/admin/content/' . $groupKey);
    }
    $errors = $_SESSION['content_errors'] ?? [];
    unset($_SESSION['content_errors']);
    admin_render($group['label'], admin_view('content', ['groups' => $groups, 'groupKey' => $groupKey, 'group' => $group, 'errors' => $errors]), 'content');
}

/* ---------- Profile ---------- */

function admin_profile(array $admin): void
{
    $errors = [];
    if (is_post()) {
        $row = db_one('SELECT * FROM admins WHERE id = ?', [$admin['id']]);
        if (!password_verify((string) ($_POST['current_password'] ?? ''), $row['password_hash'])) {
            $errors['current_password'] = 'Your current password is not correct.';
        }
        $name = mb_substr(post('name'), 0, 120);
        $email = mb_substr(post('email'), 0, 190);
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'Enter a valid email address.';
        }
        $new = (string) ($_POST['new_password'] ?? '');
        if ($new !== '') {
            if ($problem = password_problem($new, $row['username'])) {
                $errors['new_password'] = $problem;
            } elseif ($new !== (string) ($_POST['confirm_password'] ?? '')) {
                $errors['confirm_password'] = 'The new passwords do not match.';
            }
        }
        if (!$errors) {
            db_exec('UPDATE admins SET name = ?, email = ? WHERE id = ?', [$name, $email, $admin['id']]);
            if ($new !== '') {
                $changed = date('Y-m-d H:i:s');
                db_exec('UPDATE admins SET password_hash = ?, password_changed_at = ? WHERE id = ?', [password_hash($new, PASSWORD_DEFAULT), $changed, $admin['id']]);
                session_regenerate_id(true);
                $_SESSION['admin_pwd_at'] = $changed;
                flash('success', 'Profile and password updated. Other devices have been signed out.');
            } else {
                flash('success', 'Profile updated.');
            }
            redirect('/admin/profile');
        }
    }
    $row = db_one('SELECT username, name, email, last_login_at, created_at FROM admins WHERE id = ?', [$admin['id']]);
    admin_render('Profile & password', admin_view('profile', ['row' => $row, 'errors' => $errors]), 'profile');
}

/* ---------- Backup ---------- */

function admin_backup(): void
{
    if (is_post()) {
        $what = post('what');
        if ($what === 'database') {
            $data = gzencode(database_dump(), 9);
            header('Content-Type: application/gzip');
            header('Content-Disposition: attachment; filename="gsr-database-' . date('Ymd-His') . '.sql.gz"');
            header('Content-Length: ' . strlen((string) $data));
            echo $data;
            exit;
        }
        if ($what === 'uploads' && class_exists('ZipArchive')) {
            $tmp = tempnam(sys_get_temp_dir(), 'gsr');
            zip_uploads($tmp);
            header('Content-Type: application/zip');
            header('Content-Disposition: attachment; filename="gsr-photos-' . date('Ymd-His') . '.zip"');
            header('Content-Length: ' . filesize($tmp));
            readfile($tmp);
            @unlink($tmp);
            exit;
        }
        flash('error', 'That backup type is not available on this server.');
        redirect('/admin/backup');
    }
    admin_render('Backup', admin_view('backup', ['zip' => class_exists('ZipArchive')]), 'backup');
}

/* ---------- Generic resources: categories, banners, FAQs, festivals ---------- */

function admin_resources(): array
{
    return [
        'categories' => [
            'title' => 'Categories', 'singular' => 'category', 'order' => 'sort_order, name', 'image_folder' => 'categories',
            'columns' => ['image' => 'Photo', 'name' => 'Name', 'product_count' => 'Products', 'is_active' => 'Visible', 'sort_order' => 'Order'],
            'list_sql' => 'SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count FROM categories c ORDER BY c.sort_order, c.name',
            'fields' => [
                'name' => ['Name', 'text', true, 120],
                'slug' => ['Web address (slug), leave blank to create from the name', 'slug', false, 140],
                'description' => ['Description', 'textarea', false, 2000],
                'image' => ['Category photo', 'image', false, 0],
                'sort_order' => ['Order (smaller numbers first)', 'number', false, 0],
                'is_active' => ['Show on website', 'bool', false, 0],
            ],
            'timestamps' => ['created_at', 'updated_at'],
            'help' => 'Categories group your products. Deleting a category keeps its products (they become "uncategorised").',
        ],
        'banners' => [
            'title' => 'Homepage banners', 'singular' => 'banner', 'order' => 'sort_order, id', 'image_folder' => 'banners',
            'columns' => ['image' => 'Photo', 'title' => 'Title', 'is_active' => 'Active', 'sort_order' => 'Order'],
            'fields' => [
                'image' => ['Banner photo (wide landscape, at least 1600 px wide)', 'image', true, 0],
                'title' => ['Highlight title (optional, shown under the hero)', 'text', false, 160],
                'subtitle' => ['Highlight text (optional)', 'text', false, 300],
                'button_text' => ['Link text (optional)', 'text', false, 60],
                'button_link' => ['Link (e.g. /products or /category/sparklers)', 'url', false, 255],
                'sort_order' => ['Order', 'number', false, 0],
                'is_active' => ['Active', 'bool', false, 0],
            ],
            'timestamps' => ['created_at'],
            'help' => 'Banner photos rotate behind the "LIGHT UP YOUR CELEBRATIONS" headline. Use real photos of your shop, products or celebrations.',
        ],
        'faqs' => [
            'title' => 'FAQ', 'singular' => 'question', 'order' => 'sort_order, id',
            'columns' => ['question' => 'Question', 'is_published' => 'Published', 'sort_order' => 'Order'],
            'fields' => [
                'question' => ['Question', 'text', true, 300],
                'answer' => ['Answer', 'textarea', true, 5000],
                'sort_order' => ['Order', 'number', false, 0],
                'is_published' => ['Published', 'bool', false, 0],
            ],
            'timestamps' => ['created_at'],
        ],
        'festivals' => [
            'title' => 'Festivals', 'singular' => 'festival', 'order' => 'sort_order, id', 'image_folder' => 'festivals',
            'columns' => ['image' => 'Photo', 'name' => 'Festival', 'season' => 'Season', 'is_published' => 'Published', 'sort_order' => 'Order'],
            'fields' => [
                'name' => ['Festival / occasion', 'text', true, 120],
                'season' => ['Season / month', 'text', false, 80],
                'description' => ['Description', 'textarea', true, 5000],
                'image' => ['Photo', 'image', false, 0],
                'sort_order' => ['Order', 'number', false, 0],
                'is_published' => ['Published', 'bool', false, 0],
            ],
            'timestamps' => ['created_at'],
        ],
    ];
}

function admin_resource_list(string $key): void
{
    $r = admin_resources()[$key];
    $rows = db_all($r['list_sql'] ?? "SELECT * FROM `{$key}` ORDER BY {$r['order']}");
    admin_render($r['title'], admin_view('resource-list', ['key' => $key, 'r' => $r, 'rows' => $rows]), $key);
}

function admin_resource_form(string $key, ?int $id): void
{
    $r = admin_resources()[$key];
    $row = $id ? db_one("SELECT * FROM `{$key}` WHERE id = ?", [$id]) : null;
    if ($id && !$row) {
        not_found();
    }
    $errors = [];
    if (is_post()) {
        $data = [];
        $newImage = null;
        foreach ($r['fields'] as $f => [$label, $type, $required, $max]) {
            switch ($type) {
                case 'image':
                    try {
                        $newImage = optional_image_upload($f, $r['image_folder'] ?? 'images');
                    } catch (RuntimeException $ex) {
                        $errors[$f] = $ex->getMessage();
                    }
                    if ($newImage) {
                        $data[$f] = $newImage;
                    } elseif ($required && empty($row[$f])) {
                        $errors[$f] = 'Please choose a photo.';
                    } elseif (!$required && $row && post('remove_' . $f) === '1') {
                        $data[$f] = null;
                    }
                    break;
                case 'bool':
                    $data[$f] = post($f) === '1' ? 1 : 0;
                    break;
                case 'number':
                    $data[$f] = int_post($f);
                    break;
                case 'slug':
                    break;
                case 'url':
                    $v = mb_substr(post($f), 0, $max);
                    if ($v !== '' && safe_url($v) === '') {
                        $errors[$f] = 'Enter a link starting with / or https://';
                    }
                    $data[$f] = $v;
                    break;
                default:
                    $v = mb_substr(str_replace("\r\n", "\n", post($f)), 0, $max);
                    if ($required && mb_strlen(trim($v)) === 0) {
                        $errors[$f] = $label . ' is required.';
                    }
                    $data[$f] = $v;
            }
        }
        if (isset($r['fields']['slug'])) {
            $data['slug'] = unique_slug($key, slugify(post('slug') !== '' ? post('slug') : (string) ($data['name'] ?? '')), $id);
        }
        if (!$errors) {
            $now = date('Y-m-d H:i:s');
            if (in_array('updated_at', $r['timestamps'], true)) {
                $data['updated_at'] = $now;
            }
            if ($row && array_key_exists('image', $data) && !empty($row['image'])) {
                delete_uploaded_image($row['image']);
            }
            if ($row) {
                db_update($key, $data, $id);
            } else {
                $data['created_at'] = $now;
                $id = db_insert($key, $data);
            }
            flash('success', ucfirst($r['singular']) . ' saved.');
            redirect('/admin/' . $key);
        }
        if ($newImage) {
            delete_uploaded_image($newImage);
        }
        $row = array_merge($row ?? [], $data);
    }
    if (!$row) {
        $row = ['is_active' => 1, 'is_published' => 1, 'sort_order' => ((int) db_value("SELECT COALESCE(MAX(sort_order), 0) FROM `{$key}`")) + 10];
    }
    admin_render(($id ? 'Edit ' : 'Add ') . $r['singular'], admin_view('resource-form', ['key' => $key, 'r' => $r, 'row' => $row, 'id' => $id, 'errors' => $errors]), $key);
}

function admin_resource_delete(string $key, int $id): void
{
    require_post();
    $r = admin_resources()[$key];
    $row = db_one("SELECT * FROM `{$key}` WHERE id = ?", [$id]);
    if ($row) {
        if (!empty($row['image'])) {
            delete_uploaded_image($row['image']);
        }
        db_exec("DELETE FROM `{$key}` WHERE id = ?", [$id]);
        flash('success', ucfirst($r['singular']) . ' deleted.');
    }
    redirect('/admin/' . $key);
}
