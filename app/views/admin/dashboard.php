<div class="head">
  <h1>Dashboard</h1>
  <div class="actions">
    <a class="btn btn-primary" href="<?= e(url('admin/products/new')) ?>">+ Add product</a>
  </div>
</div>

<div class="stats">
  <a class="stat" href="<?= e(url('admin/orders?status=new')) ?>"><span>New orders</span><b><?= $stats['new'] ?></b></a>
  <div class="stat"><span>Orders today</span><b><?= $stats['today'] ?></b></div>
  <div class="stat"><span>Sales this month</span><b><?= e(money($stats['month_sales'])) ?></b><small><?= $stats['month_orders'] ?> orders</small></div>
  <a class="stat" href="<?= e(url('admin/products')) ?>"><span>Live products</span><b><?= $stats['products'] ?></b><small><?= $stats['categories'] ?> categories</small></a>
</div>

<?php if (!$stats['categories'] && !$stats['products']): ?>
  <div class="card">
    <h2>Getting started</h2>
    <ol>
      <li><a href="<?= e(url('admin/settings')) ?>">Fill in your shop settings</a>: phone, WhatsApp, address, UPI ID, logo, colour.</li>
      <li><a href="<?= e(url('admin/categories/new')) ?>">Add categories</a> such as “Toys below ₹200”, “Remote toys”, “Gift items”.</li>
      <li><a href="<?= e(url('admin/products/new')) ?>">Add products</a> with photos, or <a href="<?= e(url('admin/products/import')) ?>">import many from Excel (CSV)</a>.</li>
      <li>Open <a href="<?= e(url('/')) ?>" target="_blank">your shop</a> and share the link on WhatsApp.</li>
    </ol>
  </div>
<?php endif; ?>

<div class="cols">
  <div class="card">
    <h2>Latest orders</h2>
    <?php if ($recent): ?>
      <table class="tbl">
        <?php foreach ($recent as $o): ?>
          <tr>
            <td><a href="<?= e(url('admin/orders/' . $o['id'])) ?>"><b><?= e($o['code']) ?></b></a><br><small class="muted"><?= e(date('d M, h:i A', strtotime($o['created_at']))) ?></small></td>
            <td><?= e($o['customer_name']) ?></td>
            <td><span class="status status-<?= e($o['status']) ?>"><?= e(status_label($o['status'])) ?></span></td>
            <td class="r"><?= e(money($o['total'])) ?></td>
          </tr>
        <?php endforeach; ?>
      </table>
    <?php else: ?><p class="muted">No orders yet.</p><?php endif; ?>
  </div>
  <div class="card">
    <h2>Low stock</h2>
    <?php if ($lowStock): ?>
      <table class="tbl">
        <?php foreach ($lowStock as $p): ?>
          <tr><td><a href="<?= e(url('admin/products/' . $p['id'])) ?>"><?= e($p['name']) ?></a></td><td class="r"><b class="<?= (int)$p['stock'] <= 0 ? 'danger' : 'warn' ?>"><?= (int)$p['stock'] ?></b></td></tr>
        <?php endforeach; ?>
      </table>
    <?php else: ?><p class="muted">Nothing is running low.</p><?php endif; ?>
  </div>
</div>
