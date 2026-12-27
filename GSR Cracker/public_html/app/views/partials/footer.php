<?php
$siteName = setting('site_name');
$socials = array_filter(['Facebook' => safe_url(setting('social_facebook')), 'Instagram' => safe_url(setting('social_instagram')), 'YouTube' => safe_url(setting('social_youtube'))]);
?>
</main>
<section class="compliance-strip" aria-label="Legal notice">
  <div class="container">
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Zm-1 14-4-4 1.4-1.4L11 13.2l5.6-5.6L18 9l-7 7Z"/></svg>
    <p><?= e(setting('legal_notice')) ?> <a href="/legal">Read more</a></p>
  </div>
</section>
<footer class="site-footer">
  <div class="container footer-grid">
    <div class="footer-brand">
      <a class="brand" href="/" aria-label="<?= e($siteName) ?> home">
        <?php if (setting('logo')): ?>
          <img src="<?= e(upload_url_sm(setting('logo'))) ?>" alt="<?= e($siteName) ?> logo" class="brand-logo" width="160" height="56" loading="lazy">
        <?php else: ?>
          <?= view('partials/brand-mark') ?>
        <?php endif; ?>
      </a>
      <p><?= e(setting('footer_about')) ?></p>
      <?php if ($socials): ?>
      <ul class="social">
        <?php foreach ($socials as $label => $url): ?>
          <li><a href="<?= e($url) ?>" target="_blank" rel="noopener" aria-label="<?= e($siteName . ' on ' . $label) ?>"><?= view('partials/icon-social', ['name' => $label]) ?></a></li>
        <?php endforeach; ?>
      </ul>
      <?php endif; ?>
    </div>
    <div>
      <h2 class="footer-title">Explore</h2>
      <ul class="footer-links">
        <li><a href="/products">Our Products</a></li>
        <li><a href="/categories">Product Categories</a></li>
        <li><a href="/gallery">Product Gallery</a></li>
        <li><a href="/festivals">Festivals &amp; Celebrations</a></li>
        <li><a href="/about">About Us</a></li>
      </ul>
    </div>
    <div>
      <h2 class="footer-title">Information</h2>
      <ul class="footer-links">
        <li><a href="/safety">Safety Information</a></li>
        <li><a href="/legal">Legal &amp; Licensing</a></li>
        <li><a href="/faq">FAQ</a></li>
        <li><a href="/privacy-policy">Privacy Policy</a></li>
        <li><a href="/terms">Terms &amp; Conditions</a></li>
      </ul>
    </div>
    <div>
      <h2 class="footer-title">Contact</h2>
      <address class="footer-contact">
        <span><?= nl2br(e(setting('address'))) ?></span>
        <a href="<?= e(tel_href(setting('phone'))) ?>"><?= e(format_phone(setting('phone'))) ?></a>
        <a href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener">WhatsApp <?= e(format_phone(setting('whatsapp_number'))) ?></a>
        <?php if (setting('email') !== ''): ?><a href="mailto:<?= e(setting('email')) ?>"><?= e(setting('email')) ?></a><?php endif; ?>
      </address>
    </div>
  </div>
  <div class="container footer-bottom">
    <p>© <?= date('Y') ?> <?= e(setting('footer_copyright')) ?></p>
    <p>Fireworks are sold only to adults, only where permitted by law. We do not sell online or ship fireworks.</p>
  </div>
</footer>
<a class="wa-float" href="<?= e(whatsapp_link()) ?>" target="_blank" rel="noopener" aria-label="Chat with <?= e($siteName) ?> on WhatsApp" data-track="whatsapp_float">
  <?= view('partials/icon-whatsapp') ?>
  <span class="wa-float-label">Chat with us</span>
</a>
</body>
</html>
