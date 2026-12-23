<?= view('partials/header', ['meta' => $meta]) ?>
<section class="section thanks">
  <canvas class="sky" aria-hidden="true" data-intensity="high"></canvas>
  <div class="container narrow center">
    <h1>Thank you!</h1>
    <p class="lead">We have received your enquiry<?= $ref > 0 ? ' (reference #' . (int) $ref . ')' : '' ?>. We will get back to you soon by phone or WhatsApp.</p>
    <p>Need a quicker reply? Message us on WhatsApp.</p>
    <div class="hero-actions center-actions">
      <a class="btn btn-wa" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener"><?= view('partials/icon-whatsapp') ?> WhatsApp us</a>
      <a class="btn btn-outline" href="/products">Back to products</a>
    </div>
  </div>
</section>
<?= view('partials/footer') ?>
