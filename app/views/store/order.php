<?php
$wa = setting('whatsapp') ?: setting('phone');
$isUpi = $order['payment_method'] === 'upi' && setting('upi_id') !== '';
$unpaid = !in_array($order['status'], ['paid', 'shipped', 'delivered', 'cancelled'], true);
?>
<div class="order-page"<?= $clearCart ? ' data-clear-cart' : '' ?>>
  <div class="order-head">
    <p class="muted">Order number</p>
    <h1><?= e($order['code']) ?></h1>
    <span class="status status-<?= e($order['status']) ?>"><?= e(status_label($order['status'])) ?></span>
    <?php if ($order['status'] === 'new' && setting('order_message')): ?>
      <p><?= nl2br(e(setting('order_message'))) ?></p>
    <?php endif; ?>
  </div>

  <?php if ($wa && $order['status'] !== 'cancelled'): ?>
    <a class="btn btn-wa btn-block" target="_blank" rel="noopener" href="<?= e(whatsapp_link($wa, $waText)) ?>">Send order on WhatsApp</a>
  <?php endif; ?>

  <?php if ($isUpi && $unpaid): ?>
    <div class="upi-box">
      <h2>Pay <?= e(money($order['total'])) ?> by UPI</h2>
      <a class="btn btn-primary btn-block" href="<?= e(upi_link((float)$order['total'], 'Order ' . $order['code'])) ?>">Pay with UPI app</a>
      <p class="muted small">On a computer? Scan this code with GPay, PhonePe or Paytm:</p>
      <div class="qr" data-qr="<?= e(upi_link((float)$order['total'], 'Order ' . $order['code'])) ?>"></div>
      <p class="muted small">UPI ID: <b><?= e(setting('upi_id')) ?></b>. After paying, send the payment screenshot with your order number on WhatsApp.</p>
    </div>
  <?php endif; ?>

  <div class="panel">
    <h2>Items</h2>
    <table class="items">
      <?php foreach ($items as $it): ?>
        <tr><td><?= e($it['name']) ?> <span class="muted">× <?= (int)$it['qty'] ?></span></td><td class="r"><?= e(money($it['line_total'])) ?></td></tr>
      <?php endforeach; ?>
      <tr class="sub"><td>Subtotal</td><td class="r"><?= e(money($order['subtotal'])) ?></td></tr>
      <tr class="sub"><td>Delivery</td><td class="r"><?= (float)$order['shipping'] > 0 ? e(money($order['shipping'])) : 'Free' ?></td></tr>
      <tr class="tot"><td>Total</td><td class="r"><?= e(money($order['total'])) ?></td></tr>
    </table>
  </div>

  <div class="panel">
    <h2>Details</h2>
    <p><b><?= e($order['customer_name']) ?></b><br><?= e($order['phone']) ?></p>
    <?php $addr = trim(implode(', ', array_filter([$order['address'], $order['city'], $order['pincode']]))); if ($addr !== ''): ?><p><?= e($addr) ?></p><?php endif; ?>
    <p class="muted">Payment: <?= e(PAYMENT_METHODS[$order['payment_method']] ?? $order['payment_method']) ?><br>Placed: <?= e(date('d M Y, h:i A', strtotime($order['created_at']))) ?></p>
    <p class="muted small">Bookmark this page to check your order status later.</p>
  </div>

  <a class="btn btn-ghost btn-block" href="<?= e(url('/')) ?>">Continue shopping</a>
</div>
<?php if ($isUpi && $unpaid): ?><script src="<?= e(asset('assets/vendor/qrcode.js')) ?>"></script><?php endif; ?>
