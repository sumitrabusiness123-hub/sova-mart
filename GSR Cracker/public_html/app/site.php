<?php
declare(strict_types=1);

/** Public website routes. */
function site_dispatch(string $path): void
{
    $static = [
        '/' => 'page_home',
        '/about' => 'page_about',
        '/products' => 'page_products',
        '/categories' => 'page_categories',
        '/gallery' => 'page_gallery',
        '/festivals' => 'page_festivals',
        '/safety' => 'page_safety',
        '/legal' => 'page_legal',
        '/contact' => 'page_contact',
        '/faq' => 'page_faq',
        '/privacy-policy' => 'page_privacy',
        '/terms' => 'page_terms',
        '/sitemap.xml' => 'page_sitemap',
        '/robots.txt' => 'page_robots',
        '/thank-you' => 'page_thank_you',
    ];
    if (isset($static[$path])) {
        $static[$path]();
        return;
    }
    if (preg_match('#^/category/([a-z0-9-]+)$#', $path, $m)) {
        page_category($m[1]);
        return;
    }
    if (preg_match('#^/product/([a-z0-9-]+)$#', $path, $m)) {
        page_product($m[1]);
        return;
    }
    // Common aliases
    $aliases = ['/home' => '/', '/index.php' => '/', '/about-us' => '/about', '/contact-us' => '/contact', '/safety-tips' => '/safety', '/privacy' => '/privacy-policy', '/terms-and-conditions' => '/terms'];
    if (isset($aliases[$path])) {
        redirect($aliases[$path], 301);
    }
    not_found();
}

function render_page(string $view, array $vars = []): void
{
    header('Content-Type: text/html; charset=utf-8');
    echo view('site/' . $view, $vars);
}

/* ---------- Data helpers ---------- */

function active_categories(): array
{
    return db_all(
        'SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_published = 1) AS product_count
         FROM categories c WHERE c.is_active = 1 ORDER BY c.sort_order, c.name'
    );
}

function product_select(): string
{
    return 'SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id';
}

function featured_products(int $limit = 8): array
{
    $rows = db_all(product_select() . ' WHERE p.is_published = 1 AND p.is_featured = 1 ORDER BY p.sort_order, p.id DESC LIMIT ' . (int) $limit);
    if (!$rows) {
        $rows = db_all(product_select() . ' WHERE p.is_published = 1 ORDER BY p.sort_order, p.id DESC LIMIT ' . (int) $limit);
    }
    return $rows;
}

function price_visible(array $product): bool
{
    return setting_bool('show_prices') && (int) $product['show_price'] === 1 && $product['price'] !== null && $product['price'] !== '';
}

function product_enquiry_message(array $p): string
{
    return 'Hello ' . setting('site_name') . ', I would like information about "' . $p['name'] . '" (' . abs_url('/product/' . $p['slug']) . ').';
}

/* ---------- Pages ---------- */

function page_home(): void
{
    render_page('home', [
        'meta' => ['title' => setting('seo_title'), 'description' => setting('seo_description'), 'raw_title' => true, 'canonical' => '/'],
        'banners' => db_all('SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order, id'),
        'categories' => array_slice(active_categories(), 0, 8),
        'featured' => featured_products(8),
        'gallery' => db_all('SELECT * FROM gallery WHERE is_published = 1 ORDER BY sort_order, id DESC LIMIT 8'),
        'faqs' => db_all('SELECT * FROM faqs WHERE is_published = 1 ORDER BY sort_order, id LIMIT 4'),
    ]);
}

function page_about(): void
{
    render_page('about', ['meta' => [
        'title' => setting('about_title'),
        'description' => truncate(plain_text(setting('about_short')), 160),
        'canonical' => '/about',
    ]]);
}

function page_products(): void
{
    $catSlug = query('category');
    if ($catSlug !== '' && preg_match('/^[a-z0-9-]+$/', $catSlug)) {
        redirect('/category/' . $catSlug, 301);
    }
    product_listing(null);
}

function page_category(string $slug): void
{
    $cat = db_one('SELECT * FROM categories WHERE slug = ? AND is_active = 1', [$slug]);
    if (!$cat) {
        not_found();
    }
    product_listing($cat);
}

function product_listing(?array $cat): void
{
    $q = mb_substr(query('q'), 0, 80);
    $avail = query('availability');
    $perPage = 24;
    $page = max(1, (int) query('page', '1'));
    $where = ['p.is_published = 1'];
    $params = [];
    if ($cat) {
        $where[] = 'p.category_id = ?';
        $params[] = $cat['id'];
    }
    if ($q !== '') {
        $where[] = '(p.name LIKE ? OR p.short_description LIKE ? OR c.name LIKE ?)';
        $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $q) . '%';
        array_push($params, $like, $like, $like);
    }
    if ($avail === 'green') {
        $where[] = 'p.is_green = 1';
    }
    $whereSql = ' WHERE ' . implode(' AND ', $where);
    $total = (int) db_value('SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id' . $whereSql, $params);
    $pages = max(1, (int) ceil($total / $perPage));
    $page = min($page, $pages);
    $products = db_all(product_select() . $whereSql . ' ORDER BY p.is_featured DESC, p.sort_order, p.id DESC LIMIT ' . $perPage . ' OFFSET ' . (($page - 1) * $perPage), $params);

    $title = $cat ? $cat['name'] : 'Our Products';
    render_page('products', [
        'meta' => [
            'title' => $cat ? $cat['name'] . ' | Fireworks in Dhupguri' : 'Our Products | Fireworks in Dhupguri, Jalpaiguri',
            'description' => $cat ? truncate($cat['description'] ?: ($cat['name'] . ' from GSR Fireworks, Dhupguri, Jalpaiguri, West Bengal.'), 160) : truncate(setting('catalogue_intro'), 160),
            'canonical' => $cat ? '/category/' . $cat['slug'] : '/products',
            'noindex' => $q !== '' || $avail !== '',
        ],
        'title' => $title,
        'category' => $cat,
        'categories' => active_categories(),
        'products' => $products,
        'total' => $total,
        'page' => $page,
        'pages' => $pages,
        'q' => $q,
        'availability' => $avail,
    ]);
}

function page_categories(): void
{
    render_page('categories', [
        'meta' => ['title' => 'Product Categories', 'description' => 'Browse fireworks categories at GSR Fireworks, Dhupguri: sparklers, flower pots, chakkars, fountains, gift boxes and more.', 'canonical' => '/categories'],
        'categories' => active_categories(),
    ]);
}

function page_product(string $slug): void
{
    $p = db_one(product_select() . ' WHERE p.slug = ? AND p.is_published = 1', [$slug]);
    if (!$p) {
        not_found();
    }
    $images = db_all('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [$p['id']]);
    $related = $p['category_id'] ? db_all(product_select() . ' WHERE p.is_published = 1 AND p.category_id = ? AND p.id <> ? ORDER BY p.is_featured DESC, p.sort_order LIMIT 4', [$p['category_id'], $p['id']]) : [];
    render_page('product', [
        'meta' => [
            'title' => $p['seo_title'] ?: $p['name'] . ($p['category_name'] ? ' | ' . $p['category_name'] : ''),
            'description' => truncate($p['seo_description'] ?: ($p['short_description'] ?: plain_text($p['description'])) ?: $p['name'] . ' at GSR Fireworks, Dhupguri.', 160),
            'canonical' => '/product/' . $p['slug'],
            'image' => $p['image'] ? upload_url($p['image']) : null,
            'type' => 'product',
        ],
        'product' => $p,
        'images' => $images,
        'related' => $related,
    ]);
}

function page_gallery(): void
{
    $album = query('album');
    $albums = array_column(db_all("SELECT DISTINCT album FROM gallery WHERE is_published = 1 AND album <> '' ORDER BY album"), 'album');
    $params = [];
    $sql = 'SELECT * FROM gallery WHERE is_published = 1';
    if ($album !== '' && in_array($album, $albums, true)) {
        $sql .= ' AND album = ?';
        $params[] = $album;
    } else {
        $album = '';
    }
    $productPhotos = $album === '' ? db_all("SELECT name, slug, image FROM products WHERE is_published = 1 AND image IS NOT NULL AND image <> '' ORDER BY is_featured DESC, sort_order LIMIT 24") : [];
    render_page('gallery', [
        'meta' => ['title' => 'Product Gallery', 'description' => 'Photos of GSR Fireworks products and celebrations, Dhupguri, Jalpaiguri.', 'canonical' => '/gallery', 'noindex' => $album !== ''],
        'items' => db_all($sql . ' ORDER BY sort_order, id DESC', $params),
        'albums' => $albums,
        'album' => $album,
        'productPhotos' => $productPhotos,
    ]);
}

function page_festivals(): void
{
    render_page('festivals', [
        'meta' => ['title' => 'Festivals & Celebrations', 'description' => 'Celebrate Diwali, Kali Puja, New Year and weddings safely and lawfully with GSR Fireworks, Dhupguri.', 'canonical' => '/festivals'],
        'festivals' => db_all('SELECT * FROM festivals WHERE is_published = 1 ORDER BY sort_order, id'),
    ]);
}

function page_safety(): void
{
    render_page('safety', ['meta' => ['title' => 'Fireworks Safety Information', 'description' => 'Fireworks safety tips: what to do, what not to do, and first aid for burns. Celebrate safely with GSR Fireworks, Dhupguri.', 'canonical' => '/safety']]);
}

function page_legal(): void
{
    render_page('legal', ['meta' => ['title' => 'Legal & Licensing Information', 'description' => 'How fireworks are regulated in India and West Bengal, and how GSR Fireworks complies: Explosives Act, Explosives Rules, PESO and local permissions.', 'canonical' => '/legal']]);
}

function page_faq(): void
{
    render_page('faq', [
        'meta' => ['title' => 'Frequently Asked Questions', 'description' => 'Answers to common questions about GSR Fireworks, Dhupguri: enquiries, availability, safety and legal rules.', 'canonical' => '/faq'],
        'faqs' => db_all('SELECT * FROM faqs WHERE is_published = 1 ORDER BY sort_order, id'),
    ]);
}

function page_privacy(): void
{
    render_page('policy', ['meta' => ['title' => 'Privacy Policy', 'description' => 'Privacy policy of GSR Fireworks, Dhupguri.', 'canonical' => '/privacy-policy'], 'heading' => 'Privacy Policy', 'body' => setting('privacy_body')]);
}

function page_terms(): void
{
    render_page('policy', ['meta' => ['title' => 'Terms & Conditions', 'description' => 'Terms and conditions for using the GSR Fireworks website.', 'canonical' => '/terms'], 'heading' => 'Terms & Conditions', 'body' => setting('terms_body')]);
}

function page_thank_you(): void
{
    if (empty($_SESSION['enquiry_sent'])) {
        redirect('/contact');
    }
    $id = (int) $_SESSION['enquiry_sent'];
    unset($_SESSION['enquiry_sent']);
    render_page('thank-you', ['meta' => ['title' => 'Thank you', 'noindex' => true], 'ref' => $id]);
}

/* ---------- Contact & enquiries ---------- */

function page_contact(): void
{
    $errors = [];
    $productId = (int) (is_post() ? post('product_id') : query('product'));
    $product = $productId ? db_one('SELECT id, name, slug FROM products WHERE id = ? AND is_published = 1', [$productId]) : null;

    if (is_post()) {
        verify_csrf();
        $data = [
            'name' => mb_substr(post('name'), 0, 120),
            'mobile' => post('mobile'),
            'email' => mb_substr(post('email'), 0, 190),
            'subject' => mb_substr(post('subject'), 0, 160),
            'message' => mb_substr(post('message'), 0, 3000),
        ];
        $back = post('return') === 'product' && $product ? '/product/' . $product['slug'] . '#enquire' : '/contact' . ($product ? '?product=' . $product['id'] : '') . '#enquiry-form';

        // Spam traps: a hidden field humans never fill, and a minimum time on the page.
        if (post('website') !== '' || !form_time_ok(post('ft'))) {
            error_log('Enquiry rejected by spam trap');
            $_SESSION['enquiry_sent'] = -1; // look successful to bots, store nothing
            redirect('/thank-you');
        }
        $recent = (int) db_value('SELECT COUNT(*) FROM enquiries WHERE ip_hash = ? AND created_at > ?', [ip_hash(), date('Y-m-d H:i:s', time() - 3600)]);
        if ($recent >= 5) {
            $errors['form'] = 'You have sent several enquiries in the last hour. Please call or WhatsApp us instead.';
        }
        if (mb_strlen($data['name']) < 2 || !preg_match('/^[\p{L}\p{M} .\'-]+$/u', $data['name'])) {
            $errors['name'] = 'Please enter your name (letters only).';
        }
        $mobile = normalise_mobile($data['mobile']);
        if ($mobile === null) {
            $errors['mobile'] = 'Please enter a valid 10-digit Indian mobile number.';
        }
        if ($data['email'] !== '' && !filter_var($data['email'], FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'Please enter a valid email address, or leave it blank.';
        }
        if (mb_strlen($data['subject']) < 3) {
            $errors['subject'] = 'Please add a short subject.';
        }
        if (mb_strlen($data['message']) < 10) {
            $errors['message'] = 'Please write a message of at least 10 characters.';
        }
        if (preg_match_all('#https?://#i', $data['message']) > 2) {
            $errors['message'] = 'Please remove the links from your message.';
        }
        if (post('consent') !== '1') {
            $errors['consent'] = 'Please tick the box to agree before sending.';
        }

        if ($errors) {
            remember_old($data);
            $_SESSION['form_errors'] = $errors;
            redirect($back);
        }
        $now = date('Y-m-d H:i:s');
        $id = db_insert('enquiries', [
            'name' => $data['name'],
            'mobile' => $mobile,
            'email' => $data['email'],
            'subject' => $data['subject'],
            'message' => $data['message'],
            'product_id' => $product['id'] ?? null,
            'source' => $product ? 'product' : 'contact',
            'status' => 'new',
            'consent_at' => $now,
            'ip_hash' => ip_hash(),
            'user_agent' => mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        notify_admin_of_enquiry($id, $data, $mobile, $product);
        clear_old();
        $_SESSION['enquiry_sent'] = $id;
        redirect('/thank-you');
    }

    $errors = $_SESSION['form_errors'] ?? [];
    unset($_SESSION['form_errors']);
    $html = view('site/contact', [
        'meta' => ['title' => 'Contact Us', 'description' => 'Contact GSR Fireworks, Dhupguri, Jalpaiguri, West Bengal. Call or WhatsApp +91 9332500230, or send an enquiry.', 'canonical' => '/contact', 'noindex' => $product !== null],
        'errors' => $errors,
        'product' => $product,
    ]);
    clear_old();
    header('Content-Type: text/html; charset=utf-8');
    echo $html;
}

/** Optional email notification (only if NOTIFY_EMAIL is set in .env). */
function notify_admin_of_enquiry(int $id, array $data, string $mobile, ?array $product): void
{
    $to = env('NOTIFY_EMAIL', '');
    if (!$to || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return;
    }
    $host = parse_url(APP_URL, PHP_URL_HOST) ?: 'gsrfireworks.in';
    $subject = 'New website enquiry #' . $id . ': ' . preg_replace('/[\r\n]+/', ' ', $data['subject']);
    $body = "New enquiry on {$host}\n\nName: {$data['name']}\nMobile: +91 {$mobile}\nEmail: {$data['email']}\n"
        . ($product ? "Product: {$product['name']}\n" : '')
        . "Subject: {$data['subject']}\n\n{$data['message']}\n\nManage: " . APP_URL . "/admin/enquiries/{$id}\n";
    $headers = "From: GSR Fireworks Website <no-reply@{$host}>\r\nContent-Type: text/plain; charset=UTF-8";
    if (filter_var($data['email'], FILTER_VALIDATE_EMAIL)) {
        $headers .= "\r\nReply-To: " . $data['email'];
    }
    @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, $headers);
}

/* ---------- SEO files ---------- */

function page_robots(): void
{
    header('Content-Type: text/plain; charset=utf-8');
    echo "User-agent: *\nDisallow: /admin\nDisallow: /install\nDisallow: /thank-you\nDisallow: /*?q=\n\nSitemap: " . abs_url('/sitemap.xml') . "\n";
}

function page_sitemap(): void
{
    header('Content-Type: application/xml; charset=utf-8');
    $urls = [];
    foreach (['/', '/about', '/products', '/categories', '/gallery', '/festivals', '/safety', '/legal', '/contact', '/faq', '/privacy-policy', '/terms'] as $p) {
        $urls[] = [$p, null];
    }
    foreach (db_all('SELECT slug, updated_at FROM categories WHERE is_active = 1') as $c) {
        $urls[] = ['/category/' . $c['slug'], $c['updated_at']];
    }
    foreach (db_all('SELECT slug, updated_at FROM products WHERE is_published = 1') as $p) {
        $urls[] = ['/product/' . $p['slug'], $p['updated_at']];
    }
    echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
    foreach ($urls as [$u, $mod]) {
        echo '  <url><loc>' . e(abs_url($u)) . '</loc>' . ($mod ? '<lastmod>' . e(date('Y-m-d', strtotime($mod))) . '</lastmod>' : '') . "</url>\n";
    }
    echo '</urlset>';
}
