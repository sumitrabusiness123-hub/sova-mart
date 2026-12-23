<?php
/** @var array $p */
$labels = availability_labels();
$img = $p['image'] ? upload_url_sm($p['image']) : '/assets/img/product-placeholder.svg';
?>
<article class="product-card">
  <a class="product-media" href="/product/<?= e($p['slug']) ?>" tabindex="-1" aria-hidden="true">
    <img src="<?= e($img) ?>" alt="" loading="lazy" decoding="async" width="640" height="640">
    <?php if ((int) $p['is_green'] === 1): ?><span class="tag tag-green">Green</span><?php endif; ?>
    <?php if ($p['availability'] !== 'available'): ?><span class="tag tag-status tag-<?= e($p['availability']) ?>"><?= e($labels[$p['availability']] ?? '') ?></span><?php endif; ?>
  </a>
  <div class="product-body">
    <?php if (!empty($p['category_name'])): ?><span class="product-cat"><?= e($p['category_name']) ?></span><?php endif; ?>
    <h3 class="product-title"><a href="/product/<?= e($p['slug']) ?>"><?= e($p['name']) ?></a></h3>
    <?php if ($p['pack_size'] !== ''): ?><p class="product-pack"><?= e($p['pack_size']) ?></p><?php endif; ?>
    <?php if (price_visible($p)): ?>
      <p class="product-price"><?= e(format_price($p['price'])) ?><?php if ($p['price_unit'] !== ''): ?> <span>/ <?= e($p['price_unit']) ?></span><?php endif; ?></p>
    <?php endif; ?>
    <div class="product-actions">
      <a class="btn btn-outline btn-sm" href="/product/<?= e($p['slug']) ?>">Details</a>
      <a class="btn btn-wa btn-sm" href="<?= e(whatsapp_link(product_enquiry_message($p))) ?>" target="_blank" rel="noopener" aria-label="Enquire about <?= e($p['name']) ?> on WhatsApp" data-track="whatsapp_product"><?= view('partials/icon-whatsapp') ?> Enquire</a>
    </div>
  </div>
</article>
