<?php $statusLabels = enquiry_statuses(); ?>
<div class="stats">
  <a class="stat" href="/admin/products"><span class="stat-n"><?= $stats['products'] ?></span><span class="stat-l">Total products</span></a>
  <a class="stat stat-ok" href="/admin/products?status=published"><span class="stat-n"><?= $stats['published'] ?></span><span class="stat-l">Published</span></a>
  <a class="stat stat-warn" href="/admin/products?status=unpublished"><span class="stat-n"><?= $stats['unpublished'] ?></span><span class="stat-l">Unpublished</span></a>
  <a class="stat" href="/admin/enquiries"><span class="stat-n"><?= $stats['enquiries'] ?></span><span class="stat-l">Total enquiries</span></a>
  <a class="stat stat-hot" href="/admin/enquiries?status=new"><span class="stat-n"><?= $stats['new_enquiries'] ?></span><span class="stat-l">New enquiries</span></a>
  <div class="stat"><span class="stat-n"><?= $stats['enquiries_30'] ?></span><span class="stat-l">Enquiries, last 30 days</span></div>
</div>

<div class="grid-2">
  <section class="panel">
    <div class="panel-head"><h2>Recent enquiries</h2><a href="/admin/enquiries">View all →</a></div>
    <?php if ($recent): ?>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Date</th><th>Name</th><th>Subject</th><th>Status</th></tr></thead>
        <tbody>
        <?php foreach ($recent as $r): ?>
          <tr>
            <td class="nowrap"><?= e(format_datetime($r['created_at'])) ?></td>
            <td><a href="/admin/enquiries/<?= (int) $r['id'] ?>"><?= e($r['name']) ?></a><br><small class="muted"><?= e(format_phone($r['mobile'])) ?></small></td>
            <td><?= e(truncate($r['subject'], 50)) ?><?php if ($r['product_name']): ?><br><small class="muted">Product: <?= e($r['product_name']) ?></small><?php endif; ?></td>
            <td><span class="pill pill-<?= e($r['status']) ?>"><?= e($statusLabels[$r['status']] ?? $r['status']) ?></span></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table></div>
    <?php else: ?>
      <p class="muted">No enquiries yet. They will appear here when customers use the contact form.</p>
    <?php endif; ?>
  </section>

  <section class="panel">
    <div class="panel-head"><h2>Setup checklist</h2></div>
    <ul class="checklist">
      <?php foreach ($checklist as [$label, $done, $link]): ?>
        <li class="<?= $done ? 'done' : '' ?>"><span aria-hidden="true"><?= $done ? '✓' : '○' ?></span> <a href="<?= e($link) ?>"><?= e($label) ?></a><?= $done ? ' <span class="sr-only">(done)</span>' : '' ?></li>
      <?php endforeach; ?>
    </ul>
    <h3>Quick actions</h3>
    <div class="btn-row">
      <a class="btn btn-primary" href="/admin/products/new">+ Add product</a>
      <a class="btn" href="/admin/gallery">Upload photos</a>
      <a class="btn" href="/admin/content/general">Edit website text</a>
    </div>
    <p class="muted small">Also: <?= $stats['categories'] ?> active categories · <?= $stats['featured'] ?> featured products · <?= $stats['gallery'] ?> gallery photos</p>
  </section>
</div>
