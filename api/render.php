<?php
/**
 * Server-side SEO rendering for index.html, shop.html and product.html.
 *
 * The static pages are filled in by JavaScript, so on their own crawlers first see an almost
 * empty page. This script serves the same page with the real title, description, canonical URL,
 * social tags, structured data (Store, Product, BreadcrumbList, ItemList) and the actual content
 * (product names, prices, descriptions, links) already in the HTML. app.js then replaces that
 * content with the interactive version, so visitors see exactly the same thing.
 *
 * Routed from .htaccess. On any error it falls back to the plain static file.
 */
declare(strict_types=1);

$page = preg_replace('/[^a-z]/', '', (string) ($_GET['page'] ?? 'index'));
if (!in_array($page, ['index', 'shop', 'product'], true)) $page = 'index';
$file = dirname(__DIR__) . "/$page.html";

try {
    require __DIR__ . '/lib/core.php';
    require __DIR__ . '/lib/auth.php';
    require __DIR__ . '/lib/store.php';
    require __DIR__ . '/lib/seo_text.php';
    date_default_timezone_set((string) config('timezone', 'Asia/Kolkata'));
    $html = (string) file_get_contents($file);
    $data = cache_get('store', 300);
    if (!$data) { $data = store_payload(false); cache_put('store', $data); }
    $out = render_page($page, $html, $data);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=60');
    header('X-Content-Type-Options: nosniff');
    echo $out;
} catch (Throwable $e) {
    if (function_exists('log_error')) { try { log_error('warning', 'SEO render fallback: ' . $e->getMessage(), $e->getFile(), $e->getLine()); } catch (Throwable $x) {} }
    header('Content-Type: text/html; charset=utf-8');
    readfile($file);
}

function h($s): string { return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

function money_txt($n): string { return '₹' . number_format((float) $n, ((float) $n == floor((float) $n)) ? 0 : 2); }

function abs_url(string $base, ?string $path): ?string
{
    if (!$path) return null;
    return preg_match('#^https?://#', $path) ? $path : $base . ltrim($path, '/');
}

/** Replace or add head tags. */
function set_head(string $html, array $meta): string
{
    if (isset($meta['title'])) { $t = '<title>' . h($meta['title']) . '</title>'; $html = preg_replace_callback('#<title>.*?</title>#s', fn() => $t, $html, 1); }
    $tags = [
        ['name', 'description', $meta['description'] ?? null], ['name', 'robots', $meta['robots'] ?? null],
        ['name', 'google-site-verification', $meta['google'] ?? null], ['name', 'keywords', $meta['keywords'] ?? null],
        ['property', 'og:title', $meta['title'] ?? null], ['property', 'og:description', $meta['description'] ?? null],
        ['property', 'og:url', $meta['canonical'] ?? null], ['property', 'og:image', $meta['image'] ?? null], ['property', 'og:type', $meta['og_type'] ?? null],
        ['name', 'twitter:title', $meta['title'] ?? null], ['name', 'twitter:description', $meta['description'] ?? null], ['name', 'twitter:image', $meta['image'] ?? null],
    ];
    foreach ($tags as [$attr, $key, $val]) {
        if ($val === null || $val === '') continue;
        $re = '#<meta\s+' . $attr . '="' . preg_quote($key, '#') . '"\s+content="[^"]*">#';
        $tag = '<meta ' . $attr . '="' . h($key) . '" content="' . h($val) . '">';
        $html = preg_match($re, $html) ? preg_replace_callback($re, fn() => $tag, $html, 1) : str_replace('</head>', "  $tag\n</head>", $html);
    }
    if (!empty($meta['canonical'])) {
        $tag = '<link rel="canonical" href="' . h($meta['canonical']) . '">';
        $html = preg_match('#<link rel="canonical" href="[^"]*">#', $html) ? preg_replace_callback('#<link rel="canonical" href="[^"]*">#', fn() => $tag, $html, 1) : str_replace('</head>', "  $tag\n</head>", $html);
    }
    foreach ($meta['jsonld'] ?? [] as $ld) {
        $html = str_replace('</head>', '  <script type="application/ld+json">' . json_encode($ld, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) . "</script>\n</head>", $html);
    }
    return $html;
}

/** No selling price yet: shown as "Price on request", without an offer in the structured data. */
function on_request(array $p): bool { return !($p['regular_price'] > 0); }

function price_html(array $p): string
{
    if (on_request($p)) return '<div class="price"><b>Price on request</b></div>';
    return '<div class="price"><b>' . money_txt($p['price']) . '</b>' . (!empty($p['mrp']) ? '<s>' . money_txt($p['mrp']) . '</s>' : '') . '</div>';
}

function product_link(array $p): string { return 'product.html?id=' . rawurlencode($p['id']); }

function product_card_html(array $p): string
{
    $img = $p['images'][0]['thumb'] ?? null;
    return '<article class="card"><a href="' . h(product_link($p)) . '" class="card-link">'
        . ($img ? '<div class="pvisual"><img src="' . h($img) . '" alt="' . h($p['name']) . '" loading="lazy"></div>' : '<div class="pvisual"><span aria-hidden="true">' . h($p['emoji'] ?: '🎁') . '</span></div>')
        . '<h3>' . h($p['name']) . '</h3></a>' . price_html($p) . '</article>';
}

function render_page(string $page, string $html, array $d): string
{
    $s = $d['settings'];
    $base = rtrim((string) config('site_url', 'https://www.sovamart.in'), '/') . '/';
    $store = $s['general']['store_name'];
    $defaultImg = abs_url($base, $s['seo']['og_image'] ?: 'assets/img/og-image.png');
    $google = $s['seo']['google_verification'] ?: null;
    $robotsAll = empty($s['seo']['robots_index']) ? 'noindex, nofollow' : null;
    $cats = array_column($d['categories'], null, 'id');
    $orgLd = ['@context' => 'https://schema.org', '@type' => 'Organization', 'name' => $store, 'url' => $base,
        'logo' => $base . 'assets/img/brand/sova-logo.png', 'telephone' => $s['contact']['phone'], 'email' => $s['contact']['email']];

    if ($page === 'product') {
        $slug = (string) ($_GET['id'] ?? '');
        $p = null;
        foreach ($d['products'] as $x) if ($x['id'] === $slug) { $p = $x; break; }
        if (!$p) {
            http_response_code(404);
            return set_head($html, ['title' => "Product not found — $store", 'robots' => 'noindex, follow', 'google' => $google]);
        }
        $url = $base . product_link($p);
        $cat = $cats[$p['category']] ?? null; $sub = $cats[$p['subcategory']] ?? null;
        $images = array_values(array_filter(array_map(fn($i) => abs_url($base, $i['src']), $p['images'] ?? [])));
        $img = abs_url($base, $p['seo']['image'] ?? null) ?: ($images[0] ?? $defaultImg);
        $title = $p['seo']['title'] ?: (!on_request($p) ? "{$p['name']} Price " . money_txt($p['price']) . " | $store, Dhupguri" : "{$p['name']} | $store, Dhupguri");
        $desc = $p['seo']['description'] ?: mb_substr("Buy {$p['name']}" . (!on_request($p) ? ' for ' . money_txt($p['price']) : '') . " at $store, {$s['contact']['city']}. " . product_blurb($p) . ($sub ? $sub['name'] . '. ' : ($cat ? $cat['name'] . '. ' : ''))
            . (!on_request($p) && (float) $p['price'] >= (float) $s['shipping']['free_above'] ? 'Free delivery, ' : '') . 'Cash on Delivery & UPI.', 0, 300);
        $crumbs = [['Home', $base]]; if ($cat) $crumbs[] = [$cat['name'], $base . 'shop.html?cat=' . rawurlencode($cat['id'])]; if ($sub) $crumbs[] = [$sub['name'], $base . 'shop.html?cat=' . rawurlencode($sub['id'])]; $crumbs[] = [$p['name'], $url];
        $productLd = ['@context' => 'https://schema.org', '@type' => 'Product', 'name' => $p['name'], 'sku' => $p['sku'], 'description' => $p['description'] ?: $desc,
            'image' => $images ?: [$img], 'brand' => ['@type' => 'Brand', 'name' => $p['brand'] ?: $store], 'category' => $cat['name'] ?? null,
            'offers' => ['@type' => 'Offer', 'url' => $url, 'priceCurrency' => 'INR', 'price' => number_format((float) $p['price'], 2, '.', ''),
                'priceValidUntil' => date('Y-12-31'), 'itemCondition' => 'https://schema.org/NewCondition',
                'availability' => $p['stock'] > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                'seller' => ['@type' => 'Organization', 'name' => $store],
                'shippingDetails' => ['@type' => 'OfferShippingDetails', 'shippingDestination' => ['@type' => 'DefinedRegion', 'addressCountry' => 'IN'],
                    'shippingRate' => ['@type' => 'MonetaryAmount', 'value' => (float) $p['price'] >= (float) $s['shipping']['free_above'] ? 0 : (float) $s['shipping']['fee'], 'currency' => 'INR']],
                'hasMerchantReturnPolicy' => ['@type' => 'MerchantReturnPolicy', 'applicableCountry' => 'IN', 'returnPolicyCategory' => 'https://schema.org/MerchantReturnFiniteReturnWindow', 'merchantReturnDays' => 7]]];
        if (on_request($p)) unset($productLd['offers']);
        $html = set_head($html, ['title' => $title, 'description' => $desc, 'canonical' => $url, 'image' => $img, 'og_type' => 'product', 'robots' => $robotsAll,
            'google' => $google, 'keywords' => $p['seo']['keywords'] ?: implode(', ', $p['tags'] ?? []),
            'jsonld' => [$productLd, breadcrumbs_ld($crumbs)]]);
        $body = '<nav class="crumbs">' . implode(' › ', array_map(fn($c) => '<a href="' . h($c[1]) . '">' . h($c[0]) . '</a>', array_slice($crumbs, 0, -1))) . ' › <span>' . h($p['name']) . '</span></nav>'
            . '<div class="product-layout"><div class="gallery">' . ($images ? '<div class="pvisual large"><img src="' . h($p['images'][0]['src']) . '" alt="' . h($p['name']) . '"></div>' : '<div class="pvisual large"><span aria-hidden="true">' . h($p['emoji'] ?: '🎁') . '</span></div>') . '</div>'
            . '<div class="product-info"><h1>' . h($p['name']) . '</h1>' . price_html($p)
            . '<p class="muted">' . (on_request($p) ? 'Ask us on WhatsApp for price and stock' : 'Inclusive of all taxes · ' . ($p['stock'] > 0 ? 'In stock' : 'Out of stock')) . '</p><div class="desc">' . nl2br(h($p['description'])) . '</div>'
            . '<ul class="facts">' . ($cat ? '<li><b>Category:</b> ' . h($cat['name']) . ($sub ? ' › ' . h($sub['name']) : '') . '</li>' : '') . ($p['age'] ? '<li><b>Suitable for:</b> ' . h($p['age']) . '</li>' : '') . '<li><b>SKU:</b> ' . h($p['sku']) . '</li></ul></div></div>';
        return str_replace('<div id="product"></div>', '<div id="product">' . $body . '</div>', $html);
    }

    if ($page === 'shop') {
        $catId = (string) ($_GET['cat'] ?? ''); $q = trim((string) ($_GET['q'] ?? ''));
        $c = $cats[$catId] ?? null;
        $list = $d['products'];
        if ($c) $list = array_values(array_filter($list, fn($p) => $p['category'] === $c['id'] || $p['subcategory'] === $c['id']));
        if ($q !== '') { $ql = mb_strtolower($q); $list = array_values(array_filter($list, fn($p) => str_contains(mb_strtolower($p['name'] . ' ' . $p['description'] . ' ' . implode(' ', $p['tags'] ?? [])), $ql))); }
        $name = $c ? $c['name'] : ($q !== '' ? "Search: $q" : 'All Products');
        $text = $c && $q === '' ? category_seo($c['id'], $list) : null;
        $url = $base . 'shop.html' . ($c ? '?cat=' . rawurlencode($c['id']) : '');
        $title = $c ? (($c['seo']['title'] ?? '') ?: $text[0] ?? "{$c['name']} — Buy Online in Dhupguri | $store") : ($q !== '' ? "“{$q}” — {$store}" : "Shop Toys, Gifts & Party Supplies Online | $store");
        $desc = $c ? (($c['seo']['description'] ?? '') ?: ($c['description'] ?: $text[1] ?? "Shop {$c['name']} at $store, Dhupguri. " . count($list) . " products with Cash on Delivery & UPI, free delivery above ₹" . (int) $s['shipping']['free_above'] . '.'))
            : "Browse " . count($d['products']) . " toys, gifts, stationery, decor and party supplies at $store, Dhupguri. Cash on Delivery & UPI.";
        $itemLd = ['@context' => 'https://schema.org', '@type' => 'ItemList', 'name' => $name, 'itemListElement' => array_map(fn($p, $i) => ['@type' => 'ListItem', 'position' => $i + 1, 'url' => $base . product_link($p), 'name' => $p['name']], array_slice($list, 0, 50), array_keys(array_slice($list, 0, 50)))];
        $crumbs = [['Home', $base], ['Shop', $base . 'shop.html']]; if ($c) $crumbs[] = [$c['name'], $url];
        $html = set_head($html, ['title' => $title, 'description' => mb_substr($desc, 0, 300), 'canonical' => $url, 'image' => abs_url($base, $c['image'] ?? null) ?: $defaultImg,
            'robots' => ($q !== '' || ($c && !$list)) ? 'noindex, follow' : $robotsAll, 'google' => $google, 'jsonld' => [$itemLd, breadcrumbs_ld($crumbs)]]);
        $h1 = '<h1 id="shopTitle">' . h($name) . '</h1>'; $html = preg_replace_callback('#<h1 id="shopTitle">.*?</h1>#s', fn() => $h1, $html, 1);
        $grid = $list ? '<h2 class="sr-only">Products</h2><div class="grid">' . implode('', array_map('product_card_html', $list)) . '</div>' : '<div class="empty"><p>No products found.</p></div>';
        if ($text) $html = str_replace('</main>', seo_block("{$c['name']} at $store, Dhupguri", $text[2], $d['categories'], $c['id']) . '</main>', $html);
        return str_replace('<div id="shopGrid"></div>', '<div id="shopGrid">' . $grid . '</div>', $html);
    }

    // index
    $g = $s['general'];
    $siteLd = ['@context' => 'https://schema.org', '@type' => 'WebSite', 'name' => $store, 'url' => $base,
        'potentialAction' => ['@type' => 'SearchAction', 'target' => $base . 'shop.html?q={search_term_string}', 'query-input' => 'required name=search_term_string']];
    $html = set_head($html, ['title' => $g['site_title'], 'description' => $g['site_description'], 'canonical' => $base, 'image' => $defaultImg, 'robots' => $robotsAll,
        'google' => $google, 'jsonld' => [$orgLd, $siteLd]]);
    $html = str_replace('</head>', home_preloads($s['home']) . "</head>", $html);
    // Same list as the homepage in app.js: each main category, then its subcategories from 5 products up.
    $top = [];
    foreach ($d['categories'] as $c) {
        if ($c['parent'] || $c['count'] <= 0) continue;
        $top[] = $c;
        foreach ($d['categories'] as $sub) if ($sub['parent'] === $c['id'] && $sub['count'] >= 5) $top[] = $sub;
    }
    $feat = array_slice(array_values(array_filter($d['products'], fn($p) => $p['featured'] || $p['bestseller'])) ?: $d['products'], 0, 12);
    $body = '<section class="hero"><div class="container"><div><h1>' . h($s['home']['hero_title']) . ' <span>' . h($s['home']['hero_highlight']) . '</span></h1><p>' . h($s['home']['hero_text']) . '</p><a href="shop.html" class="btn">Shop now</a></div></div></section>'
        . '<section><div class="container"><div class="section-head"><h2>Shop by category</h2></div><div class="cats">' . implode('', array_map(fn($c) => '<a class="cat" href="shop.html?cat=' . h(rawurlencode($c['id'])) . '"><span>' . h($c['name']) . '</span></a>', $top)) . '</div></div></section>'
        . '<section><div class="container"><div class="section-head"><h2>Featured</h2></div><div class="grid">' . implode('', array_map('product_card_html', $feat)) . '</div></div></section>';
    $html = str_replace('</main>', seo_block("Toy and gift shop in Dhupguri", "$store is a toy and gift shop (খেলনা ও উপহারের দোকান) on Thana Road, opposite the Fish Market, in Dhupguri, Jalpaiguri district, West Bengal. We sell kids toys, remote control cars, drones, soft toys, games, LED lamps, birthday gifts and stationery. Visit the shop or order online with Cash on Delivery or UPI.", $d['categories']) . '</main>', $html);
    return preg_replace_callback('#<div id="home">.*?</div></div></div>#s', fn() => '<div id="home">' . $body . '</div>', $html, 1);
}

/** Start the store data and the first banner downloading before the scripts run. */
function home_preloads(array $home): string
{
    $out = '  <link rel="preload" href="api/store" as="fetch" crossorigin="anonymous">' . "\n";
    $img = ltrim((string) ($home['hero_banner_1'] ?? ''), '/');
    $hero = array_column($home['sections'] ?? [], 'enabled', 'key')['hero'] ?? true;
    if (!$img || !$hero || empty($home['hero_only_banners']) || !preg_match('/\.(webp|jpe?g|png)$/i', $img)) return $out;
    $set = preg_match('#^(assets/img/banners/sova-banner-[12])\.webp$#', $img, $m)
        ? ' imagesrcset="' . h("$m[1]-800.webp 800w, $m[1]-1200.webp 1200w, $img 1820w") . '" imagesizes="100vw"' : '';
    return $out . '  <link rel="preload" as="image" href="' . h($img) . '"' . $set . ' fetchpriority="high">' . "\n";
}

function breadcrumbs_ld(array $crumbs): array
{
    return ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => array_map(fn($c, $i) => ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $c[0], 'item' => $c[1]], $crumbs, array_keys($crumbs))];
}
