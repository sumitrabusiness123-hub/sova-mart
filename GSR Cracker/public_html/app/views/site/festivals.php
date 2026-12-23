<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['Festivals', '/festivals']]]]) ?>
<?= view('partials/page-hero', ['title' => 'Festivals & Celebrations', 'intro' => setting('festivals_intro'), 'crumbs' => [['Festivals', '/festivals']]]) ?>
<section class="section">
  <div class="container">
    <div class="notice notice-legal" data-reveal><strong>Celebrate within the rules:</strong> <?= e(setting('festivals_note')) ?></div>
    <div class="festival-grid">
      <?php foreach ($festivals as $i => $f): ?>
        <article class="festival" data-reveal>
          <div class="festival-media">
            <?php if ($f['image']): ?><img src="<?= e(upload_url_sm($f['image'])) ?>" alt="<?= e($f['name']) ?> celebration" loading="lazy" decoding="async">
            <?php else: ?><span class="cat-art cat-art-<?= ($i + 3) % 8 ?>" aria-hidden="true"></span><?php endif; ?>
          </div>
          <div class="festival-body">
            <?php if ($f['season'] !== ''): ?><p class="eyebrow"><?= e($f['season']) ?></p><?php endif; ?>
            <h2 class="h3"><?= e($f['name']) ?></h2>
            <div class="prose"><?= render_text($f['description'], 'h3') ?></div>
          </div>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<section class="section section-alt">
  <div class="container cta-inner" data-reveal>
    <h2>Planning for a festival or event?</h2>
    <p>Tell us what you are celebrating and we will share information on suitable products and availability.</p>
    <div class="hero-actions">
      <a class="btn btn-wa" href="<?= e(whatsapp_link('Hello ' . setting('site_name') . ', I am planning a celebration and would like information.')) ?>" target="_blank" rel="noopener"><?= view('partials/icon-whatsapp') ?> WhatsApp us</a>
      <a class="btn btn-outline" href="/safety">Read safety tips</a>
    </div>
  </div>
</section>
<?= view('partials/footer') ?>
