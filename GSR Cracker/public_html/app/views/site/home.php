<?= view('partials/header', ['meta' => $meta]) ?>
<?php
$heroImage = setting('hero_image');
$heroVideo = current_hero_video();
$slides = $banners ?: ($heroImage ? [['image' => $heroImage, 'title' => '', 'subtitle' => '', 'button_text' => '', 'button_link' => '']] : []);
?>
<section class="hero" aria-label="Welcome">
  <?php if ($heroVideo): ?>
  <video class="hero-video" autoplay muted loop playsinline preload="auto" poster="<?= e(asset('video/hero-' . $heroVideo . '.jpg')) ?>" aria-hidden="true" tabindex="-1" data-hero-video>
    <source src="<?= e(asset('video/hero-' . $heroVideo . '.mp4')) ?>" type="video/mp4">
  </video>
  <div class="hero-shade" aria-hidden="true"></div>
  <?php elseif ($slides): ?>
  <div class="hero-slides" data-slider>
    <?php foreach ($slides as $i => $s): ?>
      <figure class="hero-slide<?= $i === 0 ? ' is-active' : '' ?>">
        <img src="<?= e(upload_url($s['image'])) ?>" alt="<?= e($s['title'] ?: setting('site_name') . ' celebration') ?>" <?= $i === 0 ? 'fetchpriority="high"' : 'loading="lazy"' ?> decoding="async">
      </figure>
    <?php endforeach; ?>
  </div>
  <?php endif; ?>
  <?php if (!$heroVideo): ?><canvas class="sky" aria-hidden="true" data-intensity="high"></canvas><?php endif; ?>
  <div class="hero-glow" aria-hidden="true"></div>
  <div class="container hero-inner">
    <p class="kicker"><?= e(setting('hero_kicker')) ?></p>
    <h1 class="hero-title"><?= e(setting('hero_title')) ?></h1>
    <p class="hero-sub"><?= e(setting('hero_subtitle')) ?></p>
    <div class="hero-actions">
      <a class="btn btn-gold btn-lg" href="/products">Explore Products</a>
      <a class="btn btn-wa btn-lg" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener" data-track="whatsapp_hero"><?= view('partials/icon-whatsapp') ?> Contact on WhatsApp</a>
    </div>
    <ul class="hero-points">
      <li>Safety-first guidance</li>
      <li>Lawful &amp; responsible</li>
      <li>Local to Dhupguri</li>
    </ul>
    <?php if (!$heroVideo && count($banners) > 1): ?>
    <div class="hero-dots" role="tablist" aria-label="Banner slides">
      <?php foreach ($banners as $i => $b): ?><button type="button" role="tab" aria-label="Slide <?= $i + 1 ?>" aria-selected="<?= $i === 0 ? 'true' : 'false' ?>" data-slide="<?= $i ?>"></button><?php endforeach; ?>
    </div>
    <?php endif; ?>
  </div>
  <a class="hero-scroll" href="#categories" aria-label="Scroll to categories"><span></span></a>
</section>

<?php $captioned = array_values(array_filter($banners, fn($b) => $b['title'] !== '' || $b['button_text'] !== '')); ?>
<?php if ($captioned): ?>
<section class="section section-tight promo-band" aria-label="Highlights">
  <div class="container promo-grid">
    <?php foreach (array_slice($captioned, 0, 3) as $b): ?>
      <div class="promo" data-reveal>
        <?php if ($b['title'] !== ''): ?><h2 class="h4"><?= e($b['title']) ?></h2><?php endif; ?>
        <?php if ($b['subtitle'] !== ''): ?><p><?= e($b['subtitle']) ?></p><?php endif; ?>
        <?php $bl = safe_url($b['button_link']); if ($b['button_text'] !== '' && $bl): ?><a class="link-arrow" href="<?= e($bl) ?>"><?= e($b['button_text']) ?></a><?php endif; ?>
      </div>
    <?php endforeach; ?>
  </div>
</section>
<?php endif; ?>

<section class="section" id="categories">
  <div class="container">
    <header class="section-head" data-reveal>
      <p class="eyebrow">Categories</p>
      <h2><?= e(setting('home_categories_title')) ?></h2>
      <p class="section-intro">Find the right fireworks for every kind of celebration.</p>
    </header>
    <div class="cat-grid">
      <?php foreach ($categories as $i => $c): ?>
        <a class="cat-card" href="/category/<?= e($c['slug']) ?>" data-reveal style="--d: <?= $i * 60 ?>ms">
          <span class="cat-media">
            <?php if ($c['image']): ?><img src="<?= e(upload_url_sm($c['image'])) ?>" alt="" loading="lazy" decoding="async" width="640" height="480">
            <?php else: ?><span class="cat-art cat-art-<?= $i % 8 ?>" aria-hidden="true"></span><?php endif; ?>
          </span>
          <span class="cat-body">
            <span class="cat-name"><?= e($c['name']) ?></span>
            <span class="cat-count"><?= (int) $c['product_count'] > 0 ? (int) $c['product_count'] . ' product' . ((int) $c['product_count'] === 1 ? '' : 's') : 'Enquire for details' ?></span>
          </span>
        </a>
      <?php endforeach; ?>
    </div>
    <p class="center mt-2"><a class="btn btn-outline" href="/categories">All categories</a></p>
  </div>
</section>

<section class="section section-alt">
  <div class="container">
    <header class="section-head" data-reveal>
      <p class="eyebrow">Catalogue</p>
      <h2><?= e(setting('home_featured_title')) ?></h2>
    </header>
    <?php if ($featured): ?>
      <div class="product-grid">
        <?php foreach ($featured as $p): ?><?= view('partials/product-card', ['p' => $p]) ?><?php endforeach; ?>
      </div>
      <p class="center mt-2"><a class="btn btn-gold" href="/products">View all products</a></p>
    <?php else: ?>
      <div class="empty-state" data-reveal>
        <p>Our product catalogue is being updated for the season. Message us on WhatsApp for current product information.</p>
        <a class="btn btn-wa" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener"><?= view('partials/icon-whatsapp') ?> Ask on WhatsApp</a>
      </div>
    <?php endif; ?>
  </div>
</section>

<section class="section">
  <div class="container split">
    <div class="split-media" data-reveal>
      <?php if (setting('about_image')): ?>
        <img src="<?= e(upload_url(setting('about_image'))) ?>" alt="<?= e(setting('site_name')) ?>, Dhupguri" loading="lazy" decoding="async">
      <?php else: ?>
        <div class="art-panel" aria-hidden="true"><canvas class="sky" data-intensity="low"></canvas><span class="art-panel-mark"><?= view('partials/brand-mark') ?></span></div>
      <?php endif; ?>
    </div>
    <div class="split-body" data-reveal>
      <p class="eyebrow">About us</p>
      <h2><?= e(setting('about_title')) ?></h2>
      <div class="prose"><?= render_text(setting('about_short'), 'h3') ?></div>
      <a class="btn btn-outline" href="/about">Read our story</a>
    </div>
  </div>
</section>

<section class="section section-safety">
  <div class="container">
    <header class="section-head" data-reveal>
      <p class="eyebrow">Safety first</p>
      <h2><?= e(setting('home_safety_title')) ?></h2>
      <p class="section-intro"><?= e(setting('home_safety_text')) ?></p>
    </header>
    <div class="feature-grid">
      <div class="feature" data-reveal><span class="feature-icon" aria-hidden="true">🪣</span><h3>Water &amp; sand ready</h3><p>Keep a bucket of water and sand within reach before you light anything.</p></div>
      <div class="feature" data-reveal><span class="feature-icon" aria-hidden="true">🌳</span><h3>Open space only</h3><p>Light fireworks outdoors, away from buildings, vehicles and dry grass.</p></div>
      <div class="feature" data-reveal><span class="feature-icon" aria-hidden="true">👨‍👧</span><h3>Adults in charge</h3><p>An adult should light fireworks and supervise children at all times.</p></div>
      <div class="feature" data-reveal><span class="feature-icon" aria-hidden="true">⏰</span><h3>Permitted hours</h3><p>Celebrate only during the times allowed by the authorities in your area.</p></div>
    </div>
    <p class="center mt-2"><a class="btn btn-outline" href="/safety">Full safety guide</a></p>
  </div>
</section>

<?php if ($gallery): ?>
<section class="section section-alt">
  <div class="container">
    <header class="section-head" data-reveal>
      <p class="eyebrow">Gallery</p>
      <h2>Moments of celebration</h2>
    </header>
    <div class="gallery-grid gallery-home" data-lightbox>
      <?php foreach ($gallery as $g): ?>
        <a class="gallery-item" href="<?= e(upload_url($g['image'])) ?>" data-caption="<?= e($g['title']) ?>">
          <img src="<?= e(upload_url_sm($g['image'])) ?>" alt="<?= e($g['title'] ?: 'GSR Fireworks gallery photo') ?>" loading="lazy" decoding="async">
        </a>
      <?php endforeach; ?>
    </div>
    <p class="center mt-2"><a class="btn btn-outline" href="/gallery">Open gallery</a></p>
  </div>
</section>
<?php endif; ?>

<section class="section">
  <div class="container legal-band" data-reveal>
    <div>
      <p class="eyebrow">Legal compliance</p>
      <h2>Lawful, licensed and responsible</h2>
      <p><?= e(setting('legal_notice')) ?></p>
    </div>
    <ul class="check-list">
      <li>No online sale, payment or shipping of fireworks</li>
      <li>Only products that may be lawfully sold</li>
      <li>Guidance on permitted hours and places</li>
      <li>Eco-friendly (green) fireworks encouraged</li>
    </ul>
    <a class="btn btn-outline" href="/legal">Legal &amp; licensing information</a>
  </div>
</section>

<?php if ($faqs): ?>
<section class="section section-alt">
  <div class="container narrow">
    <header class="section-head" data-reveal>
      <p class="eyebrow">FAQ</p>
      <h2>Questions customers ask</h2>
    </header>
    <div class="faq-list">
      <?php foreach ($faqs as $f): ?>
        <details class="faq"><summary><?= e($f['question']) ?></summary><div class="faq-a"><?= render_text($f['answer']) ?></div></details>
      <?php endforeach; ?>
    </div>
    <p class="center mt-2"><a class="link-arrow" href="/faq">All questions</a></p>
  </div>
</section>
<?php endif; ?>

<section class="section cta-band">
  <canvas class="sky" aria-hidden="true" data-intensity="low"></canvas>
  <div class="container cta-inner" data-reveal>
    <h2><?= e(setting('home_cta_title')) ?></h2>
    <p><?= e(setting('home_cta_text')) ?></p>
    <div class="hero-actions">
      <a class="btn btn-wa btn-lg" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener" data-track="whatsapp_cta"><?= view('partials/icon-whatsapp') ?> WhatsApp us</a>
      <a class="btn btn-gold btn-lg" href="<?= e(tel_href(setting('phone'))) ?>">Call <?= e(format_phone(setting('phone'))) ?></a>
      <a class="btn btn-outline btn-lg" href="/contact">Send an enquiry</a>
    </div>
  </div>
</section>
<?= view('partials/footer') ?>
