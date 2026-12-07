<?php
$wa = 'https://wa.me/91' . e($e['mobile']) . '?text=' . rawurlencode('Hello ' . $e['name'] . ', thank you for contacting ' . setting('site_name') . '. ');
?>
<p><a href="/admin/enquiries">← All enquiries</a></p>
<div class="grid-2">
  <section class="panel">
    <h2><?= e($e['subject']) ?></h2>
    <dl class="dl">
      <dt>Received</dt><dd><?= e(format_datetime($e['created_at'])) ?></dd>
      <dt>Name</dt><dd><?= e($e['name']) ?></dd>
      <dt>Mobile</dt><dd><a href="<?= e(tel_href($e['mobile'])) ?>"><?= e(format_phone($e['mobile'])) ?></a></dd>
      <?php if ($e['email']): ?><dt>Email</dt><dd><a href="mailto:<?= e($e['email']) ?>"><?= e($e['email']) ?></a></dd><?php endif; ?>
      <?php if ($e['product_name']): ?><dt>Product</dt><dd><a href="/product/<?= e($e['product_slug']) ?>" target="_blank" rel="noopener"><?= e($e['product_name']) ?> ↗</a></dd><?php endif; ?>
      <dt>Source</dt><dd><?= e($e['source'] === 'product' ? 'Product page form' : 'Contact form') ?></dd>
      <dt>Consent given</dt><dd><?= e(format_datetime($e['consent_at'])) ?></dd>
    </dl>
    <h3>Message</h3>
    <div class="message"><?= nl2br(e($e['message'])) ?></div>
    <div class="btn-row">
      <a class="btn btn-wa" href="<?= $wa ?>" target="_blank" rel="noopener">Reply on WhatsApp</a>
      <a class="btn" href="<?= e(tel_href($e['mobile'])) ?>">Call</a>
      <?php if ($e['email']): ?><a class="btn" href="mailto:<?= e($e['email']) ?>?subject=<?= e(rawurlencode('Re: ' . $e['subject'])) ?>">Email</a><?php endif; ?>
    </div>
  </section>
  <section class="panel">
    <h2>Follow-up</h2>
    <form method="post">
      <?= csrf_field() ?>
      <label>Status
        <select name="status"><?php foreach (enquiry_statuses() as $k => $label): ?><option value="<?= e($k) ?>"<?= $e['status'] === $k ? ' selected' : '' ?>><?= e($label) ?></option><?php endforeach; ?></select></label>
      <label>Private note (only admins see this)
        <textarea name="admin_note" rows="6" maxlength="5000"><?= e($e['admin_note'] ?? '') ?></textarea></label>
      <button class="btn btn-primary" type="submit">Save</button>
    </form>
    <form method="post" action="/admin/enquiries/<?= (int) $e['id'] ?>/delete" class="danger-zone" data-confirm="Delete this enquiry permanently?">
      <?= csrf_field() ?><button class="btn btn-danger" type="submit">Delete enquiry</button>
    </form>
  </section>
</div>
