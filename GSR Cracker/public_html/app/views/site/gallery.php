<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['Gallery', '/gallery']]]]) ?>
<?= view('partials/page-hero', ['title' => 'Product Gallery', 'intro' => 'Photos of our products and celebrations.', 'crumbs' => [['Gallery', '/gallery']]]) ?>
<section class="section section-tight">
  <div class="container">
    <?php if ($albums): ?>
    <nav class="chip-row" aria-label="Albums">
      <a class="chip<?= $album === '' ? ' is-active' : '' ?>" href="/gallery">All</a>
      <?php foreach ($albums as $a): ?>
        <a class="chip<?= $album === $a ? ' is-active' : '' ?>" href="/gallery?album=<?= e(rawurlencode($a)) ?>"><?= e($a) ?></a>
      <?php endforeach; ?>
    </nav>
    <?php endif; ?>

    <?php if ($items || $productPhotos): ?>
      <div class="gallery-grid" data-lightbox>
        <?php foreach ($items as $g): ?>
          <a class="gallery-item" href="<?= e(upload_url($g['image'])) ?>" data-caption="<?= e($g['title']) ?>">
            <img src="<?= e(upload_url_sm($g['image'])) ?>" alt="<?= e($g['title'] ?: 'GSR Fireworks gallery photo') ?>" loading="lazy" decoding="async">
            <?php if ($g['title'] !== ''): ?><span class="gallery-cap"><?= e($g['title']) ?></span><?php endif; ?>
          </a>
        <?php endforeach; ?>
        <?php foreach ($productPhotos as $pp): ?>
          <a class="gallery-item" href="<?= e(upload_url($pp['image'])) ?>" data-caption="<?= e($pp['name']) ?>" data-link="/product/<?= e($pp['slug']) ?>">
            <img src="<?= e(upload_url_sm($pp['image'])) ?>" alt="<?= e($pp['name']) ?>" loading="lazy" decoding="async">
            <span class="gallery-cap"><?= e($pp['name']) ?></span>
          </a>
        <?php endforeach; ?>
      </div>
    <?php else: ?>
      <div class="empty-state">
        <p>New photos are on the way. Follow us or message us on WhatsApp to see our latest products.</p>
        <a class="btn btn-wa" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener"><?= view('partials/icon-whatsapp') ?> WhatsApp us</a>
      </div>
    <?php endif; ?>
  </div>
</section>
<?= view('partials/footer') ?>
