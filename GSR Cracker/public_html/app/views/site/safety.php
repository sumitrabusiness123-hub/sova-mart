<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['Safety', '/safety']]]]) ?>
<?= view('partials/page-hero', ['title' => 'Safety Information', 'intro' => setting('safety_intro'), 'crumbs' => [['Safety', '/safety']]]) ?>
<section class="section">
  <div class="container safety-grid">
    <div class="safety-card safety-do" data-reveal>
      <h2 class="h3"><span aria-hidden="true">✓</span> Do</h2>
      <ul><?php foreach (lines(setting('safety_dos')) as $l): ?><li><?= e($l) ?></li><?php endforeach; ?></ul>
    </div>
    <div class="safety-card safety-dont" data-reveal>
      <h2 class="h3"><span aria-hidden="true">✕</span> Don't</h2>
      <ul><?php foreach (lines(setting('safety_donts')) as $l): ?><li><?= e($l) ?></li><?php endforeach; ?></ul>
    </div>
  </div>
</section>
<section class="section section-alt">
  <div class="container safety-grid">
    <div class="safety-card" data-reveal>
      <h2 class="h3">First aid for burns</h2>
      <ol><?php foreach (lines(setting('safety_firstaid')) as $l): ?><li><?= e($l) ?></li><?php endforeach; ?></ol>
    </div>
    <div class="safety-card safety-emergency" data-reveal>
      <h2 class="h3">Emergency numbers</h2>
      <ul class="emergency-list">
        <?php foreach (lines(setting('emergency_numbers')) as $l):
            $num = preg_match('/(\d{3,})\s*$/', $l, $m) ? $m[1] : ''; ?>
          <li><?php if ($num): ?><a href="tel:<?= e($num) ?>"><?= e($l) ?></a><?php else: ?><?= e($l) ?><?php endif; ?></li>
        <?php endforeach; ?>
      </ul>
      <p class="fine-print">Also respect silence zones near hospitals, schools, courts and places of worship, and be kind to animals and elderly neighbours.</p>
    </div>
  </div>
</section>
<?= view('partials/footer') ?>
