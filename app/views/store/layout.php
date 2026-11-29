<?php
$shop = setting('shop_name');
$pageTitle = isset($title) ? $title . ' · ' . $shop : $shop . (setting('tagline') ? ' · ' . setting('tagline') : '');
$desc = $metaDescription ?? setting('meta_description');
$theme = preg_match('/^#[0-9a-fA-F]{6}$/', setting('theme_color')) ? setting('theme_color') : '#e11d48';
$wa = setting('whatsapp') ?: setting('phone');
$logo = setting('logo');
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= e($pageTitle) ?></title>
<meta name="description" content="<?= e($desc) ?>">
<meta name="theme-color" content="<?= e($theme) ?>">
<meta property="og:title" content="<?= e($pageTitle) ?>">
<meta property="og:description" content="<?= e($desc) ?>">
<meta property="og:site_name" content="<?= e($shop) ?>">
<?php if (!empty($ogImage) || $logo): ?><meta property="og:image" content="<?= e($ogImage ?? abs_url($logo)) ?>"><?php endif; ?>
<?php if ($logo): ?><link rel="icon" href="<?= e(img($logo)) ?>"><?php endif; ?>
<link rel="stylesheet" href="<?= e(asset('assets/css/store.css')) ?>">
<style>:root{--brand:<?= e($theme) ?>}</style>
</head>
<body data-base="<?= e(BASE) ?>" data-currency="<?= e(setting('currency')) ?>">
<header class="top">
  <div class="wrap top-inner">
    <a class="brand" href="<?= e(url('/')) ?>">
      <?php if ($logo): ?><img src="<?= e(img($logo)) ?>" alt=""><?php else: ?><span class="brand-mark"><?= e(mb_substr($shop, 0, 1)) ?></span><?php endif; ?>
      <span class="brand-text"><strong><?= e($shop) ?></strong><?php if (setting('tagline')): ?><small><?= e(setting('tagline')) ?></small><?php endif; ?></span>
    </a>
    <form class="search" action="<?= e(url('search')) ?>" method="get" role="search">
      <input type="search" name="q" value="<?= e($q ?? '') ?>" placeholder="Search toys & gifts" aria-label="Search products">
      <button aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M10 4a6 6 0 1 0 3.7 10.7l4.8 4.8 1.4-1.4-4.8-4.8A6 6 0 0 0 10 4zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"/></svg></button>
    </form>
    <a class="cart-btn" href="<?= e(url('cart')) ?>" aria-label="Cart">
      <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5.2 4l.4 2H21l-2.2 8.4a2 2 0 0 1-2 1.6H8.4a2 2 0 0 1-2-1.6L4.2 2H1V0h4.8l.4 2"/></svg>
      <span class="badge" data-cart-count hidden>0</span>
    </a>
  </div>
  <?php $cats = categories_active(); if ($cats): ?>
  <nav class="chips wrap" aria-label="Categories">
    <a href="<?= e(url('/')) ?>" class="<?= empty($activeCat) && empty($q) && ($title ?? '') === '' ? 'on' : '' ?>">All</a>
    <?php foreach ($cats as $c): ?>
      <a href="<?= e(url('c/' . $c['slug'])) ?>" class="<?= ($activeCat ?? 0) === (int)$c['id'] ? 'on' : '' ?>"><?= e($c['name']) ?></a>
    <?php endforeach; ?>
  </nav>
  <?php endif; ?>
</header>

<main class="wrap">
  <?php foreach (flashes() as [$type, $msg]): ?>
    <div class="alert alert-<?= e($type) ?>"><?= e($msg) ?></div>
  <?php endforeach; ?>
  <?= $content ?>
</main>

<footer class="foot">
  <div class="wrap foot-grid">
    <div>
      <strong><?= e($shop) ?></strong>
      <?php if (setting('address')): ?><p><?= nl2br(e(setting('address'))) ?></p><?php endif; ?>
      <?php if (setting('footer_text')): ?><p><?= nl2br(e(setting('footer_text'))) ?></p><?php endif; ?>
    </div>
    <div>
      <?php if (setting('phone')): ?><p>Call: <a href="tel:<?= e(digits(setting('phone'))) ?>"><?= e(setting('phone')) ?></a></p><?php endif; ?>
      <?php if ($wa): ?><p>WhatsApp: <a href="<?= e(whatsapp_link($wa)) ?>" target="_blank" rel="noopener"><?= e($wa) ?></a></p><?php endif; ?>
      <?php if (setting('email')): ?><p>Email: <a href="mailto:<?= e(setting('email')) ?>"><?= e(setting('email')) ?></a></p><?php endif; ?>
    </div>
    <div>
      <p><a href="<?= e(url('track')) ?>">Track your order</a></p>
      <?php if (setting('instagram')): ?><p><a href="<?= e(setting('instagram')) ?>" target="_blank" rel="noopener">Instagram</a></p><?php endif; ?>
      <?php if (setting('facebook')): ?><p><a href="<?= e(setting('facebook')) ?>" target="_blank" rel="noopener">Facebook</a></p><?php endif; ?>
    </div>
  </div>
  <p class="wrap copy">© <?= date('Y') ?> <?= e($shop) ?></p>
</footer>

<a class="cartbar" href="<?= e(url('cart')) ?>" data-cartbar hidden>
  <span><b data-cart-count>0</b> items · <b data-cart-total></b></span>
  <span>View cart →</span>
</a>
<?php if ($wa): ?>
<a class="wa-float" href="<?= e(whatsapp_link($wa, 'Hi ' . $shop . ', I have a question.')) ?>" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">
  <svg viewBox="0 0 32 32" width="28" height="28"><path fill="#fff" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.7a10.7 10.7 0 0 1-5.5-1.5l-.4-.2-3.9 1 1-3.8-.2-.4A10.7 10.7 0 1 1 16 26.7zm5.9-8c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.8 8.8 0 0 1-4.4-3.8c-.3-.6.3-.5 1-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.6 3.6 0 0 0-1.1 2.7 6.3 6.3 0 0 0 1.3 3.3 14.4 14.4 0 0 0 5.5 4.9c2 .9 2.8.9 3.9.8a3.3 3.3 0 0 0 2.1-1.5 2.7 2.7 0 0 0 .2-1.5c-.1-.2-.3-.3-.7-.5z"/></svg>
</a>
<?php endif; ?>
<script src="<?= e(asset('assets/js/store.js')) ?>"></script>
</body>
</html>
