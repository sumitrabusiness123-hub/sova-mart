<?= view('partials/header', ['meta' => $meta + ['breadcrumbs' => [['Home', '/'], ['Contact', '/contact']]]]) ?>
<?= view('partials/page-hero', ['title' => 'Contact Us', 'intro' => 'Call, WhatsApp or send us an enquiry. We are happy to help.', 'crumbs' => [['Contact', '/contact']]]) ?>
<section class="section">
  <div class="container contact-grid">
    <div class="contact-cards">
      <a class="contact-card contact-wa" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener" data-track="whatsapp_contact">
        <span class="contact-icon"><?= view('partials/icon-whatsapp') ?></span>
        <span><strong>WhatsApp</strong><span><?= e(format_phone(setting('whatsapp_number'))) ?></span><em>Tap to chat. A message is ready for you.</em></span>
      </a>
      <a class="contact-card" href="<?= e(tel_href(setting('phone'))) ?>">
        <span class="contact-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1Z"/></svg></span>
        <span><strong>Call us</strong><span><?= e(format_phone(setting('phone'))) ?></span></span>
      </a>
      <?php if (setting('email') !== ''): ?>
      <a class="contact-card" href="mailto:<?= e(setting('email')) ?>">
        <span class="contact-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 4-8 5-8-5V6l8 5 8-5v2Z"/></svg></span>
        <span><strong>Email</strong><span><?= e(setting('email')) ?></span></span>
      </a>
      <?php endif; ?>
      <div class="contact-card">
        <span class="contact-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg></span>
        <span><strong>Address</strong><span><?= nl2br(e(setting('address'))) ?></span>
          <?php $ml = safe_url(setting('map_link')); if ($ml): ?><a class="link-arrow" href="<?= e($ml) ?>" target="_blank" rel="noopener">Open in Google Maps</a><?php endif; ?></span>
      </div>
      <?php if (setting('business_hours') !== ''): ?>
      <div class="contact-card">
        <span class="contact-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 10.4 3.2 3.2-1.4 1.4L11 13.2V7h2v5.4Z"/></svg></span>
        <span><strong>Business hours</strong><span><?= nl2br(e(setting('business_hours'))) ?></span></span>
      </div>
      <?php endif; ?>
    </div>
    <div class="card-panel">
      <h2 class="h3">Send an enquiry</h2>
      <?= view('partials/enquiry-form', ['errors' => $errors, 'product' => $product]) ?>
    </div>
  </div>
  <?php $embed = setting('map_embed'); if (preg_match('#^https://(www\.)?google\.com/maps/embed\?#', $embed)): ?>
  <div class="container mt-2">
    <iframe class="map" src="<?= e($embed) ?>" title="Map to <?= e(setting('site_name')) ?>" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
  </div>
  <?php endif; ?>
</section>
<?= view('partials/footer') ?>
