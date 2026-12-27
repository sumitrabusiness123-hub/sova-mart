<?php
/** Inner page heading band with breadcrumbs. @var string $title @var ?string $intro @var array $crumbs */
$crumbs = $crumbs ?? [];
?>
<section class="page-hero">
  <canvas class="sky sky-mini" aria-hidden="true" data-intensity="low"></canvas>
  <div class="container page-hero-inner">
    <?php if ($crumbs): ?>
    <nav class="crumbs" aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        <?php foreach ($crumbs as $i => [$label, $href]): ?>
          <li><?php if ($i === array_key_last($crumbs)): ?><span aria-current="page"><?= e($label) ?></span><?php else: ?><a href="<?= e($href) ?>"><?= e($label) ?></a><?php endif; ?></li>
        <?php endforeach; ?>
      </ol>
    </nav>
    <?php endif; ?>
    <h1><?= e($title) ?></h1>
    <?php if (!empty($intro)): ?><p class="lead"><?= e($intro) ?></p><?php endif; ?>
  </div>
</section>
