<?php
/**
 * Serves the static pages and admin scripts of a second shop (see OTHER_SHOPS in lib/core.php) with that shop's own
 * name, address and logo in place of the Sova Mart ones written in the files. Routed from .htaccess.
 */
declare(strict_types=1);

require __DIR__ . '/lib/core.php';

const DEVELOPER_CREDIT = <<<'HTML'
  <aside class="credit" aria-label="Website developer">
    <p class="rights">© {YEAR} All Rights Reserved</p>
    <p>Developed &amp; Designed by</p>
    <p class="name">Rupak Mazumdar</p>
    <p class="role">App &amp; Website Developer</p>
    <a href="tel:+919332500230"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>+91 9332500230</a>
    <a class="chat" href="https://wa.me/919332500230?text=Hi%20Rupak%2C%20I%20saw%20your%20work%20on%20the%20Siliguri%20Toys%20website." target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.2-4A8.5 8.5 0 1 1 8.5 19z"/></svg><span>WhatsApp</span></a>
  </aside>
HTML;

$f = (string) ($_GET['f'] ?? '');
if ($f === '' || str_ends_with($f, '/')) $f .= 'index.html';
if (!preg_match('#^(catalogue/index|admin/index|about|contact|policies|cart|checkout|order-success|404)\.html$|^admin/js/[a-z]+\.js$#', $f) || !is_file(ROOT_DIR . "/$f")) {
    http_response_code(404);
    exit('Not found');
}
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
if (str_starts_with($f, 'admin/')) header('X-Robots-Tag: noindex, nofollow'); // admin/.htaccess does not apply to pages served from here
header('Cache-Control: no-cache');
$js = str_ends_with($f, '.js');
header('Content-Type: ' . ($js ? 'application/javascript' : 'text/html') . '; charset=utf-8');
try {
    $s = settings_all();
    $g = $s['general']; $c = $s['contact'];
    $base = rtrim((string) config('site_url'), '/');
    $e = fn(string $v): string => $js ? addcslashes($v, "\\\"'`\$\r\n") : htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
    $swap = [
        'https://www.sovamart.in/assets/img/og-image.png' => $e($base . '/' . ltrim($s['seo']['og_image'], '/')),
        'https://www.sovamart.in' => $base,
        'Sova Mart' => $e($g['store_name']), 'SOVA GIFT &amp; TOYS' => $e($g['legal_name']), 'SOVA GIFT & TOYS' => $e($g['legal_name']),
        'hello@sovamart.in' => $e($c['email']), '+91 93325 00230' => $e($c['phone']),
        'Dhupguri, Jalpaiguri, West Bengal 735210' => $e($c['address']), 'Dhupguri, West Bengal' => $e($c['city']),
        'Dhupguri' => $e(trim(explode(',', $c['city'])[0])),
    ];
    if ($s['design']['favicon'] !== '') foreach (['"/favicon.png"', '"favicon.png"', '"favicon.ico"', '"../favicon.png"', '"/assets/img/apple-touch-icon.png"', '"assets/img/apple-touch-icon.png"'] as $icon) $swap[$icon] = '"/' . $e(ltrim($s['design']['favicon'], '/')) . '"';
    $html = strtr((string) file_get_contents(ROOT_DIR . "/$f"), $swap);
    // A product link gets its own title, text, photo and address, so search engines list each product separately.
    parse_str((string) parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_QUERY), $query);
    if ($f === 'catalogue/index.html' && is_string($query['p'] ?? null)) {
        $p = one("SELECT id, name, slug, description FROM products WHERE slug = ? AND status = 'published' AND (publish_at IS NULL OR publish_at <= NOW())", [$query['p']]);
        if ($p) {
            $img = val('SELECT path FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order LIMIT 1', [$p['id']]);
            $title = $e($p['name'] . ' — ' . $g['store_name']);
            $text = trim((string) preg_replace('/\s+/', ' ', strip_tags((string) $p['description'])));
            $desc = $e(mb_strimwidth($p['name'] . ' at ' . $g['store_name'] . ', ' . $c['city'] . '. ' . $text, 0, 160, '…'));
            $set = [
                '#<title>.*?</title>#s' => '<title>' . addcslashes($title, '\\$') . '</title>',
                '#(<meta (?:name="description"|property="og:description") content=")[^"]*#' => '${1}' . addcslashes($desc, '\\$'),
                '#(<meta property="og:title" content=")[^"]*#' => '${1}' . addcslashes($title, '\\$'),
                '#(<link rel="canonical" href=")[^"]*#' => '${1}' . $base . '/catalogue/?p=' . rawurlencode($p['slug']),
            ];
            if ($img) $set['#(<meta property="og:image" content=")[^"]*#'] = '${1}' . $e($base . '/' . $img);
            $html = preg_replace(array_keys($set), array_values($set), $html) ?? $html;
        }
    }
    if ($f === 'admin/index.html') $html = str_replace('  <script src="js/requests.js?v=1"></script>' . "\n", '', $html); // order requests: main shop only
    // Developer credit under the catalogue. The number is the developer's, not the shop's.
    // The black and gold look (catalogue/siliguri.css) also belongs to this shop only.
    $credit = str_replace('{YEAR}', date('Y'), DEVELOPER_CREDIT);
    if ($f === 'catalogue/index.html') $html = strtr($html, [
        '<footer id="foot"></footer>' => '<footer id="foot"></footer>' . "\n" . $credit,
        '<html lang="en">' => '<html lang="en" class="premium">', 'content="#211a38"' => 'content="#14110f"',
        '</head>' => '  <link rel="stylesheet" href="/catalogue/siliguri.css?v=2">' . "\n</head>",
    ]);
    require __DIR__ . '/lib/siliguri_page.php';
    if (isset(INFO_PAGES[$f])) $html = siliguri_page($html, $f, $s, $credit);
    echo $html;
} catch (Throwable $x) {
    http_response_code(503);
    echo $js ? '' : '<!doctype html><title>Back soon</title><p>This shop is not open yet. Please check back soon.</p>';
}
