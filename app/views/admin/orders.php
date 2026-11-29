<?php
$pageUrl = fn(int $n) => url('admin/orders') . '?' . http_build_query(array_merge($_GET, ['page' => $n]));
$all = array_sum($counts);
?>
<div class="head">
  <h1>Orders</h1>
  <div class="actions"><a class="btn" href="<?= e(url('admin/orders/export')) ?>">Download all (Excel CSV)</a></div>
</div>

<nav class="tabs">
  <a href="<?= e(url('admin/orders')) ?>" class="<?= $status === '' ? 'on' : '' ?>">All <span><?= $all ?></span></a>
  <?php foreach (ORDER_STATUSES as $k => $label): ?>
    <a href="<?= e(url('admin/orders?status=' . $k)) ?>" class="<?= $status === $k ? 'on' : '' ?>"><?= e($label) ?> <span><?= (int)($counts[$k] ?? 0) ?></span></a>
  <?php endforeach; ?>
</nav>

<form class="filters" method="get">
  <?php if ($status): ?><input type="hidden" name="status" value="<?= e($status) ?>"><?php endif; ?>
  <input type="search" name="q" value="<?= e($_GET['q'] ?? '') ?>" placeholder="Order no., name or phone">
  <button class="btn">Search</button>
</form>

<?php if ($rows): ?>
<div class="card tbl-wrap">
  <table class="tbl">
    <thead><tr><th>Order</th><th>Customer</th><th>Payment</th><th>Status</th><th class="r">Total</th></tr></thead>
    <tbody>
    <?php foreach ($rows as $o): ?>
      <tr class="click" data-href="<?= e(url('admin/orders/' . $o['id'])) ?>">
        <td><a href="<?= e(url('admin/orders/' . $o['id'])) ?>"><b><?= e($o['code']) ?></b></a><br><small class="muted"><?= e(date('d M Y, h:i A', strtotime($o['created_at']))) ?></small></td>
        <td><?= e($o['customer_name']) ?><br><small class="muted"><?= e($o['phone']) ?></small></td>
        <td><?= e(strtoupper($o['payment_method'])) ?></td>
        <td><span class="status status-<?= e($o['status']) ?>"><?= e(status_label($o['status'])) ?></span></td>
        <td class="r"><b><?= e(money($o['total'])) ?></b></td>
      </tr>
    <?php endforeach; ?>
    </tbody>
  </table>
</div>
<?php if ($pages > 1): ?>
  <nav class="pager">
    <?php if ($page > 1): ?><a class="btn" href="<?= e($pageUrl($page - 1)) ?>">← Prev</a><?php endif; ?>
    <span>Page <?= $page ?> / <?= $pages ?></span>
    <?php if ($page < $pages): ?><a class="btn" href="<?= e($pageUrl($page + 1)) ?>">Next →</a><?php endif; ?>
  </nav>
<?php endif; ?>
<?php else: ?>
  <div class="card empty"><p>No orders here yet.</p></div>
<?php endif; ?>
