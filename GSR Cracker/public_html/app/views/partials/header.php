<?php
/** @var array $meta */
$meta = $meta ?? [];
$siteName = setting('site_name');
$title = !empty($meta['raw_title']) ? ($meta['title'] ?? $siteName) : (($meta['title'] ?? '') !== '' ? $meta['title'] . ' | ' . $siteName : $siteName);
$description = $meta['description'] ?? setting('seo_description');
$canonical = isset($meta['canonical']) ? abs_url($meta['canonical']) : null;
$ogImage = $meta['image'] ?? (setting('og_image') ? upload_url(setting('og_image')) : '/assets/img/og-image.jpg');
$favicon = setting('favicon') ? upload_url_sm(setting('favicon')) : null;
$current = request_path();
$nav = [
    '/' => 'Home',
    '/about' => 'About',
    '/products' => 'Products',
    '/categories' => 'Categories',
    '/gallery' => 'Gallery',
    '/festivals' => 'Festivals',
    '/safety' => 'Safety',
    '/contact' => 'Contact',
];
$isActive = function (string $href) use ($current): bool {
    if ($href === '/') {
        return $current === '/';
    }
    if ($href === '/products') {
        return $current === '/products' || str_starts_with($current, '/product/') || str_starts_with($current, '/category/');
    }
    return $current === $href;
};
$socials = array_filter(['Facebook' => setting('social_facebook'), 'Instagram' => setting('social_instagram'), 'YouTube' => setting('social_youtube')], fn($u) => safe_url($u) !== '');
?><!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= e($title) ?></title>
<meta name="description" content="<?= e($description) ?>">
<?php if (setting('seo_keywords') !== '' && ($meta['canonical'] ?? '') === '/'): ?><meta name="keywords" content="<?= e(setting('seo_keywords')) ?>">
<?php endif; ?>
<?php if (!empty($meta['noindex'])): ?><meta name="robots" content="noindex, follow">
<?php else: ?><meta name="robots" content="index, follow, max-image-preview:large">
<?php endif; ?>
<?php if ($canonical): ?><link rel="canonical" href="<?= e($canonical) ?>">
<?php endif; ?>
<meta name="theme-color" content="#070b1f">
<meta name="geo.region" content="IN-WB">
<meta name="geo.placename" content="Dhupguri, Jalpaiguri">
<meta property="og:site_name" content="<?= e($siteName) ?>">
<meta property="og:type" content="<?= e(($meta['type'] ?? '') === 'product' ? 'product' : 'website') ?>">
<meta property="og:title" content="<?= e($title) ?>">
<meta property="og:description" content="<?= e($description) ?>">
<?php if ($canonical): ?><meta property="og:url" content="<?= e($canonical) ?>">
<?php endif; ?>
<meta property="og:image" content="<?= e(abs_url($ogImage)) ?>">
<meta property="og:locale" content="en_IN">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="<?= e($title) ?>">
<meta name="twitter:description" content="<?= e($description) ?>">
<meta name="twitter:image" content="<?= e(abs_url($ogImage)) ?>">
<?php if (setting('gsc_verification') !== ''): ?><meta name="google-site-verification" content="<?= e(setting('gsc_verification')) ?>">
<?php endif; ?>
<?php if ($favicon): ?>
<link rel="icon" href="<?= e($favicon) ?>">
<link rel="apple-touch-icon" href="<?= e($favicon) ?>">
<?php else: ?>
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<?php endif; ?>
<link rel="manifest" href="/assets/site.webmanifest">
<link rel="preload" href="/assets/fonts/cinzel-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/inter-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="<?= e(asset('css/site.css')) ?>">
<?= view('partials/schema', ['meta' => $meta]) ?>
<?php if (preg_match('/^G-[A-Z0-9]{4,20}$/', setting('ga4_id'))): ?>
<script async src="https://www.googletagmanager.com/gtag/js?id=<?= e(setting('ga4_id')) ?>"></script>
<?php endif; ?>
<script src="<?= e(asset('js/site.js')) ?>" defer></script>
</head>
<body<?php if (preg_match('/^G-[A-Z0-9]{4,20}$/', setting('ga4_id'))): ?> data-ga="<?= e(setting('ga4_id')) ?>"<?php endif; ?>>
<a class="skip-link" href="#main">Skip to content</a>
<?php if (setting_bool('announcement_enabled') && setting('announcement_text') !== ''): ?>
<div class="announce" role="region" aria-label="Announcement">
  <div class="container">
    <?php $al = safe_url(setting('announcement_link')); ?>
    <?php if ($al): ?><a href="<?= e($al) ?>"><?= e(setting('announcement_text')) ?> <span aria-hidden="true">→</span></a>
    <?php else: ?><span><?= e(setting('announcement_text')) ?></span><?php endif; ?>
  </div>
</div>
<?php endif; ?>
<header class="site-header" id="top">
  <div class="topbar">
    <div class="container topbar-inner">
      <span class="topbar-loc"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg><?= e(setting('address_locality')) ?>, <?= e(setting('address_district')) ?>, <?= e(setting('address_region')) ?></span>
      <span class="topbar-links">
        <a href="<?= e(tel_href(setting('phone'))) ?>"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1Z"/></svg><?= e(format_phone(setting('phone'))) ?></a>
        <a href="/legal">Legal &amp; licensing</a>
      </span>
    </div>
  </div>
  <div class="container nav-row">
    <a class="brand" href="/" aria-label="<?= e($siteName) ?> home">
      <?php if (setting('logo')): ?>
        <img src="<?= e(upload_url_sm(setting('logo'))) ?>" alt="<?= e($siteName) ?> logo" class="brand-logo" width="160" height="56">
      <?php else: ?>
        <?= view('partials/brand-mark') ?>
      <?php endif; ?>
    </a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Open menu">
      <span></span><span></span><span></span>
    </button>
    <nav class="site-nav" id="site-nav" aria-label="Main">
      <ul>
        <?php foreach ($nav as $href => $label): ?>
          <li><a href="<?= e($href) ?>"<?= $isActive($href) ? ' aria-current="page"' : '' ?>><?= e($label) ?></a></li>
        <?php endforeach; ?>
      </ul>
      <a class="btn btn-gold btn-sm nav-cta" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener" data-track="whatsapp_nav">
        <?= view('partials/icon-whatsapp') ?> WhatsApp
      </a>
    </nav>
  </div>
</header>
<main id="main">
<?php foreach (take_flashes() as $f): ?>
  <div class="container"><div class="notice notice-<?= e($f['type']) ?>" role="status"><?= e($f['message']) ?></div></div>
<?php endforeach; ?>
