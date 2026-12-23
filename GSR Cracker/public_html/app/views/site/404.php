<?= view('partials/header', ['meta' => $meta]) ?>
<section class="section thanks">
  <canvas class="sky" aria-hidden="true" data-intensity="low"></canvas>
  <div class="container narrow center">
    <p class="eyebrow">Error 404</p>
    <h1>This page has fizzled out</h1>
    <p class="lead">The page you are looking for does not exist or has moved.</p>
    <div class="hero-actions center-actions">
      <a class="btn btn-gold" href="/">Go to homepage</a>
      <a class="btn btn-outline" href="/products">Browse products</a>
    </div>
  </div>
</section>
<?= view('partials/footer') ?>
