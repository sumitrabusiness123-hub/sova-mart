<div class="toolbar">
  <p class="muted"><?= e($r['help'] ?? '') ?></p>
  <a class="btn btn-primary" href="/admin/<?= e($key) ?>/new">+ Add <?= e($r['singular']) ?></a>
</div>
<?php if ($rows): ?>
<div class="table-wrap"><table class="table">
  <thead><tr><?php foreach ($r['columns'] as $col => $label): ?><th><?= e($label) ?></th><?php endforeach; ?><th></th></tr></thead>
  <tbody>
  <?php foreach ($rows as $row): ?>
    <tr>
      <?php foreach ($r['columns'] as $col => $label): ?>
        <td>
          <?php if ($col === 'image'): ?>
            <?php if (!empty($row['image'])): ?><img class="thumb" src="<?= e(upload_url_sm($row['image'])) ?>" alt="" loading="lazy" width="56" height="56"><?php else: ?><span class="muted">-</span><?php endif; ?>
          <?php elseif (str_starts_with($col, 'is_')): ?>
            <?= (int) $row[$col] ? '<span class="pill pill-closed">Yes</span>' : '<span class="pill">No</span>' ?>
          <?php else: ?>
            <?= e(truncate((string) $row[$col], 80)) ?>
          <?php endif; ?>
        </td>
      <?php endforeach; ?>
      <td class="nowrap">
        <a class="btn btn-sm" href="/admin/<?= e($key) ?>/<?= (int) $row['id'] ?>">Edit</a>
        <form method="post" action="/admin/<?= e($key) ?>/<?= (int) $row['id'] ?>/delete" class="inline-form" data-confirm="Delete this <?= e($r['singular']) ?>?"><?= csrf_field() ?><button class="btn btn-sm btn-danger" type="submit">Delete</button></form>
      </td>
    </tr>
  <?php endforeach; ?>
  </tbody>
</table></div>
<?php else: ?>
  <div class="panel empty"><p>Nothing here yet.</p><a class="btn btn-primary" href="/admin/<?= e($key) ?>/new">+ Add <?= e($r['singular']) ?></a></div>
<?php endif; ?>
