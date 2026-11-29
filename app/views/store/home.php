<?php $banner = setting('banner_image'); ?>
<section class="hero<?= $banner ? ' has-img' : '' ?>"<?= $banner ? ' style="--hero-img:url(\'' . e(img($banner)) . '\')"' : '' ?>>
  <div class="hero-text">
    <h1><?= e(setting('banner_title')) ?></h1>
    <?php if (setting('banner_text')): ?><p><?= e(setting('banner_text')) ?></p><?php endif; ?>
  </div>
</section>

<?php if ($categories): ?>
<section>
  <h2 class="sec-title">Shop by category</h2>
  <div class="cat-grid">
    <?php foreach ($categories as $c): ?>
      <a class="cat" href="<?= e(url('c/' . $c['slug'])) ?>">
        <span class="cat-img"><img src="<?= e(img($c['image'])) ?>" alt="" loading="lazy"></span>
        <span class="cat-name"><?= e($c['name']) ?></span>
        <small><?= (int)$c['product_count'] ?> item<?= (int)$c['product_count'] === 1 ? '' : 's' ?></small>
      </a>
    <?php endforeach; ?>
  </div>
</section>
<?php endif; ?>

<?php if ($featured): ?>
<section>
  <h2 class="sec-title">Featured</h2>
  <div class="grid"><?php foreach ($featured as $p) { echo view('store/_card', ['p' => $p]); } ?></div>
</section>
<?php endif; ?>

<?php if ($latest): ?>
<section>
  <h2 class="sec-title">New arrivals</h2>
  <div class="grid"><?php foreach ($latest as $p) { echo view('store/_card', ['p' => $p]); } ?></div>
</section>
<?php endif; ?>

<?php if (!$categories && !$latest): ?>
  <div class="empty">
    <h2>Our shop is opening soon</h2>
    <p>Products are being added. Please check back shortly.</p>
  </div>
<?php endif; ?>
