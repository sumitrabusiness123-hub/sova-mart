<?php
$newCount = 0;
try {
    $newCount = (int) db_value("SELECT COUNT(*) FROM enquiries WHERE status = 'new'");
} catch (Throwable) {
}
$menu = [
    'dashboard' => ['/admin/dashboard', 'Dashboard', '◧'],
    'enquiries' => ['/admin/enquiries', 'Enquiries', '✉'],
    'products' => ['/admin/products', 'Products', '✦'],
    'categories' => ['/admin/categories', 'Categories', '▦'],
    'gallery' => ['/admin/gallery', 'Gallery', '▣'],
    'banners' => ['/admin/banners', 'Homepage banners', '▭'],
    'festivals' => ['/admin/festivals', 'Festivals', '✺'],
    'faqs' => ['/admin/faqs', 'FAQ', '?'],
    'content' => ['/admin/content/general', 'Website content', '✎'],
    'profile' => ['/admin/profile', 'Profile & password', '☺'],
    'backup' => ['/admin/backup', 'Backup', '⇩'],
];
?><!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title><?= e($title) ?> · <?= e(setting('site_name')) ?> admin</title>
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="<?= e(asset('css/admin.css')) ?>">
<script src="<?= e(asset('js/admin.js')) ?>" defer></script>
</head>
<body class="admin">
<header class="a-top">
  <button class="a-menu" type="button" aria-controls="a-side" aria-expanded="false">☰ <span class="sr-only">Menu</span></button>
  <a class="a-brand" href="/admin/dashboard"><span class="a-brand-mark">✸</span> <?= e(setting('site_name')) ?> <small>Admin</small></a>
  <div class="a-top-right">
    <a href="/" target="_blank" rel="noopener">View website ↗</a>
    <form action="/admin/logout" method="post"><?= csrf_field() ?><button type="submit" class="linklike">Sign out</button></form>
  </div>
</header>
<div class="a-wrap">
  <nav class="a-side" id="a-side" aria-label="Admin">
    <ul>
      <?php foreach ($menu as $key => [$href, $label, $icon]): ?>
        <li><a href="<?= e($href) ?>"<?= $section === $key ? ' aria-current="page"' : '' ?>><span class="ic" aria-hidden="true"><?= e($icon) ?></span><?= e($label) ?><?php if ($key === 'enquiries' && $newCount): ?><span class="badge"><?= $newCount ?></span><?php endif; ?></a></li>
      <?php endforeach; ?>
    </ul>
    <p class="a-side-foot">Signed in as <strong><?= e($admin['name'] ?: $admin['username']) ?></strong></p>
  </nav>
  <main class="a-main">
    <h1 class="a-title"><?= e($title) ?></h1>
    <?php foreach (take_flashes() as $f): ?>
      <div class="flash flash-<?= e($f['type']) ?>" role="status"><?= e($f['message']) ?></div>
    <?php endforeach; ?>
    <?= $content ?>
  </main>
</div>
</body>
</html>
