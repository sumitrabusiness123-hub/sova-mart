<?php
$methods = available_payment_methods();
$selected = old('payment_method', array_key_first($methods));
$reqAddr = setting('require_address') === '1';
?>
<h1>Your cart</h1>

<div class="cart-layout" data-cart-page>
  <section>
    <div data-cart-items class="cart-items"><p class="muted">Loading your cart…</p></div>
  </section>

  <aside class="checkout" data-checkout hidden>
    <div class="summary">
      <div><span>Subtotal</span><b data-sum-subtotal></b></div>
      <div><span>Delivery</span><b data-sum-shipping></b></div>
      <div class="total"><span>Total</span><b data-sum-total></b></div>
      <p class="muted small" data-sum-note></p>
    </div>

    <form method="post" action="<?= e(url('checkout')) ?>" data-checkout-form>
      <?= csrf_field() ?>
      <input type="hidden" name="cart" data-cart-input>
      <h2>Your details</h2>
      <label>Full name *<input name="name" required maxlength="120" autocomplete="name" value="<?= e(old('customer_name')) ?>"></label>
      <label>Mobile number (WhatsApp) *<input name="phone" type="tel" required maxlength="20" inputmode="tel" autocomplete="tel" value="<?= e(old('phone')) ?>"></label>
      <label>Email (optional)<input name="email" type="email" maxlength="150" autocomplete="email" value="<?= e(old('email')) ?>"></label>
      <label>Address <?= $reqAddr ? '*' : '(optional for shop pickup)' ?><textarea name="address" rows="2" maxlength="500" autocomplete="street-address"<?= $reqAddr ? ' required' : '' ?>><?= e(old('address')) ?></textarea></label>
      <div class="row2">
        <label>City / town<input name="city" maxlength="80" value="<?= e(old('city', 'Dhupguri')) ?>"></label>
        <label>PIN code<input name="pincode" inputmode="numeric" maxlength="10" value="<?= e(old('pincode')) ?>"></label>
      </div>
      <label>Note for the shop (optional)<textarea name="note" rows="2" maxlength="1000"><?= e(old('note')) ?></textarea></label>

      <h2>Payment</h2>
      <div class="pay-options">
        <?php foreach ($methods as $k => $label): ?>
          <label class="radio"><input type="radio" name="payment" value="<?= e($k) ?>"<?= $k === $selected ? ' checked' : '' ?>> <?= e($label) ?></label>
        <?php endforeach; ?>
      </div>
      <button class="btn btn-primary btn-block" data-place-order>Place order</button>
      <p class="muted small">After placing the order you can send it to us on WhatsApp<?= isset($methods['upi']) ? ' and pay by UPI' : '' ?>.</p>
    </form>
  </aside>
</div>
