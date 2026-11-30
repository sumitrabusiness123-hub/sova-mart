<?php
$crumbs = $category ? [['Products', '/products'], [$category['name'], '/category/' . $category['slug']]] : [['Products', '/products']];
$bc = array_merge([['Home', '/']], $crumbs);
$baseUrl = $category ? '/category/' . $category['slug'] : '/products';
$qs = function (array $extra) use ($q, $availability): string {
    $params = array_filter(array_merge(['q' => $q, 'availability' => $availability], $extra), fn($v) => $v !== '' && $v !== null && $v !== 1);
    return $params ? '?' . http_build_query($params) : '';
};
?>
<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => $bc]]) ?>
<?= view('partials/page-hero', ['title' => $title, 'intro' => $category ? ($category['description'] ?: null) : setting('catalogue_intro'), 'crumbs' => $crumbs]) ?>
<section class="section section-tight">
  <div class="container">
    <form class="filter-bar" action="<?= e($baseUrl) ?>" method="get" role="search">
      <label class="sr-only" for="q">Search products</label>
      <input id="q" name="q" type="search" value="<?= e($q) ?>" placeholder="Search products…" maxlength="80">
      <label class="check-inline"><input type="checkbox" name="availability" value="green" <?= $availability === 'green' ? 'checked' : '' ?>> Green only</label>
      <button class="btn btn-gold btn-sm" type="submit">Search</button>
    </form>
    <nav class="chip-row" aria-label="Categories">
      <a class="chip<?= $category ? '' : ' is-active' ?>" href="/products<?= e($qs([])) ?>">All</a>
      <?php foreach ($categories as $c): ?>
        <a class="chip<?= $category && (int) $category['id'] === (int) $c['id'] ? ' is-active' : '' ?>" href="/category/<?= e($c['slug']) ?><?= e($qs([])) ?>"><?= e($c['name']) ?></a>
      <?php endforeach; ?>
    </nav>

    <?php if ($products): ?>
      <p class="result-count"><?= (int) $total ?> product<?= $total === 1 ? '' : 's' ?><?= $q !== '' ? ' for “' . e($q) . '”' : '' ?></p>
      <div class="product-grid">
        <?php foreach ($products as $p): ?><?= view('partials/product-card', ['p' => $p]) ?><?php endforeach; ?>
      </div>
      <?php if ($pages > 1): ?>
      <nav class="pager" aria-label="Pages">
        <?php for ($i = 1; $i <= $pages; $i++): ?>
          <?php if ($i === $page): ?><span aria-current="page"><?= $i ?></span><?php else: ?><a href="<?= e($baseUrl . $qs(['page' => $i])) ?>"><?= $i ?></a><?php endif; ?>
        <?php endfor; ?>
      </nav>
      <?php endif; ?>
    <?php else: ?>
      <div class="empty-state">
        <?php if ($q !== '' || $availability !== ''): ?>
          <p>No products match your search. Try another word, or ask us directly.</p>
          <a class="btn btn-outline" href="<?= e($baseUrl) ?>">Clear search</a>
        <?php else: ?>
          <p>Products in this section are being updated for the season. Please message us on WhatsApp for current information and availability.</p>
        <?php endif; ?>
        <a class="btn btn-wa" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener"><?= view('partials/icon-whatsapp') ?> Ask on WhatsApp</a>
      </div>
    <?php endif; ?>
    <p class="fine-print"><?= e(setting('legal_notice')) ?></p>
  </div>
</section>
<?= view('partials/footer') ?>
