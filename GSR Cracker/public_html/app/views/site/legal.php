<?php
$lic = array_filter([
    'Licence type' => setting('licence_type'),
    'Licence number' => setting('licence_number'),
    'Issuing authority' => setting('licence_authority'),
    'Valid until' => setting('licence_valid_until'),
    'GSTIN' => setting('gstin'),
]);
?>
<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['Legal & Licensing', '/legal']]]]) ?>
<?= view('partials/page-hero', ['title' => 'Legal & Licensing Information', 'intro' => 'How fireworks are regulated, and how we work within the law.', 'crumbs' => [['Legal & Licensing', '/legal']]]) ?>
<section class="section">
  <div class="container narrow">
    <div class="notice notice-legal"><strong>Important:</strong> <?= e(setting('legal_notice')) ?></div>
    <?php if ($lic): ?>
    <div class="card-panel licence-card">
      <h2 class="h3">Licence details</h2>
      <dl class="facts">
        <?php foreach ($lic as $k => $v): ?><div><dt><?= e($k) ?></dt><dd><?= e($v) ?></dd></div><?php endforeach; ?>
      </dl>
    </div>
    <?php endif; ?>
    <div class="prose">
      <?= render_text(setting('legal_body')) ?>
    </div>
  </div>
</section>
<?= view('partials/footer') ?>
