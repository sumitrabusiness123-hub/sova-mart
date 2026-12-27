<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['About', '/about']]]]) ?>
<?= view('partials/page-hero', ['title' => setting('about_title'), 'intro' => setting('tagline'), 'crumbs' => [['About', '/about']]]) ?>
<section class="section">
  <div class="container split split-top">
    <div class="split-body prose" data-reveal>
      <?= render_text(setting('about_body')) ?>
    </div>
    <aside class="split-media" data-reveal>
      <?php if (setting('about_image')): ?>
        <img src="<?= e(upload_url(setting('about_image'))) ?>" alt="<?= e(setting('site_name')) ?>, Dhupguri" loading="lazy" decoding="async">
      <?php else: ?>
        <div class="art-panel" aria-hidden="true"><canvas class="sky" data-intensity="low"></canvas><span class="art-panel-mark"><?= view('partials/brand-mark') ?></span></div>
      <?php endif; ?>
      <dl class="facts">
        <div><dt>Location</dt><dd><?= e(setting('address_locality')) ?>, <?= e(setting('address_district')) ?>, <?= e(setting('address_region')) ?></dd></div>
        <?php if (setting('about_established') !== ''): ?><div><dt>Established</dt><dd><?= e(setting('about_established')) ?></dd></div><?php endif; ?>
        <?php if (setting('about_owner') !== ''): ?><div><dt>Proprietor</dt><dd><?= e(setting('about_owner')) ?></dd></div><?php endif; ?>
        <div><dt>Phone &amp; WhatsApp</dt><dd><a href="<?= e(tel_href(setting('phone'))) ?>"><?= e(format_phone(setting('phone'))) ?></a></dd></div>
      </dl>
    </aside>
  </div>
</section>
<section class="section section-alt">
  <div class="container feature-grid">
    <div class="feature" data-reveal><h3>Safety first</h3><p>Every enquiry comes with clear safety guidance for families.</p><a class="link-arrow" href="/safety">Safety information</a></div>
    <div class="feature" data-reveal><h3>Lawful business</h3><p>We follow the Explosives Act, Explosives Rules, PESO requirements and local permissions.</p><a class="link-arrow" href="/legal">Legal &amp; licensing</a></div>
    <div class="feature" data-reveal><h3>Local &amp; reachable</h3><p>Based in Dhupguri. Call or WhatsApp us any time during business hours.</p><a class="link-arrow" href="/contact">Contact us</a></div>
  </div>
</section>
<?= view('partials/footer') ?>
