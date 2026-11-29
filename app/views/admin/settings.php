<?php
$s = fn(string $k) => setting($k);
$on = fn(string $k) => setting($k) === '1' ? ' checked' : '';
?>
<div class="head"><h1>Shop settings</h1></div>

<form method="post" enctype="multipart/form-data" class="settings">
  <?= csrf_field() ?>

  <section class="card">
    <h2>Shop details</h2>
    <div class="row2">
      <label>Shop name<input name="shop_name" value="<?= e($s('shop_name')) ?>" required></label>
      <label>Tagline<input name="tagline" value="<?= e($s('tagline')) ?>"></label>
    </div>
    <div class="row3">
      <label>Phone<input name="phone" type="tel" value="<?= e($s('phone')) ?>"></label>
      <label>WhatsApp number (orders go here)<input name="whatsapp" type="tel" value="<?= e($s('whatsapp')) ?>" placeholder="10-digit mobile"></label>
      <label>Email<input name="email" type="email" value="<?= e($s('email')) ?>"></label>
    </div>
    <label>Address<textarea name="address" rows="2"><?= e($s('address')) ?></textarea></label>
    <div class="row2">
      <label>Instagram link<input name="instagram" value="<?= e($s('instagram')) ?>"></label>
      <label>Facebook link<input name="facebook" value="<?= e($s('facebook')) ?>"></label>
    </div>
    <label>Footer text (timings, GST no., etc.)<textarea name="footer_text" rows="2"><?= e($s('footer_text')) ?></textarea></label>
  </section>

  <section class="card">
    <h2>Look &amp; feel</h2>
    <div class="row2">
      <div>
        <p><b>Logo</b></p>
        <?php if ($s('logo')): ?><div class="photos"><div class="photo"><img src="<?= e(img($s('logo'))) ?>" alt=""><label class="check small"><input type="checkbox" name="remove_logo"> Remove</label></div></div><?php endif; ?>
        <label class="drop"><input type="file" name="logo" accept="image/*" data-preview><span>Choose logo (square works best)</span></label>
        <div class="photos" data-preview-box></div>
      </div>
      <div>
        <label>Brand colour<input type="color" name="theme_color" value="<?= e($s('theme_color')) ?>" class="color"></label>
      </div>
    </div>
    <label>Home page heading<input name="banner_title" value="<?= e($s('banner_title')) ?>"></label>
    <label>Home page text<textarea name="banner_text" rows="2"><?= e($s('banner_text')) ?></textarea></label>
    <p><b>Banner picture</b> <small class="muted">optional, wide picture</small></p>
    <?php if ($s('banner_image')): ?><div class="photos"><div class="photo wide"><img src="<?= e(img($s('banner_image'))) ?>" alt=""><label class="check small"><input type="checkbox" name="remove_banner_image"> Remove</label></div></div><?php endif; ?>
    <label class="drop"><input type="file" name="banner_image" accept="image/*" data-preview><span>Choose banner</span></label>
    <div class="photos" data-preview-box></div>
    <label>Search engine description<textarea name="meta_description" rows="2"><?= e($s('meta_description')) ?></textarea></label>
  </section>

  <section class="card">
    <h2>Orders &amp; delivery</h2>
    <div class="row3">
      <label>Minimum order (₹, 0 = none)<input name="min_order" inputmode="decimal" value="<?= e($s('min_order')) ?>"></label>
      <label>Delivery charge (₹, 0 = free)<input name="shipping_fee" inputmode="decimal" value="<?= e($s('shipping_fee')) ?>"></label>
      <label>Free delivery above (₹, 0 = never)<input name="free_shipping_above" inputmode="decimal" value="<?= e($s('free_shipping_above')) ?>"></label>
    </div>
    <div class="checks">
      <label class="check"><input type="checkbox" name="require_address"<?= $on('require_address') ?>> Address is required at checkout</label>
      <label class="check"><input type="checkbox" name="show_out_of_stock"<?= $on('show_out_of_stock') ?>> Show out-of-stock products</label>
      <label class="check"><input type="checkbox" name="allow_backorder"<?= $on('allow_backorder') ?>> Allow orders even when stock is 0</label>
    </div>
    <label>Message shown after an order is placed<textarea name="order_message" rows="2"><?= e($s('order_message')) ?></textarea></label>
  </section>

  <section class="card">
    <h2>Payments</h2>
    <div class="checks">
      <label class="check"><input type="checkbox" name="allow_cod"<?= $on('allow_cod') ?>> Cash on delivery / pay at shop</label>
      <label class="check"><input type="checkbox" name="allow_upi"<?= $on('allow_upi') ?>> UPI payment (customer pays straight to your UPI ID, no fees)</label>
    </div>
    <div class="row2">
      <label>Your UPI ID<input name="upi_id" value="<?= e($s('upi_id')) ?>" placeholder="e.g. sovamart@okaxis"></label>
      <label>Name on UPI account<input name="upi_name" value="<?= e($s('upi_name')) ?>"></label>
    </div>
    <p class="small muted">With UPI on, the customer gets a “Pay with UPI app” button and a QR code for the exact amount after ordering. Check the payment in your bank/UPI app, then mark the order as Paid.</p>
    <label>Currency symbol<input name="currency" value="<?= e($s('currency')) ?>" maxlength="4" class="short"></label>
  </section>

  <div class="formbar"><button class="btn btn-primary">Save settings</button></div>
</form>
