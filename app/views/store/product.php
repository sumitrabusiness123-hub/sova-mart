<?php
$off = discount_pct($p['price'], $p['mrp']);
$available = in_stock($p);
$max = ($p['stock'] === null || setting('allow_backorder') === '1') ? 999 : (int)$p['stock'];
$wa = setting('whatsapp') ?: setting('phone');
?>
<nav class="crumbs"><a href="<?= e(url('/')) ?>">Home</a><?php if ($cat): ?> / <a href="<?= e(url('c/' . $cat['slug'])) ?>"><?= e($cat['name']) ?></a><?php endif; ?></nav>

<div class="pdp">
  <div class="gallery" data-gallery>
    <div class="gallery-main"><img src="<?= e(img($images[0]['path'] ?? null)) ?>" alt="<?= e($p['name']) ?>" data-main></div>
    <?php if (count($images) > 1): ?>
      <div class="thumbs">
        <?php foreach ($images as $i => $im): ?>
          <button type="button" class="<?= $i === 0 ? 'on' : '' ?>" data-src="<?= e(img($im['path'])) ?>"><img src="<?= e(img($im['path'])) ?>" alt="" loading="lazy"></button>
        <?php endforeach; ?>
      </div>
    <?php endif; ?>
  </div>

  <div class="pdp-info">
    <h1><?= e($p['name']) ?></h1>
    <?php if ($p['sku']): ?><p class="muted">Code: <?= e($p['sku']) ?></p><?php endif; ?>
    <div class="price big">
      <b><?= e(money($p['price'])) ?></b>
      <?php if ($off): ?><s><?= e(money($p['mrp'])) ?></s> <span class="off"><?= $off ?>% off</span><?php endif; ?>
    </div>
    <?php if (!$available): ?>
      <p class="stock out">Out of stock</p>
    <?php elseif ($p['stock'] !== null && (int)$p['stock'] <= 5 && (int)$p['stock'] > 0): ?>
      <p class="stock low">Only <?= (int)$p['stock'] ?> left</p>
    <?php endif; ?>

    <?php if ($available): ?>
      <div class="add add-lg" data-add
           data-id="<?= (int)$p['id'] ?>"
           data-name="<?= e($p['name']) ?>"
           data-price="<?= e((string)(float)$p['price']) ?>"
           data-image="<?= e(img($p['image'])) ?>"
           data-max="<?= $max ?>">
        <button type="button" class="btn btn-primary btn-add" data-act="add">Add to cart</button>
        <div class="stepper" hidden>
          <button type="button" data-act="dec" aria-label="Decrease">−</button>
          <span data-qty>0</span>
          <button type="button" data-act="inc" aria-label="Increase">+</button>
        </div>
        <a class="btn btn-ghost" href="<?= e(url('cart')) ?>" data-goto-cart hidden>Go to cart</a>
      </div>
    <?php endif; ?>

    <?php if ($wa): ?>
      <a class="btn btn-wa" target="_blank" rel="noopener" href="<?= e(whatsapp_link($wa, 'Hi, I am interested in: ' . $p['name'] . ' (' . money($p['price']) . ")\n" . abs_url('p/' . $p['id'] . '-' . $p['slug']))) ?>">Ask on WhatsApp</a>
    <?php endif; ?>

    <?php if (trim((string)$p['description']) !== ''): ?>
      <div class="desc"><?= nl2br(e($p['description'])) ?></div>
    <?php endif; ?>
  </div>
</div>

<?php if ($related): ?>
<section>
  <h2 class="sec-title">You may also like</h2>
  <div class="grid"><?php foreach ($related as $r) { echo view('store/_card', ['p' => $r]); } ?></div>
</section>
<?php endif; ?>
