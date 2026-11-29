<?php
/** @var array $p */
$off = discount_pct($p['price'], $p['mrp']);
$available = in_stock($p);
$max = ($p['stock'] === null || setting('allow_backorder') === '1') ? 999 : (int)$p['stock'];
?>
<article class="card<?= $available ? '' : ' soldout' ?>">
  <a href="<?= e(product_url($p)) ?>" class="card-img">
    <img src="<?= e(img($p['image'])) ?>" alt="<?= e($p['name']) ?>" loading="lazy">
    <?php if ($off): ?><span class="tag-off"><?= $off ?>% off</span><?php endif; ?>
    <?php if (!$available): ?><span class="tag-out">Out of stock</span><?php endif; ?>
  </a>
  <div class="card-body">
    <a href="<?= e(product_url($p)) ?>" class="card-name"><?= e($p['name']) ?></a>
    <div class="price">
      <b><?= e(money($p['price'])) ?></b>
      <?php if ($off): ?><s><?= e(money($p['mrp'])) ?></s><?php endif; ?>
    </div>
    <?php if ($available): ?>
      <div class="add" data-add
           data-id="<?= (int)$p['id'] ?>"
           data-name="<?= e($p['name']) ?>"
           data-price="<?= e((string)(float)$p['price']) ?>"
           data-image="<?= e(img($p['image'])) ?>"
           data-max="<?= $max ?>">
        <button type="button" class="btn-add" data-act="add">Add to cart</button>
        <div class="stepper" hidden>
          <button type="button" data-act="dec" aria-label="Decrease">−</button>
          <span data-qty>0</span>
          <button type="button" data-act="inc" aria-label="Increase">+</button>
        </div>
      </div>
    <?php else: ?>
      <button type="button" class="btn-add" disabled>Out of stock</button>
    <?php endif; ?>
  </div>
</article>
