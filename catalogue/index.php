<?php
// Online catalogue: server renders the page shell + the first view, app.js takes over.
require dirname(__DIR__) . '/lib.php';
header('X-Frame-Options: SAMEORIGIN');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
$otp = otp_conf();
// With SMS OTP on, the Firebase SDK (pinned version) and Google reCAPTCHA must be allowed to load.
$g = $otp ? ['script' => " https://www.gstatic.com https://www.google.com https://apis.google.com", 'style' => " 'unsafe-inline'",
    'frame' => " https://www.google.com https://recaptcha.google.com https://" . $otp['authDomain'], 'img' => " https://www.gstatic.com",
    'connect' => " https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://www.google.com"]
    : ['script' => '', 'style' => '', 'frame' => '', 'img' => '', 'connect' => ''];
header("Content-Security-Policy: default-src 'self'; img-src 'self' data:{$g['img']}; style-src 'self'{$g['style']}; script-src 'self'{$g['script']}; connect-src 'self'{$g['connect']}; frame-src 'self'{$g['frame']}; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");

$shop = content()['shop'];
$theme = theme(); $name = $theme['name'];
$logo = $theme['logo'] ? img_url($theme['logo']) : '/assets/favicon.svg';
$products = products();
$counts = []; $covers = [];
foreach ($products as $p) foreach ($p['cats'] ?? [] as $cid) {
    $counts[$cid] = ($counts[$cid] ?? 0) + 1;
    if (!isset($covers[$cid]) && !empty($p['imgs'])) $covers[$cid] = $p['imgs'][0];
}
$byId = []; foreach ($products as $p) $byId[$p['id']] = $p;
$cats = [];
foreach (catalogues() as $c) {
    if (!empty($c['hidden'])) continue;
    $cover = !empty($c['coverimg']) ? $c['coverimg'] : ($c['cover'] && isset($byId[$c['cover']]['imgs'][0]) ? $byId[$c['cover']]['imgs'][0] : ($covers[$c['id']] ?? null));
    $cats[] = ['title' => $c['title'], 'slug' => $c['slug'], 'gated' => !empty($c['gated']),
        'count' => $counts[$c['id']] ?? 0, 'cover' => $cover ? img_url($cover) : null];
}
$vis = visitor();
$boot = ['shop' => ['name' => $name, 'phone' => $shop['phone'] ?? '', 'whatsapp' => $shop['whatsapp'] ?? '',
    'address' => $shop['address'] ?? '', 'email' => $shop['email'] ?? '', 'hours' => $shop['hours'] ?? ''],
    'catalogues' => $cats, 'me' => $vis ? ['phone' => $vis['phone'], 'name' => $vis['name'] ?? ''] : null,
    'otp' => $otp ? ['apiKey' => $otp['apiKey'], 'authDomain' => $otp['authDomain'], 'projectId' => $otp['projectId']] : null];

$current = null;
foreach ($cats as $c) if ($c['slug'] === ($_GET['c'] ?? '')) $current = $c;
$title = $current ? $current['title'] . ' – ' . $name . ' catalogue' : $name . ' catalogue – toys & gifts, Dhupguri';
$desc = $current ? $current['count'] . ' items in ' . $current['title'] . '. Add to your list and order on WhatsApp from Sova Mart, Dhupguri.'
    : 'Browse Sova Mart\'s toy and gift catalogues, add items to your list and send your order on WhatsApp.';
// Canonical URL on whichever domain serves the site (only well-formed host names are trusted).
$host = preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/i', $_SERVER['HTTP_HOST'] ?? '') ? strtolower($_SERVER['HTTP_HOST']) : 'www.sovamart.in';
$canon = 'https://' . $host . '/catalogue/' . ($current ? '?c=' . rawurlencode($current['slug']) : '');
?><!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= h($title) ?></title>
<meta name="description" content="<?= h($desc) ?>">
<link rel="canonical" href="<?= h($canon) ?>">
<meta property="og:title" content="<?= h($title) ?>">
<meta property="og:description" content="<?= h($desc) ?>">
<meta property="og:type" content="website">
<meta property="og:site_name" content="<?= h($name) ?>">
<meta property="og:locale" content="en_IN">
<meta property="og:url" content="<?= h($canon) ?>">
<meta property="og:image" content="https://<?= h($host) ?>/assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="<?= h($name) ?> logo – Gift &amp; Toy Shop, Dhupguri">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="<?= h($title) ?>">
<meta name="twitter:description" content="<?= h($desc) ?>">
<meta name="twitter:image" content="https://<?= h($host) ?>/assets/og-image.png">
<meta name="theme-color" content="#1f262b">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<script type="application/ld+json"><?= json_encode(['@context' => 'https://schema.org', '@type' => 'CollectionPage', 'name' => $title, 'description' => $desc, 'url' => $canon,
    'isPartOf' => ['@id' => 'https://www.sovamart.in/#site'],
    'breadcrumb' => ['@type' => 'BreadcrumbList', 'itemListElement' => array_values(array_filter([
        ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => 'https://' . $host . '/'],
        ['@type' => 'ListItem', 'position' => 2, 'name' => 'Catalogue', 'item' => 'https://' . $host . '/catalogue/'],
        $current ? ['@type' => 'ListItem', 'position' => 3, 'name' => $current['title'], 'item' => $canon] : null]))]],
    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<link rel="stylesheet" href="/catalogue/app.css?v=6">
<link rel="stylesheet" href="/catalogue/theme.php?v=<?= substr(md5(json_encode($theme)), 0, 8) ?>">
<script type="application/json" id="boot"><?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script src="/catalogue/app.js?v=4" defer></script>
</head>
<body>
<header class="bar" id="bar" hidden>
  <button class="icon-btn" id="back" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg></button>
  <div class="bar-title"><b id="bar-title"></b><small id="bar-sub"></small></div>
  <form id="bar-search" class="bar-search" hidden role="search"><input id="bar-q" type="search" placeholder="Search for products" aria-label="Search for products" enterkeyhint="search"></form>
  <button class="icon-btn" id="bar-search-btn" aria-label="Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
  <button class="icon-btn list-btn" data-open-list aria-label="My list"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a2 2 0 1 0 2 2 2 2 0 0 0-2-2zM1 2v2h2l3.6 7.6L5.2 14A2 2 0 0 0 7 17h12v-2H7.4a.2.2 0 0 1-.2-.2v-.1l.9-1.7h7.4a2 2 0 0 0 1.8-1l3.6-6.5A1 1 0 0 0 20 4H5.2l-.9-2zm16 16a2 2 0 1 0 2 2 2 2 0 0 0-2-2z"/></svg><span class="badge" hidden>0</span></button>
</header>

<main id="app">
  <section id="home">
    <div class="company">
      <a href="/" class="logo" aria-label="Sova Mart website"><img src="<?= h($logo) ?>" alt="" width="72" height="72"></a>
      <h1><?= h($name) ?></h1>
      <p><?= count($cats) ?> catalogues</p>
    </div>
    <form class="search" id="search" role="search" action="/catalogue/">
      <input name="q" id="q" type="search" placeholder="Search for products" aria-label="Search for products" autocomplete="off" enterkeyhint="search">
      <button aria-label="Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
    </form>
    <div class="cat-grid" id="cat-grid">
      <?php foreach ($cats as $c): ?>
      <a class="cat-tile" href="/catalogue/?c=<?= h(rawurlencode($c['slug'])) ?>" data-slug="<?= h($c['slug']) ?>">
        <span class="cat-img"><?php if ($c['cover'] && !str_starts_with($c['cover'], 'demo:')): ?><img src="<?= h($c['cover']) ?>" alt="" loading="lazy"><?php endif; ?></span>
        <span class="cat-cap"><b><?= h($c['title']) ?></b><span><?= (int)$c['count'] ?> item<?= $c['count'] == 1 ? '' : 's' ?></span></span>
      </a>
      <?php endforeach; ?>
    </div>
    <section class="contact" aria-label="Contact Sova Mart">
      <img src="<?= h($logo) ?>" alt="" width="48" height="48">
      <div><b><?= h($name) ?></b><span><?= h($shop['address'] ?? '') ?></span></div>
      <div class="contact-actions">
        <a class="pill" href="tel:<?= h(preg_replace('/[^\d+]/', '', $shop['phone'] ?? '')) ?>">Call</a>
        <a class="pill wa" href="https://wa.me/<?= h($shop['whatsapp'] ?? '') ?>" target="_blank" rel="noopener">WhatsApp</a>
      </div>
    </section>
  </section>

  <section id="list-view" hidden>
    <div class="locked-grid" id="locked-grid" hidden aria-hidden="true"></div>
    <div class="prod-grid" id="prod-grid"></div>
    <p class="empty" id="empty" hidden></p>
    <div class="loader" id="loader" hidden><span></span></div>
  </section>
</main>

<footer class="foot">
  <a href="/">Sova Mart website</a> · <a href="/#visit">Visit us</a> · © <?= date('Y') ?> Sova Mart, Dhupguri
</footer>

<button class="order-bar" id="order-bar" data-open-list hidden><span id="order-bar-text"></span><b>Review list →</b></button>

<!-- Phone gate -->
<div class="overlay" id="gate" hidden>
  <form class="sheet gate" id="gate-form" novalidate>
    <img class="gate-logo" src="<?= h($logo) ?>" alt="" width="64" height="64">
    <h2><?= h($name) ?></h2>
    <p>Enter your phone number to view this catalogue</p>
    <div class="phone">
      <select name="cc" aria-label="Country code"><option value="91">🇮🇳 +91</option><option value="977">🇳🇵 +977</option><option value="975">🇧🇹 +975</option><option value="880">🇧🇩 +880</option></select>
      <input name="phone" type="tel" inputmode="numeric" placeholder="Type phone" aria-label="Phone number" autocomplete="tel-national" required>
    </div>
    <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
    <div class="otp-step" id="otp-step" hidden>
      <p id="otp-sent"></p>
      <input name="code" class="otp-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code" aria-label="Code from SMS">
      <button type="button" class="link" id="otp-change">Change number</button>
    </div>
    <p class="err" role="alert"></p>
    <button class="btn-primary" id="gate-btn">START <span aria-hidden="true">→</span></button>
    <button type="button" class="link" id="gate-cancel" hidden>Cancel</button>
    <div id="recaptcha"></div>
    <?php if ($otp): ?><small class="rc-note">Protected by reCAPTCHA. Google <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Privacy</a> and <a href="https://policies.google.com/terms" target="_blank" rel="noopener">Terms</a> apply.</small><?php endif; ?>
  </form>
</div>

<!-- Product detail -->
<div class="overlay" id="pd" hidden>
  <div class="sheet pd" role="dialog" aria-modal="true" aria-labelledby="pd-name">
    <button class="close" data-close aria-label="Close">×</button>
    <div class="pd-media" id="pd-media"></div>
    <div class="pd-dots" id="pd-dots"></div>
    <div class="pd-body">
      <h2 id="pd-name"></h2>
      <p class="price" id="pd-price"></p>
      <p class="pd-desc" id="pd-desc"></p>
      <div id="pd-action"></div>
    </div>
  </div>
</div>

<!-- My list / checkout -->
<div class="overlay" id="review" hidden>
  <div class="sheet review" role="dialog" aria-modal="true" aria-labelledby="review-h">
    <button class="close" data-close aria-label="Close">×</button>
    <h2 id="review-h">My list</h2>
    <div id="review-lines"></div>
    <p class="review-total" id="review-total"></p>
    <form id="checkout" novalidate>
      <label>Your name<input name="name" required autocomplete="name"></label>
      <label class="ph">Mobile number
        <span class="phone"><select name="cc" aria-label="Country code"><option value="91">+91</option><option value="977">+977</option><option value="975">+975</option><option value="880">+880</option></select>
        <input name="phone" type="tel" inputmode="numeric" autocomplete="tel-national"></span></label>
      <label>Note for the shop (optional)<textarea name="note" rows="2" placeholder="Delivery, colour, age…"></textarea></label>
      <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
      <p class="err" role="alert"></p>
      <button class="btn-primary wide">Send order on WhatsApp</button>
    </form>
  </div>
</div>

<!-- Order sent -->
<div class="overlay" id="done" hidden>
  <div class="sheet done" role="dialog" aria-modal="true" aria-labelledby="done-h">
    <h2 id="done-h">Order saved ✓</h2>
    <p id="done-text"></p>
    <a class="btn-primary wide" id="done-wa" target="_blank" rel="noopener">Open WhatsApp again</a>
    <button class="link" data-close>Continue shopping</button>
  </div>
</div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
</body>
</html>
