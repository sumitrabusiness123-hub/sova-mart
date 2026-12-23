<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['FAQ', '/faq']], 'faq' => $faqs]]) ?>
<?= view('partials/page-hero', ['title' => 'Frequently Asked Questions', 'intro' => 'Quick answers to common questions.', 'crumbs' => [['FAQ', '/faq']]]) ?>
<section class="section">
  <div class="container narrow">
    <div class="faq-list">
      <?php foreach ($faqs as $i => $f): ?>
        <details class="faq"<?= $i === 0 ? ' open' : '' ?>><summary><?= e($f['question']) ?></summary><div class="faq-a"><?= render_text($f['answer']) ?></div></details>
      <?php endforeach; ?>
    </div>
    <div class="empty-state mt-2">
      <p>Have another question?</p>
      <a class="btn btn-wa" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener"><?= view('partials/icon-whatsapp') ?> Ask on WhatsApp</a>
      <a class="btn btn-outline" href="/contact">Contact us</a>
    </div>
  </div>
</section>
<?= view('partials/footer') ?>
