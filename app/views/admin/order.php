<?php $addr = trim(implode(', ', array_filter([$o['address'], $o['city'], $o['pincode']]))); ?>
<div class="head">
  <h1>Order <?= e($o['code']) ?> <span class="status status-<?= e($o['status']) ?>"><?= e(status_label($o['status'])) ?></span></h1>
  <div class="actions">
    <a class="btn" href="<?= e(url('admin/orders/' . $o['id'] . '/print')) ?>" target="_blank">Print bill</a>
    <a class="btn" href="<?= e(url('admin/orders')) ?>">← All orders</a>
  </div>
</div>

<div class="cols">
  <div class="card">
    <h2>Items</h2>
    <table class="tbl">
      <thead><tr><th>Product</th><th class="r">Price</th><th class="r">Qty</th><th class="r">Total</th></tr></thead>
      <?php foreach ($items as $it): ?>
        <tr>
          <td><?php if ($it['product_id']): ?><a href="<?= e(url('admin/products/' . $it['product_id'])) ?>"><?= e($it['name']) ?></a><?php else: ?><?= e($it['name']) ?><?php endif; ?><?php if ($it['sku']): ?><br><small class="muted"><?= e($it['sku']) ?></small><?php endif; ?></td>
          <td class="r"><?= e(money($it['price'])) ?></td>
          <td class="r"><?= (int)$it['qty'] ?></td>
          <td class="r"><?= e(money($it['line_total'])) ?></td>
        </tr>
      <?php endforeach; ?>
      <tr><td colspan="3" class="r muted">Subtotal</td><td class="r"><?= e(money($o['subtotal'])) ?></td></tr>
      <tr><td colspan="3" class="r muted">Delivery</td><td class="r"><?= e(money($o['shipping'])) ?></td></tr>
      <tr><td colspan="3" class="r"><b>Total</b></td><td class="r"><b><?= e(money($o['total'])) ?></b></td></tr>
    </table>
  </div>

  <div class="card">
    <h2>Customer</h2>
    <p><b><?= e($o['customer_name']) ?></b><br>
      <a href="tel:<?= e(digits($o['phone'])) ?>"><?= e($o['phone']) ?></a>
      <?php if ($o['email']): ?><br><a href="mailto:<?= e($o['email']) ?>"><?= e($o['email']) ?></a><?php endif; ?></p>
    <?php if ($addr !== ''): ?><p><?= e($addr) ?></p><?php endif; ?>
    <?php if ($o['note']): ?><p class="note"><b>Customer note:</b> <?= nl2br(e($o['note'])) ?></p><?php endif; ?>
    <p class="muted">Payment: <?= e(PAYMENT_METHODS[$o['payment_method']] ?? $o['payment_method']) ?><br>
      Placed: <?= e(date('d M Y, h:i A', strtotime($o['created_at']))) ?><br>
      Last update: <?= e(date('d M Y, h:i A', strtotime($o['updated_at']))) ?></p>
    <p><a class="btn btn-wa" href="<?= e($customerWa) ?>" target="_blank" rel="noopener">Message customer on WhatsApp</a></p>
    <p class="small muted">Customer's order page: <a href="<?= e($link) ?>" target="_blank">open</a></p>
  </div>
</div>

<form method="post" class="card">
  <?= csrf_field() ?>
  <h2>Update order</h2>
  <div class="status-pick">
    <?php foreach (ORDER_STATUSES as $k => $label): ?>
      <label class="radio"><input type="radio" name="status" value="<?= e($k) ?>"<?= $o['status'] === $k ? ' checked' : '' ?>> <?= e($label) ?></label>
    <?php endforeach; ?>
  </div>
  <label>Private note (only admins see this)<textarea name="admin_note" rows="3"><?= e($o['admin_note'] ?? '') ?></textarea></label>
  <button class="btn btn-primary">Save</button>
  <p class="small muted">Cancelling an order puts its items back into stock. The customer sees the new status on their order page.</p>
</form>
