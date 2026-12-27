<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], [$heading, $meta['canonical']]]]]) ?>
<?= view('partials/page-hero', ['title' => $heading, 'intro' => 'Last updated: ' . setting('policies_updated'), 'crumbs' => [[$heading, $meta['canonical']]]]) ?>
<section class="section">
  <div class="container narrow prose">
    <?= render_text($body) ?>
    <h2>Contact</h2>
    <p><?= e(setting('site_name')) ?>, <?= e(str_replace("\n", ', ', setting('address'))) ?>. Phone / WhatsApp: <a href="<?= e(tel_href(setting('phone'))) ?>"><?= e(format_phone(setting('phone'))) ?></a><?php if (setting('email') !== ''): ?>. Email: <a href="mailto:<?= e(setting('email')) ?>"><?= e(setting('email')) ?></a><?php endif; ?>.</p>
  </div>
</section>
<?= view('partials/footer') ?>
