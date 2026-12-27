<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['Categories', '/categories']]]]) ?>
<?= view('partials/page-hero', ['title' => 'Product Categories', 'intro' => 'Choose a category to see the products in it.', 'crumbs' => [['Categories', '/categories']]]) ?>
<section class="section">
  <div class="container">
    <?php if ($categories): ?>
    <div class="cat-grid cat-grid-lg">
      <?php foreach ($categories as $i => $c): ?>
        <a class="cat-card" href="/category/<?= e($c['slug']) ?>" data-reveal>
          <span class="cat-media">
            <?php if ($c['image']): ?><img src="<?= e(upload_url_sm($c['image'])) ?>" alt="" loading="lazy" decoding="async" width="640" height="480">
            <?php else: ?><span class="cat-art cat-art-<?= $i % 8 ?>" aria-hidden="true"></span><?php endif; ?>
          </span>
          <span class="cat-body">
            <span class="cat-name"><?= e($c['name']) ?></span>
            <?php if ($c['description'] !== ''): ?><span class="cat-desc"><?= e(truncate($c['description'], 110)) ?></span><?php endif; ?>
            <span class="cat-count"><?= (int) $c['product_count'] > 0 ? (int) $c['product_count'] . ' product' . ((int) $c['product_count'] === 1 ? '' : 's') : 'Enquire for details' ?></span>
          </span>
        </a>
      <?php endforeach; ?>
    </div>
    <?php else: ?>
      <div class="empty-state"><p>Categories will appear here soon.</p></div>
    <?php endif; ?>
  </div>
</section>
<?= view('partials/footer') ?>
