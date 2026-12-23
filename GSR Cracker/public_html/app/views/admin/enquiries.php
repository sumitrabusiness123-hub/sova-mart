<?php
$statusLabels = enquiry_statuses();
$qs = http_build_query(array_filter($filters));
?>
<div class="tabs">
  <a href="/admin/enquiries"<?= $filters['status'] === '' ? ' aria-current="page"' : '' ?>>All (not spam)</a>
  <?php foreach ($statusLabels as $k => $label): ?>
    <a href="/admin/enquiries?status=<?= e($k) ?>"<?= $filters['status'] === $k ? ' aria-current="page"' : '' ?>><?= e($label) ?> <span class="muted">(<?= (int) ($counts[$k] ?? 0) ?>)</span></a>
  <?php endforeach; ?>
</div>
<form class="filters" method="get" action="/admin/enquiries">
  <?php if ($filters['status'] !== ''): ?><input type="hidden" name="status" value="<?= e($filters['status']) ?>"><?php endif; ?>
  <input type="search" name="q" value="<?= e($filters['q']) ?>" placeholder="Search name, mobile, message" aria-label="Search enquiries">
  <label class="inline">From <input type="date" name="from" value="<?= e($filters['from']) ?>"></label>
  <label class="inline">To <input type="date" name="to" value="<?= e($filters['to']) ?>"></label>
  <button class="btn" type="submit">Filter</button>
  <a class="btn" href="/admin/enquiries/export<?= $qs ? '?' . e($qs) : '' ?>">Export CSV</a>
</form>

<?php if ($rows): ?>
<p class="muted small"><?= (int) $total ?> enquir<?= $total === 1 ? 'y' : 'ies' ?></p>
<div class="table-wrap"><table class="table">
  <thead><tr><th>#</th><th>Date</th><th>Customer</th><th>Subject</th><th>Status</th><th></th></tr></thead>
  <tbody>
  <?php foreach ($rows as $r): ?>
    <tr class="<?= $r['status'] === 'new' ? 'row-new' : '' ?>">
      <td><?= (int) $r['id'] ?></td>
      <td class="nowrap"><?= e(format_datetime($r['created_at'])) ?></td>
      <td><strong><?= e($r['name']) ?></strong><br><a href="<?= e(tel_href($r['mobile'])) ?>"><?= e(format_phone($r['mobile'])) ?></a><?php if ($r['email']): ?><br><small><?= e($r['email']) ?></small><?php endif; ?></td>
      <td><?= e(truncate($r['subject'], 60)) ?><br><small class="muted"><?= e(truncate($r['message'], 90)) ?></small><?php if ($r['product_name']): ?><br><small>Product: <?= e($r['product_name']) ?></small><?php endif; ?></td>
      <td><span class="pill pill-<?= e($r['status']) ?>"><?= e($statusLabels[$r['status']] ?? $r['status']) ?></span></td>
      <td class="nowrap"><a class="btn btn-sm" href="/admin/enquiries/<?= (int) $r['id'] ?>">Open</a></td>
    </tr>
  <?php endforeach; ?>
  </tbody>
</table></div>
<?php if ($pages > 1): ?>
<nav class="pager"><?php for ($i = 1; $i <= $pages; $i++): ?><?php if ($i === $page): ?><span><?= $i ?></span><?php else: ?><a href="/admin/enquiries?<?= e(http_build_query(array_filter($filters) + ['page' => $i])) ?>"><?= $i ?></a><?php endif; ?><?php endfor; ?></nav>
<?php endif; ?>
<?php else: ?>
  <div class="panel empty"><p>No enquiries found.</p></div>
<?php endif; ?>
