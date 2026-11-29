<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>Bill <?= e($o['code']) ?></title>
<style>
  body { font: 14px/1.45 system-ui, sans-serif; color: #111; max-width: 720px; margin: 24px auto; padding: 0 16px; }
  h1 { margin: 0; font-size: 22px; }
  .top { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #111; padding-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { padding: 7px 4px; border-bottom: 1px solid #ddd; text-align: left; }
  .r { text-align: right; }
  .tot td { font-weight: 700; font-size: 16px; border-bottom: 0; }
  .muted { color: #555; }
  @media print { .noprint { display: none; } body { margin: 0; } }
</style>
</head>
<body>
<p class="noprint"><button onclick="window.print()">Print</button></p>
<div class="top">
  <div>
    <h1><?= e(setting('shop_name')) ?></h1>
    <div class="muted"><?= nl2br(e(setting('address'))) ?><?php if (setting('phone')): ?><br>Phone: <?= e(setting('phone')) ?><?php endif; ?></div>
  </div>
  <div class="r">
    <b>Order <?= e($o['code']) ?></b><br>
    <?= e(date('d M Y, h:i A', strtotime($o['created_at']))) ?><br>
    Status: <?= e(status_label($o['status'])) ?>
  </div>
</div>
<p><b>Bill to:</b> <?= e($o['customer_name']) ?>, <?= e($o['phone']) ?><br>
<?= e(trim(implode(', ', array_filter([$o['address'], $o['city'], $o['pincode']])))) ?></p>
<table>
  <thead><tr><th>#</th><th>Item</th><th class="r">Price</th><th class="r">Qty</th><th class="r">Amount</th></tr></thead>
  <?php foreach ($items as $i => $it): ?>
    <tr><td><?= $i + 1 ?></td><td><?= e($it['name']) ?></td><td class="r"><?= e(money($it['price'])) ?></td><td class="r"><?= (int)$it['qty'] ?></td><td class="r"><?= e(money($it['line_total'])) ?></td></tr>
  <?php endforeach; ?>
  <tr><td colspan="4" class="r">Subtotal</td><td class="r"><?= e(money($o['subtotal'])) ?></td></tr>
  <tr><td colspan="4" class="r">Delivery</td><td class="r"><?= e(money($o['shipping'])) ?></td></tr>
  <tr class="tot"><td colspan="4" class="r">Total</td><td class="r"><?= e(money($o['total'])) ?></td></tr>
</table>
<p class="muted">Payment: <?= e(PAYMENT_METHODS[$o['payment_method']] ?? $o['payment_method']) ?></p>
<p class="muted">Thank you for shopping with <?= e(setting('shop_name')) ?>!</p>
</body>
</html>
