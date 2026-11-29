<?php
$me = admin_user();
$newOrders = (int)scalar("SELECT COUNT(*) FROM orders WHERE status = 'new'");
$path = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '';
$nav = [
    'admin' => 'Dashboard',
    'admin/orders' => 'Orders',
    'admin/products' => 'Products',
    'admin/categories' => 'Categories',
    'admin/settings' => 'Settings',
    'admin/account' => 'Account',
];
$isOn = function (string $href) use ($path) {
    $u = url($href);
    return $href === 'admin' ? rtrim($path, '/') === rtrim($u, '/') : str_starts_with($path, $u);
};
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title><?= e(($title ?? 'Admin') . ' · ' . setting('shop_name') . ' admin') ?></title>
<link rel="stylesheet" href="<?= e(asset('assets/css/admin.css')) ?>">
</head>
<body>
<div class="shell">
  <aside class="side">
    <a class="side-brand" href="<?= e(url('admin')) ?>"><?= e(setting('shop_name')) ?> <small>Admin</small></a>
    <nav>
      <?php foreach ($nav as $href => $label): ?>
        <a href="<?= e(url($href)) ?>" class="<?= $isOn($href) ? 'on' : '' ?>"><?= e($label) ?><?php if ($href === 'admin/orders' && $newOrders): ?> <span class="pill"><?= $newOrders ?></span><?php endif; ?></a>
      <?php endforeach; ?>
    </nav>
    <div class="side-foot">
      <a href="<?= e(url('/')) ?>" target="_blank" rel="noopener">View shop ↗</a>
      <form method="post" action="<?= e(url('admin/logout')) ?>"><?= csrf_field() ?><button class="linkbtn">Log out (<?= e($me['username'] ?? '') ?>)</button></form>
    </div>
  </aside>
  <main class="main">
    <?php foreach (flashes() as [$type, $msg]): ?>
      <div class="alert alert-<?= e($type) ?>"><?= e($msg) ?></div>
    <?php endforeach; ?>
    <?= $content ?>
  </main>
</div>
<script src="<?= e(asset('assets/js/admin.js')) ?>"></script>
</body>
</html>
