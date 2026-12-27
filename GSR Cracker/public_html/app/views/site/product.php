<?php
$p = $product;
$labels = availability_labels();
$crumbs = [['Products', '/products']];
if ($p['category_slug']) {
    $crumbs[] = [$p['category_name'], '/category/' . $p['category_slug']];
}
$crumbs[] = [$p['name'], '/product/' . $p['slug']];
$allImages = array_values(array_filter(array_merge([$p['image']], array_column($images, 'image'))));
$errors = $_SESSION['form_errors'] ?? [];
unset($_SESSION['form_errors']);
?>
<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => array_merge([['Home', '/']], $crumbs)]]) ?>
<section class="section product-detail">
  <div class="container">
    <nav class="crumbs" aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        <?php foreach ($crumbs as $i => [$label, $href]): ?>
          <li><?php if ($i === array_key_last($crumbs)): ?><span aria-current="page"><?= e($label) ?></span><?php else: ?><a href="<?= e($href) ?>"><?= e($label) ?></a><?php endif; ?></li>
        <?php endforeach; ?>
      </ol>
    </nav>
    <div class="pd-grid">
      <div class="pd-gallery" data-lightbox>
        <?php if ($allImages): ?>
          <a class="pd-main" href="<?= e(upload_url($allImages[0])) ?>" data-caption="<?= e($p['name']) ?>">
            <img src="<?= e(upload_url($allImages[0])) ?>" alt="<?= e($p['name']) ?>" width="900" height="900" fetchpriority="high">
          </a>
          <?php if (count($allImages) > 1): ?>
          <div class="pd-thumbs">
            <?php foreach (array_slice($allImages, 1) as $i => $img): ?>
              <a href="<?= e(upload_url($img)) ?>" data-caption="<?= e($p['name']) ?>"><img src="<?= e(upload_url_sm($img)) ?>" alt="<?= e($p['name']) ?>, photo <?= $i + 2 ?>" loading="lazy" width="160" height="160"></a>
            <?php endforeach; ?>
          </div>
          <?php endif; ?>
        <?php else: ?>
          <div class="pd-main"><img src="/assets/img/product-placeholder.svg" alt="" width="900" height="900"></div>
        <?php endif; ?>
      </div>
      <div class="pd-info">
        <?php if ($p['category_name']): ?><a class="product-cat" href="/category/<?= e($p['category_slug']) ?>"><?= e($p['category_name']) ?></a><?php endif; ?>
        <h1><?= e($p['name']) ?></h1>
        <div class="pd-badges">
          <span class="tag tag-status tag-<?= e($p['availability']) ?>"><?= e($labels[$p['availability']] ?? '') ?></span>
          <?php if ((int) $p['is_green'] === 1): ?><span class="tag tag-green">Green / eco-friendly</span><?php endif; ?>
          <?php if ($p['pack_size'] !== ''): ?><span class="tag"><?= e($p['pack_size']) ?></span><?php endif; ?>
        </div>
        <?php if ($p['short_description'] !== ''): ?><p class="lead"><?= e($p['short_description']) ?></p><?php endif; ?>
        <?php if (price_visible($p)): ?>
          <p class="pd-price"><?= e(format_price($p['price'])) ?><?php if ($p['price_unit'] !== ''): ?> <span>/ <?= e($p['price_unit']) ?></span><?php endif; ?></p>
          <p class="fine-print"><?= e(setting('price_note')) ?></p>
        <?php endif; ?>
        <div class="hero-actions">
          <a class="btn btn-wa" href="<?= e(whatsapp_link(product_enquiry_message($p))) ?>" target="_blank" rel="noopener" data-track="whatsapp_product_detail"><?= view('partials/icon-whatsapp') ?> Enquire on WhatsApp</a>
          <a class="btn btn-outline" href="#enquire">Send an enquiry</a>
        </div>
        <?php if (trim($p['description']) !== ''): ?>
          <div class="prose pd-desc"><h2 class="h4">Product information</h2><?= render_text($p['description'], 'h3') ?></div>
        <?php endif; ?>
        <div class="notice notice-legal"><strong>Please note:</strong> <?= e(setting('legal_notice')) ?></div>
        <p class="fine-print">Use strictly according to the instructions on the pack. Adult supervision required. <a href="/safety">Safety information</a></p>
      </div>
    </div>
  </div>
</section>

<section class="section section-alt" id="enquire">
  <div class="container narrow">
    <header class="section-head"><h2>Enquire about this product</h2><p class="section-intro">We will reply by phone or WhatsApp.</p></header>
    <?= view('partials/enquiry-form', ['errors' => $errors, 'product' => $p, 'return' => 'product', 'subject' => 'Enquiry: ' . $p['name']]) ?>
  </div>
</section>

<?php if ($related): ?>
<section class="section">
  <div class="container">
    <header class="section-head"><h2>More in <?= e($p['category_name']) ?></h2></header>
    <div class="product-grid">
      <?php foreach ($related as $r): ?><?= view('partials/product-card', ['p' => $r]) ?><?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>
<?= view('partials/footer') ?>
<?php clear_old(); ?>
