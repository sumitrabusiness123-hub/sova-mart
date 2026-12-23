<?php
$errors = $errors ?? [];
$product = $product ?? null;
$subject = old('subject', $subject ?? '');
$err = fn(string $k) => isset($errors[$k]) ? '<p class="field-error" id="err-' . e($k) . '">' . e($errors[$k]) . '</p>' : '';
$inv = fn(string $k) => isset($errors[$k]) ? ' aria-invalid="true" aria-describedby="err-' . e($k) . '"' : '';
?>
<form class="enquiry-form" id="enquiry-form" action="/contact" method="post" novalidate data-enquiry>
  <?= csrf_field() ?>
  <input type="hidden" name="ft" value="<?= e(form_time_token()) ?>">
  <?php if ($product): ?><input type="hidden" name="product_id" value="<?= (int) $product['id'] ?>"><?php endif; ?>
  <?php if (!empty($return)): ?><input type="hidden" name="return" value="<?= e($return) ?>"><?php endif; ?>
  <div class="hp" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>

  <?php if (!empty($errors['form'])): ?><div class="notice notice-error" role="alert"><?= e($errors['form']) ?></div><?php endif; ?>
  <?php if ($errors && empty($errors['form'])): ?><div class="notice notice-error" role="alert">Please correct the highlighted fields.</div><?php endif; ?>
  <?php if ($product): ?><p class="enquiry-about">About: <strong><?= e($product['name']) ?></strong></p><?php endif; ?>

  <div class="form-grid">
    <div class="field">
      <label for="f-name">Your name <span class="req">*</span></label>
      <input id="f-name" name="name" type="text" required maxlength="120" autocomplete="name" value="<?= e(old('name')) ?>"<?= $inv('name') ?>>
      <?= $err('name') ?>
    </div>
    <div class="field">
      <label for="f-mobile">Mobile number <span class="req">*</span></label>
      <input id="f-mobile" name="mobile" type="tel" required inputmode="numeric" maxlength="15" autocomplete="tel" placeholder="10-digit mobile" pattern="[0-9+ ]{10,15}" value="<?= e(old('mobile')) ?>"<?= $inv('mobile') ?>>
      <?= $err('mobile') ?>
    </div>
    <div class="field">
      <label for="f-email">Email <span class="opt">(optional)</span></label>
      <input id="f-email" name="email" type="email" maxlength="190" autocomplete="email" value="<?= e(old('email')) ?>"<?= $inv('email') ?>>
      <?= $err('email') ?>
    </div>
    <div class="field">
      <label for="f-subject">Subject <span class="req">*</span></label>
      <input id="f-subject" name="subject" type="text" required maxlength="160" value="<?= e($subject) ?>"<?= $inv('subject') ?>>
      <?= $err('subject') ?>
    </div>
    <div class="field field-full">
      <label for="f-message">Message <span class="req">*</span></label>
      <textarea id="f-message" name="message" rows="5" required maxlength="3000"<?= $inv('message') ?>><?= e(old('message')) ?></textarea>
      <?= $err('message') ?>
    </div>
    <div class="field field-full">
      <label class="check"><input type="checkbox" name="consent" value="1" required<?= $inv('consent') ?>>
        <span>I agree that <?= e(setting('site_name')) ?> may use these details to reply to my enquiry, as described in the <a href="/privacy-policy" target="_blank">Privacy Policy</a>. I am 18 or older.</span></label>
      <?= $err('consent') ?>
    </div>
  </div>
  <div class="form-actions">
    <button class="btn btn-gold" type="submit">Send enquiry</button>
    <a class="btn btn-wa" href="<?= e(whatsapp_link($product ? product_enquiry_message($product + ['slug' => $product['slug']]) : null)) ?>" target="_blank" rel="noopener" data-track="whatsapp_form"><?= view('partials/icon-whatsapp') ?> Or WhatsApp us</a>
  </div>
  <p class="fine-print">This is an enquiry, not an order. We do not take payments online.</p>
</form>
